import { describe, expect, it } from 'vitest';

import {
  diasEntre,
  motivosNoPeriodo,
  operacoesNoPeriodo,
  parseBrDate,
  periodoInicioUtc,
  resolvePeriodo,
  toSaoPauloDate,
} from '../../../supabase/functions/_shared/mcp_siages';

describe('movimentações do servidor MCP', () => {
  it('converte instantes para a data de Brasília', () => {
    expect(toSaoPauloDate('2026-12-18T02:30:00Z')).toBe('2026-12-17');
    expect(toSaoPauloDate('2026-12-18T03:00:00Z')).toBe('2026-12-18');
    expect(toSaoPauloDate(null)).toBeNull();
    expect(toSaoPauloDate('lixo')).toBeNull();
  });

  it('lê datas dd/mm/aaaa do histórico do SIAFI', () => {
    expect(parseBrDate('17/12/2026')).toBe('2026-12-17');
    expect(parseBrDate('2026-12-17')).toBeNull();
    expect(parseBrDate(42)).toBeNull();
  });

  it('usa de ontem até hoje como período padrão', () => {
    const agora = Date.parse('2026-12-18T13:00:00Z');
    expect(resolvePeriodo(null, null, agora)).toEqual({ desde: '2026-12-17', ate: '2026-12-18' });
    expect(resolvePeriodo('2026-12-01', null, agora)).toEqual({ desde: '2026-12-01', ate: '2026-12-18' });
    expect(resolvePeriodo(null, '2026-12-10', agora)).toEqual({ desde: '2026-12-09', ate: '2026-12-10' });
    // Logo depois da meia-noite em Brasília ainda é 02:00 UTC do mesmo dia.
    expect(resolvePeriodo(null, null, Date.parse('2026-12-19T02:00:00Z'))).toEqual({ desde: '2026-12-17', ate: '2026-12-18' });
  });

  it('calcula o início do período em UTC e a duração', () => {
    expect(periodoInicioUtc('2026-12-17')).toBe('2026-12-17T03:00:00.000Z');
    expect(diasEntre('2026-12-01', '2026-12-31')).toBe(30);
  });

  it('filtra as operações do histórico pelo período', () => {
    const historico = [
      { data: '16/12/2026', operacao: 'EMPENHO', valorTotal: 100 },
      { data: '18/12/2026', operacao: 'REFORÇO', valorTotal: '50.5' },
      { data: '17/12/2026', operacao: 'ANULAÇÃO', valorTotal: -20 },
      { data: 'sem data', operacao: 'X', valorTotal: 1 },
      null,
    ];
    expect(operacoesNoPeriodo(historico, '2026-12-17', '2026-12-18')).toEqual([
      { data: '2026-12-17', operacao: 'ANULAÇÃO', valor: -20 },
      { data: '2026-12-18', operacao: 'REFORÇO', valor: 50.5 },
    ]);
    expect(operacoesNoPeriodo(null, '2026-12-17', '2026-12-18')).toEqual([]);
  });

  it('explica por que o registro entrou no período', () => {
    const periodo = { desde: '2026-12-17', ate: '2026-12-18' };
    expect(motivosNoPeriodo({ ...periodo, createdAt: '2026-12-18T10:30:00Z', emissao: '2026-12-09' })).toEqual(['importado no período']);
    expect(motivosNoPeriodo({ ...periodo, createdAt: '2026-12-01T10:00:00Z', emissao: '2026-12-17' })).toEqual(['emitido no período']);
    expect(motivosNoPeriodo({ ...periodo, createdAt: '2026-12-01T10:00:00Z', operacoes: 2 })).toEqual(['operação no período']);
    expect(motivosNoPeriodo({ ...periodo, createdAt: '2026-12-17T02:59:00Z' })).toEqual([]);
  });
});
