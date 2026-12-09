import { supabase } from '@/lib/supabase';
import { fetchAllSupabasePages } from '@/lib/supabasePagination';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { ALL_SUAP_PLAN_UNITS } from '@/lib/suapPlanUnits';
import { isReitoriaUasg } from '@/lib/reitoriaProadScope';
import { filterAtividadeRowsForRead } from '@/services/atividades';
import { nomeCampusExecucao } from '@/services/execucaoPorCampus';
import type { ContaDescentralizacaoSaldo, Descentralizacao } from '@/types';
import { buildDescentralizacaoSummaryRows } from '@/utils/descentralizacoesContaSaldos';
import { getOrigensDePessoal } from '@/utils/empenhosForaDoPlano';

/** Grupo de natureza de despesa: custeio (GND 3) ou capital (GND 4). */
export type GrupoDespesa = 'custeio' | 'capital';

export type ValoresPorGrupo = Record<GrupoDespesa | 'total', number>;

export type SaldoADescentralizarCelula = {
  ptres: string;
  planejado: ValoresPorGrupo;
  descentralizado: ValoresPorGrupo;
};

export type SaldoADescentralizarCampus = {
  campusUasg: string;
  nome: string;
  /** Sem nenhuma descentralização importada no SIAGES: o "falta" é o próprio planejado. */
  semDescentralizacao: boolean;
  celulas: SaldoADescentralizarCelula[];
};

export type SaldoADescentralizarAtividadeRow = {
  campus_uasg: string | null;
  suap_unit_code: string | null;
  sync_source: string | null;
  sync_active: boolean | null;
  valor_total: number | string | null;
  origem_recurso: string | null;
  origem_recurso_raw?: string | null;
};

export type SaldoADescentralizarDescentralizacaoRow = {
  campus_uasg: string | null;
  dimensao: string | null;
  origem_recurso: string | null;
  natureza_despesa: string | null;
  plano_interno: string | null;
  descricao: string | null;
  valor: number | string | null;
};

export type SaldoADescentralizarContaRow = {
  campus_uasg: string | null;
  ptres: string | null;
  valor: number | string | null;
};

/** Mesma origem que o painel exclui das descentralizações. */
const PTRES_EXCLUIDO = '230446';

const toNumber = (value: number | string | null | undefined) => Number(value ?? 0) || 0;
const vazio = (): ValoresPorGrupo => ({ total: 0, custeio: 0, capital: 0 });

/** GND pelo último segmento da origem do SUAP (`AD.20RL.231796.3`): 3 custeio, 4 capital. */
export function grupoPelaOrigemSuap(origemRaw?: string | null): GrupoDespesa | null {
  const gnd = String(origemRaw ?? '').trim().match(/\.(\d)$/)?.[1];
  if (gnd === '3') return 'custeio';
  if (gnd === '4') return 'capital';
  return null;
}

/** GND pela natureza de despesa da nota de crédito (`339030`, `449052`). */
export function grupoPelaNatureza(natureza?: string | null): GrupoDespesa | null {
  const gnd = String(natureza ?? '').trim().charAt(0);
  if (gnd === '3') return 'custeio';
  if (gnd === '4') return 'capital';
  return null;
}

export const faltaDescentralizar = (celula: Pick<SaldoADescentralizarCelula, 'planejado' | 'descentralizado'>, grupo: keyof ValoresPorGrupo) =>
  Math.max(celula.planejado[grupo] - celula.descentralizado[grupo], 0);

/**
 * Divide um valor entre custeio e capital pelos pesos informados (notas de crédito do PTRES; na falta
 * delas, o planejado). Sem nenhum peso, o valor fica só no total.
 */
const repartir = (valor: number, pesos: { custeio: number; capital: number }): ValoresPorGrupo => {
  const soma = Math.abs(pesos.custeio) + Math.abs(pesos.capital);
  if (soma <= 0) return { total: valor, custeio: 0, capital: 0 };
  const capital = valor * (Math.abs(pesos.capital) / soma);
  return { total: valor, custeio: valor - capital, capital };
};

/**
 * Matriz campus × PTRES do que falta descentralizar: planejado no Plano 8 do SUAP menos o
 * descentralizado (saldo das contas quando importado, senão a soma das notas de crédito, como no
 * card "Descentralizado"), só nos PTRES que o campus planejou. Fica de fora a folha (PTRES só da DIGPE), o PTRES 230446 e a própria
 * Reitoria, que é quem descentraliza.
 */
export function buildSaldoADescentralizar({
  atividades: atividadesRows,
  descentralizacoes: descentralizacoesRows = [],
  contaSaldos: contaSaldosRows = [],
}: {
  atividades: SaldoADescentralizarAtividadeRow[];
  descentralizacoes?: SaldoADescentralizarDescentralizacaoRow[];
  contaSaldos?: SaldoADescentralizarContaRow[];
}): SaldoADescentralizarCampus[] {
  const atividades = filterAtividadeRowsForRead(atividadesRows, ALL_SUAP_PLAN_UNITS);
  const origensDePessoal = getOrigensDePessoal(atividades.map((row) => ({
    origemRecurso: row.origem_recurso ?? '',
    suapUnitCode: row.suap_unit_code ?? undefined,
  })));
  const ignorar = (ptres: string) => !ptres || ptres === PTRES_EXCLUIDO || origensDePessoal.has(ptres);

  const planejado = new Map<string, Map<string, ValoresPorGrupo>>();
  atividades.forEach((row) => {
    const campus = row.campus_uasg ?? '';
    const ptres = String(row.origem_recurso ?? '').trim();
    if (!campus || ignorar(ptres)) return;
    const porPtres = planejado.get(campus) ?? new Map<string, ValoresPorGrupo>();
    const valores = porPtres.get(ptres) ?? vazio();
    const valor = toNumber(row.valor_total);
    valores.total += valor;
    const grupo = grupoPelaOrigemSuap(row.origem_recurso_raw);
    if (grupo) valores[grupo] += valor;
    porPtres.set(ptres, valores);
    planejado.set(campus, porPtres);
  });

  const notasPorCampus = new Map<string, SaldoADescentralizarDescentralizacaoRow[]>();
  descentralizacoesRows.forEach((row) => {
    const campus = row.campus_uasg ?? '';
    if (!campus || String(row.origem_recurso ?? '').trim() === PTRES_EXCLUIDO) return;
    notasPorCampus.set(campus, [...(notasPorCampus.get(campus) ?? []), row]);
  });
  const contasPorCampus = new Map<string, SaldoADescentralizarContaRow[]>();
  contaSaldosRows.forEach((row) => {
    const campus = row.campus_uasg ?? '';
    if (!campus || String(row.ptres ?? '').trim() === PTRES_EXCLUIDO) return;
    contasPorCampus.set(campus, [...(contasPorCampus.get(campus) ?? []), row]);
  });

  return IFRN_CAMPUSES
    .filter(({ codigo }) => !isReitoriaUasg(codigo))
    .map(({ codigo }) => {
      const planejadoDoCampus = planejado.get(codigo) ?? new Map<string, ValoresPorGrupo>();
      // Só os PTRES planejados pelo campus: notas de TED e outras fontes externas não entram na matriz.
      const doPlano = (ptres: string | null) => planejadoDoCampus.has(String(ptres ?? '').trim());
      const notas = (notasPorCampus.get(codigo) ?? []).filter((row) => doPlano(row.origem_recurso));
      const contas = (contasPorCampus.get(codigo) ?? []).filter((row) => doPlano(row.ptres));

      // Peso de custeio e capital de cada PTRES nas notas de crédito do campus.
      const pesosNotas = new Map<string, { custeio: number; capital: number }>();
      notas.forEach((row) => {
        const grupo = grupoPelaNatureza(row.natureza_despesa);
        if (!grupo) return;
        const ptres = String(row.origem_recurso ?? '').trim();
        const pesos = pesosNotas.get(ptres) ?? { custeio: 0, capital: 0 };
        pesos[grupo] += toNumber(row.valor);
        pesosNotas.set(ptres, pesos);
      });

      const descentralizadoPorPtres = new Map<string, number>();
      buildDescentralizacaoSummaryRows({
        descentralizacoes: notas.map((row) => ({
          dimensao: row.dimensao ?? '',
          origemRecurso: row.origem_recurso ?? '',
          planoInterno: row.plano_interno ?? undefined,
          descricao: row.descricao ?? undefined,
          valor: toNumber(row.valor),
        }) as Descentralizacao),
        contaSaldos: contas.map((row) => ({
          ptres: String(row.ptres ?? ''),
          valor: toNumber(row.valor),
        }) as ContaDescentralizacaoSaldo),
      }).forEach((row) => {
        const ptres = row.origemRecurso.trim();
        if (ignorar(ptres)) return;
        descentralizadoPorPtres.set(ptres, (descentralizadoPorPtres.get(ptres) ?? 0) + row.valor);
      });

      const ptresDoCampus = new Set(planejadoDoCampus.keys());
      const celulas = Array.from(ptresDoCampus).sort().map((ptres) => {
        const plan = planejadoDoCampus.get(ptres) ?? vazio();
        const valor = descentralizadoPorPtres.get(ptres) ?? 0;
        const pesos = pesosNotas.get(ptres) ?? { custeio: plan.custeio, capital: plan.capital };
        return { ptres, planejado: plan, descentralizado: repartir(valor, pesos) };
      });

      return {
        campusUasg: codigo,
        nome: nomeCampusExecucao(codigo),
        semDescentralizacao: notas.length === 0 && contas.length === 0,
        celulas,
      };
    })
    .filter((campus) => campus.celulas.length > 0);
}

const ATIVIDADES_SELECT = 'campus_uasg,suap_unit_code,sync_source,sync_active,valor_total,origem_recurso,origem_recurso_raw';
const DESCENTRALIZACOES_SELECT = 'campus_uasg,dimensao,origem_recurso,natureza_despesa,plano_interno,descricao,valor';
const CONTA_SALDOS_SELECT = 'campus_uasg,ptres,valor';

export const saldoADescentralizarService = {
  async getAll(): Promise<SaldoADescentralizarCampus[]> {
    const [atividades, descentralizacoes, contaSaldos] = await Promise.all([
      fetchAllSupabasePages<SaldoADescentralizarAtividadeRow>((from, to) => supabase
        .from('atividades')
        .select(ATIVIDADES_SELECT)
        .order('id', { ascending: true })
        .range(from, to)),
      fetchAllSupabasePages<SaldoADescentralizarDescentralizacaoRow>((from, to) => supabase
        .from('descentralizacoes')
        .select(DESCENTRALIZACOES_SELECT)
        .order('id', { ascending: true })
        .range(from, to)),
      fetchAllSupabasePages<SaldoADescentralizarContaRow>((from, to) => supabase
        .from('descentralizacoes_conta_saldos')
        .select(CONTA_SALDOS_SELECT)
        .order('id', { ascending: true })
        .range(from, to)),
    ]);
    for (const result of [atividades, descentralizacoes, contaSaldos]) {
      if (result.error) throw result.error;
    }
    return buildSaldoADescentralizar({
      atividades: atividades.data ?? [],
      descentralizacoes: descentralizacoes.data ?? [],
      contaSaldos: contaSaldos.data ?? [],
    });
  },
};
