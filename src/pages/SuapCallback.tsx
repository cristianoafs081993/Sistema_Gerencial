import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';

import { AppSplash } from '@/components/design-system/AppSplash';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { env } from '@/lib/env';
import {
  consumeImrFornecedorSuapState,
  getSuapRedirectUri,
  isExtensionSuapLoginState,
  isImrFornecedorSuapLoginState,
  isValidSuapLoginState,
} from '@/lib/suapAuth';
import { imrPortalFornecedorService } from '@/services/imrPortalFornecedorService';
import { supabase } from '@/lib/supabase';

const EXTENSION_CALLBACK_MESSAGE_SOURCE = 'siages-extension-suap-callback';
const EXTENSION_CALLBACK_READY_SOURCE = 'siages-extension-suap-callback-ready';
export const EXTENSION_CALLBACK_TIMEOUT_MS = 6000;

type ExtensionCallbackState =
  | { phase: 'waiting' }
  | { phase: 'done'; message: string }
  | { phase: 'error'; message: string }
  | { phase: 'timeout'; message: string };

export default function SuapCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [extensionState, setExtensionState] = useState<ExtensionCallbackState>({ phase: 'waiting' });
  const [closeBlocked, setCloseBlocked] = useState(false);
  const calledRef = useRef(false);
  const { session, isLoading } = useAuth();
  const stateParam = searchParams.get('state');
  const errorParam = searchParams.get('error');
  const isExtensionLogin = isExtensionSuapLoginState(stateParam);

  useEffect(() => {
    if (!isExtensionLogin) return;

    setExtensionState({ phase: 'waiting' });
    setCloseBlocked(false);

    let settled = false;
    const finish = (next: ExtensionCallbackState) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      setExtensionState(next);
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data as { source?: string; status?: string; message?: string } | null;
      if (data?.source !== EXTENSION_CALLBACK_MESSAGE_SOURCE) return;
      if (data.status === 'done') {
        finish({
          phase: 'done',
          message: data.message || 'Você já pode fechar esta aba e voltar para a extensão.',
        });
        try { window.close(); } catch { /* o navegador pode bloquear o fechamento via script */ }
        return;
      }
      if (data.status === 'error') {
        finish({
          phase: 'error',
          message: data.message || 'Não foi possível concluir o login pelo SUAP na extensão.',
        });
        return;
      }
      if (data.status === 'expired') {
        finish({
          phase: 'timeout',
          message: data.message || 'Este retorno de login já expirou ou já foi concluído anteriormente.',
        });
      }
    };

    const timer = window.setTimeout(() => {
      if (errorParam) {
        finish({
          phase: 'error',
          message: errorParam === 'access_denied'
            ? 'O acesso foi negado no SUAP.'
            : 'O SUAP não concluiu a autorização do login.',
        });
        return;
      }
      finish({
        phase: 'timeout',
        message: 'A extensão não fechou esta aba automaticamente. Abra o popup da extensão para conferir se o login já foi concluído ou tente entrar pelo SUAP novamente.',
      });
    }, EXTENSION_CALLBACK_TIMEOUT_MS);

    window.addEventListener('message', handleMessage);
    try {
      window.postMessage({ source: EXTENSION_CALLBACK_READY_SOURCE }, window.location.origin);
    } catch {
      // ignora se o ambiente não suportar postMessage com targetOrigin
    }

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('message', handleMessage);
    };
  }, [isExtensionLogin, stateParam, errorParam]);

  useEffect(() => {
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const isImrFornecedorLogin = isImrFornecedorSuapLoginState(state);
    const isAppLogin = state === 'app' || (state && state.startsWith('app'));
    const isPublicFeedbackCallback = !!(code && state && !isAppLogin && !isImrFornecedorLogin);

    // Login iniciado pela extensão: ela lê o código desta aba e a fecha. O site não troca o código.
    if (isExtensionSuapLoginState(state)) return;

    // 1. If session is already active (e.g. after Supabase hash verify redirects here), redirect to next path
    // But ONLY if we are not actively processing a public feedback or IMR supplier login callback.
    if (session && !code && !isPublicFeedbackCallback && !isImrFornecedorLogin) {
      const nextPath = localStorage.getItem('suap_login_next') || '/';
      localStorage.removeItem('suap_login_next');
      navigate(nextPath, { replace: true });
      toast.success('Autenticado com sucesso!');
      return;
    }

    // 2. If the URL contains access_token, it means Supabase is currently parsing the callback hash.
    // We do not want to trigger the "missing code" error; instead, we wait for the session to be populated.
    if (window.location.hash.includes('access_token')) {
      return;
    }

    if (!code) {
      if (isLoading) return;
      setError('Código de autorização ausente.');
      return;
    }

    if (calledRef.current) return;
    calledRef.current = true;

    const handleCallback = async () => {
      const isAppLogin = state === 'app' || (state && state.startsWith('app'));
      const isImrFornecedorLogin = isImrFornecedorSuapLoginState(state);

      try {
        if (isImrFornecedorLogin) {
          const { valid, returnToken } = consumeImrFornecedorSuapState(state);
          if (!valid) {
            throw new Error('A solicitação de acesso do fornecedor não confere com a iniciada neste navegador. Tente entrar novamente.');
          }
          const redirectUri = getSuapRedirectUri();
          const result = await imrPortalFornecedorService.suapLogin({
            code,
            redirectUri,
            clientId: env.suapClientId,
          });
          toast.success(`Bem-vindo(a), ${result.supplier.nome}!`);
          if (returnToken) {
            navigate(`/portal-fornecedor/imr/${returnToken}`, { replace: true });
          } else {
            navigate('/portal-fornecedor', { replace: true });
          }
          return;
        }

        if (isAppLogin && !isValidSuapLoginState(state)) {
          throw new Error('A solicitação de login não confere com a iniciada neste navegador. Tente entrar novamente.');
        }

        const redirectUri = getSuapRedirectUri();
        
        const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/suap-token-exchange`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({ 
            code, 
            redirectUri,
            loginSupabase: isAppLogin,
            clientId: env.suapClientId
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          console.error('Erro retornado pela Edge Function:', data);
          throw new Error(data.details || data.error || 'Falha ao autenticar com o SUAP.');
        }

        if (data?.token?.access_token) {
          localStorage.setItem('suap_access_token', data.token.access_token);
          if (data.token.refresh_token) {
            localStorage.setItem('suap_refresh_token', data.token.refresh_token);
          }
          const expiresAt = Date.now() + (data.token.expires_in || 3600) * 1000;
          localStorage.setItem('suap_token_expires_at', String(expiresAt));
        }

        if (isAppLogin) {
          // Se o usuário já possui sessão ativa no Supabase, apenas redireciona
          if (session) {
            const nextPath = localStorage.getItem('suap_login_next') || '/';
            localStorage.removeItem('suap_login_next');
            navigate(nextPath, { replace: true });
            toast.success('Conectado ao SUAP com sucesso!');
            return;
          }

          // Use verifyOtp with the token_hash to establish the session directly,
          // avoiding the Supabase redirect URL whitelist that sends localhost to production.
          if (data?.hashed_token) {
            const { error: verifyError } = await supabase.auth.verifyOtp({
              token_hash: data.hashed_token,
              type: 'magiclink',
            });

            if (verifyError) {
              console.error('Erro ao verificar OTP:', verifyError);
              throw new Error(verifyError.message || 'Falha ao verificar autenticação.');
            }

            const nextPath = localStorage.getItem('suap_login_next') || '/';
            localStorage.removeItem('suap_login_next');
            navigate(nextPath, { replace: true });
            if (data?.access_pending) {
              toast.info('Login feito. Seu acesso ainda aguarda liberação pelo administrador.');
            } else {
              toast.success('Autenticado com sucesso!');
            }
          } else if (data?.action_link) {
            // Fallback: redirect to action_link (works when redirect URLs are whitelisted)
            window.location.href = data.action_link;
          } else {
            throw new Error('Link de autenticação não gerado pela Edge Function.');
          }
        } else {
          // Legacy flow for public feedback
          if (data && data.user) {
            // Store the authenticated staff user in sessionStorage
            sessionStorage.setItem('suap_staff_user', JSON.stringify(data.user));
            
            // Redirect back to the dynamic environment page
            if (state) {
              navigate(`/feedback-ambiente/${state}`, { replace: true });
            } else {
              navigate('/manutencao', { replace: true });
            }
            toast.success(`Autenticado como ${data.user.nome}`);
          } else {
            throw new Error('Nenhum dado de usuário retornado.');
          }
        }
      } catch (err) {
        console.error('Erro no callback SUAP:', err);
        setError(err instanceof Error ? err.message : 'Falha na autenticação com o SUAP. Tente novamente.');
      }
    };

    void handleCallback();
  }, [searchParams, navigate, session, isLoading]);

  if (isExtensionLogin) {
    const handleCloseTab = () => {
      try {
        window.close();
      } catch {
        // navegadores bloqueiam window.close quando a aba não foi aberta por script
      }
      setCloseBlocked(true);
    };

    if (extensionState.phase === 'waiting') {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-4 text-foreground">
          <Loader2 className="h-10 w-10 text-emerald-600 animate-spin mb-4" />
          <p className="text-sm font-semibold text-slate-600">Concluindo o login na extensão do SIAGES...</p>
          <p className="text-xs text-slate-400 mt-1">Esta aba fecha sozinha. Se continuar aberta, abra o popup da extensão.</p>
        </div>
      );
    }

    const isDone = extensionState.phase === 'done';
    const isError = extensionState.phase === 'error';

    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-4 text-foreground">
        <div className="max-w-md w-full rounded-xl border border-border bg-card p-6 text-center shadow-sm space-y-4">
          {isDone ? (
            <CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto" />
          ) : (
            <AlertTriangle className={`h-12 w-12 mx-auto ${isError ? 'text-red-500' : 'text-amber-500'}`} />
          )}
          <h2 className="text-lg font-bold text-slate-800">
            {isDone
              ? 'Login na extensão concluído'
              : isError
                ? 'Falha no login da extensão'
                : 'A aba não fechou automaticamente'}
          </h2>
          <p className="text-sm text-slate-600">{extensionState.message}</p>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleCloseTab}
              className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-xs font-bold text-primary-foreground hover:opacity-90"
            >
              Fechar aba
            </button>
            <button
              type="button"
              onClick={() => navigate('/', { replace: true })}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-card px-4 text-xs font-bold text-foreground hover:bg-muted"
            >
              Ir para o SIAGES
            </button>
          </div>
          {closeBlocked && (
            <p className="text-xs text-slate-400">
              Se a aba continuar aberta, o navegador bloqueou o fechamento automático e você já pode fechá-la manualmente.
            </p>
          )}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-4 text-foreground">
        <div className="max-w-md w-full text-center space-y-4">
          <AlertTriangle className="h-16 w-16 text-red-500 mx-auto" />
          <h2 className="text-xl font-black text-slate-800">Falha na Autenticação</h2>
          <p className="text-sm text-slate-500">{error}</p>
          <button
            onClick={() => navigate(isImrFornecedorSuapLoginState(searchParams.get('state')) ? '/portal-fornecedor' : '/auth')}
            className="mt-4 text-xs font-semibold text-emerald-600 hover:underline"
          >
            Voltar ao login
          </button>
        </div>
      </div>
    );
  }

  // Mesma tela de abertura do app enquanto o login via SUAP termina.
  return <AppSplash label="Finalizando autenticação no SUAP" description="Carregando perfil e redirecionando..." />;
}
