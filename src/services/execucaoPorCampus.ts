import { supabase } from '@/lib/supabase';
import { fetchAllSupabasePages } from '@/lib/supabasePagination';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { ALL_SUAP_PLAN_UNITS } from '@/lib/suapPlanUnits';
import { isReitoriaUasg, scopeEmpenhosToCampus } from '@/lib/reitoriaProadScope';
import { filterAtividadeRowsForRead } from '@/services/atividades';
import {
  getOrigensDePessoal,
  getOrigensDoPlano,
  isAtividadeDePessoal,
  isEmpenhoDePessoal,
  isOrigemRecursoIgnoradaNoEmpenhado,
  splitEmpenhosPorPlano,
} from '@/utils/empenhosForaDoPlano';

export type AtividadeExecucaoRow = {
  campus_uasg: string | null;
  suap_unit_code: string | null;
  sync_source: string | null;
  sync_active: boolean | null;
  valor_total: number | string | null;
  origem_recurso: string | null;
};

export type EmpenhoExecucaoRow = {
  campus_uasg: string | null;
  valor: number | string | null;
  valor_liquidado: number | string | null;
  valor_liquidado_oficial: number | string | null;
  origem_recurso: string | null;
  natureza_despesa: string | null;
  plano_interno: string | null;
  status: string | null;
};

export type ExecucaoCampus = {
  campusUasg: string;
  nome: string;
  planejado: number;
  empenhado: number;
  liquidado: number;
  /** Empenhado sobre o planejado (0–100+). `null` quando o campus não tem plano. */
  percentualEmpenhado: number | null;
  /** Liquidado sobre o empenhado (0–100). `null` quando não há empenho. */
  percentualLiquidado: number | null;
};

const ATIVIDADES_SELECT = 'campus_uasg,suap_unit_code,sync_source,sync_active,valor_total,origem_recurso';
const EMPENHOS_SELECT = 'campus_uasg,valor,valor_liquidado,valor_liquidado_oficial,origem_recurso,natureza_despesa,plano_interno,status';

const toNumber = (value: number | string | null | undefined) => Number(value ?? 0) || 0;

export function nomeCampusExecucao(campusUasg: string) {
  if (isReitoriaUasg(campusUasg)) return 'PROAD (Reitoria)';
  return IFRN_CAMPUSES.find((campus) => campus.codigo === campusUasg)?.nome ?? campusUasg;
}

/**
 * Mesmas regras do card "Empenhado x Planejado" de cada campus: plano consolidado da UG
 * (na Reitoria, só a PROAD), sem folha/benefícios, sem NE cancelada, sem PTRES fora do plano
 * (TED) e sem a origem 230446. O liquidado usa a coluna oficial do SIAFI quando existe.
 */
export function buildExecucaoPorCampus(
  atividadesRows: AtividadeExecucaoRow[],
  empenhosRows: EmpenhoExecucaoRow[],
): ExecucaoCampus[] {
  const atividadesPorCampus = new Map<string, { origemRecurso: string; suapUnitCode?: string; valorTotal: number }[]>();
  filterAtividadeRowsForRead(atividadesRows, ALL_SUAP_PLAN_UNITS).forEach((row) => {
    const campus = row.campus_uasg ?? '';
    if (!campus) return;
    const list = atividadesPorCampus.get(campus) ?? [];
    list.push({
      origemRecurso: row.origem_recurso ?? '',
      suapUnitCode: row.suap_unit_code ?? undefined,
      valorTotal: toNumber(row.valor_total),
    });
    atividadesPorCampus.set(campus, list);
  });

  const empenhosPorCampus = new Map<string, EmpenhoExecucaoRow[]>();
  empenhosRows.forEach((row) => {
    const campus = row.campus_uasg ?? '';
    if (!campus || row.status === 'cancelado') return;
    if (isOrigemRecursoIgnoradaNoEmpenhado(row.origem_recurso)) return;
    const list = empenhosPorCampus.get(campus) ?? [];
    list.push(row);
    empenhosPorCampus.set(campus, list);
  });

  return IFRN_CAMPUSES.map(({ codigo }) => {
    const atividades = atividadesPorCampus.get(codigo) ?? [];
    const origensDePessoal = getOrigensDePessoal(atividades);
    const planejado = atividades
      .filter((atividade) => !isAtividadeDePessoal(atividade, origensDePessoal))
      .reduce((sum, atividade) => sum + atividade.valorTotal, 0);

    const empenhos = scopeEmpenhosToCampus(
      (empenhosPorCampus.get(codigo) ?? []).map((row) => ({
        origemRecurso: row.origem_recurso ?? '',
        naturezaDespesa: row.natureza_despesa ?? '',
        planoInterno: row.plano_interno ?? '',
        valor: toNumber(row.valor),
        liquidado: row.valor_liquidado_oficial != null ? toNumber(row.valor_liquidado_oficial) : toNumber(row.valor_liquidado),
      })),
      codigo,
    );
    const { noPlano } = splitEmpenhosPorPlano(empenhos, getOrigensDoPlano(atividades));
    const paraSoma = noPlano.filter((empenho) => !isEmpenhoDePessoal(empenho, origensDePessoal));
    const empenhado = paraSoma.reduce((sum, empenho) => sum + empenho.valor, 0);
    const liquidado = paraSoma.reduce((sum, empenho) => sum + empenho.liquidado, 0);

    return {
      campusUasg: codigo,
      nome: nomeCampusExecucao(codigo),
      planejado,
      empenhado,
      liquidado,
      percentualEmpenhado: planejado > 0 ? (empenhado / planejado) * 100 : null,
      percentualLiquidado: empenhado > 0 ? (liquidado / empenhado) * 100 : null,
    };
  }).filter((item) => item.planejado > 0 || item.empenhado > 0);
}

export const execucaoPorCampusService = {
  async getAll(): Promise<ExecucaoCampus[]> {
    const [atividades, empenhos] = await Promise.all([
      fetchAllSupabasePages<AtividadeExecucaoRow>((from, to) => supabase
        .from('atividades')
        .select(ATIVIDADES_SELECT)
        .order('id', { ascending: true })
        .range(from, to)),
      fetchAllSupabasePages<EmpenhoExecucaoRow>((from, to) => supabase
        .from('empenhos')
        .select(EMPENHOS_SELECT)
        .eq('tipo', 'exercicio')
        .order('id', { ascending: true })
        .range(from, to)),
    ]);
    if (atividades.error) throw atividades.error;
    if (empenhos.error) throw empenhos.error;
    return buildExecucaoPorCampus(atividades.data, empenhos.data);
  },
};
