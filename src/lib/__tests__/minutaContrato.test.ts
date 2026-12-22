import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import {
  MINUTA_CONTRATO_PADRAO_TEXTO,
  MINUTA_CONTRATO_VARIABLES,
  nomeArquivoMinutaContrato,
  renderMinutaContrato,
  valorPorExtenso,
  variaveisMinutaContrato,
  type MinutaContratoDados,
} from '@/lib/minutaContrato';
import { extensionFixturePath } from '@/test/extensionFixtures';

type MinutaModelosApi = {
  VARIABLES: Array<{ name: string; description: string }>;
  PADRAO_TEXTO: string;
  normalizeModelo: (m: { nome: string; texto: string }) => { nome: string; texto: string };
  unknownVariables: (texto: string) => string[];
  createClient: (deps: { fetchRest: (path: string, options?: RequestInit) => Promise<unknown> }) => {
    list: () => Promise<unknown[]>;
    create: (m: { nome: string; texto: string }) => Promise<unknown>;
    update: (id: string, m: { nome: string; texto: string }) => Promise<unknown>;
    remove: (id: string) => Promise<void>;
  };
};

function carregarExtensao(): MinutaModelosApi {
  const scope: Record<string, unknown> = {};
  new Function('globalThis', readFileSync(extensionFixturePath('minuta-modelos.js'), 'utf8'))(scope);
  return scope.SiagesMinutaModelos as MinutaModelosApi;
}

const dados: MinutaContratoDados = {
  pregao: {
    numeroControlePncp: '10673078000120-1-000029/2026',
    numeroCompra: '29',
    anoCompra: 2026,
    processo: '23035000123202611',
    objeto: 'Aquisição de material de expediente.',
    uasgCodigo: '158366',
    campusNome: 'Campus Currais Novos',
    cidade: 'Currais Novos/RN',
    campusCnpj: '10877412001130',
    campusEndereco: 'Rua Manoel Lopes Filho, nº 773, Currais Novos/RN',
  },
  fornecedor: {
    ni: '12345678000199',
    nome: 'Papelaria Exemplo Ltda',
    porte: 'ME',
    total: 1250.5,
    itens: [
      { numeroItem: 1, descricao: 'Caneta <azul>', catmat: '123', unidade: 'UN', quantidade: 100, valorUnitario: 2.5, valorTotal: 250 },
      { numeroItem: 3, descricao: 'Papel A4', catmat: null, unidade: 'RESMA', quantidade: 40, valorUnitario: 25.0125, valorTotal: 1000.5 },
    ],
    cadastro: { endereco: 'Rua A, nº 1, Centro, Natal/RN', telefone: '(84) 3333-4444', email: null, representante: 'Fulano — Sócio-Administrador', situacaoCadastral: 'ATIVA' },
  },
  hoje: new Date(2026, 11, 6),
};

describe('valorPorExtenso', () => {
  it.each([
    [1, 'um real'],
    [0.01, 'um centavo'],
    [100, 'cem reais'],
    [101, 'cento e um reais'],
    [1200, 'mil e duzentos reais'],
    [1210, 'mil, duzentos e dez reais'],
    [1250.5, 'mil, duzentos e cinquenta reais e cinquenta centavos'],
    [21000, 'vinte e um mil reais'],
    [1_000_000, 'um milhão de reais'],
    [1_001_000, 'um milhão e mil reais'],
    [2_345_678.9, 'dois milhões, trezentos e quarenta e cinco mil, seiscentos e setenta e oito reais e noventa centavos'],
  ])('%s → %s', (valor, esperado) => {
    expect(valorPorExtenso(valor)).toBe(esperado);
  });
});

describe('variaveisMinutaContrato', () => {
  it('preenche dados do pregão, do fornecedor e da Receita', () => {
    const v = variaveisMinutaContrato(dados);
    expect(v).toMatchObject({
      numero_contrato: '',
      campus: 'Campus Currais Novos',
      uasg: '158366',
      processo: '23035.000123/2026-11',
      pregao: '00029/2026',
      objeto: 'material de expediente',
      contratada: 'PAPELARIA EXEMPLO LTDA',
      cnpj: '12.345.678/0001-99',
      cnpj_campus: '10.877.412/0011-30',
      endereco_campus: 'Rua Manoel Lopes Filho, nº 773, Currais Novos/RN',
      endereco: 'Rua A, nº 1, Centro, Natal/RN',
      email: '',
      valor_total: 'R$ 1.250,50',
      valor_extenso: 'mil, duzentos e cinquenta reais e cinquenta centavos',
      data: '6 de dezembro de 2026',
      ano: '2026',
    });
  });
});

describe('renderMinutaContrato', () => {
  const v = variaveisMinutaContrato(dados);

  it('aplica negrito, títulos, trechos opcionais e marca variáveis vazias para preencher', () => {
    const html = renderMinutaContrato(
      '# CONTRATO Nº {numero_contrato}\n## CLÁUSULA PRIMEIRA\nA **{contratada}**[[, e-mail {email}]][[, telefone {telefone}]], CNPJ {cnpj}. {desconhecida}',
      v,
    );
    expect(html).toContain('<p style="text-align:center"><b>CONTRATO Nº [Número do contrato]</b></p>');
    expect(html).toContain('<p><b>CLÁUSULA PRIMEIRA</b></p>');
    expect(html).toContain('A <b>PAPELARIA EXEMPLO LTDA</b>, telefone (84) 3333-4444, CNPJ 12.345.678/0001-99. {desconhecida}');
    expect(html).not.toContain('e-mail');
  });

  it('gera a tabela de itens com total e escapa HTML vindo dos dados', () => {
    const html = renderMinutaContrato('Itens:\n{itens}', v, dados.fornecedor.itens);
    expect(html).toContain('<table');
    expect(html).toContain('Caneta &lt;azul&gt;');
    expect(html).toContain('R$ 1.250,50');
    expect(html).not.toContain('<azul>');
  });

  it('o texto padrão sai sem variáveis sobrando e só com pendências entre colchetes', () => {
    const html = renderMinutaContrato(MINUTA_CONTRATO_PADRAO_TEXTO, v, dados.fornecedor.itens);
    expect(html).not.toMatch(/\{\w+\}/);
    expect(html).toContain('Pregão Eletrônico nº 00029/2026');
    expect(html).toContain('com sede em Rua Manoel Lopes Filho, nº 773, Currais Novos/RN, inscrito no CNPJ sob o nº 10.877.412/0011-30');
    expect(html).toContain('[Número do contrato]');
    expect(html).toContain('6 de dezembro de 2026');
  });

  it('nomeia o arquivo pelo pregão e pelo fornecedor', () => {
    expect(nomeArquivoMinutaContrato(dados)).toBe('Minuta_Contrato_Pregao_00029-2026_Papelaria_Exemplo_Ltda.docx');
  });
});

describe('espelho na extensão (minuta-modelos.js)', () => {
  const api = carregarExtensao();

  it('tem as mesmas variáveis e o mesmo texto padrão do SIAGES', () => {
    expect(api.VARIABLES.map((v) => [v.name, v.description])).toEqual(Object.entries(MINUTA_CONTRATO_VARIABLES));
    expect(api.PADRAO_TEXTO).toBe(MINUTA_CONTRATO_PADRAO_TEXTO);
  });

  it('valida nome e texto e aponta variáveis desconhecidas', () => {
    expect(() => api.normalizeModelo({ nome: ' ', texto: 'x' })).toThrow('Dê um nome');
    expect(() => api.normalizeModelo({ nome: 'A', texto: '  ' })).toThrow('Escreva o texto');
    expect(api.normalizeModelo({ nome: '  Meu   modelo ', texto: 'a\r\nb' })).toEqual({ nome: 'Meu modelo', texto: 'a\nb', suap_modelo_id: null });
    expect(api.unknownVariables('{cnpj} {cnpjj} {cnpjj}')).toEqual(['cnpjj']);
  });

  it('usa o REST da tabela extension_minuta_modelos', async () => {
    const fetchRest = vi.fn(async () => [{ id: 'm1', nome: 'A', texto: 'B' }]);
    const client = api.createClient({ fetchRest });
    await client.list();
    await client.create({ nome: 'A', texto: 'B' });
    await client.update('m1', { nome: 'A', texto: 'C' });
    await client.remove('m1');
    const calls = fetchRest.mock.calls as unknown as Array<[string, RequestInit | undefined]>;
    expect(calls[0][0]).toBe('extension_minuta_modelos?select=id,nome,texto,suap_modelo_id,updated_at&tipo=eq.contrato&order=nome.asc');
    expect(calls[1][1]?.method).toBe('POST');
    expect(JSON.parse(String(calls[1][1]?.body))).toEqual({ tipo: 'contrato', nome: 'A', texto: 'B', suap_modelo_id: null });
    expect(calls[2][0]).toBe('extension_minuta_modelos?id=eq.m1');
    expect(calls[2][1]?.method).toBe('PATCH');
    expect(calls[3][1]?.method).toBe('DELETE');
  });
});
