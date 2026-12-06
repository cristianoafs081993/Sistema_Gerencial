import {
  MODELO_ATA_AGU_URL,
  agruparItensPorFornecedor,
  empacotarMinutasZip,
  extrairCatmatPorItem,
  gerarMinutaAtaDocx,
  nomeArquivoMinuta,
  sugerirNumerosAta,
  type MinutaAtaDados,
  type MinutaAtaItemFonte,
} from '@/lib/ataRegistroPrecosMinuta';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { supabase } from '@/lib/supabase';
import type { LicitacaoPncpRow } from '@/services/licitacoesPncp';

export type MinutasGeradas = {
  nomeArquivo: string;
  blob: Blob;
  minutas: Array<{ fornecedor: string; numeroAta: string; total: number; itens: number }>;
};

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

async function carregarModelo() {
  const resposta = await fetch(MODELO_ATA_AGU_URL);
  if (!resposta.ok) throw new Error('Não foi possível carregar o modelo de ata da AGU.');
  return new Uint8Array(await resposta.arrayBuffer());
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

function campusDaUasg(pregao: LicitacaoPncpRow) {
  const campus = IFRN_CAMPUSES.find((c) => c.codigo === pregao.uasgCodigo);
  const nome = campus ? (campus.nome === 'Reitoria' ? 'Reitoria' : `Campus ${campus.nome}`) : (pregao.uasgNome ?? 'IFRN');
  const cidade = [pregao.unidadeMunicipio, pregao.unidadeUf].filter(Boolean).join('/');
  return { nome, cidade: cidade || 'Natal/RN' };
}

export function podeGerarMinutasAta(pregao: Pick<LicitacaoPncpRow, 'srp'>, itens: MinutaAtaItemFonte[]) {
  return Boolean(pregao.srp) && itens.some((item) => item.resultados.length > 0);
}

/**
 * Gera uma minuta por fornecedor vencedor. Um fornecedor: devolve o .docx; vários: um .zip.
 * Nada é gravado no banco.
 */
export async function gerarMinutasAtaDoPregao(pregao: LicitacaoPncpRow, itens: MinutaAtaItemFonte[]): Promise<MinutasGeradas> {
  if (!pregao.uasgCodigo) throw new Error('Pregão sem UASG.');
  const fornecedores = agruparItensPorFornecedor(itens, extrairCatmatPorItem(pregao.rawData));
  if (!fornecedores.length) throw new Error('O pregão ainda não tem itens com vencedor.');

  // A ata é numerada no ano em que é assinada, não no ano do pregão.
  const anoAta = new Date().getFullYear();
  const [modelo, existentes] = await Promise.all([carregarModelo(), numerosAtaDaUasg(pregao.uasgCodigo, anoAta)]);
  const numeros = sugerirNumerosAta(existentes, anoAta, fornecedores.length);
  const campus = campusDaUasg(pregao);

  const arquivos = fornecedores.map((fornecedor, i) => {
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
      },
      fornecedor,
      numeroAta: numeros[i],
    };
    return { nome: nomeArquivoMinuta(dados), bytes: gerarMinutaAtaDocx(modelo, dados), dados };
  });

  const minutas = arquivos.map(({ dados }) => ({
    fornecedor: dados.fornecedor.nome,
    numeroAta: dados.numeroAta,
    total: dados.fornecedor.total,
    itens: dados.fornecedor.itens.length,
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
