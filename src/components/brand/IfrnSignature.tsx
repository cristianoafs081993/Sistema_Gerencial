import { cn } from '@/lib/utils';

/**
 * Assinatura horizontal do IFRN (símbolo dos Institutos Federais + "Instituto Federal / Rio Grande do Norte").
 * Desenhada a partir do Manual de Aplicação da Marca IF: grade 3x4, verde Pantone 362 C (#2F9E41),
 * círculo vermelho Pantone 187 C (#CD191E) e tipografia Open Sans.
 * Substituir pelo arquivo oficial da ASCE/IFRN quando disponível.
 */
const IF_GRID = ['o', 'q', 'q', 'q', 'q', 'x', 'q', 'q', 'q', 'q', 'q', 'x'] as const;

type IfrnSignatureProps = {
  /** Lado de cada quadrado do símbolo, em px. O texto acompanha a escala. */
  cell?: number;
  /** Versão negativa (branca) para fundos escuros. */
  negative?: boolean;
  className?: string;
};

export function IfrnSymbol({ cell = 8, negative = false, className }: Omit<IfrnSignatureProps, 'className'> & { className?: string }) {
  const gap = cell * 0.22;
  return (
    <span
      aria-hidden="true"
      className={cn('grid shrink-0', className)}
      style={{ gridTemplateColumns: `repeat(3, ${cell}px)`, gridAutoRows: `${cell}px`, gap }}
    >
      {IF_GRID.map((kind, index) => (
        <span
          key={index}
          style={{
            borderRadius: kind === 'o' ? '50%' : cell * 0.14,
            background:
              kind === 'x' ? 'transparent' : negative ? '#FFFFFF' : kind === 'o' ? '#CD191E' : '#2F9E41',
          }}
        />
      ))}
    </span>
  );
}

export function IfrnSignature({ cell = 8, negative = false, className }: IfrnSignatureProps) {
  return (
    <span
      role="img"
      aria-label="Instituto Federal do Rio Grande do Norte"
      className={cn('inline-flex items-center', negative ? 'text-white' : 'text-[#111]', className)}
      style={{ gap: cell * 1.1, fontFamily: "'Open Sans', Arial, sans-serif", lineHeight: 1 }}
    >
      <IfrnSymbol cell={cell} negative={negative} />
      <span aria-hidden="true">
        <span className="block font-extrabold tracking-[0.01em]" style={{ fontSize: cell * 1.08 }}>
          INSTITUTO FEDERAL
        </span>
        <span className="block" style={{ fontSize: cell * 0.92, marginTop: cell * 0.22 }}>
          Rio Grande do Norte
        </span>
      </span>
    </span>
  );
}
