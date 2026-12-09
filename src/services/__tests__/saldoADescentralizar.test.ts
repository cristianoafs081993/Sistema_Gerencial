import { describe, expect, it } from 'vitest';
import {
  buildSaldoADescentralizar,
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
});

