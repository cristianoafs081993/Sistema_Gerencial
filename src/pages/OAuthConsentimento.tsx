import { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Bot, ShieldCheck } from 'lucide-react';
import type { OAuthAuthorizationDetails, OAuthGrant } from '@supabase/supabase-js';

import { LogoIcon } from '@/components/Logo';
import { AppSplash } from '@/components/design-system/AppSplash';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { buildAuthRoute } from '@/lib/auth';
import { describeRedirect, describeScopes, isSafeRedirectUrl } from '@/lib/oauthConsent';
import { supabase } from '@/lib/supabase';

// Tela de consentimento do servidor OAuth do Supabase Auth. O Claude, o ChatGPT ou outro cliente
// MCP manda o usuário para cá (com authorization_id) quando ele conecta o SIAGES pelo próprio login.
// Sem authorization_id, a tela lista as conexões já autorizadas e permite revogá-las.

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex min-h-screen flex-col bg-background font-ui text-foreground">
      <div
        aria-hidden="true"
        className="h-1 w-full shrink-0 bg-[linear-gradient(90deg,hsl(var(--brand-sky))_0_88%,hsl(var(--brand-red))_88%)]"
      />
      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-[480px] rounded-xl border border-border bg-card px-6 py-8 shadow-lg sm:px-8">
          <div className="mb-6 flex items-center gap-2.5">
            <LogoIcon size={32} className="hover:scale-100" />
            <p className="m-0 text-[15px] font-extrabold tracking-[-0.03em]">SIAGES</p>
          </div>
          {children}
        </div>
      </div>
    </main>
  );
}

function goTo(url: string | undefined) {
  if (url && isSafeRedirectUrl(url)) {
    window.location.assign(url);
    return true;
  }
  return false;
}

function ConsentForm({ authorizationId }: { authorizationId: string }) {
  const [details, setDetails] = useState<OAuthAuthorizationDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.oauth.getAuthorizationDetails(authorizationId).then(({ data, error: detailsError }) => {
      if (!active) return;
      if (detailsError || !data) {
        setError('Este pedido de conexão expirou ou não é válido. Volte ao aplicativo e tente conectar de novo.');
        return;
      }
      if ('redirect_url' in data && !('authorization_id' in data)) {
        // Já autorizado antes: segue direto para o aplicativo.
        setLeaving(goTo(data.redirect_url));
        return;
      }
      setDetails(data as OAuthAuthorizationDetails);
    });
    return () => {
      active = false;
    };
  }, [authorizationId]);

  const decide = async (approve: boolean) => {
    setBusy(true);
    setError(null);
    const { data, error: decisionError } = approve
      ? await supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
      : await supabase.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
    if (decisionError || !data || !goTo(data.redirect_url)) {
      setBusy(false);
      setError('Não foi possível concluir. Volte ao aplicativo e tente conectar de novo.');
      return;
    }
    setLeaving(true);
  };

  if (leaving) return <AppSplash label="Voltando ao aplicativo" />;

  if (error && !details) {
    return (
      <Shell>
        <p className="text-lg font-bold">Pedido de conexão inválido</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{error}</p>
      </Shell>
    );
  }

  if (!details) return <AppSplash label="Carregando pedido de conexão" />;

  const clientName = details.client?.name?.trim() || 'Um aplicativo';
  const redirect = describeRedirect(details.redirect_uri);
  const scopes = describeScopes(details.scope);

  return (
    <Shell>
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Bot className="h-5 w-5" />
        </div>
        <div>
          <p className="text-lg font-bold leading-snug">{clientName} quer acessar o SIAGES</p>
          <p className="mt-1 text-sm text-muted-foreground">Conta: {details.user?.email}</p>
        </div>
      </div>

      <div className="mt-6 space-y-3 text-sm leading-6">
        <p>Se você permitir, o aplicativo poderá:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Consultar, somente para leitura, os dados que você já vê no SIAGES (orçamento, empenhos, contratos, licitações e atas).</li>
          {scopes.map((label) => (
            <li key={label}>{label}</li>
          ))}
        </ul>
        <p className="text-muted-foreground">Ele não altera nada no SIAGES. Você pode revogar o acesso quando quiser nesta mesma página.</p>
        {redirect && (
          <p className="text-muted-foreground">
            Depois de permitir, você volta para <span className="font-semibold text-foreground">{redirect.host}</span>.
          </p>
        )}
        {redirect?.isLoopback && (
          <div className="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <p className="m-0">O retorno é para um programa neste computador. Só permita se foi você quem acabou de pedir a conexão (por exemplo, no Claude Code).</p>
          </div>
        )}
        {error && <p className="text-destructive">{error}</p>}
      </div>

      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" disabled={busy} onClick={() => decide(false)}>
          Recusar
        </Button>
        <Button disabled={busy} onClick={() => decide(true)}>
          Permitir acesso
        </Button>
      </div>
    </Shell>
  );
}

function GrantsList() {
  const [grants, setGrants] = useState<OAuthGrant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: listError } = await supabase.auth.oauth.listGrants();
    if (listError) {
      setError('Não foi possível carregar as conexões autorizadas.');
      setGrants([]);
      return;
    }
    setGrants(data || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const revoke = async (clientId: string) => {
    setRevoking(clientId);
    const { error: revokeError } = await supabase.auth.oauth.revokeGrant({ clientId });
    setRevoking(null);
    if (revokeError) {
      setError('Não foi possível revogar. Tente de novo.');
      return;
    }
    await load();
  };

  return (
    <Shell>
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-primary" />
        <p className="text-lg font-bold">Aplicativos conectados</p>
      </div>
      {grants === null ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando...</p>
      ) : grants.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Nenhum aplicativo tem acesso à sua conta do SIAGES.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {grants.map((grant) => (
            <li key={grant.client.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="m-0 truncate text-sm font-semibold">{grant.client.name || grant.client.id}</p>
                <p className="m-0 text-xs text-muted-foreground">
                  Desde {new Date(grant.granted_at).toLocaleDateString('pt-BR')}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={revoking === grant.client.id}
                onClick={() => revoke(grant.client.id)}
              >
                Revogar
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
    </Shell>
  );
}

export default function OAuthConsentimento() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { session, isLoading } = useAuth();
  const authorizationId = searchParams.get('authorization_id');

  if (isLoading) return <AppSplash label="Validando sessão" />;
  if (!session) {
    return <Navigate to={buildAuthRoute(`${location.pathname}${location.search}`)} replace />;
  }

  return authorizationId ? <ConsentForm authorizationId={authorizationId} /> : <GrantsList />;
}
