import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { RouteLoadingFallback } from '@/components/design-system/RouteLoadingFallback';
import { canReloadForNewVersion, isChunkLoadError, reloadForNewVersion } from '@/lib/chunkReload';

type Props = {
  children: ReactNode;
  /** Muda a cada navegação: limpa o erro ao trocar de tela. */
  resetKey?: string;
  mode?: 'screen' | 'content';
};

type State = { error: Error | null };

/**
 * Impede que uma falha ao abrir uma tela derrube o sistema inteiro (tela em branco).
 * Se a falha for de versão antiga após deploy, recarrega sozinho; senão, mostra um aviso
 * com botão para recarregar, mantendo menu e cabeçalho.
 */
export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Falha ao exibir a tela', error, info.componentStack);
    if (isChunkLoadError(error)) reloadForNewVersion();
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const isNewVersion = isChunkLoadError(error);
    // A página vai recarregar para a versão nova: mostra carregamento, sem piscar aviso de erro.
    if (isNewVersion && canReloadForNewVersion()) {
      return <RouteLoadingFallback mode={this.props.mode ?? 'content'} />;
    }
    return (
      <div
        role="alert"
        className={
          this.props.mode === 'screen'
            ? 'flex min-h-dvh items-center justify-center bg-background px-4'
            : 'flex min-h-[50vh] items-center justify-center px-4'
        }
      >
        <div className="w-full max-w-md rounded-xl border border-border bg-card px-6 py-8 text-center shadow-sm">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-warning/10 text-warning">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-4 text-base font-semibold text-foreground">
            {isNewVersion ? 'O SIAGES foi atualizado' : 'Não foi possível abrir esta tela'}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {isNewVersion
              ? 'Recarregue a página para usar a versão nova.'
              : 'Recarregue a página. Se o problema continuar, avise a equipe do SIAGES.'}
          </p>
          <Button className="mt-5" onClick={() => window.location.reload()}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Recarregar página
          </Button>
        </div>
      </div>
    );
  }
}
