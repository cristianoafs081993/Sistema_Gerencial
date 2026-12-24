import { describe, expect, it } from 'vitest';
import { calcularEmpenhoAnulado, isEmpenhoZerado } from '@/utils/empenhoAnulado';

const op = (data: string, operacao: string, valorTotal: number) => ({ data, operacao, valorTotal });

describe('calcularEmpenhoAnulado', () => {
  it('recupera o valor da 2026NE000104 mesmo com a anulacao antes da inclusao na resposta', () => {
    expect(calcularEmpenhoAnulado([
      op('11/11/2026', 'ANULACAO', 1900),
      op('23/10/2026', 'INCLUSAO', 1900),
    ])).toEqual({ valorOriginal: 1900, dataAnulacao: '11/11/2026' });
  });

  it('aceita inclusao e anulacao no mesmo dia', () => {
    expect(calcularEmpenhoAnulado([
      op('17/08/2026', 'ANULACAO', 10794.6),
      op('17/08/2026', 'INCLUSAO', 10794.6),
    ])).toEqual({ valorOriginal: 10794.6, dataAnulacao: '17/08/2026' });
  });

  it('usa o maior saldo e nao conta duas vezes o valor anulado e reforcado', () => {
    expect(calcularEmpenhoAnulado([
      op('01/02/2026', 'INCLUSAO', 1000),
      op('01/03/2026', 'ANULACAO', 1000),
      op('01/04/2026', 'REFORÇO', 1000),
      op('01/05/2026', 'ANULAÇÃO', 1000),
    ])).toEqual({ valorOriginal: 1000, dataAnulacao: '01/05/2026' });
  });

  it('nao afirma nada com historico vazio ou que nao fecha em zero', () => {
    expect(calcularEmpenhoAnulado([])).toBeNull();
    expect(calcularEmpenhoAnulado([op('01/02/2026', 'INCLUSAO', 1000)])).toBeNull();
    expect(calcularEmpenhoAnulado([
      op('01/02/2026', 'INCLUSAO', 1000),
      op('01/03/2026', 'ANULACAO', 400),
    ])).toBeNull();
  });
});

it('so trata como zerada a NE do exercicio com valor zero', () => {
  expect(isEmpenhoZerado({ tipo: 'exercicio', valor: 0 })).toBe(true);
  expect(isEmpenhoZerado({ tipo: 'exercicio', valor: 10 })).toBe(false);
  expect(isEmpenhoZerado({ tipo: 'rap', valor: 0 })).toBe(false);
});
