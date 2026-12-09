import { supabase } from '@/lib/supabase';
import { fetchAllSupabasePages } from '@/lib/supabasePagination';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { ALL_SUAP_PLAN_UNITS } from '@/lib/suapPlanUnits';
import { isReitoriaUasg, scopeEmpenhosToCampus } from '@/lib/reitoriaProadScope';
import { filterAtividadeRowsForRead } from '@/services/atividades';
import { normalizeEmpenhoNumero } from '@/services/transparencia';
import type { ContaDescentralizacaoSaldo, Descentralizacao } from '@/types';
import {
  buildDescentralizacaoSummaryRows,
  getFilteredDescentralizacaoSummaryTotal,
} from '@/utils/descentralizacoesContaSaldos';
import {
  getOrigensDePessoal,
  getOrigensDoPlano,
  isAtividadeDePessoal,
  isEmpenhoDePessoal,
  isOrigemNoPlano,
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
  numero: string | null;
  valor: number | string | null;
  valor_liquidado: number | string | null;
  valor_liquidado_oficial: number | string | null;
  origem_recurso: string | null;
  natureza_despesa: string | null;
  plano_interno: string | null;
  status: string | null;
};

export type DescentralizacaoExecucaoRow = {
  campus_uasg: string | null;
  dimensao: string | null;
  origem_recurso: string | null;
  plano_interno: string | null;
  descricao: string | null;
  valor: number | string | null;
};

export type ContaSaldoExecucaoRow = {
  campus_uasg: string | null;
  ptres: string | null;
  valor: number | string | null;
};

export type DocumentoHabilExecucaoRow = {
  id: string | null;
  empenho_numero: string | null;
  data_emissao: string | null;
  valor_original: number | string | null;
};

export type ExecucaoCampus = {
  campusUasg: string;
  nome: string;
  descentralizado: number;
  empenhado: number;
  liquidado: number;
  /** Empenhado sobre o descentralizado, limitado a 100% como no velocímetro. `null` sem descentralização. */
  percentualEmpenhado: number | null;
  /** Liquidado sobre o descentralizado, limitado a 100% como no velocímetro. `null` sem descentralização. */
  percentualLiquidado: number | null;
};

/** Mesma origem que o painel exclui das descentralizações e do empenhado. */
const PTRES_EXCLUIDO = '230446';

const ATIVIDADES_SELECT = 'campus_uasg,suap_unit_code,sync_source,sync_active,valor_total,origem_recurso';
const EMPENHOS_SELECT = 'campus_uasg,numero,valor,valor_liquidado,valor_liquidado_oficial,origem_recurso,natureza_despesa,plano_interno,status';

const DESCENTRALIZACOES_SELECT = 'campus_uasg,dimensao,origem_recurso,plano_interno,descricao,valor';
const CONTA_SALDOS_SELECT = 'campus_uasg,ptres,valor';
const DOCUMENTOS_HABEIS_SELECT = 'id,empenho_numero,data_emissao,valor_original';

const toNumber = (value: number | string | null | undefined) => Number(value ?? 0) || 0;

export function nomeCampusExecucao(campusUasg: string) {
  if (isReitoriaUasg(campusUasg)) return 'PROAD (Reitoria)';
  return IFRN_CAMPUSES.find((campus) => campus.codigo === campusUasg)?.nome ?? campusUasg;
}

/** Percentual do velocímetro: valor sobre o total, limitado a 100% (`GaugeChart`). */
const percentualVelocimetro = (value: number, total: number) =>
  total > 0 ? Math.min(value / total, 1) * 100 : null;

const groupByCampus = <T extends { campus_uasg: string | null }>(rows: T[]) => {
  const map = new Map<string, T[]>();
  rows.forEach((row) => {
    const campus = row.campus_uasg ?? '';
    if (!campus) return;
    const list = map.get(campus) ?? [];
    list.push(row);
    map.set(campus, list);
  });
  return map;
};

/**
 * Reproduz os velocímetros "Empenhado / Descentralizado" e "Liquidado / Descentralizado" do painel de
 * cada campus. Descentralizado: saldo das contas quando importado, senão a soma das descentralizações,
 * só dos PTRES do plano do campus (TED e outras fontes externas ficam de fora) e sem o PTRES 230446 (`buildDescentralizacaoSummaryRows`). Empenhado: o do card de execução (plano
 * consolidado, na Reitoria só a PROAD; sem folha, NE cancelada, PTRES fora do plano e 230446). Liquidado:
 * documento hábil vinculado à NE quando existe, senão a coluna oficial do SIAFI, senão o liquidado local,
 * na mesma ordem de `calculateDashboardLiquidadoTotal`.
 */
export function buildExecucaoPorCampus({
  atividades: atividadesRows,
  empenhos: empenhosRows,
  descentralizacoes: descentralizacoesRows = [],
  contaSaldos: contaSaldosRows = [],
  documentosHabeis = [],
}: {
  atividades: AtividadeExecucaoRow[];
  empenhos: EmpenhoExecucaoRow[];
  descentralizacoes?: DescentralizacaoExecucaoRow[];
  contaSaldos?: ContaSaldoExecucaoRow[];
  documentosHabeis?: DocumentoHabilExecucaoRow[];
}): ExecucaoCampus[] {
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

  const empenhosPorCampus = groupByCampus(empenhosRows.filter((row) =>
    row.status !== 'cancelado' && !isOrigemRecursoIgnoradaNoEmpenhado(row.origem_recurso)));
  const descentralizacoesPorCampus = groupByCampus(descentralizacoesRows.filter((row) =>
    String(row.origem_recurso ?? '').trim() !== PTRES_EXCLUIDO));
  const contaSaldosPorCampus = groupByCampus(contaSaldosRows.filter((row) =>
    String(row.ptres ?? '').trim() !== PTRES_EXCLUIDO));

  const liquidadoDhPorNumero = new Map<string, number>();
  const dhVistos = new Set<string>();
  documentosHabeis.forEach((row) => {
    const numero = normalizeEmpenhoNumero(row.empenho_numero);
    const valor = toNumber(row.valor_original);
    if (!row.id || !numero || !row.data_emissao || valor <= 0) return;
    const chave = `${row.id}:${numero}`;
    if (dhVistos.has(chave)) return;
    dhVistos.add(chave);
    liquidadoDhPorNumero.set(numero, (liquidadoDhPorNumero.get(numero) ?? 0) + valor);
  });

  return IFRN_CAMPUSES.map(({ codigo }) => {
    const atividades = atividadesPorCampus.get(codigo) ?? [];
    const origensDePessoal = getOrigensDePessoal(atividades);

    const empenhos = scopeEmpenhosToCampus(
      (empenhosPorCampus.get(codigo) ?? []).map((row) => {
        const numero = normalizeEmpenhoNumero(row.numero);
        const liquidado = liquidadoDhPorNumero.has(numero)
          ? liquidadoDhPorNumero.get(numero) ?? 0
          : row.valor_liquidado_oficial != null
            ? toNumber(row.valor_liquidado_oficial)
            : toNumber(row.valor_liquidado);
        return {
          origemRecurso: row.origem_recurso ?? '',
          naturezaDespesa: row.natureza_despesa ?? '',
          planoInterno: row.plano_interno ?? '',
          valor: toNumber(row.valor),
          liquidado,
        };
      }),
      codigo,
    );
    const origensDoPlano = getOrigensDoPlano(atividades);
    const { noPlano } = splitEmpenhosPorPlano(empenhos, origensDoPlano);
    const paraSoma = noPlano.filter((empenho) => !isEmpenhoDePessoal(empenho, origensDePessoal));
    const empenhado = paraSoma.reduce((sum, empenho) => sum + empenho.valor, 0);
    const liquidado = paraSoma.reduce((sum, empenho) => sum + empenho.liquidado, 0);

    const descentralizado = getFilteredDescentralizacaoSummaryTotal({
      rows: buildDescentralizacaoSummaryRows({
        descentralizacoes: (descentralizacoesPorCampus.get(codigo) ?? [])
          .filter((row) => isOrigemNoPlano(row.origem_recurso, origensDoPlano))
          .map((row) => ({
          dimensao: row.dimensao ?? '',
          origemRecurso: row.origem_recurso ?? '',
          planoInterno: row.plano_interno ?? undefined,
          descricao: row.descricao ?? undefined,
          valor: toNumber(row.valor),
        }) as Descentralizacao),
        contaSaldos: (contaSaldosPorCampus.get(codigo) ?? [])
          .filter((row) => isOrigemNoPlano(row.ptres, origensDoPlano))
          .map((row) => ({
          ptres: String(row.ptres ?? ''),
          valor: toNumber(row.valor),
        }) as ContaDescentralizacaoSaldo),
      }),
      filterDimensao: 'all',
      filterOrigem: 'all',
    });

    return {
      campusUasg: codigo,
      nome: nomeCampusExecucao(codigo),
      descentralizado,
      empenhado,
      liquidado,
      percentualEmpenhado: percentualVelocimetro(empenhado, descentralizado),
      percentualLiquidado: percentualVelocimetro(liquidado, descentralizado),
    };
  })
    // A PROAD é quem descentraliza: sem velocímetro no painel dela, também não entra no mapa.
    .filter((item) => !isReitoriaUasg(item.campusUasg))
    .filter((item) => item.descentralizado > 0 || item.empenhado > 0);
}

export const execucaoPorCampusService = {
  async getAll(): Promise<ExecucaoCampus[]> {
    const [atividades, empenhos, descentralizacoes, contaSaldos, documentosHabeis] = await Promise.all([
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
      fetchAllSupabasePages<DescentralizacaoExecucaoRow>((from, to) => supabase
        .from('descentralizacoes')
        .select(DESCENTRALIZACOES_SELECT)
        .order('id', { ascending: true })
        .range(from, to)),
      fetchAllSupabasePages<ContaSaldoExecucaoRow>((from, to) => supabase
        .from('descentralizacoes_conta_saldos')
        .select(CONTA_SALDOS_SELECT)
        .order('id', { ascending: true })
        .range(from, to)),
      fetchAllSupabasePages<DocumentoHabilExecucaoRow>((from, to) => supabase
        .from('documentos_habeis')
        .select(DOCUMENTOS_HABEIS_SELECT)
        .not('empenho_numero', 'is', null)
        .order('id', { ascending: true })
        .range(from, to)),
    ]);
    for (const result of [atividades, empenhos, descentralizacoes, contaSaldos, documentosHabeis]) {
      if (result.error) throw result.error;
    }
    return buildExecucaoPorCampus({
      atividades: atividades.data ?? [],
      empenhos: empenhos.data ?? [],
      descentralizacoes: descentralizacoes.data ?? [],
      contaSaldos: contaSaldos.data ?? [],
      documentosHabeis: documentosHabeis.data ?? [],
    });
  },
};
