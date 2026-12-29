import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

type Alert = { severity: 'error' | 'warning'; category: string; message: string };
type DeductionItem = {
  code: string;
  nature: string;
  rate: string | null;
  rateDisplay: string;
  basePlain: string;
  baseBr: string;
  amountPlain: string;
  amountBr: string;
};
type DeductionPlan = {
  mode: 'single' | 'split' | 'alternatives' | 'inss-only';
  codesOnly: boolean;
  inputIsNet: boolean;
  basePlain: string;
  baseBr: string;
  items: DeductionItem[];
  inss: { code: string; rateDisplay: string; amountPlain: string; amountBr: string } | null;
  totalRateDisplay: string;
  totalPlain: string;
  totalBr: string;
  netBr: string;
};
type RulesApi = {
  resolveSupplierDeduction: (
    inventory: unknown,
    cnpj: string,
    baseValue: unknown,
    options?: { campusUasg?: string; learnedStore?: unknown; valueKind?: 'net' | 'gross' },
  ) => DeductionPlan | null;
  auditCaptureRecord: (
    record: unknown,
    options?: { inventory?: unknown; campusUasg?: string; learnedStore?: unknown },
  ) => Alert[];
  extractLearnedObservationsFromRecord: (record: unknown, alerts: Alert[], fallbackCampusUasg?: string) => unknown;
  mergeLearnedPatternStore: (store: unknown, observation: unknown) => { version: number; byCampus: Record<string, Record<string, unknown>> };
  priorBusinessDay20: (ref: string) => string | null;
};

const rulesScript = readFileSync(extensionFixturePath('siafi-deduction-rules.js'), 'utf8');
const realInventory = JSON.parse(readFileSync(extensionFixturePath('siafi-inventario-deducoes.json'), 'utf8'));

function loadRules(): RulesApi {
  const win = window as typeof window & { SiagesSiafiDeductionRules?: RulesApi };
  delete win.SiagesSiafiDeductionRules;
  window.eval(rulesScript);
  if (!win.SiagesSiafiDeductionRules) throw new Error('siafi-deduction-rules.js nao carregado');
  return win.SiagesSiafiDeductionRules;
}

describe('siafi-deduction-rules.js (deducao consolidada e auditoria dos prints)', () => {
  let rules: RulesApi;

  beforeEach(() => {
    rules = loadRules();
  });

  afterEach(() => {
    delete (window as typeof window & { SiagesSiafiDeductionRules?: RulesApi }).SiagesSiafiDeductionRules;
  });

  it('recompoe a base bruta a partir do Total a pagar (liquido) na CAERN (R$ 725,38 -> base R$ 760,75) com DARFs exatos', () => {
    const plan = rules.resolveSupplierDeduction(realInventory, '08.334.385/0001-35', '725.38');
    expect(plan).not.toBeNull();
    expect(plan?.mode).toBe('split');
    expect(plan?.inputIsNet).toBe(true);
    expect(plan?.basePlain).toBe('760,75');
    expect(plan?.items.map((item) => [item.code, item.nature, item.rateDisplay, item.amountPlain])).toEqual([
      ['6243', '17028', '3,00%', '22,82'],
      ['6228', '17028', '1,00%', '7,61'],
      ['6230', '17028', '0,65%', '4,94'],
    ]);
    expect(plan?.totalRateDisplay).toBe('4,65%');
    expect(plan?.totalPlain).toBe('35,37');
    expect(plan?.netBr).toBe('725,38');
  });

  it('consolida fornecedor unico com DARF + INSS (LG), mostra apenas codigos/aliquotas na Cosern e normaliza typo 1730 -> 17030 (Correios)', () => {
    const lg = rules.resolveSupplierDeduction(realInventory, '05.427.994/0001-40', '3.500,00');
    expect(lg?.mode).toBe('single');
    expect(lg?.codesOnly).toBe(false);
    expect(lg?.inputIsNet).toBe(false);
    expect(lg?.items).toHaveLength(1);
    expect(lg?.items[0]).toMatchObject({ code: '6190', nature: '17099', rateDisplay: '9,45%', amountPlain: '330,75' });
    expect(lg?.inss).toMatchObject({ code: '1162', rateDisplay: '11,00%', amountPlain: '385,00' });

    const cosern = rules.resolveSupplierDeduction(realInventory, '08.324.196/0001-81', '17.851,40');
    expect(cosern?.mode).toBe('alternatives');
    expect(cosern?.codesOnly).toBe(true);
    expect(cosern?.inputIsNet).toBe(true);
    expect(cosern?.basePlain).toBe('');
    expect(cosern?.totalPlain).toBe('');
    expect(cosern?.netBr).toBe('');
    expect(cosern?.items.map((i) => [i.code, i.nature, i.rateDisplay, i.basePlain, i.amountPlain])).toEqual(
      expect.arrayContaining([
        ['6147', '17002', '5,85%', '', ''],
        ['6190', '17099', '9,45%', '', ''],
      ]),
    );

    const correios = rules.resolveSupplierDeduction(realInventory, '34.028.316/0025-80', '100,00');
    expect(correios?.mode).toBe('split');
    expect(correios?.codesOnly).toBe(false);
    expect(correios?.inputIsNet).toBe(false);
    expect(correios?.items.every((i) => i.nature === '17030')).toBe(true);

    expect(rules.resolveSupplierDeduction(realInventory, '99.999.999/0001-99', '100,00')).toBeNull();
  });

  it('nao gera alertas em DH conforme (pre-docs preenchidos, codigo, calculo e datas corretas)', () => {
    const record = {
      sections: [
        {
          key: 'dados-basicos',
          status: 'captured',
          fields: [
            { id: 'form:credorDevedor', label: 'Código do Credor', value: '08378641000196' },
            { id: 'form:valor', label: 'Valor do Documento', value: '1.000,00' },
          ],
          tables: [],
          text: '',
        },
        {
          key: 'deducoes',
          status: 'captured',
          situation: 'DDF055',
          fields: [
            { id: 'form:listaDeducao:0:situacao', label: 'Situação', value: 'DDF055' },
            { id: 'form:listaDeducao:0:campoInscricaoA_deducao', label: 'Código de Recolhimento DARF', value: '6190' },
            { id: 'form:listaDeducao:0:campoInscricaoB_deducao', label: 'Natureza de Rendimento (1XXXX)', value: '17099' },
            { id: 'form:listaDeducao:0:inputValorDeducao', label: 'Valor do Item', value: '94,50' },
            { id: 'form:listaDeducao:0:dataPagamento', label: 'Data de Pagamento', value: '03/11/2026' },
            { id: 'form:listaDeducao:0:dataVencimento', label: 'Data de Vencimento', value: '18/12/2026' },
          ],
          tables: [
            {
              id: 'form:listaDeducao:0:deducao_tabela_recolhimentos',
              headers: ['Recolhedor', 'Base de Cálculo', 'Valor da Receita'],
              rows: [[{ text: '08378641000196' }, { text: '1.000,00' }, { text: '94,50' }]],
            },
          ],
          text: '',
        },
      ],
      predocs: [
        { id: 'form:lista_DPgtoOB:0:btnPredoc', sectionKey: 'dados-pagamento', row: 'CINTE', filled: true, status: 'captured', fields: [] },
        {
          id: 'form:listaDeducao:0:btnPredoc',
          sectionKey: 'deducoes',
          row: 'DDF055 6190',
          filled: true,
          status: 'captured',
          fields: [
            { id: 'form:dataApuracao', label: 'Data de Apuração', value: '03/11/2026' },
            { id: 'form:dataVencimentoPredoc', label: 'Data de Vencimento', value: '18/12/2026' },
            { id: 'form:codigoReceitaPredoc', label: 'Código de Receita', value: '6190' },
          ],
        },
      ],
    };

    expect(rules.priorBusinessDay20('03/11/2026')).toBe('18/12/2026');
    expect(rules.auditCaptureRecord(record, { inventory: realInventory })).toEqual([]);
  });

  it('alerta pre-docs vazios (pagamento e deducao), codigo/natureza fora do padrao, deducao divergente e datas divergentes', () => {
    const record = {
      sections: [
        {
          key: 'dados-basicos',
          status: 'captured',
          fields: [
            { id: 'form:credorDevedor', label: 'Código do Credor', value: '08378641000196' },
            { id: 'form:valor', label: 'Valor do Documento', value: '1.000,00' },
          ],
          tables: [
            {
              headers: ['Emitente', 'Data de Emissão', 'Número Doc. Origem', 'Valor'],
              rows: [[{ text: '08378641000196' }, { text: '10/10/2026' }, { text: '123' }, { text: '1.000,00' }]],
            },
          ],
          text: '',
        },
        {
          key: 'deducoes',
          status: 'captured',
          situation: 'DDF055',
          fields: [
            { id: 'form:listaDeducao:0:situacao', label: 'Situação', value: 'DDF055' },
            { id: 'form:listaDeducao:0:campoInscricaoA_deducao', label: 'Código de Recolhimento DARF', value: '6147' },
            { id: 'form:listaDeducao:0:campoInscricaoB_deducao', label: 'Natureza de Rendimento (1XXXX)', value: '17099' },
            { id: 'form:listaDeducao:0:inputValorDeducao', label: 'Valor do Item', value: '50,00' },
            { id: 'form:listaDeducao:0:dataPagamento', label: 'Data de Pagamento', value: '03/11/2026' },
            { id: 'form:listaDeducao:0:dataVencimento', label: 'Data de Vencimento', value: '20/12/2026' },
          ],
          tables: [
            {
              id: 'form:listaDeducao:0:deducao_tabela_recolhimentos',
              headers: ['Recolhedor', 'Base de Cálculo', 'Valor da Receita'],
              rows: [[{ text: '08378641000196' }, { text: '1.000,00' }, { text: '50,00' }]],
            },
          ],
          text: '',
        },
        {
          key: 'deducoes',
          status: 'captured',
          situation: 'DDF050',
          fields: [
            { id: 'form:listaDeducao:1:situacao', label: 'Situação', value: 'DDF050' },
            { id: 'form:listaDeducao:1:campoInscricaoA_deducao', label: 'Código de Recolhimento DARF', value: '1162' },
            { id: 'form:listaDeducao:1:dataPagamento', label: 'Data de Pagamento', value: '03/11/2026' },
            { id: 'form:listaDeducao:1:dataVencimento', label: 'Data de Vencimento', value: '19/11/2026' },
          ],
          tables: [],
          text: '',
        },
      ],
      predocs: [
        { id: 'form:lista_DPgtoOB:0:btnPredoc', sectionKey: 'dados-pagamento', row: 'CINTE 950,00', filled: false, status: 'missing' },
        { id: 'form:listaDeducao:2:btnPredoc', sectionKey: 'deducoes', row: 'DOB035', filled: false, status: 'missing' },
        {
          id: 'form:listaDeducao:0:btnPredoc',
          sectionKey: 'deducoes',
          row: 'DDF055 6147',
          filled: true,
          status: 'captured',
          fields: [
            { id: 'form:dataApuracao', label: 'Data de Apuração', value: '01/11/2026' },
            { id: 'form:dataVencimentoPredoc', label: 'Data de Vencimento', value: '18/12/2026' },
          ],
        },
        {
          id: 'form:listaDeducao:1:btnPredoc',
          sectionKey: 'deducoes',
          row: 'DDF050 1162',
          filled: true,
          status: 'captured',
          fields: [
            { id: 'form:dataApuracao', label: 'Data de Apuração', value: '01/10/2026' },
            { id: 'form:dataVencimentoPredoc', label: 'Data de Vencimento', value: '19/11/2026' },
          ],
        },
      ],
    };

    const alerts = rules.auditCaptureRecord(record, { inventory: realInventory });
    const messages = alerts.map((a) => a.message);
    expect(alerts.some((a) => a.category === 'predoc-missing' && /pagamento/i.test(a.message))).toBe(true);
    expect(alerts.some((a) => a.category === 'predoc-missing' && /dedução/i.test(a.message))).toBe(true);
    expect(alerts.some((a) => a.category === 'code-mismatch' && /6147.*6190/.test(a.message))).toBe(true);
    expect(alerts.some((a) => a.category === 'value-mismatch' && /50,00.*58,50/.test(a.message))).toBe(true);
    expect(alerts.some((a) => a.category === 'date-mismatch' && /apuração.*01\/11\/2026.*03\/11\/2026/i.test(a.message))).toBe(true);
    expect(alerts.some((a) => a.category === 'date-mismatch' && /vencimento.*20\/12\/2026.*18\/12\/2026/i.test(a.message))).toBe(true);
    expect(alerts.some((a) => a.category === 'date-mismatch' && /INSS.*01\/10\/2026.*10\/10\/2026/i.test(a.message))).toBe(true);
    expect(messages.length).toBeGreaterThanOrEqual(7);
  });

  it('isola fornecedores locais de Currais Novos de outros campi e aprende automaticamente padroes por campus no SIAFI', () => {
    // Outro campus (Mossoro 158365) nao herda fornecedor local de Currais Novos (158366).
    expect(rules.resolveSupplierDeduction(realInventory, '05.427.994/0001-40', '3.500,00', { campusUasg: '158365' })).toBeNull();
    // Mas concessionarias estaduais/nacionais (CAERN, COSERN e qualquer filial dos Correios) funcionam em qualquer campus.
    expect(rules.resolveSupplierDeduction(realInventory, '08.334.385/0001-35', '725,38', { campusUasg: '158365' })?.basePlain).toBe('760,75');
    expect(rules.resolveSupplierDeduction(realInventory, '08.324.196/0001-81', '1.000,00', { campusUasg: '158365' })?.codesOnly).toBe(true);
    expect(rules.resolveSupplierDeduction(realInventory, '34.028.316/9999-00', '100,00', { campusUasg: '158365' })?.mode).toBe('split');

    // Captura limpa em Mossoro (158365) ensina o fornecedor local somente para 158365.
    const cleanMossoroRecord = {
      document: { ug: '158365' },
      sections: [
        {
          key: 'dados-basicos',
          status: 'captured',
          fields: [
            { id: 'form:ugPagadora', label: 'UG Pagadora', value: '158365' },
            { id: 'form:credorDevedor', label: 'Código do Credor', value: '11222333000181' },
            { id: 'form:nomeCredor', label: 'Nome do Credor', value: 'EMPRESA MOSSORO LTDA' },
            { id: 'form:valor', label: 'Valor do Documento', value: '2.000,00' },
          ],
          tables: [],
          text: '',
        },
        {
          key: 'deducoes',
          status: 'captured',
          situation: 'DDF055',
          fields: [
            { id: 'form:listaDeducao:0:situacao', label: 'Situação', value: 'DDF055' },
            { id: 'form:listaDeducao:0:campoInscricaoA_deducao', label: 'Código de Recolhimento DARF', value: '6190' },
            { id: 'form:listaDeducao:0:campoInscricaoB_deducao', label: 'Natureza de Rendimento (1XXXX)', value: '17099' },
            { id: 'form:listaDeducao:0:inputValorDeducao', label: 'Valor do Item', value: '189,00' },
          ],
          tables: [
            { headers: ['Recolhedor', 'Base de Cálculo', 'Valor da Receita'], rows: [[{ text: '11222333000181' }, { text: '2.000,00' }, { text: '189,00' }]] },
          ],
          text: '',
        },
      ],
      predocs: [],
    };
    const alerts = rules.auditCaptureRecord(cleanMossoroRecord, { inventory: realInventory, campusUasg: '158365' });
    expect(alerts).toEqual([]);
    const observation = rules.extractLearnedObservationsFromRecord(cleanMossoroRecord, alerts, '158365');
    expect(observation).not.toBeNull();
    const learnedStore = rules.mergeLearnedPatternStore(null, observation);

    const resolvedMossoro = rules.resolveSupplierDeduction(realInventory, '11.222.333/0001-81', '1.000,00', { campusUasg: '158365', learnedStore });
    expect(resolvedMossoro?.mode).toBe('single');
    expect(resolvedMossoro?.items[0]).toMatchObject({ code: '6190', nature: '17099', amountPlain: '94,50' });
    // Nao vaza para outro campus (Caico 158370).
    expect(rules.resolveSupplierDeduction(realInventory, '11.222.333/0001-81', '1.000,00', { campusUasg: '158370', learnedStore })).toBeNull();

    // Captura com erro critico de codigo/calculo nao e aprendida.
    expect(rules.extractLearnedObservationsFromRecord(cleanMossoroRecord, [{ severity: 'error', category: 'code-mismatch', message: 'erro' }], '158365')).toBeNull();
  });
});
