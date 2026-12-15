// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  BOLSA_DESPACHO_DIRECAO,
  descreverParcelas,
  entradasDeDespachoDoLote,
  gerarDespachoOrientadorCoordenacao,
  gerarDespachoOrientadorDirecao,
  gerarDespachoUnicoDoLote,
  gerarDespachosDoLote,
  type DespachoBolsaEntrada,
} from '@/lib/bolsaDespachos';

const entrada: DespachoBolsaEntrada = {
  projeto: {
    titulo: 'Robótica <b>nas</b> escolas',
    tipo: 'extensao',
    edital: '10/2026',
    processo_suap: '23000.000001/2026-00',
    empenho: '2026NE000123',
    orientador_nome: 'Maria Souza',
  },
  parcelas: [3],
  bolsistas: [
    { nome: 'Bruno', matricula: '2026101', valor: 400.1 },
    { nome: 'Ana & Cia', matricula: '2026100', valor: 700 },
  ],
  campus: 'Currais Novos',
};

describe('despachos das bolsas', () => {
  it('despacho a coordenacao vai para a coordenacao do tipo de bolsa, com o total', () => {
    const despacho = gerarDespachoOrientadorCoordenacao(entrada);
    expect(despacho.texto).toContain('referente à 3ª parcela');
    expect(despacho.texto).not.toMatch(/novembro|nov\/2026/);
    expect(despacho.html).toContain('Extensão');
    expect(despacho.texto).toContain('Total: R$');
    expect(despacho.texto).toContain('1.100,10');
    expect(despacho.texto.indexOf('Ana & Cia')).toBeLessThan(despacho.texto.indexOf('Bruno'));
  });

  it('escapa o que o usuario digitou no HTML', () => {
    const despacho = gerarDespachoOrientadorCoordenacao(entrada);
    expect(despacho.html).not.toContain('<b>nas</b>');
    expect(despacho.html).toContain('&lt;b&gt;nas&lt;/b&gt;');
    expect(despacho.html).toContain('Ana &amp; Cia');
  });

  it('despacho a Direcao pede o pagamento e cita o empenho', () => {
    const despacho = gerarDespachoOrientadorDirecao(entrada);
    expect(despacho.texto).toContain(BOLSA_DESPACHO_DIRECAO);
    expect(despacho.texto).toContain('2026NE000123');
    expect(despacho.texto).toContain('Maria Souza');
    expect(despacho.texto).toContain('pagamento das bolsas da 3ª parcela');
  });

  it('descreve uma ou varias parcelas sem citar mes', () => {
    expect(descreverParcelas([3]).texto).toBe('da 3ª parcela');
    expect(descreverParcelas([3, 2, 3]).texto).toBe('das 2ª e 3ª parcelas');
    expect(descreverParcelas([1, 2, 3], 'a').texto).toBe('às 1ª, 2ª e 3ª parcelas');
  });

  it('gera um despacho por projeto do lote', () => {
    const projetoA = { ...entrada.projeto, id: 'a', titulo: 'Projeto B' };
    const projetoB = { ...entrada.projeto, id: 'b', titulo: 'Projeto A' };
    const entradas = entradasDeDespachoDoLote(
      [
        { numero: 3, valor: 700, bolsista: { nome: 'Ana', matricula: '1' }, projeto: projetoA },
        { numero: 3, valor: 700, bolsista: { nome: 'Bia', matricula: '2' }, projeto: projetoB },
        { numero: 3, valor: 300, bolsista: { nome: 'Caio', matricula: '3' }, projeto: projetoA },
        { numero: 3, valor: 100, bolsista: null, projeto: null },
      ],
      'Currais Novos',
    );
    expect(entradas.map((e) => [e.projeto.titulo, e.bolsistas.length])).toEqual([
      ['Projeto A', 1],
      ['Projeto B', 2],
    ]);
    expect(gerarDespachosDoLote(entradas)).toHaveLength(2);
  });

  it('despacho unico junta varios projetos do lote num texto so, com total geral', () => {
    const projetoA = { ...entrada.projeto, id: 'a', titulo: 'Projeto B', orientador_nome: 'Joana' };
    const projetoB = { ...entrada.projeto, id: 'b', titulo: 'Projeto A', tipo: 'pesquisa' as const };
    const entradas = entradasDeDespachoDoLote(
      [
        { numero: 3, valor: 700, bolsista: { nome: 'Ana', matricula: '1' }, projeto: projetoA },
        { numero: 3, valor: 400.1, bolsista: { nome: 'Bia', matricula: '2' }, projeto: projetoB },
        { numero: 3, valor: 300, bolsista: { nome: 'Caio', matricula: '3' }, projeto: projetoA },
      ],
      'Currais Novos',
    );
    const despacho = gerarDespachoUnicoDoLote(
      { empenho: '2026NE000123', processo_suap: '23000.000009/2026-00' },
      entradas,
      'Currais Novos',
    );
    expect(despacho).not.toBeNull();
    const texto = despacho!.texto;
    expect(texto).toContain(BOLSA_DESPACHO_DIRECAO);
    expect(texto).toContain('dos 2 projetos relacionados');
    expect(texto).toContain('a 3 bolsista(s)');
    expect(texto).toContain('Total geral: R$');
    expect(texto).toContain('1.400,10');
    expect(texto).toContain('23000.000009/2026-00');
    expect(texto).toContain('Joana');
    // tipos diferentes: assina a coordenacao de bolsas em geral; projetos em ordem de titulo
    expect(texto).toContain('Coordenação de bolsas');
    expect(texto.indexOf('1. Projeto A')).toBeLessThan(texto.indexOf('2. Projeto B'));
    expect(despacho!.html).toContain('Projeto A');
    expect(texto).toContain('Parcela: 3ª parcela');
  });

  it('despacho unico escapa o HTML e devolve null sem bolsistas', () => {
    const entradaLote = { ...entrada, projeto: { ...entrada.projeto } };
    const despacho = gerarDespachoUnicoDoLote({ empenho: '2026NE000123' }, [entradaLote], 'Currais Novos');
    expect(despacho!.html).not.toContain('<b>nas</b>');
    expect(despacho!.html).toContain('&lt;b&gt;nas&lt;/b&gt;');
    expect(despacho!.texto).toContain('do projeto relacionado');
    expect(despacho!.texto).toContain('Coordenação de Extensão');
    expect(gerarDespachoUnicoDoLote({ empenho: 'x' }, [{ ...entrada, bolsistas: [] }], 'Currais Novos')).toBeNull();
  });
});
