// Liga o núcleo de observabilidade (src/lib/usageTelemetry.ts) ao navegador e ao Supabase.
import { getSupabaseEnv } from '@/lib/env';
import { subscribeSupabaseRequests } from '@/lib/supabaseFetchObserver';
import { describeClient, UsageTracker, USAGE_FLUSH_MS, USAGE_TICK_MS, type UsageBatchPayload } from '@/lib/usageTelemetry';

let accessToken: string | null = null;
let tracker: UsageTracker | null = null;

function safeLocalStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Envia o lote direto ao PostgREST; `keepalive` permite enviar ao fechar a aba. */
export async function sendUsageBatch(payload: UsageBatchPayload, options: { keepalive: boolean }) {
  const token = accessToken;
  if (!token) return;
  const { url, anonKey } = getSupabaseEnv();
  const response = await fetch(`${url}/rest/v1/rpc/record_usage_batch`, {
    method: 'POST',
    keepalive: options.keepalive,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_payload: payload }),
  });
  if (!response.ok) throw new Error(`record_usage_batch ${response.status}`);
}

export function setUsageAccessToken(token: string | null) {
  accessToken = token;
}

export function getUsageTracker() {
  if (!tracker) {
    tracker = new UsageTracker({
      send: sendUsageBatch,
      storage: safeLocalStorage(),
      client:
        typeof navigator !== 'undefined'
          ? describeClient(navigator.userAgent, typeof window !== 'undefined' ? window.innerWidth : 1280)
          : undefined,
    });
  }
  return tracker;
}

/** Encerra a sessão de uso antes do logout (ainda com o token válido). */
export async function endUsageSessionForLogout() {
  if (!tracker?.isStarted) return;
  try {
    await tracker.end('logout');
  } catch {
    // Melhor-esforço.
  }
}

function fileExtension(value: string) {
  const clean = value.split(/[?#]/)[0];
  const match = clean.match(/\.([A-Za-z0-9]{1,8})$/);
  return match ? match[1].toLowerCase() : 'arquivo';
}

function errorMessage(value: unknown) {
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value)?.slice(0, 300) ?? 'Erro desconhecido';
  } catch {
    return 'Erro desconhecido';
  }
}

function scriptName(filename?: string) {
  if (!filename) return undefined;
  try {
    return new URL(filename, window.location.href).pathname.split('/').pop() || undefined;
  } catch {
    return undefined;
  }
}

/** Ruído conhecido dos navegadores que não indica defeito do sistema. */
const IGNORED_ERRORS = [/ResizeObserver loop/i, /^Script error\.?$/i];

/**
 * Instala os ouvintes do navegador para a sessão atual e devolve a função de limpeza.
 * `getScreenId` é lido no momento de cada evento.
 */
export function installUsageTelemetry(currentTracker: UsageTracker, getScreenId: () => string | null) {
  const cleanups: Array<() => void> = [];
  const on = <K extends keyof WindowEventMap>(target: Window, type: K, handler: (event: WindowEventMap[K]) => void, options?: AddEventListenerOptions) => {
    target.addEventListener(type, handler as EventListener, options);
    cleanups.push(() => target.removeEventListener(type, handler as EventListener, options));
  };

  let lastMoveAt = 0;
  const activity = () => currentTracker.markActivity();
  const move = () => {
    const now = Date.now();
    if (now - lastMoveAt < 5_000) return;
    lastMoveAt = now;
    currentTracker.markActivity();
  };

  on(window, 'pointerdown', activity, { passive: true, capture: true });
  on(window, 'keydown', activity, { passive: true, capture: true });
  on(window, 'wheel', move, { passive: true, capture: true });
  on(window, 'scroll', move, { passive: true, capture: true });
  on(window, 'pointermove', move, { passive: true, capture: true });
  on(window, 'focus', activity);

  const visibility = () => {
    const visible = document.visibilityState === 'visible';
    currentTracker.setVisible(visible);
    if (!visible) void currentTracker.flush({ keepalive: true });
  };
  document.addEventListener('visibilitychange', visibility);
  cleanups.push(() => document.removeEventListener('visibilitychange', visibility));

  on(window, 'pagehide', () => {
    void currentTracker.end('closed');
  });

  // Erros de tela.
  on(window, 'error', (event) => {
    const message = event.message || errorMessage(event.error);
    if (IGNORED_ERRORS.some((pattern) => pattern.test(message))) return;
    currentTracker.recordError({
      kind: 'js_error',
      message,
      detail: { file: scriptName(event.filename), line: event.lineno || undefined, path: window.location.pathname },
    });
  });
  on(window, 'unhandledrejection', (event) => {
    const message = errorMessage(event.reason);
    if (IGNORED_ERRORS.some((pattern) => pattern.test(message))) return;
    currentTracker.recordError({ kind: 'unhandled_rejection', message, detail: { path: window.location.pathname } });
  });

  // Funções e RPCs: uso, falhas e duração. Tabelas: só falhas do servidor ou de rede.
  cleanups.push(
    subscribeSupabaseRequests((request) => {
      if (request.aborted) return;
      const serverOrNetworkFailure = request.status === 0 || request.status >= 500;
      if (request.kind !== 'rest') {
        currentTracker.recordFeature({
          kind: request.kind,
          name: request.name,
          context: getScreenId() ?? '',
          ok: request.ok,
          durationMs: request.durationMs,
        });
      }
      if (serverOrNetworkFailure) {
        currentTracker.recordError({
          kind: 'request_failure',
          message: `${request.kind}:${request.name} ${request.status === 0 ? 'sem resposta' : `HTTP ${request.status}`}`,
          detail: { kind: request.kind, name: request.name, status: request.status, duration_ms: request.durationMs },
        });
      }
    }),
  );

  // Exportações: qualquer download disparado por link (inclui XLSX.writeFile e CSVs gerados na tela).
  const counted = new WeakSet<HTMLAnchorElement>();
  const recordDownload = (anchor: HTMLAnchorElement) => {
    if (counted.has(anchor)) return;
    counted.add(anchor);
    currentTracker.recordFeature({
      kind: 'export',
      name: fileExtension(anchor.getAttribute('download') || anchor.href || ''),
      context: getScreenId() ?? '',
    });
  };
  const originalClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function patchedClick(this: HTMLAnchorElement) {
    if (this.hasAttribute('download')) recordDownload(this);
    return originalClick.call(this);
  };
  cleanups.push(() => {
    HTMLAnchorElement.prototype.click = originalClick;
  });
  const clickCapture = (event: MouseEvent) => {
    const anchor = (event.target as Element | null)?.closest?.('a[download]') as HTMLAnchorElement | null;
    if (anchor) recordDownload(anchor);
  };
  document.addEventListener('click', clickCapture, true);
  cleanups.push(() => document.removeEventListener('click', clickCapture, true));

  // Carregamento inicial da página (uma vez por carregamento).
  try {
    const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const loadMs = navigation ? Math.round(navigation.domContentLoadedEventEnd || navigation.responseEnd) : 0;
    if (loadMs > 0) currentTracker.recordFeature({ kind: 'page_load', name: 'inicial', context: getScreenId() ?? '', durationMs: loadMs });
  } catch {
    // Navegador sem Navigation Timing.
  }

  const tickTimer = window.setInterval(() => currentTracker.tick(), USAGE_TICK_MS);
  const flushTimer = window.setInterval(() => void currentTracker.flush(), USAGE_FLUSH_MS);
  cleanups.push(() => {
    window.clearInterval(tickTimer);
    window.clearInterval(flushTimer);
  });

  return () => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  };
}
