import { supabase } from '@/lib/supabase';
import { assertSupabaseReadAvailable } from '@/lib/supabaseAvailability';
import { fetchSupabaseRestRows } from '@/lib/supabaseRest';
import type { ContaDescentralizacaoSaldo } from '@/types';
import { DEFAULT_IFRN_CAMPUS_UASG } from '@/lib/ifrnCampuses';

const CONTA_DESCENTRALIZACOES_SELECT = 'id,campus_uasg,ptres,metrica,valor,updated_at';

type ContaDescentralizacaoSaldoRow = {
  id: string;
  campus_uasg?: string | null;
  ptres: string;
  metrica?: string | null;
  valor: number | string;
  updated_at: string;
};

export type ContaDescentralizacaoSaldoInput = {
  ptres: string;
  metrica?: string;
  valor: number;
};

const mapContaDescentralizacaoSaldoRow = (
  item: ContaDescentralizacaoSaldoRow,
): ContaDescentralizacaoSaldo => ({
  id: item.id,
  ptres: item.ptres,
  metrica: item.metrica || undefined,
  valor: Number(item.valor),
  updatedAt: item.updated_at,
});

export const descentralizacoesContaSaldosService = {
  async getAll(campusUasg = DEFAULT_IFRN_CAMPUS_UASG): Promise<ContaDescentralizacaoSaldo[]> {
    const { data, error } = await supabase
      .from('descentralizacoes_conta_saldos')
      .select(CONTA_DESCENTRALIZACOES_SELECT)
      .eq('campus_uasg', campusUasg)
      .order('ptres', { ascending: true });

    if (error) {
      assertSupabaseReadAvailable(error);

      console.warn('descentralizacoesContaSaldosService.getAll: fallback para Supabase REST', error);
      const fallbackData = await fetchSupabaseRestRows<ContaDescentralizacaoSaldoRow>(
        'descentralizacoes_conta_saldos',
        CONTA_DESCENTRALIZACOES_SELECT,
        { orderBy: 'ptres', ascending: true, filters: { campus_uasg: campusUasg } },
      );
      return fallbackData.map(mapContaDescentralizacaoSaldoRow);
    }

    if (!data || data.length === 0) return [];

    return (data as ContaDescentralizacaoSaldoRow[]).map(mapContaDescentralizacaoSaldoRow);
  },

  async upsertBatch(rows: ContaDescentralizacaoSaldoInput[], campusUasg = DEFAULT_IFRN_CAMPUS_UASG): Promise<void> {
    if (rows.length === 0) return;

    const payload = rows.map((row) => ({
      campus_uasg: campusUasg,
      ptres: row.ptres.trim(),
      metrica: row.metrica?.trim() || '',
      valor: row.valor,
      updated_at: new Date().toISOString(),
    }));

    const { error } = await supabase
      .from('descentralizacoes_conta_saldos')
      .upsert(payload, { onConflict: 'campus_uasg,ptres' });

    if (error) throw error;
  },

  /**
   * Substitui o retrato da conta de um campus: grava os PTRES do arquivo e apaga os que sumiram dele
   * (saldo que deixou de aparecer no relatório é zero, não o valor antigo).
   */
  async replaceForCampus(rows: ContaDescentralizacaoSaldoInput[], campusUasg: string): Promise<void> {
    await this.upsertBatch(rows, campusUasg);

    const ptresDoArquivo = Array.from(new Set(rows.map((row) => row.ptres.trim()).filter(Boolean)));
    let query = supabase.from('descentralizacoes_conta_saldos').delete().eq('campus_uasg', campusUasg);
    if (ptresDoArquivo.length > 0) {
      query = query.not('ptres', 'in', `(${ptresDoArquivo.map((ptres) => `"${ptres}"`).join(',')})`);
    }
    const { error } = await query;

    if (error) throw error;
  },
};
