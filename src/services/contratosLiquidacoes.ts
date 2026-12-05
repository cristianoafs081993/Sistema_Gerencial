// Liquidações (faturas) do Contratos.gov por empenho, lidas das tabelas que o
// sync de contratos (sync-contratos-comprasnet) já mantém no banco.
//
// Antes, a Edge Function refresh-comprasnet-liquidacoes-cache varria a API
// pública inteira para cada empenho e guardava o resultado num cache próprio.
// Os mesmos dados já chegam por contratos_api_faturas/contratos_api_fatura_empenhos,
// então a leitura agora é uma consulta simples ao banco.
import type { SupabaseClient } from '@supabase/supabase-js';

import { fetchAllSupabasePages } from '@/lib/supabasePagination';
import { toDate } from '@/services/contratosApiMappers';
import { buildEmpenhoLookupKeys } from '@/utils/contratosSync';

export interface ContratoApiPublicLiquidacaoRow {
  contrato_api_id: number;
  contrato_numero: string | null;
  contrato_objeto: string | null;
  fatura_id: number;
  numero_instrumento_cobranca: string | null;
  situacao: string | null;
  valor_bruto: number | null;
  valor_liquido: number | null;
  data_emissao: string | null;
  data_vencimento: string | null;
  data_pagamento: string | null;
  data_liquidacao: string | null;
  processo: string | null;
  empenho_numero: string;
  valor_empenho: number | null;
  subelemento: string | null;
}

export type FaturaEmpenhoDbRow = {
  id: string;
  numero_empenho: string | null;
  valor_empenho: number | string | null;
  subelemento: string | null;
  empenho: { unidade_gestora: string | null } | null;
  fatura: {
    api_fatura_id: number | string | null;
    numero_instrumento_cobranca: string | null;
    situacao: string | null;
    valor_bruto: number | string | null;
    valor_liquido: number | string | null;
    data_emissao: string | null;
    data_vencimento: string | null;
    data_pagamento: string | null;
    processo: string | null;
    contratante: string | null;
    data_liquidacao: string | null;
  } | null;
  contrato: { api_contrato_id: number | string | null; numero: string | null; objeto: string | null } | null;
};

export const FATURA_EMPENHOS_LIQUIDACOES_SELECT = [
  'id',
  'numero_empenho',
  'valor_empenho',
  'subelemento',
  'empenho:contratos_api_empenhos(unidade_gestora)',
  'fatura:contratos_api_faturas!inner(api_fatura_id,numero_instrumento_cobranca,situacao,valor_bruto,valor_liquido,data_emissao,data_vencimento,data_pagamento,processo,contratante:raw_data->>contratante,data_liquidacao:raw_data->>data_liquidacao)',
  'contrato:contratos_api!inner(api_contrato_id,numero,objeto)',
].join(',');

const EMPENHOS_POR_CONSULTA = 100;

function toNullableNumber(value: unknown) {
  if (value == null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function extractUgCode(value: unknown) {
  return String(value ?? '').match(/\b\d{6}\b/)?.[0] ?? null;
}

export function canonicalEmpenhoKey(raw: unknown) {
  const keys = buildEmpenhoLookupKeys(raw);
  return keys.find((key) => /^\d{4}NE\d+$/i.test(key)) ?? keys[0] ?? '';
}

/**
 * Número de empenho só é único dentro da UG emitente (2026NE000023 existe em
 * vários campi). A linha vale para o campus exibido quando a UG do empenho é
 * a dele; sem empenho vinculado, vale a UG contratante da fatura.
 */
export function isLiquidacaoDoCampus(row: FaturaEmpenhoDbRow, campusUasg: string) {
  const ug = extractUgCode(row.empenho?.unidade_gestora) ?? extractUgCode(row.fatura?.contratante);
  return !ug || ug === campusUasg;
}

export function mapFaturaEmpenhoToLiquidacao(row: FaturaEmpenhoDbRow): ContratoApiPublicLiquidacaoRow | null {
  const fatura = row.fatura;
  const contrato = row.contrato;
  const faturaId = toNullableNumber(fatura?.api_fatura_id);
  const contratoApiId = toNullableNumber(contrato?.api_contrato_id);
  if (!fatura || !contrato || faturaId == null || contratoApiId == null) return null;

  return {
    contrato_api_id: contratoApiId,
    contrato_numero: contrato.numero ?? null,
    contrato_objeto: contrato.objeto ?? null,
    fatura_id: faturaId,
    numero_instrumento_cobranca: fatura.numero_instrumento_cobranca || null,
    situacao: fatura.situacao || null,
    valor_bruto: toNullableNumber(fatura.valor_bruto),
    valor_liquido: toNullableNumber(fatura.valor_liquido),
    data_emissao: fatura.data_emissao,
    data_vencimento: fatura.data_vencimento,
    data_pagamento: fatura.data_pagamento,
    data_liquidacao: toDate(fatura.data_liquidacao),
    processo: fatura.processo ?? null,
    empenho_numero: String(row.numero_empenho ?? '').trim(),
    valor_empenho: toNullableNumber(row.valor_empenho),
    subelemento: row.subelemento ?? null,
  };
}

export function buildLiquidacoesFromFaturaEmpenhos(rows: FaturaEmpenhoDbRow[], campusUasg: string) {
  const unique = new Map<string, ContratoApiPublicLiquidacaoRow>();
  for (const row of rows) {
    if (!isLiquidacaoDoCampus(row, campusUasg)) continue;
    const liquidacao = mapFaturaEmpenhoToLiquidacao(row);
    if (!liquidacao) continue;
    const key = `${liquidacao.contrato_api_id}:${liquidacao.fatura_id}:${canonicalEmpenhoKey(liquidacao.empenho_numero)}`;
    if (!unique.has(key)) unique.set(key, liquidacao);
  }

  return Array.from(unique.values()).sort((a, b) => {
    const dateA = a.data_emissao ? new Date(a.data_emissao).getTime() : 0;
    const dateB = b.data_emissao ? new Date(b.data_emissao).getTime() : 0;
    return dateB - dateA;
  });
}

export async function fetchLiquidacoesPorEmpenhos(
  client: SupabaseClient,
  numerosEmpenho: string[],
  campusUasg: string,
): Promise<ContratoApiPublicLiquidacaoRow[]> {
  const lookupKeys = Array.from(new Set(numerosEmpenho.flatMap((numero) => buildEmpenhoLookupKeys(numero)))).filter(Boolean);
  if (lookupKeys.length === 0) return [];

  const rows: FaturaEmpenhoDbRow[] = [];
  for (let index = 0; index < lookupKeys.length; index += EMPENHOS_POR_CONSULTA) {
    const keys = lookupKeys.slice(index, index + EMPENHOS_POR_CONSULTA);
    const { data, error } = await fetchAllSupabasePages<FaturaEmpenhoDbRow>((from, to) =>
      client
        .from('contratos_api_fatura_empenhos')
        .select(FATURA_EMPENHOS_LIQUIDACOES_SELECT)
        .in('numero_empenho', keys)
        .order('id', { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: FaturaEmpenhoDbRow[] | null; error: unknown }>,
    );
    if (error) throw error;
    rows.push(...(data ?? []));
  }

  return buildLiquidacoesFromFaturaEmpenhos(rows, campusUasg);
}
