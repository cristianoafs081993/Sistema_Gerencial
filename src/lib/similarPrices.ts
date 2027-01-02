import type { PriceResearchCandidate } from '@/lib/priceResearch';

/** Ainda sem avaliação: material do mesmo PDM com outro CATMAT ou, em serviço, uma compra do mesmo CATSER. */
export type SimilarMaterial = {
  /** Em serviço é só o número da compra na lista. */
  catalogCode: string;
  description: string;
  /** 0 a 1, pela comparação de medidas e características. */
  score: number;
  differences: string[];
  candidates: PriceResearchCandidate[];
};

export type SimilarSearch = { kind?: 'service'; target: string; materials: SimilarMaterial[] };

export type SimilarVerdict = {
  catalogCode: string;
  verdict: 'equivalent' | 'similar' | 'different';
  reason: string;
};

/** O PCA diz "CX" sem o conteúdo; estas são as embalagens achadas nas compras, da mais comum à menos comum. */
export type PackagingOption = { unit: string; capacity: number; measureUnit: string; count: number };

const MAX_SIMILAR_PRICES = 15;
/** Sem o Gemini, só entra o que a comparação por código considera bem próximo. */
const MIN_SCORE_WITHOUT_AI = 0.7;

/** Serviços mostrados quando ninguém confirmou que são o mesmo serviço. */
const MAX_UNREVIEWED_SERVICES = 10;
/** Preço fora da faixa de 1/5 a 5 vezes a mediana costuma ser contrato inteiro ou outra forma de cobrança. */
const MAX_PRICE_DISTANCE = 5;

/**
 * Os preços entram marcados: o servidor confere a lista de qualquer forma, então não há um passo à parte.
 * Só fica desmarcado, com motivo, o preço muito longe dos demais, que distorceria a estimativa.
 */
function markCandidates(
  entries: Array<{ material: SimilarMaterial; reason: string; matchType: PriceResearchCandidate['matchType']; confirmed?: boolean }>,
): PriceResearchCandidate[] {
  const pricesOf = (list: typeof entries) => list
    .flatMap(({ material }) => material.candidates.map(({ comparableUnitPrice }) => comparableUnitPrice)).sort((a, b) => a - b);
  // A faixa vem dos preços confirmados como iguais, quando há o bastante deles.
  const confirmed = pricesOf(entries.filter((entry) => entry.confirmed));
  const prices = confirmed.length >= 3 ? confirmed : pricesOf(entries);
  const median = prices[Math.floor(prices.length / 2)] ?? 0;
  const inRange = (price: number) => prices.length < 3
    || (price <= median * MAX_PRICE_DISTANCE && price >= median / MAX_PRICE_DISTANCE);
  const candidates = entries.flatMap(({ material, reason, matchType }) => material.candidates.map((candidate) => {
    const selected = inRange(candidate.comparableUnitPrice);
    return {
      ...candidate,
      matchType,
      aiScore: Math.round(material.score * 100),
      aiReason: selected ? reason : 'Preço muito longe dos demais',
      selected,
      exclusionReason: selected ? '' : 'Preço muito longe dos demais encontrados para o item.',
    };
  }));
  return [...candidates.filter(({ selected }) => selected), ...candidates.filter(({ selected }) => !selected)];
}

/**
 * Compras do mesmo CATSER: primeiro as que o Gemini disse ser o mesmo serviço, depois as que podem ser.
 * Nunca fica vazio: sem avaliação, ou sem nada reconhecido, entram as de texto mais próximo.
 */
function buildServiceCandidates(search: SimilarSearch, verdicts: SimilarVerdict[] | null): PriceResearchCandidate[] {
  const byId = new Map((verdicts ?? []).map((verdict) => [verdict.catalogCode, verdict]));
  const withVerdict = (verdict: SimilarVerdict['verdict'], fallback: string) => search.materials
    .filter(({ catalogCode }) => byId.get(catalogCode)?.verdict === verdict)
    .map((material) => ({ material, reason: byId.get(material.catalogCode)?.reason || fallback, matchType: 'exact' as const, confirmed: verdict === 'equivalent' }));
  const reviewed = [...withVerdict('equivalent', 'Mesmo serviço'), ...withVerdict('similar', 'Falta informação para confirmar')];
  if (reviewed.length > 0) return markCandidates(reviewed);
  const reason = 'Mesmo CATSER, descrição mais próxima';
  return markCandidates(search.materials.slice(0, MAX_UNREVIEWED_SERVICES).map((material) => ({ material, reason, matchType: 'exact' as const })));
}

/**
 * Transforma os parecidos em cotações do item. Com avaliação do Gemini, sai todo material que ele
 * chama de diferente ou deixa sem resposta; sem avaliação, ficam só os mais próximos.
 */
export function buildSimilarCandidates(search: SimilarSearch, verdicts: SimilarVerdict[] | null): PriceResearchCandidate[] {
  if (search.kind === 'service') return buildServiceCandidates(search, verdicts);
  const byCode = new Map((verdicts ?? []).map((verdict) => [verdict.catalogCode, verdict]));
  const entries = search.materials
    .flatMap((material) => {
      const answer = byCode.get(material.catalogCode);
      const verdict = verdicts
        ? answer?.verdict ?? 'different'
        : material.score >= MIN_SCORE_WITHOUT_AI ? 'similar' : 'different';
      if (verdict === 'different') return [];
      const reason = answer?.reason || material.differences.slice(0, 2).join('; ') || 'Mesmas características principais';
      return [{ material, matchType: verdict, reason, confirmed: verdict === 'equivalent' }];
    })
    .sort((left, right) => (
      left.matchType === right.matchType
        ? right.material.score - left.material.score
        : left.matchType === 'equivalent' ? -1 : 1
    ));
  return markCandidates(entries).slice(0, MAX_SIMILAR_PRICES);
}

/** O Gemini avaliou e disse que nenhuma compra é o serviço pedido: a descrição do item deve estar genérica ou errada. */
export function isServiceUnrecognized(search: Pick<SimilarSearch, 'kind'>, verdicts: SimilarVerdict[] | undefined) {
  return search.kind === 'service' && Boolean(verdicts) && verdicts!.every(({ verdict }) => verdict === 'different');
}

export function formatPackaging(option: Pick<PackagingOption, 'unit' | 'capacity' | 'measureUnit'>) {
  if (option.unit === option.measureUnit && option.capacity === 1) return option.unit;
  return `${option.unit} com ${option.capacity.toLocaleString('pt-BR')} ${option.measureUnit}`;
}
