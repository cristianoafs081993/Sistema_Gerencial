// Núcleo da observabilidade de uso do site (sem dependência de React ou do DOM global).
//
// - Sessão de uso: um id compartilhado entre as abas do navegador (localStorage). Depois de 30 min
//   sem atividade, a próxima atividade abre uma sessão nova.
// - Tempo ativo: só conta com a aba visível e interação nos últimos 5 min, atribuído à tela atual.
// - O que foi acumulado vai ao servidor em lote (record_usage_batch) a cada minuto e ao sair da página.

export const USAGE_SESSION_STORAGE_KEY = 'siages.usage.session';
export const USAGE_SESSION_IDLE_MS = 30 * 60 * 1000;
export const USAGE_ACTIVITY_WINDOW_MS = 5 * 60 * 1000;
export const USAGE_TICK_MS = 15 * 1000;
export const USAGE_FLUSH_MS = 60 * 1000;
const MAX_TICK_GAP_MS = 2 * USAGE_TICK_MS;
const ERROR_DEDUPE_MS = 10 * 60 * 1000;
const MAX_ERRORS_PER_PAGE = 20;
const MAX_PENDING_ERRORS = 20;

export type UsageFeatureKind = 'edge_function' | 'rpc' | 'export' | 'page_load';
export type UsageErrorKind = 'js_error' | 'unhandled_rejection' | 'request_failure';
export type UsageEndReason = 'logout' | 'closed';

export type UsageClientInfo = {
  device_type: 'desktop' | 'mobile' | 'tablet';
  browser: string;
  os: string;
};

export type UsageBatchPayload = {
  session_id: string;
  end_reason?: UsageEndReason;
  client?: UsageClientInfo;
  screens: Array<{ screen_id: string; visits: number; active_seconds: number }>;
  features: Array<{
    source: 'web';
    kind: UsageFeatureKind;
    name: string;
    context: string;
    uses: number;
    failures: number;
    total_duration_ms: number;
    max_duration_ms: number;
    last_used_at: string;
  }>;
  errors: Array<{ kind: UsageErrorKind; message: string; screen_id?: string; detail?: Record<string, unknown> }>;
};

export type UsageTrackerDeps = {
  send: (payload: UsageBatchPayload, options: { keepalive: boolean }) => Promise<void>;
  now?: () => number;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  randomId?: () => string;
  client?: UsageClientInfo;
};

export function describeClient(userAgent: string, viewportWidth = 1280): UsageClientInfo {
  const ua = userAgent || '';
  const isTablet = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
  const isMobile = !isTablet && (/Mobi|iPhone|Android/i.test(ua) || viewportWidth < 640);

  let browser = 'Outro';
  if (/Edg\//.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Chrome\//.test(ua) || /CriOS\//.test(ua)) browser = 'Chrome';
  else if (/Safari\//.test(ua)) browser = 'Safari';

  let os = 'Outro';
  if (/Windows/.test(ua)) os = 'Windows';
  else if (/Android/.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iOS/.test(ua)) os = 'iOS';
  else if (/Mac OS X|Macintosh/.test(ua)) os = 'macOS';
  else if (/Linux|X11/.test(ua)) os = 'Linux';

  return { device_type: isTablet ? 'tablet' : isMobile ? 'mobile' : 'desktop', browser, os };
}

type StoredSession = { id: string; lastActivityAt: number };

function readStoredSession(storage: UsageTrackerDeps['storage']): StoredSession | null {
  if (!storage) return null;
  try {
    const parsed = JSON.parse(storage.getItem(USAGE_SESSION_STORAGE_KEY) || 'null') as StoredSession | null;
    if (parsed && typeof parsed.id === 'string' && Number.isFinite(parsed.lastActivityAt)) return parsed;
  } catch {
    // Valor corrompido: abre sessão nova.
  }
  return null;
}

function writeStoredSession(storage: UsageTrackerDeps['storage'], value: StoredSession) {
  try {
    storage?.setItem(USAGE_SESSION_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Sem armazenamento (aba anônima, cota): a sessão fica só nesta aba.
  }
}

/** Retorna o id de sessão compartilhado pelas abas, renovando-o depois de 30 min sem atividade. */
export function resolveUsageSessionId(
  storage: UsageTrackerDeps['storage'],
  now: number,
  createId: () => string,
): { id: string; isNew: boolean } {
  const stored = readStoredSession(storage);
  if (stored && now - stored.lastActivityAt <= USAGE_SESSION_IDLE_MS) {
    return { id: stored.id, isNew: false };
  }
  const id = createId();
  writeStoredSession(storage, { id, lastActivityAt: now });
  return { id, isNew: true };
}

function defaultRandomId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // Fallback RFC 4122 v4 para navegadores antigos.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

type FeatureBucket = UsageBatchPayload['features'][number];

export class UsageTracker {
  private readonly deps: Required<Omit<UsageTrackerDeps, 'client'>> & { client?: UsageClientInfo };
  private sessionId: string | null = null;
  private clientSent = false;
  private screenId: string | null = null;
  private lastTickAt = 0;
  private lastActivityAt = 0;
  private lastStoredActivityAt = 0;
  private visible = true;
  private screenMs = new Map<string, number>();
  private screenVisits = new Map<string, number>();
  private features = new Map<string, FeatureBucket>();
  private errors: UsageBatchPayload['errors'] = [];
  private errorSeenAt = new Map<string, number>();
  private errorsThisPage = 0;
  private flushing: Promise<void> | null = null;
  private started = false;

  constructor(deps: UsageTrackerDeps) {
    this.deps = {
      send: deps.send,
      now: deps.now ?? (() => Date.now()),
      storage: deps.storage ?? null,
      randomId: deps.randomId ?? defaultRandomId,
      client: deps.client,
    };
  }

  get currentSessionId() {
    return this.sessionId;
  }

  get isStarted() {
    return this.started;
  }

  /** Abre (ou retoma) a sessão compartilhada e envia o primeiro sinal. */
  start(visible = true) {
    if (this.started) return;
    const now = this.deps.now();
    this.started = true;
    this.visible = visible;
    this.lastTickAt = now;
    this.lastActivityAt = now;
    this.sessionId = resolveUsageSessionId(this.deps.storage, now, this.deps.randomId).id;
    this.touchStoredSession(now, true);
    void this.flush();
  }

  setVisible(visible: boolean) {
    this.tick();
    this.visible = visible;
    if (visible) this.markActivity();
  }

  markActivity() {
    const now = this.deps.now();
    const idleFor = now - this.lastActivityAt;
    // Volta depois de um tempo parado: o tempo parado não conta como ativo.
    if (idleFor > USAGE_ACTIVITY_WINDOW_MS) this.lastTickAt = now;
    this.lastActivityAt = now;
    if (!this.started) return;
    // Mais de 30 min parado: abre sessão nova (ou adota a que outra aba já abriu).
    if (idleFor > USAGE_SESSION_IDLE_MS) {
      this.sessionId = resolveUsageSessionId(this.deps.storage, now, this.deps.randomId).id;
      this.touchStoredSession(now, true);
      return;
    }
    this.touchStoredSession(now);
  }

  /** Acumula o tempo ativo desde o último tique na tela atual. */
  tick() {
    const now = this.deps.now();
    const gap = Math.min(Math.max(now - this.lastTickAt, 0), MAX_TICK_GAP_MS);
    this.lastTickAt = now;
    if (!this.started || !this.visible || !this.screenId) return;
    if (now - this.lastActivityAt > USAGE_ACTIVITY_WINDOW_MS) return;
    this.screenMs.set(this.screenId, (this.screenMs.get(this.screenId) ?? 0) + gap);
  }

  setScreen(screenId: string | null) {
    if (screenId === this.screenId) return;
    this.tick();
    this.screenId = screenId;
    if (screenId) this.screenVisits.set(screenId, (this.screenVisits.get(screenId) ?? 0) + 1);
    this.markActivity();
  }

  recordFeature(input: { kind: UsageFeatureKind; name: string; context?: string; ok?: boolean; durationMs?: number }) {
    const name = input.name.slice(0, 80);
    const context = (input.context ?? '').slice(0, 40);
    const key = `${input.kind}|${name}|${context}`;
    const duration = Math.max(0, Math.round(input.durationMs ?? 0));
    const bucket = this.features.get(key) ?? {
      source: 'web' as const,
      kind: input.kind,
      name,
      context,
      uses: 0,
      failures: 0,
      total_duration_ms: 0,
      max_duration_ms: 0,
      last_used_at: '',
    };
    bucket.uses += 1;
    if (input.ok === false) bucket.failures += 1;
    bucket.total_duration_ms += duration;
    bucket.max_duration_ms = Math.max(bucket.max_duration_ms, duration);
    bucket.last_used_at = new Date(this.deps.now()).toISOString();
    this.features.set(key, bucket);
  }

  recordError(input: { kind: UsageErrorKind; message: string; detail?: Record<string, unknown> }) {
    const message = String(input.message || '').trim().slice(0, 500);
    if (!message) return;
    const now = this.deps.now();
    const key = `${input.kind}|${message}`;
    const seenAt = this.errorSeenAt.get(key);
    if (seenAt !== undefined && now - seenAt < ERROR_DEDUPE_MS) return;
    if (this.errorsThisPage >= MAX_ERRORS_PER_PAGE) return;
    this.errorSeenAt.set(key, now);
    this.errorsThisPage += 1;
    if (this.errors.length >= MAX_PENDING_ERRORS) return;
    this.errors.push({
      kind: input.kind,
      message,
      ...(this.screenId ? { screen_id: this.screenId } : {}),
      ...(input.detail ? { detail: input.detail } : {}),
    });
  }

  /** Monta o lote pendente e zera os acumuladores. */
  takeBatch(endReason?: UsageEndReason): UsageBatchPayload | null {
    if (!this.started) return null;
    this.tick();
    if (!this.sessionId) return null;

    const screenIds = new Set([...this.screenMs.keys(), ...this.screenVisits.keys()]);
    const screens: UsageBatchPayload['screens'] = [];
    for (const screenId of screenIds) {
      const ms = this.screenMs.get(screenId) ?? 0;
      const seconds = Math.floor(ms / 1000);
      const visits = this.screenVisits.get(screenId) ?? 0;
      // Frações de segundo ficam para o próximo lote.
      if (ms - seconds * 1000 > 0) this.screenMs.set(screenId, ms - seconds * 1000);
      else this.screenMs.delete(screenId);
      this.screenVisits.delete(screenId);
      if (seconds > 0 || visits > 0) screens.push({ screen_id: screenId, visits, active_seconds: seconds });
    }

    const payload: UsageBatchPayload = {
      session_id: this.sessionId,
      screens,
      features: [...this.features.values()],
      errors: this.errors,
    };
    if (!this.clientSent && this.deps.client) {
      payload.client = this.deps.client;
      this.clientSent = true;
    }
    if (endReason) payload.end_reason = endReason;
    this.features = new Map();
    this.errors = [];
    // Aba parada não manda sinal vazio: a sessão termina no último momento de uso.
    if (!endReason && !payload.client && !screens.length && !payload.features.length && !payload.errors.length) {
      return null;
    }
    return payload;
  }

  async flush(options: { keepalive?: boolean; endReason?: UsageEndReason } = {}) {
    if (this.flushing && !options.endReason) return this.flushing;
    const payload = this.takeBatch(options.endReason);
    if (!payload) return;
    const run = this.deps
      .send(payload, { keepalive: Boolean(options.keepalive) })
      .catch(() => {
        // Telemetria é melhor-esforço: um envio perdido não deve virar erro para o usuário.
        if (!payload.client) return;
        this.clientSent = false;
      })
      .finally(() => {
        if (this.flushing === run) this.flushing = null;
      });
    this.flushing = run;
    return run;
  }

  /** Encerra a sessão (logout): envia o último lote e esquece o id compartilhado. */
  async end(reason: UsageEndReason) {
    if (!this.started) return;
    await this.flush({ endReason: reason, keepalive: reason === 'closed' });
    if (reason === 'logout') {
      try {
        this.deps.storage?.removeItem(USAGE_SESSION_STORAGE_KEY);
      } catch {
        // Ignora.
      }
      this.started = false;
      this.sessionId = null;
      this.screenId = null;
      this.clientSent = false;
    }
  }

  private touchStoredSession(now: number, force = false) {
    if (!this.sessionId) return;
    // Evita gravar no localStorage a cada movimento do mouse.
    if (!force && now - this.lastStoredActivityAt < 30_000) return;
    this.lastStoredActivityAt = now;
    const stored = readStoredSession(this.deps.storage);
    // Outra aba já renovou a sessão: segue o id dela.
    if (stored && stored.id !== this.sessionId && now - stored.lastActivityAt <= USAGE_SESSION_IDLE_MS) {
      this.sessionId = stored.id;
    }
    writeStoredSession(this.deps.storage, { id: this.sessionId, lastActivityAt: now });
  }
}
