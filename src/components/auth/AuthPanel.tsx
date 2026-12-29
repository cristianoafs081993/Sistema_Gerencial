import { useState, type ReactNode } from 'react';
import { Eye, EyeOff, GraduationCap, Loader2, LockKeyhole, Mail } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { AppSplash } from '@/components/design-system/AppSplash';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { normalizeNextPath } from '@/lib/auth';
import { buildSuapAuthorizeUrl, createSuapLoginState } from '@/lib/suapAuth';

type AuthPanelProps = {
  /** Quando omitido, o cartão mostra só as ações de login (tela de login enxuta). */
  title?: string;
  description?: string;
  /** Cabeçalho institucional opcional exibido no topo interno do cartão. */
  header?: ReactNode;
};

export function AuthPanel({ title, description, header }: AuthPanelProps) {
  const { signInWithPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [searchParams] = useSearchParams();
  const requestedNextPath = searchParams.get('next');
  const nextPath = normalizeNextPath(requestedNextPath);

  const handleLogin = async () => {
    const normalizedEmail = email.trim();
    if (!normalizedEmail || !password) {
      toast.error('Informe e-mail e senha para entrar.');
      return;
    }

    setIsSubmitting(true);

    try {
      const error = await signInWithPassword(normalizedEmail, password);
      if (error) {
        throw error;
      }

      toast.success('Login realizado com sucesso.');
      setPassword('');
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'Falha ao autenticar no Supabase.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSuapLogin = () => {
    localStorage.setItem('suap_login_next', nextPath);
    const suapAuthUrl = buildSuapAuthorizeUrl({ state: createSuapLoginState() });
    window.location.href = suapAuthUrl;
  };

  return (
    <>
      {/* Depois de clicar em Entrar, a mesma tela de abertura do app cobre o formulário (que segue montado para manter os campos se o login falhar). */}
      {isSubmitting ? <AppSplash label="Entrando" className="fixed inset-0 z-50" /> : null}
      <Card className="border-border bg-card shadow-md">
        {header ? (
          <div className="border-b border-border px-6 py-5 sm:px-8">
            {header}
          </div>
        ) : null}
        {title ? (
          <CardHeader className="space-y-2 pb-2">
            <CardTitle className="text-2xl font-extrabold tracking-tight text-foreground">{title}</CardTitle>
            {description ? <CardDescription className="text-sm font-medium text-muted-foreground">{description}</CardDescription> : null}
          </CardHeader>
        ) : null}
        <CardContent className={title ? 'space-y-4' : 'space-y-4 px-6 pb-6 pt-6 sm:px-8 sm:pb-8 sm:pt-6'}>
          <div className="space-y-2">
            <label htmlFor="auth-email" className="text-sm font-semibold text-foreground">
              E-mail
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/70" />
              <Input
                id="auth-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="nome@ifrn.edu.br"
                autoComplete="email"
                className="h-11 pl-9"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="auth-password" className="text-sm font-semibold text-foreground">
              Senha
            </label>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/70" />
              <Input
                id="auth-password"
                type={isPasswordVisible ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Sua senha"
                autoComplete="current-password"
                className="h-11 pl-9 pr-12"
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    void handleLogin();
                  }
                }}
              />
              <button
                type="button"
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label={isPasswordVisible ? 'Ocultar senha' : 'Mostrar senha'}
                aria-controls="auth-password"
                aria-pressed={isPasswordVisible}
                disabled={isSubmitting}
                onClick={() => setIsPasswordVisible((current) => !current)}
              >
                {isPasswordVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            className="h-11 w-full text-[15px] font-bold"
            disabled={isSubmitting}
            onClick={() => void handleLogin()}
          >
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {isSubmitting ? 'Entrando...' : 'Entrar'}
          </Button>

          <div className="flex items-center gap-3 py-1" role="separator" aria-label="ou">
            <div className="h-px flex-1 bg-border" />
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">ou</span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <Button
            type="button"
            onClick={handleSuapLogin}
            className="h-11 w-full gap-2 text-[15px] font-bold"
          >
            <GraduationCap className="h-5 w-5" />
            Entrar com SUAP
          </Button>
        </CardContent>
      </Card>
    </>
  );
}
