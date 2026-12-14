import { describe, expect, it } from 'vitest';
import {
  buildAuditoriaCelulaSaldo,
  buildSaldoADescentralizar,
  codigoPlanoInterno,
  faltaDescentralizar,
  grupoPelaNatureza,
  grupoPelaOrigemSuap,
} from '../saldoADescentralizar';

const UNIDADE: Record<string, string> = { '158366': '19', '158371': '13', '158155': '5' };

const atividade = (campus: string, origem: string, raw: string | null, valor: number, unit = UNIDADE[campus]) => ({
  campus_uasg: campus,
  suap_unit_code: unit,
  sync_source: 'suap_plan_8',
  sync_active: true,
  valor_total: valor,
  origem_recurso: origem,
  origem_recurso_raw: raw,
});

describe('saldoADescentralizar', () => {
  it('lê o GND do fim da origem do SUAP e da natureza da nota de crédito', () => {
    expect(grupoPelaOrigemSuap('AD.20RL.231796.3')).toBe('custeio');
    expect(grupoPelaOrigemSuap('GE.20RG.261948.4')).toBe('capital');
    expect(grupoPelaOrigemSuap('231796')).toBeNull();
    expect(grupoPelaNatureza('339030')).toBe('custeio');
    expect(grupoPelaNatureza('449052')).toBe('capital');
  });

  it('subtrai o descentralizado do planejado por campus e PTRES, separando custeio e capital', () => {
    const campi = buildSaldoADescentralizar({
      atividades: [
        atividade('158366', '231796', 'AD.20RL.231796.3', 800),
        atividade('158366', '231796', 'AD.20RL.231796.4', 200),
        atividade('158366', '261941', 'AE.21IV.261941.3', 500),
        atividade('158371', '231796', 'AD.20RL.231796.3', 300),
      ],
      descentralizacoes: [
        { campus_uasg: '158366', dimensao: '', origem_recurso: '231796', natureza_despesa: '339039', plano_interno: null, descricao: null, valor: 300 },
        { campus_uasg: '158366', dimensao: '', origem_recurso: '231796', natureza_despesa: '449052', plano_interno: null, descricao: null, valor: 100 },
      ],
    });

    const currais = campi.find((campus) => campus.campusUasg === '158366')!;
    expect(currais.semDescentralizacao).toBe(false);
    const celula = currais.celulas.find((item) => item.ptres === '231796')!;
    expect(faltaDescentralizar(celula, 'total')).toBe(600);
    expect(faltaDescentralizar(celula, 'custeio')).toBe(500);
    expect(faltaDescentralizar(celula, 'capital')).toBe(100);
    expect(faltaDescentralizar(currais.celulas.find((item) => item.ptres === '261941')!, 'total')).toBe(500);

    const apodi = campi.find((campus) => campus.campusUasg === '158371')!;
    expect(apodi.semDescentralizacao).toBe(true);
    expect(faltaDescentralizar(apodi.celulas[0], 'custeio')).toBe(300);
  });

  it('usa o saldo da conta quando importado, repartindo pelo peso das notas', () => {
    const [campus] = buildSaldoADescentralizar({
      atividades: [atividade('158366', '231796', 'AD.20RL.231796.3', 1000)],
      descentralizacoes: [
        { campus_uasg: '158366', dimensao: '', origem_recurso: '231796', natureza_despesa: '339039', plano_interno: null, descricao: null, valor: 100 },
      ],
      contaSaldos: [{ campus_uasg: '158366', ptres: '231796', valor: 400 }],
    });
    expect(campus.celulas[0].descentralizado).toEqual({ total: 400, custeio: 400, capital: 0 });
    expect(faltaDescentralizar(campus.celulas[0], 'total')).toBe(600);
  });

  it('deixa de fora a Reitoria, a folha da DIGPE e o PTRES 230446', () => {
    const campi = buildSaldoADescentralizar({
      atividades: [
        atividade('158155', '231796', 'AD.20RL.231796.3', 999),
        atividade('158155', '171158', 'GP.0000.171158.1', 999, '6'),
        atividade('158366', '230446', 'XX.0000.230446.3', 50),
        atividade('158366', '231796', 'AD.20RL.231796.3', 10),
      ],
    });
    expect(campi.map((campus) => campus.campusUasg)).toEqual(['158366']);
    expect(campi[0].celulas.map((celula) => celula.ptres)).toEqual(['231796']);
  });

  it('não abre coluna para PTRES descentralizado fora do plano do campus (TED)', () => {
    const [campus] = buildSaldoADescentralizar({
      atividades: [atividade('158366', '231796', 'AD.20RL.231796.3', 1000)],
      descentralizacoes: [
        { campus_uasg: '158366', dimensao: '', origem_recurso: '231796', natureza_despesa: '339039', plano_interno: null, descricao: null, valor: 400 },
        { campus_uasg: '158366', dimensao: '', origem_recurso: '229503', natureza_despesa: '339039', plano_interno: null, descricao: null, valor: 12000 },
      ],
      contaSaldos: [{ campus_uasg: '158366', ptres: '229503', valor: 12000 }],
    });
    expect(campus.celulas.map((celula) => celula.ptres)).toEqual(['231796']);
    expect(faltaDescentralizar(campus.celulas[0], 'total')).toBe(600);
  });

  it('extrai o código do plano interno como no banco', () => {
    expect(codigoPlanoInterno('L20RLP01ADN - Manutenção - Ação 20RL.231796.3')).toBe('L20RLP01ADN');
    expect(codigoPlanoInterno('  L21IVP23AEN  ')).toBe('L21IVP23AEN');
    expect(codigoPlanoInterno('')).toBe('Sem PI');
    expect(codigoPlanoInterno(null)).toBe('Sem PI');
  });

  it('monta a auditoria da célula com saldo SUAP, fonte da conta, período das NCs e filtros', () => {
    const auditoria = buildAuditoriaCelulaSaldo({
      alvo: { campusUasg: '158882', ptres: '231796', grupo: 'total' },
      atividades: [
        {
          id: 'a1',
          campus_uasg: '158882',
          suap_unit_code: '29',
          sync_source: 'suap_plan_8',
          sync_active: true,
          atividade: 'Manutenção predial',
          origem_recurso: '231796',
          origem_recurso_raw: 'AD.20RL.231796.3',
          plano_interno: 'L20RLP01ADN - Manutenção',
          valor_total: 1000,
          saldo_disponivel: 120,
          updated_at: '2026-12-11T15:27:59Z',
        },
        {
          id: 'a2',
          campus_uasg: '158882',
          suap_unit_code: '29',
          sync_source: 'suap_plan_8',
          sync_active: true,
          atividade: 'Equipamentos de TI',
          origem_recurso: '231796',
          origem_recurso_raw: 'AD.20RL.231796.4',
          plano_interno: 'L20RLP60ADN - Investimento',
          valor_total: 500,
          saldo_disponivel: 50,
          updated_at: '2026-12-14T10:00:00Z',
        },
        {
          id: 'a-inativa',
          campus_uasg: '158882',
          suap_unit_code: '29',
          sync_source: 'suap_plan_8',
          sync_active: false,
          atividade: 'Arquivada',
          origem_recurso: '231796',
          origem_recurso_raw: 'AD.20RL.231796.3',
          plano_interno: 'L20RLP01ADN',
          valor_total: 9999,
          saldo_disponivel: 9999,
        },
      ],
      descentralizacoes: [
        {
          id: 'n1',
          campus_uasg: '158882',
          origem_recurso: '231796',
          plano_interno: 'L20RLP01ADN',
          natureza_despesa: '339039',
          data_emissao: '2026-05-06',
          descricao: 'Descentralização inicial',
          valor: 800,
        },
        {
          id: 'n2',
          campus_uasg: '158882',
          origem_recurso: '231796',
          plano_interno: 'L20RLP60ADN',
          natureza_despesa: '449052',
          data_emissao: '2026-12-02',
          descricao: 'AJUSTE',
          valor: -50,
        },
      ],
      contaSaldos: [
        { campus_uasg: '158882', ptres: '231796', valor: 860, updated_at: '2026-12-11T10:52:02Z' },
      ],
    });

    expect(auditoria.planejadoTotal).toBe(1500);
    expect(auditoria.saldoDisponivelSuap).toBe(170);
    expect(auditoria.atividadesCount).toBe(2);
    expect(auditoria.ultimaAtualizacaoSuap).toBe('2026-12-14T10:00:00Z');
    expect(auditoria.fonteDescentralizado).toBe('conta');
    expect(auditoria.valorContaSaldo).toBe(860);
    expect(auditoria.atualizacaoContaSaldo).toBe('2026-12-11T10:52:02Z');
    expect(auditoria.somaNotas).toBe(750);
    expect(auditoria.primeiraNotaData).toBe('2026-05-06');
    expect(auditoria.ultimaNotaData).toBe('2026-12-02');
    expect(auditoria.atividades.map((item) => item.id)).toEqual(['a1', 'a2']);
    expect(auditoria.notas.map((item) => item.id)).toEqual(['n2', 'n1']);

    const somentePi = buildAuditoriaCelulaSaldo({
      alvo: { campusUasg: '158882', ptres: '231796', planoInterno: 'L20RLP60ADN', grupo: 'capital' },
      atividades: [
        {
          id: 'a1',
          campus_uasg: '158882',
          suap_unit_code: '29',
          sync_source: 'suap_plan_8',
          sync_active: true,
          atividade: 'Manutenção predial',
          origem_recurso: '231796',
          origem_recurso_raw: 'AD.20RL.231796.3',
          plano_interno: 'L20RLP01ADN',
          valor_total: 1000,
          saldo_disponivel: 120,
        },
        {
          id: 'a2',
          campus_uasg: '158882',
          suap_unit_code: '29',
          sync_source: 'suap_plan_8',
          sync_active: true,
          atividade: 'Equipamentos de TI',
          origem_recurso: '231796',
          origem_recurso_raw: 'AD.20RL.231796.4',
          plano_interno: 'L20RLP60ADN - Investimento',
          valor_total: 500,
          saldo_disponivel: 50,
        },
      ],
      descentralizacoes: [
        { id: 'n1', campus_uasg: '158882', origem_recurso: '231796', plano_interno: 'L20RLP01ADN', natureza_despesa: '339039', data_emissao: '2026-05-06', descricao: 'Custeio', valor: 800 },
        { id: 'n2', campus_uasg: '158882', origem_recurso: '231796', plano_interno: 'L20RLP60ADN', natureza_despesa: '449052', data_emissao: '2026-12-02', descricao: 'AJUSTE', valor: -50 },
      ],
    });

    expect(somentePi.fonteDescentralizado).toBe('notas');
    expect(somentePi.atividades.map((item) => item.id)).toEqual(['a2']);
    expect(somentePi.notas.map((item) => item.id)).toEqual(['n2']);
  });

  it('na auditoria do total do campus exclui 230446, TED fora do plano e unidades irmãs da mesma UG', () => {
    const auditoria = buildAuditoriaCelulaSaldo({
      alvo: { campusUasg: '158366', grupo: 'total' },
      atividades: [
        {
          id: 'cn',
          campus_uasg: '158366',
          suap_unit_code: '19',
          sync_source: 'suap_plan_8',
          sync_active: true,
          atividade: 'Currais Novos',
          origem_recurso: '231796',
          origem_recurso_raw: 'AD.20RL.231796.3',
          plano_interno: 'L20RLP01ADN',
          valor_total: 1000,
          saldo_disponivel: 0,
        },
        {
          id: 'juc',
          campus_uasg: '158366',
          suap_unit_code: '25',
          sync_source: 'suap_plan_8',
          sync_active: true,
          atividade: 'Jucurutu',
          origem_recurso: '231796',
          origem_recurso_raw: 'AD.20RL.231796.3',
          plano_interno: 'L20RLP01ADN',
          valor_total: 5000,
          saldo_disponivel: 5000,
        },
      ],
      descentralizacoes: [
        { id: 'n-ok', campus_uasg: '158366', origem_recurso: '231796', plano_interno: 'L20RLP01ADN', natureza_despesa: '339039', data_emissao: '2026-01-09', descricao: 'OK', valor: 1000 },
        { id: 'n-pnae', campus_uasg: '158366', origem_recurso: '230446', plano_interno: 'CFF53M9601N', natureza_despesa: '339032', data_emissao: '2026-02-01', descricao: 'PNAE', valor: 500 },
        { id: 'n-ted', campus_uasg: '158366', origem_recurso: '229503', plano_interno: 'TED', natureza_despesa: '339039', data_emissao: '2026-03-01', descricao: 'TED', valor: 9000 },
      ],
      contaSaldos: [
        { campus_uasg: '158366', ptres: '231796', valor: 1000 },
        { campus_uasg: '158366', ptres: '230446', valor: 500 },
        { campus_uasg: '158366', ptres: '229503', valor: 9000 },
      ],
    });

    expect(auditoria.planejadoTotal).toBe(1000);
    expect(auditoria.valorContaSaldo).toBe(1000);
    expect(auditoria.notas.map((item) => item.id)).toEqual(['n-ok']);
    expect(auditoria.contas.map((item) => item.ptres)).toEqual(['231796']);
  });
});

