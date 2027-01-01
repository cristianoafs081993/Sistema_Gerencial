import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const reloadForNewVersion = vi.hoisted(() => vi.fn(() => true));
vi.mock('@/lib/chunkReload', () => ({ reloadForNewVersion }));

import {
  checkForNewVersion,
  handleNavigation,
  installNewVersionWatch,
  resetNewVersionWatchForTests,
} from '@/lib/newVersionWatch';

const html = (entry: string) => `<script type="module" crossorigin src="/assets/${entry}"></script>`;
const fetchMock = vi.fn();

beforeEach(() => {
  resetNewVersionWatchForTests();
  reloadForNewVersion.mockClear();
  fetchMock.mockReset().mockImplementation(async () => new Response(html('index-nova_2.js')));
  vi.stubGlobal('fetch', fetchMock);
  document.head.innerHTML = '';
  const script = document.createElement('script');
  script.setAttribute('type', 'module');
  script.setAttribute('src', '/assets/index-velha-1.js');
  document.head.appendChild(script);
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.head.innerHTML = '';
});

describe('aba aberta antes de um deploy', () => {
  it('recarrega na troca de módulo quando há versão nova publicada', async () => {
    expect(await checkForNewVersion()).toBe(true);
    expect(handleNavigation('/contratos', '/irps')).toBe(true);
    expect(reloadForNewVersion).toHaveBeenCalledTimes(1);
  });

  it('não recarrega dentro do mesmo módulo, para não perder edição', async () => {
    await checkForNewVersion();
    expect(handleNavigation('/pesquisa-precos', '/pesquisa-precos/123')).toBe(false);
    expect(reloadForNewVersion).not.toHaveBeenCalled();
  });

  it('não recarrega na mesma versão, sem rede ou com resposta de erro', async () => {
    fetchMock.mockResolvedValueOnce(new Response(html('index-velha-1.js')));
    expect(await checkForNewVersion(100_000)).toBe(false);
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    expect(await checkForNewVersion(200_000)).toBe(false);
    fetchMock.mockResolvedValueOnce(new Response(html('index-nova_2.js'), { status: 503 }));
    expect(await checkForNewVersion(300_000)).toBe(false);
    handleNavigation('/contratos', '/irps');
    expect(reloadForNewVersion).not.toHaveBeenCalled();
  });

  it('verifica ao voltar para a aba, no máximo uma vez por minuto, e nunca em desenvolvimento', async () => {
    const uninstall = installNewVersionWatch();
    fetchMock.mockImplementation(async () => new Response(html('index-velha-1.js')));
    document.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    uninstall();

    resetNewVersionWatchForTests();
    document.head.innerHTML = '';
    await checkForNewVersion();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
