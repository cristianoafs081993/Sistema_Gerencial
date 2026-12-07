import { LogoIcon } from '@/components/Logo';
import { cn } from '@/lib/utils';

interface AppSplashProps {
  label?: string;
  description?: string;
  className?: string;
}

/**
 * Tela de abertura (antes do shell existir): só o logotipo dentro de um anel girando.
 * A mensagem (`label`/`description`) fica só para leitores de tela.
 * Com `prefers-reduced-motion`, o anel fica parado.
 * Usada na carga inicial, na validação de sessão e em rotas fora do Layout.
 */
export function AppSplash({ label = 'Carregando...', description, className }: AppSplashProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn('flex min-h-dvh w-full flex-col items-center justify-center bg-background px-6 text-center animate-fade-in', className)}
    >
      <div className="relative flex h-28 w-28 items-center justify-center" aria-hidden="true">
        <svg viewBox="0 0 112 112" className="absolute inset-0 h-full w-full">
          <circle cx="56" cy="56" r="50" fill="none" className="stroke-border" strokeWidth="5" />
          <circle
            cx="56"
            cy="56"
            r="50"
            fill="none"
            className="splash-ring stroke-brand-sky"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray="80 235"
          />
        </svg>
        <LogoIcon size={62} className="h-[62px] w-[62px] hover:scale-100" />
      </div>

      {/* Texto só para leitores de tela: a parte visual é decorativa. */}
      <div className="sr-only">
        <p>SIAGES</p>
        <p>{label}</p>
        {description ? <p>{description}</p> : null}
      </div>
    </div>
  );
}
