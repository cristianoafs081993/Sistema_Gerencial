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

// ---------------------------------------------------------------------------
// Movimentações por período
// ---------------------------------------------------------------------------

export const MOVIMENTACOES_TIMEZONE = 'America/Sao_Paulo';
export const MOVIMENTACOES_MAX_DIAS = 31;

/** Data (AAAA-MM-DD) no fuso de Brasília para um instante. */
export function toSaoPauloDate(value: string | number | Date | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: MOVIMENTACOES_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/** Converte "dd/mm/aaaa" (formato do histórico do SIAFI) em "aaaa-mm-dd". */
export function parseBrDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  return Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) ? null : iso;
}

function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function diasEntre(desde: string, ate: string) {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
}

/** Período padrão: de ontem até hoje, no fuso de Brasília. */
export function resolvePeriodo(desde: string | null, ate: string | null, nowMs = Date.now()) {
  const hoje = toSaoPauloDate(nowMs) as string;
  const fim = ate ?? (desde && desde > hoje ? desde : hoje);
  const inicio = desde ?? addDays(fim, -1);
  return { desde: inicio, ate: fim };
}

/** Início do dia `desde` em Brasília (UTC-3, sem horário de verão desde 2019), em ISO UTC. */
export function periodoInicioUtc(desde: string) {
  return `${desde}T03:00:00.000Z`;
}

export function isInPeriodo(isoDate: string | null | undefined, desde: string, ate: string) {
  return Boolean(isoDate) && (isoDate as string) >= desde && (isoDate as string) <= ate;
}

export type OperacaoHistorico = {
  data: string;
  operacao: string | null;
  valor: number;
};

/** Operações do histórico do empenho (data dd/mm/aaaa) que caem no período. */
export function operacoesNoPeriodo(historico: unknown, desde: string, ate: string): OperacaoHistorico[] {
  if (!Array.isArray(historico)) return [];
  const result: OperacaoHistorico[] = [];
  for (const entry of historico) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const data = parseBrDate(row.data);
    if (!data || !isInPeriodo(data, desde, ate)) continue;
    result.push({
      data,
      operacao: typeof row.operacao === 'string' ? row.operacao : null,
      valor: roundMoney(toNumber(row.valorTotal ?? row.valor_total ?? row.valor)),
    });
  }
  return result.sort((a, b) => a.data.localeCompare(b.data));
}

/** Diz por que um registro entrou no período: emitido, importado no SIAGES ou com operação no período. */
export function motivosNoPeriodo(params: {
  createdAt?: string | null;
  emissao?: string | null;
  operacoes?: number;
  desde: string;
  ate: string;
}) {
  const motivos: string[] = [];
  if (isInPeriodo(params.emissao ?? null, params.desde, params.ate)) motivos.push('emitido no período');
  if (isInPeriodo(toSaoPauloDate(params.createdAt), params.desde, params.ate)) motivos.push('importado no período');
  if ((params.operacoes ?? 0) > 0) motivos.push('operação no período');
  return motivos;
}
