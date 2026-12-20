import { readFileSync } from 'node:fs';

import { beforeAll, describe, expect, it } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

type Variables = Record<string, string>;
type PrefsApi = {
  DOCUMENT_VARIABLES: Array<{ name: string; description: string }>;
  hasDocumentVariables: (text: string) => boolean;
  formatDocumentValor: (raw: unknown) => string;
  documentVariablesFromProcess: (record: unknown, options?: { campus?: string }) => Variables;
  renderDocumentText: (text: string, variables: Variables) => string;
  stripBold: (text: string) => string;
  documentContentHtml: (text: string) => string;
};
type CloneApi = { parsePayloadFromHash: (hash: string) => { dataNote?: string } | null };

let prefs: PrefsApi;
let clone: CloneApi;

beforeAll(() => {
  window.eval(readFileSync(extensionFixturePath('user-preferences.js'), 'utf8'));
  prefs = (window as unknown as { SiagesUserPreferences: PrefsApi }).SiagesUserPreferences;
  (window as unknown as { __SIAGES_SUAP_CLONE_TEST__: boolean }).__SIAGES_SUAP_CLONE_TEST__ = true;
  window.eval(readFileSync(extensionFixturePath('clone-document.js'), 'utf8'));
  clone = (window as unknown as { __siagesSuapCloneAutomation: CloneApi }).__siagesSuapCloneAutomation;
});

// Registro de processo como o background.js guarda em suape_recent_processes.
const RECORD = {
  suapId: '498930',
  processNumber: '23035.000123/2026-11',
  process: {
    suapId: '498930',
    numProcesso: '23035.000123/2026-11',
    beneficiario: 'Empresa Exemplo Ltda',
    cpfCnpj: '12.345.678/0001-90',
    assunto: 'Pagamento de nota fiscal',
    dadosCompletos: { val_nf: 1234.5, contrato_numero: '12/2025', empenhos: [{ numero: '2026NE000045' }, '2026 NE 000046', { numero: '2026NE000045' }] },
  },
};

describe('variáveis dos atalhos de documento', () => {
  it('lê os dados do registro do processo', () => {
    expect(prefs.documentVariablesFromProcess(RECORD, { campus: 'Canguaretama' })).toEqual({
      processo: '23035.000123/2026-11',
      favorecido: 'EMPRESA EXEMPLO LTDA',
      cpfcnpj: '12.345.678/0001-90',
      valor: 'R$ 1.234,50',
      empenho: '2026NE000045, 2026NE000046',
      contrato: '12/2025',
      assunto: 'Pagamento de nota fiscal',
      campus: 'Canguaretama',
    });
    // Registro sem o número (só o id): não usa o rótulo "Processo #id" como número.
    expect(prefs.documentVariablesFromProcess({ suapId: '1', processNumber: 'Processo #1', process: null }).processo).toBe('');
  });

  it('formata o valor em reais', () => {
    expect(prefs.formatDocumentValor('1500')).toBe('R$ 1.500,00');
    expect(prefs.formatDocumentValor('1.500,30')).toBe('R$ 1.500,30');
    expect(prefs.formatDocumentValor('R$ 10,00')).toBe('R$ 10,00');
    expect(prefs.formatDocumentValor('')).toBe('');
  });

  it('troca as variáveis, some com [[ ]] incompleto e marca o que falta', () => {
    const variables = prefs.documentVariablesFromProcess(RECORD);
    const text = 'Processo {processo}[[, contrato {contrato}]][[, projeto {nada} {campus}]]: **AUTORIZO** {valor} a {favorecido}. {desconhecida}';
    expect(prefs.renderDocumentText(text, variables)).toBe(
      'Processo 23035.000123/2026-11, contrato 12/2025: **AUTORIZO** R$ 1.234,50 a EMPRESA EXEMPLO LTDA. {desconhecida}',
    );
    expect(prefs.renderDocumentText('Valor {valor}', {})).toBe('Valor [Valor da nota fiscal]');
    expect(prefs.hasDocumentVariables('Sem variáveis {x}')).toBe(false);
    expect(prefs.hasDocumentVariables('Com {empenho}')).toBe(true);
  });

  it('negrito vira <b> no texto e sai do assunto', () => {
    expect(prefs.documentContentHtml('**AUTORIZO** a <despesa>')).toBe('<p><b>AUTORIZO</b> a &lt;despesa&gt;</p>');
    expect(prefs.stripBold('**Liquidação** de {processo}')).toBe('Liquidação de {processo}');
  });

  it('a clonagem recebe de onde vieram os dados para o aviso', () => {
    const payload = { source: 'siages', version: 1, documentType: 'despacho', subject: 'Liquidação', mode: 'review', dataNote: 'dados do último processo aberto (23035.000123/2026-11)' };
    expect(clone.parsePayloadFromHash(`#siagesClone=${encodeURIComponent(JSON.stringify(payload))}`)?.dataNote).toBe(
      'dados do último processo aberto (23035.000123/2026-11)',
    );
  });
});
