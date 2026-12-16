import { readFileSync } from 'node:fs';

import { fireEvent } from '@testing-library/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

const commandPalette = readFileSync(extensionFixturePath('command-palette.js'), 'utf8');
const originalLocationDescriptor=Object.getOwnPropertyDescriptor(window,'location');
type Entry = { captureId: string; capturedAt?: string; day?: string; code: string | null; source: string; valueCents: number | null; warning?: string; ignored?: boolean; cleared?: boolean; document?: string; process?: string; creditor?: string; creditorCode?: string; empenho?: string; ptres?: string; repeats?: number };
type Api = {
  buildEntry: (record: unknown) => Entry;
  aggregate: (entries: Entry[]) => Array<{ code: string; source: string; valueCents: number; captures: number }>;
  parseCents: (value: unknown) => number | null;
  formatCopyValue: (cents: number) => string;
  getEntries: () => Entry[];
  day: (value?: string | Date) => string | null;
  days: () => string[];
  retain: (entries: Entry[]) => Entry[];
  remember: (record: unknown) => Promise<void>;
  show: () => void;
  months: () => string[];
  reportRows: (entries: Entry[], month: string) => Entry[];
  reportSummary: (rows: Entry[]) => { count: number; ignored: number; totalCents: number; pending: number; groups: Array<{ code: string; source: string; valueCents: number; captures: number }> };
  reportCsv: (rows: Entry[]) => string;
  showReport: (month?: string) => void;
  destroy: () => void;
};

function helper() {
  delete (window as typeof window & { __suapeCommandPaletteLoaded?: boolean }).__suapeCommandPaletteLoaded;
  window.eval(commandPalette);
  return (window as typeof window & { __suapeSolrecfin: Api }).__suapeSolrecfin;
}

function record(fields: Array<{ label: string; value: string }>, overrides: Record<string, unknown> = {}) {
  return {
    captureId: 'capture-1',
    finishedAt: '2026-10-14T12:00:00.000Z',
    document: { year: '2026', type: 'NP', number: '123' },
    sections: [{ key: 'dados-basicos', title: 'Dados Básicos', fields, tables: [], text: '' }],
    ...overrides,
  };
}

beforeEach(() => {
  Object.defineProperty(window,'location',{configurable:true,value:{protocol:'https:',hostname:'siafi.tesouro.gov.br',pathname:'/siafiweb/dh',href:'https://siafi.tesouro.gov.br/siafiweb/dh'}});
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-10-14T12:00:00Z'));
});

afterEach(() => {
  (window as typeof window & { __suapeSolrecfin?: Api }).__suapeSolrecfin?.destroy();
  vi.useRealTimers();
  document.body.innerHTML = '';
  delete (window as typeof window & { __suapeCommandPaletteLoaded?: boolean }).__suapeCommandPaletteLoaded;
  window.localStorage.removeItem('siages_solrecfin_entries');
  if(originalLocationDescriptor)Object.defineProperty(window,'location',originalLocationDescriptor);
});

describe('solrecfin da extensão SIAFI', () => {
  it('converte moeda brasileira e separa empenho do exercício e RAP', () => {
    const api = helper();
    expect(api.parseCents('R$ 4.000,50')).toBe(400050);
    const exe = api.buildEntry(record([
      { label: 'Valor do Documento', value: '4.000,50' },
      { label: 'Empenho', value: '2026NE000123' },
      { label: 'PTRES', value: '230446' },
    ]));
    expect(exe).toMatchObject({ code: 'EXE001', source: '1333000000', valueCents: 400050, empenho: '2026NE000123', ptres: '230446' });

    const rap = api.buildEntry(record([
      { label: 'Valor do Documento', value: '1.200,00' },
      { label: 'Empenho', value: '2025NE000123' },
      { label: 'PTRES', value: '230000' },
    ]));
    expect(rap).toMatchObject({ code: 'RAP001', source: '1000000000', valueCents: 120000 });
  });

  it('agrega somente capturas identificadas pelo código e fonte, preservando pendências', () => {
    const api = helper();
    const entries = [
      { captureId: 'a', code: 'EXE001', source: '1000000000', valueCents: 10000 },
      { captureId: 'b', code: 'EXE001', source: '1000000000', valueCents: 2500 },
      { captureId: 'c', code: 'RAP001', source: '1000000000', valueCents: 8000 },
      { captureId: 'd', code: null, source: '1000000000', valueCents: 7000, warning: 'Empenho não identificado' },
    ];
    expect(api.aggregate(entries)).toEqual([
      { code: 'EXE001', source: '1000000000', valueCents: 12500, captures: 2 },
      { code: 'RAP001', source: '1000000000', valueCents: 8000, captures: 1 },
    ]);
  });

  it('registra automaticamente cada captura concluída no acumulador local', async () => {
    const api = helper();
    window.dispatchEvent(new CustomEvent('siages-siafi-capture-complete', {
      detail: { record: record([{ label: 'Valor do Documento', value: '80,00' }, { label: 'Empenho', value: '2026NE000001' }]) },
    }));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(api.getEntries()).toHaveLength(1);
    expect(api.getEntries()[0]).toMatchObject({ code: 'EXE001', valueCents: 8000 });
  });
  it('não registra NP emitida pela UG da Reitoria, que não exige solicitação de recursos', async () => {
    const api = helper();
    const fields = [{ label: 'Valor do Documento', value: '80,00' }, { label: 'Empenho', value: '2026NE000001' }];
    await api.remember(record(fields, { captureId: 'reitoria', document: { ug: '158155', year: '2026', type: 'NP', number: '10' } }));
    await api.remember(record([...fields, { label: 'UG Emitente', value: '158155 - REITORIA' }], { captureId: 'reitoria-campo', document: { year: '2026', type: 'NP', number: '11' } }));
    await api.remember(record(fields, { captureId: 'campus', document: { ug: '158366', year: '2026', type: 'NP', number: '12' } }));
    expect(api.getEntries().map(entry => entry.captureId)).toEqual(['campus']);
    expect(api.getEntries()[0]).toMatchObject({ ug: '158366', code: 'EXE001', valueCents: 8000 });
    expect(api.retain([{ captureId: 'antiga', capturedAt: '2026-10-14T12:00:00Z', ug: '158155', code: 'EXE001', source: '1000000000', valueCents: 1 }])).toEqual([]);

    window.dispatchEvent(new CustomEvent('siages-siafi-capture-complete', {
      detail: { record: record(fields, { captureId: 'reitoria-evento', document: { ug: '158155', year: '2026', type: 'NP', number: '13' } }) },
    }));
    await new Promise(resolve => setTimeout(resolve, 0));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(api.getEntries()).toHaveLength(1);
    expect(document.getElementById('suape-process-sync-notice')?.textContent).toContain('Reitoria');
  });
  it('consulta global não aceita evento de captura disparado por outro sistema',async()=>{
    Object.defineProperty(window,'location',{configurable:true,value:{protocol:'https:',hostname:'outro-sistema.example',pathname:'/',href:'https://outro-sistema.example/'}});
    const api=helper();
    window.dispatchEvent(new CustomEvent('siages-siafi-capture-complete',{detail:{record:record([{label:'Valor do Documento',value:'80,00'},{label:'Empenho',value:'2026NE000001'}])}}));
    await new Promise(resolve=>setTimeout(resolve,0));
    expect(api.getEntries()).toHaveLength(0);
  });

  it('usa meia-noite de Brasília, mostra sete dias no resumo e guarda 13 meses para o relatório', () => {
    const api = helper();
    expect(api.day('2026-10-15T02:59:59Z')).toBe('2026-10-14');
    expect(api.day('2026-10-15T03:00:00Z')).toBe('2026-10-15');
    expect(api.days()).toEqual(['2026-10-14', '2026-10-13', '2026-10-12', '2026-10-11', '2026-10-10', '2026-10-09', '2026-10-08']);
    const base = { code: 'EXE001', source: '1000000000', valueCents: 10000 };
    expect(api.months()).toHaveLength(13);
    expect(api.months()[0]).toBe('2026-10');
    expect(api.months()[12]).toBe('2025-10');
    expect(api.retain([
      { ...base, captureId: 'hoje', capturedAt: '2026-10-14T12:00:00Z' },
      { ...base, captureId: 'semana-passada', capturedAt: '2026-10-07T12:00:00Z' },
      { ...base, captureId: 'limite', capturedAt: '2025-10-01T03:00:00Z' },
      { ...base, captureId: 'antigo', capturedAt: '2025-10-01T02:59:59Z' },
      { ...base, captureId: 'invalido', capturedAt: 'data inválida' },
    ]).map(entry => entry.captureId)).toEqual(['hoje', 'semana-passada', 'limite']);
  });

  it('zera o dia na virada com diálogo aberto e mantém os valores de ontem consultáveis', async () => {
    vi.setSystemTime(new Date('2026-10-15T02:59:59Z'));
    const api = helper();
    await api.remember(record([{ label: 'Valor do Documento', value: '80,00' }, { label: 'Empenho', value: '2026NE000001' }], {
      finishedAt: '2026-10-15T02:59:59Z',
    }));
    api.show();
    expect(document.querySelector('[data-solrecfin-count]')).toHaveTextContent('1');
    expect(document.querySelector('.suape-cp-detail-table')).toHaveTextContent('80,00');
    await vi.advanceTimersByTimeAsync(1000);
    expect(document.querySelector<HTMLSelectElement>('[data-solrecfin-day]')?.value).toBe('2026-10-15');
    expect(document.querySelector('[data-solrecfin-count]')).toHaveTextContent('0');
    expect(document.querySelector('.suape-cp-detail-table')).toBeNull();
    fireEvent.change(document.querySelector('[data-solrecfin-day]')!, { target: { value: '2026-10-14' } });
    expect(document.querySelector('.suape-cp-detail-table')).toHaveTextContent('80,00');
    expect(document.querySelector('[data-solrecfin-clear]')).toBeNull();
  });

  it('preserva histórico ao reabrir e limpar somente o dia atual', async () => {
    window.localStorage.setItem('siages_solrecfin_entries', JSON.stringify([
      { captureId: 'ontem', capturedAt: '2026-10-13T12:00:00Z', code: 'RAP001', source: '1000000000', valueCents: 9000 },
    ]));
    const api = helper();
    await api.remember(record([{ label: 'Valor do Documento', value: '80,00' }, { label: 'Empenho', value: '2026NE000001' }]));
    api.show();
    fireEvent.click(document.querySelector('[data-solrecfin-clear]')!);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(document.querySelector('[data-solrecfin-count]')).toHaveTextContent('0');
    // A captura de hoje sai do resumo diário, mas continua guardada para o relatório mensal.
    const stored = JSON.parse(window.localStorage.getItem('siages_solrecfin_entries')!) as Entry[];
    expect(stored.map(entry => entry.captureId)).toEqual(['ontem', 'capture-1']);
    expect(stored.find(entry => entry.captureId === 'capture-1')?.cleared).toBe(true);
    expect(stored.find(entry => entry.captureId === 'ontem')?.cleared).toBeUndefined();
    fireEvent.change(document.querySelector('[data-solrecfin-day]')!, { target: { value: '2026-10-13' } });
    expect(document.querySelector('.suape-cp-detail-table')).toHaveTextContent('90,00');
    fireEvent.click(document.querySelector('[data-solrecfin-report]')!);
    expect(document.querySelector('[data-solrecfin-report-count]')).toHaveTextContent('2');
    expect(document.querySelector('[data-solrecfin-report-total]')).toHaveTextContent('170,00');
  });

  it('detalha exatamente as capturas do código, fonte e dia selecionados, com subtotal e recolhimento', async () => {
    const api = helper();
    const capture = (captureId: string, number: string, value: string, empenho: string, ptres = '230000', finishedAt = '2026-10-14T12:00:00Z') => api.remember(record([
      { label: 'Valor do Documento', value }, { label: 'Empenho', value: empenho }, { label: 'PTRES', value: ptres },
    ], { captureId, document: { year: '2026', type: 'RP', number }, finishedAt }));
    await capture('a', '101', '100,25', '2026NE000001');
    await capture('b', '102', '20,50', '2026NE000002');
    await capture('rap', '103', '30,00', '2025NE000003');
    await capture('especial', '104', '40,00', '2026NE000004', '230446');
    await capture('ontem', '105', '50,00', '2026NE000005', '230000', '2026-10-13T12:00:00Z');
    await api.remember(record([{ label: 'Valor do Documento', value: '900,00' }], { captureId: 'pendente', document: { year: '2026', type: 'NP', number: '999' } }));
    api.show();
    expect(document.querySelector('.suape-cp-detail-body')).not.toHaveTextContent('O acumulado reinicia');

    const buttons = document.querySelectorAll<HTMLButtonElement>('[data-solrecfin-toggle]');
    expect(buttons).toHaveLength(3);
    const summaryRow = document.querySelector('[data-solrecfin-row]')!;
    expect(summaryRow.children).toHaveLength(3);
    expect(document.querySelectorAll('.suape-cp-detail-table')[0].querySelector('thead tr')?.children).toHaveLength(3);
    const button = buttons[0];
    const panel = document.getElementById(button.getAttribute('aria-controls')!)!;
    expect(panel).not.toBeVisible();
    expect(button).toHaveTextContent('EXE001');
    expect(button).toHaveTextContent('2 capturas');
    // Clicking the source cell expands the row, not only the disclosure icon.
    fireEvent.click(summaryRow.children[1]);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAccessibleName('Recolher NPs/RPs de EXE001, fonte 1000000000');
    expect(panel).toBeVisible();
    const rows = panel.querySelectorAll('.suape-cp-solrecfin-documents > tbody > tr');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('2026 RP 101');
    expect(rows[0]).toHaveTextContent('2026NE000001');
    expect(rows[0]).toHaveTextContent('230000');
    expect(rows[0]).toHaveTextContent('09:00:00');
    expect(rows[0]).toHaveTextContent('100,25');
    expect(rows[1]).toHaveTextContent('2026 RP 102');
    expect(panel.querySelector('tfoot')).toHaveTextContent('Subtotal (2 capturas)');
    expect(panel.querySelector('tfoot')).toHaveTextContent('120,75');
    for (const excluded of ['2026 RP 103', '2026 RP 104', '2026 RP 105', '2026 NP 999']) expect(panel).not.toHaveTextContent(excluded);
    expect(document.querySelector('[data-solrecfin-count]')).toHaveTextContent('5');
    fireEvent.click(summaryRow.children[2]);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveAccessibleName('Expandir NPs/RPs de EXE001, fonte 1000000000');
    expect(panel).not.toBeVisible();

    fireEvent.click(button.querySelector('.suape-cp-solrecfin-chevron')!);
    expect(panel).toBeVisible();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(button);
    expect(panel).not.toBeVisible();

    fireEvent.click(buttons[1]);
    expect(document.getElementById(buttons[1].getAttribute('aria-controls')!)).toHaveTextContent('2026 RP 104');
    fireEvent.click(buttons[2]);
    expect(document.getElementById(buttons[2].getAttribute('aria-controls')!)).toHaveTextContent('2026 RP 103');

    fireEvent.change(document.querySelector('[data-solrecfin-day]')!, { target: { value: '2026-10-13' } });
    const historicalButton = document.querySelector('[data-solrecfin-toggle]')!;
    fireEvent.click(historicalButton);
    const historicalPanel = document.getElementById(historicalButton.getAttribute('aria-controls')!)!;
    expect(historicalPanel.querySelectorAll('.suape-cp-solrecfin-documents > tbody > tr')).toHaveLength(1);
    expect(historicalPanel).toHaveTextContent('2026 RP 105');
    expect(historicalPanel.querySelector('tfoot')).toHaveTextContent('50,00');
    expect(document.querySelector('[data-solrecfin-clear]')).toBeNull();
  });

  it('reabre dados persistidos, preserva capturas repetidas e apresenta documentos legados sem inventar identificação', async () => {
    window.localStorage.setItem('siages_solrecfin_entries', JSON.stringify([
      { captureId: 'a', capturedAt: '2026-10-14T12:00:00Z', code: 'EXE001', source: '1000000000', valueCents: 1000, document: '2026 NP 123' },
      { captureId: 'b', capturedAt: '2026-10-14T13:00:00Z', code: 'EXE001', source: '1000000000', valueCents: 1000, document: '2026 NP 123' },
      { captureId: 'legado', capturedAt: '2026-10-14T14:00:00Z', code: 'EXE001', source: '1000000000', valueCents: 500 },
      { captureId: 'html', capturedAt: '2026-10-14T14:00:00Z', code: 'EXE001', source: '1000000000', valueCents: 500, document: '<img src=x onerror=alert(1)>', empenho: '<b>NE</b>', ptres: '<i>123</i>' },
    ]));
    const api = helper();
    await new Promise(resolve => setTimeout(resolve, 0));
    api.show();
    fireEvent.click(document.querySelector('[data-solrecfin-toggle]')!);
    const panel = document.querySelector('.suape-cp-solrecfin-panel')!;
    expect(panel.querySelectorAll('.suape-cp-solrecfin-documents > tbody > tr')).toHaveLength(4);
    expect(panel.textContent?.match(/2026 NP 123/g)).toHaveLength(2);
    expect(panel).toHaveTextContent('NP/RP não identificada');
    expect(panel).toHaveTextContent('Não informado');
    expect(panel).toHaveTextContent('<img src=x onerror=alert(1)>');
    expect(panel.querySelector('img, b, i')).toBeNull();
    expect(panel.querySelector('tfoot')).toHaveTextContent('30,00');
    api.show();
    expect(document.querySelector('[data-solrecfin-toggle]')).toHaveAttribute('aria-expanded', 'false');
    expect(api.getEntries()).toHaveLength(4);
  });

  it('copia o subtotal formatado sem R$ na linha resumida e no rodapé sem alternar a expansão', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const api = helper();
    await api.remember(record([
      { label: 'Valor do Documento', value: '4.366,98' }, { label: 'Empenho', value: '2026NE000111' },
    ], { captureId: 'c1', document: { year: '2026', type: 'RP', number: '238' } }));
    await api.remember(record([
      { label: 'Valor do Documento', value: '63.314,64' }, { label: 'Empenho', value: '2026NE000017' },
    ], { captureId: 'c2', document: { year: '2026', type: 'NP', number: '326' } }));
    api.show();

    const toggle = document.querySelector<HTMLButtonElement>('[data-solrecfin-toggle]')!;
    const summaryCopy = document.querySelector<HTMLButtonElement>('[data-solrecfin-row] [data-solrecfin-copy]')!;
    expect(summaryCopy.dataset.solrecfinCopy).toBe('67.681,62');
    expect(api.formatCopyValue(6768162)).toBe('67.681,62');

    fireEvent.click(summaryCopy);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(writeText).toHaveBeenCalledWith('67.681,62');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(summaryCopy.classList.contains('is-copied')).toBe(true);
    expect(document.querySelector('[data-solrecfin-status]')).toHaveTextContent('Subtotal 67.681,62 copiado (EXE001, fonte 1000000000).');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const footerCopy = document.querySelector<HTMLButtonElement>('.suape-cp-solrecfin-documents tfoot [data-solrecfin-copy]')!;
    fireEvent.click(footerCopy);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(writeText).toHaveBeenLastCalledWith('67.681,62');
    expect(writeText).toHaveBeenCalledTimes(2);
  });

  it('permite desconsiderar e reconsiderar capturas individuais, mantendo o grupo em R$ 0,00 e persistindo a escolha', async () => {
    const api = helper();
    const capture = (captureId: string, number: string, value: string, empenho: string) => api.remember(record([
      { label: 'Valor do Documento', value }, { label: 'Empenho', value: empenho },
    ], { captureId, document: { year: '2026', type: 'NP', number } }));
    await capture('c1', '101', '100,25', '2026NE000001');
    await capture('c2', '102', '20,50', '2026NE000002');
    expect(api.aggregate([
      { captureId: 'c1', code: 'EXE001', source: '1000000000', valueCents: 10025, ignored: true },
      { captureId: 'c2', code: 'EXE001', source: '1000000000', valueCents: 2050 },
      { captureId: 'c3', code: 'RAP001', source: '1000000000', valueCents: 5000, ignored: true },
    ])).toEqual([
      { code: 'EXE001', source: '1000000000', valueCents: 2050, captures: 1 },
      { code: 'RAP001', source: '1000000000', valueCents: 0, captures: 0 },
    ]);

    api.show();
    fireEvent.click(document.querySelector('[data-solrecfin-toggle]')!);

    const firstCheck = document.querySelector<HTMLInputElement>('[data-solrecfin-ignore="c1"]')!;
    expect(firstCheck.checked).toBe(true);
    firstCheck.checked = false;
    fireEvent.change(firstCheck);
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(document.querySelector('[data-solrecfin-toggle]')).toHaveAttribute('aria-expanded', 'true');
    expect(document.querySelector('[data-solrecfin-row]')!).toHaveTextContent('20,50');
    expect(document.querySelector('[data-solrecfin-row]')!).toHaveTextContent('1 de 2 capturas');
    expect(document.querySelector('.suape-cp-solrecfin-documents tfoot')).toHaveTextContent('Subtotal (1 de 2 capturas)');
    expect(document.querySelector('.suape-cp-solrecfin-documents tfoot')).toHaveTextContent('20,50');
    expect(document.querySelector<HTMLButtonElement>('[data-solrecfin-row] [data-solrecfin-copy]')?.dataset.solrecfinCopy).toBe('20,50');
    expect(document.querySelector('[data-solrecfin-entry="c1"]')?.classList.contains('suape-cp-solrecfin-entry-ignored')).toBe(true);
    expect(document.querySelector('[data-solrecfin-ignored-count]')).toHaveTextContent('(1 desconsiderada)');
    expect(document.querySelector('[data-solrecfin-status]')).toHaveTextContent('Valor de 2026 NP 101 desconsiderado do cálculo.');
    expect(JSON.parse(window.localStorage.getItem('siages_solrecfin_entries')!).find((entry: Entry) => entry.captureId === 'c1')?.ignored).toBe(true);

    // Reabre o diálogo e confirma persistência.
    api.show();
    expect(document.querySelector('[data-solrecfin-row]')!).toHaveTextContent('20,50');
    fireEvent.click(document.querySelector('[data-solrecfin-toggle]')!);

    // Desmarca a última captura ativa: o grupo permanece visível com R$ 0,00.
    const secondCheck = document.querySelector<HTMLInputElement>('[data-solrecfin-ignore="c2"]')!;
    secondCheck.checked = false;
    fireEvent.change(secondCheck);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(document.querySelector('[data-solrecfin-row]')!).toHaveTextContent('0,00');
    expect(document.querySelector('[data-solrecfin-row]')!).toHaveTextContent('0 de 2 capturas');
    expect(document.querySelector('[data-solrecfin-ignored-count]')).toHaveTextContent('(2 desconsideradas)');

    // "Considerar todas" reativa todas as capturas do dia.
    fireEvent.click(document.querySelector('[data-solrecfin-restore-all]')!);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(document.querySelector('[data-solrecfin-toggle]')).toHaveAttribute('aria-expanded', 'true');
    expect(document.querySelector('[data-solrecfin-row]')!).toHaveTextContent('120,75');
    expect(document.querySelector('[data-solrecfin-row]')!).toHaveTextContent('2 capturas');
    expect(document.querySelector('[data-solrecfin-ignored-count]')).toBeNull();
    expect(document.querySelector('[data-solrecfin-restore-all]')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem('siages_solrecfin_entries')!).some((entry: Entry) => entry.ignored)).toBe(false);
  });

  it('guarda processo e credor dos Dados Básicos na captura', () => {
    const api = helper();
    const entry = api.buildEntry(record([
      { label: 'Valor do Documento', value: '1.500,00' },
      { label: 'Empenho', value: '2026NE000123' },
      { label: 'Processo', value: '23035000123202611' },
      { label: 'Código do Credor', value: '12.345.678/0001-90' },
      { label: 'Nome do Credor', value: 'Empresa  Exemplo LTDA' },
    ]));
    expect(entry).toMatchObject({ process: '23035.000123.2026-11', creditor: 'Empresa Exemplo LTDA', creditorCode: '12345678000190' });
    const fromNote = api.buildEntry(record([
      { label: 'Valor do Documento', value: '10,00' },
      { label: 'Observação', value: 'Pagamento conforme processo 23035.000999/2026-01' },
    ]));
    expect(fromNote.process).toBe('23035.000999.2026-01');
  });

  it('monta o relatório do mês com uma linha por NP/RP, totais e desconsideradas fora da soma', () => {
    const api = helper();
    const base = { source: '1000000000', code: 'EXE001' };
    const entries: Entry[] = [
      { ...base, captureId: 'a1', capturedAt: '2026-10-02T12:00:00Z', document: '2026 NP 10', valueCents: 1000 },
      { ...base, captureId: 'a2', capturedAt: '2026-10-03T12:00:00Z', document: '2026 NP 10', valueCents: 1500 },
      { ...base, captureId: 'b', capturedAt: '2026-10-01T12:00:00Z', document: '2026 RP 11', code: 'RAP001', valueCents: 2000 },
      { ...base, captureId: 'c', capturedAt: '2026-10-04T12:00:00Z', document: '2026 NP 12', valueCents: 700, ignored: true },
      { ...base, captureId: 'd', capturedAt: '2026-10-05T12:00:00Z', document: '2026 NP 13', valueCents: null, code: null, warning: 'Valor do documento não identificado' },
      { ...base, captureId: 'e', capturedAt: '2026-10-06T12:00:00Z', document: '2026 NP -', valueCents: 300 },
      { ...base, captureId: 'f', capturedAt: '2026-10-06T13:00:00Z', document: '2026 NP -', valueCents: 400 },
      { ...base, captureId: 'setembro', capturedAt: '2026-09-30T12:00:00Z', document: '2026 NP 9', valueCents: 99900 },
      { ...base, captureId: 'virada', capturedAt: '2026-10-01T02:00:00Z', document: '2026 NP 8', valueCents: 5 },
    ];
    const rows = api.reportRows(entries, '2026-10');
    expect(rows.map(row => row.captureId)).toEqual(['b', 'a2', 'c', 'd', 'e', 'f']);
    expect(rows.find(row => row.captureId === 'a2')?.repeats).toBe(2);
    const summary = api.reportSummary(rows);
    expect(summary).toMatchObject({ count: 5, ignored: 1, totalCents: 1500 + 2000 + 300 + 400, pending: 1 });
    expect(summary.groups).toEqual([
      { code: 'EXE001', source: '1000000000', valueCents: 2200, captures: 3 },
      { code: 'RAP001', source: '1000000000', valueCents: 2000, captures: 1 },
    ]);
    expect(api.reportRows(entries, '2026-09').map(row => row.captureId)).toEqual(['setembro', 'virada']);
  });

  it('gera CSV com separador ponto e vírgula, aspas e proteção contra fórmula', () => {
    const api = helper();
    const csv = api.reportCsv([
      { captureId: 'x', capturedAt: '2026-10-02T12:00:00Z', document: '2026 NP 10', process: '23035.000123.2026-11', creditor: 'Silva; "Filhos"', creditorCode: '123', empenho: '2026NE000001', ptres: '230000', code: 'EXE001', source: '1000000000', valueCents: 123456 },
      { captureId: 'y', capturedAt: '2026-10-03T12:00:00Z', document: '2026 NP 11', creditor: '=HYPERLINK("x")', code: null, source: '1000000000', valueCents: null, warning: 'Empenho não identificado', ignored: true },
    ]);
    const lines = csv.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(lines[0]).toBe('Data;Hora;NP/RP;Processo;Credor;CPF/CNPJ do credor;Empenho;PTRES;Código;Fonte;Valor;Situação');
    expect(lines[1]).toBe('02/10/2026;09:00;2026 NP 10;23035.000123.2026-11;"Silva; ""Filhos""";123;2026NE000001;230000;EXE001;1000000000;1.234,56;');
    expect(lines[2]).toContain(`"'=HYPERLINK(""x"")"`);
    expect(lines[2].endsWith(';Desconsiderada')).toBe(true);
  });

  it('abre o relatório mensal pelo botão do solrecfin, troca de mês e volta ao resumo do dia', async () => {
    window.localStorage.setItem('siages_solrecfin_entries', JSON.stringify([
      { captureId: 'set', capturedAt: '2026-09-20T12:00:00Z', code: 'EXE001', source: '1000000000', valueCents: 5000, document: '2026 NP 50', process: '23035.000050.2026-50', creditor: 'Fornecedor Setembro' },
      { captureId: '<script>', capturedAt: '2026-10-02T12:00:00Z', code: 'RAP001', source: '1000000000', valueCents: 2500, document: '2026 RP 60', creditor: '<img src=x onerror=alert(1)>', cleared: true },
    ]));
    const api = helper();
    await api.remember(record([
      { label: 'Valor do Documento', value: '80,00' }, { label: 'Empenho', value: '2026NE000001' },
      { label: 'Processo', value: '23035.000123/2026-11' }, { label: 'Nome do Credor', value: 'Empresa Outubro' },
    ]));
    api.show();
    const reportButton = document.querySelector<HTMLButtonElement>('[data-solrecfin-report]')!;
    expect(reportButton).toHaveTextContent('Relatório mensal');
    fireEvent.click(reportButton);

    expect(document.querySelector('.suape-cp-detail-title')).toHaveTextContent('Liquidações por mês (solrecfin)');
    expect(document.querySelector<HTMLSelectElement>('[data-solrecfin-month]')?.value).toBe('2026-10');
    expect(document.querySelector<HTMLSelectElement>('[data-solrecfin-month]')?.options).toHaveLength(13);
    expect(document.querySelector('[data-solrecfin-month] option')).toHaveTextContent('Outubro de 2026');
    expect(document.querySelector('[data-solrecfin-report-count]')).toHaveTextContent('2');
    expect(document.querySelector('[data-solrecfin-report-total]')).toHaveTextContent('105,00');
    const table = document.querySelector('[data-solrecfin-report-table]')!;
    expect(table.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(table).toHaveTextContent('Empresa Outubro');
    expect(table).toHaveTextContent('23035.000123.2026-11');
    expect(table).toHaveTextContent('<img src=x onerror=alert(1)>');
    expect(table.querySelector('img')).toBeNull();
    expect(document.querySelector('[data-solrecfin-report-groups]')).toHaveTextContent('RAP001');
    expect(document.querySelector('[data-solrecfin-csv]')).not.toBeNull();
    // A virada do dia só refaz o resumo diário; o relatório continua aberto.
    await vi.advanceTimersByTimeAsync(1000);
    expect(document.querySelector('[data-solrecfin-report-table]')).not.toBeNull();

    fireEvent.change(document.querySelector('[data-solrecfin-month]')!, { target: { value: '2026-09' } });
    expect(document.querySelector('[data-solrecfin-report-count]')).toHaveTextContent('1');
    expect(document.querySelector('[data-solrecfin-report-table]')).toHaveTextContent('Fornecedor Setembro');
    fireEvent.change(document.querySelector('[data-solrecfin-month]')!, { target: { value: '2026-08' } });
    expect(document.querySelector('[data-solrecfin-report-count]')).toHaveTextContent('0');
    expect(document.querySelector('[data-solrecfin-report-table]')).toBeNull();
    expect(document.querySelector('.suape-cp-detail-body')).toHaveTextContent('Nenhuma liquidação capturada neste mês.');
    expect(document.querySelector('[data-solrecfin-csv]')).toBeNull();

    fireEvent.click(document.querySelector('[data-solrecfin-back]')!);
    expect(document.querySelector('.suape-cp-detail-title')).toHaveTextContent('Solicitação financeira (solrecfin)');
    expect(document.querySelector('[data-solrecfin-count]')).toHaveTextContent('1');
  });
});
