// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { formatarNumeroPregao, lerNumeroPregao, numeroPregaoValido, variantesNumeroPregao } from '@/lib/pregaoNumero';

describe('número do pregão', () => {
  it('separa número e ano do que foi digitado ou colado', () => {
    expect(lerNumeroPregao('90006/2026')).toEqual({ numero: '90006', ano: '2026' });
    expect(lerNumeroPregao('Pregão nº 14/2026')).toEqual({ numero: '14', ano: '2026' });
    expect(lerNumeroPregao('9000612')).toEqual({ numero: '90006', ano: null });
  });

  it('mostra sempre com 5 dígitos e só aceita número e ano completos', () => {
    expect(formatarNumeroPregao('14', '2026')).toBe('00014/2026');
    expect(numeroPregaoValido({ numero: '14', ano: '2026' })).toBe(true);
    expect(numeroPregaoValido({ numero: '0', ano: '2026' })).toBe(false);
    expect(numeroPregaoValido({ numero: '14', ano: '202' })).toBe(false);
  });

  it('considera zeros à esquerda e o 90000 do Compras.gov', () => {
    expect(variantesNumeroPregao('14')).toEqual({ exatas: ['14', '00014'], equivalentes: ['90014'] });
    expect(variantesNumeroPregao('90014')).toEqual({ exatas: ['90014'], equivalentes: ['14', '00014'] });
  });
});
