// Regras puras das tools MCP do SIAGES (agregações e formatação).
// Sem dependências do Deno para poder ser testado pelo Vitest.

export type EmpenhoResumoRow = {
  valor: number | string | null;
  status: string | null;
  tipo: string | null;
  data_empenho: string | null;
  valor_liquidado?: number | string | null;
  valor_liquidado_oficial?: number | string | null;
  valor_pago_oficial?: number | string | null;
  rap_inscrito?: number | string | null;
  rap_a_liquidar?: number | string | null;
  rap_liquidado?: number | string | null;
  rap_pago?: number | string | null;
  natureza_despesa?: string | null;
  componente_funcional?: string | null;
  plano_interno?: string | null;
  origem_recurso?: string | null;
};

export type AtividadeResumoRow = {
  valor_total: number | string | null;
  natureza_despesa?: string | null;
  componente_funcional?: string | null;
  plano_interno?: string | null;
  origem_recurso?: string | null;
};

export const RESUMO_GROUP_FIELDS = ['natureza_despesa', 'componente_funcional', 'plano_interno', 'origem_recurso'] as const;
export type ResumoGroupField = typeof RESUMO_GROUP_FIELDS[number];

export function toNumber(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  const parsed = typeof value === 'number' ? value : Number(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function liquidadoDe(row: EmpenhoResumoRow) {
  if (row.valor_liquidado_oficial !== null && row.valor_liquidado_oficial !== undefined && row.valor_liquidado_oficial !== '') {
    return toNumber(row.valor_liquidado_oficial);
  }
  return toNumber(row.valor_liquidado);
}

function yearOf(date: string | null) {
  if (!date) return null;
  const match = /^(\d{4})/.exec(date);
  return match ? Number(match[1]) : null;
}

type Totais = { planejado: number; empenhado: number; liquidado: number; pago: number; quantidade_empenhos: number };

function emptyTotais(): Totais {
  return { planejado: 0, empenhado: 0, liquidado: 0, pago: 0, quantidade_empenhos: 0 };
}

function finalizeTotais(totais: Totais) {
  const planejado = roundMoney(totais.planejado);
  const empenhado = roundMoney(totais.empenhado);
  return {
    planejado,
    empenhado,
    liquidado: roundMoney(totais.liquidado),
    pago: roundMoney(totais.pago),
    saldo_a_empenhar: roundMoney(planejado - empenhado),
    percentual_empenhado: planejado > 0 ? Math.round((empenhado / planejado) * 10000) / 100 : null,
    quantidade_empenhos: totais.quantidade_empenhos,
  };
}

/**
 * Resumo do exercício: planejado (atividades) x empenhado, liquidado e pago (empenhos do exercício,
 * sem cancelados) e restos a pagar à parte. `ano` filtra empenhos do exercício pela data de emissão.
 */
export function summarizeOrcamento(params: {
  atividades: AtividadeResumoRow[];
  empenhos: EmpenhoResumoRow[];
  ano: number | null;
  groupBy: ResumoGroupField | null;
}) {
  const total = emptyTotais();
  const groups = new Map<string, Totais>();
  const groupKey = (row: { [key: string]: unknown }) => {
    if (!params.groupBy) return null;
    const value = row[params.groupBy];
    return typeof value === 'string' && value.trim() ? value.trim() : '(não informado)';
  };
  const bucket = (key: string | null) => {
    if (key === null) return null;
    let current = groups.get(key);
    if (!current) {
      current = emptyTotais();
      groups.set(key, current);
    }
    return current;
  };

  for (const atividade of params.atividades) {
    const value = toNumber(atividade.valor_total);
    total.planejado += value;
    const target = bucket(groupKey(atividade));
    if (target) target.planejado += value;
  }

  const rap = { quantidade: 0, inscrito: 0, a_liquidar: 0, liquidado: 0, pago: 0 };

  for (const empenho of params.empenhos) {
    if (empenho.status === 'cancelado') continue;
    if (empenho.tipo === 'rap') {
      rap.quantidade += 1;
      rap.inscrito += toNumber(empenho.rap_inscrito);
      rap.a_liquidar += toNumber(empenho.rap_a_liquidar);
      rap.liquidado += toNumber(empenho.rap_liquidado);
      rap.pago += toNumber(empenho.rap_pago);
      continue;
    }
    if (params.ano !== null && yearOf(empenho.data_empenho) !== params.ano) continue;

    const valor = toNumber(empenho.valor);
    const liquidado = liquidadoDe(empenho);
    const pago = toNumber(empenho.valor_pago_oficial);
    total.empenhado += valor;
    total.liquidado += liquidado;
    total.pago += pago;
    total.quantidade_empenhos += 1;

    const target = bucket(groupKey(empenho));
    if (target) {
      target.empenhado += valor;
      target.liquidado += liquidado;
      target.pago += pago;
      target.quantidade_empenhos += 1;
    }
  }

  const porGrupo = params.groupBy
    ? Array.from(groups.entries())
      .map(([chave, totais]): Record<string, string | number | null> => ({ [params.groupBy as string]: chave, ...finalizeTotais(totais) }))
      .sort((a, b) => Number(b.empenhado) - Number(a.empenhado) || Number(b.planejado) - Number(a.planejado))
    : undefined;

  return {
    exercicio: finalizeTotais(total),
    restos_a_pagar: {
      quantidade_empenhos: rap.quantidade,
      inscrito: roundMoney(rap.inscrito),
      a_liquidar: roundMoney(rap.a_liquidar),
      liquidado: roundMoney(rap.liquidado),
      pago: roundMoney(rap.pago),
    },
    ...(porGrupo ? { por_grupo: porGrupo } : {}),
  };
}

// ---------------------------------------------------------------------------
// Licitações e atas
// ---------------------------------------------------------------------------

export type LicitacaoRow = Record<string, unknown> & {
  numero_controle_pncp: string;
  raw_data?: Record<string, unknown> | null;
};

export const LICITACAO_LIST_COLUMNS = [
  'numero_controle_pncp',
  'ano_compra',
  'numero_compra',
  'processo',
  'objeto_compra',
  'modalidade_nome',
  'situacao_compra_nome',
  'uasg_codigo',
  'uasg_nome',
  'valor_total_estimado',
  'valor_total_homologado',
  'srp',
  'data_publicacao_pncp',
  'data_abertura_proposta',
  'data_encerramento_proposta',
  'data_atualizacao',
].join(',');

export function pncpLink(numeroControle: string | null | undefined) {
  // Formato do número de controle: CNPJ-1-SEQUENCIAL/ANO, ex.: 10877412000168-1-000123/2026
  const match = /^(\d{14})-\d+-(\d+)\/(\d{4})$/.exec(String(numeroControle || '').trim());
  if (!match) return null;
  return `https://pncp.gov.br/app/editais/${match[1]}/${match[3]}/${Number(match[2])}`;
}

export function mapLicitacaoResumo(row: Record<string, unknown>) {
  return {
    ...row,
    link_pncp: pncpLink(row.numero_controle_pncp as string),
  };
}

type PncpItem = Record<string, unknown>;

/** Itens que o PNCP devolveu numa busca por item ficam em `raw_data.itens`; nem toda licitação os tem. */
export function extractLicitacaoItens(rawData: unknown, limit = 100): { itens: PncpItem[]; total: number } {
  const raw = rawData && typeof rawData === 'object' ? rawData as Record<string, unknown> : {};
  const list = Array.isArray(raw.itens) ? raw.itens as PncpItem[] : [];
  const itens = list.slice(0, limit).map((item) => ({
    numero_item: item.numeroItem ?? item.numero_item ?? null,
    descricao: item.descricao ?? item.descricaoItem ?? null,
    quantidade: item.quantidade ?? null,
    unidade_medida: item.unidadeMedida ?? null,
    valor_unitario_estimado: item.valorUnitarioEstimado ?? null,
    valor_total: item.valorTotal ?? null,
    situacao: item.situacaoCompraItemNome ?? null,
  }));
  return { itens, total: list.length };
}

export function isAtaVigente(dataVigenciaFinal: string | null | undefined, today: string) {
  if (!dataVigenciaFinal) return false;
  return dataVigenciaFinal.slice(0, 10) >= today;
}

export function diasAteVencer(dataVigenciaFinal: string | null | undefined, nowMs = Date.now()) {
  if (!dataVigenciaFinal) return null;
  const end = Date.parse(dataVigenciaFinal);
  if (Number.isNaN(end)) return null;
  return Math.ceil((end - nowMs) / (24 * 60 * 60 * 1000));
}
