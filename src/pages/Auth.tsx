import { useEffect } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { AuthPanel } from '@/components/auth/AuthPanel';
import { SetupPasswordPanel } from '@/components/auth/SetupPasswordPanel';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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

    const redirectTimer = window.setTimeout(() => {
      navigate(nextPath, { replace: true });
    }, 900);

    return () => window.clearTimeout(redirectTimer);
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

  return (
    <main className="relative flex min-h-screen flex-col bg-background font-ui text-foreground">
      {/* Filete institucional: verde e vermelho da marca IF */}
      <div
        aria-hidden="true"
        data-testid="auth-brand-stripe"
        className="h-1 w-full shrink-0 bg-[linear-gradient(90deg,hsl(var(--brand-sky))_0_88%,hsl(var(--brand-red))_88%)]"
      />

      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-[440px]">
          <div className="relative">
            {isLoading ? (
              <Card className="border-border-default/70 shadow-lg bg-card">
                <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-base font-semibold text-foreground">Validando sessão</p>
                    <p className="text-sm text-muted-foreground">Aguarde um instante.</p>
                  </div>
                </CardContent>
              </Card>
            ) : session ? (
              requiresPasswordSetup ? (
                <SetupPasswordPanel
                  title={panelTitle}
                  description={panelDescription}
                  submitLabel={isInviteMode ? 'Concluir cadastro' : 'Atualizar senha'}
                  statusMessage={passwordSetupStatus}
                  onSuccess={handlePasswordSetupSuccess}
                />
              ) : (
                <Card className="border-border-default/70 shadow-lg bg-card">
                  <CardContent className="space-y-5 py-10 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-foreground">
                      <CheckCircle2 className="h-6 w-6" />
                    </div>
                    <div className="space-y-2">
                      <p className="text-xl font-semibold text-foreground">Login confirmado</p>
                      <p className="text-sm leading-6 text-muted-foreground">
                        {session.user.email ? `Sessão ativa para ${session.user.email}.` : 'Sessão ativa.'}
                      </p>
                      <p className="text-sm font-medium text-primary">Redirecionando...</p>
                    </div>

                    <Button asChild className="w-full">
                      <Link to={nextPath}>Continuar</Link>
                    </Button>
                  </CardContent>
                </Card>
              )
            ) : (
              <div className="space-y-4">
                <AuthPanel />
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

      <footer
        data-testid="auth-brand-footer"
        className="flex items-center justify-center gap-3 px-3 pb-6 pt-2 sm:gap-5 sm:pb-8"
      >
        <IfrnSignature cell={7} className="sm:hidden" />
        <IfrnSignature cell={8} className="hidden sm:inline-flex" />
        <span aria-hidden="true" className="h-8 w-px bg-border sm:h-9" />
        <div className="flex items-center gap-2 sm:gap-2.5">
          <LogoIcon size={36} className="hover:scale-100" />
          <div className="leading-tight">
            <p className="m-0 text-[13px] font-extrabold tracking-[-0.03em] text-foreground sm:text-[15px]">SIAGES</p>
            <p className="m-0 mt-0.5 text-[9.5px] leading-[1.3] text-muted-foreground sm:text-[11px]">
              Sistema Integrado de Administração
              <br />
              e Gestão Estratégica
            </p>
          </div>
        </div>
      </footer>
    </main>
  );
}
