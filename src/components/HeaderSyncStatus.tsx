import type { ReactNode } from 'react';

/**
 * Aviso de atualização dos dados no cabeçalho. Some abaixo de `md`, onde não há espaço ao lado do
 * menu e da busca; em telas médias corta com reticências e o texto completo fica no `title`.
 */
export function HeaderSyncStatus({
  children,
  title,
  'data-testid': testId,
}: {
  children: ReactNode;
  title?: string;
  'data-testid'?: string;
}) {
  return (
    <span
      className="hidden max-w-[240px] truncate text-xs text-muted-foreground md:block 2xl:max-w-none"
      title={title}
      data-testid={testId}
    >
      {children}
    </span>
  );
}
