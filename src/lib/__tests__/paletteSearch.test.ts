import { describe, expect, it } from 'vitest';

import {
  findHighlightRange,
  looksLikeDocumentQuery,
  normalizeSearchText,
  parseCondhConsulta,
  scoreDocumentMatch,
  scoreNameMatch,
} from '@/lib/paletteSearch';

describe('paletteSearch', () => {
  it('normaliza acentos, maiúsculas e espaços', () => {
    expect(normalizeSearchText('  Associação   Ação ')).toBe('associacao acao');
  });

  it('pontua o nome sem acento e com as palavras em qualquer ordem', () => {
    expect(scoreNameMatch('ASSOCIACAO DOS PRODUTORES RURAIS', 'Associação')).toBe(5000);
    expect(scoreNameMatch('LUCAS GABRIEL GUEDES LIMEIRA', 'limeira lucas')).toBe(4000);
    expect(scoreNameMatch('LUCAS GABRIEL GUEDES LIMEIRA', 'guedes')).toBe(3000);
    expect(scoreNameMatch('LUCAS GABRIEL GUEDES LIMEIRA', 'pedro')).toBe(0);
  });

  it('pontua CPF/CNPJ com ou sem máscara, inteiro ou em parte', () => {
    const options = { minDigits: 5, full: 9000, partial: 3500 };
    expect(scoreDocumentMatch('45.699.339/0001-66', '45699339000166', options)).toBe(9000);
    expect(scoreDocumentMatch('45699339000166', '45.699.339/0001-66', options)).toBe(9000);
    expect(scoreDocumentMatch('133.884.434-24', '133.884', options)).toBe(3500);
    expect(scoreDocumentMatch('133.884.434-24', '***.884.434-**', options)).toBe(3500);
    expect(scoreDocumentMatch('133.884.434-24', '1338', options)).toBe(0);
    expect(scoreDocumentMatch('133.884.434-24', '999.999', options)).toBe(0);
  });

  it('reconhece consulta com cara de CPF/CNPJ', () => {
    expect(looksLikeDocumentQuery('07.805.649/0001-29')).toBe(true);
    expect(looksLikeDocumentQuery('***.123.456-**')).toBe(true);
    expect(looksLikeDocumentQuery('eco facilities')).toBe(false);
    expect(looksLikeDocumentQuery('2026NE000032')).toBe(false);
  });

  it('acha o trecho a destacar sem acento e atravessando a máscara', () => {
    expect(findHighlightRange('Associação Rural', 'associacao')).toEqual([0, 10]);
    expect(findHighlightRange('07.805.649/0001-29', '07805649')).toEqual([0, 10]);
    expect(findHighlightRange('07.805.649/0001-29', '649/0001')).toEqual([7, 15]);
    expect(findHighlightRange('ECO FACILITIES', 'xyz')).toBeNull();
  });

  it('interpreta o que vem depois de condh', () => {
    expect(parseCondhConsulta('07.805.649/0001-29')).toEqual({ kind: 'favorecido', value: '07805649000129' });
    expect(parseCondhConsulta('12755696419')).toEqual({ kind: 'favorecido', value: '12755696419' });
    expect(parseCondhConsulta('2026np000085')).toEqual({ kind: 'numero', value: '2026NP000085' });
    expect(parseCondhConsulta('82')).toEqual({ kind: 'numero-parcial', value: '82' });
    expect(parseCondhConsulta('805649')).toEqual({ kind: 'numero-ou-documento', value: '805649' });
    expect(parseCondhConsulta('07.805.649')).toEqual({ kind: 'documento-parcial', value: '07805649' });
    expect(parseCondhConsulta('***.696.419-**')).toEqual({ kind: 'documento-parcial', value: '696419' });
    expect(parseCondhConsulta('Ediliv Bezerra')).toEqual({ kind: 'nome', value: 'ediliv bezerra', words: ['ediliv', 'bezerra'] });
    expect(parseCondhConsulta('Banco do Brasil S.A.')).toEqual({
      kind: 'nome',
      value: 'banco do brasil s a',
      words: ['banco', 'do', 'brasil', 's', 'a'],
    });
    expect(parseCondhConsulta('ab')).toBeNull();
    expect(parseCondhConsulta('12.3')).toBeNull();
    expect(parseCondhConsulta('')).toBeNull();
  });
});

describe('findHighlightRange com números espalhados', () => {
  it('não junta dígitos separados por palavras', () => {
    expect(findHighlightRange('Lote 12 do pregão 34', '1234')).toBeNull();
  });
});
