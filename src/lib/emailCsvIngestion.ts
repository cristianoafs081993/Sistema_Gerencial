export type SupportedEmailCsvPipeline =
  | 'financeiro'
  | 'lc'
  | 'retencoes_efd_reinf'
  | 'descentralizacoes'
  | 'descentralizacoes_conta_saldos'
  | 'documentos_habeis'
  | 'liquidacoes'
  | 'ordens_bancarias'
  | 'situacoes_documentos'
  | 'creditos_disponiveis'
  | 'siafi_empenhos'
  | 'pf_solicitacoes'
  | 'pf_aprovacoes';

export type EmailCsvPipelineHint = SupportedEmailCsvPipeline | 'auto';

export interface FinanceiroRegistro {
  ugCodigo: string;
  ugNome: string;
  mesLancamento: string;
  fonteCodigo: string;
  fonteDescricao: string;
  vinculacaoCodigo: string;
  vinculacaoDescricao: string;
  saldo: number;
}

export interface LCRegistro {
  obListaCredores: string;
  sequencial: number;
  favorecidoDocumento: string;
  favorecidoNome: string;
  bancoCodigo: string;
  bancoNome: string;
  agenciaCodigo: string;
  agenciaNome: string;
  contaBancaria: string;
}

export interface RetencaoEfdReinfRegistro {
  sourceIndex: number;
  documentoHabil: string;
  dhProcesso: string;
  dhEstado: string;
  dhUgPagadora: string;
  dhItemUgPagadora: string;
  dhCredorDocumento: string;
  dhCredorNome: string;
  dhSituacao: string;
  dhDataEmissaoDocOrigem: string | null;
  dhDiaPagamento: string | null;
  dhItemDiaVencimento: string | null;
  dhItemDiaPagamento: string | null;
  dhItemLiquidado: boolean | null;
  dhValorDocOrigem: number;
  metrica: string;
  valorRetencao: number;
}

export interface DescentralizacaoImportRow {
  /**
   * UG do favorecido da NC (coluna "NC Item - Favorecido"): o campus que recebeu o crédito.
   * Vazio quando o arquivo não traz a coluna (formato antigo) — vale então o campus padrão do chamador.
   */
  campusUasg: string;
  baseKey: string;
  rowKey: string;
  notaCredito: string;
  operacaoTipo: string;
  dimensao: string;
  origemRecurso: string;
  naturezaDespesa: string;
  planoInterno: string;
  dataEmissao: string | null;
  descricao: string;
  valor: number;
}

export interface ContaDescentralizacaoSaldoImportRow {
  /** UG da coluna "UG Executora" (relatório de todos os campi); vazio no formato antigo, de um campus só. */
  campusUasg: string;
  ptres: string;
  metrica: string;
  valor: number;
}

export interface DocumentoHabilImportDocument {
  id: string;
  valor_original: number;
  processo: string;
  estado: string;
  favorecido_documento: string;
  favorecido_nome: string;
  data_emissao: string;
}

export interface DocumentoHabilImportSituacao {
  documento_habil_id: string;
  situacao_codigo: string;
  valor: number;
  is_retencao: boolean;
}

export interface DocumentoHabilImportItem {
  id: string;
  documento_habil_id: string;
  doc_tipo: string;
  valor: number;
  data_emissao: string;
  observacao: string;
}

export interface LiquidacaoImportUpdate {
  documentoHabilId: string;
  empenhoNumero?: string;
  fonteSof?: string;
}

export interface OrdemBancariaImportItem {
  id: string;
  documento_habil_id: string;
  doc_tipo: string;
  valor: number;
  data_emissao: string;
  observacao: string;
}

export interface OrdemBancariaParentUpdate {
  documentoHabilId: string;
  empenhoNumero?: string;
}

export interface SituacaoDocumentoImportRow {
  documento_habil_id: string;
  situacao_codigo: string;
  valor: number;
  is_retencao: boolean;
}

export interface CreditoDisponivelImportRow {
  ptres: string;
  metrica: string;
  valor: number;
}

export interface CreditoDisponivelDetalheImportRow extends CreditoDisponivelImportRow {
  planoInterno: string;
  descricao: string;
}

export interface SiafiEmpenhoData {
  numeroCompleto: string;
  numeroResumido: string;
  processo: string;
  favorecidoNome: string;
  favorecidoDocumento: string;
  descricao: string;
  naturezaDespesa: string;
  planoInterno: string;
  ptres: string;
  isRap: boolean;
  valorLiquidadoOficial: number;
  valorPagoOficial: number;
  valorEmpenhado: number;
  rapInscrito: number;
  rapALiquidar: number;
  rapLiquidado: number;
  rapPago: number;
  rapAPagar: number;
  valorLiquidadoAPagar: number;
  dataEmpenho?: string | null;
  saldoRapOficial?: number;
  rapSaldoOnly?: boolean;
}

export interface PfSolicitacaoImportRow {
  numeroPf: string;
  ugEmitente: string;
  ugFavorecida: string;
  evento: string;
  acao: string;
  fonteRecurso: string;
  vinculacao: string;
  modalidade: string;
  mesReferencia: string;
  dataEmissao: string | null;
  valor: number;
  finalidade: string;
}

export interface PfAprovacaoLiberacaoImportRow {
  numeroPf: string;
  ugEmitente: string;
  evento: string;
  acao: string;
  fonteRecurso: string;
  vinculacao: string;
  modalidade: string;
  dataEmissao: string | null;
  valor: number;
  observacao: string;
}

export type ParsedEmailCsvImport =
  | {
      pipeline: 'financeiro';
      rowCount: number;
      rows: FinanceiroRegistro[];
    }
  | {
      pipeline: 'lc';
      rowCount: number;
      rows: LCRegistro[];
    }
  | {
      pipeline: 'retencoes_efd_reinf';
      rowCount: number;
      rows: RetencaoEfdReinfRegistro[];
    }
  | {
      pipeline: 'descentralizacoes';
      rowCount: number;
      rows: DescentralizacaoImportRow[];
    }
  | {
      pipeline: 'descentralizacoes_conta_saldos';
      rowCount: number;
      rows: ContaDescentralizacaoSaldoImportRow[];
    }
  | {
      pipeline: 'documentos_habeis';
      rowCount: number;
      documentos: DocumentoHabilImportDocument[];
      situacoes: DocumentoHabilImportSituacao[];
      itens: DocumentoHabilImportItem[];
    }
  | {
      pipeline: 'liquidacoes';
      rowCount: number;
      updates: LiquidacaoImportUpdate[];
      empenhoNumbers: string[];
    }
  | {
      pipeline: 'ordens_bancarias';
      rowCount: number;
      items: OrdemBancariaImportItem[];
      parentUpdates: OrdemBancariaParentUpdate[];
      empenhoNumbers: string[];
    }
  | {
      pipeline: 'situacoes_documentos';
      rowCount: number;
      rows: SituacaoDocumentoImportRow[];
    }
  | {
      pipeline: 'creditos_disponiveis';
      rowCount: number;
      rows: CreditoDisponivelImportRow[];
      detalhes: CreditoDisponivelDetalheImportRow[];
    }
  | {
      pipeline: 'siafi_empenhos';
      rowCount: number;
      rows: SiafiEmpenhoData[];
    }
  | {
      pipeline: 'pf_solicitacoes';
      rowCount: number;
      rows: PfSolicitacaoImportRow[];
    }
  | {
      pipeline: 'pf_aprovacoes';
      rowCount: number;
      rows: PfAprovacaoLiberacaoImportRow[];
    };

type HeaderCandidate = {
  index: number;
  separator: string;
  cells: string[];
  normalizedKeys: string[];
  normalizedJoined: string;
};

type NormalizedCsvParse = {
  rows: Record<string, string>[];
  headers: string[];
};

const PIPELINE_HINT_REGEX = /\[(?:pipeline|import):\s*([a-z0-9_]+)\s*\]/i;
const SUPPORTED_PIPELINES = new Set<SupportedEmailCsvPipeline>([
  'financeiro',
  'lc',
  'retencoes_efd_reinf',
  'descentralizacoes',
  'descentralizacoes_conta_saldos',
  'documentos_habeis',
  'liquidacoes',
  'ordens_bancarias',
  'situacoes_documentos',
  'creditos_disponiveis',
  'siafi_empenhos',
  'pf_solicitacoes',
  'pf_aprovacoes',
]);
const CANDIDATE_SEPARATORS = ['\t', ';', ',', '|'];

const PI_DIMENSAO_MAP: Record<string, string> = {
  AD: 'AD - Administracao',
  AE: 'AE - Atividades Estudantis',
  CI: 'CI - Comunicacao Institucional',
  EN: 'EN - Ensino',
  EX: 'EX - Extensao',
  GE: 'GE - Gestao Estrategica e Desenvolvimento Institucional',
  GO: 'GO - Governanca',
  GP: 'GP - Gestao de Pessoas',
  IE: 'IE - Infraestrutura',
  IN: 'IN - Internacionalizacao',
  PI: 'PI - Pesquisa, Pos-Graduacao e Inovacao',
  TI: 'TI - Tecnologia da Informacao e Comunicacao',
};

const NC_RESUMIDA_REGEX = /(\d{4}NC\d+)/i;
const ANULACAO_DESCENTRALIZACAO = 'ANULACAO DE DESCENTRALIZACAO DE CREDITO';
const DEVOLUCAO = 'DEVOLUCAO';
const NC_CELULA_ORIGEM = 'ORIGEM';
const NC_CELULA_DESTINO = 'DESTINO';

function splitCsvLine(line: string, separator: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === separator && !inQuotes) {
      result.push(current.replace(/^"|"$/g, '').trim());
      current = '';
      continue;
    }

    current += char;
  }

  result.push(current.replace(/^"|"$/g, '').trim());
  return result;
}

function normalizeText(value: unknown) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeImportText(value?: string) {
  return String(value ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function normalizeSiafiHeader(value: string) {
  return normalizeText(value).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function padDatePart(value: string) {
  return value.padStart(2, '0');
}

function parseSiafiDate(value: string): string | null {
  const cleanValue = String(value || '').trim();
  if (!cleanValue) return null;

  const brDate = cleanValue.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})/);
  if (brDate) {
    const year = brDate[3].length === 2 ? `20${brDate[3]}` : brDate[3];
    const month = padDatePart(brDate[2]);
    const day = padDatePart(brDate[1]);
    const parsed = new Date(`${year}-${month}-${day}T00:00:00Z`);
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getUTCFullYear() !== Number(year) ||
      parsed.getUTCMonth() + 1 !== Number(month) ||
      parsed.getUTCDate() !== Number(day)
    ) {
      return null;
    }
    return `${year}-${month}-${day}`;
  }

  const isoDate = cleanValue.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoDate) {
    const year = isoDate[1];
    const month = padDatePart(isoDate[2]);
    const day = padDatePart(isoDate[3]);
    const parsed = new Date(`${year}-${month}-${day}T00:00:00Z`);
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getUTCFullYear() !== Number(year) ||
      parsed.getUTCMonth() + 1 !== Number(month) ||
      parsed.getUTCDate() !== Number(day)
    ) {
      return null;
    }
    return `${year}-${month}-${day}`;
  }

  return null;
}

function summarizeNotaCredito(value?: string) {
  const normalizedValue = normalizeImportText(value).replace(/\s+/g, '');
  if (!normalizedValue) return '';

  const match = normalizedValue.match(NC_RESUMIDA_REGEX);
  return match?.[1] ?? normalizedValue;
}

function isAnulacaoDescentralizacao(operationType?: string) {
  return normalizeImportText(operationType).includes(ANULACAO_DESCENTRALIZACAO);
}

// "Detalhamento de crédito" só redistribui crédito já descentralizado: não é descentralização.
function isDetalhamentoCredito(operationType?: string) {
  return normalizeImportText(operationType).includes('DETALHAMENTO DE CREDITO');
}

// Código da UG em "NC Item - Favorecido"; '' para vazio, "-8" (SEM INFORMACAO) ou fora do padrão de 6 dígitos.
function extractFavorecidoUg(value?: string) {
  const normalized = String(value ?? '').trim();
  return /^\d{6}$/.test(normalized) ? normalized : '';
}

function normalizeDescentralizacaoImportValue({
  cellType,
  operationType,
  description,
  rawValue,
  inferredOrigem = false,
}: {
  cellType?: string;
  operationType?: string;
  description?: string;
  rawValue: number;
  inferredOrigem?: boolean;
}) {
  const normalizedCellType = normalizeImportText(cellType);
  const absValue = Math.abs(rawValue);

  if (isDetalhamentoCredito(operationType)) {
    return { shouldImport: false, valor: 0 };
  }

  if (normalizedCellType.includes(NC_CELULA_DESTINO)) {
    // Na anulação a célula de destino é o lado da Reitoria (o crédito volta para ela, às vezes em outro PI,
    // e é reenviado depois em nova NC). Só a célula de origem afeta o campus: somar as duas zerava a anulação.
    return isAnulacaoDescentralizacao(operationType)
      ? { shouldImport: false, valor: 0 }
      : { shouldImport: true, valor: absValue };
  }

  if (normalizedCellType.includes(NC_CELULA_ORIGEM)) {
    return isAnulacaoDescentralizacao(operationType)
      ? { shouldImport: true, valor: -absValue }
      : { shouldImport: false, valor: 0 };
  }

  if (inferredOrigem) {
    return { shouldImport: false, valor: 0 };
  }

  if (isAnulacaoDescentralizacao(operationType) || normalizeImportText(description).includes(DEVOLUCAO)) {
    return { shouldImport: true, valor: -absValue };
  }

  return { shouldImport: true, valor: rawValue };
}

function createDescentralizacaoImportIdentity({
  dateKey,
  planoInterno,
  origemRecurso,
  naturezaDespesa,
  valor,
  notaCredito,
}: {
  dateKey: string;
  planoInterno: string;
  origemRecurso: string;
  naturezaDespesa: string;
  valor: number;
  notaCredito?: string;
}) {
  const baseKey = `${dateKey}|${planoInterno}|${origemRecurso}|${naturezaDespesa}|${valor}`;
  const rowKey = notaCredito ? `${baseKey}|${notaCredito}` : baseKey;
  return { baseKey, rowKey };
}

function normalizeKey(value: unknown) {
  return normalizeText(value).replace(/["']/g, '').replace(/[^a-z0-9]/g, '');
}

function parseCurrency(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;

  const cleaned = String(value)
    .replace(/R\$\s*/gi, '')
    .replace(/\s/g, '')
    .trim();

  if (!cleaned) return 0;
  if (cleaned === '0') return 0;

  if (cleaned.includes(',') && cleaned.includes('.')) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      return Number.parseFloat(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
    }
    return Number.parseFloat(cleaned.replace(/,/g, '')) || 0;
  }

  if (cleaned.includes(',')) {
    return Number.parseFloat(cleaned.replace(',', '.')) || 0;
  }

  return Number.parseFloat(cleaned) || 0;
}

function parseCurrencyOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;

  const cleaned = String(value)
    .replace(/R\$\s*/gi, '')
    .replace(/\s/g, '')
    .trim();

  if (!cleaned) return null;

  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    normalized = lastComma > lastDot ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned.replace(/,/g, '');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeDocId(id: string | undefined) {
  if (!id) return '';
  const trimmed = id.trim();
  return trimmed.length > 12 ? trimmed.slice(-12) : trimmed;
}

function stripBom(text: string) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function parseLines(text: string) {
  return stripBom(text)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0);
}

function toIsoDate(value: unknown): string | null {
  const raw = String(value || '').trim();
  if (!raw) return null;

  const dateOnly = raw.split(' ')[0].trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
    return dateOnly;
  }

  const brMatch = dateOnly.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (brMatch) {
    const [, day, month, year] = brMatch;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }

  const shortYearMatch = dateOnly.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})$/);
  if (shortYearMatch) {
    const [, day, month, shortYear] = shortYearMatch;
    const fullYear = Number(shortYear) > 70 ? `19${shortYear}` : `20${shortYear}`;
    return `${fullYear}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }

  return null;
}

function formatDateForImports(value: unknown) {
  return toIsoDate(value) || new Date().toISOString().slice(0, 10);
}

function toBooleanLiquidado(value: unknown): boolean | null {
  const normalized = normalizeText(value).toUpperCase();
  if (!normalized) return null;
  if (normalized === 'SIM' || normalized === 'S') return true;
  if (normalized === 'NAO' || normalized === 'N') return false;
  return null;
}

function getHeaderCandidates(text: string, maxLines = 20): HeaderCandidate[] {
  const lines = parseLines(text).slice(0, maxLines);
  const candidates: HeaderCandidate[] = [];

  lines.forEach((line, index) => {
    for (const separator of CANDIDATE_SEPARATORS) {
      const cells = splitCsvLine(line, separator);
      if (cells.length < 2) continue;
      const normalizedKeys = cells.map(normalizeKey);
      candidates.push({
        index,
        separator,
        cells,
        normalizedKeys,
        normalizedJoined: cells.map(normalizeText).join(' | '),
      });
    }
  });

  return candidates;
}

function pickBestHeaderCandidate(text: string, expectedFields: string[]) {
  const expected = expectedFields.map(normalizeKey);
  const candidates = getHeaderCandidates(text);
  const best = candidates.reduce(
    (current, candidate) => {
      const score = expected.filter((field) => candidate.normalizedKeys.includes(field)).length;
      if (score > current.score) {
        return { score, candidate };
      }
      return current;
    },
    { score: 0, candidate: null as HeaderCandidate | null },
  );

  return best.candidate;
}

function parseNormalizedCsv(text: string, expectedFields: string[]): NormalizedCsvParse {
  const header = pickBestHeaderCandidate(text, expectedFields);
  if (!header) {
    throw new Error(`Nao foi possivel localizar o cabecalho esperado para: ${expectedFields.join(', ')}.`);
  }

  const lines = parseLines(text);
  const headers = header.cells.map((cell, index) => normalizeKey(cell) || `empty_${index}`);
  const dataLines = lines.slice(header.index + 1).map((line) => splitCsvLine(line, header.separator));
  // O Tesouro Gerencial termina o cabecalho com uma coluna sem nome (a do valor); como parseLines corta o
  // separador final, ela some do cabecalho. As colunas a mais das linhas viram empty_<indice>.
  const maxColumns = dataLines.reduce((max, values) => Math.max(max, values.length), headers.length);
  for (let index = headers.length; index < maxColumns; index += 1) {
    headers.push(`empty_${index}`);
  }
  const rows = dataLines.map((values) => {
    const row: Record<string, string> = {};
    headers.forEach((key, index) => {
      row[key] = values[index] || '';
    });
    return row;
  });

  return { rows, headers };
}

function findMatrixHeader(
  text: string,
  matcher: (candidate: HeaderCandidate) => boolean,
): HeaderCandidate | null {
  return getHeaderCandidates(text).find(matcher) || null;
}

function findValue(row: Record<string, string>, patterns: RegExp[], fallbacks: string[] = []) {
  for (const key of fallbacks) {
    if (row[key] != null && String(row[key]).trim() !== '') return row[key];
  }

  for (const key of Object.keys(row)) {
    if (patterns.some((pattern) => pattern.test(key))) {
      const value = row[key];
      if (value != null && String(value).trim() !== '') return value;
    }
  }

  return '';
}

function findUnnamedValueColumn(row: Record<string, string>) {
  const unnamedEntries = Object.entries(row)
    .filter(([key, value]) => /^empty_\d+$/i.test(key) && String(value).trim() !== '')
    .sort(([leftKey], [rightKey]) => {
      const leftIndex = Number(leftKey.replace('empty_', ''));
      const rightIndex = Number(rightKey.replace('empty_', ''));
      return rightIndex - leftIndex;
    });

  return unnamedEntries[0]?.[1] ? String(unnamedEntries[0][1]) : '';
}

function findFollowingUnnamedValue(
  row: Record<string, string>,
  headers: string[],
  previousHeaderKeys: string[],
) {
  const previousIndex = headers.findIndex((header) => previousHeaderKeys.includes(header));
  if (previousIndex < 0) return '';

  const nextHeader = headers[previousIndex + 1];
  if (!nextHeader || !/^empty_\d+$/i.test(nextHeader)) return '';

  return row[nextHeader] || '';
}

function findSaldoValue(row: Record<string, string>) {
  return (
    findValue(
      row,
      [/^valor$/i, /^valordisponivel$/i, /valor/i, /saldo/i],
      ['valor_disponivel', 'valor_diponivel', 'valordisponivel', 'valor', 'saldo'],
    ) || findUnnamedValueColumn(row)
  );
}

function deriveDimensaoFromPI(planoInterno: string) {
  const normalized = planoInterno.trim().toUpperCase();
  if (normalized.length < 3) return '';
  const suffix = normalized.substring(normalized.length - 3, normalized.length - 1);
  return PI_DIMENSAO_MAP[suffix] || '';
}

function formatDocumento(value: string) {
  const cleanDoc = value.replace(/\D/g, '');
  if (!cleanDoc) return value;
  if (cleanDoc.length === 14) {
    return cleanDoc.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  }
  if (cleanDoc.length === 11) {
    return cleanDoc.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  }
  if (cleanDoc.length > 11 && cleanDoc.length < 14) {
    const padded = cleanDoc.padStart(14, '0');
    return padded.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  }
  if (cleanDoc.length >= 9 && cleanDoc.length <= 10) {
    const padded = cleanDoc.padStart(11, '0');
    return padded.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  }
  return cleanDoc;
}

function explicitPipelineHint(value?: string | null): SupportedEmailCsvPipeline | null {
  const match = value?.match(PIPELINE_HINT_REGEX);
  if (!match) return null;
  const hint = match[1]?.trim().toLowerCase() as SupportedEmailCsvPipeline;
  return SUPPORTED_PIPELINES.has(hint) ? hint : null;
}

function inferredPipelineByFileName(fileName: string): SupportedEmailCsvPipeline | null {
  const normalized = normalizeText(fileName);

  if (normalized.includes('financeiro')) return 'financeiro';
  if (normalized.includes('reinf') || normalized.includes('retenc')) return 'retencoes_efd_reinf';
  if (normalized.includes('credito') && normalized.includes('dispon')) return 'creditos_disponiveis';
  if (normalized.includes('ordens') && normalized.includes('banc')) return 'ordens_bancarias';
  if (normalized.includes('liquid') || (normalized.includes('fonte') && normalized.includes('sof'))) {
    return 'liquidacoes';
  }
  if (normalized.includes('documentos') && normalized.includes('habil')) return 'documentos_habeis';
  if (normalized.includes('situac') || normalized.includes('retencoes')) return 'situacoes_documentos';
  if (normalized.includes('conta') && normalized.includes('descentraliz')) {
    return 'descentralizacoes_conta_saldos';
  }
  if (normalized.includes('descentraliz')) return 'descentralizacoes';
  if (
    normalized.includes('exec_ne_exercicio_rap') ||
    normalized.includes('siafi') ||
    normalized.includes('restos a pagar') ||
    normalized.includes('restos_a_pagar') ||
    normalized.includes('rap')
  ) {
    return 'siafi_empenhos';
  }
  if (
    (normalized.includes('solicit') && (normalized.includes('pf') || normalized.includes('recurso'))) ||
    normalized.includes('solicitacaode recurso')
  ) {
    return 'pf_solicitacoes';
  }
  if (normalized.includes('aprov') && (normalized.includes('pf') || normalized.includes('liber'))) {
    return 'pf_aprovacoes';
  }

  const lcToken = normalized.match(/(^|[^a-z])lc([^a-z]|$)/);
  if (lcToken) return 'lc';

  return null;
}

function autoDetectPipeline(text: string, fileName: string, subject?: string) {
  const subjectHint = explicitPipelineHint(subject);
  if (subjectHint) return subjectHint;

  const subjectNameHint = subject ? inferredPipelineByFileName(subject) : null;
  if (subjectNameHint) return subjectNameHint;

  const fileNameHint = inferredPipelineByFileName(fileName);
  if (fileNameHint) return fileNameHint;

  const candidates = getHeaderCandidates(text);
  const hasHeader = (predicate: (candidate: HeaderCandidate) => boolean) => candidates.some(predicate);

  if (
    hasHeader(
      (candidate) =>
        candidate.normalizedJoined.includes('ug executora') &&
        candidate.normalizedJoined.includes('saldo - r$'),
    )
  ) {
    return 'financeiro';
  }

  if (
    hasHeader(
      (candidate) =>
        candidate.normalizedJoined.includes('ob - lista credores') &&
        candidate.normalizedJoined.includes('ob/lc - sequencial'),
    )
  ) {
    return 'lc';
  }

  if (
    hasHeader(
      (candidate) =>
        candidate.normalizedKeys.includes('documentohabil') &&
        candidate.normalizedKeys.includes('dhsituacao') &&
        (candidate.normalizedKeys.includes('valorretencao') ||
          (candidate.normalizedKeys.includes('metrica') &&
            candidate.normalizedKeys.some((key) => /^empty_\d+$/i.test(key)))),
    )
  ) {
    return 'retencoes_efd_reinf';
  }

  if (
    hasHeader(
      (candidate) =>
        candidate.normalizedKeys.includes('nccelulaptres') &&
        candidate.normalizedKeys.includes('nccelulavalor'),
    )
  ) {
    return 'descentralizacoes';
  }

  if (
    hasHeader(
      (candidate) =>
        (candidate.normalizedKeys.includes('neccor') && candidate.normalizedKeys.includes('metrica')) ||
        candidate.normalizedKeys.includes('despesasempenhadascontroleempenho') ||
        candidate.normalizedKeys.includes('restosapagarinscritos') ||
        (candidate.normalizedKeys.includes('neccor') &&
          candidate.normalizedKeys.some((k) => k.includes('saldo') || k.includes('rap') || k.includes('ro'))),
    )
  ) {
    return 'siafi_empenhos';
  }

  if (
    hasHeader(
      (candidate) =>
        candidate.normalizedKeys.includes('documentohabil') &&
        candidate.normalizedKeys.includes('dhprocesso') &&
        candidate.normalizedKeys.includes('dhestado'),
    )
  ) {
    return 'documentos_habeis';
  }

  if (
    hasHeader(
      (candidate) =>
        candidate.normalizedKeys.includes('neccor') &&
        candidate.normalizedKeys.includes('documentoorigem') &&
        (candidate.normalizedKeys.includes('fontesof') || candidate.normalizedKeys.includes('fonte')),
    )
  ) {
    return 'liquidacoes';
  }

  if (
    hasHeader(
      (candidate) =>
        candidate.normalizedKeys.includes('documento') &&
        candidate.normalizedKeys.includes('documentoorigem') &&
        (candidate.normalizedKeys.includes('despesaspagas') ||
          candidate.normalizedKeys.includes('restosapagarpagos')),
    )
  ) {
    return 'ordens_bancarias';
  }

  if (
    hasHeader(
      (candidate) =>
        candidate.normalizedKeys.includes('documentohabil') &&
        candidate.normalizedKeys.includes('dhsituacao') &&
        candidate.normalizedKeys.includes('dhvalordocorigem'),
    )
  ) {
    return 'situacoes_documentos';
  }

  if (
    hasHeader(
      (candidate) =>
        candidate.normalizedKeys.includes('ptres') &&
        candidate.normalizedKeys.includes('metrica') &&
        candidate.normalizedKeys.includes('valor'),
    )
  ) {
    return 'creditos_disponiveis';
  }

  if (
    hasHeader(
      (candidate) =>
        candidate.normalizedKeys.includes('pf') &&
        (candidate.normalizedKeys.includes('favorecidodoc') ||
          candidate.normalizedJoined.includes('solicit') ||
          candidate.normalizedJoined.includes('solicitacaode recurso')),
    )
  ) {
    return 'pf_solicitacoes';
  }

  if (
    hasHeader(
      (candidate) =>
        candidate.normalizedKeys.includes('pf') &&
        (candidate.normalizedJoined.includes('aprov') ||
          candidate.normalizedJoined.includes('liber') ||
          candidate.normalizedKeys.includes('pfevento') ||
          candidate.normalizedKeys.includes('pfacao')),
    )
  ) {
    return 'pf_aprovacoes';
  }

  throw new Error(`Nao foi possivel identificar automaticamente o pipeline do arquivo ${fileName}.`);
}

function parseFinanceiro(text: string): ParsedEmailCsvImport {
  const header = findMatrixHeader(
    text,
    (candidate) =>
      candidate.normalizedJoined.includes('ug executora') &&
      candidate.normalizedJoined.includes('saldo - r$'),
  );

  if (!header) {
    throw new Error('Nao foi possivel localizar o cabecalho do arquivo financeiro.');
  }

  const lines = parseLines(text);
  const rows = lines
    .slice(header.index + 1)
    .map((line) => splitCsvLine(line, header.separator))
    .map((row): FinanceiroRegistro | null => {
      const ugCodigo = String(row[0] || '').trim();
      const mesLancamento = String(row[2] || '').trim();
      const fonteCodigo = String(row[3] || '').trim();
      const vinculacaoCodigo = String(row[5] || '').trim();

      if (!ugCodigo || !mesLancamento || !fonteCodigo || !vinculacaoCodigo) return null;

      return {
        ugCodigo,
        ugNome: String(row[1] || '').trim(),
        mesLancamento,
        fonteCodigo,
        fonteDescricao: String(row[4] || '').trim(),
        vinculacaoCodigo,
        vinculacaoDescricao: String(row[6] || '').trim(),
        saldo: parseCurrency(row[7]),
      };
    })
    .filter((row): row is FinanceiroRegistro => row !== null);

  return { pipeline: 'financeiro', rowCount: rows.length, rows };
}

function parseLc(text: string): ParsedEmailCsvImport {
  const header = findMatrixHeader(
    text,
    (candidate) =>
      candidate.normalizedJoined.includes('ob - lista credores') &&
      candidate.normalizedJoined.includes('ob/lc - sequencial'),
  );

  if (!header) {
    throw new Error('Nao foi possivel localizar o cabecalho do arquivo LC.');
  }

  const lines = parseLines(text);
  const rows = lines
    .slice(header.index + 1)
    .map((line) => splitCsvLine(line, header.separator))
    .map((row): LCRegistro | null => {
      const obListaCredores = String(row[0] || '').trim();
      const sequencialRaw = String(row[1] || '').trim();
      const favorecidoDocumento = String(row[2] || '').trim();
      if (!obListaCredores || obListaCredores === '-9') return null;
      if (!sequencialRaw || sequencialRaw === '-9') return null;
      if (!favorecidoDocumento || favorecidoDocumento === '-9') return null;

      const sequencial = Number(sequencialRaw);
      if (!Number.isFinite(sequencial)) return null;

      return {
        obListaCredores,
        sequencial,
        favorecidoDocumento,
        favorecidoNome: String(row[3] || '').trim(),
        bancoCodigo: String(row[4] || '').trim(),
        bancoNome: String(row[5] || '').trim(),
        agenciaCodigo: String(row[6] || '').trim(),
        agenciaNome: String(row[7] || '').trim(),
        contaBancaria: String(row[8] || '').trim(),
      };
    })
    .filter((row): row is LCRegistro => row !== null);

  return { pipeline: 'lc', rowCount: rows.length, rows };
}

function parseRetencoesEfdReinf(text: string): ParsedEmailCsvImport {
  const parsed = parseNormalizedCsv(text, [
    'Documento Habil',
    'DH - Processo',
    'DH - Estado',
    'DH - UG Pagadora',
    'DH Item - UG Pagadora',
    'DH - Credor Documento',
    'DH - Credor Nome',
    'DH - Situacao',
    'DH - Data Emissao Doc.Origem',
    'DH - Dia Pagamento',
    'DH Item - Dia Vencimento',
    'DH Item - Dia Pagamento',
    'DH Item - Liquidado',
    'DH - Valor Doc.Origem',
    'Metrica',
    'Valor Retencao',
  ]);

  const rows = parsed.rows
    .map((row, index): RetencaoEfdReinfRegistro | null => {
      const documentoHabil = String(row.documentohabil || '').trim();
      if (!documentoHabil) return null;
      const dhCredorNome =
        String(row.dhcredornome || '').trim() ||
        findFollowingUnnamedValue(row, parsed.headers, ['dhcredor', 'credor']).trim();

      return {
        sourceIndex: index + 1,
        documentoHabil,
        dhProcesso: String(row.dhprocesso || '').trim(),
        dhEstado: String(row.dhestado || '').trim(),
        dhUgPagadora: String(row.dhugpagadora || '').trim(),
        dhItemUgPagadora: String(row.dhitemugpagadora || '').trim(),
        dhCredorDocumento: String(row.dhcredordocumento || row.dhcredor || '').trim(),
        dhCredorNome: dhCredorNome,
        dhSituacao: String(row.dhsituacao || '').trim().toUpperCase(),
        dhDataEmissaoDocOrigem: toIsoDate(row.dhdataemissaodocorigem),
        dhDiaPagamento: toIsoDate(row.dhdiapagamento),
        dhItemDiaVencimento: toIsoDate(row.dhitemdiavencimento),
        dhItemDiaPagamento: toIsoDate(row.dhitemdiapagamento),
        dhItemLiquidado: toBooleanLiquidado(
          findValue(row, [/liquidado/i], ['dhitemliquidado', 'dhitemliquidadosn']),
        ),
        dhValorDocOrigem: parseCurrency(row.dhvalordocorigem),
        metrica: String(row.metrica || '').trim(),
        valorRetencao: parseCurrency(row.valorretencao || findUnnamedValueColumn(row)),
      };
    })
    .filter((row): row is RetencaoEfdReinfRegistro => row !== null);

  return { pipeline: 'retencoes_efd_reinf', rowCount: rows.length, rows };
}

function parseDescentralizacoes(text: string): ParsedEmailCsvImport {
  const parsed = parseNormalizedCsv(text, [
    'NC',
    'NC Celula - Tipo',
    'NC - Operacao (Tipo)',
    'NC - Dia Emissao',
    'NC - Descricao',
    'NC Celula - PTRES',
    'NC Celula - Natureza Despesa',
    'NC Celula - Plano Interno',
    'NC Celula - Valor',
  ]);

  const hasFavorecidoColumn = parsed.headers.some((header) => /favorecido/.test(header));

  const buildPairKey = (info: {
    notaCredito: string;
    favorecido: string;
    dataEmissao: string | null;
    descricao: string;
    planoInterno: string;
    origemRecurso: string;
    valorBruto: number;
  }) =>
    [
      info.notaCredito,
      info.favorecido,
      info.dataEmissao || '',
      normalizeImportText(info.descricao),
      info.planoInterno,
      info.origemRecurso,
      Math.abs(info.valorBruto),
    ].join('|');

  const importRows = parsed.rows.map((row) => {
      const notaCredito = summarizeNotaCredito(
        findValue(row, [/^nc$/i, /notacredito/i, /notadecredito/i], ['nc', 'notacredito', 'notadecredito']),
      );
      const operacaoTipo = findValue(
        row,
        [/operacaotip/i, /opera.*tip/i, /tipooperacao/i, /operacao/i],
        ['ncoperacaotipo', 'ncoperaotip', 'operacaotipo', 'operaotip', 'tipooperacao'],
      );
      const cellType = findValue(row, [/celulatipo/i], ['nccelulatipo', 'celulatipo']);
      const favorecido = extractFavorecidoUg(findValue(row, [/favorecido/i], ['ncitemfavorecido', 'favorecido']));
      const planoInterno = findValue(
        row,
        [/planointern/i, /plano/i],
        ['nccelulaplanointerno', 'planointerno', 'plano_interno', 'plano'],
      )
        .trim()
        .toUpperCase();
      const origemRecurso = findValue(
        row,
        [/ptres/i, /origemrecurso/i, /origem/i],
        ['nccelulaptres', 'origemrecurso', 'origem_recurso', 'ptres'],
      ).trim();
      const naturezaDespesa = findValue(
        row,
        [/naturezadesp/i, /natureza/i],
        ['nccelulanaturezadespesa', 'naturezadespesa', 'natureza_despesa', 'natureza'],
      ).trim();
      const descricao = findValue(row, [/descr/i], ['ncdescricao', 'descricao']).trim();
      const dataEmissao = toIsoDate(
        findValue(row, [/diaemiss/i, /dataemiss/i, /data/i], ['ncdiaemissao', 'dataemissao', 'data_emissao']),
      );
      const valorBruto = parseCurrency(findValue(row, [/valor/i], ['nccelulavalor', 'valor']));

      const info = {
        notaCredito,
        favorecido,
        operacaoTipo,
        cellType,
        planoInterno,
        origemRecurso,
        naturezaDespesa,
        dataEmissao,
        descricao,
        valorBruto,
      };

      return {
        ...info,
        pairKey: buildPairKey(info),
        fullKey: `${buildPairKey(info)}|${naturezaDespesa}`,
      };
    });

  const destinationPairKeys = new Set(
    importRows
      .filter(
        (row) =>
          !row.cellType.trim() &&
          !isAnulacaoDescentralizacao(row.operacaoTipo) &&
          row.naturezaDespesa === '339000',
      )
      .map((row) => row.pairKey),
  );

  const inferredOrigemKeys = new Set(
    importRows
      .filter(
        (row) =>
          !row.cellType.trim() &&
          !isAnulacaoDescentralizacao(row.operacaoTipo) &&
          row.naturezaDespesa !== '339000' &&
          destinationPairKeys.has(row.pairKey),
      )
      .map((row) => row.fullKey),
  );

  const rows = importRows
    .map((row): DescentralizacaoImportRow | null => {
      const { shouldImport, valor } = normalizeDescentralizacaoImportValue({
        cellType: row.cellType,
        operationType: row.operacaoTipo,
        description: row.descricao,
        rawValue: row.valorBruto,
        inferredOrigem: inferredOrigemKeys.has(row.fullKey),
      });

      if (!shouldImport) {
        return null;
      }

      if (!row.planoInterno || !row.origemRecurso || !row.naturezaDespesa || valor === 0) {
        return null;
      }

      // Com a coluna de favorecido, a linha pertence ao campus favorecido; sem UG válida (ex.: "-8") não há campus.
      if (hasFavorecidoColumn && !row.favorecido) {
        return null;
      }

      const { baseKey, rowKey } = createDescentralizacaoImportIdentity({
        dateKey: row.dataEmissao || '',
        planoInterno: row.planoInterno,
        origemRecurso: row.origemRecurso,
        naturezaDespesa: row.naturezaDespesa,
        valor,
        notaCredito: row.notaCredito,
      });

      return {
        campusUasg: hasFavorecidoColumn ? row.favorecido : '',
        baseKey,
        rowKey,
        notaCredito: row.notaCredito,
        operacaoTipo: row.operacaoTipo.trim(),
        dimensao: deriveDimensaoFromPI(row.planoInterno),
        origemRecurso: row.origemRecurso,
        naturezaDespesa: row.naturezaDespesa,
        planoInterno: row.planoInterno,
        dataEmissao: row.dataEmissao,
        descricao: row.descricao,
        valor,
      };
    })
    .filter((row): row is DescentralizacaoImportRow => row !== null);

  return { pipeline: 'descentralizacoes', rowCount: rows.length, rows };
}

function parseDocumentosHabeis(text: string): ParsedEmailCsvImport {
  const parsed = parseNormalizedCsv(text, [
    'Documento Habil',
    'DH - Valor Doc.Origem',
    'DH - Processo',
    'DH - Estado',
    'DH - Credor',
  ]);

  const docsMap = new Map<
    string,
    {
      doc: DocumentoHabilImportDocument;
      situacoes: Map<string, DocumentoHabilImportSituacao>;
      itens: Map<string, DocumentoHabilImportItem>;
    }
  >();

  parsed.rows.forEach((row) => {
    const rawId = row.documentohabil || row.dhdocumentohabil || row.documento_habil || '';
    const id = normalizeDocId(rawId);
    if (!id) return;

    if (!docsMap.has(id)) {
      let favorecidoNome = row.favorecidonome || '';
      if (!favorecidoNome) {
        const credorIndex = parsed.headers.findIndex((headerName) => headerName === 'dhcredor' || headerName === 'credor');
        const candidate = credorIndex >= 0 ? parsed.headers[credorIndex + 1] : '';
        if (candidate?.startsWith('empty_')) {
          favorecidoNome = row[candidate] || '';
        }
      }

      docsMap.set(id, {
        doc: {
          id,
          valor_original: parseCurrency(row.dhvalordocorigem || row.valor || '0'),
          processo: row.dhprocesso || row.processo || '',
          estado: row.dhestado || row.estado || 'PENDENTE',
          favorecido_documento: row.dhcredor || row.credor || '',
          favorecido_nome: favorecidoNome,
          data_emissao: formatDateForImports(
            row.dhdataemissaodocorigem || row.data_emissao_doc_origem || row.dataemissao,
          ),
        },
        situacoes: new Map<string, DocumentoHabilImportSituacao>(),
        itens: new Map<string, DocumentoHabilImportItem>(),
      });
    }

    const current = docsMap.get(id);
    if (!current) return;

    const situacaoCodigo = row.dhsituacao || '';
    const situacaoValor = parseCurrency(row.metricavalor || row.dhvalordocorigem || row.valor || '0');

    if (situacaoCodigo && !['OB', 'NS', 'NC', 'DR', 'GR'].includes(situacaoCodigo)) {
      const key = `${situacaoCodigo}-${situacaoValor}`;
      current.situacoes.set(key, {
        documento_habil_id: id,
        situacao_codigo: situacaoCodigo,
        valor: situacaoValor,
        is_retencao:
          situacaoCodigo.startsWith('DDF') ||
          situacaoCodigo.startsWith('DDU') ||
          situacaoCodigo === 'DOB001' ||
          situacaoCodigo === 'DOB035',
      });
    }

    const itemTipo = row.dhitem || situacaoCodigo;
    const itemId = normalizeDocId(row.dhdocorigem || '');
    if (['OB', 'NS', 'NC', 'DR', 'GR'].includes(itemTipo)) {
      const itemValor = parseCurrency(row.dhvalordocorigem || row.valor || '0');
      const finalItemId = itemId || `${id}-${itemTipo}-${itemValor}`;
      current.itens.set(finalItemId, {
        id: finalItemId,
        documento_habil_id: id,
        doc_tipo: itemTipo,
        valor: itemValor,
        data_emissao: current.doc.data_emissao,
        observacao: row.observacao || row.docobservacao || '',
      });
    }
  });

  return {
    pipeline: 'documentos_habeis',
    rowCount: parsed.rows.length,
    documentos: Array.from(docsMap.values()).map((value) => value.doc),
    situacoes: Array.from(docsMap.values()).flatMap((value) => Array.from(value.situacoes.values())),
    itens: Array.from(docsMap.values()).flatMap((value) => Array.from(value.itens.values())),
  };
}

function parseLiquidacoes(text: string): ParsedEmailCsvImport {
  const parsed = parseNormalizedCsv(text, ['NE CCor', 'Documento Origem', 'Fonte SOF', 'Fonte']);
  const updatesMap = new Map<string, LiquidacaoImportUpdate>();
  const empenhoNumbers = new Set<string>();

  parsed.rows.forEach((row) => {
    const documentoHabilId = normalizeDocId(
      row.documentoorigem || row['documento origem'] || row.neccor || row.documento || '',
    );
    if (!documentoHabilId) return;

    const empenhoNumero = (row['ne ccor'] || row.neccor || row.empenho || '').trim();
    const fonteSof = (row.fontesof || row.fonte || row.fontedorecurso || '').trim();

    const update = updatesMap.get(documentoHabilId) || { documentoHabilId };
    if (empenhoNumero) {
      update.empenhoNumero = empenhoNumero;
      empenhoNumbers.add(empenhoNumero);
    }
    if (fonteSof && !['158366', '26435'].includes(fonteSof)) {
      update.fonteSof = fonteSof;
    }
    updatesMap.set(documentoHabilId, update);
  });

  return {
    pipeline: 'liquidacoes',
    rowCount: parsed.rows.length,
    updates: Array.from(updatesMap.values()),
    empenhoNumbers: Array.from(empenhoNumbers),
  };
}

function parseOrdensBancarias(text: string): ParsedEmailCsvImport {
  const parsed = parseNormalizedCsv(text, [
    'Documento',
    'Documento Origem',
    'DESPESAS PAGAS',
    'RESTOS A PAGAR PAGOS',
    'Dia Lancamento',
  ]);

  const itemsMap = new Map<string, OrdemBancariaImportItem>();
  const parentUpdates = new Map<string, OrdemBancariaParentUpdate>();
  const empenhoNumbers = new Set<string>();

  parsed.rows.forEach((row) => {
    const itemId = normalizeDocId(row.documento || row.documentoid || row.ob || '');
    const documentoHabilId = normalizeDocId(row.documentoorigem || row['documento origem'] || row.dh || row.neccor || '');
    if (!itemId || !documentoHabilId) return;

    const rawEmpenho = (row['ne ccor'] || row.neccor || row.empenho || '').trim();
    const empenhoNumero = rawEmpenho.match(/(\d{4}NE\d+)/)?.[1] || rawEmpenho;
    if (empenhoNumero) {
      parentUpdates.set(documentoHabilId, {
        documentoHabilId,
        empenhoNumero,
      });
      empenhoNumbers.add(empenhoNumero);
    }

    const valor = parseCurrency(
      row.despesaspagas ||
        row.restosapagarpagosprocenproc ||
        row.restosapagarpagos ||
        row.valor ||
        '0',
    );
    const dataLancamento =
      row.dialancamento ||
      row.diadelancamento ||
      row.diaemissao ||
      row.dataemissao ||
      row.data ||
      '';

    const current = itemsMap.get(itemId);
    if (current) {
      current.valor += valor;
      return;
    }

    itemsMap.set(itemId, {
      id: itemId,
      documento_habil_id: documentoHabilId,
      doc_tipo: row.doctipo || 'OB',
      valor,
      data_emissao: formatDateForImports(dataLancamento),
      observacao: row.docobservacao || row.observacao || '',
    });
  });

  return {
    pipeline: 'ordens_bancarias',
    rowCount: parsed.rows.length,
    items: Array.from(itemsMap.values()),
    parentUpdates: Array.from(parentUpdates.values()),
    empenhoNumbers: Array.from(empenhoNumbers),
  };
}

function parseSituacoesDocumentos(text: string): ParsedEmailCsvImport {
  const parsed = parseNormalizedCsv(text, ['Documento Habil', 'DH - Situacao', 'DH - Valor Doc.Origem']);
  const rows = parsed.rows
    .map((row): SituacaoDocumentoImportRow | null => {
      const documento_habil_id = normalizeDocId(row.documentohabil);
      const situacao_codigo = String(row.dhsituacao || '').trim();
      if (!documento_habil_id || !situacao_codigo) return null;

      return {
        documento_habil_id,
        situacao_codigo,
        valor: parseCurrency(row.dhvalordocorigem),
        is_retencao:
          situacao_codigo.startsWith('DDF') ||
          situacao_codigo.startsWith('DDU') ||
          situacao_codigo === 'DOB001' ||
          situacao_codigo === 'DOB035',
      };
    })
    .filter((row): row is SituacaoDocumentoImportRow => row !== null);

  return { pipeline: 'situacoes_documentos', rowCount: rows.length, rows };
}

function parseCreditosDisponiveis(text: string): ParsedEmailCsvImport {
  const parsed = parseNormalizedCsv(text, ['PTRES', 'Metrica', 'Valor']);
  const updatesMap = new Map<string, CreditoDisponivelImportRow>();
  const detalhes: CreditoDisponivelDetalheImportRow[] = [];

  parsed.rows.forEach((row) => {
    const ptres = String(row.ptres || '').trim();
    if (!ptres) return;

    const metrica = String(row.metrica || '').trim();
    const valor = parseCurrencyOrNull(findSaldoValue(row));
    if (valor == null) return;

    detalhes.push({
      ptres,
      planoInterno: findValue(row, [/planointerno/i], ['pi', 'planointerno']).trim(),
      // O Tesouro Gerencial exporta a descricao do PI numa coluna sem cabecalho logo apos o PI.
      descricao: (
        findValue(row, [/descricao/i], ['descricao']) ||
        findFollowingUnnamedValue(row, parsed.headers, ['pi', 'planointerno'])
      ).trim(),
      metrica,
      valor,
    });

    const current = updatesMap.get(ptres);
    if (current) {
      current.valor += valor;
      if (!current.metrica && metrica) {
        current.metrica = metrica;
      }
      return;
    }

    updatesMap.set(ptres, { ptres, metrica, valor });
  });

  return {
    pipeline: 'creditos_disponiveis',
    rowCount: Array.from(updatesMap.values()).length,
    rows: Array.from(updatesMap.values()),
    detalhes,
  };
}

function parseContaDescentralizacoes(text: string): ParsedEmailCsvImport {
  const parsed = parseNormalizedCsv(text, ['PTRES', 'UG Executora', 'Metrica', 'Valor']);
  const hasUgColumn = parsed.headers.includes('ugexecutora');
  const updatesMap = new Map<string, ContaDescentralizacaoSaldoImportRow>();

  parsed.rows.forEach((row) => {
    const ptres = String(row.ptres || '').trim();
    if (!ptres) return;

    const metrica = String(row.metrica || '').trim();
    const valor = parseCurrencyOrNull(findSaldoValue(row));
    if (valor == null) return;

    // Com "UG Executora" cada linha é de um campus; sem UG de 6 dígitos (ex.: total) a linha é descartada.
    const campusUasg = hasUgColumn ? String(row.ugexecutora || '').trim() : '';
    if (hasUgColumn && !/^\d{6}$/.test(campusUasg)) return;

    const key = `${campusUasg}|${ptres}`;
    const current = updatesMap.get(key);
    if (current) {
      current.valor += valor;
      if (!current.metrica && metrica) {
        current.metrica = metrica;
      }
      return;
    }

    updatesMap.set(key, { campusUasg, ptres, metrica, valor });
  });

  return {
    pipeline: 'descentralizacoes_conta_saldos',
    rowCount: Array.from(updatesMap.values()).length,
    rows: Array.from(updatesMap.values()),
  };
}

function parseSiafiEmpenhos(text: string): ParsedEmailCsvImport {
  const rapSaldoHeader = findMatrixHeader(
    text,
    (candidate) =>
      candidate.normalizedKeys.includes('neccor') &&
      !candidate.normalizedKeys.includes('despesasempenhadascontroleempenho') &&
      (candidate.normalizedKeys.includes('metrica') ||
        candidate.normalizedKeys.includes('restosapagar') ||
        candidate.normalizedKeys.some((k) => k.includes('saldo') || k.includes('rap') || k.includes('ro') || k.includes('valor'))),
  );

  if (rapSaldoHeader) {
    const lines = parseLines(text);
    const headers = splitCsvLine(lines[rapSaldoHeader.index], rapSaldoHeader.separator);
    const findCol = (...keywords: string[]) => {
      for (const keyword of keywords) {
        const normalizedKeyword = normalizeSiafiHeader(keyword);
        const index = headers.findIndex((headerCell) =>
          normalizeSiafiHeader(headerCell).includes(normalizedKeyword),
        );
        if (index !== -1) return index;
      }

      return -1;
    };

    const colNE = headers.findIndex((headerCell) => normalizeSiafiHeader(headerCell) === 'NECCOR');
    const colMetrica = findCol('Metrica');
    const colValor = findCol(
      'Valor',
      'Saldo',
      'Saldo - Moeda Origem',
      'RESTOS A PAGAR',
      'RESTOS A PAGAR A PAGAR',
      'RESTOS A PAGAR INSCRITOS',
    );

    if (colNE === -1) {
      throw new Error('Coluna "NE CCor" e obrigatoria no CSV de saldo de RAP.');
    }

    const rows = lines
      .slice(rapSaldoHeader.index + 1)
      .map((line) => splitCsvLine(line, rapSaldoHeader.separator))
      .map((cols): SiafiEmpenhoData | null => {
        const numeroCompleto = String(cols[colNE] || '').trim();
        if (!numeroCompleto || !numeroCompleto.includes('NE')) return null;

        const metrica = colMetrica >= 0 ? String(cols[colMetrica] || '').trim() : '';
        if (metrica && !normalizeImportText(metrica).includes('SALDO') && !normalizeImportText(metrica).includes('RAP')) return null;

        const fallbackValue =
          cols.find(
            (value, index) =>
              index !== colNE && index !== colMetrica && String(value || '').trim() && parseCurrency(value) !== 0,
          ) ||
          cols.find(
            (value, index) => index !== colNE && index !== colMetrica && String(value || '').trim(),
          );
        const saldoRapOficial = parseCurrency(colValor >= 0 ? cols[colValor] : fallbackValue || '');
        // Linhas de cabeçalho repetidas no meio do CSV ("NE CCor") não têm número de NE: ignorar.
        const numeroResumido = numeroCompleto.match(/(\d{4}NE\d+)/)?.[1];
        if (!numeroResumido) return null;

        return {
          numeroCompleto,
          numeroResumido,
          processo: '',
          favorecidoNome: '',
          favorecidoDocumento: '',
          descricao: '',
          naturezaDespesa: '',
          planoInterno: '',
          ptres: '',
          isRap: true,
          valorEmpenhado: 0,
          valorLiquidadoOficial: 0,
          valorPagoOficial: 0,
          valorLiquidadoAPagar: 0,
          rapInscrito: 0,
          rapALiquidar: 0,
          rapLiquidado: 0,
          rapPago: 0,
          rapAPagar: saldoRapOficial,
          saldoRapOficial,
          rapSaldoOnly: true,
        };
      })
      .filter((row): row is SiafiEmpenhoData => row !== null);

    return { pipeline: 'siafi_empenhos', rowCount: rows.length, rows };
  }

  const header = findMatrixHeader(
    text,
    (candidate) =>
      candidate.normalizedKeys.includes('neccor') &&
      (candidate.normalizedKeys.includes('despesasempenhadascontroleempenho') ||
        candidate.normalizedKeys.includes('restosapagarinscritos')),
  );

  if (!header) {
    throw new Error('Coluna "NE CCor" nao encontrada nas primeiras linhas do arquivo SIAFI.');
  }

  const lines = parseLines(text);
  const headers = splitCsvLine(lines[header.index], header.separator);
  const findCol = (...keywords: string[]) => {
    for (const keyword of keywords) {
      const normalizedKeyword = normalizeSiafiHeader(keyword);
      const index = headers.findIndex((headerCell) =>
        normalizeSiafiHeader(headerCell).includes(normalizedKeyword),
      );
      if (index !== -1) return index;
    }

    return -1;
  };

  const colNE = headers.findIndex((headerCell) => normalizeSiafiHeader(headerCell) === 'NECCOR');
  const colProcesso = findCol('Num. Processo');
  const colFavorecidoNome = findCol('Favorecido Nome');
  const colFavorecidoNumero = findCol('Favorecido Numero');
  const colDescricao = findCol('Descricao', 'Observacao', 'Historico');
  const colNatureza = findCol('Natureza Despesa');
  const colPlanoInterno = findCol('PI Codigo') !== -1 ? findCol('PI Codigo') : findCol('Plano Interno');
  const colPtres = findCol('PTRES');
  const colDataEmpenho = findCol(
    'NE CCor - Data Emissao',
    'NE CCor - Data de Emissao',
    'NE CCor - Dia Emissao',
    'NE CCor - Dia de Emissao',
    'Data Emissao',
    'Data de Emissao',
    'Dia Emissao',
    'Dia de Emissao',
  );
  const colEmpenhadas = findCol('DESPESAS EMPENHADAS (CONTROLE EMPENHO)');
  const colLiquidadas = findCol('DESPESAS LIQUIDADAS (CONTROLE EMPENHO)');
  const colPagas = findCol('DESPESAS PAGAS (CONTROLE EMPENHO)');
  const colLiquidadasAPagar = findCol('DESPESAS LIQUIDADAS A PAGAR (CONTROLE EMPENHO)');
  const colRapInscritos = findCol('RESTOS A PAGAR INSCRITOS');
  const colRapALiquidar = findCol(
    'RESTOS A PAGAR NAO PROCESSADOS A LIQUIDAR',
    'RESTOS A PAGAR NAO PROCESSADOS REINSCRITOS',
  );
  const colRapLiquidadoAPagar = findCol(
    'RESTOS A PAGAR NAO PROCES. LIQUIDADOS A PAGAR',
    'RESTOS A PAGAR NAO PROCESSADOS LIQUIDADOS A PAGAR',
  );
  const colRapPagos = findCol('RESTOS A PAGAR PAGOS');
  const colRapAPagar = findCol('RESTOS A PAGAR A PAGAR');

  if (colNE === -1) {
    throw new Error('Coluna "NE CCor" nao encontrada no arquivo SIAFI.');
  }

  let currentYear = 0;
  for (let index = header.index + 1; index < lines.length; index += 1) {
    const match = lines[index].match(/(\d{4})NE\d+/);
    if (!match) continue;
    const year = Number.parseInt(match[1], 10);
    if (year > currentYear) currentYear = year;
  }
  if (!currentYear) currentYear = new Date().getFullYear();

  const rows = lines
    .slice(header.index + 1)
    .map((line) => splitCsvLine(line, header.separator))
    .map((cols): SiafiEmpenhoData | null => {
      const numeroCompleto = String(cols[colNE] || '').trim();
      if (!numeroCompleto || !numeroCompleto.includes('NE')) return null;

      // Linhas de cabeçalho repetidas no meio do CSV ("NE CCor") não têm número de NE: ignorar.
      const numeroResumido = numeroCompleto.match(/(\d{4}NE\d+)/)?.[1];
      if (!numeroResumido) return null;
      const anoEmpenho = Number.parseInt(numeroResumido.slice(0, 4), 10);
      const isRap = anoEmpenho < currentYear;
      const safeValue = (index: number) => (index >= 0 && index < cols.length ? cols[index] : '');

      const valorEmpenhado = parseCurrency(safeValue(colEmpenhadas));
      const valorLiquidadoOficial = parseCurrency(safeValue(colLiquidadas));
      const valorPagoOficial = parseCurrency(safeValue(colPagas));
      const valorLiquidadoAPagar = isRap
        ? parseCurrency(safeValue(colRapLiquidadoAPagar))
        : colLiquidadasAPagar !== -1
          ? parseCurrency(safeValue(colLiquidadasAPagar))
          : valorLiquidadoOficial - valorPagoOficial;

      const rapInscrito = parseCurrency(safeValue(colRapInscritos));
      const rapALiquidar = parseCurrency(safeValue(colRapALiquidar));
      const rapPago = parseCurrency(safeValue(colRapPagos));
      const rapAPagar = parseCurrency(safeValue(colRapAPagar));
      const rapLiquidado = Math.max(0, rapInscrito - rapALiquidar);

      return {
        numeroCompleto,
        numeroResumido,
        processo: String(safeValue(colProcesso) || '').trim(),
        favorecidoNome: String(safeValue(colFavorecidoNome) || '').trim(),
        favorecidoDocumento: formatDocumento(String(safeValue(colFavorecidoNumero) || '').trim()),
        descricao: String(safeValue(colDescricao) || '').trim(),
        naturezaDespesa: String(safeValue(colNatureza) || '').trim(),
        planoInterno: String(safeValue(colPlanoInterno) || '').trim(),
        ptres: String(safeValue(colPtres) || '').trim(),
        isRap,
        dataEmpenho: parseSiafiDate(safeValue(colDataEmpenho)),
        valorEmpenhado,
        valorLiquidadoOficial,
        valorPagoOficial,
        valorLiquidadoAPagar,
        rapInscrito,
        rapALiquidar,
        rapLiquidado,
        rapPago,
        rapAPagar,
      };
    })
    .filter((row): row is SiafiEmpenhoData => row !== null);

  return { pipeline: 'siafi_empenhos', rowCount: rows.length, rows };
}

function parsePfSolicitacoes(text: string): ParsedEmailCsvImport {
  const parsed = parseNormalizedCsv(text, ['PF', 'PF - Evento', 'PF - Acao']);
  const rows: PfSolicitacaoImportRow[] = [];

  parsed.rows.forEach((row) => {
    const rawPf = String(row.pf || row.numeropf || '').trim();
    if (!rawPf) return;

    const acao = String(row.pfacao || row.acao || '').trim();
    const evento = String(row.pfevento || row.evento || '').trim();
    const valor = parseCurrency(row.pfvalorlinha || row.valorlinha || row.valor || '0');

    if (acao && !['1', '2'].includes(acao) && !['591292', '591296'].includes(evento)) {
      return;
    }

    const ugFavorecida = String(row.favorecidodoc || row.favorecidonumero || row.ugfavorecida || '').trim();
    const dataEmissao = formatDateForImports(row.emissaodia || row.dataemissao || row.diaemissao || row.data || '');
    const finalidade = String(row.docobservacao || row.observacao || row.finalidade || '').trim();
    const fonteRecurso = String(row.pffonterecursos || row.fonterecursos || row.fonterecurso || row.fonte || '').trim();
    const vinculacao = String(row.pfvinculacaopagamento || row.vinculacaopagamento || row.vinculacao || '').trim();
    const modalidade = String(row.pfsituacao || row.situacao || row.modalidade || '').trim();
    const mesReferencia = String(row.pfmes || row.mes || row.mesreferencia || '').trim();

    rows.push({
      numeroPf: rawPf,
      ugEmitente: rawPf.substring(0, 6),
      ugFavorecida,
      evento,
      acao,
      fonteRecurso,
      vinculacao,
      modalidade,
      mesReferencia,
      dataEmissao,
      valor,
      finalidade,
    });
  });

  return { pipeline: 'pf_solicitacoes', rowCount: rows.length, rows };
}

function parsePfAprovacoes(text: string): ParsedEmailCsvImport {
  const parsed = parseNormalizedCsv(text, ['PF', 'PF - Evento', 'PF - Acao']);
  const rows: PfAprovacaoLiberacaoImportRow[] = [];

  parsed.rows.forEach((row) => {
    const rawPf = String(row.pf || row.numeropf || '').trim();
    if (!rawPf) return;

    const acao = String(row.pfacao || row.acao || '').trim();
    const evento = String(row.pfevento || row.evento || '').trim();
    const valor = parseCurrency(row.pfvalorlinha || row.valorlinha || row.valor || '0');
    const dataEmissao = formatDateForImports(row.emissaodia || row.dataemissao || row.diaemissao || row.data || '');
    const observacao = String(row.docobservacao || row.observacao || '').trim();
    const fonteRecurso = String(row.pffonterecursos || row.fonterecursos || row.fonterecurso || row.fonte || '').trim();
    const vinculacao = String(row.pfvinculacaopagamento || row.vinculacaopagamento || row.vinculacao || '').trim();
    const modalidade = String(row.pfsituacao || row.situacao || row.modalidade || '').trim();

    rows.push({
      numeroPf: rawPf,
      ugEmitente: rawPf.substring(0, 6),
      evento,
      acao,
      fonteRecurso,
      vinculacao,
      modalidade,
      dataEmissao,
      valor,
      observacao,
    });
  });

  return { pipeline: 'pf_aprovacoes', rowCount: rows.length, rows };
}

export function decodeCsvBytes(bytes: Uint8Array) {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes);
  }

  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes);
  }

  const utf8 = new TextDecoder('utf-8').decode(bytes);
  if (utf8.includes('\ufffd')) {
    return new TextDecoder('iso-8859-1').decode(bytes);
  }

  return utf8;
}

export function extractEmailAddress(value: string) {
  const match = value.match(/<([^>]+)>/);
  return normalizeText(match?.[1] || value);
}

export function parseEmailCsvImport({
  fileName,
  text,
  pipelineHint = 'auto',
  subject,
}: {
  fileName: string;
  text: string;
  pipelineHint?: EmailCsvPipelineHint;
  subject?: string;
}): ParsedEmailCsvImport {
  const normalizedText = stripBom(text);
  const pipeline =
    pipelineHint !== 'auto'
      ? pipelineHint
      : autoDetectPipeline(normalizedText, fileName, subject);

  switch (pipeline) {
    case 'financeiro':
      return parseFinanceiro(normalizedText);
    case 'lc':
      return parseLc(normalizedText);
    case 'retencoes_efd_reinf':
      return parseRetencoesEfdReinf(normalizedText);
    case 'descentralizacoes':
      return parseDescentralizacoes(normalizedText);
    case 'descentralizacoes_conta_saldos':
      return parseContaDescentralizacoes(normalizedText);
    case 'documentos_habeis':
      return parseDocumentosHabeis(normalizedText);
    case 'liquidacoes':
      return parseLiquidacoes(normalizedText);
    case 'ordens_bancarias':
      return parseOrdensBancarias(normalizedText);
    case 'situacoes_documentos':
      return parseSituacoesDocumentos(normalizedText);
    case 'creditos_disponiveis':
      return parseCreditosDisponiveis(normalizedText);
    case 'siafi_empenhos':
      return parseSiafiEmpenhos(normalizedText);
    case 'pf_solicitacoes':
      return parsePfSolicitacoes(normalizedText);
    case 'pf_aprovacoes':
      return parsePfAprovacoes(normalizedText);
    default:
      throw new Error(`Pipeline nao suportado: ${pipeline satisfies never}`);
  }
}
