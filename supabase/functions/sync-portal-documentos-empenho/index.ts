import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.94.1';
import {
  codigoDocumentoEmpenho,
  filtrarDocumentosRelacionados,
  montarLinhaCache,
  type PortalDocumentoDetalhe,
  type PortalDocumentoRelacionado,
  type PortalEmpenhoImpactado,
} from '../_shared/portal_documentos_empenho.ts';

// Busca no Portal da Transparência as NS e OB de cada empenho (documentos
// relacionados), com observação e processo, e liga cada uma à NP/RP do SIAFI
// (documentos_habeis) pela função vincular_documentos_portal_aos_dhs.
// Chamada pelo cron (segredo no Vault) ou manualmente com a service_role.

const PORTAL_API_BASE = 'https://api.portaldatransparencia.gov.br/api-de-dados/despesas';
const DEFAULT_PORTAL_TRANSPARENCIA_API_KEY = '931d4d57337bef94e775337c318342e9';
const GESTAO = '26435';
const DEFAULT_UGS = ['158366'];
const DEFAULT_MAX_CHAMADAS = 240;
const CONCORRENCIA = 3;
const REVALIDAR_APOS_HORAS = 6;

const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function portalKey() {
  return Deno.env.get('PORTAL_TRANSPARENCIA_API_KEY') || DEFAULT_PORTAL_TRANSPARENCIA_API_KEY;
}

class OrcamentoEsgotado extends Error {}

function criarCliente(maxChamadas: number) {
  let chamadas = 0;
  return {
    get chamadas() {
      return chamadas;
    },
    restantes() {
      return maxChamadas - chamadas;
    },
    async get<T>(path: string): Promise<T> {
      if (chamadas >= maxChamadas) throw new OrcamentoEsgotado();
      chamadas += 1;
      for (let tentativa = 1; ; tentativa += 1) {
        const res = await fetch(`${PORTAL_API_BASE}${path}`, {
          headers: { accept: 'application/json', 'chave-api-dados': portalKey() },
        });
        if (res.ok) return (await res.json()) as T;
        if ((res.status === 429 || res.status >= 500) && tentativa < 3) {
          await new Promise((resolve) => setTimeout(resolve, 1500 * tentativa));
          continue;
        }
        throw new Error(`Portal respondeu HTTP ${res.status} em ${path.split('?')[0]}`);
      }
    },
  };
}

async function listarEmpenhosAlvo(ugs: string[], ano: number, empenhos?: string[]) {
  if (empenhos?.length) {
    return ugs.flatMap((ug) => empenhos.map((numero) => ({ ug, numero: numero.toUpperCase() })));
  }
  const { data, error } = await admin
    .from('empenhos')
    .select('numero,campus_uasg,tipo,rap_a_liquidar,rap_liquidado,rap_pago,valor_liquidado_a_pagar')
    .in('campus_uasg', ugs);
  if (error) throw error;
  return (data ?? [])
    .filter((row) => {
      const numero = String(row.numero ?? '');
      if (!/^\d{4}NE\d{6}$/.test(numero)) return false;
      if (numero.startsWith(String(ano))) return true;
      // Restos a pagar: só os que ainda têm movimento no ano.
      const movimento = [row.rap_a_liquidar, row.rap_liquidado, row.rap_pago, row.valor_liquidado_a_pagar]
        .reduce((acc, value) => acc + Math.abs(Number(value ?? 0)), 0);
      return row.tipo === 'rap' && movimento > 0;
    })
    .map((row) => ({ ug: String(row.campus_uasg), numero: String(row.numero) }));
}

async function emLotes<T>(items: T[], tamanho: number, fn: (item: T) => Promise<void>) {
  for (let index = 0; index < items.length; index += tamanho) {
    await Promise.all(items.slice(index, index + tamanho).map(fn));
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return response({ error: 'Method not allowed' }, 405);
  const serviceAuth = req.headers.get('authorization') === `Bearer ${serviceKey}`;
  if (!serviceAuth) {
    const token = req.headers.get('x-sync-secret');
    if (!token) return response({ error: 'Unauthorized' }, 401);
    const { data, error } = await admin.rpc('validate_portal_documentos_empenho_secret', { p_secret: token });
    if (error || !data) return response({ error: 'Unauthorized' }, 401);
  }

  const body = await req.json().catch(() => ({})) as {
    ugs?: string[];
    empenhos?: string[];
    maxChamadas?: number;
    desde?: string;
    forcar?: boolean;
  };
  const ano = new Date().getUTCFullYear();
  const ugs = body.ugs?.length ? body.ugs : DEFAULT_UGS;
  const desde = body.desde || `${ano}-01-01`;
  const portal = criarCliente(Math.max(10, Math.min(body.maxChamadas ?? DEFAULT_MAX_CHAMADAS, 600)));
  const resumo = { empenhosAlvo: 0, empenhosSincronizados: 0, documentosNovos: 0, erros: [] as string[], chamadas: 0, vinculo: null as unknown };

  try {
    const alvos = await listarEmpenhosAlvo(ugs, ano, body.empenhos);
    resumo.empenhosAlvo = alvos.length;

    const { data: statusRows, error: statusError } = await admin
      .from('portal_documentos_empenho_status')
      .select('ug,empenho_numero,sincronizado_em')
      .in('ug', ugs);
    if (statusError) throw statusError;
    const ultimo = new Map((statusRows ?? []).map((row) => [`${row.ug}:${row.empenho_numero}`, row.sincronizado_em as string | null]));
    const limite = Date.now() - REVALIDAR_APOS_HORAS * 3600 * 1000;
    const fila = alvos
      .filter((alvo) => body.forcar || body.empenhos?.length || !ultimo.get(`${alvo.ug}:${alvo.numero}`) || Date.parse(ultimo.get(`${alvo.ug}:${alvo.numero}`)!) < limite)
      .sort((a, b) => (ultimo.get(`${a.ug}:${a.numero}`) ?? '').localeCompare(ultimo.get(`${b.ug}:${b.numero}`) ?? ''));

    const impactadosCache = new Map<string, PortalEmpenhoImpactado[]>();
    const detalheCache = new Map<string, PortalDocumentoDetalhe>();

    for (const alvo of fila) {
      if (portal.restantes() < 2) break;
      try {
        const relacionados = filtrarDocumentosRelacionados(
          await portal.get<PortalDocumentoRelacionado[]>(
            `/documentos-relacionados?codigoDocumento=${codigoDocumentoEmpenho(alvo.ug, GESTAO, alvo.numero)}&fase=1`,
          ),
          desde,
        );

        const { data: existentes, error: existentesError } = await admin
          .from('portal_documentos_empenho')
          .select('documento,detalhe_em')
          .eq('ug', alvo.ug)
          .eq('empenho_numero', alvo.numero);
        if (existentesError) throw existentesError;
        const jaCompletos = new Set(
          (existentes ?? []).filter((row) => row.detalhe_em).map((row) => String(row.documento)),
        );
        const novos = relacionados.filter((row) => !jaCompletos.has(String(row.documentoResumido)));

        let completo = true;
        const linhas: ReturnType<typeof montarLinhaCache>[] = [];
        const agora = new Date().toISOString();
        await emLotes(novos, CONCORRENCIA, async (rel) => {
          const codigo = String(rel.documento ?? '');
          try {
            let detalhe = detalheCache.get(codigo);
            if (!detalhe) {
              detalhe = await portal.get<PortalDocumentoDetalhe>(`/documentos/${codigo}`);
              detalheCache.set(codigo, detalhe);
            }
            const fase = String(rel.fase ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase() === 'LIQUIDACAO' ? 2 : 3;
            let impactados = impactadosCache.get(codigo);
            if (!impactados) {
              impactados = await portal.get<PortalEmpenhoImpactado[]>(`/empenhos-impactados?codigoDocumento=${codigo}&fase=${fase}&pagina=1`);
              impactadosCache.set(codigo, impactados);
            }
            linhas.push(montarLinhaCache({ ug: alvo.ug, empenhoNumero: alvo.numero, relacionado: rel, detalhe, impactados, agora }));
          } catch (error) {
            if (!(error instanceof OrcamentoEsgotado)) throw error;
            completo = false;
          }
        });

        if (linhas.length > 0) {
          const { error } = await admin
            .from('portal_documentos_empenho')
            .upsert(linhas, { onConflict: 'empenho_numero,ug,documento' });
          if (error) throw error;
          resumo.documentosNovos += linhas.length;
        }

        if (completo) {
          const { error } = await admin.from('portal_documentos_empenho_status').upsert({
            ug: alvo.ug,
            empenho_numero: alvo.numero,
            sincronizado_em: new Date().toISOString(),
            documentos: relacionados.length,
            status: 'ok',
            erro: null,
          });
          if (error) throw error;
          resumo.empenhosSincronizados += 1;
        } else {
          break;
        }
      } catch (error) {
        if (error instanceof OrcamentoEsgotado) break;
        const message = error instanceof Error ? error.message : String(error);
        resumo.erros.push(`${alvo.numero}: ${message}`);
        await admin.from('portal_documentos_empenho_status').upsert({
          ug: alvo.ug,
          empenho_numero: alvo.numero,
          sincronizado_em: new Date().toISOString(),
          status: 'erro',
          erro: message.slice(0, 500),
        });
      }
    }

    const { data: vinculo, error: vinculoError } = await admin.rpc('vincular_documentos_portal_aos_dhs');
    if (vinculoError) throw vinculoError;
    resumo.vinculo = vinculo;
    resumo.chamadas = portal.chamadas;
    console.log('Portal documentos por empenho', JSON.stringify(resumo));
    return response(resumo);
  } catch (error) {
    resumo.chamadas = portal.chamadas;
    const message = error instanceof Error ? error.message : JSON.stringify(error);
    console.error('Portal documentos por empenho falhou', message);
    return response({ ...resumo, error: message }, 500);
  }
});
