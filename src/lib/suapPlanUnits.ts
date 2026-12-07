export type SuapPlanUnitKind = 'campus' | 'systemic';

export type SuapPlanUnit = {
  value: string;
  code: string;
  label: string;
  parentUasg: string;
  kind: SuapPlanUnitKind;
};

const SYSTEMIC_CODES = new Set([
  'AUDGE', 'CONTROL/RE', 'CORREG/RE', 'GABIN/RE', 'OUV/RE', 'PROAD/RE', 'PRODES/RE',
  'PROEN/RE', 'PROEX/RE', 'PROJU/RE', 'PROPI/RE', 'SECOL', 'DIAE/RE', 'DICI/RE',
  'DIGPE/RE', 'DINFRA/RE', 'DINT/RE', 'DITIC/RE',
]);

// [unidade SUAP, sigla, nome, UG emitente das NEs]. Campi com UG própria no SIAFI precisam apontar para ela;
// do contrário o planejado fica num UASG e o empenhado em outro.
const UNIT_DEFINITIONS: Array<[string, string, string, string]> = [
  ['38', 'AUDGE', 'Auditoria Geral', '158155'],
  ['39', 'CONTROL/RE', 'Controladoria', '158155'],
  ['40', 'CORREG/RE', 'Corregedoria', '158155'],
  ['13', 'DG/AP', 'Apodi', '158371'],
  ['14', 'DG/CA', 'Caicó', '158370'],
  ['18', 'DG/CANG', 'Canguaretama', '154839'],
  ['30', 'DG/CH', 'Natal - Cidade Alta', '152711'],
  ['17', 'DG/CM', 'Ceará-Mirim', '154838'],
  ['19', 'DG/CN', 'Currais Novos', '158366'],
  ['33', 'DG/CNAT', 'Natal - Central', '158369'],
  ['36', 'DG/CTM', 'Polo de Inovação Currais Novos', '158366'],
  ['20', 'DG/IP', 'Ipanguaçu', '158367'],
  ['24', 'DG/JC', 'João Câmara', '158373'],
  ['25', 'DG/JUC', 'Jucurutu', '158366'],
  ['21', 'DG/LAJ', 'Lajes', '158887'],
  ['15', 'DG/MC', 'Mossoró', '158365'],
  ['23', 'DG/MO', 'Macau', '158375'],
  ['31', 'DG/NC', 'Nova Cruz', '152757'],
  ['29', 'DG/PAAS', 'Parelhas', '158882'],
  ['28', 'DG/PAR', 'Parnamirim', '152756'],
  ['16', 'DG/PF', 'Pau dos Ferros', '158374'],
  ['27', 'DG/SC', 'Santa Cruz', '158372'],
  ['26', 'DG/SGA', 'São Gonçalo do Amarante', '154582'],
  ['42', 'DG/SM', 'São Miguel', '158897'],
  ['22', 'DG/SPP', 'São Paulo do Potengi', '154840'],
  ['43', 'DG/TOU', 'Touros', '158896'],
  ['44', 'DG/UMZ', 'Umarizal', '158898'],
  ['12', 'DG/ZL', 'Natal - Zona Leste', '158155'],
  ['32', 'DG/ZN', 'Natal - Zona Norte', '158368'],
  ['34', 'GABIN/RE', 'Gabinete da Reitoria', '158155'],
  ['37', 'OUV/RE', 'Ouvidoria', '158155'],
  ['41', 'PROJU/RE', 'Procuradoria Jurídica', '158155'],
  ['7', 'DIAE/RE', 'Diretoria de Assuntos Estudantis', '158155'],
  ['9', 'DICI/RE', 'Diretoria de Comunicação Institucional', '158155'],
  ['6', 'DIGPE/RE', 'Diretoria de Gestão de Pessoas', '158155'],
  ['11', 'DINFRA/RE', 'Diretoria de Infraestrutura', '158155'],
  ['10', 'DINT/RE', 'Diretoria de Gestão de Tecnologia da Informação', '158155'],
  ['8', 'DITIC/RE', 'Diretoria de Tecnologia da Informação e Comunicação', '158155'],
  ['5', 'PROAD/RE', 'Pró-Reitoria de Administração', '158155'],
  ['4', 'PRODES/RE', 'Pró-Reitoria de Desenvolvimento Institucional', '158155'],
  ['2', 'PROEN/RE', 'Pró-Reitoria de Ensino', '158155'],
  ['3', 'PROEX/RE', 'Pró-Reitoria de Extensão', '158155'],
  ['1', 'PROPI/RE', 'Pró-Reitoria de Pesquisa, Pós-Graduação e Inovação', '158155'],
  ['35', 'SECOL', 'Secretaria de Colégios', '158155'],
];

export const DEFAULT_SUAP_PLAN_UNIT = '19';

export const REITORIA_UASG = '158155';
/** Pró-Reitoria de Administração: na Reitoria o SIAGES cobre só o plano dela. */
export const PROAD_SUAP_UNIT = '5';

/**
 * UGs em que o SIAGES cobre uma única unidade SUAP, e não o plano consolidado da UG.
 * A Reitoria planeja folha (DIGPE), ensino, extensão etc. na mesma UG, mas o escopo do projeto é a PROAD.
 */
const SCOPED_PLAN_UNIT_BY_UASG: Record<string, string> = {
  [REITORIA_UASG]: PROAD_SUAP_UNIT,
};

/**
 * Lê o planejamento consolidado da UG: a unidade principal do campus mais as unidades sistêmicas
 * (pró-reitorias, diretorias) que empenham por ela. A Reitoria (158155) é a exceção: o SIAGES cobre só
 * a PROAD, e os empenhos dela são recortados pelo Plano Interno (ver reitoriaProadScope). Campi que só compartilham o UASG-pai
 * (Jucurutu e Polo de Inovação em 158366) têm plano próprio e não entram no planejado de Currais Novos.
 */
export const ALL_SUAP_PLAN_UNITS = 'all';

export const SUAP_PLAN_UNITS: SuapPlanUnit[] = UNIT_DEFINITIONS
  .map(([value, code, label, parentUasg]) => ({
    value,
    code,
    label,
    parentUasg,
    kind: SYSTEMIC_CODES.has(code) ? 'systemic' : 'campus',
  }))
  .sort((left, right) => Number(left.value) - Number(right.value));

const SUAP_PLAN_UNIT_BY_VALUE = new Map(SUAP_PLAN_UNITS.map((unit) => [unit.value, unit]));

export function getSuapPlanUnit(value: string | number | null | undefined): SuapPlanUnit | null {
  return SUAP_PLAN_UNIT_BY_VALUE.get(String(value ?? '')) ?? null;
}

export function getSuapPlanUnitForCampus(campusUasg: string | null | undefined): SuapPlanUnit {
  const scoped = getSuapPlanUnit(SCOPED_PLAN_UNIT_BY_UASG[campusUasg ?? '']);
  if (scoped) return scoped;
  return SUAP_PLAN_UNITS.find((unit) => unit.parentUasg === campusUasg && unit.kind === 'campus')
    ?? getSuapPlanUnit(DEFAULT_SUAP_PLAN_UNIT)!;
}

export function buildSuapPlanSourceUrl(unitValue: string | number = DEFAULT_SUAP_PLAN_UNIT): string {
  const unit = getSuapPlanUnit(unitValue);
  if (!unit) throw new Error(`Unidade SUAP inválida: ${unitValue}.`);
  if (unit.value === DEFAULT_SUAP_PLAN_UNIT) return 'https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/';
  return `https://suap.ifrn.edu.br/plan_estrategico/plano_concluido/8/?unidade_gestora=${encodeURIComponent(unit.value)}`;
}

export function parseSuapPlanUnitFromSourceUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'suap.ifrn.edu.br') return null;
    if (!/^\/plan_estrategico\/plano_concluido\/8\/?$/.test(url.pathname) || url.hash) return null;

    const entries = [...url.searchParams.entries()];
    if (entries.length === 0) return DEFAULT_SUAP_PLAN_UNIT;
    if (entries.length !== 1 || entries[0][0] !== 'unidade_gestora') return null;
    return getSuapPlanUnit(entries[0][1])?.value ?? null;
  } catch {
    return null;
  }
}

/** Unidades SUAP cujo planejamento é gravado na UG informada. */
export function getSuapPlanUnitsForCampus(campusUasg: string | null | undefined): SuapPlanUnit[] {
  return SUAP_PLAN_UNITS.filter((unit) => unit.parentUasg === campusUasg);
}

/** Unidades SUAP somadas no planejado consolidado da UG (ver ALL_SUAP_PLAN_UNITS). */
export function getConsolidatedSuapPlanUnitsForCampus(campusUasg: string | null | undefined): SuapPlanUnit[] {
  const scoped = getSuapPlanUnit(SCOPED_PLAN_UNIT_BY_UASG[campusUasg ?? '']);
  if (scoped) return [scoped];
  const units = getSuapPlanUnitsForCampus(campusUasg);
  const primary = units.find((unit) => unit.kind === 'campus');
  return units.filter((unit) => unit.kind === 'systemic' || unit.value === primary?.value);
}
