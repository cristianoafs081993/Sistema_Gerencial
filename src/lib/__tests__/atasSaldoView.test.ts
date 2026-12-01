// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  buildItensSaldoExportRows,
  diasParaVencerDe,
  formatTempoDecorrido,
  formatVencimento,
  getItensSaldoExportFileName,
  getSaldoTone,
  getVigenciaTone,
  papelDaUnidade,
} from '@/lib/atasSaldoView';
import type { AtaItemSaldoRow } from '@/services/atasRegistroPrecos';

const row: AtaItemSaldoRow = {
  linhaKey: 'l1',
  itemKey: 'i1',
  ataKey: '158366-00002/2026',
  numeroAta: '00002/2026',
  numeroCompra: '90003',
  anoCompra: 2026,
  unidadeGerenciadoraCodigo: '158366',
  unidadeGerenciadoraNome: 'CAMPUS CURRAIS NOVOS',
  objeto: 'Botijoes',
  dataVigenciaInicial: '2026-06-03T00:00:00.000Z',
  dataVigenciaFinal: '2027-06-03T00:00:00.000Z',
  diasParaVencer: 184,
  vigente: true,
  linkAtaPncp: null,
  linkCompraPncp: null,
  numeroItem: '00001',
  codigoItem: '461517',
  tipoItem: 'Material',
  descricaoItem: 'BOTIJAO 13 KG',
  fornecedorNome: 'ZONA OESTE',
  fornecedorNi: '55806684000105',
  valorUnitario: 124.8,
  quantidadeHomologada: 40,
  maximoAdesao: 80,
  unidadeCodigo: '158366',
  unidadeNome: 'CURRAIS NOVOS',
  tipoUnidade: 'GERENCIADORA',
  quantidadeRegistrada: 40,
  saldoEmpenho: 6,
  saldoAdesoes: 60,
  aceitaAdesao: true,
  percentualSaldo: 0.15,
  valorSaldo: 748.8,
};

describe('atasSaldoView', () => {
  it('classifica vencimento em critico (30d), atencao (90d), ok e vencida', () => {
    expect(getVigenciaTone(10)).toBe('critical');
    expect(getVigenciaTone(30)).toBe('critical');
    expect(getVigenciaTone(31)).toBe('warning');
    expect(getVigenciaTone(90)).toBe('warning');
    expect(getVigenciaTone(91)).toBe('ok');
    expect(getVigenciaTone(-1)).toBe('expired');
    expect(getVigenciaTone(null)).toBe('unknown');
  });

  it('descreve o vencimento em linguagem simples', () => {
    expect(formatVencimento(0)).toBe('Vence hoje');
    expect(formatVencimento(1)).toBe('Vence amanhã');
    expect(formatVencimento(45)).toBe('Vence em 45 dias');
    expect(formatVencimento(-3)).toBe('Vencida há 3 dia(s)');
  });

  it('calcula dias para vencer em UTC', () => {
    expect(diasParaVencerDe('2026-12-12', new Date('2026-12-01T23:00:00Z'))).toBe(11);
    expect(diasParaVencerDe(null)).toBeNull();
  });

  it('marca saldo baixo abaixo de 20% e saldo zerado', () => {
    expect(getSaldoTone(row)).toBe('low');
    expect(getSaldoTone({ saldoEmpenho: 0, percentualSaldo: 0 })).toBe('empty');
    expect(getSaldoTone({ saldoEmpenho: 30, percentualSaldo: 0.75 })).toBe('ok');
    expect(getSaldoTone({ saldoEmpenho: null, percentualSaldo: null })).toBe('unknown');
  });

  it('mostra ha quanto tempo os dados foram atualizados', () => {
    const now = new Date('2026-12-01T12:00:00Z');
    expect(formatTempoDecorrido('2026-12-01T11:30:00Z', now)).toBe('há 30 min');
    expect(formatTempoDecorrido('2026-12-01T09:00:00Z', now)).toBe('há 3 horas');
    expect(formatTempoDecorrido('2026-11-28T12:00:00Z', now)).toBe('há 3 dias');
    expect(formatTempoDecorrido(null, now)).toBeNull();
  });

  it('traduz o papel da unidade na ata', () => {
    expect(papelDaUnidade('GERENCIADORA')).toBe('Gerenciador');
    expect(papelDaUnidade('PARTICIPANTE')).toBe('Participante');
    expect(papelDaUnidade(null)).toBe('-');
  });

  it('exporta saldo do campus com quantidade e valor', () => {
    const [exported] = buildItensSaldoExportRows([row], 'campus');
    expect(exported).toMatchObject({
      Ata: '00002/2026',
      Compra: '90003/2026',
      'Código CATMAT/CATSER': '461517',
      Papel: 'Gerenciador',
      'Qtd. registrada': 40,
      'Saldo (qtd.)': 6,
      'Saldo (R$)': 748.8,
    });
    expect(buildItensSaldoExportRows([row], 'ifrn')[0]).toMatchObject({ 'Máximo para adesão': 80 });
    expect(getItensSaldoExportFileName('campus', '158366', new Date('2026-12-01T00:00:00Z'))).toBe('atas-saldo-158366-2026-12-01.xlsx');
  });
});

describe('valorEmpenhadoDe', () => {
  it('calcula o empenhado do campus pelo saldo oficial da ARP', async () => {
    const { valorEmpenhadoDe } = await import('@/lib/atasSaldoView');
    expect(valorEmpenhadoDe({ quantidadeRegistrada: 40, saldoEmpenho: 25, valorUnitario: 124.8 })).toBeCloseTo(1872);
    expect(valorEmpenhadoDe({ quantidadeRegistrada: 40, saldoEmpenho: null, valorUnitario: 124.8 })).toBeNull();
  });
});
