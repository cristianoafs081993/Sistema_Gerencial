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
 * Compras do mesmo CATSER. Entra marcado só o que o Gemini disse ser o mesmo serviço e tem preço
 * na faixa dos demais; o resto fica a conferir. Nunca fica vazio: sem nada reconhecido, mostra os
 * de texto mais próximo.
 */
function buildServiceCandidates(search: SimilarSearch, verdicts: SimilarVerdict[] | null): PriceResearchCandidate[] {
  const byId = new Map((verdicts ?? []).map((verdict) => [verdict.catalogCode, verdict]));
  const toCheck = (materials: SimilarMaterial[], reason: string) => materials
    .slice(0, MAX_UNREVIEWED_SERVICES)
    .flatMap((material) => material.candidates.map((candidate) => serviceCandidate(candidate, material.score, reason, false)));
  if (!verdicts) return toCheck(search.materials, 'Mesmo CATSER; confira se é o mesmo serviço');

  const same = search.materials.filter(({ catalogCode }) => byId.get(catalogCode)?.verdict === 'equivalent');
  const close = search.materials.filter(({ catalogCode }) => byId.get(catalogCode)?.verdict === 'similar');
  if (same.length + close.length === 0) return toCheck(search.materials, 'O Gemini não reconheceu o mesmo serviço; confira');

  const prices = same.flatMap(({ candidates }) => candidates.map((candidate) => candidate.comparableUnitPrice)).sort((a, b) => a - b);
  const median = prices[Math.floor(prices.length / 2)] ?? 0;
  const inRange = (price: number) => prices.length < 3
    || (price <= median * MAX_PRICE_DISTANCE && price >= median / MAX_PRICE_DISTANCE);
  const build = (materials: SimilarMaterial[], isSame: boolean) => materials.flatMap((material) => material.candidates.map((candidate) => {
    const reason = byId.get(material.catalogCode)?.reason;
    if (isSame && !inRange(candidate.comparableUnitPrice)) {
      return serviceCandidate(candidate, material.score, 'Preço muito longe dos demais; pode ser o contrato inteiro', false);
    }
    return serviceCandidate(candidate, material.score, reason || (isSame ? 'Mesmo serviço' : 'Falta informação para confirmar'), isSame);
  }));
  const candidates = [...build(same, true), ...build(close, false)];
  return [...candidates.filter((candidate) => candidate.selected), ...candidates.filter((candidate) => !candidate.selected)];
}

function serviceCandidate(candidate: PriceResearchCandidate, score: number, reason: string, selected: boolean): PriceResearchCandidate {
  return {
    ...candidate,
    matchType: selected ? 'exact' : 'similar',
    aiScore: Math.round(score * 100),
    aiReason: reason,
    selected,
    exclusionReason: selected ? '' : `Serviço do mesmo CATSER, não confirmado: ${reason}`,
  };
}

/**
 * Transforma os materiais parecidos em candidatos desmarcados. Com avaliação do Gemini, sai tudo que
 * ele chama de diferente ou deixa sem resposta; sem avaliação, ficam só os mais próximos.
 */
export function buildSimilarCandidates(search: SimilarSearch, verdicts: SimilarVerdict[] | null): PriceResearchCandidate[] {
  if (search.kind === 'service') return buildServiceCandidates(search, verdicts);
  const byCode = new Map((verdicts ?? []).map((verdict) => [verdict.catalogCode, verdict]));
  return search.materials
    .flatMap((material) => {
      const answer = byCode.get(material.catalogCode);
      const verdict = verdicts
        ? answer?.verdict ?? 'different'
        : material.score >= MIN_SCORE_WITHOUT_AI ? 'similar' : 'different';
      if (verdict === 'different') return [];
      const reason = answer?.reason || material.differences.slice(0, 2).join('; ') || 'Mesmas características principais';
      return [{ material, verdict, reason }];
    })
    .sort((left, right) => (
      left.verdict === right.verdict
        ? right.material.score - left.material.score
        : left.verdict === 'equivalent' ? -1 : 1
    ))
    .flatMap(({ material, verdict, reason }) => material.candidates.map((candidate) => ({
      ...candidate,
      matchType: verdict,
      aiScore: Math.round(material.score * 100),
      aiReason: reason,
      selected: false,
      exclusionReason: `CATMAT ${material.catalogCode} parecido, não confirmado: ${reason}`,
    })))
    .slice(0, MAX_SIMILAR_PRICES);
}

export function formatPackaging(option: Pick<PackagingOption, 'unit' | 'capacity' | 'measureUnit'>) {
  if (option.unit === option.measureUnit && option.capacity === 1) return option.unit;
  return `${option.unit} com ${option.capacity.toLocaleString('pt-BR')} ${option.measureUnit}`;
}
