import { cn } from '@/lib/utils';

/**
 * Logo oficial do IFRN (assinatura horizontal "Instituto Federal de Educação, Ciência e Tecnologia /
 * Rio Grande do Norte"), servida de /brand/ifrn-logo.png com fundo transparente.
 */
type IfrnSignatureProps = {
  /** Altura do logo em px; a largura acompanha a proporção do arquivo. */
  height?: number;
  className?: string;
};

export function IfrnSignature({ height = 44, className }: IfrnSignatureProps) {
  return (
    <img
      src="/brand/ifrn-logo.png"
      alt="Instituto Federal do Rio Grande do Norte"
      height={height}
      style={{ height, width: 'auto' }}
      className={cn('block shrink-0 select-none', className)}
      draggable={false}
    />
  );
}
