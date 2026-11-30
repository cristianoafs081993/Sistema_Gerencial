import { supabase } from '@/lib/supabase';

export type AuditEventType =
  | 'login'
  | 'logout'
  | 'admin_action'
  | 'permission_change'
  | 'user_created'
  | 'user_invited'
  | 'org_created'
  | 'org_updated'
  | 'module_permission_changed';

export type AuditEvent = {
  orgId?: string | null;
  eventType: AuditEventType;
  resourceType?: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
};

/**
 * Registra um evento na trilha de auditoria.
 * A chamada é silenciosa: erros nunca bloqueiam o fluxo do usuário.
 *
 * Satisfaz o requisito legal — inciso V:
 * "mecanismos de autenticação individual por usuário e senha,
 *  com registro de acessos e trilha de auditoria."
 */
export async function recordAuditEvent(event: AuditEvent): Promise<void> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user?.id || !user?.email) return;

    await supabase.from('audit_log').insert({
      org_id: event.orgId ?? null,
      user_id: user.id,
      user_email: user.email,
      event_type: event.eventType,
      resource_type: event.resourceType ?? null,
      resource_id: event.resourceId ?? null,
      metadata: event.metadata ?? null,
    });
  } catch {
    // Auditoria nunca deve interromper a operação principal
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers para os dois eventos obrigatórios (inciso V)
// ─────────────────────────────────────────────────────────────────────────────

export const AUDITED_LOGIN_STORAGE_KEY = 'siages.audit.loginSession';

/**
 * Id estável da sessão de login do Supabase (claim `session_id` do JWT). Ele não muda quando o
 * token é renovado nem quando a página é recarregada, e muda a cada novo login.
 */
export function getAuthSessionKey(accessToken?: string | null): string | null {
  if (!accessToken) return null;
  try {
    const payload = accessToken.split('.')[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const claims = JSON.parse(atob(padded)) as { session_id?: unknown };
    return typeof claims.session_id === 'string' && claims.session_id ? claims.session_id : null;
  } catch {
    return null;
  }
}

type KeyStorage = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): KeyStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Diz se este login ainda não foi auditado e o marca como auditado. Recarregar a página, abrir outra
 * aba ou renovar o token não contam como novo login. Sem `session_id` (token antigo), audita.
 */
export function claimLoginAudit(sessionKey: string | null, storage: KeyStorage | null = defaultStorage()): boolean {
  if (!sessionKey) return true;
  try {
    if (storage?.getItem(AUDITED_LOGIN_STORAGE_KEY) === sessionKey) return false;
    storage?.setItem(AUDITED_LOGIN_STORAGE_KEY, sessionKey);
  } catch {
    // Sem armazenamento: audita (pode repetir, mas não perde o login).
  }
  return true;
}

/** Registra entrada no sistema. Chamado no AuthContext uma vez por login (ver claimLoginAudit). */
export function auditLogin(orgId?: string | null, metadata?: Record<string, unknown>) {
  return recordAuditEvent({ orgId, eventType: 'login', resourceType: 'session', metadata });
}

/**
 * Registra saída do sistema. Precisa rodar ANTES de `supabase.auth.signOut()`: depois dele não há
 * mais usuário para identificar e o evento não é gravado.
 */
export function auditLogout(orgId?: string | null, metadata?: Record<string, unknown>) {
  return recordAuditEvent({ orgId, eventType: 'logout', resourceType: 'session', metadata });
}

/** Registra ações administrativas do superadmin (criar usuário, alterar módulos, etc.). */
export function auditAdminAction(
  action: string,
  resourceType: string,
  resourceId?: string,
  orgId?: string | null,
  metadata?: Record<string, unknown>,
) {
  return recordAuditEvent({
    orgId,
    eventType: 'admin_action',
    resourceType,
    resourceId,
    metadata: { action, ...metadata },
  });
}
