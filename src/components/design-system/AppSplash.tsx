import { LogoIcon } from '@/components/Logo';
import { cn } from '@/lib/utils';

interface AppSplashProps {
  label?: string;
  description?: string;
  className?: string;
}

/**
 * Tela de abertura (antes do shell existir): logotipo, nome do sistema e barra indeterminada.
 * A mensagem (`label`/`description`) fica só para leitores de tela, sem frase visível.
 * Usada na carga inicial, na validação de sessão e em rotas fora do Layout.
 */
export function AppSplash({ label = 'Carregando...', description, className }: AppSplashProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn('flex min-h-dvh w-full flex-col items-center justify-center gap-5 bg-background px-6 text-center animate-fade-in', className)}
    >
      <div className="flex flex-col items-center gap-4">
        <LogoIcon size={96} className="h-20 w-20 hover:scale-100 sm:h-24 sm:w-24" />
        <span className="text-2xl font-extrabold tracking-[-0.04em] text-foreground sm:text-3xl">SIAGES</span>
      </div>
      <div className="loading-bar h-1 w-48 sm:w-56" aria-hidden="true" />
      {/* Texto só para leitores de tela: visualmente a abertura mostra apenas logotipo, nome e barra. */}
      <div className="sr-only">
        <p>{label}</p>
        {description ? <p>{description}</p> : null}
      </div>
    </div>
  );
}
