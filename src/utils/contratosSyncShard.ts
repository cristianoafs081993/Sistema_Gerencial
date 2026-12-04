// Divide os contratos de uma UASG em partes para que cada chamada do
// sync-contratos-comprasnet caiba no limite de CPU (2 s) da Edge Function.
// Cada contrato cai sempre na mesma parte (api_contrato_id % partes).
export const CONTRATOS_SYNC_MAX_PARTES = 10;

export type ContratosSyncShard = { parte: number; partes: number };

export function parseContratosSyncShard(parte: unknown, partes: unknown): ContratosSyncShard {
  if (parte == null && partes == null) return { parte: 0, partes: 1 };

  const total = Number(partes ?? 1);
  const index = Number(parte ?? 0);
  if (!Number.isInteger(total) || total < 1 || total > CONTRATOS_SYNC_MAX_PARTES) {
    throw new Error(`"partes" deve ser um inteiro entre 1 e ${CONTRATOS_SYNC_MAX_PARTES}.`);
  }
  if (!Number.isInteger(index) || index < 0 || index >= total) {
    throw new Error('"parte" deve ser um inteiro entre 0 e partes - 1.');
  }
  return { parte: index, partes: total };
}

export function isContratoInShard(apiContratoId: number, shard: ContratosSyncShard) {
  if (shard.partes <= 1) return true;
  return Math.abs(Math.trunc(apiContratoId)) % shard.partes === shard.parte;
}
