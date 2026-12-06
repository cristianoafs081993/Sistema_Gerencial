import { LogoIcon } from '@/components/Logo';
import { cn } from '@/lib/utils';

interface AppSplashProps {
  label?: string;
  description?: string;
  className?: string;
}

/** Fontes que acendem em sequência enquanto o sistema carrega. */
const SPLASH_SOURCES = ['SUAP', 'SIAFI', 'Comprasnet'] as const;

/** Frases que se revezam abaixo das fontes (decorativas: o leitor de tela recebe `label`). */
const SPLASH_MESSAGES = [
  'Consultando processos no SUAP…',
  'Lendo empenhos no SIAFI…',
  'Buscando atas no Comprasnet…',
] as const;

/**
 * Tela de abertura (antes do shell existir): logotipo dentro de um anel girando,
 * as fontes de dados (SUAP, SIAFI, Comprasnet) acendendo em sequência e frases que se revezam.
 * A mensagem (`label`/`description`) fica só para leitores de tela.
 * Com `prefers-reduced-motion`, tudo fica parado: fontes acesas e a primeira frase visível.
 * Usada na carga inicial, na validação de sessão e em rotas fora do Layout.
 */
export function AppSplash({ label = 'Carregando...', description, className }: AppSplashProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn('flex min-h-dvh w-full flex-col items-center justify-center gap-7 bg-background px-6 text-center animate-fade-in', className)}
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

      <div className="flex flex-wrap justify-center gap-2" aria-hidden="true">
        {SPLASH_SOURCES.map((source, index) => (
          <span
            key={source}
            className="splash-source inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-[13px] font-bold"
            style={{ animationDelay: `${index * 0.6}s` }}
          >
            <span className="splash-source__dot h-2 w-2 rounded-full" />
            {source}
          </span>
        ))}
      </div>

      <div className="relative h-[22px] w-[min(20rem,100%)] text-sm font-semibold text-muted-foreground" aria-hidden="true">
        {SPLASH_MESSAGES.map((message, index) => (
          <span key={message} className="splash-message" style={{ animationDelay: `${index * 2.5}s` }}>
            {message}
          </span>
        ))}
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
