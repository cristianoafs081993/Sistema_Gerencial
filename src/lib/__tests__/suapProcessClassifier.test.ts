// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

type Input = { tipo?: string; assunto?: string; documentos?: string[] };
type Classifier = { classify: (input: Input) => { run: boolean; kind: string }; classifyType: (tipo: string) => string };

const scope: { SiagesProcessClassifier?: Classifier } = {};
new Function('globalThis', readFileSync(extensionFixturePath('process-classifier.js'), 'utf8'))(scope);
const { classify, classifyType } = scope.SiagesProcessClassifier!;

describe('classificador de processos da extensão', () => {
  it.each<[string, Input, boolean]>([
    ['tipo de pagamento', { tipo: 'Ensino: Pagamento de Bolsa', assunto: 'Outubro' }, true],
    ['fatura de energia', { tipo: 'Infraestrutura: Fornecimento de Energia Elétrica', assunto: 'COSERN 10/2026' }, true],
    ['tipo genérico com assunto de pagamento', { tipo: 'Ofício', assunto: 'Pagamento da NF 10 - empenho 2026NE000123' }, true],
    ['sinal fraco no assunto', { tipo: 'Requerimento', assunto: 'Auxílio transporte de setembro' }, true],
    ['sinal fraco no documento', { tipo: 'Ofício', assunto: 'Encaminha documentos', documentos: ['DANFE 2350'] }, true],
    ['sem sinal', { tipo: 'Ofício', assunto: 'Visita técnica' }, false],
    ['licitação com palavra fraca', { tipo: 'Licitação: Pregão Eletrônico', assunto: 'Prestação de serviço de limpeza' }, false],
    ['tipo errado, mas é pagamento', { tipo: 'Licitação: Dispensa', assunto: 'Pagamento de nota fiscal 55' }, true],
    ['prorrogação de contrato', { tipo: 'Gestão de Contrato: Prorrogação Contratual', assunto: 'Prestação de serviços de vigilância' }, false],
    ['doação com termo de recebimento', { tipo: 'Doação de Equipamento', assunto: 'Doação', documentos: ['Termo de Recebimento 2/2026'] }, false],
    ['folha de pessoal', { tipo: 'Pessoal: Folha de Pagamento', assunto: 'Folha de pagamento de outubro' }, false],
    ['substituição de chefia', { tipo: 'Pessoal: Pagamento de substituição de chefia', assunto: 'Pagamento de substituição' }, false],
    ['empenho que cita pagamento e bolsa', { tipo: 'Contabilidade: autorização de empenho', assunto: 'Empenho para pagamento de bolsas' }, false],
    ['nota de empenho não é nota fiscal', { tipo: 'Contabilidade: reforço de empenho', documentos: ['Nota de Empenho 2026NE000123'] }, false],
    ['empenho reaproveitado', { tipo: 'Contabilidade: autorização de empenho', documentos: ['Nota Fiscal: NFS-e 45'] }, true],
    ['empenho com termo de recebimento', { tipo: 'Contabilidade: autorização de empenho', documentos: ['Termo de Recebimento Definitivo'] }, true],
    ['pedido de empenho em tipo genérico', { tipo: 'Ofício', assunto: 'Solicitação de empenho para pagamento de diárias' }, false],
    ['página sem tipo nem assunto', {}, true],
  ])('%s', (_name, input, run) => {
    expect(classify(input).run).toBe(run);
  });

  it('classifica os 539 tipos do SUAP como registrado na documentação', () => {
    const groups: Record<string, string[]> = {};
    let current = '';
    for (const line of readFileSync(resolve('docs/integrations/SUAP_TIPOS_PROCESSO.md'), 'utf8').split(/\r?\n/)) {
      const heading = line.match(/^## .*`(\w+)`/);
      if (heading) current = heading[1];
      else if (current && line.startsWith('- ')) (groups[current] ??= []).push(line.slice(2));
    }
    expect(Object.values(groups).flat()).toHaveLength(539);
    for (const [kind, types] of Object.entries(groups)) {
      expect(types.filter((type) => classifyType(type) !== kind)).toEqual([]);
    }
  });
});

describe('fila da sincronização das caixas', () => {
  it('não reabre processo ignorado antes do prazo de revisão', async () => {
    const source = readFileSync(extensionFixturePath('background.js'), 'utf8');
    const start = source.indexOf("const PROCESS_DECISION_KEY_PREFIX");
    const block = source.slice(start, source.indexOf('async function startNextQueuedProcess'));
    const now = Date.now();
    const hours = (value: number) => now - value * 60 * 60 * 1000;
    const stored = {
      'siages-process-decision:1': { skipped: true, kind: 'outros', at: hours(48) },
      'siages-process-decision:2': { skipped: true, kind: 'empenho', at: hours(2) },
      'siages-process-decision:3': { skipped: true, kind: 'empenho', at: hours(24) },
      'siages-process-decision:4': { manual: true, at: hours(1) },
      'siages-process-decision:6': { skipped: true, kind: 'outros', at: hours(24 * 8) },
    };
    const chrome = { storage: { local: { get: vi.fn((_keys: string[], callback: (values: unknown) => void) => callback(stored)) } } };
    const removeSkippedProcesses = new Function('chrome', `${block}; return removeSkippedProcesses;`)(chrome);
    const queue = ['1', '2', '3', '4', '5', '6'].map((suapId) => ({ suapId }));
    const kept = await removeSkippedProcesses(queue, now);
    expect(kept.map((item: { suapId: string }) => item.suapId)).toEqual(['3', '4', '5', '6']);
    expect(source).toContain('await removeSkippedProcesses(uniqueProcesses');
  });
});
