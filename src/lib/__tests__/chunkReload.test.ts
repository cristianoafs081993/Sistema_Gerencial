import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isChunkLoadError, reloadForNewVersion } from '@/lib/chunkReload';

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

describe('reloadForNewVersion', () => {
  const reload = vi.fn();

  beforeEach(() => {
    window.sessionStorage.clear();
    reload.mockReset();
    vi.stubGlobal('location', { ...window.location, reload });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('recarrega uma vez e não entra em laço', () => {
    expect(reloadForNewVersion(1_000_000)).toBe(true);
    expect(reloadForNewVersion(1_005_000)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('volta a recarregar depois da janela de proteção', () => {
    expect(reloadForNewVersion(1_000_000)).toBe(true);
    expect(reloadForNewVersion(1_000_000 + 31_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
