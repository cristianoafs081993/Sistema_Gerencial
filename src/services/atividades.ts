
import { supabase } from '@/lib/supabase';
import { assertSupabaseReadAvailable } from '@/lib/supabaseAvailability';
import { fetchAllSupabaseRestRows } from '@/lib/supabaseRest';
import { fetchAllSupabasePages } from '@/lib/supabasePagination';
import { Atividade } from '@/types';
import { normalizeActivityName, normalizeFunctionalComponentName } from '@/utils/functionalComponentLabels';
import { resolveTipoAtividade } from '@/utils/atividadeScopes';
import { DEFAULT_IFRN_CAMPUS_UASG } from '@/lib/ifrnCampuses';
import {
    ALL_SUAP_PLAN_UNITS,
    DEFAULT_SUAP_PLAN_UNIT,
    getConsolidatedSuapPlanUnitsForCampus,
    getSuapPlanUnitForCampus,
} from '@/lib/suapPlanUnits';

const SUAP_PLAN_SYNC_SOURCE = 'suap_plan_8';
const ATIVIDADES_SELECT = 'id,campus_uasg,dimensao,dimensao_id,componente_funcional,componente_funcional_id,processo,tipo_atividade,atividade,descricao,valor_total,saldo_disponivel,origem_recurso,origem_recurso_id,natureza_despesa,natureza_despesa_id,plano_interno,sync_source,suap_unit_code,suap_plan_id,suap_activity_id,sync_active,created_at,updated_at';

type AtividadeRow = {
    id: string;
    campus_uasg?: string | null;
    dimensao: string;
    dimensao_id?: string | null;
    componente_funcional: string;
    componente_funcional_id?: string | null;
    processo?: string | null;
    tipo_atividade?: string | null;
    atividade: string;
    descricao: string;
    valor_total: number | string;
    saldo_disponivel?: number | string | null;
    origem_recurso: string;
    origem_recurso_id?: string | null;
    natureza_despesa: string;
    natureza_despesa_id?: string | null;
    plano_interno: string;
    sync_source?: string | null;
    suap_unit_code?: string | null;
    suap_plan_id?: number | null;
    suap_activity_id?: string | null;
    sync_active?: boolean | null;
    created_at: string;
    updated_at: string;
};

/**
 * Mantém o planejamento exibido isolado da unidade SUAP ativa.
 *
 * O UASG-pai não é suficiente para distinguir todas as unidades do SUAP:
 * Currais Novos, Jucurutu, Parelhas e o Polo de Inovação compartilham 158366.
 * Registros manuais continuam visíveis e registros arquivados nunca entram
 * nos indicadores atuais.
 */
export function filterAtividadeRowsForRead<
    T extends Pick<AtividadeRow, 'sync_active' | 'sync_source' | 'suap_unit_code' | 'campus_uasg'>,
>(
    rows: T[],
    suapUnitCode: string = DEFAULT_SUAP_PLAN_UNIT,
): T[] {
    return rows.filter((item) => {
        if (item.sync_active === false) return false;
        if (item.sync_source !== SUAP_PLAN_SYNC_SOURCE) return true;
        const unitCode = String(item.suap_unit_code || DEFAULT_SUAP_PLAN_UNIT);
        if (suapUnitCode === ALL_SUAP_PLAN_UNITS) {
            // Consolida só a unidade principal e as sistêmicas da UG: Jucurutu e o Polo compartilham
            // 158366 com Currais Novos, mas têm plano próprio e não podem inflar o planejado do campus.
            return getConsolidatedSuapPlanUnitsForCampus(item.campus_uasg)
                .some((unit) => unit.value === unitCode);
        }

        return unitCode === suapUnitCode;
    });
}

const mapAtividadeRow = (item: AtividadeRow): Atividade => ({
    id: item.id,
    campusUasg: item.campus_uasg || undefined,
    suapUnitCode: item.suap_unit_code || undefined,
    suapPlanId: item.suap_plan_id ?? undefined,
    suapActivityId: item.suap_activity_id || undefined,
    dimensao: item.dimensao,
    dimensaoId: item.dimensao_id || undefined,
    componenteFuncional: normalizeFunctionalComponentName(item.componente_funcional),
    componenteFuncionalId: item.componente_funcional_id || undefined,
    processo: item.processo || '',
    tipoAtividade: resolveTipoAtividade(item.tipo_atividade, item.dimensao),
    atividade: normalizeActivityName(item.atividade, item.dimensao),
    descricao: item.descricao,
    valorTotal: Number(item.valor_total),
    saldoDisponivel: item.saldo_disponivel == null ? undefined : Number(item.saldo_disponivel),
    origemRecurso: item.origem_recurso,
    origemRecursoId: item.origem_recurso_id || undefined,
    naturezaDespesa: item.natureza_despesa,
    naturezaDespesaId: item.natureza_despesa_id || undefined,
    planoInterno: item.plano_interno,
    syncActive: item.sync_active !== false,
    createdAt: new Date(item.created_at),
    updatedAt: new Date(item.updated_at),
});

export const atividadesService = {
    async getAll(
        campusUasg = DEFAULT_IFRN_CAMPUS_UASG,
        suapUnitCode = getSuapPlanUnitForCampus(campusUasg).value,
    ): Promise<Atividade[]> {
        const { data, error } = await fetchAllSupabasePages<AtividadeRow>((from, to) => supabase
            .from('atividades')
            .select(ATIVIDADES_SELECT)
            .eq('campus_uasg', campusUasg)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to));

        if (error) {
            assertSupabaseReadAvailable(error);

            console.warn('atividadesService.getAll: fallback para Supabase REST', error);
            const fallbackData = await fetchAllSupabaseRestRows<AtividadeRow>('atividades', ATIVIDADES_SELECT, {
                orderBy: 'created_at',
                filters: { campus_uasg: campusUasg },
            });
            return filterAtividadeRowsForRead(fallbackData, suapUnitCode).map(mapAtividadeRow);
        }

        if (!data || data.length === 0) return [];

        return filterAtividadeRowsForRead(data as AtividadeRow[], suapUnitCode).map(mapAtividadeRow);
    },

    async create(atividade: Omit<Atividade, 'id' | 'createdAt' | 'updatedAt'>): Promise<Atividade> {
        const dimensao = atividade.dimensao;
        const componenteFuncional = normalizeFunctionalComponentName(atividade.componenteFuncional);
        const nomeAtividade = normalizeActivityName(atividade.atividade, dimensao);
        const payload: Record<string, unknown> = {
            dimensao,
            dimensao_id: atividade.dimensaoId || null,
            componente_funcional: componenteFuncional,
            componente_funcional_id: atividade.componenteFuncionalId || null,
            tipo_atividade: resolveTipoAtividade(atividade.tipoAtividade, dimensao),
            atividade: nomeAtividade,
            descricao: atividade.descricao,
            valor_total: atividade.valorTotal,
            origem_recurso: atividade.origemRecurso,
            origem_recurso_id: atividade.origemRecursoId || null,
            natureza_despesa: atividade.naturezaDespesa,
            natureza_despesa_id: atividade.naturezaDespesaId || null,
            plano_interno: atividade.planoInterno,
            processo: atividade.processo || '', // Garante string vazia em vez de NULL
        };

        const { data, error } = await supabase
            .from('atividades')
            .insert(payload)
            .select()
            .single();

        if (error) throw error;

        return mapAtividadeRow(data as AtividadeRow);
    },

    async update(id: string, atividade: Partial<Atividade>): Promise<void> {
        const updates: Record<string, unknown> = {
            updated_at: new Date().toISOString(),
        };

        if (atividade.dimensao) updates.dimensao = atividade.dimensao;
        if (atividade.dimensaoId !== undefined) updates.dimensao_id = atividade.dimensaoId || null;
        if (atividade.componenteFuncional) {
            updates.componente_funcional = normalizeFunctionalComponentName(atividade.componenteFuncional);
        }
        if (atividade.componenteFuncionalId !== undefined) updates.componente_funcional_id = atividade.componenteFuncionalId || null;
        if (atividade.tipoAtividade !== undefined) {
            updates.tipo_atividade = resolveTipoAtividade(
                atividade.tipoAtividade,
                atividade.dimensao ?? updates.dimensao?.toString() ?? undefined,
            );
        }
        if (atividade.atividade) {
            updates.atividade = normalizeActivityName(
                atividade.atividade,
                atividade.dimensao ?? updates.dimensao?.toString() ?? undefined,
            );
        }
        if (atividade.descricao) updates.descricao = atividade.descricao;
        if (atividade.valorTotal !== undefined) updates.valor_total = atividade.valorTotal;
        if (atividade.origemRecurso) updates.origem_recurso = atividade.origemRecurso;
        if (atividade.origemRecursoId !== undefined) updates.origem_recurso_id = atividade.origemRecursoId || null;
        if (atividade.naturezaDespesa) updates.natureza_despesa = atividade.naturezaDespesa;
        if (atividade.naturezaDespesaId !== undefined) updates.natureza_despesa_id = atividade.naturezaDespesaId || null;
        if (atividade.planoInterno) updates.plano_interno = atividade.planoInterno;
        
        // Removido envio de 'processo' no update para evitar conflitos de NOT NULL

        const { error } = await supabase
            .from('atividades')
            .update(updates)
            .eq('id', id);

        if (error) throw error;
    },

    async delete(id: string): Promise<void> {
        const { error } = await supabase
            .from('atividades')
            .delete()
            .eq('id', id);

        if (error) throw error;
    },
};
