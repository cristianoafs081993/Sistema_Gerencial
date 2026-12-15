// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  BOLSA_DESPACHO_DIRECAO,
  entradasDeDespachoDoLote,
  gerarDespachoOrientadorCoordenacao,
  gerarDespachoOrientadorDirecao,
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
  ano: 2026,
  mes: 11,
  bolsistas: [
    { nome: 'Bruno', matricula: '2026101', valor: 400.1 },
    { nome: 'Ana & Cia', matricula: '2026100', valor: 700 },
  ],
  campus: 'Currais Novos',
};

describe('despachos das bolsas', () => {
  it('despacho a coordenacao vai para a coordenacao do tipo de bolsa, com o total', () => {
    const despacho = gerarDespachoOrientadorCoordenacao(entrada);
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
  });

  it('gera um despacho por projeto do lote', () => {
    const projetoA = { ...entrada.projeto, id: 'a', titulo: 'Projeto B' };
    const projetoB = { ...entrada.projeto, id: 'b', titulo: 'Projeto A' };
    const entradas = entradasDeDespachoDoLote(
      { ano: 2026, mes: 11 },
      [
        { valor: 700, bolsista: { nome: 'Ana', matricula: '1' }, projeto: projetoA },
        { valor: 700, bolsista: { nome: 'Bia', matricula: '2' }, projeto: projetoB },
        { valor: 300, bolsista: { nome: 'Caio', matricula: '3' }, projeto: projetoA },
        { valor: 100, bolsista: null, projeto: null },
      ],
      'Currais Novos',
    );
    expect(entradas.map((e) => [e.projeto.titulo, e.bolsistas.length])).toEqual([
      ['Projeto A', 1],
      ['Projeto B', 2],
    ]);
    expect(gerarDespachosDoLote(entradas)).toHaveLength(2);
  });
});
