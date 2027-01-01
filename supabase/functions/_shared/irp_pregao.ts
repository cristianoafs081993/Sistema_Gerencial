// Regras puras do pregão gerado por uma IRP (testes em src/lib/__tests__/irpPregao.test.ts).

type Raw = Record<string, unknown>;

/** Situações de item do PNCP (`situacaoCompraItem`). */
const ITEM_EM_ANDAMENTO = '1';
const ITEM_HOMOLOGADO = '2';
const ITEM_CANCELADO = '3';
const ITEM_DESERTO = '4';
const ITEM_FRACASSADO = '5';

export type ItemPregao = {
  numero: number;
  descricao: string | null;
  situacao: string | null;
  quantidade: number | null;
  valorUnitarioEstimado: number | null;
  valorUnitarioHomologado: number | null;
  fornecedor: string | null;
  fornecedorNi: string | null;
  unidade: string | null;
  quantidadeHomologada: number | null;
  valorTotalHomologado: number | null;
};

const texto = (value: unknown) => {
  const t = value === null || value === undefined ? '' : String(value).trim();
  return t || null;
};
const numero = (value: unknown) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** Código da modalidade no Compras.gov (o mesmo usado dentro do `idCompra`). */
export function codigoModalidade(tipoContratacao: string | null): string {
  const tipo = (tipoContratacao ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return tipo.startsWith('concorrencia') ? '03'
    : tipo.startsWith('dispensa') ? '06'
      : tipo.startsWith('inexigibilidade') ? '07'
        : '05';
}

/** Na maioria das vezes a compra herda o número da IRP: UASG + modalidade (2) + número (5) + ano. */
export function idCompraDaIrp(uasg: string, ano: number, sequencial: number, tipoContratacao: string | null): string {
  return `${uasg}${codigoModalidade(tipoContratacao)}${String(sequencial).padStart(5, '0')}${ano}`;
}

/**
 * A API guarda o histórico: o mesmo item vem uma vez "Em andamento" e outra com o
 * resultado. Vale a linha atualizada por último; no empate, a que já tem resultado.
 */
function itensAtuais(linhas: Raw[]): Raw[] {
  const porItem = new Map<number, Raw>();
  const atualizada = (row: Raw) => texto(row.dataAtualizacaoPncp) ?? '';
  for (const linha of linhas) {
    const n = numero(linha.numeroItemCompra) ?? numero(linha.numeroItemPncp);
    if (n === null) continue;
    const atual = porItem.get(n);
    const ordem = atual ? atualizada(linha).localeCompare(atualizada(atual)) : 1;
    if (ordem > 0 || (ordem === 0 && String(atual?.situacaoCompraItem) === ITEM_EM_ANDAMENTO)) porItem.set(n, linha);
  }
  return [...porItem.entries()].sort(([a], [b]) => a - b).map(([, linha]) => linha);
}

const digitos = (value: unknown) => String(value ?? '').replace(/\D/g, '').replace(/^0+/, '');

/** Compara só os dígitos: "7086/2026" e "07086/2026" são o mesmo processo. */
export function mesmoProcesso(a: unknown, b: unknown): boolean {
  const da = digitos(a);
  return da.length >= 6 && da === digitos(b);
}

const cancelada = (compra: Raw) => /revogad|anulad/i.test(texto(compra.situacaoCompraNomePncp) ?? '');
const maisRecente = (campo: string) => (a: Raw, b: Raw) => (texto(b[campo]) ?? '').localeCompare(texto(a[campo]) ?? '');

export type LigacaoPregao = { compra: Raw; ligacao: 'numero-e-processo' | 'numero' | 'processo' };

/** Compra com o número da IRP; o processo igual confirma a ligação. */
export function ligarPorNumero(compras: unknown[], processoIrp: string | null): LigacaoPregao | null {
  const compra = (compras as Raw[])
    .filter((row) => row && row.contratacaoExcluida !== true)
    .sort(maisRecente('dataAtualizacaoPncp'))[0];
  if (!compra) return null;
  return { compra, ligacao: mesmoProcesso(processoIrp, compra.processo) ? 'numero-e-processo' : 'numero' };
}

/** Falta a compra com o número da IRP, ou ela foi cancelada e pode ter sido refeita com outro. */
export function precisaProcurarPorProcesso(ligada: LigacaoPregao | null): boolean {
  return !ligada || cancelada(ligada.compra);
}

/** Entre as compras da UASG, a do mesmo processo: primeiro as não canceladas, depois a mais recente. */
export function ligarPorProcesso(comprasDaUasg: unknown[], processoIrp: string | null): LigacaoPregao | null {
  const compra = (comprasDaUasg as Raw[])
    .filter((row) => row && row.contratacaoExcluida !== true && mesmoProcesso(processoIrp, row.processo))
    .sort((a, b) => Number(cancelada(a)) - Number(cancelada(b)) || maisRecente('dataPublicacaoPncp')(a, b))[0];
  return compra ? { compra, ligacao: 'processo' } : null;
}

/** Colunas de `irp_pregoes` a partir da compra encontrada e dos itens dela. */
export function montarPregao({ compra, ligacao }: LigacaoPregao, linhasItens: unknown[]) {
  const linhas = itensAtuais(linhasItens as Raw[]);
  const contar = (codigo: string) => linhas.filter((row) => String(row.situacaoCompraItem) === codigo).length;
  const itens: ItemPregao[] = linhas.map((row) => ({
    numero: (numero(row.numeroItemCompra) ?? numero(row.numeroItemPncp))!,
    descricao: texto(row.descricaoResumida),
    situacao: texto(row.situacaoCompraItemNome),
    quantidade: numero(row.quantidade),
    valorUnitarioEstimado: row.orcamentoSigiloso === true ? null : numero(row.valorUnitarioEstimado),
    valorUnitarioHomologado: numero(row.valorUnitarioResultado),
    fornecedor: texto(row.nomeFornecedor),
    fornecedorNi: texto(row.codFornecedor),
    unidade: texto(row.unidadeMedida),
    quantidadeHomologada: numero(row.quantidadeResultado),
    valorTotalHomologado: numero(row.valorTotalResultado),
  }));

  return {
    publicado: true,
    id_compra: texto(compra.idCompra),
    ligacao,
    modalidade: texto(compra.modalidadeNome),
    numero_controle_pncp: texto(compra.numeroControlePNCP),
    processo: texto(compra.processo),
    objeto: texto(compra.objetoCompra),
    situacao_compra: texto(compra.situacaoCompraNomePncp),
    valor_estimado: numero(compra.valorTotalEstimado),
    valor_homologado: numero(compra.valorTotalHomologado),
    data_publicacao: texto(compra.dataPublicacaoPncp),
    data_abertura_propostas: texto(compra.dataAberturaPropostaPncp),
    data_encerramento_propostas: texto(compra.dataEncerramentoPropostaPncp),
    total_itens: linhas.length,
    itens_homologados: contar(ITEM_HOMOLOGADO),
    itens_desertos: contar(ITEM_DESERTO),
    itens_fracassados: contar(ITEM_FRACASSADO),
    itens_cancelados: contar(ITEM_CANCELADO),
    itens,
    encerrado: cancelada(compra)
      || (linhas.length > 0 && contar(ITEM_EM_ANDAMENTO) === 0),
  };
}
