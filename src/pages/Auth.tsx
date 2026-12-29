import { useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { AuthPanel } from '@/components/auth/AuthPanel';
import { SetupPasswordPanel } from '@/components/auth/SetupPasswordPanel';
import { AppSplash } from '@/components/design-system/AppSplash';
import { useAuth } from '@/contexts/AuthContext';
import { AUTH_INVITE_MODE, AUTH_RECOVERY_MODE, normalizeAuthMode, normalizeNextPath } from '@/lib/auth';
import { LogoIcon } from '@/components/Logo';
import { IfrnSignature } from '@/components/brand/IfrnSignature';

export default function Auth() {
  const { isLoading, session } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedNextPath = searchParams.get('next');
  const nextPath = normalizeNextPath(requestedNextPath);
  const authMode = normalizeAuthMode(searchParams.get('mode'));
  const requiresPasswordSetup = authMode === AUTH_INVITE_MODE || authMode === AUTH_RECOVERY_MODE;
  const isInviteMode = authMode === AUTH_INVITE_MODE;

  useEffect(() => {
    if (isLoading || !session || requiresPasswordSetup) {
      return;
    }

    navigate(nextPath, { replace: true });
  }, [isLoading, navigate, nextPath, requiresPasswordSetup, session]);

  const authTitle = isInviteMode
    ? 'Defina sua senha'
    : requiresPasswordSetup
      ? 'Crie uma nova senha'
      : 'Acesse sua conta';

  const authDescription = isInviteMode
    ? 'Use o convite recebido por e-mail para concluir o acesso.'
    : requiresPasswordSetup
      ? 'Informe a nova senha para recuperar o acesso.'
      : 'Entre com e-mail e senha ou via SUAP.';

  const panelTitle = isInviteMode
    ? 'Senha do primeiro acesso'
    : requiresPasswordSetup
      ? 'Nova senha'
      : 'Entrar';

  const panelDescription = isInviteMode
    ? 'Crie uma senha com pelo menos 8 caracteres.'
    : requiresPasswordSetup
      ? 'Crie uma senha com pelo menos 8 caracteres.'
      : 'Informe seus dados de acesso.';

  const passwordSetupStatus = isInviteMode
    ? session?.user.email
      ? `Convite validado para ${session.user.email}.`
      : 'Convite validado.'
    : 'Sessão validada.';

  const handlePasswordSetupSuccess = () => {
    navigate(nextPath, { replace: true });
  };

  // Validação da sessão e login confirmado (aguardando o redirecionamento) usam a mesma tela de abertura do app.
  if (isLoading) {
    return <AppSplash label="Validando sessão" />;
  }

  if (session && !requiresPasswordSetup) {
    return (
      <AppSplash
        label="Login confirmado"
        description={session.user.email ? `Sessão ativa para ${session.user.email}. Redirecionando...` : 'Redirecionando...'}
      />
    );
  }

  const brandHeader = (
    <div
      data-testid="auth-brand-header"
      className="flex items-center justify-center gap-3 sm:gap-4"
    >
      <IfrnSignature height={36} className="shrink-0 sm:hidden" />
      <IfrnSignature height={40} className="hidden shrink-0 sm:block" />
      <span aria-hidden="true" className="h-8 w-px shrink-0 bg-border" />
      <div className="flex min-w-0 items-center gap-2">
        <LogoIcon size={32} className="shrink-0 hover:scale-100" />
        <div className="min-w-0 leading-tight">
          <p className="m-0 text-[14px] font-bold tracking-[-0.02em] text-foreground">SIAGES</p>
          <p className="m-0 mt-0.5 text-[10px] leading-[1.25] text-muted-foreground">
            Sistema Integrado de Administração
            <br />
            e Gestão Estratégica
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <main className="relative flex min-h-screen flex-col bg-background font-ui text-foreground">
      {/* Filete institucional: verde e vermelho da marca IF */}
      <div
        aria-hidden="true"
        data-testid="auth-brand-stripe"
        className="h-1 w-full shrink-0 bg-[linear-gradient(90deg,hsl(var(--brand-sky))_0_88%,hsl(var(--brand-red))_88%)]"
      />

      <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <div className="w-full max-w-[460px]">
          <div className="relative">
            {session ? (
              <SetupPasswordPanel
                header={brandHeader}
                title={panelTitle}
                description={panelDescription}
                submitLabel={isInviteMode ? 'Concluir cadastro' : 'Atualizar senha'}
                statusMessage={passwordSetupStatus}
                onSuccess={handlePasswordSetupSuccess}
              />
            ) : (
              <div className="space-y-4">
                <AuthPanel header={brandHeader} />
                <p className="text-center text-[13px] text-muted-foreground">
                  É fornecedor contratado?{' '}
                  <Link to="/portal-fornecedor" className="font-bold text-primary hover:underline">
                    Portal do Fornecedor
                  </Link>
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
