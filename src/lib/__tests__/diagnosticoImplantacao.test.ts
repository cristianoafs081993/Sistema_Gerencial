import { describe, expect, it } from 'vitest';

import {
  diagnosticoParaCsv,
  gerarRespostasExemplo,
  indiceDor,
  parcelaFrequente,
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
    dores: Object.fromEntries(TAREFAS_DOR.map((t) => [t.id, 0])),
    paleta: Object.fromEntries(TAREFAS_PALETA.map((t) => [t.id, 0])),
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
      `${TAREFAS_PALETA.length} tarefa(s) da seção 3`,
    ]);
    expect(pendenciasResposta(completa())).toEqual([]);
  });

  it('índice de dor conta como zero quem não faz a tarefa', () => {
    const respostas = [completa({ dores: { saldo: 4 } }), completa({ dores: { saldo: 0 } })];
    expect(indiceDor(respostas, 'saldo')).toBe(2);
  });

  it('paleta conta quem faz toda semana ou todo dia', () => {
    const respostas = [completa({ paleta: { upload: 3 } }), completa({ paleta: { upload: 2 } }), completa({ paleta: { upload: 1 } }), completa({ paleta: { upload: 0 } })];
    expect(parcelaFrequente(respostas, 'upload')).toBe(0.5);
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
    expect(cabecalho).toContain('paleta_upload');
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
