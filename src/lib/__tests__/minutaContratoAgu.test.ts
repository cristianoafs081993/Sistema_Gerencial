import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => {
  const consulta = { select: () => consulta, eq: () => consulta, order: async () => ({ data: [{ id: 'm1', nome: 'Meu modelo', texto: 'Texto' }], error: null }) };
  return { supabase: { from: () => consulta } };
});

import {
  MINUTA_CONTRATO_AGU_IDS,
  MINUTA_CONTRATO_VARIABLES,
  renderMinutaContrato,
  sugerirModeloContrato,
} from '@/lib/minutaContrato';
import { MINUTA_CONTRATO_AGU_TEXTOS } from '@/lib/minutaContratoModelosAgu';
import { listarModelosMinutaContrato, modelosAguMinutaContrato } from '@/services/minutasContrato';

describe('modelos de contrato da AGU', () => {
  const textos = Object.entries(MINUTA_CONTRATO_AGU_TEXTOS);

  it('tem os quatro modelos, um para cada id usado na sugestão', () => {
    expect(Object.keys(MINUTA_CONTRATO_AGU_TEXTOS).sort()).toEqual(Object.values(MINUTA_CONTRATO_AGU_IDS).sort());
  });

  it.each(textos)('%s usa só variáveis conhecidas e não deixa marcas do modelo em branco', (_id, texto) => {
    const variaveis = Array.from(texto.matchAll(/\{(\w+)\}/g), (m) => m[1]);
    expect(variaveis.filter((v) => !(v in MINUTA_CONTRATO_VARIABLES))).toEqual([]);
    for (const v of ['campus', 'contratada', 'cnpj', 'processo', 'pregao', 'objeto', 'valor_total', 'itens', 'data']) expect(variaveis).toContain(v);
    expect(texto).not.toMatch(/\b[xX]{3,}\b|\.{5,}|ÓRGÃO OU ENTIDADE|\[União\]|\[Local\]/);
    expect(texto).not.toMatch(/art\. 75, (inciso )?VIII/);
    expect(texto.split('\n').filter((l) => l.startsWith('## CLÁUSULA')).length).toBeGreaterThanOrEqual(17);
    expect(texto.split('\n').filter((l) => l.trim() === '{itens}')).toHaveLength(1);
  });

  it('mostra cláusula opcional em itálico e o [OU] centralizado', () => {
    const html = renderMinutaContrato('## CLÁUSULA X\n\n~ 1.1. Opcional {cnpj}.\n\n# [OU]\n\n1.1. Fixa.', { cnpj: '12.345.678/0001-99' });
    expect(html).toContain('<p style="text-align:justify"><i>1.1. Opcional 12.345.678/0001-99.</i></p>');
    expect(html).toContain('<p style="text-align:center"><b>[OU]</b></p>');
  });

  it('lista os modelos da AGU antes do padrão do SIAGES', async () => {
    const agu = await modelosAguMinutaContrato();
    expect(agu.map((m) => m.nome)).toEqual([
      'AGU – Compras (dez/2025)',
      'AGU – Serviços sem dedicação exclusiva de mão de obra (dez/2025)',
      'AGU – Serviços com dedicação exclusiva de mão de obra (dez/2025)',
      'AGU – Obras e serviços de engenharia (dez/2025)',
    ]);
    const todos = await listarModelosMinutaContrato();
    expect(todos.slice(0, 4).map((m) => m.id)).toEqual(agu.map((m) => m.id));
    expect(todos.slice(4).map((m) => m.id)).toEqual(['m1', 'padrao']);
  });
});

describe('sugerirModeloContrato', () => {
  it('itens só de material vão para Compras, mesmo com palavras de serviço no objeto', () => {
    expect(sugerirModeloContrato('Aquisição de material de limpeza', ['Material', 'Material']).id).toBe('agu-compras');
  });

  it('reconhece obra, reforma e engenharia', () => {
    expect(sugerirModeloContrato('Contratação de empresa para reforma do bloco de laboratórios', ['Serviço']).id).toBe('agu-obras-engenharia');
    expect(sugerirModeloContrato('Serviços de engenharia para manutenção predial').id).toBe('agu-obras-engenharia');
  });

  it('reconhece serviço com dedicação exclusiva de mão de obra', () => {
    expect(sugerirModeloContrato('Prestação de serviços continuados de limpeza e conservação', ['Serviço']).id).toBe('agu-servicos-com-mao-de-obra');
    expect(sugerirModeloContrato('Serviço de vigilância armada').id).toBe('agu-servicos-com-mao-de-obra');
  });

  it('demais serviços vão para Serviços sem mão de obra exclusiva', () => {
    expect(sugerirModeloContrato('Contratação de serviço de manutenção de ar-condicionado', ['Serviço']).id).toBe('agu-servicos-sem-mao-de-obra');
    expect(sugerirModeloContrato('Locação de impressoras', ['Serviço']).id).toBe('agu-servicos-sem-mao-de-obra');
  });

  it('sem tipo dos itens, aquisição fica em Compras', () => {
    expect(sugerirModeloContrato('Aquisição de equipamentos de informática').id).toBe('agu-compras');
    expect(sugerirModeloContrato(null).id).toBe('agu-compras');
  });
});
