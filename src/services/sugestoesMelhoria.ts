import { supabase } from '@/lib/supabase';

export const SUGESTOES_CAPTURAS_BUCKET = 'sugestoes-capturas';
export const SUGESTAO_DESCRICAO_MIN = 5;
export const SUGESTAO_DESCRICAO_MAX = 4000;
export const SUGESTAO_CAPTURA_MAX_BYTES = 5 * 1024 * 1024;
const CAPTURA_MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export type SugestaoTipo = 'ideia' | 'problema' | 'duvida';
export type SugestaoStatus = 'recebida' | 'em_analise' | 'feita';

export const SUGESTAO_TIPO_LABELS: Record<SugestaoTipo, string> = {
  ideia: 'Ideia',
  problema: 'Problema',
  duvida: 'Dúvida',
};

export const SUGESTAO_STATUS_LABELS: Record<SugestaoStatus, string> = {
  recebida: 'Recebida',
  em_analise: 'Em análise',
  feita: 'Feita',
};

export const SUGESTAO_STATUS_ORDER: SugestaoStatus[] = ['recebida', 'em_analise', 'feita'];

export type Sugestao = {
  id: string;
  created_at: string;
  updated_at: string;
  user_id: string;
  user_email: string | null;
  campus_uasg: string | null;
  tipo: SugestaoTipo;
  descricao: string;
  pagina_path: string | null;
  pagina_nome: string | null;
  captura_path: string | null;
  status: SugestaoStatus;
  status_updated_at: string | null;
  resposta: string | null;
};

export type NovaSugestao = {
  tipo: SugestaoTipo;
  descricao: string;
  paginaPath?: string | null;
  paginaNome?: string | null;
  captura?: File | null;
};

const SELECT_COLUMNS =
  'id, created_at, updated_at, user_id, user_email, campus_uasg, tipo, descricao, pagina_path, pagina_nome, captura_path, status, status_updated_at, resposta';

/** Valida o formulário antes de enviar. Retorna a mensagem de erro, ou null se estiver tudo certo. */
export function validarNovaSugestao(input: Pick<NovaSugestao, 'descricao' | 'captura'>): string | null {
  const descricao = input.descricao.trim();
  if (descricao.length < SUGESTAO_DESCRICAO_MIN) return 'Descreva sua sugestão com um pouco mais de detalhe.';
  if (descricao.length > SUGESTAO_DESCRICAO_MAX) return `A descrição pode ter até ${SUGESTAO_DESCRICAO_MAX} caracteres.`;
  if (input.captura) {
    if (!CAPTURA_MIME_EXTENSIONS[input.captura.type]) return 'A captura precisa ser uma imagem JPG, PNG ou WEBP.';
    if (input.captura.size > SUGESTAO_CAPTURA_MAX_BYTES) return 'A captura pode ter até 5 MB.';
  }
  return null;
}

export function buildCapturaPath(userId: string, mimeType: string, id: string = crypto.randomUUID()) {
  const extension = CAPTURA_MIME_EXTENSIONS[mimeType];
  if (!extension) throw new Error('Formato de imagem não suportado.');
  return `${userId}/${id}.${extension}`;
}

export async function enviarSugestao(input: NovaSugestao): Promise<Sugestao> {
  const erro = validarNovaSugestao(input);
  if (erro) throw new Error(erro);

  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) throw new Error('Sua sessão expirou. Entre novamente para enviar a sugestão.');

  let capturaPath: string | null = null;
  if (input.captura) {
    capturaPath = buildCapturaPath(userId, input.captura.type);
    const { error: uploadError } = await supabase.storage
      .from(SUGESTOES_CAPTURAS_BUCKET)
      .upload(capturaPath, input.captura, { contentType: input.captura.type, upsert: false });
    if (uploadError) throw new Error(`Não foi possível enviar a captura: ${uploadError.message}`);
  }

  const { data, error } = await supabase
    .from('sugestoes_melhoria')
    .insert({
      // user_id, e-mail, órgão, campus e status são preenchidos pelo banco.
      user_id: userId,
      tipo: input.tipo,
      descricao: input.descricao.trim(),
      pagina_path: input.paginaPath?.slice(0, 300) || null,
      pagina_nome: input.paginaNome?.slice(0, 120) || null,
      captura_path: capturaPath,
      user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 400) : null,
    })
    .select(SELECT_COLUMNS)
    .single();

  if (error) {
    if (capturaPath) void supabase.storage.from(SUGESTOES_CAPTURAS_BUCKET).remove([capturaPath]);
    throw new Error(error.message || 'Não foi possível enviar a sugestão.');
  }
  return data as Sugestao;
}

/** Sugestões do usuário logado (a RLS garante que só vêm as dele). */
export async function listarMinhasSugestoes(userId: string): Promise<Sugestao[]> {
  const { data, error } = await supabase
    .from('sugestoes_melhoria')
    .select(SELECT_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []) as Sugestao[];
}

/** Todas as sugestões (só o superadmin recebe linhas de outros usuários). */
export async function listarTodasSugestoes(): Promise<Sugestao[]> {
  const { data, error } = await supabase
    .from('sugestoes_melhoria')
    .select(SELECT_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []) as Sugestao[];
}

export async function atualizarSugestao(
  id: string,
  changes: { status?: SugestaoStatus; resposta?: string | null },
): Promise<Sugestao> {
  const { data, error } = await supabase
    .from('sugestoes_melhoria')
    .update(changes)
    .eq('id', id)
    .select(SELECT_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return data as Sugestao;
}

export async function obterUrlCaptura(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(SUGESTOES_CAPTURAS_BUCKET).createSignedUrl(path, 60 * 10);
  if (error || !data?.signedUrl) throw new Error(error?.message || 'Captura indisponível.');
  return data.signedUrl;
}

export function contarPorStatus(sugestoes: Pick<Sugestao, 'status'>[]) {
  const counts: Record<SugestaoStatus, number> = { recebida: 0, em_analise: 0, feita: 0 };
  for (const sugestao of sugestoes) counts[sugestao.status] += 1;
  return counts;
}
