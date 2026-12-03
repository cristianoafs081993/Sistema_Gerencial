// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { formatNotasFiscaisField, getNotasFiscais, hasNotaFiscalNumero } from '@/lib/suapNotaFiscal';
import {
  dedupeInvoices,
  mergeInvoiceLists,
  normalizeInvoiceList,
  parseInvoiceAmountCents,
  reconcileGrossValue,
} from '../../../supabase/functions/_shared/invoice_utils';

// Retorno real da IA no processo 508723: a mesma NF com o valor liquido, depois com o bruto, e o bruto de novo sem numero.
const NOTAS_PROCESSO_508723 = [
  { numero: '170593045', data_emissao: '27/11/2026', valor: '16.938,73' },
  { numero: '170593045', data_emissao: null, valor: '17.851,40' },
  { numero: null, data_emissao: null, valor: '17.851,40' },
];

describe('notas fiscais SUAP', () => {
  it('normaliza a lista exibida e reconhece qualquer nota com numero', () => {
    const notas = getNotasFiscais({
      notas_fiscais: [
        { numero: '2350', data_emissao: '2026-01-10', valor: '100,00' },
        { numero: '', data_emissao: '', valor: '' },
        { numero: '2347', data_emissao: '2026-01-11' },
      ],
    });

    expect(notas).toHaveLength(2);
    expect(hasNotaFiscalNumero(notas)).toBe(true);
    expect(formatNotasFiscaisField(notas, 'numero')).toBe('2350\n2347');
    expect(formatNotasFiscaisField(notas, 'data_emissao')).toBe('2026-01-10\n2026-01-11');
  });

  it('mescla notas de reprocessamentos sem apagar as existentes nem duplicar entradas', () => {
    const existentes = normalizeInvoiceList([
      { numero: '2350', data_emissao: '2026-01-10', valor: '100,00' },
      { numero: '2347', data_emissao: '2026-01-11', valor: '80,00' },
    ]);
    const recebidas = normalizeInvoiceList([
      { numero: '2350', data_emissao: '2026-01-10', valor: '100,00' },
      { numero: '2320', data_emissao: '2026-01-12', valor: '50,00' },
    ]);

    expect(mergeInvoiceLists(existentes, recebidas)).toEqual([
      { numero: '2350', data_emissao: '2026-01-10', valor: '100,00' },
      { numero: '2347', data_emissao: '2026-01-11', valor: '80,00' },
      { numero: '2320', data_emissao: '2026-01-12', valor: '50,00' },
    ]);
  });

  it('processo 508723: junta a mesma nota pelo numero, fica com o valor bruto e descarta a copia sem numero', () => {
    expect(dedupeInvoices(NOTAS_PROCESSO_508723)).toEqual([
      { numero: '170593045', data_emissao: '27/11/2026', valor: '17.851,40' },
    ]);
  });

  it('processo 508723: troca o valor total liquido extraido pelo bruto da nota', () => {
    expect(reconcileGrossValue('16.938,73', NOTAS_PROCESSO_508723)).toBe('17.851,40');
    expect(reconcileGrossValue('17.851,40', NOTAS_PROCESSO_508723)).toBe('17.851,40');
    expect(reconcileGrossValue('16.938,73', [{ numero: '1', data_emissao: null, valor: '17.851,40' }])).toBe('16.938,73');
  });

  it('reconhece o mesmo numero escrito com pontuacao ou zeros a esquerda', () => {
    expect(dedupeInvoices([
      { numero: '000.170.593.045', data_emissao: null, valor: 'R$ 17.851,40' },
      { numero: '170593045', data_emissao: '27/11/2026', valor: '17851.40' },
    ])).toEqual([{ numero: '000.170.593.045', data_emissao: '27/11/2026', valor: 'R$ 17.851,40' }]);
  });

  it('mantem notas distintas e notas sem numero com valor proprio', () => {
    expect(dedupeInvoices([
      { numero: '10', data_emissao: '01/11/2026', valor: '100,00' },
      { numero: '11', data_emissao: '02/11/2026', valor: '100,00' },
      { numero: null, data_emissao: '03/11/2026', valor: '50,00' },
      { numero: null, data_emissao: '03/11/2026', valor: '50,00' },
    ])).toEqual([
      { numero: '10', data_emissao: '01/11/2026', valor: '100,00' },
      { numero: '11', data_emissao: '02/11/2026', valor: '100,00' },
      { numero: null, data_emissao: '03/11/2026', valor: '50,00' },
    ]);
  });

  it('converte valores em reais para centavos', () => {
    expect(parseInvoiceAmountCents('17.851,40')).toBe(1785140);
    expect(parseInvoiceAmountCents('R$ 1.234.567,8')).toBe(123456780);
    expect(parseInvoiceAmountCents('17851.40')).toBe(1785140);
    expect(parseInvoiceAmountCents('17.851')).toBe(1785100);
    expect(parseInvoiceAmountCents('sem valor')).toBeNull();
  });

  it('exibe registros antigos sem a nota repetida', () => {
    expect(getNotasFiscais({ notas_fiscais: NOTAS_PROCESSO_508723.map((nota) => ({
      numero: nota.numero ?? undefined,
      data_emissao: nota.data_emissao ?? undefined,
      valor: nota.valor,
    })) })).toEqual([{ numero: '170593045', data_emissao: '27/11/2026', valor: '17.851,40' }]);
  });
});
