import { supabase } from '@/lib/supabase';
import type {
  Projeto,
  ProjetoEntrega,
  ProjetoIndicador,
  ProjetoLancamento,
  ProjetoMeta,
  ProjetoOrcamentoItem,
  ProjetoParcela,
  ProjetoPrograma,
  ProjetoUnidade,
} from '@/lib/projetos';

export type ProgramaCompleto = {
  programa: ProjetoPrograma;
  projetos: Projeto[];
  metas: ProjetoMeta[];
  entregas: ProjetoEntrega[];
  orcamento: ProjetoOrcamentoItem[];
  lancamentos: ProjetoLancamento[];
  parcelas: ProjetoParcela[];
  indicadores: ProjetoIndicador[];
  unidades: ProjetoUnidade[];
};

export const PROGRAMA_PADRAO = 'PROTAD';

function fail(error: { message: string } | null, contexto: string): void {
  if (error) throw new Error(`${contexto}: ${error.message}`);
}

const num = (value: unknown) => (value === null || value === undefined ? null : Number(value));

/** Carrega o programa com todos os eixos, metas, entregas, orçamento, gastos, parcelas, indicadores e unidades. */
export async function carregarPrograma(codigo: string = PROGRAMA_PADRAO): Promise<ProgramaCompleto | null> {
  const { data: programa, error } = await supabase
    .from('projetos_programas')
    .select('id, codigo, nome, descricao, inicio, fim, doa_percentual, fundacao')
    .eq('codigo', codigo)
    .maybeSingle();
  fail(error, 'Falha ao carregar o programa');
  if (!programa) return null;

  const { data: projetos, error: projetosError } = await supabase
    .from('projetos')
    .select('id, programa_id, codigo, nome, descricao, responsavel, valor_doa, unidades_previstas, ordem')
    .eq('programa_id', programa.id)
    .order('ordem');
  fail(projetosError, 'Falha ao carregar os projetos');
  const projetoIds = (projetos ?? []).map((projeto) => projeto.id);
  const ids = projetoIds.length ? projetoIds : ['00000000-0000-0000-0000-000000000000'];

  const [metas, orcamento, lancamentos, parcelas, indicadores, unidades] = await Promise.all([
    supabase
      .from('projetos_metas')
      .select('id, projeto_id, codigo, titulo, produto, resultado_esperado, inicio_previsto, fim_previsto, valor_previsto, suspensa, observacao, ordem')
      .in('projeto_id', ids)
      .order('ordem'),
    supabase
      .from('projetos_orcamento_itens')
      .select('id, projeto_id, natureza, item, quantidade, periodo, valor_unitario, valor_previsto, ordem')
      .in('projeto_id', ids)
      .order('ordem'),
    supabase
      .from('projetos_lancamentos')
      .select('id, projeto_id, orcamento_item_id, meta_id, data, descricao, valor, favorecido, documento, evidencia_url, created_at')
      .in('projeto_id', ids)
      .order('data', { ascending: false }),
    supabase
      .from('projetos_parcelas')
      .select('id, programa_id, numero, previsao, previsao_rotulo, valor_previsto, recebida_em, valor_recebido, documento')
      .eq('programa_id', programa.id)
      .order('numero'),
    supabase
      .from('projetos_indicadores')
      .select('id, programa_id, projeto_id, codigo, nome, unidade, forma_afericao, metas, valor_meta, valor_atual, observacao, ordem')
      .eq('programa_id', programa.id)
      .order('ordem'),
    supabase
      .from('projetos_unidades')
      .select('id, projeto_id, nome, campus_uasg, responsavel_local, status, ac_previstos, ac_automatizados, iluminacao_prevista, iluminacao_automatizada, eletricista_contratado, observacao')
      .in('projeto_id', ids)
      .order('nome'),
  ]);
  fail(metas.error, 'Falha ao carregar as metas');
  fail(orcamento.error, 'Falha ao carregar o orçamento');
  fail(lancamentos.error, 'Falha ao carregar os gastos');
  fail(parcelas.error, 'Falha ao carregar as parcelas');
  fail(indicadores.error, 'Falha ao carregar os indicadores');
  fail(unidades.error, 'Falha ao carregar as unidades');

  const metaIds = (metas.data ?? []).map((meta) => meta.id);
  const { data: entregas, error: entregasError } = await supabase
    .from('projetos_entregas')
    .select('id, meta_id, letra, descricao, concluida, concluida_em, responsavel, evidencia_url, evidencia_descricao, ordem')
    .in('meta_id', metaIds.length ? metaIds : ['00000000-0000-0000-0000-000000000000'])
    .order('ordem');
  fail(entregasError, 'Falha ao carregar as entregas');

  return {
    programa: { ...programa, doa_percentual: Number(programa.doa_percentual) } as ProjetoPrograma,
    projetos: (projetos ?? []).map((projeto) => ({ ...projeto, valor_doa: Number(projeto.valor_doa) })) as Projeto[],
    metas: (metas.data ?? []).map((meta) => ({ ...meta, valor_previsto: Number(meta.valor_previsto) })) as ProjetoMeta[],
    entregas: (entregas ?? []) as ProjetoEntrega[],
    orcamento: (orcamento.data ?? []).map((item) => ({
      ...item,
      quantidade: num(item.quantidade),
      valor_unitario: num(item.valor_unitario),
      valor_previsto: Number(item.valor_previsto),
    })) as ProjetoOrcamentoItem[],
    lancamentos: (lancamentos.data ?? []).map((lanc) => ({ ...lanc, valor: Number(lanc.valor) })) as ProjetoLancamento[],
    parcelas: (parcelas.data ?? []).map((parcela) => ({
      ...parcela,
      valor_previsto: Number(parcela.valor_previsto),
      valor_recebido: num(parcela.valor_recebido),
    })) as ProjetoParcela[],
    indicadores: (indicadores.data ?? []).map((indicador) => ({
      ...indicador,
      valor_meta: num(indicador.valor_meta),
      valor_atual: num(indicador.valor_atual),
    })) as ProjetoIndicador[],
    unidades: (unidades.data ?? []) as ProjetoUnidade[],
  };
}

export type EntregaUpdate = Partial<
  Pick<ProjetoEntrega, 'concluida' | 'concluida_em' | 'responsavel' | 'evidencia_url' | 'evidencia_descricao'>
>;

export async function atualizarEntrega(id: string, patch: EntregaUpdate) {
  const { error } = await supabase.from('projetos_entregas').update(patch).eq('id', id);
  fail(error, 'Não foi possível salvar a entrega');
}

export async function atualizarMeta(id: string, patch: Partial<Pick<ProjetoMeta, 'suspensa' | 'observacao'>>) {
  const { error } = await supabase.from('projetos_metas').update(patch).eq('id', id);
  fail(error, 'Não foi possível salvar a meta');
}

export type NovoLancamento = Omit<ProjetoLancamento, 'id' | 'created_at'>;

export async function criarLancamento(input: NovoLancamento) {
  const { error } = await supabase.from('projetos_lancamentos').insert(input);
  fail(error, 'Não foi possível registrar o gasto');
}

export async function excluirLancamento(id: string) {
  const { error } = await supabase.from('projetos_lancamentos').delete().eq('id', id);
  fail(error, 'Não foi possível excluir o gasto');
}

export async function atualizarParcela(id: string, patch: Partial<Pick<ProjetoParcela, 'recebida_em' | 'valor_recebido' | 'documento'>>) {
  const { error } = await supabase.from('projetos_parcelas').update(patch).eq('id', id);
  fail(error, 'Não foi possível salvar a parcela');
}

export async function atualizarIndicador(id: string, patch: Partial<Pick<ProjetoIndicador, 'valor_atual' | 'valor_meta' | 'observacao'>>) {
  const { error } = await supabase.from('projetos_indicadores').update(patch).eq('id', id);
  fail(error, 'Não foi possível salvar o indicador');
}

export type UnidadeInput = Omit<ProjetoUnidade, 'id'>;

export async function salvarUnidade(input: UnidadeInput, id?: string) {
  const { error } = id
    ? await supabase.from('projetos_unidades').update(input).eq('id', id)
    : await supabase.from('projetos_unidades').insert(input);
  fail(error, 'Não foi possível salvar a unidade');
}

export async function excluirUnidade(id: string) {
  const { error } = await supabase.from('projetos_unidades').delete().eq('id', id);
  fail(error, 'Não foi possível excluir a unidade');
}
