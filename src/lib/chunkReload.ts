import { lazy, type ComponentType } from 'react';

/**
 * Depois de um deploy, os arquivos JS da versão anterior deixam de existir no servidor.
 * Uma aba aberta antes do deploy, ao abrir uma tela nova, tenta baixar um desses arquivos
 * e falha ("Failed to fetch dynamically imported module"). Sem tratamento, a tela não
 * carrega até o usuário dar refresh. Aqui a página recarrega sozinha uma vez, já na
 * versão nova, no endereço que o usuário clicou.
 */

const RELOAD_KEY = 'siages:chunk-reload-at';
/** Não recarregar de novo dentro desta janela, para nunca entrar em laço. */
const RELOAD_GUARD_MS = 30_000;

const CHUNK_ERROR_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /unable to preload css/i,
  /loading (css )?chunk [\w-]+ failed/i,
  /'text\/html' is not a valid javascript mime type/i,
  /expected a javascript.*module script/i,
];

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name = (error as { name?: unknown }).name;
  if (name === 'ChunkLoadError') return true;
  const message = error instanceof Error ? error.message : String(error);
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

function readLastReload(): number {
  try {
    return Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

/** Já pedimos a recarga nesta página: as telas só esperam, sem mostrar aviso de erro. */
let reloadPending = false;

export function isReloadPending() {
  return reloadPending;
}

/** Só para testes. */
export function resetReloadPendingForTests() {
  reloadPending = false;
}

/** Haveria recarga agora (nenhuma outra por este motivo nos últimos segundos)? */
export function canReloadForNewVersion(now: number = Date.now()) {
  return reloadPending || now - readLastReload() >= RELOAD_GUARD_MS;
}

/**
 * Recarrega a página se não houve outra recarga por este motivo nos últimos segundos.
 * Retorna `true` quando a recarga foi disparada (ou já estava em andamento nesta página).
 */
export function reloadForNewVersion(now: number = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  if (reloadPending) return true;
  if (now - readLastReload() < RELOAD_GUARD_MS) return false;
  reloadPending = true;
  try {
    window.sessionStorage.setItem(RELOAD_KEY, String(now));
  } catch {
    // sessionStorage indisponível: recarrega mesmo assim; o guard só evita laço.
  }
  window.location.reload();
  return true;
}

/** Promessa que nunca resolve: mantém o carregamento na tela enquanto a página recarrega. */
const pendingForever = <T,>() => new Promise<T>(() => undefined);

/**
 * `React.lazy` que, quando o arquivo da tela não existe mais (deploy novo), recarrega a
 * página em vez de deixar a tela em branco. Outros erros seguem para o ErrorBoundary.
 */
export function lazyWithReload<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (error) {
      if (isChunkLoadError(error) && reloadForNewVersion()) {
        return pendingForever<{ default: T }>();
      }
      throw error;
    }
  });
}

/**
 * Erros de pré-carregamento do Vite (CSS ou JS de dependência da tela).
 * Não chamamos `preventDefault()`: com ele o Vite engole o erro e o `import()` resolve
 * `undefined`, o React.lazy quebra e o aviso "Não foi possível abrir esta tela" pisca
 * antes da recarga. O erro segue para o `lazyWithReload`, que espera a recarga.
 */
export function installPreloadErrorHandler() {
  if (typeof window === 'undefined') return;
  window.addEventListener('vite:preloadError', (event) => {
    const payload = (event as Event & { payload?: unknown }).payload;
    if (payload === undefined || isChunkLoadError(payload)) reloadForNewVersion();
  });
}
