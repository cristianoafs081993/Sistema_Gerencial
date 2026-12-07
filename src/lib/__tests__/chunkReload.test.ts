import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  canReloadForNewVersion,
  installPreloadErrorHandler,
  isChunkLoadError,
  isReloadPending,
  lazyWithReload,
  reloadForNewVersion,
  resetReloadPendingForTests,
} from '@/lib/chunkReload';

describe('isChunkLoadError', () => {
  it('reconhece falhas de arquivo de tela ausente após deploy', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://siages.com.br/assets/Contratos-abc.js'))).toBe(true);
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/x.css'))).toBe(true);
    expect(isChunkLoadError(Object.assign(new Error('x'), { name: 'ChunkLoadError' }))).toBe(true);
  });

  it('não confunde outros erros com versão nova', () => {
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
});

describe('recarga para a versão nova', () => {
  const reload = vi.fn();

  beforeEach(() => {
    window.sessionStorage.clear();
    resetReloadPendingForTests();
    reload.mockReset();
    vi.stubGlobal('location', { ...window.location, reload });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('recarrega uma única vez por página, mesmo com várias telas falhando', () => {
    expect(reloadForNewVersion(1_000_000)).toBe(true);
    expect(reloadForNewVersion(1_000_100)).toBe(true);
    expect(isReloadPending()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('não entra em laço: depois de recarregar, nova falha em menos de 30 s não recarrega', () => {
    window.sessionStorage.setItem('siages:chunk-reload-at', '1000000');
    expect(canReloadForNewVersion(1_005_000)).toBe(false);
    expect(reloadForNewVersion(1_005_000)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(canReloadForNewVersion(1_031_000)).toBe(true);
    expect(reloadForNewVersion(1_031_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('vite:preloadError recarrega sem cancelar o evento (o erro segue para a tela)', () => {
    installPreloadErrorHandler();
    const event = Object.assign(new Event('vite:preloadError', { cancelable: true }), {
      payload: new TypeError('Failed to fetch dynamically imported module: /assets/x.js'),
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('lazyWithReload fica carregando (sem erro) enquanto a página recarrega', async () => {
    const factory = vi.fn().mockRejectedValue(new TypeError('Failed to fetch dynamically imported module: /assets/x.js'));
    const Lazy = lazyWithReload(factory) as unknown as { _payload: unknown; _init: (payload: unknown) => unknown };
    let thrown: unknown;
    try {
      Lazy._init(Lazy._payload);
    } catch (value) {
      thrown = value;
    }
    expect(thrown).toBeInstanceOf(Promise);
    const settled = await Promise.race([
      (thrown as Promise<unknown>).then(() => 'resolveu', () => 'rejeitou'),
      new Promise((resolve) => setTimeout(() => resolve('pendente'), 20)),
    ]);
    expect(settled).toBe('pendente');
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
