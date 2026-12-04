import { describe, expect, it } from 'vitest';

import { isContratoInShard, parseContratosSyncShard } from '../contratosSyncShard';

describe('contratosSyncShard', () => {
  it('usa uma única parte quando nada é informado', () => {
    expect(parseContratosSyncShard(undefined, undefined)).toEqual({ parte: 0, partes: 1 });
    expect(isContratoInShard(123, { parte: 0, partes: 1 })).toBe(true);
  });

  it('rejeita partes inválidas', () => {
    expect(() => parseContratosSyncShard(3, 3)).toThrow();
    expect(() => parseContratosSyncShard(0, 0)).toThrow();
    expect(() => parseContratosSyncShard(0, 11)).toThrow();
    expect(() => parseContratosSyncShard(0.5, 2)).toThrow();
  });

  it('coloca cada contrato em exatamente uma parte', () => {
    const ids = Array.from({ length: 50 }, (_, index) => 1000 + index * 7);
    const partes = 3;
    for (const id of ids) {
      const hits = Array.from({ length: partes }, (_, parte) => isContratoInShard(id, { parte, partes }))
        .filter(Boolean);
      expect(hits).toHaveLength(1);
    }
  });
});
