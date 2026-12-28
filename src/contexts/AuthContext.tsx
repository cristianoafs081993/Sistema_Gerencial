import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { AuthError, Session, User } from '@supabase/supabase-js';

import { getScreenForPath } from '@/lib/appScreens';
import { isSuperAdminUser } from '@/lib/authz';
import { supabase } from '@/lib/supabase';
import { auditLogin, auditLogout, claimLoginAudit, getAuthSessionKey } from '@/services/auditLog';
import { endUsageSessionForLogout } from '@/services/usageTelemetry';
import { fetchUserAccess, type UserAccessGroup, type UserOrg } from '@/services/userAccess';
import { fetchUserCampus, saveUserCampus, type UserCampus } from '@/services/userCampus';
import { DEFAULT_IFRN_CAMPUS_UASG } from '@/lib/ifrnCampuses';

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isAccessLoading: boolean;
  accessError: string | null;
  isSuperAdmin: boolean;
  canInviteUsers: boolean;
  canManageUsers: boolean;
  userGroups: UserAccessGroup[];
  screenAccessIds: string[];
  /** Órgão primário do usuário autenticado */
  userOrg: UserOrg | null;
  userCampus: UserCampus;
  updateUserCampus: (campusUasg: string) => Promise<UserCampus>;
  canAccessScreen: (screenId: string) => boolean;
  canAccessPath: (pathname: string) => boolean;
  signInWithPassword: (email: string, password: string) => Promise<AuthError | null>;
  updatePassword: (password: string) => Promise<AuthError | null>;
  requestPasswordReset: (email: string, redirectTo?: string) => Promise<AuthError | null>;
  signOut: () => Promise<AuthError | null>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAccessLoading, setIsAccessLoading] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [userGroups, setUserGroups] = useState<UserAccessGroup[]>([]);
  const [screenAccessIds, setScreenAccessIds] = useState<string[]>([]);
  const [userOrg, setUserOrg] = useState<UserOrg | null>(null);
  const [userCampus, setUserCampus] = useState<UserCampus>(() => ({ codigo: DEFAULT_IFRN_CAMPUS_UASG, nome: 'Currais Novos', aliases: ['Jucurutu', 'Parelhas'] }));

  // Último login auditado nesta aba (o localStorage cobre recarga e outras abas; ver claimLoginAudit).
  const lastAuditedSessionId = useRef<string | null>(null);
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;

  const user = session?.user ?? null;
  const isSuperAdmin = isSuperAdminUser(user);

  // ── Inicialização e listener de estado de autenticação ──────────────────
  useEffect(() => {
    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) console.error('Falha ao recuperar sessao do Supabase', error);
        setSession(data.session);
        setIsLoading(false);
      })
      .catch((error) => {
        if (!mounted) return;
        console.error('Falha inesperada ao recuperar sessao do Supabase', error);
        setIsLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      setIsLoading(false);

      // O logout é auditado em signOut(), antes de a sessão ser apagada.
      if (event === 'SIGNED_OUT') {
        lastAuditedSessionId.current = null;
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // ── Carregamento das permissões e org após login ─────────────────────────
  useEffect(() => {
    let mounted = true;

    if (!user) {
      setUserGroups([]);
      setScreenAccessIds([]);
      setUserOrg(null);
      void fetchUserCampus(null).then(setUserCampus);
      setAccessError(null);
      setIsAccessLoading(false);
      return;
    }

    setIsAccessLoading(true);
    setAccessError(null);

    Promise.all([fetchUserAccess(user, isSuperAdmin), fetchUserCampus(user.id)])
      .then(([access, campus]) => {
        if (!mounted) return;
        setUserGroups(access.groups);
        setScreenAccessIds(access.screenIds);
        setUserOrg(access.org);
        setUserCampus(campus);

        // Registrar login na trilha de auditoria: uma vez por login, não a cada recarga ou aba nova.
        const accessToken = sessionRef.current?.access_token ?? null;
        const sessionKey = getAuthSessionKey(accessToken);
        const dedupeKey = sessionKey ?? accessToken?.slice(-16) ?? user.id;
        if (lastAuditedSessionId.current !== dedupeKey) {
          lastAuditedSessionId.current = dedupeKey;
          if (claimLoginAudit(sessionKey)) {
            const provider = (user.app_metadata as { provider?: unknown } | undefined)?.provider;
            void auditLogin(access.org?.id ?? null, {
              ...(typeof provider === 'string' ? { provider } : {}),
              campus_uasg: campus.codigo,
            });
          }
        }
      })
      .catch((error) => {
        if (!mounted) return;
        console.error('Falha ao carregar permissoes do usuario', error);
        setUserGroups([]);
        setScreenAccessIds([]);
        setUserOrg(null);
        setAccessError(error instanceof Error ? error.message : 'Falha ao carregar permissões do usuário.');
      })
      .finally(() => {
        if (!mounted) return;
        setIsAccessLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [user?.id, isSuperAdmin]);

  // ── Ações de autenticação ────────────────────────────────────────────────

  const signInWithPassword = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error;
  };

  const updatePassword = async (password: string) => {
    const { error } = await supabase.auth.updateUser({
      password,
      data: { uses_default_password: false },
    });
    return error;
  };

  const requestPasswordReset = async (email: string, redirectTo?: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    return error;
  };

  const signOut = async () => {
    // Auditoria e fim da sessão de uso antes do signOut, enquanto o token ainda vale.
    await Promise.all([auditLogout(userOrg?.id ?? null), endUsageSessionForLogout()]);
    const { error } = await supabase.auth.signOut();
    return error;
  };

  const updateUserCampus = async (campusUasg: string) => {
    if (!user) throw new Error('Usuário não autenticado.');
    const campus = await saveUserCampus(user.id, campusUasg);
    setUserCampus(campus);
    return campus;
  };

  // ── Helpers de acesso ────────────────────────────────────────────────────

  const canAccessScreen = (screenId: string) => isSuperAdmin || screenAccessIds.includes(screenId);

  const canAccessPath = (pathname: string) => {
    const screen = getScreenForPath(pathname);
    if (!screen) return true;
    return canAccessScreen(screen.id);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        isAuthenticated: Boolean(session),
        isLoading,
        isAccessLoading,
        accessError,
        isSuperAdmin,
        canInviteUsers: isSuperAdmin,
        canManageUsers: isSuperAdmin,
        userGroups,
        screenAccessIds,
        userOrg,
        userCampus,
        updateUserCampus,
        canAccessScreen,
        canAccessPath,
        signInWithPassword,
        updatePassword,
        requestPasswordReset,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth precisa ser usado dentro de AuthProvider.');
  }

  return context;
}

export function useOptionalAuth() {
  return useContext(AuthContext) ?? null;
}

/**
 * Mostra as telas abaixo com os dados de outro campus, sem trocar o "Campus dos dados" salvo do usuário.
 * Usado pela PROAD para abrir, só para consulta, o painel de cada campus a partir da Reitoria.
 */
export function CampusViewProvider({ campus, children }: { campus: UserCampus; children: React.ReactNode }) {
  const parent = useContext(AuthContext);
  if (!parent) return <>{children}</>;
  return (
    <AuthContext.Provider value={{ ...parent, userCampus: campus }}>
      {children}
    </AuthContext.Provider>
  );
}

/**
 * Propaga a identidade e o campus validados pelo JWT efêmero da extensão dentro de iframes
 * cross-origin (ex.: `/suap-extensao/despacho`) onde o storage do navegador isola a sessão web.
 */
export function ExtensionAuthOverlay({
  user,
  campus,
  children,
}: {
  user: User;
  campus: UserCampus;
  children: React.ReactNode;
}) {
  const parent = useContext(AuthContext);
  if (!parent) return <>{children}</>;
  const isSuperAdmin = isSuperAdminUser(user);
  return (
    <AuthContext.Provider
      value={{
        ...parent,
        user,
        isAuthenticated: true,
        isLoading: false,
        isSuperAdmin,
        canInviteUsers: isSuperAdmin,
        canManageUsers: isSuperAdmin,
        userCampus: campus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
