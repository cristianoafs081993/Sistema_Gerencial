// Reserva do sync de contratos: quando a API pública do Contratos.gov.br falha,
// os dados básicos dos contratos (vigência, valores, objeto) vêm do Portal de
// Dados Abertos do Compras.gov.br. Regras:
// - só atualiza contratos que já existem (nunca cria linha, nunca apaga);
// - não mexe em empenhos, faturas, itens nem histórico;
// - limpa o sync_fingerprint das linhas que mudou, para que a próxima
//   sincronização oficial regrave tudo por cima (o dado oficial tem a última palavra).

export const DADOS_ABERTOS_CONTRATOS_URL =
  'https://dadosabertos.compras.gov.br/modulo-contratos/1_consultarContratos';
export const DADOS_ABERTOS_MAX_DIAS = 365;
export const DADOS_ABERTOS_PAGE_SIZE = 500;
export const DADOS_ABERTOS_FALLBACK_SOURCE = 'dados_abertos';

export type DadosAbertosContrato = {
  codigoUnidadeGestora?: string | null;
  codigoUnidadeGestoraOrigemContrato?: string | null;
  numeroContrato?: string | null;
  niFornecedor?: string | null;
  objeto?: string | null;
  processo?: string | null;
  dataVigenciaInicial?: string | null;
  dataVigenciaFinal?: string | null;
  valorGlobal?: number | string | null;
  valorAcumulado?: number | string | null;
  contratoExcluido?: boolean | null;
  numeroControlePncpContrato?: string | null;
};

export type ContratoApiFallbackRow = {
  id: string;
  api_contrato_id: number;
  numero: string;
  unidade_codigo: string | null;
  unidade_origem_codigo: string | null;
  fornecedor_documento: string | null;
  objeto: string | null;
  processo: string | null;
  vigencia_fim: string | null;
  valor_global: number | string | null;
  valor_acumulado: number | string | null;
  vigencia_fim_derivada: string | null;
  situacao_derivada: boolean | null;
};

export type ContratoApiFallbackPatch = {
  id: string;
  values: Record<string, unknown>;
};

const onlyDigits = (value: unknown) => String(value ?? '').replace(/\D/g, '');
const dateOnly = (value: unknown) => {
  const text = String(value ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
};
const toNumber = (value: unknown) => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : null;
};

export function buildFallbackMatchKey(unidadeOrigem: unknown, numero: unknown, fornecedor: unknown) {
  const origem = onlyDigits(unidadeOrigem);
  const numeroNormalizado = String(numero ?? '').trim().toUpperCase();
  if (!origem || !numeroNormalizado) return null;
  return `${origem}|${numeroNormalizado}|${onlyDigits(fornecedor)}`;
}

/** Janelas de até 365 dias (limite do Dados Abertos), da mais recente para a mais antiga. */
export function buildDadosAbertosWindows(minInicio: string, hoje: string, maxDias = DADOS_ABERTOS_MAX_DIAS) {
  const windows: Array<{ min: string; max: string }> = [];
  const dayMs = 24 * 60 * 60 * 1000;
  const start = Date.parse(`${minInicio}T00:00:00Z`);
  let end = Date.parse(`${hoje}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return windows;
  while (end >= start) {
    const windowStart = Math.max(start, end - (maxDias - 1) * dayMs);
    windows.push({
      min: new Date(windowStart).toISOString().slice(0, 10),
      max: new Date(end).toISOString().slice(0, 10),
    });
    end = windowStart - dayMs;
  }
  return windows;
}

/**
 * Compara o que o SIAGES tem com o Dados Abertos e devolve só as mudanças.
 * Contratos excluídos, sem par ou ambíguos ficam de fora.
 */
export function buildDadosAbertosFallbackPatches(
  existing: ContratoApiFallbackRow[],
  remote: DadosAbertosContrato[],
  hoje: string,
): { patches: ContratoApiFallbackPatch[]; matched: number; unmatched: number } {
  const remoteByKey = new Map<string, DadosAbertosContrato | null>();
  for (const item of remote) {
    if (item.contratoExcluido) continue;
    const key = buildFallbackMatchKey(item.codigoUnidadeGestoraOrigemContrato, item.numeroContrato, item.niFornecedor);
    if (!key) continue;
    // Duas linhas com a mesma chave: ambíguo, não usa nenhuma.
    remoteByKey.set(key, remoteByKey.has(key) ? null : item);
  }

  const patches: ContratoApiFallbackPatch[] = [];
  let matched = 0;
  let unmatched = 0;
  for (const row of existing) {
    const key = buildFallbackMatchKey(row.unidade_origem_codigo, row.numero, row.fornecedor_documento);
    const item = key ? remoteByKey.get(key) : undefined;
    if (!item) {
      unmatched += 1;
      continue;
    }
    matched += 1;

    const values: Record<string, unknown> = {};
    const vigenciaFim = dateOnly(item.dataVigenciaFinal);
    if (vigenciaFim && vigenciaFim !== dateOnly(row.vigencia_fim)) values.vigencia_fim = vigenciaFim;

    const valorGlobal = toNumber(item.valorGlobal);
    if (valorGlobal !== null && valorGlobal !== toNumber(row.valor_global)) values.valor_global = valorGlobal;
    const valorAcumulado = toNumber(item.valorAcumulado);
    if (valorAcumulado !== null && valorAcumulado !== toNumber(row.valor_acumulado)) values.valor_acumulado = valorAcumulado;

    const objeto = String(item.objeto ?? '').trim();
    if (objeto && objeto !== String(row.objeto ?? '').trim()) values.objeto = objeto;
    const processo = String(item.processo ?? '').trim();
    if (processo && processo !== String(row.processo ?? '').trim()) values.processo = processo;

    // Só estende a vigência derivada (aditivo de prazo); nunca encurta o que
    // o histórico oficial calculou.
    const fimDerivadoAtual = dateOnly(row.vigencia_fim_derivada);
    if (vigenciaFim && (!fimDerivadoAtual || vigenciaFim > fimDerivadoAtual)) {
      values.vigencia_fim_derivada = vigenciaFim;
      const ativo = vigenciaFim >= hoje;
      if (ativo !== row.situacao_derivada) {
        values.situacao_derivada = ativo;
        values.situacao_derivada_motivo = ativo
          ? 'Vigência estendida (Dados Abertos, reserva)'
          : 'Vigência encerrada (Dados Abertos, reserva)';
      }
    }

    if (Object.keys(values).length === 0) continue;
    values.sync_fingerprint = null;
    patches.push({ id: row.id, values });
  }

  return { patches, matched, unmatched };
}

export function isDadosAbertosFallbackRun(details: unknown) {
  return Boolean(
    details &&
      typeof details === 'object' &&
      (details as Record<string, unknown>).fallback_source === DADOS_ABERTOS_FALLBACK_SOURCE,
  );
}
