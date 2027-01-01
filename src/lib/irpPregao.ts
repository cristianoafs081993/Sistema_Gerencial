import { getIrpSituacaoTone, type IrpResumo } from '@/lib/irpsCompras';

export type IrpPregaoItem = {
  numero: number;
  descricao: string | null;
  situacao: string | null;
  quantidade: number | null;
  valorUnitarioEstimado: number | null;
  valorUnitarioHomologado: number | null;
  fornecedor: string | null;
  /** Ausentes nas primeiras leituras, até a rotina passar de novo pelo pregão. */
  fornecedorNi?: string | null;
  unidade?: string | null;
  quantidadeHomologada?: number | null;
  valorTotalHomologado?: number | null;
};

/** Pregão gerado por uma IRP finalizada, lido na rotina diária (`irp_pregoes`). */
export type IrpPregao = {
  irpKey: string;
  /** Número da contratação; nulo enquanto ela não é encontrada. */
  numero: string | null;
  /** Como a contratação foi encontrada. Só `numero` (processo diferente) pede conferência. */
  ligacao: 'numero-e-processo' | 'numero' | 'processo' | null;
  processoIrp: string | null;
  publicado: boolean;
  modalidade: string | null;
  numeroControlePncp: string | null;
  processo: string | null;
  objeto: string | null;
  situacaoCompra: string | null;
  valorEstimado: number | null;
  valorHomologado: number | null;
  dataPublicacao: string | null;
  dataAberturaPropostas: string | null;
  dataEncerramentoPropostas: string | null;
  totalItens: number;
  itensHomologados: number;
  itensDesertos: number;
  itensFracassados: number;
  itensCancelados: number;
  verificadoEm: string | null;
};

export type IrpPregaoTone = 'positivo' | 'andamento' | 'negativo' | 'neutro';

// As datas do PNCP vêm no horário de Brasília, sem fuso.
const instante = (value: string | null) => (value ? Date.parse(`${value.slice(0, 19)}-03:00`) : Number.NaN);

export function getPregaoSituacao(pregao: IrpPregao, agora = Date.now()): { label: string; tone: IrpPregaoTone } {
  if (!pregao.publicado) return { label: 'Ainda não localizado', tone: 'neutro' };

  const compra = pregao.situacaoCompra ?? '';
  if (/revogad/i.test(compra)) return { label: 'Revogado', tone: 'negativo' };
  if (/anulad/i.test(compra)) return { label: 'Anulado', tone: 'negativo' };
  if (/suspens/i.test(compra)) return { label: 'Suspenso', tone: 'andamento' };

  const { totalItens: total, itensHomologados: homologados } = pregao;
  const semVencedor = pregao.itensDesertos + pregao.itensFracassados + pregao.itensCancelados;
  if (total > 0 && homologados + semVencedor === total) {
    if (homologados === total) return { label: 'Homologado', tone: 'positivo' };
    if (homologados > 0) return { label: `Homologado: ${homologados} de ${total} itens`, tone: 'positivo' };
    if (pregao.itensDesertos === total) return { label: 'Deserto', tone: 'negativo' };
    if (pregao.itensFracassados === total) return { label: 'Fracassado', tone: 'negativo' };
    if (pregao.itensCancelados === total) return { label: 'Itens cancelados', tone: 'negativo' };
    return { label: 'Sem vencedor', tone: 'negativo' };
  }
  if (homologados > 0) return { label: `Em andamento: ${homologados} de ${total} itens homologados`, tone: 'andamento' };

  if (agora < instante(pregao.dataAberturaPropostas)) return { label: 'Publicado', tone: 'andamento' };
  if (agora < instante(pregao.dataEncerramentoPropostas)) return { label: 'Recebendo propostas', tone: 'andamento' };
  return { label: 'Em andamento', tone: 'andamento' };
}

const DIAS_APOS_RESULTADO = 180;

/**
 * Regra do período "Em acompanhamento", que não depende da virada do ano. Fica a IRP não
 * finalizada, a finalizada com pregão sem resultado e a que teve resultado há pouco (180 dias desde o fim
 * das propostas, única data disponível). Sem pregão localizado, vale até o fim do ano seguinte ao da IRP.
 */
export function mereceAcompanhamento(
  irp: Pick<IrpResumo, 'anoIrp' | 'situacao'>,
  pregao: IrpPregao | undefined,
  agora = Date.now(),
): boolean {
  if (getIrpSituacaoTone(irp.situacao) !== 'finished') return true;
  if (!pregao?.publicado) return irp.anoIrp >= new Date(agora).getUTCFullYear() - 1;
  const { tone } = getPregaoSituacao(pregao, agora);
  if (tone !== 'positivo' && tone !== 'negativo') return true;
  const referencia = instante(pregao.dataEncerramentoPropostas ?? pregao.dataPublicacao);
  return agora - referencia <= DIAS_APOS_RESULTADO * 86_400_000;
}

/** O `idCompra` traz UASG (6), modalidade (2), número (5) e ano (4). */
export function getNumeroDaCompra(idCompra: string | null): string | null {
  const match = idCompra?.match(/^\d{8}(\d{5})(\d{4})$/);
  return match ? `${Number(match[1])}/${match[2]}` : null;
}

/** "Pregão - Eletrônico" vira "Pregão"; sem compra publicada, usa o tipo informado na IRP. */
export function getPregaoNome(pregao: Pick<IrpPregao, 'modalidade'>, tipoContratacao?: string | null): string {
  return (pregao.modalidade ?? tipoContratacao ?? 'Pregão').split(/\s+-\s+|\s+de\s+/)[0].trim() || 'Pregão';
}

/**
 * Tela de Pregões, que abre tanto os do IFRN quanto os de outros órgãos. Outra modalidade, ligação a
 * conferir e pregão ainda não localizado ficam na aba "Pregão" da IRP.
 */
export function getPregaoLink(pregao: IrpPregao | undefined): string | null {
  if (!pregao?.publicado || !pregao.numeroControlePncp || pregao.ligacao === 'numero') return null;
  if (!/^preg/i.test(pregao.modalidade ?? '')) return null;
  return `/licitacoes-pregoes?pncp=${encodeURIComponent(pregao.numeroControlePncp)}`;
}

export function getPregaoPncpUrl(numeroControlePncp: string | null): string | null {
  const match = numeroControlePncp?.match(/^(\d{14})-\d+-0*(\d+)\/(\d{4})$/);
  return match ? `https://pncp.gov.br/app/editais/${match[1]}/${match[3]}/${match[2]}` : null;
}
