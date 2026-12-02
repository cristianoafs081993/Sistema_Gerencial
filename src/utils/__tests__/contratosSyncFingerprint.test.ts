// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  computeContratoSyncFingerprint,
  getSyncFingerprintWeek,
  isContratoSyncUnchanged,
} from '@/utils/contratosSyncFingerprint';

describe('impressão digital do sync de contratos', () => {
  const payload = { contrato: { api_contrato_id: 1, valor_global: 10 }, faturas: [{ id: 9, valor: '1,00' }] };

  it('é estável para o mesmo payload na mesma semana', async () => {
    const segunda = new Date('2026-11-30T06:00:00Z');
    const sexta = new Date('2026-12-04T06:00:00Z');
    expect(getSyncFingerprintWeek(segunda)).toBe('2026-11-30');
    expect(getSyncFingerprintWeek(sexta)).toBe('2026-11-30');
    const a = await computeContratoSyncFingerprint(payload, segunda);
    const b = await computeContratoSyncFingerprint(structuredClone(payload), sexta);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(b).toBe(a);
    expect(isContratoSyncUnchanged(a, b)).toBe(true);
  });

  it('muda quando o payload muda ou a semana vira', async () => {
    const now = new Date('2026-12-02T06:00:00Z');
    const base = await computeContratoSyncFingerprint(payload, now);
    const alterado = await computeContratoSyncFingerprint({ ...payload, faturas: [{ id: 9, valor: '2,00' }] }, now);
    const semanaSeguinte = await computeContratoSyncFingerprint(payload, new Date('2026-12-07T06:00:00Z'));
    expect(alterado).not.toBe(base);
    expect(semanaSeguinte).not.toBe(base);
  });

  it('considera alterado quando não há impressão digital gravada', () => {
    expect(isContratoSyncUnchanged(null, 'abc')).toBe(false);
    expect(isContratoSyncUnchanged(undefined, 'abc')).toBe(false);
    expect(isContratoSyncUnchanged('abc', 'abd')).toBe(false);
  });
});
