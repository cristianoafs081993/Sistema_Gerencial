import { supabase } from '@/lib/supabase';
import { contratosApiService, type ContratoApiEmpenhoRow, type ContratoApiPublicLiquidacaoRow, type ContratoApiRow } from '@/services/contratosApi';
import { contratosService } from '@/services/contratos';
import { empenhosService } from '@/services/empenhos';
import type { Contrato, ContratoEmpenho, Empenho, SuapProcesso } from '@/types';
import { buildEmpenhoLookupKeys, normalizeContratoNumero } from '@/utils/contratosSync';
import { getRapBaseVigente, getRapReferenceYear, getRapSaldoAtual } from '@/utils/rapMetrics';
import type { SupabaseClient } from '@supabase/supabase-js';

export type SuapProcessFinanceSummaryStatus =
  | 'ready'
  | 'missing-process'
  | 'missing-beneficiary'
  | 'empty';

export type SuapProcessFinanceSummary = {
  status: SuapProcessFinanceSummaryStatus;
  processo?: {
    id: string;
    suapId: string;
    numero?: string;
  };
  beneficiario?: {
    nome?: string;
    documento?: string;
  };
  contrato?: {
    numero: string;
    apiContratoId?: number;
  };
  escopoContrato: boolean;
  totais: {
    empenhado: number;
    saldo: number;
  };
  empenhos: SuapProcessFinanceEmpenho[];
};

export type SuapProcessFinanceEmpenho = {
  id: string;
  numero: string;
  origem: 'local' | 'contratos_api';
  descricao?: string;
  contratoNumero?: string;
  dataEmissao?: string;
  empenhado: number;
  saldo: number;
  liquidacoes: SuapProcessFinanceLiquidacao[];
};

export type SuapProcessFinanceLiquidacao = {
  id: string;
  numero?: string;
  situacao?: string;
  valor?: number;
  data?: string;
};

type BuildFinanceSummaryInput = {
  processo: SuapProcesso | null;
  empenhos: Empenho[];
  contratos: Contrato[];
  contratosEmpenhos: ContratoEmpenho[];
  contratosApi: ContratoApiRow[];
  contratosApiEmpenhos: ContratoApiEmpenhoRow[];
  liquidacoesPorEmpenho?: Map<string, ContratoApiPublicLiquidacaoRow[]>;
};

const normalizeDigits = (value: unknown) => String(value ?? '').replace(/\D/g, '');

const normalizeText = (value: unknown) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const normalizeEmpenhoRef = (value: unknown) =>
  String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

const buildEmpenhoRefKeys = (value: unknown) => {
  const keys = new Set(buildEmpenhoLookupKeys(value));
  const normalized = normalizeEmpenhoRef(value);
  if (normalized) keys.add(normalized);
  if (normalized.length >= 12) keys.add(normalized.slice(-12));
  return keys;
};

const toNumber = (value: unknown) => {
  if (value == null || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const parsed = Number(
    String(value)
      .trim()
      .replace(/\./g, '')
      .replace(',', '.')
      .replace(/[^\d.-]/g, ''),
  );
  return Number.isFinite(parsed) ? parsed : 0;
};

const toOptionalNumber = (value: unknown) => {
  const parsed = toNumber(value);
  return parsed === 0 && (value == null || value === '') ? undefined : parsed;
};

const getRawNumber = (rawData: Record<string, unknown> | null | undefined, key: string) =>
  rawData && typeof rawData === 'object' ? toOptionalNumber(rawData[key]) : undefined;

const getApiEmpenhoNumber = (
  empenho: ContratoApiEmpenhoRow,
  dbKey: keyof ContratoApiEmpenhoRow,
  rawKey: string,
) => {
  const fromDb = toOptionalNumber(empenho[dbKey]);
  if (fromDb !== undefined) return Math.max(0, fromDb);
  const fromRaw = getRawNumber(empenho.raw_data, rawKey);
  return fromRaw === undefined ? undefined : Math.max(0, fromRaw);
};

const getApiEmpenhoYear = (empenho: ContratoApiEmpenhoRow) => {
  const match = empenho.numero.match(/^(\d{4})NE/i);
  if (match) return Number(match[1]);
  if (!empenho.data_emissao) return new Date().getFullYear();
  const parsed = new Date(empenho.data_emissao);
  return Number.isNaN(parsed.getTime()) ? new Date().getFullYear() : parsed.getFullYear();
};

const getApiRapLiquidadoPago = (empenho: ContratoApiEmpenhoRow) =>
  (getApiEmpenhoNumber(empenho, 'rp_liquidado', 'rpliquidado') ?? 0) +
  (getApiEmpenhoNumber(empenho, 'rp_pago', 'rppago') ?? 0);

const getApiRapBase = (empenho: ContratoApiEmpenhoRow) => {
  const rpInscritoApi = getApiEmpenhoNumber(empenho, 'rp_inscrito', 'rpinscrito') ?? 0;
  const rpALiquidarApi = getApiEmpenhoNumber(empenho, 'rp_a_liquidar', 'rpaliquidar') ?? 0;
  const rpAPagarApi = getApiEmpenhoNumber(empenho, 'rp_a_pagar', 'rpapagar') ?? 0;
  const rpLiquidadoPagoApi = getApiRapLiquidadoPago(empenho);

  if (rpInscritoApi > 0) return rpInscritoApi;
  if (rpALiquidarApi > 0) return rpALiquidarApi;
  return rpLiquidadoPagoApi + rpAPagarApi;
};

const isApiRapEmpenho = (empenho: ContratoApiEmpenhoRow) =>
  getApiEmpenhoYear(empenho) < new Date().getFullYear() ||
  getApiRapBase(empenho) > 0 ||
  getApiRapLiquidadoPago(empenho) > 0;

const getApiSaldo = (empenho: ContratoApiEmpenhoRow) => {
  if (isApiRapEmpenho(empenho)) {
    const rpAPagarDbApi = getApiEmpenhoNumber(empenho, 'rp_a_pagar', 'rpapagar');
    if (rpAPagarDbApi !== undefined) return rpAPagarDbApi;
    return Math.max(0, getApiRapBase(empenho) - getApiRapLiquidadoPago(empenho));
  }

  return getApiEmpenhoNumber(empenho, 'valor_a_liquidar', 'valoraliquidar') ?? 0;
};

const getLocalEmpenhado = (empenho: Empenho, rapReferenceYear: number) => {
  if (empenho.tipo === 'rap') return getRapBaseVigente(empenho, rapReferenceYear);
  return empenho.valor || 0;
};

const getLocalSaldo = (empenho: Empenho, rapReferenceYear: number) => {
  if (empenho.tipo === 'rap') return getRapSaldoAtual(empenho, rapReferenceYear);
  return (empenho.valor || 0) - (empenho.valorLiquidado || 0);
};

const getProcessContratoNumero = (processo: SuapProcesso) =>
  normalizeContratoNumero(processo.contrato || processo.dadosCompletos?.contrato_numero || '');

const isSameBeneficiario = (
  candidateName: unknown,
  candidateDocument: unknown,
  beneficiaryName: string | undefined,
  beneficiaryDocument: string | undefined,
) => {
  const candidateDocumentDigits = normalizeDigits(candidateDocument);
  if (beneficiaryDocument && candidateDocumentDigits) return candidateDocumentDigits === beneficiaryDocument;

  const candidateText = normalizeText(candidateName);
  const beneficiaryText = normalizeText(beneficiaryName);
  if (!candidateText || !beneficiaryText) return false;
  return candidateText === beneficiaryText || candidateText.includes(beneficiaryText) || beneficiaryText.includes(candidateText);
};

const resolveLocalContrato = (contratos: Contrato[], contratoNumero: string) => {
  if (!contratoNumero) return null;
  return contratos.find((contrato) => normalizeContratoNumero(contrato.numero) === contratoNumero) ?? null;
};

const resolveLocalEmpenhosForContrato = (
  contrato: Contrato | null,
  empenhos: Empenho[],
  contratosEmpenhos: ContratoEmpenho[],
  suapEmpenhoRefs: string[],
) => {
  const explicitRefs = new Set(suapEmpenhoRefs.flatMap((ref) => Array.from(buildEmpenhoRefKeys(ref))));
  const linkedRefs = new Set(
    contrato
      ? contratosEmpenhos
        .filter((link) => link.contrato_id === contrato.id)
        .flatMap((link) => [String(link.empenho_id ?? '').trim(), ...Array.from(buildEmpenhoRefKeys(link.empenho_id))])
        .filter(Boolean)
      : [],
  );

  if (explicitRefs.size === 0 && linkedRefs.size === 0) return [];

  return empenhos.filter((empenho) => {
    const keys = buildEmpenhoRefKeys(empenho.numero);
    return Array.from(keys).some((key) => explicitRefs.has(key) || linkedRefs.has(key)) ||
      (contrato ? linkedRefs.has(empenho.id) : false);
  });
};

const resolveApiContratos = (
  contratosApi: ContratoApiRow[],
  contratoNumero: string,
  beneficiaryName: string | undefined,
  beneficiaryDocument: string | undefined,
) => {
  return contratosApi.filter((contrato) => {
    if (contratoNumero && normalizeContratoNumero(contrato.numero) !== contratoNumero) return false;
    return isSameBeneficiario(contrato.fornecedor_nome, contrato.fornecedor_documento, beneficiaryName, beneficiaryDocument);
  });
};

const normalizeLiquidacaoSituacao = (value: unknown) => {
  const text = String(value ?? '').trim();
  if (!text) return undefined;
  return normalizeText(text).includes('pag') ? 'Liquidada' : text;
};

const getLiquidacoesForEmpenho = (
  liquidacoesPorEmpenho: Map<string, ContratoApiPublicLiquidacaoRow[]> | undefined,
  numero: string,
  contratoNumero: string,
) => {
  const lookupKeys = new Set(buildEmpenhoRefKeys(numero));
  const rows = Array.from(liquidacoesPorEmpenho ?? new Map<string, ContratoApiPublicLiquidacaoRow[]>())
    .filter(([key]) => Array.from(buildEmpenhoRefKeys(key)).some((keyAlias) => lookupKeys.has(keyAlias)))
    .flatMap(([, matchingRows]) => matchingRows);
  return rows
    .filter((row) => !contratoNumero || normalizeContratoNumero(row.contrato_numero) === contratoNumero)
    .map((row) => ({
      id: `${row.contrato_api_id}:${row.fatura_id}:${row.empenho_numero}:${row.numero_instrumento_cobranca ?? ''}`,
      numero: row.numero_instrumento_cobranca ?? undefined,
      situacao: normalizeLiquidacaoSituacao(row.situacao),
      valor: row.valor_liquido ?? row.valor_bruto ?? row.valor_empenho ?? undefined,
      data: row.data_liquidacao ?? row.data_emissao ?? row.data_pagamento ?? undefined,
    }));
};


const byEmpenhoSort = (left: SuapProcessFinanceEmpenho, right: SuapProcessFinanceEmpenho) =>
  right.saldo - left.saldo || right.empenhado - left.empenhado || left.numero.localeCompare(right.numero);

export function buildSuapProcessFinanceSummary(input: BuildFinanceSummaryInput): SuapProcessFinanceSummary {
  const { processo } = input;
  const emptyTotals = { empenhado: 0, saldo: 0 };
  if (!processo) return { status: 'missing-process', escopoContrato: false, totais: emptyTotals, empenhos: [] };

  const beneficiaryDocument = normalizeDigits(processo.cpfCnpj) || undefined;
  const beneficiaryName = processo.beneficiario?.trim() || undefined;
  const contratoNumero = getProcessContratoNumero(processo);

  const base = {
    processo: { id: processo.id, suapId: processo.suapId, numero: processo.numProcesso },
    beneficiario: { nome: beneficiaryName, documento: beneficiaryDocument },
    contrato: contratoNumero ? { numero: contratoNumero } : undefined,
    escopoContrato: Boolean(contratoNumero),
  };

  if (!beneficiaryDocument && !beneficiaryName) {
    return { ...base, status: 'missing-beneficiary', totais: emptyTotals, empenhos: [] };
  }

  const localContrato = resolveLocalContrato(input.contratos, contratoNumero);
  const suapEmpenhoRefs = processo.dadosCompletos?.empenhos ?? [];
  const localEmpenhos = contratoNumero
    ? resolveLocalEmpenhosForContrato(localContrato, input.empenhos, input.contratosEmpenhos, suapEmpenhoRefs)
    : input.empenhos.filter((empenho) =>
      isSameBeneficiario(empenho.favorecidoNome, empenho.favorecidoDocumento, beneficiaryName, beneficiaryDocument),
    );

  const localEmpenhoKeys = new Set(localEmpenhos.flatMap((empenho) => Array.from(buildEmpenhoRefKeys(empenho.numero))));
  const apiContratos = resolveApiContratos(input.contratosApi, contratoNumero, beneficiaryName, beneficiaryDocument);
  const apiContratoIds = new Set(apiContratos.map((contrato) => contrato.id));
  const contratoNumeroByApiId = new Map(apiContratos.map((contrato) => [contrato.id, normalizeContratoNumero(contrato.numero)] as const));
  const uniqueApiContratoNumericIds = Array.from(new Set(
    apiContratos
      .map((contrato) => Number(contrato.api_contrato_id))
      .filter((id) => Number.isInteger(id) && id > 0),
  ));
  const resolvedApiContratoId = uniqueApiContratoNumericIds.length === 1 ? uniqueApiContratoNumericIds[0] : undefined;
  const resolvedContrato = base.contrato
    ? { ...base.contrato, ...(resolvedApiContratoId ? { apiContratoId: resolvedApiContratoId } : {}) }
    : undefined;

  const apiEmpenhos = input.contratosApiEmpenhos.filter((empenho) => {
    if (!apiContratoIds.has(empenho.contrato_api_id)) return false;
    const keys = buildEmpenhoRefKeys(empenho.numero);
    return !Array.from(keys).some((key) => localEmpenhoKeys.has(key));
  });

  const rapReferenceYear = getRapReferenceYear(input.empenhos);

  const mappedLocal: SuapProcessFinanceEmpenho[] = localEmpenhos.map((empenho) => {
    const empenhado = getLocalEmpenhado(empenho, rapReferenceYear);
    const saldo = getLocalSaldo(empenho, rapReferenceYear);
    const liquidacoes = getLiquidacoesForEmpenho(input.liquidacoesPorEmpenho, empenho.numero, contratoNumero);
    return {
      id: empenho.id,
      numero: empenho.numero,
      origem: 'local',
      descricao: empenho.descricao,
      contratoNumero: contratoNumero || undefined,
      dataEmissao: empenho.dataEmpenho instanceof Date ? empenho.dataEmpenho.toISOString().slice(0, 10) : undefined,
      empenhado,
      saldo,
      liquidacoes,
    };
  });

  const mappedApi: SuapProcessFinanceEmpenho[] = apiEmpenhos.map((empenho) => {
    const empenhado = getApiEmpenhoNumber(empenho, 'valor_empenhado', 'valorempenhado') ?? 0;
    const saldo = getApiSaldo(empenho);
    const liquidacoes = getLiquidacoesForEmpenho(input.liquidacoesPorEmpenho, empenho.numero, contratoNumero);

    return {
      id: empenho.id,
      numero: empenho.numero,
      origem: 'contratos_api',
      descricao: empenho.credor ?? undefined,
      contratoNumero: contratoNumeroByApiId.get(empenho.contrato_api_id) || undefined,
      dataEmissao: empenho.data_emissao ?? undefined,
      empenhado,
      saldo,
      liquidacoes,
    };
  });

  const empenhos = [...mappedLocal, ...mappedApi].sort(byEmpenhoSort);
  const totais = empenhos.reduce((acc, empenho) => ({
    empenhado: acc.empenhado + empenho.empenhado,
    saldo: acc.saldo + empenho.saldo,
  }), emptyTotals);

  return { ...base, ...(resolvedContrato ? { contrato: resolvedContrato } : {}), status: empenhos.length > 0 ? 'ready' : 'empty', totais, empenhos };
}

async function loadLiquidacoesForEmpenhos(
  empenhoNumeros: string[],
  client: SupabaseClient = supabase,
  campusUasg?: string,
) {
  const rowsByEmpenho = new Map<string, ContratoApiPublicLiquidacaoRow[]>();
  const numerosUnicos = Array.from(new Set(empenhoNumeros.map((numero) => String(numero ?? '').trim()).filter(Boolean)));
  if (numerosUnicos.length === 0) return rowsByEmpenho;

  try {
    const rows = campusUasg
      ? await contratosApiService.getLiquidacoesPublicasPorEmpenhos(numerosUnicos, [campusUasg, '158155'], client)
      : await contratosApiService.getLiquidacoesPublicasPorEmpenhos(numerosUnicos, undefined, client);
    for (const row of rows) {
      const key = normalizeEmpenhoRef(row.empenho_numero);
      rowsByEmpenho.set(key, [...(rowsByEmpenho.get(key) ?? []), row]);
    }
  } catch (error) {
    console.warn('suapProcessFinanceService: liquidacoes indisponiveis', error);
  }

  return rowsByEmpenho;
}

export const suapProcessFinanceService = {
  async getSummaryBySuapId(
    suapId: string,
    client: SupabaseClient = supabase,
    campusUasg?: string,
  ): Promise<SuapProcessFinanceSummary> {
    const { suapProcessosService } = await import('@/services/suapProcessos');
    const processo = await suapProcessosService.getBySuapId(suapId, client);
    if (!processo) return buildSuapProcessFinanceSummary({
      processo: null,
      empenhos: [],
      contratos: [],
      contratosEmpenhos: [],
      contratosApi: [],
      contratosApiEmpenhos: [],
    });

    const [empenhos, contratos, contratosEmpenhos, contratosApi] = await Promise.all([
      empenhosService.getAll(campusUasg, client),
      contratosService.getContratos(campusUasg, client),
      contratosService.getContratosEmpenhos(campusUasg, client),
      contratosApiService.getContratosApi(false, campusUasg, client),
    ]);
    const contratoNumero = getProcessContratoNumero(processo);
    const beneficiaryDocument = normalizeDigits(processo.cpfCnpj) || undefined;
    const beneficiaryName = processo.beneficiario?.trim() || undefined;
    const matchingApiContratos = resolveApiContratos(contratosApi, contratoNumero, beneficiaryName, beneficiaryDocument);
    const contratosApiEmpenhos = await contratosApiService.getEmpenhosApi(
      matchingApiContratos.map((contrato) => contrato.id),
      undefined,
      client,
    );
    const preliminary = buildSuapProcessFinanceSummary({
      processo,
      empenhos,
      contratos,
      contratosEmpenhos,
      contratosApi,
      contratosApiEmpenhos,
    });
    const liquidacoesPorEmpenho = await loadLiquidacoesForEmpenhos(
      preliminary.empenhos.map((empenho) => empenho.numero),
      client,
      campusUasg,
    );

    return buildSuapProcessFinanceSummary({
      processo,
      empenhos,
      contratos,
      contratosEmpenhos,
      contratosApi,
      contratosApiEmpenhos,
      liquidacoesPorEmpenho,
    });
  },

  async ping() {
    const { error } = await supabase.from('processos').select('id').limit(1);
    if (error) throw error;
  },
};
