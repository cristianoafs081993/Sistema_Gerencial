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
  type MinutaContratoOpcoes,
} from '@/lib/minutaContrato';
import { MINUTA_CONTRATO_AGU_TEXTOS } from '@/lib/minutaContratoModelosAgu';
import { listarModelosMinutaContrato, modelosAguMinutaContrato } from '@/services/minutasContrato';

describe('modelos de contrato da AGU', () => {
  const textos = Object.entries(MINUTA_CONTRATO_AGU_TEXTOS);

  it('tem os quatro modelos, um para cada id usado na sugestão', () => {
    expect(Object.keys(MINUTA_CONTRATO_AGU_TEXTOS).sort()).toEqual(Object.values(MINUTA_CONTRATO_AGU_IDS).sort());
  });

  it.each(textos)('%s usa só variáveis conhecidas e não deixa marcas do modelo em branco', (_id, texto) => {
    const variaveis = Array.from(texto.matchAll(/(?<!\{)\{(\w+)\}(?!\})/g), (m) => m[1]);
    expect(variaveis.filter((v) => !(v in MINUTA_CONTRATO_VARIABLES))).toEqual([]);
    for (const v of ['campus', 'contratada', 'cnpj', 'processo', 'pregao', 'objeto', 'valor_total', 'itens', 'data']) expect(variaveis).toContain(v);
    expect(texto).not.toMatch(/\b[xX]{3,}\b|\.{5,}|ÓRGÃO OU ENTIDADE|\[União\]|\[Local\]|\[OU\]/);
    expect(texto.match(/\{\{se /g)?.length).toBe(texto.match(/\{\{fim\}\}/g)?.length);
    expect(texto).not.toMatch(/art\. 75, (inciso )?VIII/);
    expect(texto.split('\n').filter((l) => l.startsWith('## CLÁUSULA')).length).toBeGreaterThanOrEqual(17);
    expect(texto.split('\n').filter((l) => l.trim() === '{itens}')).toHaveLength(1);
  });

  it('mostra cláusula opcional em itálico', () => {
    const html = renderMinutaContrato('## CLÁUSULA X\n\n~ 1.1. Opcional {cnpj}.', { cnpj: '12.345.678/0001-99' });
    expect(html).toContain('<p style="text-align:justify"><i>1.1. Opcional 12.345.678/0001-99.</i></p>');
  });

  it('tira as alternativas não escolhidas e numera depois do corte', () => {
    const texto = [
      '## CLÁUSULA PRIMEIRA', '+ Um.', '{{se natureza=escopo}}', '+ Escopo.', '++ Sub do escopo.', '{{fim}}',
      '{{se natureza=continuo}}', '+ Contínuo.', '{{fim}}', '~ + Opcional.', '## CLÁUSULA SEGUNDA', '+ Dois.', '++ Dois sub.',
    ].join('\n\n');
    const escopo = renderMinutaContrato(texto, {}, [], { natureza: 'escopo' });
    expect(escopo).toContain('1.2. Escopo.');
    expect(escopo).toContain('1.2.1. Sub do escopo.');
    expect(escopo).toContain('<i>1.3. Opcional.</i>');
    expect(escopo).not.toContain('Contínuo');
    expect(escopo).toContain('2.1. Dois.');
    expect(escopo).toContain('2.1.1. Dois sub.');
    expect(escopo).not.toContain('&nbsp;');
    const continuo = renderMinutaContrato(texto, {}, [], { natureza: 'continuo' });
    expect(continuo).toContain('1.2. Contínuo.');
    expect(continuo).toContain('1.3. Opcional.');
    expect(continuo).not.toContain('Escopo');
    // Sem a escolha, entram as duas.
    expect(renderMinutaContrato(texto, {})).toContain('1.3. Contínuo.');
  });

  const COMBINACOES: Array<[string, MinutaContratoOpcoes]> = [
    ['agu-compras', { natureza: 'escopo', preco: 'total', garantia: 'sem', sob_demanda: 'nao' }],
    ['agu-compras', { natureza: 'continuo', preco: 'mensal', garantia: 'com', sob_demanda: 'sim' }],
    ['agu-servicos-sem-mao-de-obra', { natureza: 'continuo', preco: 'mensal', garantia: 'com', sob_demanda: 'nao' }],
    ['agu-servicos-com-mao-de-obra', { natureza: 'continuo', preco: 'mensal', garantia: 'sem', sob_demanda: 'nao', postos: 'menos-de-25', vigilancia: 'sim' }],
    ['agu-obras-engenharia', { natureza: 'escopo', preco: 'total', garantia: 'com', sob_demanda: 'nao' }],
  ];

  it.each(COMBINACOES)('%s com todas as escolhas sai sem alternativas nem marcas de controle', (id, opcoes) => {
    const html = renderMinutaContrato(MINUTA_CONTRATO_AGU_TEXTOS[id as keyof typeof MINUTA_CONTRATO_AGU_TEXTOS], {}, [], opcoes);
    expect(html).not.toMatch(/\{\{|\[OU\]|>\+ |<i>\+/);
    expect(html).toMatch(/>2\.1\. O prazo de vigência da contratação é de/);
    // Uma única redação de vigência, preço e garantia.
    expect(html.match(/O prazo de vigência da contratação é de/g)).toHaveLength(1);
    expect((html.match(/exigência de garantia|Será exigida a prestação de garantia/g) ?? [])).toHaveLength(1);
    const continuo = opcoes.natureza === 'continuo';
    expect(html.includes('prorrogável sucessivamente')).toBe(continuo);
    expect(html.includes('meramente estimativo')).toBe(opcoes.sob_demanda === 'sim');
    expect(html.includes('Notificar os emitentes das garantias')).toBe(opcoes.garantia === 'com');
    if (opcoes.vigilancia) expect(html).toContain('Lei n.º 14.967/2024');
    if (opcoes.postos === 'menos-de-25') expect(html).not.toContain('no mínimo, 8% das vagas');
  });

  it('lista os modelos da AGU antes do padrão do SIAGES', async () => {
    const agu = await modelosAguMinutaContrato();
    expect(agu.map((m) => m.nome)).toEqual([
      'AGU – Compras (nov/2026)',
      'AGU – Serviços sem dedicação exclusiva de mão de obra (nov/2026)',
      'AGU – Serviços com dedicação exclusiva de mão de obra (nov/2026)',
      'AGU – Obras e serviços de engenharia (nov/2026)',
    ]);
    const todos = await listarModelosMinutaContrato();
    expect(todos.slice(0, 4).map((m) => m.id)).toEqual(agu.map((m) => m.id));
    expect(todos.slice(4).map((m) => m.id)).toEqual(['m1', 'padrao']);
  });
});

describe('modelos da AGU nov/2026', () => {
  const textos = Object.entries(MINUTA_CONTRATO_AGU_TEXTOS);

  it.each(textos)('%s traz as cláusulas novas e o signatário com CPF descaracterizado', (_id, texto) => {
    expect(texto).toContain('vedação à opção ou à permanência no Simples Nacional');
    expect(texto).toContain('O termo de extinção contratual e os documentos correlatos serão registrados no Sistema Contratos.gov.br');
    expect(texto).toContain('Os termos aditivos, apostilamentos e demais registros relativos às alterações contratuais serão registrados no Sistema Contratos.gov.br');
    expect(texto).toMatch(/~ \+ O registro, a disponibilização e a consulta de informações no Sistema Contratos\.gov\.br/);
    expect(texto).toContain('representado pelo(a) {signatario_cargo}, {signatario_nome}, nomeado(a) pela {signatario_portaria}, inscrito(a) no CPF sob o nº {signatario_cpf}');
    expect(texto).not.toContain('Matrícula Funcional');
    expect(texto).toContain('Foro da Justiça Federal em {foro}, Seção Judiciária do Rio Grande do Norte');
    expect(texto).toContain('A Administração terá o prazo de 1 (um) mês');
    expect(texto).toContain('no prazo máximo de 1 (um) mês');
    expect(texto).not.toContain('Manter preposto aceito pela Administração');
    expect(texto).toContain('Gestão/unidade: 26435/{uasg}');
  });

  it('preenche quem assina e o foro a partir das variáveis', () => {
    const html = renderMinutaContrato(MINUTA_CONTRATO_AGU_TEXTOS['agu-compras'], {
      signatario_nome: 'Maria da Silva',
      signatario_cargo: 'Diretora-Geral do Campus Currais Novos',
      signatario_portaria: 'Portaria nº 1.234/2024-RE/IFRN, de 1º de março de 2024',
      signatario_cpf: 'XXX.456.789-XX',
      foro: 'Caicó',
    }, [], { natureza: 'escopo', preco: 'total', garantia: 'sem', sob_demanda: 'nao' });
    expect(html).toContain('representado pelo(a) Diretora-Geral do Campus Currais Novos, Maria da Silva, nomeado(a) pela Portaria nº 1.234/2024-RE/IFRN, de 1º de março de 2024, inscrito(a) no CPF sob o nº XXX.456.789-XX');
    expect(html).toContain('Foro da Justiça Federal em Caicó');
    expect(html).toContain('<p style="text-align:justify">Maria da Silva</p>');
    // Sem cadastro, os campos ficam para preencher com o rótulo.
    expect(renderMinutaContrato(MINUTA_CONTRATO_AGU_TEXTOS['agu-compras'], {})).toContain('[CPF de quem assina, com dígitos ocultos]');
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
