import { describe, expect, it } from 'vitest';

import {
  diagnosticoParaCsv,
  gerarRespostasExemplo,
  indiceDor,
  horasSemanaMedia,
  horasSemanaTarefa,
  pendenciasResposta,
  respostaVazia,
  resumirDiagnostico,
  TAREFAS_DOR,
  TAREFAS_PALETA,
  type RespostaDiagnostico,
} from '@/lib/diagnosticoImplantacao';

function completa(parcial: Partial<RespostaDiagnostico> = {}): RespostaDiagnostico {
  return {
    ...respostaVazia('158366'),
    setor: 'orcamento',
    familiaridade: 3,
    tarefas_repetitivas: ['a', 'b', 'c'],
    dores: Object.fromEntries(TAREFAS_DOR.map((t) => [t.id, 0])),
    paleta: Object.fromEntries(TAREFAS_PALETA.map((t) => [t.id, { vezes: 0, minutos: null }])),
    ...parcial,
  };
}

describe('diagnóstico da implantação', () => {
  it('lista o que falta responder', () => {
    expect(pendenciasResposta(respostaVazia())).toEqual([
      'campus',
      'setor',
      'familiaridade com sistemas',
      `${TAREFAS_DOR.length} tarefa(s) da seção 2`,
      '3 tarefa(s) repetitiva(s) na pergunta aberta da seção 3',
      `${TAREFAS_PALETA.length} tarefa(s) da seção 3`,
    ]);
    expect(pendenciasResposta(completa())).toEqual([]);
  });

  it('índice de dor conta como zero quem não faz a tarefa', () => {
    const respostas = [completa({ dores: { saldo: 4 } }), completa({ dores: { saldo: 0 } })];
    expect(indiceDor(respostas, 'saldo')).toBe(2);
  });

  it('estima horas por semana a partir de vezes por dia e minutos por vez', () => {
    // 3 a 5 por dia (4) x 5 a 10 min (7,5) x 5 dias = 150 min = 2,5 h
    expect(horasSemanaTarefa({ vezes: 3, minutos: 3 })).toBe(2.5);
    expect(horasSemanaTarefa({ vezes: 0, minutos: null })).toBe(0);
    const respostas = [completa({ paleta: { upload: { vezes: 3, minutos: 3 } } }), completa({ paleta: { upload: { vezes: 0, minutos: null } } })];
    expect(horasSemanaMedia(respostas, 'upload')).toBe(1.25);
  });

  it('exige os minutos de quem faz a tarefa', () => {
    const paleta = Object.fromEntries(TAREFAS_PALETA.map((t) => [t.id, { vezes: 0, minutos: null }]));
    expect(pendenciasResposta(completa({ paleta: { ...paleta, upload: { vezes: 2, minutos: null } } }))).toEqual(['1 tarefa(s) da seção 3']);
  });

  it('resume por campus, setor e prioridades', () => {
    const respostas = [
      completa({ campus_uasg: '158366', prioridades: ['saldo', 'pfs'], horas_planilhas: '2a5', atalhos: 'nunca' }),
      completa({ campus_uasg: '158370', setor: 'compras', prioridades: ['saldo'], horas_planilhas: 'mais10' }),
    ];
    const resumo = resumirDiagnostico(respostas);
    expect(resumo.total).toBe(2);
    expect(resumo.campiComResposta).toBe(2);
    expect(resumo.horasPlanilhasMedia).toBeCloseTo(7.75);
    expect(resumo.parcelaSemAtalhos).toBe(0.5);
    expect(resumo.prioridades[0]).toMatchObject({ id: 'saldo', total: 2 });
    expect(resumo.porSetor.map((s) => s.id)).toEqual(['orcamento', 'compras']);
  });

  it('exporta CSV com rótulos legíveis e aspas escapadas', () => {
    const csv = diagnosticoParaCsv([completa({ tarefa_manual: 'planilha "de saldo"' })]);
    const [cabecalho, linha] = csv.split('\n');
    expect(cabecalho).toContain('dor_saldo');
    expect(cabecalho).toContain('paleta_upload_vezes_dia');
    expect(linha).toContain('"Currais Novos"');
    expect(linha).toContain('"Orçamento e finanças"');
    expect(linha).toContain('"planilha ""de saldo"""');
  });

  it('gera dados de exemplo completos e determinísticos', () => {
    const a = gerarRespostasExemplo(20);
    expect(a).toEqual(gerarRespostasExemplo(20));
    expect(a.every((r) => pendenciasResposta(r).length === 0)).toBe(true);
  });
});
