export type PriceCatalogType = 'material' | 'service';

export type PriceCatalogSuggestion = {
  code: string;
  catalogType: PriceCatalogType;
  description: string;
  context: string;
  score: number;
  rawScore?: number;
  reason: string;
  /** Motivo do Gemini, quando ele apontou este código como um dos mais prováveis. */
  aiReason?: string;
};

type CompactCatalogEntry = [
  code: string,
  description: string,
  context: string,
  normalizedSearchText: string,
];

type CompactCatalog = {
  version: number;
  type: PriceCatalogType;
  generatedAt: string;
  source: string;
  entries: CompactCatalogEntry[];
};

const STOP_WORDS = new Set([
  'a', 'ao', 'aos', 'as', 'com', 'da', 'das', 'de', 'do', 'dos', 'e', 'em', 'na', 'nas',
  'no', 'nos', 'o', 'os', 'ou', 'para', 'por', 'sem', 'sob', 'um', 'uma',
  'aquisicao', 'contratacao', 'fornecimento', 'item', 'servico', 'servicos', 'unidade',
]);

const SHORT_DOMAIN_TOKENS = new Set(['ar', 'g', 'kg', 'l', 'ml', 'rh', 'ti', 'tv']);

const catalogCache = new Map<PriceCatalogType, Promise<CompactCatalog>>();

export function normalizeCatalogText(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalToken(token: string) {
  if (token.length > 4 && token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

function tokenize(value: unknown) {
  return normalizeCatalogText(value)
    .split(' ')
    .map(canonicalToken)
    .filter((token) => (
      token.length >= 3
      || /^\d+$/.test(token)
      || SHORT_DOMAIN_TOKENS.has(token)
    ) && !STOP_WORDS.has(token));
}

export async function parseCatalogResponse(response: Response) {
  if (!response.ok) throw new Error(`Catálogo indisponível: HTTP ${response.status}.`);

  const bytes = new Uint8Array(await response.arrayBuffer());
  const isGzipPayload = bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (!isGzipPayload) {
    return JSON.parse(new TextDecoder().decode(bytes)) as CompactCatalog;
  }

  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Este navegador não suporta a descompactação do catálogo.');
  }

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    }
  }).pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json() as Promise<CompactCatalog>;
}

async function loadCatalog(catalogType: PriceCatalogType) {
  const cached = catalogCache.get(catalogType);
  if (cached) return cached;

  const fileName = catalogType === 'material' ? 'catmat.json.gz' : 'catser.json.gz';
  const baseUrl = import.meta.env.BASE_URL || '/';
  const promise = fetch(`${baseUrl}catalogs/${fileName}`)
    .then(parseCatalogResponse)
    .catch((error) => {
      catalogCache.delete(catalogType);
      throw error;
    });
  catalogCache.set(catalogType, promise);
  return promise;
}

function insertTopSuggestion(
  suggestions: PriceCatalogSuggestion[],
  suggestion: PriceCatalogSuggestion,
  limit: number,
) {
  const index = suggestions.findIndex(
    (current) => (suggestion.rawScore ?? suggestion.score) > (current.rawScore ?? current.score)
  );
  if (index < 0) suggestions.push(suggestion);
  else suggestions.splice(index, 0, suggestion);
  if (suggestions.length > limit) suggestions.pop();
}

export function rankCatalogEntries(
  description: string,
  catalogType: PriceCatalogType,
  entries: CompactCatalogEntry[],
  limit = 50,
) {
  const normalizedQuery = normalizeCatalogText(description);
  const queryTokens = [...new Set(tokenize(description))];
  if (queryTokens.length === 0) return [];

  const queryNumbers = queryTokens.filter((token) => /^\d+$/.test(token));
  const significantTokens = queryTokens
    .filter((token) => !/^\d+$/.test(token))
    .sort((left, right) => right.length - left.length)
    .slice(0, 5);
  const queryBigrams = queryTokens.slice(0, -1).map((token, index) => `${token} ${queryTokens[index + 1]}`);
  const suggestions: PriceCatalogSuggestion[] = [];

  for (const [code, candidateDescription, context, normalizedSearchText] of entries) {
    if (
      significantTokens.length > 0
      && !significantTokens.some((token) => normalizedSearchText.includes(token))
    ) {
      continue;
    }

    const candidateTokenList = normalizedSearchText.split(' ');
    const candidateTokens = new Set(candidateTokenList);
    let matchedWeight = 0;
    let totalWeight = 0;
    let matchedTerms = 0;
    for (const token of queryTokens) {
      const weight = /^\d+$/.test(token) ? 3 : Math.min(2.2, 1 + (token.length / 10));
      totalWeight += weight;
      if (candidateTokens.has(token)) {
        matchedWeight += weight;
        matchedTerms += 1;
      }
    }

    const coverage = totalWeight > 0 ? matchedWeight / totalWeight : 0;
    if (coverage < 0.2) continue;

    const matchedBigrams = queryBigrams.filter((bigram) => normalizedSearchText.includes(bigram)).length;
    const missingNumbers = queryNumbers.filter((number) => !candidateTokens.has(number));
    const numberAdjustment = queryNumbers.length === 0
      ? 0
      : ((queryNumbers.length - missingNumbers.length) * 3) - (missingNumbers.length * 6);
    const phraseBonus = normalizedSearchText.includes(normalizedQuery) ? 18 : 0;
    const candidateObjectTokens = tokenize(candidateDescription.split(/[,;:-]/, 1)[0]);
    const matchedObjectTokens = candidateObjectTokens.filter((token) => queryTokens.includes(token)).length;
    const objectScore = candidateObjectTokens.length > 0
      ? (matchedObjectTokens / candidateObjectTokens.length) * 28
      : 0;
    const objectPenalty = matchedObjectTokens === 0 ? -12 : 0;
    const firstCandidateToken = candidateObjectTokens[0];
    const descriptionPrefixBonus = firstCandidateToken && queryTokens.includes(firstCandidateToken) ? 15 : 0;
    const rawScore = (coverage * 68)
      + Math.min(30, matchedBigrams * 12)
      + numberAdjustment
      + phraseBonus
      + descriptionPrefixBonus
      + objectScore
      + objectPenalty;
    const scoreCeiling = missingNumbers.length > 0 ? 92 : 100;
    const score = Math.max(0, Math.min(scoreCeiling, Math.round(rawScore)));
    if (score < 25) continue;

    const numericReason = queryNumbers.length === 0
      ? ''
      : missingNumbers.length === 0
        ? ' Especificações numéricas coincidem.'
        : ` Rever números: ${missingNumbers.join(', ')} não coincidem.`;

    insertTopSuggestion(suggestions, {
      code,
      catalogType,
      description: candidateDescription,
      context,
      score,
      rawScore,
      reason: `${matchedTerms} de ${queryTokens.length} termos relevantes coincidem.${numericReason}`,
    }, limit);
  }

  return suggestions;
}

/** Entradas da classe informada; o contexto do catálogo é "GRUPO > CLASSE > PDM". */
export function filterCatalogEntriesByClass(entries: CompactCatalogEntry[], className: string) {
  const target = normalizeCatalogText(className);
  return entries.filter(([, , context]) => normalizeCatalogText(context.split(' > ')[1]) === target);
}

/**
 * O CATSER guarda a classe no primeiro trecho do contexto e perdeu as letras acentuadas
 * ("SERVI¿S DE MANUTEN¿O"): cada "¿" vale de uma a três letras.
 */
export function filterServiceEntriesByClass(entries: CompactCatalogEntry[], className: string) {
  const target = className.replace(/\s+/g, ' ').trim().toUpperCase();
  const matches = new Map<string, boolean>();
  return entries.filter(([, , context]) => {
    const name = context.split(' > ')[0].replace(/\s+/g, ' ').trim().toUpperCase();
    if (!matches.has(name)) {
      const pattern = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/¿+/g, '.{1,3}');
      matches.set(name, new RegExp(`^${pattern}$`).test(target));
    }
    return matches.get(name);
  });
}

/** Palavras do dia a dia que o CATSER escreve de outro jeito. */
const SERVICE_SYNONYMS: Record<string, string> = {
  aluguel: 'locacao', alugar: 'locacao', conserto: 'manutencao', reparo: 'manutencao', consertar: 'manutencao',
  onibus: 'veiculo', van: 'veiculo', carro: 'veiculo', coffee: 'buffet', tenda: 'cobertura', toldo: 'cobertura',
};

/** Mais códigos que em material: as descrições são curtas e a classe inteira cabe na avaliação. */
const MAX_SERVICE_SUGGESTIONS = 60;

/**
 * O CATSER tem poucos códigos e nomes genéricos ("coffee break" é BUFFET), então a busca por texto
 * sozinha falha: entram também os códigos da classe informada no PCA.
 */
export function rankServiceEntries(description: string, entries: CompactCatalogEntry[], className?: string) {
  const query = normalizeCatalogText(description).split(' ')
    .map((word) => SERVICE_SYNONYMS[canonicalToken(word)] ?? SERVICE_SYNONYMS[word] ?? word).join(' ');
  const inClass = className ? filterServiceEntriesByClass(entries, className) : [];
  const suggestions = new Map<string, PriceCatalogSuggestion>();
  const add = (suggestion: PriceCatalogSuggestion) => {
    if (!suggestions.has(suggestion.code)) suggestions.set(suggestion.code, suggestion);
  };
  rankCatalogEntries(query, 'service', inClass, MAX_SERVICE_SUGGESTIONS).forEach(add);
  rankCatalogEntries(query, 'service', entries, 20).forEach(add);
  for (const [code, text, context] of inClass) {
    add({ code, catalogType: 'service', description: text, context, score: 0, reason: 'Mesma classe do PCA.' });
  }
  return [...suggestions.values()].slice(0, MAX_SERVICE_SUGGESTIONS);
}

export async function findCatalogSuggestionsDirect(
  description: string,
  catalogType: PriceCatalogType,
  limit = 50,
  className?: string,
) {
  const catalog = await loadCatalog(catalogType);
  if (catalogType === 'service') return rankServiceEntries(description, catalog.entries, className);
  if (className) {
    const inClass = rankCatalogEntries(description, catalogType, filterCatalogEntriesByClass(catalog.entries, className), limit);
    // A classe do PCA pode estar errada ou ser "ITENS DIVERSOS": sem nada bom nela, vale o catálogo inteiro.
    if ((inClass[0]?.score ?? 0) >= 50) return inClass;
  }
  return rankCatalogEntries(description, catalogType, catalog.entries, limit);
}

export function clearPriceCatalogCache() {
  catalogCache.clear();
}
