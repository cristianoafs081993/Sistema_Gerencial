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

/** A compra herda o número da IRP: UASG + modalidade (2) + número (5) + ano. */
export function idCompraDaIrp(uasg: string, ano: number, sequencial: number, tipoContratacao: string | null): string {
  const tipo = (tipoContratacao ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const modalidade = tipo.startsWith('concorrencia') ? '03'
    : tipo.startsWith('dispensa') ? '06'
      : tipo.startsWith('inexigibilidade') ? '07'
        : '05';
  return `${uasg}${modalidade}${String(sequencial).padStart(5, '0')}${ano}`;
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

/** Colunas de `irp_pregoes` a partir das respostas da API; sem compra, `publicado` é falso. */
export function montarPregao(compras: unknown[], linhasItens: unknown[]) {
  const compra = (compras as Raw[])
    .filter((row) => row && row.contratacaoExcluida !== true)
    .sort((a, b) => (texto(b.dataAtualizacaoPncp) ?? '').localeCompare(texto(a.dataAtualizacaoPncp) ?? ''))[0];
  const linhas = compra ? itensAtuais(linhasItens as Raw[]) : [];
  const contar = (codigo: string) => linhas.filter((row) => String(row.situacaoCompraItem) === codigo).length;
  const situacaoCompra = texto(compra?.situacaoCompraNomePncp);
  const itens: ItemPregao[] = linhas.map((row) => ({
    numero: (numero(row.numeroItemCompra) ?? numero(row.numeroItemPncp))!,
    descricao: texto(row.descricaoResumida),
    situacao: texto(row.situacaoCompraItemNome),
    quantidade: numero(row.quantidade),
    valorUnitarioEstimado: row.orcamentoSigiloso === true ? null : numero(row.valorUnitarioEstimado),
    valorUnitarioHomologado: numero(row.valorUnitarioResultado),
    fornecedor: texto(row.nomeFornecedor),
  }));

  return {
    publicado: Boolean(compra),
    modalidade: texto(compra?.modalidadeNome),
    numero_controle_pncp: texto(compra?.numeroControlePNCP),
    processo: texto(compra?.processo),
    objeto: texto(compra?.objetoCompra),
    situacao_compra: situacaoCompra,
    valor_estimado: numero(compra?.valorTotalEstimado),
    valor_homologado: numero(compra?.valorTotalHomologado),
    data_publicacao: texto(compra?.dataPublicacaoPncp),
    data_abertura_propostas: texto(compra?.dataAberturaPropostaPncp),
    data_encerramento_propostas: texto(compra?.dataEncerramentoPropostaPncp),
    total_itens: linhas.length,
    itens_homologados: contar(ITEM_HOMOLOGADO),
    itens_desertos: contar(ITEM_DESERTO),
    itens_fracassados: contar(ITEM_FRACASSADO),
    itens_cancelados: contar(ITEM_CANCELADO),
    itens,
    encerrado: /revogad|anulad/i.test(situacaoCompra ?? '')
      || (linhas.length > 0 && contar(ITEM_EM_ANDAMENTO) === 0),
  };
}
