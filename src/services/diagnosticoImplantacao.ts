import { supabase } from '@/lib/supabase';
import {
  MAX_FORMATOS,
  MAX_PRIORIDADES,
  pendenciasResposta,
  TEXTO_LIVRE_MAX,
  type RespostaDiagnostico,
  type RespostaDiagnosticoSalva,
} from '@/lib/diagnosticoImplantacao';

const TABELA = 'diagnostico_implantacao_respostas';
const COLUNAS =
  'id, created_at, updated_at, user_id, user_email, campus_uasg, setor, tempo_servico, familiaridade, atalhos, dores, paleta, prioridades, fontes, horas_planilhas, relacao_siages, relacao_extensao, formatos, turno, dedicacao, tarefa_manual, observacoes';

/** Resposta do usuário logado, se já respondeu (a RLS só devolve a dele). */
export async function obterMinhaResposta(userId: string): Promise<RespostaDiagnosticoSalva | null> {
  const { data, error } = await supabase.from(TABELA).select(COLUNAS).eq('user_id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as RespostaDiagnosticoSalva | null) ?? null;
}

/** Envia ou atualiza a resposta do usuário logado (uma por usuário). */
export async function salvarResposta(resposta: RespostaDiagnostico): Promise<RespostaDiagnosticoSalva> {
  const faltas = pendenciasResposta(resposta);
  if (faltas.length) throw new Error(`Falta responder: ${faltas.join(', ')}.`);

  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) throw new Error('Sua sessão expirou. Entre novamente para enviar.');

  const payload = {
    ...resposta,
    // user_id, e-mail, órgão e datas são definidos pelo banco.
    user_id: userId,
    prioridades: resposta.prioridades.slice(0, MAX_PRIORIDADES),
    formatos: resposta.formatos.slice(0, MAX_FORMATOS),
    tarefa_manual: resposta.tarefa_manual?.trim().slice(0, TEXTO_LIVRE_MAX) || null,
    observacoes: resposta.observacoes?.trim().slice(0, TEXTO_LIVRE_MAX) || null,
  };

  const { data, error } = await supabase
    .from(TABELA)
    .upsert(payload, { onConflict: 'user_id' })
    .select(COLUNAS)
    .single();
  if (error) throw new Error(error.message || 'Não foi possível enviar suas respostas.');
  return data as RespostaDiagnosticoSalva;
}

/** Todas as respostas (só o superadmin recebe as de outros usuários). */
export async function listarRespostas(): Promise<RespostaDiagnosticoSalva[]> {
  const { data, error } = await supabase.from(TABELA).select(COLUNAS).order('created_at', { ascending: false }).limit(5000);
  if (error) throw new Error(error.message);
  return (data ?? []) as RespostaDiagnosticoSalva[];
}
