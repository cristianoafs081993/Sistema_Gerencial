import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * O #136 tirou TED e outras fontes externas do "Descentralizado" (só PTRES do plano do campus) no
 * TypeScript, e o cálculo do painel da PROAD passou a rodar no banco. A migration abaixo leva a mesma
 * regra para as funções; se alguém recriar as funções sem o filtro, este teste avisa.
 */
const sql = fs.readFileSync(
  path.resolve(__dirname, '../../../supabase/migrations/20261209194500_saldo_e_execucao_so_ptres_do_plano.sql'),
  'utf8',
).replace(/\r\n/g, '\n');

const funcao = (nome: string, proxima?: string) => {
  const inicio = sql.indexOf(`FUNCTION public.${nome}`);
  expect(inicio).toBeGreaterThanOrEqual(0);
  return sql.slice(inicio, proxima ? sql.indexOf(`FUNCTION public.${proxima}`) : undefined);
};

describe('funções do painel da PROAD só com PTRES do plano (SQL)', () => {
  it('saldo_a_descentralizar_por_pi filtra notas e saldos de conta pelos PTRES planejados do campus', () => {
    const bloco = funcao('saldo_a_descentralizar_por_pi', 'execucao_por_campus');
    expect(bloco).toContain('ptres_plano AS (');
    expect(bloco).toMatch(/FROM public\.descentralizacoes d[\s\S]*?FROM ptres_plano p[\s\S]*?d\.origem_recurso/);
    expect(bloco).toMatch(/FROM public\.descentralizacoes_conta_saldos c[\s\S]*?FROM ptres_plano p[\s\S]*?c\.ptres/);
  });

  it('execucao_por_campus filtra o descentralizado pelo plano, contando tudo para campus sem plano', () => {
    const bloco = funcao('execucao_por_campus');
    const notas = bloco.slice(bloco.indexOf('notas AS ('), bloco.indexOf('contas AS ('));
    const contas = bloco.slice(bloco.indexOf('contas AS ('), bloco.indexOf('campi AS ('));
    [notas, contas].forEach((cte) => {
      expect(cte).toContain('NOT EXISTS (SELECT 1 FROM plano p WHERE p.campus_uasg =');
      expect(cte).toContain('AND p.origem = btrim(');
    });
  });
});
