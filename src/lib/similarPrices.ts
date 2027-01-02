import type { PriceResearchCandidate } from '@/lib/priceResearch';

/** Material do mesmo PDM do item, com CATMAT diferente, ainda sem avaliação. */
export type SimilarMaterial = {
  catalogCode: string;
  description: string;
  /** 0 a 1, pela comparação de medidas e características. */
  score: number;
  differences: string[];
  candidates: PriceResearchCandidate[];
};

export type SimilarSearch = { target: string; materials: SimilarMaterial[] };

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

/**
 * Transforma os materiais parecidos em candidatos desmarcados. Com avaliação do Gemini, sai tudo que
 * ele chama de diferente ou deixa sem resposta; sem avaliação, ficam só os mais próximos.
 */
export function buildSimilarCandidates(search: SimilarSearch, verdicts: SimilarVerdict[] | null): PriceResearchCandidate[] {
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
