import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.94.1';
import { montarParticipacoes } from '../_shared/irp_participacoes.ts';
import {
  codigoModalidade, idCompraDaIrp, ligarPorNumero, ligarPorProcesso, montarPregao, precisaProcurarPorProcesso,
} from '../_shared/irp_pregao.ts';

// Procura os campi do IFRN entre os participantes das IRPs de todos os órgãos.
// A API só responde IRP por IRP, então cada execução atualiza o catálogo do dia
// (se ainda não foi feito) e lê um lote da fila irp_varredura. Com a fila vazia,
// consulta o pregão das IRPs finalizadas que têm participação do IFRN (irp_pregoes).
// Chamada pelo cron (segredo no Vault) ou manualmente com a service_role.

const API = 'https://dadosabertos.compras.gov.br';
const PAGINA = 500;
const CONCORRENCIA = 4;
const LOTE = 40;
const REQUEST_TIMEOUT_MS = 20_000;
// O plano encerra a função em 150 s: nada novo começa depois deste prazo.
const ORCAMENTO_MS = 85_000;
// A API corta em torno de 90 chamadas por minuto (HTTP 429 com Retry-After).
const INTERVALO_MS = 700;

let prazo = 0;
let proximaChamada = 0;
/** O tempo da execução acabou: a IRP volta à fila sem contar como falha. */
class PrazoEsgotado extends Error {}

async function aguardarVez() {
  const vez = Math.max(Date.now(), proximaChamada);
  if (vez >= prazo) throw new PrazoEsgotado('Prazo da execução esgotado');
  proximaChamada = vez + INTERVALO_MS;
  await new Promise((resolve) => setTimeout(resolve, vez - Date.now()));
}

const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Pagina = { resultado?: Record<string, unknown>[]; totalPaginas?: number };
type PregaoPendente = { uasg_gerenciadora: string; ano_irp: number; sequencial_irp: number; tipo_contratacao: string | null };
type Irp = { uasg_gerenciadora: string; ano_irp: number; sequencial_irp: number; situacao: string | null };

const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const mensagem = (error: unknown) =>
  error instanceof Error ? error.message : String((error as { message?: string } | null)?.message ?? error);

async function consultar(path: string, params: Record<string, string | number>, tentativas = 1): Promise<Pagina> {
  const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  for (let tentativa = 1; ; tentativa += 1) {
    await aguardarVez();
    try {
      const res = await fetch(`${API}/${path}?${query}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (res.status === 204) return { resultado: [], totalPaginas: 0 };
      if (res.status === 429) {
        // Limite atingido: todas as chamadas esperam, e esta é repetida.
        const espera = Number(res.headers.get('retry-after')) || 30;
        proximaChamada = Math.max(proximaChamada, Date.now() + espera * 1000);
        await res.body?.cancel();
        tentativa -= 1;
        continue;
      }
      if (!res.ok) throw new Error(`Compras.gov.br respondeu HTTP ${res.status} em ${path}`);
      return (await res.json()) as Pagina;
    } catch (error) {
      if (tentativa >= tentativas) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * tentativa));
    }
  }
}

async function emParalelo<T>(itens: T[], fn: (item: T) => Promise<void>) {
  const fila = [...itens];
  await Promise.all(Array.from({ length: Math.min(CONCORRENCIA, fila.length) }, async () => {
    for (let item = fila.shift(); item !== undefined; item = fila.shift()) await fn(item);
  }));
}

async function hojeBrasilia(): Promise<string> {
  const { data, error } = await admin.rpc('irp_varredura_hoje');
  if (error) throw error;
  return String(data);
}

// Tudo ou nada: se uma página falhar, a próxima execução refaz o catálogo.
async function catalogarSePreciso(hoje: string): Promise<number> {
  const { count, error } = await admin.from('irp_varredura')
    .select('ano_irp', { count: 'exact', head: true }).eq('vista_em', hoje);
  if (error) throw error;
  if (count) return 0;

  const anoAtual = Number(hoje.slice(0, 4));
  const filtros: Record<string, string | number>[] = [{ anoIrp: anoAtual }, { anoIrp: anoAtual - 1 }];
  // IRPs antigas que ainda não foram finalizadas continuam no catálogo.
  const { data: antigas, error: erroAntigas } = await admin.from('irp_varredura')
    .select('ano_irp').lt('ano_irp', anoAtual - 1).not('situacao', 'ilike', 'finalizada%').limit(1000);
  if (erroAntigas) throw erroAntigas;
  for (const ano of new Set((antigas ?? []).map((row) => Number(row.ano_irp)))) filtros.push({ anoIrp: ano });

  const irps = new Map<string, { uasg: string; ano: number; seq: number; situacao: string | null }>();
  const coletar = (pagina: Pagina) => {
    for (const raw of pagina.resultado ?? []) {
      const uasg = String(raw.uasgGerenciadora ?? '').trim();
      const ano = Number(raw.anoIrp);
      const seq = Number(raw.sequencialIrp);
      if (!uasg || !Number.isInteger(ano) || !Number.isInteger(seq)) continue;
      irps.set(`${uasg}-${ano}-${seq}`, { uasg, ano, seq, situacao: raw.situacao ? String(raw.situacao).trim() : null });
    }
  };

  const restantes: Record<string, string | number>[] = [];
  await emParalelo(filtros, async (filtro) => {
    const primeira = await consultar('modulo-irp/1_consultarIrps', { ...filtro, pagina: 1, tamanhoPagina: PAGINA }, 3);
    coletar(primeira);
    for (let pagina = 2; pagina <= Number(primeira.totalPaginas ?? 1); pagina += 1) {
      restantes.push({ ...filtro, pagina, tamanhoPagina: PAGINA });
    }
  });
  await emParalelo(restantes, async (params) => coletar(await consultar('modulo-irp/1_consultarIrps', params, 3)));

  const { data, error: erroGravar } = await admin.rpc('irp_varredura_catalogar', { p_irps: Array.from(irps.values()) });
  if (erroGravar) throw erroGravar;
  return Number(data ?? 0);
}

async function verificarIrp(irp: Irp): Promise<number> {
  const chave = { uasgGerenciadora: irp.uasg_gerenciadora, anoIrp: irp.ano_irp, sequencialIrp: irp.sequencial_irp };
  const manifestacoes: Record<string, unknown>[] = [];
  for (let pagina = 1, total = 1; pagina <= total; pagina += 1) {
    const resposta = await consultar('modulo-irp/5_consultarManifestacoesInteresseIrp', { ...chave, pagina, tamanhoPagina: PAGINA });
    manifestacoes.push(...(resposta.resultado ?? []));
    total = Number(resposta.totalPaginas ?? 0);
  }

  let participacoes = montarParticipacoes(null, manifestacoes);
  if (participacoes.length > 0) {
    // Só as IRPs com participação do IFRN precisam do título, das datas e do valor.
    const detalhe = await consultar('modulo-irp/1_consultarIrps', { ...chave, pagina: 1, tamanhoPagina: 10 });
    const resumo = detalhe.resultado?.[0];
    if (!resumo) throw new Error('IRP com participação do IFRN sem resumo no catálogo');
    participacoes = montarParticipacoes(resumo, manifestacoes);
  }

  const { error } = await admin.rpc('irp_varredura_concluir', {
    p_uasg: irp.uasg_gerenciadora, p_ano: irp.ano_irp, p_seq: irp.sequencial_irp,
    p_situacao: irp.situacao, p_participacoes: participacoes,
  });
  if (error) throw error;
  return participacoes.length;
}

/** Compras da UASG na modalidade da IRP, publicadas de 20 dias antes da finalização até um ano depois. */
async function comprasDaUasg(irp: PregaoPendente, finalizadaEm: string | null): Promise<Record<string, unknown>[]> {
  const dia = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const inicio = (finalizadaEm ? Date.parse(finalizadaEm.slice(0, 10)) : Date.UTC(irp.ano_irp, 0, 1)) - 20 * 86_400_000;
  const compras: Record<string, unknown>[] = [];
  for (let pagina = 1, total = 1; pagina <= total; pagina += 1) {
    const resposta = await consultar('modulo-contratacoes/1_consultarContratacoes_PNCP_14133', {
      unidadeOrgaoCodigoUnidade: irp.uasg_gerenciadora,
      codigoModalidade: Number(codigoModalidade(irp.tipo_contratacao)),
      dataPublicacaoPncpInicial: dia(inicio),
      dataPublicacaoPncpFinal: dia(Math.min(Date.now(), inicio + 364 * 86_400_000)),
      pagina, tamanhoPagina: PAGINA,
    });
    compras.push(...(resposta.resultado ?? []));
    total = Number(resposta.totalPaginas ?? 0);
  }
  return compras;
}

async function verificarPregao(irp: PregaoPendente): Promise<void> {
  const chave = { uasg_gerenciadora: irp.uasg_gerenciadora, ano_irp: irp.ano_irp, sequencial_irp: irp.sequencial_irp };
  try {
    const { data: gravado, error: erroLeitura } = await admin.from('irp_pregoes')
      .select('processo_irp, finalizada_em').match(chave).maybeSingle();
    if (erroLeitura) throw erroLeitura;

    // O número do processo só vem no detalhe da IRP; depois de finalizada ele não muda.
    let processoIrp: string | null = gravado?.processo_irp ?? null;
    let finalizadaEm: string | null = gravado?.finalizada_em ?? null;
    if (!finalizadaEm) {
      const detalhe = (await consultar('modulo-irp/2_consultarIrp', {
        uasgGerenciadora: irp.uasg_gerenciadora, anoIrp: irp.ano_irp, sequencialIrp: irp.sequencial_irp, pagina: 1, tamanhoPagina: 10,
      })).resultado?.[0];
      if (!detalhe) throw new Error('Detalhe da IRP não veio na resposta');
      processoIrp = detalhe.numeroProcesso ? String(detalhe.numeroProcesso).trim() : null;
      finalizadaEm = detalhe.dataHoraFinalizacao ? String(detalhe.dataHoraFinalizacao) : null;
    }

    const mesmoNumero = await consultar('modulo-contratacoes/1.1_consultarContratacoes_PNCP_14133_Id', {
      tipo: 'idCompra', codigo: idCompraDaIrp(irp.uasg_gerenciadora, irp.ano_irp, irp.sequencial_irp, irp.tipo_contratacao),
    });
    let ligada = ligarPorNumero(mesmoNumero.resultado ?? [], processoIrp);
    if (precisaProcurarPorProcesso(ligada) && processoIrp) {
      ligada = ligarPorProcesso(await comprasDaUasg(irp, finalizadaEm), processoIrp) ?? ligada;
    }

    const itens: Record<string, unknown>[] = [];
    for (let pagina = 1, total = ligada ? 1 : 0; pagina <= total; pagina += 1) {
      const resposta = await consultar('modulo-contratacoes/2.1_consultarItensContratacoes_PNCP_14133_Id',
        { tipo: 'idCompra', codigo: String(ligada?.compra.idCompra), pagina, tamanhoPagina: PAGINA });
      itens.push(...(resposta.resultado ?? []));
      total = Number(resposta.totalPaginas ?? 0);
    }
    const agora = new Date().toISOString();
    const { error } = await admin.from('irp_pregoes').upsert({
      // Sem compra na resposta, não apaga uma publicação já gravada (a API às vezes volta vazia).
      ...chave, processo_irp: processoIrp, finalizada_em: finalizadaEm, ...(ligada ? montarPregao(ligada, itens) : {}),
      verificado_em: agora, proxima_tentativa_em: agora, erro: null,
    });
    if (error) throw error;
  } catch (error) {
    if (error instanceof PrazoEsgotado) throw error;
    // Mantém a última leitura boa e tenta de novo em 1 hora.
    await admin.from('irp_pregoes').upsert({
      ...chave, erro: mensagem(error).slice(0, 300),
      proxima_tentativa_em: new Date(Date.now() + 3_600_000).toISOString(),
    });
    throw error;
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return response({ error: 'Method not allowed' }, 405);
  if (req.headers.get('authorization') !== `Bearer ${serviceKey}`) {
    const token = req.headers.get('x-sync-secret');
    if (!token) return response({ error: 'Unauthorized' }, 401);
    const { data, error } = await admin.rpc('validate_irp_participacoes_secret', { p_secret: token });
    if (error || !data) return response({ error: 'Unauthorized' }, 401);
  }

  // {"etapa": "pregoes"} pula a varredura e consulta só os pregões.
  const corpo = (await req.json().catch(() => null)) as { etapa?: string } | null;
  const soPregoes = corpo?.etapa === 'pregoes';

  prazo = Date.now() + ORCAMENTO_MS;
  const resultado = { catalogadas: 0, verificadas: 0, participacoes: 0, pregoes: 0, falhas: 0 };
  try {
    if (!soPregoes) resultado.catalogadas = await catalogarSePreciso(await hojeBrasilia());

    while (!soPregoes && Date.now() < prazo) {
      const { data, error } = await admin.rpc('irp_varredura_reservar', { p_limite: LOTE });
      if (error) throw error;
      const lote = (data ?? []) as Irp[];
      if (lote.length === 0) break;
      // As que sobrarem do lote voltam para a fila em 10 minutos.
      await emParalelo(lote, async (irp) => {
        if (Date.now() >= prazo) return;
        try {
          const participacoes = await verificarIrp(irp);
          resultado.participacoes += participacoes;
          resultado.verificadas += 1;
        } catch (error) {
          if (error instanceof PrazoEsgotado) return;
          resultado.falhas += 1;
          await admin.rpc('irp_varredura_falhar', {
            p_uasg: irp.uasg_gerenciadora, p_ano: irp.ano_irp, p_seq: irp.sequencial_irp, p_erro: mensagem(error),
          });
        }
      });
    }

    if (Date.now() < prazo) {
      const { data, error } = await admin.rpc('irp_pregoes_fila').limit(200);
      if (error) throw error;
      await emParalelo((data ?? []) as PregaoPendente[], async (irp) => {
        if (Date.now() >= prazo) return;
        try {
          await verificarPregao(irp);
          resultado.pregoes += 1;
        } catch (error) {
          if (!(error instanceof PrazoEsgotado)) resultado.falhas += 1;
        }
      });
    }
    return response(resultado);
  } catch (error) {
    return response({ ...resultado, error: mensagem(error) }, 500);
  }
});
