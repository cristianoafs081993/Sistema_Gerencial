// Impressão digital do que o sync-contratos-comprasnet gravaria para um
// contrato. Quando ela não muda entre execuções, o contrato e seus filhos não
// são regravados, o que evita apagar e reinserir milhares de linhas por dia sem
// nenhuma mudança. O início da semana (segunda-feira, UTC) entra no cálculo
// para forçar uma regravação completa por semana.
export function getSyncFingerprintWeek(now: Date) {
  const weekStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7)));
  return weekStart.toISOString().slice(0, 10);
}

export async function computeContratoSyncFingerprint(value: unknown, now: Date) {
  const payload = JSON.stringify({ v: 1, week: getSyncFingerprintWeek(now), value });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function isContratoSyncUnchanged(storedFingerprint: string | null | undefined, fingerprint: string) {
  return Boolean(storedFingerprint) && storedFingerprint === fingerprint;
}
