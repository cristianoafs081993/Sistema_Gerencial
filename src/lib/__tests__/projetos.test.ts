import { describe, expect, it } from 'vitest';

import {
  execucaoPorNatureza,
  mesesDoPrograma,
  motivoSemaforo,
  parseValorBR,
  percentualTempo,
  posicaoNoCronograma,
  resumirProjeto,
  resumirUnidades,
  semaforo,
  situacaoMeta,
  type ProjetoEntrega,
  type ProjetoLancamento,
  type ProjetoMeta,
  type ProjetoOrcamentoItem,
  type ProjetoUnidade,
} from '@/lib/projetos';

const meta = (over: Partial<ProjetoMeta> = {}): ProjetoMeta => ({
  id: 'm1',
  projeto_id: 'p1',
  codigo: 'M1',
  titulo: 'Meta',
  produto: null,
  resultado_esperado: null,
  inicio_previsto: '2026-12-15',
  fim_previsto: '2027-02-28',
  valor_previsto: 1000,
  suspensa: false,
  observacao: null,
  ordem: 1,
  ...over,
});

const entrega = (concluida: boolean, metaId = 'm1', id = Math.random().toString()): ProjetoEntrega => ({
  id,
  meta_id: metaId,
  letra: 'a',
  descricao: 'x',
  concluida,
  concluida_em: null,
  responsavel: null,
  evidencia_url: null,
  evidencia_descricao: null,
  ordem: 1,
});

const item = (id: string, natureza: string, valor: number): ProjetoOrcamentoItem => ({
  id,
  projeto_id: 'p1',
  natureza,
  item: id,
  quantidade: null,
  periodo: null,
  valor_unitario: null,
  valor_previsto: valor,
  ordem: 1,
});

const gasto = (valor: number, itemId: string | null): ProjetoLancamento => ({
  id: Math.random().toString(),
  projeto_id: 'p1',
  orcamento_item_id: itemId,
  meta_id: null,
  data: '2027-01-10',
  descricao: 'gasto',
  valor,
  favorecido: null,
  documento: null,
  evidencia_url: null,
  created_at: '2027-01-10T00:00:00Z',
});

describe('situacaoMeta', () => {
  it('é prevista antes do início e em andamento dentro do período', () => {
    expect(situacaoMeta(meta(), [entrega(false)], new Date(2026, 11, 7))).toBe('prevista');
    expect(situacaoMeta(meta(), [entrega(false)], new Date(2027, 0, 10))).toBe('em_andamento');
  });

  it('fica atrasada depois do fim com entrega pendente, e concluída com todas feitas', () => {
    expect(situacaoMeta(meta(), [entrega(true), entrega(false)], new Date(2027, 2, 1))).toBe('atrasada');
    expect(situacaoMeta(meta(), [entrega(true), entrega(true)], new Date(2027, 2, 1))).toBe('concluida');
  });

  it('o último dia previsto ainda não conta como atraso', () => {
    expect(situacaoMeta(meta(), [entrega(false)], new Date(2027, 1, 28, 18))).toBe('em_andamento');
  });

  it('suspensa prevalece', () => {
    expect(situacaoMeta(meta({ suspensa: true }), [entrega(false)], new Date(2027, 5, 1))).toBe('suspensa');
  });
});

describe('percentualTempo', () => {
  it('vai de 0 antes do início a 100 depois do fim', () => {
    expect(percentualTempo('2026-12-15', '2028-12-14', new Date(2026, 11, 7))).toBe(0);
    expect(percentualTempo('2026-12-15', '2028-12-14', new Date(2029, 0, 1))).toBe(100);
    expect(Math.round(percentualTempo('2026-12-15', '2028-12-14', new Date(2027, 11, 15)))).toBe(50);
  });
});

describe('semaforo', () => {
  it('fica vermelho com meta atrasada', () => {
    expect(semaforo({ fisico: 80, financeiro: 10, tempo: 50, metasAtrasadas: 1 })).toBe('vermelho');
  });

  it('fica amarelo quando o gasto corre à frente das entregas', () => {
    const resumo = { fisico: 20, financeiro: 50, tempo: 20, metasAtrasadas: 0 };
    expect(semaforo(resumo)).toBe('amarelo');
    expect(motivoSemaforo(resumo)).toBe('Gasto à frente das entregas');
  });

  it('fica amarelo com entregas atrás do prazo e vermelho quando muito atrás', () => {
    expect(semaforo({ fisico: 30, financeiro: 10, tempo: 45, metasAtrasadas: 0 })).toBe('amarelo');
    expect(semaforo({ fisico: 10, financeiro: 10, tempo: 40, metasAtrasadas: 0 })).toBe('vermelho');
  });

  it('é neutro antes do início e verde no ritmo', () => {
    expect(semaforo({ fisico: 0, financeiro: 0, tempo: 0, metasAtrasadas: 0 })).toBe('neutro');
    expect(semaforo({ fisico: 40, financeiro: 35, tempo: 40, metasAtrasadas: 0 })).toBe('verde');
  });
});

describe('resumirProjeto e execucaoPorNatureza', () => {
  const orcamento = [item('bolsa', 'Bolsas', 1000), item('diaria', 'Diárias', 500)];
  const lancamentos = [gasto(250, 'bolsa'), gasto(100, null)];

  it('soma orçado, executado e entregas só das metas do projeto', () => {
    const resumo = resumirProjeto({
      metas: [meta()],
      entregas: [entrega(true), entrega(false), entrega(true, 'outra-meta')],
      orcamento,
      lancamentos,
      hoje: new Date(2027, 0, 10),
    });
    expect(resumo.orcado).toBe(1500);
    expect(resumo.executado).toBe(350);
    expect(resumo.entregasTotal).toBe(2);
    expect(resumo.fisico).toBe(50);
    expect(Math.round(resumo.financeiro)).toBe(23);
  });

  it('agrupa por natureza e manda gasto sem rubrica para linha própria', () => {
    const linhas = execucaoPorNatureza(orcamento, lancamentos);
    expect(linhas).toEqual([
      { natureza: 'Bolsas', previsto: 1000, executado: 250, saldo: 750 },
      { natureza: 'Diárias', previsto: 500, executado: 0, saldo: 500 },
      { natureza: 'Sem rubrica', previsto: 0, executado: 100, saldo: -100 },
    ]);
  });
});

describe('cronograma', () => {
  it('tem 25 colunas mensais para a vigência do ProTAD (dez/2026 a dez/2028)', () => {
    const meses = mesesDoPrograma('2026-12-15', '2028-12-14');
    expect(meses).toHaveLength(25);
    expect(meses[0].inicio.getMonth()).toBe(11);
    expect(meses[24].inicio.getFullYear()).toBe(2028);
  });

  it('posiciona datas entre 0 e 100%', () => {
    expect(posicaoNoCronograma('2026-12-01', '2026-12-15', '2028-12-14')).toBe(0);
    expect(posicaoNoCronograma('2029-01-01', '2026-12-15', '2028-12-14')).toBe(100);
  });
});

describe('parseValorBR', () => {
  it('aceita formato brasileiro e ponto decimal', () => {
    expect(parseValorBR('1.234,56')).toBe(1234.56);
    expect(parseValorBR('R$ 2.000')).toBe(2000);
    expect(parseValorBR('99.5')).toBe(99.5);
    expect(parseValorBR('abc')).toBeNaN();
  });
});

describe('resumirUnidades', () => {
  it('conta implantadas e soma quantitativos contra as unidades previstas', () => {
    const base: ProjetoUnidade = {
      id: 'u1',
      projeto_id: 'p1',
      nome: 'Caicó',
      campus_uasg: '158370',
      responsavel_local: null,
      status: 'implantada',
      ac_previstos: 40,
      ac_automatizados: 40,
      iluminacao_prevista: 30,
      iluminacao_automatizada: 10,
      eletricista_contratado: true,
      observacao: null,
    };
    const resumo = resumirUnidades([base, { ...base, id: 'u2', status: 'instalacao', eletricista_contratado: false }], 21);
    expect(resumo).toMatchObject({ previstas: 21, cadastradas: 2, implantadas: 1, acPrevistos: 80, acAutomatizados: 80, iluminacaoAutomatizada: 20, comEletricista: 1 });
  });
});
