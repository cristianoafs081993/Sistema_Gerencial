import {
  MODELO_ATA_AGU_URL,
  agruparItensPorFornecedor,
  empacotarMinutasZip,
  extrairCatmatPorItem,
  gerarMinutaAtaDocx,
  mapCadastroBrasilApi,
  nomeArquivoMinuta,
  sugerirNumerosAta,
  type MinutaAtaCadastroFornecedor,
  type MinutaAtaDados,
  type MinutaAtaFornecedor,
  type MinutaAtaItemFonte,
} from '@/lib/ataRegistroPrecosMinuta';
import { cidadeCampus, enderecoCampus, portariaDoSignatario, type CampusCadastro } from '@/lib/campiCadastro';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { cadastroDoCampus } from '@/services/campiCadastro';
import { supabase } from '@/lib/supabase';
import type { LicitacaoPncpRow } from '@/services/licitacoesPncp';

export type MinutasGeradas = {
  nomeArquivo: string;
  blob: Blob;
  minutas: Array<{ fornecedor: string; numeroAta: string; total: number; itens: number; comCadastro: boolean }>;
};

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

async function carregarModelo() {
  const resposta = await fetch(MODELO_ATA_AGU_URL);
  if (!resposta.ok) throw new Error('Não foi possível carregar o modelo de ata da AGU.');
  return new Uint8Array(await resposta.arrayBuffer());
}

/**
 * Dados cadastrais da Receita Federal pela BrasilAPI (a mesma usada no cadastro de fornecedores).
 * Best-effort: se a API falhar ou demorar, a minuta sai com os campos em amarelo.
 */
export async function consultarCadastroCnpj(cnpj: string, timeoutMs = 8000): Promise<MinutaAtaCadastroFornecedor | null> {
  const digitos = cnpj.replace(/\D/g, '');
  if (digitos.length !== 14) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resposta = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${digitos}`, { signal: controller.signal });
    if (!resposta.ok) return null;
    return mapCadastroBrasilApi((await resposta.json()) as Record<string, unknown>);
  } catch (erro) {
    console.warn('BrasilAPI indisponível para o CNPJ do fornecedor; a minuta segue sem os dados cadastrais.', erro);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Números de ata já usados pela UASG no ano (atas espelhadas do Compras.gov). */
async function numerosAtaDaUasg(uasg: string, ano: number) {
  const { data, error } = await supabase
    .from('atas_registro_precos')
    .select('numero_ata')
    .eq('unidade_gerenciadora_codigo', uasg)
    .like('numero_ata', `%/${ano}`);
  if (error) throw error;
  return (data ?? []).map((row) => String((row as { numero_ata: string | null }).numero_ata ?? ''));
}

export function campusDaUasg(pregao: LicitacaoPncpRow, cadastro?: CampusCadastro | null) {
  const campus = IFRN_CAMPUSES.find((c) => c.codigo === pregao.uasgCodigo);
  const nome = cadastro?.nome ?? (campus ? (campus.nome === 'Reitoria' ? 'Reitoria' : `Campus ${campus.nome}`) : (pregao.uasgNome ?? 'IFRN'));
  const cidade = cidadeCampus(cadastro) ?? [pregao.unidadeMunicipio, pregao.unidadeUf].filter(Boolean).join('/');
  return { nome, cidade: cidade || 'Natal/RN', cnpj: cadastro?.cnpj ?? null, endereco: enderecoCampus(cadastro) };
}

export function podeGerarMinutasAta(pregao: Pick<LicitacaoPncpRow, 'srp'>, itens: MinutaAtaItemFonte[]) {
  return Boolean(pregao.srp) && itens.some((item) => item.resultados.length > 0);
}

export type MinutaAtaArquivo = { nome: string; bytes: Uint8Array; dados: MinutaAtaDados };

/** Fornecedores vencedores do pregão, cada um com seus itens homologados (uma ata para cada). */
export function fornecedoresDaAta(pregao: LicitacaoPncpRow, itens: MinutaAtaItemFonte[]): MinutaAtaFornecedor[] {
  return agruparItensPorFornecedor(itens, extrairCatmatPorItem(pregao.rawData));
}

/** O .docx da ata de cada fornecedor informado, com números de ata em sequência. Nada é gravado no banco. */
export async function montarMinutasAta(pregao: LicitacaoPncpRow, selecionados: MinutaAtaFornecedor[]): Promise<MinutaAtaArquivo[]> {
  if (!pregao.uasgCodigo) throw new Error('Pregão sem UASG.');
  if (!selecionados.length) throw new Error('O pregão ainda não tem itens com vencedor.');

  // A ata é numerada no ano em que é assinada, não no ano do pregão.
  const anoAta = new Date().getFullYear();
  const [modelo, existentes, cadastros, cadastroCampus] = await Promise.all([
    carregarModelo(),
    numerosAtaDaUasg(pregao.uasgCodigo, anoAta),
    Promise.all(selecionados.map((f) => consultarCadastroCnpj(f.ni))),
    cadastroDoCampus(pregao.uasgCodigo),
  ]);
  const numeros = sugerirNumerosAta(existentes, anoAta, selecionados.length);
  const campus = campusDaUasg(pregao, cadastroCampus);

  return selecionados.map((fornecedor, i) => {
    const dados: MinutaAtaDados = {
      pregao: {
        numeroControlePncp: pregao.numeroControlePncp,
        numeroCompra: pregao.numeroCompra ?? String(pregao.sequencialCompra),
        anoCompra: pregao.anoCompra,
        processo: pregao.processo,
        objeto: pregao.objetoCompra,
        uasgCodigo: pregao.uasgCodigo ?? '',
        campusNome: campus.nome,
        cidade: campus.cidade,
        campusCnpj: campus.cnpj,
        campusEndereco: campus.endereco,
        signatario: cadastroCampus
          ? {
              nome: cadastroCampus.signatarioNome,
              cargo: cadastroCampus.signatarioCargo,
              portaria: portariaDoSignatario(cadastroCampus),
              cpf: cadastroCampus.signatarioCpf,
            }
          : null,
      },
      fornecedor: { ...fornecedor, cadastro: cadastros[i] },
      numeroAta: numeros[i],
    };
    return { nome: nomeArquivoMinuta(dados), bytes: gerarMinutaAtaDocx(modelo, dados), dados };
  });
}

/**
 * Gera uma minuta por fornecedor vencedor. Um fornecedor: devolve o .docx; vários: um .zip.
 * Nada é gravado no banco.
 */
export async function gerarMinutasAtaDoPregao(pregao: LicitacaoPncpRow, itens: MinutaAtaItemFonte[]): Promise<MinutasGeradas> {
  const arquivos = await montarMinutasAta(pregao, fornecedoresDaAta(pregao, itens));

  const minutas = arquivos.map(({ dados }) => ({
    fornecedor: dados.fornecedor.nome,
    numeroAta: dados.numeroAta,
    total: dados.fornecedor.total,
    itens: dados.fornecedor.itens.length,
    comCadastro: Boolean(dados.fornecedor.cadastro),
  }));

  if (arquivos.length === 1) {
    return { nomeArquivo: arquivos[0].nome, blob: new Blob([arquivos[0].bytes], { type: DOCX_MIME }), minutas };
  }
  const numeroPregao = `${String(pregao.numeroCompra ?? '').padStart(5, '0')}-${pregao.anoCompra}`;
  const zip = empacotarMinutasZip(arquivos.map(({ nome, bytes }) => ({ nome, bytes })));
  return { nomeArquivo: `Minutas_ARP_Pregao_${numeroPregao}.zip`, blob: new Blob([zip], { type: 'application/zip' }), minutas };
}

export function baixarArquivo(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
