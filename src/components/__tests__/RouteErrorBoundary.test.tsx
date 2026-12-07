import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouteErrorBoundary } from '@/components/RouteErrorBoundary';
import { resetReloadPendingForTests } from '@/lib/chunkReload';

function Quebra({ error }: { error: Error }): JSX.Element {
  throw error;
}

describe('RouteErrorBoundary', () => {
  const reload = vi.fn();

  beforeEach(() => {
    window.sessionStorage.clear();
    resetReloadPendingForTests();
    reload.mockReset();
    vi.stubGlobal('location', { ...window.location, reload });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('versão antiga após deploy: mostra carregamento e recarrega, sem piscar aviso de erro', () => {
    render(
      <RouteErrorBoundary>
        <Quebra error={new TypeError('Failed to fetch dynamically imported module: /assets/x.js')} />
      </RouteErrorBoundary>,
    );

    expect(screen.queryByText('Não foi possível abrir esta tela')).not.toBeInTheDocument();
    expect(screen.queryByText('O SIAGES foi atualizado')).not.toBeInTheDocument();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('se já recarregou há pouco e ainda falha, mostra o aviso com botão', () => {
    window.sessionStorage.setItem('siages:chunk-reload-at', String(Date.now()));
    render(
      <RouteErrorBoundary>
        <Quebra error={new TypeError('Failed to fetch dynamically imported module: /assets/x.js')} />
      </RouteErrorBoundary>,
    );

    expect(screen.getByText('O SIAGES foi atualizado')).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it('outros erros mostram o aviso da tela', () => {
    render(
      <RouteErrorBoundary>
        <Quebra error={new Error('falha qualquer')} />
      </RouteErrorBoundary>,
    );

    expect(screen.getByText('Não foi possível abrir esta tela')).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });
});
