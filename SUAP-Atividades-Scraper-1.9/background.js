if (typeof importScripts === 'function') importScripts('scheduled-process-sync.js');
if (typeof importScripts === 'function') importScripts('rd-sync.js');
if (typeof importScripts === 'function') importScripts('siafi-evidence-background.js');
if (typeof importScripts === 'function') importScripts('siafi-analysis-background.js');
if (typeof importScripts === 'function') importScripts('process-registry-sync.js');
if (typeof importScripts === 'function') importScripts('siafi-upload-bridge.js');
if (typeof importScripts === 'function') importScripts('imr-upload-bridge.js');
if (typeof importScripts === 'function') importScripts('bolsa-upload-bridge.js');
if (typeof importScripts === 'function') importScripts('snippets-sync.js');
if (typeof importScripts === 'function') importScripts('flows-sync.js');
if (typeof importScripts === 'function') importScripts('preferences-sync.js');
if (typeof importScripts === 'function') importScripts('usage-telemetry.js');
if (typeof importScripts === 'function') importScripts('palette-data-cache.js');
if (typeof importScripts === 'function') importScripts('price-research-parser.js');
if (typeof importScripts === 'function') importScripts('price-research-capture-background.js');

const SUPABASE_URL = 'https://mnqhwyrzhgykjlyyqodd.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1ucWh3eXJ6aGd5a2pseXlxb2RkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAyNzk4NjIsImV4cCI6MjA4NTg1NTg2Mn0.g9h5nF0l8yKG-yjQRI8i_mq084IzKTrH64F2FpreVIg';
const AUTH_MESSAGE_SOURCE = 'siages-extension-auth';
const EXTENSION_SESSION_STORAGE_KEY = 'siages-extension-session';
const USER_CAMPUS_STORAGE_KEY = 'siages-user-campus-uasg';
const DEFAULT_CAMPUS_UASG = '158366';
const IFRN_CAMPUS_INFO = Object.freeze({
  '158155': Object.freeze({ sigla: 'REITORIA', name: 'Reitoria', isReitoria: true }),
  '158371': Object.freeze({ sigla: 'AP', name: 'Apodi' }),
  '158370': Object.freeze({ sigla: 'CA', name: 'Caicó' }),
  '154839': Object.freeze({ sigla: 'CANG', name: 'Canguaretama' }),
  '154838': Object.freeze({ sigla: 'CM', name: 'Ceará-Mirim' }),
  '158366': Object.freeze({ sigla: 'CN', name: 'Currais Novos' }),
  '158367': Object.freeze({ sigla: 'IP', name: 'Ipanguaçu' }),
  '158373': Object.freeze({ sigla: 'JC', name: 'João Câmara' }),
  '158887': Object.freeze({ sigla: 'LAJ', name: 'Lajes' }),
  '158375': Object.freeze({ sigla: 'MC', name: 'Macau' }),
  '158365': Object.freeze({ sigla: 'MO', name: 'Mossoró' }),
  '158369': Object.freeze({ sigla: 'CNAT', name: 'Natal - Central' }),
  '152711': Object.freeze({ sigla: 'CAL', name: 'Natal - Cidade Alta' }),
  '158368': Object.freeze({ sigla: 'ZN', name: 'Natal - Zona Norte' }),
  '152757': Object.freeze({ sigla: 'NC', name: 'Nova Cruz' }),
  '158882': Object.freeze({ sigla: 'PAAS', name: 'Parelhas' }),
  '152756': Object.freeze({ sigla: 'PAR', name: 'Parnamirim' }),
  '158374': Object.freeze({ sigla: 'PF', name: 'Pau dos Ferros' }),
  '158372': Object.freeze({ sigla: 'SC', name: 'Santa Cruz' }),
  '154582': Object.freeze({ sigla: 'SGA', name: 'São Gonçalo do Amarante' }),
  '158897': Object.freeze({ sigla: 'SM', name: 'São Miguel' }),
  '154840': Object.freeze({ sigla: 'SPP', name: 'São Paulo do Potengi' }),
  '158896': Object.freeze({ sigla: 'TOU', name: 'Touros' }),
  '158898': Object.freeze({ sigla: 'UMZ', name: 'Umarizal' }),
});
const IFRN_CAMPUS_UASGS = new Set(Object.keys(IFRN_CAMPUS_INFO));
const AUTO_ATPUB_PATTERN = /^Atenciosamente, servidor público do IFRN(?:\s*[–-]\s*(?:Campus .+|Reitoria))?$/;

function buildDefaultSnippetsForCampus(campusUasg) {
  const info = isValidCampusUasg(campusUasg) ? IFRN_CAMPUS_INFO[campusUasg.trim()] : null;
  const base = {
    '/ifrn': 'Instituto Federal de Educação, Ciência e Tecnologia do Rio Grande do Norte',
    '/lei14133': 'Lei nº 14.133, de 1º de abril de 2021 (Lei de Licitações e Contratos Administrativos)',
  };
  if (!info) {
    return { ...base, '/atpub': 'Atenciosamente, servidor público do IFRN' };
  }
  const trigger = `/${info.sigla.toLowerCase()}`;
  const closing = info.isReitoria
    ? 'Atenciosamente, servidor público do IFRN – Reitoria'
    : `Atenciosamente, servidor público do IFRN – Campus ${info.name}`;
  return { ...base, [trigger]: info.name, '/atpub': closing };
}
const SUAP_OAUTH_CLIENT_ID = 'Oe1jZhORICjEB840r23FR4P1OGQCInNqyNcCzLip';
// Mesmo retorno cadastrado para o site: dispensa cadastrar a extensão no cliente OAuth do SUAP.
const SUAP_OAUTH_REDIRECT_URI = 'https://www.siages.com.br/suap-callback';
const SUAP_OAUTH_CALLBACK_ORIGINS = new Set(['https://www.siages.com.br', 'https://siages.com.br']);
const SUAP_EXTENSION_STATE_PREFIX = 'ext:';
const SUAP_LOGIN_PENDING_STORAGE_KEY = 'siages-extension-suap-login-pending';
const SUAP_LOGIN_HANDLED_STORAGE_KEY = 'siages-extension-suap-login-handled';
const SUAP_LOGIN_STATUS_STORAGE_KEY = 'siages-extension-suap-login-status';
const SUAP_LOGIN_MAX_AGE_MS = 10 * 60 * 1000;
const SUAP_LOGIN_MAX_PENDING = 5;
const SUAP_CLOSE_TAB_RETRY_DELAYS_MS = [150, 350, 700, 1200];
const SITE_SESSION_SOURCE = 'siages-site-session';
const SIAGES_SITE_ORIGIN = 'https://www.siages.com.br';
const SITE_SESSION_ADOPTION_BLOCK_KEY = 'siages-extension-site-session-blocked';
const SESSION_REFRESH_ALARM = 'siages-extension-session-refresh';
const REFRESH_AHEAD_SECONDS = 20 * 60;
const PROCESS_BOX_SYNC_SOURCE = 'siages-extension-process-box-sync';
const CLICK_HINTS_SOURCE = 'suape-click-hints';
const COMMAND_PALETTE_SOURCE = 'siages-command-palette';
const PROCESS_BOX_SYNC_ALARM = 'siages-extension-process-box-sync';
const PROCESS_BOX_SYNC_STORAGE_KEY = 'siages-process-box-sync-state';
const PROCESS_BOX_SYNC = globalThis.SuapeScheduledProcessSync;
const SETTINGS_PAGE_PATH = 'popup.html';
const SETTINGS_WINDOW_SOURCE = 'siages-extension-settings';
const SUMMARY_BLOCKS_POLICY_SOURCE = 'siages-extension-summary-blocks-policy';
const SUMMARY_BLOCKS_POLICY_STORAGE_KEY = 'siages-summary-blocks-policy';
const SUMMARY_BLOCKS_POLICY_SETTING_KEY = 'extension_summary_blocks_policy';
const VALID_SUMMARY_BLOCK_IDS = [
  'beneficiario', 'rps-nps', 'documento-pagamento', 'dados-bancarios',
  'retencoes-empenhos', 'conclusao', 'caminho-processo', 'lista-credores',
];
const SIAFI_HOST = 'siafi.tesouro.gov.br';

let refreshInFlight = null;
let sessionGeneration = 0;

function isValidCampusUasg(value) {
  return typeof value === 'string' && IFRN_CAMPUS_UASGS.has(value.trim());
}

function normalizeCampusUasg(value) {
  const clean = typeof value === 'string' ? value.trim() : '';
  return IFRN_CAMPUS_UASGS.has(clean) ? clean : DEFAULT_CAMPUS_UASG;
}

function extractUserIdFromSession(session) {
  if (typeof session?.user?.id === 'string' && session.user.id.trim()) return session.user.id.trim();
  const token = session?.accessToken;
  if (typeof token !== 'string') return '';
  try {
    const payload = token.split('.')[1];
    if (!payload) return '';
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const decoded = JSON.parse(atob(padded));
    return typeof decoded?.sub === 'string' ? decoded.sub.trim() : '';
  } catch {
    return '';
  }
}

function buildSession(payload, previousCampusUasg) {
  if (!payload?.access_token || !payload?.refresh_token) return null;
  const campusUasg = isValidCampusUasg(previousCampusUasg)
    ? previousCampusUasg.trim()
    : isValidCampusUasg(payload?.user?.user_metadata?.campus_uasg)
      ? payload.user.user_metadata.campus_uasg.trim()
      : undefined;
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token,
    expiresAt: Math.floor(Date.now() / 1000) + Number(payload.expires_in || 3600),
    user: payload.user || null,
    ...(campusUasg ? { campusUasg } : {}),
  };
}

function toPublicSession(session) {
  if (!session?.accessToken) return null;
  return {
    accessToken: session.accessToken,
    expiresAt: session.expiresAt,
    user: session.user || null,
    ...(isValidCampusUasg(session.campusUasg) ? { campusUasg: session.campusUasg.trim() } : {}),
  };
}

async function readStoredSession() {
  const stored = await chrome.storage.local.get(EXTENSION_SESSION_STORAGE_KEY);
  const session = stored[EXTENSION_SESSION_STORAGE_KEY];
  return session?.accessToken && session?.refreshToken ? session : null;
}

function getAuthErrorMessage(response, payload, grantType) {
  const code = String(payload?.error || payload?.code || '').toLowerCase();
  if (grantType === 'password' && (response.status === 400 || response.status === 401 || code === 'invalid_grant' || code === 'invalid_credentials')) {
    return 'E-mail ou senha do SIAGES inválidos. Confirme o acesso no SIAGES ou redefina a senha.';
  }
  return `Não foi possível autenticar no SIAGES (HTTP ${response.status}).`;
}

function isTerminalRefreshFailure(response, payload) {
  // A API REST do Auth envia code numérico e o motivo em error_code.
  // code/error textuais continuam aceitos para respostas legadas.
  const codes = [payload?.error_code, payload?.code, payload?.error].map((code) => String(code || '').toLowerCase());
  return response.status === 401 ||
    codes.some((code) => [
      'refresh_token_not_found', 'refresh_token_already_used',
      'session_not_found', 'session_expired', 'invalid_grant',
    ].includes(code));
}

function getRefreshErrorMessage(response, payload) {
  if (isTerminalRefreshFailure(response, payload)) {
    return 'A sessão da extensão foi encerrada pelo SIAGES. Abra o popup da extensão e entre novamente para continuar.';
  }
  return `Não foi possível renovar a sessão agora (HTTP ${response.status}). Ela continua salva e a extensão tentará novamente.`;
}

async function signIn(email, password) {
  sessionGeneration += 1;
  const generation = sessionGeneration;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(getAuthErrorMessage(response, payload, 'password'));

  return persistNewSession(payload, generation);
}

async function persistNewSession(payload, generation) {
  const session = buildSession(payload);
  if (!session) throw new Error('O SIAGES não devolveu uma sessão válida.');
  if (generation !== sessionGeneration) return readStoredSession();
  await chrome.storage.local.set({ [EXTENSION_SESSION_STORAGE_KEY]: session });
  if (generation !== sessionGeneration) {
    const latestSession = await readStoredSession();
    if (latestSession?.refreshToken === session.refreshToken) await chrome.storage.local.remove(EXTENSION_SESSION_STORAGE_KEY);
    return latestSession;
  }
  // Um login feito de propósito volta a permitir o aproveitamento da sessão do site.
  await chrome.storage.local.remove(SITE_SESSION_ADOPTION_BLOCK_KEY);
  return session;
}

// Troca o token de uso único (magic link gerado no servidor) por uma sessão própria da extensão.
async function verifyHashedToken(hashedToken) {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/verify`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'magiclink', token_hash: hashedToken }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`O SIAGES recusou o login (HTTP ${response.status}). Tente entrar novamente.`);
  return payload;
}

// ---- Login SUAP (OAuth pelo retorno já cadastrado do site) ----

function createSuapLoginState() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `${SUAP_EXTENSION_STATE_PREFIX}${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

function buildSuapAuthorizeUrl(state) {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: SUAP_OAUTH_CLIENT_ID,
    redirect_uri: SUAP_OAUTH_REDIRECT_URI,
    state,
  });
  return `${SUAP_ORIGIN}/o/authorize/?${params.toString()}`;
}

function getSuapLoginStorage() {
  // storage.session sobrevive ao reinício do service worker e some ao fechar o navegador.
  return chrome.storage.session || chrome.storage.local;
}

async function setSuapLoginStatus(status) {
  await chrome.storage.local.set({ [SUAP_LOGIN_STATUS_STORAGE_KEY]: { ...status, at: Date.now() } });
}

function normalizePendingSuapLogins(raw) {
  const list = Array.isArray(raw?.entries)
    ? raw.entries
    : raw?.state
      ? [{ state: raw.state, returnTabId: raw.returnTabId ?? null, createdAt: Number(raw.createdAt || 0) }]
      : [];
  const seen = new Set();
  const normalized = [];
  for (const item of list) {
    if (!item?.state || typeof item.state !== 'string' || seen.has(item.state)) continue;
    seen.add(item.state);
    normalized.push({
      state: item.state,
      returnTabId: Number.isInteger(item.returnTabId) ? item.returnTabId : null,
      createdAt: Number(item.createdAt || 0),
    });
  }
  return normalized.slice(-SUAP_LOGIN_MAX_PENDING);
}

async function writePendingSuapLogins(storage, entries) {
  const list = entries.slice(-SUAP_LOGIN_MAX_PENDING);
  if (!list.length) {
    await storage.remove(SUAP_LOGIN_PENDING_STORAGE_KEY);
    return;
  }
  const latest = list[list.length - 1];
  await storage.set({
    [SUAP_LOGIN_PENDING_STORAGE_KEY]: {
      state: latest.state,
      returnTabId: latest.returnTabId,
      createdAt: latest.createdAt,
      entries: list,
    },
  });
}

async function readHandledSuapStates(storage) {
  const stored = await storage.get(SUAP_LOGIN_HANDLED_STORAGE_KEY).catch(() => ({}));
  const raw = stored?.[SUAP_LOGIN_HANDLED_STORAGE_KEY];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const now = Date.now();
  const recent = {};
  for (const [state, info] of Object.entries(raw)) {
    if (info && typeof info === 'object' && now - Number(info.at || 0) <= SUAP_LOGIN_MAX_AGE_MS) {
      recent[state] = info;
    }
  }
  return recent;
}

async function recordHandledSuapState(storage, state, info) {
  const recent = await readHandledSuapStates(storage);
  recent[state] = { ...info, at: Date.now() };
  await storage.set({ [SUAP_LOGIN_HANDLED_STORAGE_KEY]: recent }).catch(() => undefined);
}

async function closeSuapCallbackTab(tabId, returnTabId) {
  if (Number.isInteger(returnTabId) && returnTabId !== tabId) {
    void Promise.resolve(chrome.tabs?.update?.(returnTabId, { active: true })).catch(() => undefined);
  }
  if (!Number.isInteger(tabId) || !chrome.tabs?.remove) return false;
  for (let attempt = 0; attempt <= SUAP_CLOSE_TAB_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      await Promise.resolve(chrome.tabs.remove(tabId));
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error || '');
      if (/no tab with id/i.test(message)) return true;
      if (attempt >= SUAP_CLOSE_TAB_RETRY_DELAYS_MS.length) return false;
      await new Promise((resolve) => setTimeout(resolve, SUAP_CLOSE_TAB_RETRY_DELAYS_MS[attempt]));
    }
  }
  return false;
}

async function startSuapLogin(sender) {
  if (!chrome.tabs?.create) throw new Error('A extensão não consegue abrir o SUAP agora. Recarregue a extensão.');
  const state = createSuapLoginState();
  const returnTabId = Number.isInteger(sender?.tab?.id) ? sender.tab.id : null;
  // Guarda o state antes de abrir a aba: com sessão ativa, o SUAP devolve o código quase na hora.
  // Mantém os últimos logins pendentes para que um segundo clique não torne órfã a aba anterior.
  const storage = getSuapLoginStorage();
  const stored = await storage.get(SUAP_LOGIN_PENDING_STORAGE_KEY).catch(() => ({}));
  const now = Date.now();
  const activeEntries = normalizePendingSuapLogins(stored?.[SUAP_LOGIN_PENDING_STORAGE_KEY])
    .filter((entry) => now - entry.createdAt <= SUAP_LOGIN_MAX_AGE_MS);
  activeEntries.push({ state, returnTabId, createdAt: now });
  await writePendingSuapLogins(storage, activeEntries);
  await setSuapLoginStatus({ phase: 'pending', message: 'Conclua o login na aba do SUAP.' });
  await chrome.tabs.create({ url: buildSuapAuthorizeUrl(state), active: true });
  return { started: true };
}

function readSuapCallback(url) {
  let parsed;
  try { parsed = new URL(String(url || '')); } catch { return null; }
  if (!SUAP_OAUTH_CALLBACK_ORIGINS.has(parsed.origin)) return null;
  if (parsed.pathname.replace(/\/$/, '') !== '/suap-callback') return null;
  const state = parsed.searchParams.get('state') || '';
  if (!state.startsWith(SUAP_EXTENSION_STATE_PREFIX)) return null;
  return { state, code: parsed.searchParams.get('code') || '', error: parsed.searchParams.get('error') || '' };
}

const suapCallbacksInFlight = new Map();

async function handleSuapCallback(tabId, callback) {
  const inFlight = suapCallbacksInFlight.get(callback.state);
  if (inFlight) {
    void closeSuapCallbackTab(tabId, null);
    return inFlight;
  }

  const run = (async () => {
    const storage = getSuapLoginStorage();
    const stored = await storage.get(SUAP_LOGIN_PENDING_STORAGE_KEY);
    const entries = normalizePendingSuapLogins(stored?.[SUAP_LOGIN_PENDING_STORAGE_KEY]);
    const matchIndex = entries.findIndex((entry) => entry.state === callback.state);

    if (matchIndex === -1) {
      // Se este state já foi consumido (por exemplo, onUpdated rodou mas a aba ainda não fechou),
      // fecha a aba agora sem reenviar o código de uso único.
      const handledStates = await readHandledSuapStates(storage);
      const handled = handledStates[callback.state];
      if (handled) {
        void closeSuapCallbackTab(tabId, handled.returnTabId ?? null);
        return { handled: true, alreadyHandled: true, ok: handled.ok !== false, message: handled.message || '' };
      }
      return { handled: false, reason: 'expired' };
    }

    const pending = entries[matchIndex];
    const remaining = entries.filter((_, index) => index !== matchIndex);
    await writePendingSuapLogins(storage, remaining);
    await recordHandledSuapState(storage, callback.state, { ok: null, returnTabId: pending.returnTabId });
    void closeSuapCallbackTab(tabId, pending.returnTabId);

    try {
      if (Date.now() - Number(pending.createdAt || 0) > SUAP_LOGIN_MAX_AGE_MS) throw new Error('O login pelo SUAP demorou demais. Tente entrar novamente.');
      if (callback.error || !callback.code) throw new Error(callback.error === 'access_denied' ? 'O acesso foi negado no SUAP.' : 'O SUAP não devolveu o código de login. Tente entrar novamente.');
      sessionGeneration += 1;
      const generation = sessionGeneration;
      const response = await fetch(`${SUPABASE_URL}/functions/v1/suap-token-exchange`, {
        method: 'POST',
        headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: callback.code, redirectUri: SUAP_OAUTH_REDIRECT_URI, loginSupabase: true, clientId: SUAP_OAUTH_CLIENT_ID }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || `Falha ao autenticar com o SUAP (HTTP ${response.status}).`);
      if (!data?.hashed_token) throw new Error('O SUAP não informou um e-mail para criar a conta no SIAGES.');
      const session = await persistNewSession(await verifyHashedToken(data.hashed_token), generation);
      if (!session) throw new Error('O login foi cancelado.');
      void snippetsSync?.reconcile();
      void flowsSync?.reconcile();
      void preferencesSync?.reconcile();
      void publishOpenProcessTabs().catch(() => undefined);
      const doneMessage = data.access_pending
        ? 'Login feito pelo SUAP. Seu acesso ainda aguarda liberação pelo administrador.'
        : 'Você entrou pelo SUAP. Sua sessão é renovada automaticamente.';
      await setSuapLoginStatus({ phase: 'done', message: doneMessage });
      await recordHandledSuapState(storage, callback.state, { ok: true, message: doneMessage, returnTabId: pending.returnTabId });
      return { handled: true, ok: true, message: doneMessage };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Falha no login pelo SUAP.';
      await setSuapLoginStatus({ phase: 'error', message: errorMessage });
      await recordHandledSuapState(storage, callback.state, { ok: false, message: errorMessage, returnTabId: pending.returnTabId });
      return { handled: true, ok: false, message: errorMessage };
    }
  })().finally(() => {
    if (suapCallbacksInFlight.get(callback.state) === run) {
      suapCallbacksInFlight.delete(callback.state);
    }
  });

  suapCallbacksInFlight.set(callback.state, run);
  return run;
}

function onSuapCallbackTab(tabId, url) {
  const callback = readSuapCallback(url);
  if (!callback) return;
  void handleSuapCallback(tabId, callback);
}

// ---- Sessão do site aproveitada pela extensão ----

let siteAdoptionInFlight = null;

async function adoptSiteSession(accessToken) {
  const token = String(accessToken || '').trim();
  if (!token || token.split('.').length !== 3) return { adopted: false };
  const blocked = await chrome.storage.local.get(SITE_SESSION_ADOPTION_BLOCK_KEY);
  if (blocked?.[SITE_SESSION_ADOPTION_BLOCK_KEY]) return { adopted: false, reason: 'signed-out' };
  const current = await readStoredSession();
  if (current) return { adopted: false, reason: 'has-session' };
  if (siteAdoptionInFlight) return siteAdoptionInFlight;
  siteAdoptionInFlight = (async () => {
    const generation = sessionGeneration;
    const response = await fetch(`${SUPABASE_URL}/functions/v1/extension-session-handoff`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.hashed_token) return { adopted: false, reason: 'refused' };
    if (generation !== sessionGeneration || await readStoredSession()) return { adopted: false, reason: 'has-session' };
    const session = await persistNewSession(await verifyHashedToken(data.hashed_token), generation);
    if (!session) return { adopted: false };
    void snippetsSync?.reconcile();
    void flowsSync?.reconcile();
    void preferencesSync?.reconcile();
    void publishOpenProcessTabs().catch(() => undefined);
    await setSuapLoginStatus({ phase: 'done', message: 'A extensão aproveitou o login do site do SIAGES.' });
    return { adopted: true };
  })().finally(() => { siteAdoptionInFlight = null; });
  return siteAdoptionInFlight;
}

async function refreshSessionIfNeeded() {
  const run = async () => {
    const session = await readStoredSession();
    if (!session) return null;
    if (Number(session.expiresAt || 0) > (Date.now() / 1000) + REFRESH_AHEAD_SECONDS) return session;
    const generation = sessionGeneration;

    try {
      const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: session.refreshToken }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (isTerminalRefreshFailure(response, payload)) {
          const latestSession = await readStoredSession();
          if (latestSession?.refreshToken === session.refreshToken) {
            sessionGeneration += 1;
            await chrome.storage.local.remove(EXTENSION_SESSION_STORAGE_KEY);
          }
        }
        throw new Error(getRefreshErrorMessage(response, payload));
      }

      const nextSession = buildSession(payload, session.campusUasg);
      if (!nextSession) throw new Error('O SIAGES não devolveu uma sessão renovada válida.');
      if (generation !== sessionGeneration) return readStoredSession();

      // A saída ou um novo login podem ter acontecido enquanto a renovação estava em trânsito.
      // Nesse caso, nunca recrie uma sessão que o usuário já substituiu ou encerrou.
      const latestSession = await readStoredSession();
      if (!latestSession || latestSession.refreshToken !== session.refreshToken) return latestSession;
      await chrome.storage.local.set({ [EXTENSION_SESSION_STORAGE_KEY]: nextSession });
      if (generation !== sessionGeneration) {
        const currentSession = await readStoredSession();
        if (currentSession?.refreshToken === nextSession.refreshToken) await chrome.storage.local.remove(EXTENSION_SESSION_STORAGE_KEY);
        return currentSession;
      }
      return nextSession;
    } catch (error) {
      // Falhas de rede ou uma resposta recusada não equivalem a um pedido de logout.
      // Mantemos a sessão para que uma nova tentativa possa renová-la sem novo login.
      const latestSession = await readStoredSession();
      if (latestSession && Number(latestSession.expiresAt || 0) > Date.now() / 1000) return latestSession;
      throw error;
    }
  };

  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = run().finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}

async function syncCampusDefaultSnippets(nextCampusUasg, previousCampusUasg) {
  if (!isValidCampusUasg(nextCampusUasg) || !chrome?.storage?.sync?.get || !chrome?.storage?.sync?.set) return;
  try {
    const stored = await chrome.storage.sync.get('siages-snippets');
    const current = stored?.['siages-snippets'];
    const targetDefaults = buildDefaultSnippetsForCampus(nextCampusUasg);
    const nextInfo = IFRN_CAMPUS_INFO[nextCampusUasg.trim()];
    const nextTrigger = `/${nextInfo.sigla.toLowerCase()}`;

    if (!current || typeof current !== 'object' || !Object.keys(current).length) {
      await chrome.storage.sync.set({ 'siages-snippets': targetDefaults });
      void snippetsSync?.reconcile?.();
      return;
    }

    const updated = { ...current };
    let changed = false;

    if (!updated['/atpub'] || AUTO_ATPUB_PATTERN.test(String(updated['/atpub']).trim())) {
      if (updated['/atpub'] !== targetDefaults['/atpub']) {
        updated['/atpub'] = targetDefaults['/atpub'];
        changed = true;
      }
    }

    const oldUasg = isValidCampusUasg(previousCampusUasg) ? previousCampusUasg.trim() : '';
    const oldInfo = oldUasg && oldUasg !== nextCampusUasg.trim() ? IFRN_CAMPUS_INFO[oldUasg] : null;
    if (oldInfo) {
      const oldTrigger = `/${oldInfo.sigla.toLowerCase()}`;
      if (oldTrigger !== nextTrigger && updated[oldTrigger] === oldInfo.name) {
        delete updated[oldTrigger];
        changed = true;
      }
    } else if (nextCampusUasg.trim() !== DEFAULT_CAMPUS_UASG && updated['/cn'] === 'Currais Novos') {
      delete updated['/cn'];
      changed = true;
    }

    if (!(nextTrigger in updated)) {
      updated[nextTrigger] = nextInfo.name;
      changed = true;
    }

    if (changed) {
      await chrome.storage.sync.set({ 'siages-snippets': updated });
      void snippetsSync?.reconcile?.();
    }
  } catch {
    // Atualização de atalhos padrão nunca impede salvar o campus.
  }
}

async function resolveUserCampusUasg() {
  const storedCampus = await chrome.storage.local.get(USER_CAMPUS_STORAGE_KEY).catch(() => ({}));
  const session = await refreshSessionIfNeeded().catch(() => null);
  let campusUasg = isValidCampusUasg(session?.campusUasg)
    ? session.campusUasg.trim()
    : isValidCampusUasg(storedCampus?.[USER_CAMPUS_STORAGE_KEY])
      ? storedCampus[USER_CAMPUS_STORAGE_KEY].trim()
      : '';

  const userId = extractUserIdFromSession(session);
  if (session?.accessToken && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    try {
      const rows = await fetchSupabaseRest(
        `user_campus_preferences?select=campus_uasg&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
        session.accessToken,
      );
      const remoteCampus = Array.isArray(rows) ? rows[0]?.campus_uasg : null;
      if (isValidCampusUasg(remoteCampus)) {
        campusUasg = remoteCampus.trim();
      }
      if (campusUasg) {
        const latestSession = await readStoredSession();
        const updates = { [USER_CAMPUS_STORAGE_KEY]: campusUasg };
        if (latestSession?.accessToken === session.accessToken && latestSession.campusUasg !== campusUasg) {
          updates[EXTENSION_SESSION_STORAGE_KEY] = { ...latestSession, campusUasg };
        }
        await chrome.storage.local.set(updates);
      }
    } catch {
      // Mantém a preferência local quando a consulta remota oscilar.
    }
  }
  return campusUasg;
}

async function saveUserCampusUasg(targetUasg) {
  const clean = typeof targetUasg === 'string' ? targetUasg.trim() : '';
  if (!isValidCampusUasg(clean)) {
    throw new Error('Campus IFRN inválido.');
  }

  const storedBefore = await chrome.storage.local.get(USER_CAMPUS_STORAGE_KEY).catch(() => ({}));
  const previousCampusUasg = storedBefore?.[USER_CAMPUS_STORAGE_KEY] || '';
  const session = await refreshSessionIfNeeded().catch(() => null);
  if (session?.accessToken) {
    await fetchSupabaseRest('rpc/set_user_campus_uasg', session.accessToken, {
      method: 'POST',
      body: JSON.stringify({ target_uasg: clean }),
    });
  }

  const latestSession = await readStoredSession();
  const updates = { [USER_CAMPUS_STORAGE_KEY]: clean };
  if (latestSession?.accessToken) {
    updates[EXTENSION_SESSION_STORAGE_KEY] = { ...latestSession, campusUasg: clean };
  }
  await chrome.storage.local.set(updates);
  await syncCampusDefaultSnippets(clean, previousCampusUasg);
  return clean;
}

async function handleAuthMessage(message, sender) {
  if (message.type === 'get-session') {
    await ensureSessionRefreshAlarm();
    return { session: toPublicSession(await refreshSessionIfNeeded()) };
  }
  if (message.type === 'get-campus') {
    return { campusUasg: await resolveUserCampusUasg() };
  }
  if (message.type === 'set-campus') {
    return { campusUasg: await saveUserCampusUasg(message.campusUasg) };
  }
  if (message.type === 'sign-in') {
    const email = String(message.email || '').trim();
    const password = String(message.password || '');
    if (!email || !password) throw new Error('Informe o e-mail e a senha cadastrados no SIAGES.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Use o e-mail cadastrado no SIAGES. A matrícula do SUAP não autentica neste campo.');
    const session = toPublicSession(await signIn(email, password));
    void snippetsSync?.reconcile();
    void flowsSync?.reconcile();
    void preferencesSync?.reconcile();
    void publishOpenProcessTabs().catch(() => undefined);
    return { session };
  }
  if (message.type === 'sign-in-suap') {
    return startSuapLogin(sender);
  }
  if (message.type === 'get-suap-login-status') {
    const stored = await chrome.storage.local.get(SUAP_LOGIN_STATUS_STORAGE_KEY);
    return { status: stored?.[SUAP_LOGIN_STATUS_STORAGE_KEY] || null };
  }
  if (message.type === 'sign-out') {
    sessionGeneration += 1;
    await chrome.storage.local.remove(EXTENSION_SESSION_STORAGE_KEY);
    void paletteDataCache?.clear();
    // Quem saiu de propósito não deve ser logado de novo só por abrir o site.
    await chrome.storage.local.set({ [SITE_SESSION_ADOPTION_BLOCK_KEY]: true });
    await chrome.storage.local.remove(SUAP_LOGIN_STATUS_STORAGE_KEY);
    if (PROCESS_REGISTRY_SYNC) await chrome.storage.local.remove(PROCESS_REGISTRY_SYNC.REMOTE_CACHE_KEY);
    // Outro login deve reconciliar do zero em vez de reaproveitar o estado do usuário anterior.
    if (SNIPPETS_SYNC) await chrome.storage.local.remove(SNIPPETS_SYNC.STATE_KEY);
    if (globalThis.SiagesFlowsSync) await chrome.storage.local.remove(globalThis.SiagesFlowsSync.STATE_KEY);
    if (PREFERENCES_SYNC) await chrome.storage.local.remove(PREFERENCES_SYNC.STATE_KEY);
    return { session: null };
  }
  throw new Error('Operação de autenticação desconhecida.');
}

function normalizeSummaryBlocksPolicyHidden(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) && raw.value && typeof raw.value === 'object'
    ? raw.value
    : raw;
  const list = Array.isArray(source)
    ? source
    : Array.isArray(source?.hiddenBlocks)
      ? source.hiddenBlocks
      : [];
  return VALID_SUMMARY_BLOCK_IDS.filter((id) => list.includes(id));
}

async function fetchSummaryBlocksPolicy() {
  try {
    const session = await refreshSessionIfNeeded().catch(() => null);
    const bearer = session?.accessToken || SUPABASE_KEY;
    const rows = await fetchSupabaseRest(
      `system_settings?select=value&key=eq.${encodeURIComponent(SUMMARY_BLOCKS_POLICY_SETTING_KEY)}&limit=1`,
      bearer,
    );
    const hiddenBlocks = normalizeSummaryBlocksPolicyHidden(Array.isArray(rows) ? rows[0]?.value : null);
    await chrome.storage.local.set({
      [SUMMARY_BLOCKS_POLICY_STORAGE_KEY]: { hiddenBlocks, updatedAt: Date.now() },
    }).catch(() => undefined);
    return { hiddenBlocks };
  } catch {
    const stored = await chrome.storage.local.get(SUMMARY_BLOCKS_POLICY_STORAGE_KEY).catch(() => ({}));
    return { hiddenBlocks: normalizeSummaryBlocksPolicyHidden(stored?.[SUMMARY_BLOCKS_POLICY_STORAGE_KEY]) };
  }
}

async function lookupSiafiDeductionProcess(processNumber) {
  const normalized = String(processNumber || '').replace(/\s+/g, '').trim();
  if (!/^\d{5}\.\d{6}\.\d{4}-\d{2}$/.test(normalized)) {
    throw new Error('Informe o processo SUAP no formato 00000.000000.0000-00.');
  }
  const session = await refreshSessionIfNeeded();
  if (!session?.accessToken) throw new Error('Entre no SIAGES para consultar os dados já extraídos do processo.');
  const userId = extractUserIdFromSession(session);
  if (!userId) throw new Error('Não foi possível identificar a conta SIAGES para consultar o processo.');
  const query = `processos?select=num_processo,suap_id,url,status,cpf_cnpj,beneficiario,contrato,dados_completos&tenant_id=eq.${encodeURIComponent(userId)}&num_processo=eq.${encodeURIComponent(normalized)}&limit=2`;
  const rows = await fetchSupabaseRest(query, session.accessToken);
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('Não encontrei esse processo na base já extraída do SUAP. Abra/sincronize o processo no SUAP e tente novamente.');
  if (rows.length > 1) throw new Error('Encontrei mais de um registro com esse número. Confira a sincronização antes de preencher.');
  const row = rows[0];
  const details = row.dados_completos && typeof row.dados_completos === 'object' ? row.dados_completos : {};
  return {
    processNumber: row.num_processo,
    suapId: row.suap_id,
    processUrl: row.url,
    status: row.status,
    cnpj: row.cpf_cnpj || details.cpf_cnpj || '',
    supplier: row.beneficiario || details.beneficiario || '',
    // `processos.valor_nf` pode refletir uma liquidação histórica. Para DDF055,
    // use apenas valores extraídos dos documentos deste processo (`dados_completos`).
    invoiceValue: details.val_nf || '',
    contract: row.contrato || details.contrato_numero || '',
    invoices: Array.isArray(details.notas_fiscais) ? details.notas_fiscais : [],
    retentions: details.retencoes_tributarias || null,
    extractionStatus: row.status === 'incomplete_extraction' || details.extraction_job?.last_error_code ? 'incomplete' : 'available',
  };
}

const BUILTIN_SPLIT_DARF_RATES = Object.freeze({
  '6228': Object.freeze({ documento_id: 'in-rfb-1234-individual', codigo_receita: '6228', ir: 0, csll: 1.00, cofins: 0, pis_pasep: 0, percentual_total: 1.00 }),
  '6230': Object.freeze({ documento_id: 'in-rfb-1234-individual', codigo_receita: '6230', ir: 0, csll: 0, cofins: 0, pis_pasep: 0.65, percentual_total: 0.65 }),
  '6243': Object.freeze({ documento_id: 'in-rfb-1234-individual', codigo_receita: '6243', ir: 0, csll: 0, cofins: 3.00, pis_pasep: 0, percentual_total: 3.00 }),
});

async function lookupSiafiDdf055Rate(code) {
  const normalizedCode = String(code || '').replace(/\D/g, '');
  if (!/^\d{4}$/.test(normalizedCode)) throw new Error('Informe um código DARF de quatro dígitos para consultar a alíquota.');
  const session = await refreshSessionIfNeeded();
  if (!session?.accessToken) throw new Error('Entre no SIAGES para consultar a alíquota cadastrada.');
  const query = `referencias_retencao_aliquotas?select=documento_id,codigo_receita,ir,csll,cofins,pis_pasep,percentual_total&documento_id=eq.coad-orientacao&codigo_receita=eq.${encodeURIComponent(normalizedCode)}&limit=2`;
  const rows = await fetchSupabaseRest(query, session.accessToken);
  if (Array.isArray(rows) && rows.length === 1) return rows[0];
  if (Array.isArray(rows) && rows.length > 1) throw new Error(`Há mais de uma alíquota cadastrada para o código ${normalizedCode}; confira a fonte antes de calcular.`);
  if (BUILTIN_SPLIT_DARF_RATES[normalizedCode]) return { ...BUILTIN_SPLIT_DARF_RATES[normalizedCode] };
  throw new Error(`Não há alíquota cadastrada para o código ${normalizedCode}.`);
}

const PROCESS_REGISTRY_SOURCE = 'suape-process-registry';
const STORAGE_ACTIVE_PROCESSES = 'suape_active_processes';
const STORAGE_RECENT_PROCESSES = 'suape_recent_processes';
const PROCESS_REGISTRY_SYNC = globalThis.SiagesProcessRegistrySync;
// Compartilha os processos com os outros perfis do Chrome logados na mesma conta SIAGES.
const processRegistrySync = PROCESS_REGISTRY_SYNC?.createProcessRegistrySync({
  storage: chrome.storage.local,
  getAccessToken: async () => (await refreshSessionIfNeeded())?.accessToken || null,
  fetchRest: (path, accessToken, options) => fetchSupabaseRest(path, accessToken, options),
});

const SNIPPETS_SYNC_SOURCE = 'siages-snippets-sync';
const SNIPPETS_SYNC = globalThis.SiagesSnippetsSync;
const DEFAULT_SNIPPETS = buildDefaultSnippetsForCampus('');
// Mantém os atalhos de texto iguais em todos os perfis do Chrome logados na mesma conta SIAGES.
const snippetsSync = SNIPPETS_SYNC?.createSnippetsSync({
  syncStorage: chrome.storage.sync,
  localStorage: chrome.storage.local,
  getAccessToken: async () => (await refreshSessionIfNeeded())?.accessToken || null,
  fetchRest: (path, accessToken, options) => fetchSupabaseRest(path, accessToken, options),
  defaults: DEFAULT_SNIPPETS,
});

// Fluxos (editor visual da extensão) também ficam na conta do SIAGES, como os atalhos de texto.
const flowsSync = globalThis.SiagesFlowsSync?.createFlowsSync({
  syncStorage: chrome.storage.sync,
  localStorage: chrome.storage.local,
  getAccessToken: async () => (await refreshSessionIfNeeded())?.accessToken || null,
  fetchRest: (path, accessToken, options) => fetchSupabaseRest(path, accessToken, options),
});

// Preferências pessoais (modelos de despacho de liquidação, atalhos, modelos extras e padrões SIAFI) na conta do SIAGES.
const PREFERENCES_SYNC_SOURCE = 'siages-preferences-sync';
const PREFERENCES_SYNC = globalThis.SiagesPreferencesSync;
const preferencesSync = PREFERENCES_SYNC?.createPreferencesSync({
  syncStorage: chrome.storage.sync,
  localStorage: chrome.storage.local,
  getAccessToken: async () => (await refreshSessionIfNeeded())?.accessToken || null,
  getUserId: async () => extractUserIdFromSession(await refreshSessionIfNeeded()),
  fetchRest: (path, accessToken, options) => fetchSupabaseRest(path, accessToken, options),
});

// Observabilidade de uso: paleta, comandos, atalhos de texto e teclas (só contadores; ver usage-telemetry.js).
const USAGE_TELEMETRY = globalThis.SiagesUsageTelemetry;
const usageTelemetry = USAGE_TELEMETRY?.createUsageTelemetry({
  storage: chrome.storage.local,
  getAccessToken: async () => (await refreshSessionIfNeeded())?.accessToken || null,
  fetchRest: (path, accessToken, options) => fetchSupabaseRest(path, accessToken, options),
});

// Dados da paleta Ctrl+K num cache único para todas as abas (ver palette-data-cache.js).
const PALETTE_DATA_CACHE = globalThis.SiagesPaletteDataCache;
const PALETTE_DATA_SOURCE = 'siages-palette-data';
function createPaletteSessionStorage() {
  const area = chrome?.storage?.session;
  if (!area?.get) return PALETTE_DATA_CACHE?.createMemoryStorage();
  return {
    get: async (key) => (await area.get(key))?.[key],
    set: async (key, value) => area.set({ [key]: value }),
    remove: async (key) => area.remove(key),
  };
}
const paletteDataCache = PALETTE_DATA_CACHE?.createPaletteDataCache({
  storage: createPaletteSessionStorage(),
  getAuth: async () => {
    const session = await refreshSessionIfNeeded().catch(() => null);
    if (!session?.accessToken) return { token: SUPABASE_KEY, userKey: 'anon' };
    return { token: session.accessToken, userKey: String(session.user?.id || session.user?.email || 'session') };
  },
  fetchJson: async (table, query, token) => {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, { headers: supabaseHeaders(token) });
    if (!response.ok) throw new Error(`Erro ao consultar ${table} (HTTP ${response.status}).`);
    return response.json();
  },
});

async function handlePaletteDataMessage(message) {
  if (!paletteDataCache) throw new Error('Cache da paleta indisponível.');
  if (message.type === 'get-data') {
    return paletteDataCache.getData({ campusUasg: message.campusUasg, force: message.force === true, waitFresh: message.waitFresh === true });
  }
  if (message.type === 'get-contract-detail') {
    return paletteDataCache.getContractDetail({ contractId: message.contractId, force: message.force === true });
  }
  throw new Error('Pedido de dados da paleta desconhecido.');
}

function trackExtensionUsage(kind, name, url) {
  try {
    void usageTelemetry?.track({ kind, name, url }).catch(() => undefined);
  } catch (_) {
    // Telemetria nunca interrompe a extensão.
  }
}

const processRecency = (item) => Number(item?.openedAt || item?.activeAt || item?.updatedAt || 0);

async function handleProcessRegistryMessage(message, sender) {
  if (message.type === 'register-process' || message.type === 'process-updated') {
    const tabId = sender?.tab?.id || message.payload?.tabId || ('tab_' + (message.payload?.suapId || Date.now()));
    const suapId = message.payload?.suapId;
    const processNumber = message.payload?.processNumber;
    if (!suapId && !processNumber) return { ok: false, error: 'Identificadores do processo ausentes.' };

    const stored = await chrome.storage.local.get([STORAGE_ACTIVE_PROCESSES, STORAGE_RECENT_PROCESSES]);
    const activeMap = stored?.[STORAGE_ACTIVE_PROCESSES] || {};
    let recentList = stored?.[STORAGE_RECENT_PROCESSES] || [];

    const now = Date.now();
    // openedAt marca quando a página do processo foi aberta (informado pelo content script).
    const previous = activeMap[tabId];
    const reportedOpenedAt = Number(message.payload?.openedAt);
    const openedAt = reportedOpenedAt > 0 ? reportedOpenedAt
      : previous?.openedAt && String(previous.suapId || '') === String(suapId || '') ? previous.openedAt : now;
    const processRecord = {
      tabId,
      openedAt,
      suapId,
      processNumber,
      process: message.payload?.process || null,
      fields: message.payload?.fields || [],
      url: message.payload?.url || sender?.tab?.url || '',
      title: message.payload?.title || sender?.tab?.title || '',
      updatedAt: now,
      activeAt: now,
    };

    activeMap[tabId] = processRecord;

    // Atualiza recentList deduplicando por suapId
    recentList = recentList.filter((item) => item.suapId !== suapId);
    recentList.unshift(processRecord);
    if (recentList.length > 8) recentList = recentList.slice(0, 8);

    await chrome.storage.local.set({
      [STORAGE_ACTIVE_PROCESSES]: activeMap,
      [STORAGE_RECENT_PROCESSES]: recentList,
    });
    if (processRegistrySync) void processRegistrySync.push(processRecord);

    return { ok: true, registered: true };
  }

  // Consulta separada para o Alt+V mostrar os processos locais de imediato e acrescentar os de outros perfis quando chegarem.
  if (message.type === 'get-remote-processes') {
    if (!processRegistrySync) return { processes: [], remote: { status: 'indisponivel' } };
    const result = await processRegistrySync.fetchRemoteWithStatus();
    return {
      processes: result.processes,
      remote: { status: result.status, error: result.error || '' },
      publish: processRegistrySync.getLastPush(),
    };
  }

  if (message.type === 'get-active-processes') {
    const includeRemote = message.includeRemote !== false;
    const remotePromise = includeRemote && processRegistrySync ? processRegistrySync.fetchRemote().catch(() => []) : Promise.resolve([]);
    const stored = await chrome.storage.local.get(null).catch(() => ({}));
    const activeMap = stored?.[STORAGE_ACTIVE_PROCESSES] || {};
    let recentList = stored?.[STORAGE_RECENT_PROCESSES] || [];

    // 1. Descobre ativamente abas abertas no SUAP via chrome.tabs.query
    if (chrome?.tabs?.query) {
      try {
        const allTabs = await new Promise((res) => {
          chrome.tabs.query({}, (tabs) => {
            if (chrome.runtime?.lastError || !Array.isArray(tabs)) return res([]);
            res(tabs);
          });
        });

        if (Array.isArray(allTabs) && allTabs.length > 0) {
          const openTabIds = new Set(allTabs.map((t) => t.id));

          // Limpa abas que foram fechadas
          for (const key of Object.keys(activeMap)) {
            if (typeof activeMap[key]?.tabId === 'number' && !openTabIds.has(activeMap[key].tabId)) {
              delete activeMap[key];
            }
          }

          // Percorre todas as abas abertas do SUAP procurando processos
          allTabs.forEach((tab) => {
            const url = tab.url || '';
            const title = tab.title || '';
            const isSuapProcess = /suap\.ifrn\.edu\.br\/processo_eletronico\/(?:processo|visualizar_processo)\/(\d+)/i.test(url);

            if (isSuapProcess) {
              const suapIdMatch = url.match(/\/processo_eletronico\/(?:processo|visualizar_processo)\/(\d+)/i);
              const suapId = suapIdMatch ? suapIdMatch[1] : '';
              const procMatch = `${title} ${url}`.match(/\b\d{5}\.\d{6}(?:[./])\d{4}-\d{2}\b/);
              const processNumber = procMatch ? procMatch[0] : (suapId ? `Processo #${suapId}` : '');

              if (suapId || processNumber) {
                const existing = activeMap[tab.id];
                activeMap[tab.id] = {
                  tabId: tab.id,
                  openedAt: existing?.openedAt || Date.now(),
                  suapId: existing?.suapId || suapId,
                  processNumber: existing?.processNumber || processNumber,
                  process: existing?.process || null,
                  fields: existing?.fields || [],
                  url,
                  title,
                  updatedAt: existing?.updatedAt || Date.now(),
                  activeAt: tab.active ? Date.now() + 5000 : (existing?.activeAt || Date.now()),
                };

                // Tenta buscar dados em tempo real da aba do SUAP
                try {
                  chrome.tabs.sendMessage(tab.id, { source: 'suape-process-registry', type: 'get-process-data' }, (res) => {
                    if (res?.processData) {
                      activeMap[tab.id] = {
                        ...activeMap[tab.id],
                        ...res.processData,
                        tabId: tab.id,
                        updatedAt: Date.now(),
                      };
                      void chrome.storage.local.set({ [STORAGE_ACTIVE_PROCESSES]: activeMap });
                    }
                  });
                } catch {
                  // Ignora abas sem content script ativo
                }
              }
            }
          });

          await chrome.storage.local.set({ [STORAGE_ACTIVE_PROCESSES]: activeMap });
        }
      } catch {
        // Ignora erro
      }
    }

    // 2. Busca e acopla dados de processos persistidos por siages-process-state:*
    for (const [key, val] of Object.entries(stored || {})) {
      if (key.startsWith('siages-process-state:') && val && typeof val === 'object') {
        const suapId = val.suapId;
        const snapshotProc = val.snapshot?.process;
        const fallbackProc = val.snapshot?.fallback;
        const procNum = snapshotProc?.numProcesso || fallbackProc?.processNumber;

        const activeEntry = Object.values(activeMap).find((p) => p.suapId === suapId);
        if (activeEntry) {
          if (!activeEntry.process && snapshotProc) activeEntry.process = snapshotProc;
          if (!activeEntry.processNumber && procNum) activeEntry.processNumber = procNum;
        } else if (suapId || procNum) {
          if (!recentList.some((r) => r.suapId === suapId)) {
            recentList.push({
              suapId: suapId || '',
              processNumber: procNum || `Processo #${suapId}`,
              process: snapshotProc || null,
              fields: [],
              updatedAt: Date.now() - 10000,
              activeAt: Date.now() - 10000,
            });
          }
        }
      }
    }

    let processList = Object.values(activeMap);
    const remoteList = await remotePromise;
    const withRemote = (list) => (PROCESS_REGISTRY_SYNC ? PROCESS_REGISTRY_SYNC.mergeRemoteProcesses(list, remoteList) : list);

    if (processList.length > 0) {
      // O processo aberto mais recentemente vem primeiro.
      processList.sort((a, b) => processRecency(b) - processRecency(a));
      return { ok: true, processes: withRemote(processList) };
    }

    // Fallback para recentList se não houver abas ativas detectadas
    if (recentList.length > 0) {
      recentList.sort((a, b) => processRecency(b) - processRecency(a));
      return { ok: true, processes: withRemote(recentList) };
    }

    return { ok: true, processes: withRemote([]) };
  }

  throw new Error('Operação de registro de processo desconhecida.');
}

// Reenvia ao SIAGES os processos já abertos neste perfil. Cobre abas abertas antes do login ou da atualização
// da extensão e renova o registro, que outros perfis só leem por 12 horas.
async function publishOpenProcessTabs() {
  if (!processRegistrySync || !chrome?.tabs?.query) return;
  const stored = await chrome.storage.local.get(STORAGE_ACTIVE_PROCESSES).catch(() => ({}));
  const activeMap = stored?.[STORAGE_ACTIVE_PROCESSES] || {};
  const tabs = await Promise.resolve(chrome.tabs.query({ url: 'https://suap.ifrn.edu.br/processo_eletronico/*' })).catch(() => []);
  for (const tab of Array.isArray(tabs) ? tabs : []) {
    if (typeof tab?.id !== 'number') continue;
    const response = await new Promise((resolve) => {
      try {
        chrome.tabs.sendMessage(tab.id, { source: PROCESS_REGISTRY_SOURCE, type: 'get-process-data' }, (res) => {
          void chrome.runtime?.lastError;
          resolve(res);
        });
      } catch {
        resolve(null);
      }
    });
    const data = response?.processData;
    // Sem o snapshot carregado a aba só tem identificadores: publicá-los apagaria os dados já registrados.
    if (data?.process && (data.suapId || data.processNumber)) {
      await processRegistrySync.push({ ...data, tabId: tab.id, fields: data.fields || [], openedAt: data.openedAt || activeMap[tab.id]?.openedAt });
    }
  }
}

// Ao fechar a aba de um processo, retira o registro compartilhado deste perfil
// (a menos que o mesmo processo continue aberto em outra aba).
function releaseSharedProcess(closed, remainingMap) {
  if (!processRegistrySync || !closed) return;
  const key = PROCESS_REGISTRY_SYNC.getProcessKey(closed);
  const stillOpen = Object.values(remainingMap).some((item) =>
    typeof item?.tabId === 'number' && PROCESS_REGISTRY_SYNC.getProcessKey(item) === key);
  if (!stillOpen) void processRegistrySync.remove(closed);
}

const SIAFI_UPLOAD_BRIDGE = globalThis.SiagesSiafiUploadBridge;
const SUAP_ORIGIN = 'https://suap.ifrn.edu.br';
// printup: o PDF do SIAFI vai ao Storage do SIAGES e o upload abre no perfil que estiver usando o SUAP.
const siafiUploadBridge = SIAFI_UPLOAD_BRIDGE?.createSiafiUploadBridge({
  supabaseUrl: SUPABASE_URL,
  apiKey: SUPABASE_KEY,
  getSession: refreshSessionIfNeeded,
  fetchImpl: (...args) => fetch(...args),
});
const IMR_UPLOAD_BRIDGE = globalThis.SiagesImrUploadBridge;
const imrUploadBridge = IMR_UPLOAD_BRIDGE?.createImrUploadBridge({
  supabaseUrl: SUPABASE_URL,
  apiKey: SUPABASE_KEY,
  getSession: refreshSessionIfNeeded,
  fetchImpl: (...args) => fetch(...args),
});
const BOLSA_UPLOAD_BRIDGE = globalThis.SiagesBolsaUploadBridge;
const bolsaUploadBridge = BOLSA_UPLOAD_BRIDGE?.createBolsaUploadBridge({
  supabaseUrl: SUPABASE_URL,
  apiKey: SUPABASE_KEY,
  getSession: refreshSessionIfNeeded,
  fetchImpl: (...args) => fetch(...args),
});
let pendingSiafiUploadPoll = null;

// Fila de anexação: IMR (padrão) ou Bolsas (queueKind = 'bolsa'). As duas usam as mesmas mensagens imr-*.
function uploadQueue(kind) {
  if (kind === 'bolsa') {
    if (!bolsaUploadBridge || !BOLSA_UPLOAD_BRIDGE) throw new Error('Recarregue a extensão para anexar documentos das bolsas.');
    return { bridge: bolsaUploadBridge, buildUrl: BOLSA_UPLOAD_BRIDGE.buildBolsaUploadUrl, label: 'das bolsas' };
  }
  if (!imrUploadBridge || !IMR_UPLOAD_BRIDGE) throw new Error('Recarregue a extensão para usar a fila IMR.');
  return { bridge: imrUploadBridge, buildUrl: IMR_UPLOAD_BRIDGE.buildImrUploadUrl, label: 'IMR' };
}

function isSuapUrl(value) {
  try { return new URL(value).origin === SUAP_ORIGIN; } catch { return false; }
}

function isSiafiPageUrl(url) {
  try {
    return new URL(String(url || '')).hostname === SIAFI_HOST;
  } catch {
    return false;
  }
}

function getSettingsPageUrl() {
  return chrome?.runtime?.getURL ? chrome.runtime.getURL(SETTINGS_PAGE_PATH) : '';
}

function isExtensionPopupPageUrl(url) {
  const baseUrl = getSettingsPageUrl();
  if (!baseUrl || !url) return false;
  try {
    const parsed = new URL(String(url));
    const expected = new URL(baseUrl);
    return parsed.origin === expected.origin && parsed.pathname === expected.pathname;
  } catch {
    return false;
  }
}

function buildSettingsTabUrl({ sourceTabId, sourceWindowId, section } = {}) {
  const baseUrl = getSettingsPageUrl();
  const params = new URLSearchParams({ mode: 'full' });
  if (Number.isInteger(sourceTabId) && sourceTabId >= 0) params.set('sourceTabId', String(sourceTabId));
  if (Number.isInteger(sourceWindowId) && sourceWindowId >= 0) params.set('sourceWindowId', String(sourceWindowId));
  if (typeof section === 'string' && section.trim()) params.set('section', section.trim());
  return `${baseUrl || SETTINGS_PAGE_PATH}?${params.toString()}`;
}

async function queryTabs(query) {
  try { return (await chrome.tabs.query(query)) || []; } catch { return []; }
}

async function syncActionPopupForTab(tab) {
  if (!chrome?.action?.setPopup || !Number.isInteger(tab?.id)) return;
  try {
    await chrome.action.setPopup({
      tabId: tab.id,
      popup: isSiafiPageUrl(tab.url) ? `${SETTINGS_PAGE_PATH}?mode=popup` : '',
    });
  } catch {
    // Aba pode ter sido fechada durante a atualização.
  }
}

async function syncActionPopupForAllTabs() {
  if (!chrome?.action?.setPopup || !chrome?.tabs?.query) return;
  const tabs = await queryTabs({});
  await Promise.all(tabs.map((tab) => syncActionPopupForTab(tab)));
}

async function openSettingsTab(sourceTab, { section } = {}) {
  if (sourceTab?.url && isExtensionPopupPageUrl(sourceTab.url)) {
    return { tabId: sourceTab.id, reused: true };
  }
  const allTabs = await queryTabs({});
  const settingsTabs = allTabs.filter((tab) => isExtensionPopupPageUrl(tab?.url));
  const existing = (Number.isInteger(sourceTab?.windowId)
    ? settingsTabs.find((tab) => tab.windowId === sourceTab.windowId)
    : null) || settingsTabs[0] || null;

  const sourceTabId = Number.isInteger(sourceTab?.id) && sourceTab.id >= 0 ? sourceTab.id : undefined;
  const sourceWindowId = Number.isInteger(sourceTab?.windowId) && sourceTab.windowId >= 0 ? sourceTab.windowId : undefined;

  if (existing && Number.isInteger(existing.id)) {
    if (Number.isInteger(existing.windowId) && chrome?.windows?.update) {
      try { await Promise.resolve(chrome.windows.update(existing.windowId, { focused: true })); } catch { /* Janela indisponível. */ }
    }
    try { await Promise.resolve(chrome.tabs.update(existing.id, { active: true })); } catch { /* Aba indisponível. */ }
    const contextMessage = {
      source: SETTINGS_WINDOW_SOURCE,
      type: 'update-context',
      ...(sourceTabId !== undefined ? { sourceTabId } : {}),
      ...(sourceWindowId !== undefined ? { sourceWindowId } : {}),
      ...(typeof section === 'string' && section.trim() ? { section: section.trim() } : {}),
    };
    if (chrome?.tabs?.sendMessage) {
      try { await Promise.resolve(chrome.tabs.sendMessage(existing.id, contextMessage)); } catch { /* Aba ainda carregando. */ }
    }
    return { tabId: existing.id, reused: true };
  }

  const created = await chrome.tabs.create({
    url: buildSettingsTabUrl({ sourceTabId, sourceWindowId, section }),
    active: true,
    ...(sourceWindowId !== undefined ? { windowId: sourceWindowId } : {}),
    ...(Number.isInteger(sourceTab?.index) ? { index: sourceTab.index + 1 } : {}),
  });
  return { tabId: created?.id, reused: false };
}

function assertSiafiSender(sender) {
  let url = null;
  try { url = new URL(sender?.url || ''); } catch { /* Origem inválida. */ }
  if (url?.origin !== 'https://siafi.tesouro.gov.br' || sender?.frameId !== 0) throw new Error('Envio permitido somente na tela principal do SIAFI.');
}

function uploadPageSuapId(sender) {
  let url;
  try { url = new URL(sender?.url || ''); } catch { return ''; }
  if (url.origin !== SUAP_ORIGIN || sender?.frameId !== 0) return '';
  return url.pathname.match(/^\/processo_eletronico\/documento_upload\/(\d+)\/?$/)?.[1] || '';
}

async function localProcessRecords() {
  const stored = await chrome.storage.local.get([STORAGE_ACTIVE_PROCESSES, STORAGE_RECENT_PROCESSES]).catch(() => ({}));
  const recent = stored?.[STORAGE_RECENT_PROCESSES];
  return [...Object.values(stored?.[STORAGE_ACTIVE_PROCESSES] || {}), ...(Array.isArray(recent) ? recent : [])];
}

async function localSuapIdForProcess(processKey) {
  const match = (await localProcessRecords()).find((item) =>
    /^\d+$/.test(String(item?.suapId || '')) && SIAFI_UPLOAD_BRIDGE.processKey(item.processNumber) === processKey);
  return match ? String(match.suapId) : '';
}

async function localProcessKeysForSuapId(suapId) {
  return (await localProcessRecords())
    .filter((item) => String(item?.suapId || '') === String(suapId))
    .map((item) => SIAFI_UPLOAD_BRIDGE.processKey(item.processNumber))
    .filter(Boolean);
}

async function openSiafiUploadTab(capture, windowId) {
  const suapId = (await localSuapIdForProcess(capture.processKey)) ||
    (await siafiUploadBridge.resolveSuapId(capture.processKey).catch(() => ''));
  // Sem o ID interno, abre a pesquisa do processo; o up manual ainda encontra a captura.
  await chrome.tabs.create({ url: SIAFI_UPLOAD_BRIDGE.buildUploadUrl(capture, suapId), active: true, ...(typeof windowId === 'number' ? { windowId } : {}) });
  return { suapId };
}

async function openPendingSiafiUploads(windowId) {
  if (!siafiUploadBridge) return 0;
  let opened = 0;
  for (const capture of await siafiUploadBridge.pendingOpen().catch(() => [])) {
    if (!(await siafiUploadBridge.claim(capture.id).catch(() => false))) continue;
    await openSiafiUploadTab(capture, windowId);
    opened += 1;
  }
  return opened;
}

async function openPendingImrUploads(windowId) {
  let opened = 0;
  for (const kind of ['imr', 'bolsa']) {
    let queue;
    try { queue = uploadQueue(kind); } catch { continue; }
    for (const batch of await queue.bridge.pendingOpen().catch(() => [])) {
      if (!(await queue.bridge.claimBatch(batch.id).catch(() => false))) continue;
      await openImrBatchTab(batch.id, windowId, kind);
      opened += 1;
    }
  }
  return opened;
}

async function openImrBatchTab(batchId, windowId, kind = 'imr') {
  const queue = uploadQueue(kind);
  const state = await queue.bridge.getBatch(batchId);
  const nextDoc = state.pendingDocs[0];
  if (!nextDoc) return { completed: true };
  const suapId =
    state.batch.suap_processo_id
    || (state.batch.suap_processo_key ? await localSuapIdForProcess(state.batch.suap_processo_key) : '')
    || (await queue.bridge.resolveSuapId(state.batch).catch(() => ''));
  const url = queue.buildUrl(
    state.batch,
    nextDoc,
    suapId,
    state.completedCount + 1,
    state.total,
  );
  await chrome.tabs.create({
    url,
    active: true,
    ...(typeof windowId === 'number' ? { windowId } : {}),
  });
  return { opened: true, suapId, total: state.total };
}

function suapProcessOrUploadSuapId(sender) {
  let url;
  try { url = new URL(sender?.url || ''); } catch { return ''; }
  if (url.origin !== SUAP_ORIGIN || sender?.frameId !== 0) return '';
  return url.pathname.match(/^\/processo_eletronico\/(?:documento_upload|processo|visualizar_processo)\/(\d+)\/?$/)?.[1] || '';
}

async function handleImrPortalStartMessage(message, sender) {
  let senderOrigin = '';
  try { senderOrigin = new URL(String(sender?.url || '')).origin; } catch { senderOrigin = ''; }
  const kind = message.type === 'start-bolsa-batch' ? 'bolsa' : 'imr';
  if (sender?.id !== chrome.runtime.id || senderOrigin !== SIAGES_SITE_ORIGIN) {
    throw new Error('Origem não autorizada para iniciar a fila de anexação.');
  }
  const queue = uploadQueue(kind);
  const batchId = String(message.batchId || '').trim();
  if (!batchId) throw new Error('Fila de anexação ausente.');
  await queue.bridge.claimBatch(batchId).catch(() => false);
  return openImrBatchTab(batchId, sender.tab?.windowId, kind);
}

async function handleImrUploadPageMessage(message, sender) {
  const pageSuapId = suapProcessOrUploadSuapId(sender);
  if (!pageSuapId) throw new Error('A fila de anexação só pode operar nas telas de processo/upload do SUAP.');
  const { bridge: imrUploadBridge, buildUrl } = uploadQueue(message.queueKind === 'bolsa' ? 'bolsa' : 'imr');

  if (message.type === 'imr-get-batch-state') {
    return imrUploadBridge.getBatch(message.batchId);
  }
  if (message.type === 'imr-download-doc') {
    return { file: await imrUploadBridge.downloadDocument(message.docId) };
  }
  if (message.type === 'imr-complete-doc') {
    const result = await imrUploadBridge.markDocumentUploaded(message.batchId, message.docId, {
      suapDocumentId: message.suapDocumentId,
    });
    const suapId = message.suapId || result.batch?.suap_processo_id || pageSuapId;
    const nextUrl = !result.completed && result.nextDoc
      ? buildUrl(result.batch, result.nextDoc, suapId, result.nextIndex, result.total)
      : '';
    return { ...result, nextUrl };
  }
  if (message.type === 'imr-skip-doc') {
    const result = await imrUploadBridge.skipDocument(message.batchId, message.docId);
    const suapId = message.suapId || result.batch?.suap_processo_id || pageSuapId;
    const nextUrl = result.nextDoc
      ? buildUrl(result.batch, result.nextDoc, suapId, result.nextIndex, result.total)
      : '';
    return { ...result, nextUrl };
  }
  if (message.type === 'imr-pause-batch') {
    await imrUploadBridge.pauseOrCancelBatch(message.batchId, message.status || 'paused');
    return { paused: true };
  }
  if (message.type === 'imr-error-doc') {
    await imrUploadBridge.markDocumentError(message.batchId, message.docId, message.error);
    return { recorded: true };
  }
  throw new Error('Operação da fila IMR desconhecida.');
}

// Ao voltar para uma aba do SUAP (inclusive em outro perfil), abre o upload pedido pelo printup ou pela fila IMR.
// O usuário costuma trocar de janela enquanto o PDF ainda sobe: reconfere por ~20 s enquanto o SUAP segue em foco.
async function checkPendingSiafiUploads(windowId) {
  const poll = {};
  pendingSiafiUploadPoll = poll;
  if (typeof windowId !== 'number' || windowId < 0) return;
  for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 4000));
    if (pendingSiafiUploadPoll !== poll) return;
    const [tab] = await queryTabs({ active: true, windowId });
    if (!isSuapUrl(tab?.url)) return;
    const siafiOpened = await openPendingSiafiUploads(windowId);
    const imrOpened = await openPendingImrUploads(windowId);
    if (siafiOpened || imrOpened) return;
  }
}

async function handleSiafiUploadStage(message, sender) {
  assertSiafiSender(sender);
  if (!siafiUploadBridge) throw new Error('Recarregue a extensão para usar o printup.');
  if (message.type === 'open-upload-here') {
    const capture = message.capture;
    if (!SIAFI_UPLOAD_BRIDGE.processKey(capture?.processKey)) throw new Error('Captura inválida.');
    if (!(await siafiUploadBridge.claim(capture.id))) throw new Error('O upload desta captura já foi aberto em outra janela ou perfil.');
    await openSiafiUploadTab(capture, sender.tab?.windowId);
    return { opened: true };
  }
  const capture = await siafiUploadBridge.stage(message.payload || {});
  let opened = false;
  if (message.payload?.openUp) {
    const suapTabs = await queryTabs({ url: `${SUAP_ORIGIN}/*` });
    if (suapTabs.length && await siafiUploadBridge.claim(capture.id)) {
      await openSiafiUploadTab(capture, sender.tab?.windowId);
      opened = true;
    }
  }
  return { capture, opened };
}

async function handleSiafiUploadPageMessage(message, sender) {
  const suapId = uploadPageSuapId(sender);
  if (!suapId) throw new Error('A captura SIAFI só pode ser anexada na página de upload do SUAP.');
  if (!siafiUploadBridge) throw new Error('Recarregue a extensão para anexar a captura SIAFI.');
  if (message.type === 'find-siafi-capture') {
    const informed = [message.processNumber].map(SIAFI_UPLOAD_BRIDGE.processKey).filter(Boolean);
    if (message.uploadId) {
      const direct = await siafiUploadBridge.find({ uploadId: message.uploadId, keys: [] });
      if (direct.capture) return direct;
    }
    // O vínculo suapId → número vem do próprio SUAP; o texto da página só é usado quando ele falta.
    const known = [...informed, ...(await localProcessKeysForSuapId(suapId)), ...(await siafiUploadBridge.processKeysForSuapId(suapId))];
    const pageKeys = (Array.isArray(message.pageNumbers) ? message.pageNumbers : []).slice(0, 5);
    return siafiUploadBridge.find({ keys: known.length ? known : pageKeys });
  }
  if (message.type === 'download-siafi-capture') return { file: await siafiUploadBridge.download(message.id) };
  if (message.type === 'consume-siafi-capture') return { consumed: await siafiUploadBridge.consume(message.id) };
  throw new Error('Operação de captura SIAFI desconhecida.');
}

function isRestrictedCommandPaletteUrl(rawUrl) {
  try {
    const url = new URL(String(rawUrl || ''));
    const host = url.hostname.toLowerCase();
    return host === 'acesso.gov.br' || host.endsWith('.acesso.gov.br');
  } catch {
    return false;
  }
}

function isBrowserNewTabUrl(rawUrl) {
  const raw = String(rawUrl || '').trim().toLowerCase();
  if (!raw) return true;
  return raw.startsWith('chrome://newtab')
    || raw.startsWith('chrome://new-tab-page')
    || raw.startsWith('edge://newtab')
    || raw.startsWith('about:newtab')
    || raw === 'about:blank';
}

async function sendCommandPaletteMessageToTab(tabId, action = 'toggle-command-palette') {
  if (typeof tabId !== 'number' || !chrome?.tabs?.sendMessage) return false;
  return new Promise((resolve) => {
    try {
      const maybePromise = chrome.tabs.sendMessage(
        tabId,
        { source: COMMAND_PALETTE_SOURCE, action },
        (response) => {
          void chrome.runtime?.lastError;
          resolve(Boolean(response?.ok));
        },
      );
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then((response) => resolve(Boolean(response?.ok))).catch(() => resolve(false));
      }
    } catch {
      resolve(false);
    }
  });
}

async function triggerCommandPaletteInTab(targetTab, action = 'toggle-command-palette') {
  let tab = targetTab;
  if (!tab?.id) {
    const [activeTab] = await queryTabs({ active: true, currentWindow: true });
    tab = activeTab;
  }
  if (typeof tab?.id !== 'number') return { ok: false };

  if (await sendCommandPaletteMessageToTab(tab.id, action)) {
    return { ok: true };
  }

  const tabUrl = String(tab.url || tab.pendingUrl || '');

  if (
    action === 'toggle-command-palette'
    && isInjectablePageUrl(tabUrl)
    && chrome?.scripting?.executeScript
  ) {
    try {
      await injectCommandPaletteTopFrame(tab.id);
      if (await sendCommandPaletteMessageToTab(tab.id, action)) {
        injectCommandPaletteChildFrames(tab.id);
        return { ok: true, injected: true };
      }
    } catch {
      // A aba pode bloquear scripting (ex.: páginas internas ou Chrome Web Store).
    }
  }

  if (action === 'toggle-command-palette' && isBrowserNewTabUrl(tabUrl) && chrome?.tabs?.update) {
    try {
      openCommandPaletteAfterLoad(tab.id);
      await chrome.tabs.update(tab.id, { url: COMMAND_PALETTE_NEW_TAB_URL });
      return { ok: true, navigated: true };
    } catch {
      return { ok: false };
    }
  }

  return { ok: false };
}

// Modelo híbrido (1.9.135): o manifesto só carrega a paleta de antemão no SIAGES, SUAP, SIAFI e
// Comprasnet. Nos demais sites o atalho injeta os scripts apenas na aba em que foi usado. O frame
// principal vem primeiro para a paleta abrir sem esperar os iframes; os frames filhos recebem só o
// encaminhador de Ctrl+K/Esc e a guarda de foco do PDF, em seguida e sem bloquear a abertura.
const COMMAND_PALETTE_FILES = ['extension-auth-client.js', 'user-preferences.js', 'command-palette.js'];
const COMMAND_PALETTE_NEW_TAB_URL = 'https://www.google.com/#siagesOpenPalette=1';
const COMMAND_PALETTE_NEW_TAB_WAIT_MS = 30000;

async function injectCommandPaletteTopFrame(tabId) {
  const target = { tabId };
  if (chrome?.scripting?.insertCSS) {
    await chrome.scripting.insertCSS({ target, files: ['command-palette.css'] }).catch(() => undefined);
  }
  await chrome.scripting.executeScript({ target, files: COMMAND_PALETTE_FILES });
}

function injectCommandPaletteChildFrames(tabId) {
  // O frame principal já tem a paleta; os iframes só recebem o script se forem páginas http(s)
  // fora do gov.br de autenticação, a mesma regra das entradas do manifesto.
  void (async () => {
    try {
      const frameIds = (await readInjectableFrames(tabId))
        .map((frame) => frame.frameId)
        .filter((frameId) => frameId !== 0);
      if (frameIds.length) {
        await chrome.scripting.executeScript({ target: { tabId, frameIds }, files: ['command-palette.js'] });
      }
    } catch {
      // Frames bloqueados não impedem o uso da paleta no frame principal.
    }
  })();
}

function isInjectablePageUrl(rawUrl) {
  try {
    const { protocol } = new URL(String(rawUrl || ''));
    return ['http:', 'https:'].includes(protocol) && !isRestrictedCommandPaletteUrl(rawUrl);
  } catch {
    return false;
  }
}

// Lê o endereço e o foco de cada frame da aba. Só esta função curta roda nos frames: os recursos
// da extensão entram depois, apenas nos frames http(s) fora de acesso.gov.br. "focused" marca o
// frame que tem o campo em foco (o documento com foco cujo elemento ativo não é outro iframe).
async function readInjectableFrames(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => {
      const tag = document.activeElement?.tagName;
      return { url: location.href, focused: document.hasFocus() && tag !== 'IFRAME' && tag !== 'FRAME' };
    },
  });
  return (Array.isArray(results) ? results : [])
    .filter((entry) => typeof entry?.frameId === 'number' && isInjectablePageUrl(entry.result?.url))
    .map((entry) => ({ frameId: entry.frameId, focused: Boolean(entry.result?.focused) }));
}

// Carregamento híbrido dos atalhos de clique (Ctrl+;) e do menu de colagem (Alt+V): o manifesto só
// os carrega de antemão nos sites de trabalho. Nos demais, on-demand-shortcuts.js (ou o comando
// Alt+V) pede a injeção, feita só no frame em que o atalho foi usado.
const ON_DEMAND_SHORTCUTS_SOURCE = 'siages-on-demand-shortcuts';
const ON_DEMAND_FEATURES = Object.freeze({
  'click-hints': Object.freeze({ css: ['click-hints.css'], js: ['click-hints.js'] }),
  'process-paste': Object.freeze({ css: ['process-paste-picker.css'], js: ['invoice-dedupe.js', 'process-paste-picker.js'] }),
});

async function injectOnDemandFeature(tabId, feature, frameIds) {
  const files = ON_DEMAND_FEATURES[feature];
  const target = { tabId, frameIds };
  if (chrome?.scripting?.insertCSS) {
    await chrome.scripting.insertCSS({ target, files: files.css }).catch(() => undefined);
  }
  await chrome.scripting.executeScript({ target, files: files.js });
}

async function sendProcessPasteMessageToTab(tabId, frameId) {
  if (typeof tabId !== 'number' || !chrome?.tabs?.sendMessage) return false;
  const message = { action: 'open-process-paste' };
  return new Promise((resolve) => {
    const callback = (response) => {
      void chrome.runtime?.lastError;
      resolve(Boolean(response?.ok));
    };
    try {
      const maybePromise = typeof frameId === 'number'
        ? chrome.tabs.sendMessage(tabId, message, { frameId }, callback)
        : chrome.tabs.sendMessage(tabId, message, callback);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then((response) => resolve(Boolean(response?.ok))).catch(() => resolve(false));
      }
    } catch {
      resolve(false);
    }
  });
}

// Alt+V: o frame com o campo em foco responde { ok: true } quando o menu está carregado. Sem
// resposta, injeta o menu nesse frame (ou no principal, se nenhum tiver foco) e repete a mensagem.
async function triggerProcessPasteInTab(targetTab) {
  let tab = targetTab;
  if (!tab?.id) {
    const [activeTab] = await queryTabs({ active: true, currentWindow: true });
    tab = activeTab;
  }
  if (typeof tab?.id !== 'number') return { ok: false };

  if (await sendProcessPasteMessageToTab(tab.id)) return { ok: true };

  if (!isInjectablePageUrl(tab.url || tab.pendingUrl) || !chrome?.scripting?.executeScript) return { ok: false };
  try {
    const frames = await readInjectableFrames(tab.id);
    const frame = frames.find((entry) => entry.focused) || frames.find((entry) => entry.frameId === 0);
    if (!frame) return { ok: false };
    await injectOnDemandFeature(tab.id, 'process-paste', [frame.frameId]);
    if (await sendProcessPasteMessageToTab(tab.id, frame.frameId)) {
      return { ok: true, injected: true, frameId: frame.frameId };
    }
  } catch {
    // A aba pode bloquear scripting (ex.: páginas internas ou Chrome Web Store).
  }
  return { ok: false };
}

// A Nova Guia não aceita scripts: o atalho leva a aba ao Google e injeta a paleta quando a página
// termina de carregar. O próprio script lê #siagesOpenPalette=1 e abre; se a âncora se perder no
// caminho, a mensagem de alternância abre a paleta.
function openCommandPaletteAfterLoad(tabId) {
  const onUpdated = chrome?.tabs?.onUpdated;
  if (!onUpdated?.addListener || !chrome?.scripting?.executeScript) return;
  let timer = null;
  const stop = () => {
    try { onUpdated.removeListener?.(listener); } catch { /* listener já removido */ }
    if (timer) clearTimeout(timer);
  };
  const listener = (updatedTabId, changeInfo, updatedTab) => {
    if (updatedTabId !== tabId || changeInfo?.status !== 'complete') return;
    const url = String(updatedTab?.url || '');
    if (!/^https:\/\/www\.google\.[^/]+\//i.test(url)) return;
    stop();
    void (async () => {
      try {
        await injectCommandPaletteTopFrame(tabId);
        const [probe] = await chrome.scripting.executeScript({
          target: { tabId },
          func: () => Boolean(document.getElementById('suape-cp-overlay')?.classList.contains('suape-cp-visible')),
        });
        if (!probe?.result) await sendCommandPaletteMessageToTab(tabId);
        injectCommandPaletteChildFrames(tabId);
      } catch {
        // A aba pode ter sido fechada ou navegado para uma página bloqueada.
      }
    })();
  };
  onUpdated.addListener(listener);
  timer = setTimeout(stop, COMMAND_PALETTE_NEW_TAB_WAIT_MS);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.source === COMMAND_PALETTE_SOURCE && ['toggle-in-top-frame', 'close-in-top-frame'].includes(message.type)) {
    const action = message.type === 'close-in-top-frame' ? 'close-command-palette' : 'toggle-command-palette';
    void triggerCommandPaletteInTab(sender?.tab, action)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha ao acionar a paleta.' }));
    return true;
  }
  if (message?.source === ON_DEMAND_SHORTCUTS_SOURCE && message.type === 'load-feature') {
    const tabId = sender?.tab?.id;
    const frameId = sender?.frameId;
    const feature = String(message.feature || '');
    if (
      sender?.id !== chrome.runtime.id
      || typeof tabId !== 'number'
      || typeof frameId !== 'number'
      || !Object.prototype.hasOwnProperty.call(ON_DEMAND_FEATURES, feature)
      || !isInjectablePageUrl(sender?.url)
      || !chrome?.scripting?.executeScript
    ) {
      sendResponse({ ok: false, error: 'Pedido de carregamento recusado.' });
      return undefined;
    }
    void injectOnDemandFeature(tabId, feature, [frameId])
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha ao carregar o atalho.' }));
    return true;
  }
  if (message?.source === 'siages-siafi-analysis') {
    void globalThis.SiagesSiafiAnalysisBackground.handle(message,sender,postSiafiAnalysis,options=>chrome.tabs.create(options))
      .then(result=>sendResponse({ok:true,...result}))
      .catch(error=>sendResponse({ok:false,error:error instanceof Error?error.message:'Falha na conferência.'}));
    return true;
  }
  if (message?.source === 'siages-siafi-evidence' && ['stage-upload', 'open-upload-here'].includes(message.type)) {
    void handleSiafiUploadStage(message, sender)
      .then(result => sendResponse({ ok: true, ...result }))
      .catch(error => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha ao enviar a captura ao SUAP.' }));
    return true;
  }
  if (message?.source === 'siages-upload' && ['find-siafi-capture', 'download-siafi-capture', 'consume-siafi-capture'].includes(message.type)) {
    void handleSiafiUploadPageMessage(message, sender)
      .then(result => sendResponse({ ok: true, ...result }))
      .catch(error => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha ao anexar a captura SIAFI.' }));
    return true;
  }
  if (message?.source === 'siages-imr-portal' && ['start-imr-batch', 'start-bolsa-batch'].includes(message.type)) {
    void handleImrPortalStartMessage(message, sender)
      .then(result => sendResponse({ ok: true, ...result }))
      .catch(error => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha ao iniciar a fila IMR.' }));
    return true;
  }
  if (
    message?.source === 'siages-upload'
    && ['imr-get-batch-state', 'imr-download-doc', 'imr-complete-doc', 'imr-skip-doc', 'imr-pause-batch', 'imr-error-doc'].includes(message.type)
  ) {
    void handleImrUploadPageMessage(message, sender)
      .then(result => sendResponse({ ok: true, ...result }))
      .catch(error => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha na fila de anexação IMR.' }));
    return true;
  }
  if (message?.source === SETTINGS_WINDOW_SOURCE && message.type === 'open-full-tab') {
    if (!isExtensionPopupPageUrl(sender?.url)) {
      sendResponse({ ok: false, error: 'Origem não autorizada para abrir as configurações.' });
      return undefined;
    }
    void (async () => {
      let sourceTab = null;
      if (Number.isInteger(message.sourceTabId) && message.sourceTabId >= 0 && chrome?.tabs?.get) {
        try { sourceTab = await Promise.resolve(chrome.tabs.get(message.sourceTabId)); } catch { sourceTab = null; }
      }
      if (!sourceTab) {
        const [activeTab] = await queryTabs({ active: true, currentWindow: true });
        sourceTab = activeTab || null;
      }
      return openSettingsTab(sourceTab, { section: message.section });
    })()
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha ao abrir as configurações.' }));
    return true;
  }
  if (message?.source === 'siages-extension-rd-sync') {
    if (!isExtensionPopupPageUrl(sender?.url)) {
      sendResponse({ ok: false, error: 'Acione a coleta pelo popup da extensão.' });
      return undefined;
    }
    void handleRdSyncMessage(message)
      .then(result => sendResponse({ ok: true, ...result }))
      .catch(error => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha na coleta de RDs.' }));
    return true;
  }
  if (
    (message?.source === 'suape-process-document' || message?.source === CLICK_HINTS_SOURCE || message?.source === 'siages-upload') &&
    (message.type === 'open-new-tab' || message.type === 'open-tab')
  ) {
    let url;
    try {
      url = new URL(String(message.url || ''), sender?.tab?.url || 'https://suap.ifrn.edu.br');
    } catch {
      sendResponse({ ok: false, error: 'URL inválida.' });
      return undefined;
    }
    if (!['http:', 'https:'].includes(url.protocol)) {
      sendResponse({ ok: false, error: 'Apenas links HTTP/HTTPS podem ser abertos em nova aba.' });
      return undefined;
    }
    void chrome.tabs.create({ url: url.href, active: true })
      .then((tab) => sendResponse({ ok: true, tabId: tab?.id }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Não foi possível abrir a nova aba.' }));
    return true;
  }
  if (message?.source === SITE_SESSION_SOURCE && message.type === 'suap-callback') {
    // Fallback disparado pelo content script em /suap-callback quando onUpdated não capturou ou a aba continuou aberta.
    let senderOrigin = '';
    try { senderOrigin = new URL(String(sender?.url || '')).origin; } catch { senderOrigin = ''; }
    if (sender?.id !== chrome.runtime.id || !SUAP_OAUTH_CALLBACK_ORIGINS.has(senderOrigin)) {
      sendResponse({ ok: false, error: 'Origem não autorizada.' });
      return undefined;
    }
    const callback = readSuapCallback(message.url || sender?.tab?.url || sender?.url);
    if (!callback) {
      sendResponse({ ok: true, handled: false, reason: 'invalid' });
      return undefined;
    }
    void handleSuapCallback(sender?.tab?.id, callback)
      .then((result) => sendResponse({
        ok: true,
        handled: Boolean(result?.handled),
        loginOk: result?.ok !== false,
        alreadyHandled: Boolean(result?.alreadyHandled),
        reason: result?.reason || '',
        message: result?.message || '',
      }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha no login pelo SUAP.' }));
    return true;
  }
  if (message?.source === SITE_SESSION_SOURCE && message.type === 'site-session') {
    // Só o script da extensão na página do SIAGES pode oferecer a sessão do site.
    let senderOrigin = '';
    try { senderOrigin = new URL(String(sender?.url || '')).origin; } catch { senderOrigin = ''; }
    if (sender?.id !== chrome.runtime.id || senderOrigin !== SIAGES_SITE_ORIGIN) {
      sendResponse({ ok: false, error: 'Origem não autorizada.' });
      return undefined;
    }
    void adoptSiteSession(message.accessToken)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch(() => sendResponse({ ok: false, error: 'Não foi possível aproveitar a sessão do site.' }));
    return true;
  }
  if (message?.source === AUTH_MESSAGE_SOURCE) {
    void handleAuthMessage(message, sender)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha na autenticação da extensão.' }));
    return true;
  }
  if (message?.source === SUMMARY_BLOCKS_POLICY_SOURCE && message.type === 'get-policy') {
    if (sender?.id && sender.id !== chrome.runtime.id) {
      sendResponse({ ok: false, error: 'Origem não autorizada.' });
      return undefined;
    }
    void fetchSummaryBlocksPolicy()
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch(() => sendResponse({ ok: false, error: 'Falha ao consultar visibilidade dos blocos.' }));
    return true;
  }
  if (message?.source === 'siages-siafi-deduction' && message.type === 'lookup-process') {
    void lookupSiafiDeductionProcess(message.processNumber)
      .then((process) => sendResponse({ ok: true, process }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha ao consultar o processo.' }));
    return true;
  }
  if (message?.source === 'siages-siafi-deduction' && message.type === 'lookup-ddf055-rate') {
    void lookupSiafiDdf055Rate(message.code)
      .then((rate) => sendResponse({ ok: true, rate }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha ao consultar a alíquota.' }));
    return true;
  }
  if (message?.source === PROCESS_REGISTRY_SOURCE) {
    void handleProcessRegistryMessage(message, sender)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha no registro de processos.' }));
    return true;
  }
  if (USAGE_TELEMETRY && message?.source === USAGE_TELEMETRY.SOURCE && message.type === 'track') {
    // Só aceita eventos dos scripts da própria extensão.
    if (sender?.id && sender.id !== chrome.runtime.id) return undefined;
    const name = message.kind === 'palette_command'
      ? USAGE_TELEMETRY.paletteResultName({ type: message.resultType, data: { id: message.resultId } })
      : message.name;
    trackExtensionUsage(message.kind, name, sender?.tab?.url || sender?.url || '');
    sendResponse({ ok: true });
    return undefined;
  }
  if (message?.source === PALETTE_DATA_SOURCE) {
    if (sender?.id && sender.id !== chrome.runtime.id) return undefined;
    void handlePaletteDataMessage(message)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha ao carregar os dados da paleta.' }));
    return true;
  }
  if (message?.source === SNIPPETS_SYNC_SOURCE) {
    if (!snippetsSync) {
      sendResponse({ ok: false, error: 'Sincronização de atalhos indisponível.' });
      return undefined;
    }
    void (message.type === 'reconcile' ? snippetsSync.reconcile() : snippetsSync.reconcileIfStale())
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha na sincronização dos atalhos.' }));
    return true;
  }
  if (message?.source === PREFERENCES_SYNC_SOURCE) {
    if (!preferencesSync) {
      sendResponse({ ok: false, error: 'Sincronização de preferências indisponível.' });
      return undefined;
    }
    void (message.type === 'reconcile' ? preferencesSync.reconcile() : preferencesSync.reconcileIfStale())
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha na sincronização das preferências.' }));
    return true;
  }
  if (message?.source === PROCESS_BOX_SYNC_SOURCE) {
    void handleProcessBoxSyncMessage(message, sender)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha na sincronização das caixas do SUAP.' }));
    return true;
  }
  return undefined;
});

const rdJobs = new Map();
async function postSiafiAnalysis(body) {
  const session = await refreshSessionIfNeeded();
  if (!session?.accessToken) throw new Error('Entre no SIAGES pelo popup da extensão para conferir com IA.');
  const response = await fetch(`${SUPABASE_URL}/functions/v1/analisar-liquidacao-siafi`, {
    method:'POST',headers:{apikey:SUPABASE_KEY,Authorization:`Bearer ${session.accessToken}`,'Content-Type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(60000),
  });
  const payload=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(payload.error || `Falha na conferência (HTTP ${response.status}).`);
  return payload;
}
const RD_STATUS_KEY = 'siages-suap-rd-status';
const RD_CAPTURE_TIMEOUT_MS = 90000;
async function postRdAction(body) {
  const session = await refreshSessionIfNeeded();
  if (!session?.accessToken) throw new Error('Entre no SIAGES no popup da extensão.');
  const response = await fetch(`${SUPABASE_URL}/functions/v1/sync-suap-rds`, {
    method: 'POST', headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Falha no sincronizador de RDs (HTTP ${response.status}).`);
  return payload;
}
async function saveRdStatus(unit, value) {
  const key = `${RD_STATUS_KEY}:${unit}`;
  await chrome.storage.local.set({ [key]: { ...value, unit, updatedAt: new Date().toISOString() } });
}
async function applyRdRun(unit, runId) {
  if (!runId) throw new Error('Identificador da conferência ausente. Retome a coleta.');
  const latest = await postRdAction({ action: 'status', suapUnitCode: unit, runId });
  if (latest.run?.status === 'applied') return latest.run;
  if (latest.run?.status !== 'preview' || !latest.run.complete) throw new Error('A conferência foi alterada ou está incompleta. Atualize o estado antes de aplicar.');
  const result = await postRdAction({ action: 'apply', suapUnitCode: unit, runId });
  return { ...latest.run, status: result.status };
}
async function handleRdSyncMessage(message) {
  const unit = message.scope === 'all' ? 'all' : String(message.unit || '');
  if (unit !== 'all' && !/^\d+$/.test(unit)) throw new Error('Unidade SUAP inválida.');
  if (message.type === 'pause') {
    const job = rdJobs.get(unit); if (job) job.stopped = true;
    return {};
  }
  if (message.type === 'status') {
    const stored = await chrome.storage.local.get(`${RD_STATUS_KEY}:${unit}`);
    return { status: stored[`${RD_STATUS_KEY}:${unit}`] || null, running: rdJobs.has(unit) };
  }
  if (message.type === 'apply') {
    if (rdJobs.size) throw new Error('Aguarde a conclusão da coleta.');
    if (unit === 'all') {
      const stored = await chrome.storage.local.get(`${RD_STATUS_KEY}:all`);
      const status = stored[`${RD_STATUS_KEY}:all`];
      const results = [];
      for (const entry of status?.results || []) {
        if (entry.run?.status !== 'preview' || !entry.run.complete) { results.push(entry); continue; }
        try {
          const runId = entry.run.id || entry.run.runId;
          const run = await applyRdRun(entry.unit, runId);
          results.push({ ...entry, run, error: undefined });
          await saveRdStatus(entry.unit, { run, running: false });
        } catch (error) { results.push({ ...entry, error: error instanceof Error ? error.message : 'Aplicação interrompida.' }); }
        // Persist per-unit success so reopening the popup does not apply it twice.
        await saveRdStatus('all', { ...status, results: [...results, ...status.results.slice(results.length)], running: false });
      }
      await saveRdStatus('all', { ...status, results, running: false });
      return { results };
    }
    const stored = await chrome.storage.local.get(`${RD_STATUS_KEY}:${unit}`);
    const runId = stored[`${RD_STATUS_KEY}:${unit}`]?.run?.id || stored[`${RD_STATUS_KEY}:${unit}`]?.run?.runId;
    if (!runId) throw new Error('Retome a coleta para carregar a conferência antes de aplicar.');
    const run = await applyRdRun(unit, runId);
    await saveRdStatus(unit, { run, running: false });
    return { status: run.status };
  }
  if (message.type !== 'start') throw new Error('Ação RD inválida.');
  if (rdJobs.size) throw new Error('Outra coleta de RDs está em andamento. Aguarde ou pause antes de iniciar.');
  const tab = await chrome.tabs.get(message.tabId);
  if (!tab?.url || new URL(tab.url).origin !== 'https://suap.ifrn.edu.br') throw new Error('Abra o SUAP autenticado antes de coletar as RDs.');
  const job = { stopped: false };
  rdJobs.set(unit, job);
  // Execution belongs to the worker, so closing the popup does not cancel it.
  const capture = async url => {
      // A frozen or discarded tab never settles the injected fetch; fail instead of stalling the collection forever.
      let timer;
      const results = await Promise.race([
        chrome.scripting.executeScript({ target: { tabId: tab.id }, func: globalThis.SuapeRdSync.capturePage, args: [url] }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('A aba do SUAP parou de responder. Deixe-a aberta (sem suspender) e retome a coleta.')), RD_CAPTURE_TIMEOUT_MS); }),
      ]).finally(() => clearTimeout(timer));
      const captured = results?.[0]?.result;
      if (captured?.error) throw new Error(captured.error);
      if (!captured) throw new Error('Não foi possível ler a aba SUAP. Faça login e retome.');
      return captured;
  };
  const collect = unit === 'all' ? (async () => {
    const { units } = await postRdAction({ action: 'units' });
    if (!Array.isArray(units) || !units.length) throw new Error('Catálogo de unidades SUAP indisponível.');
    return globalThis.SuapeRdSync.collectAll({ units, post: postRdAction, capture, stopped: () => job.stopped, forceFull:message.forceFull === true,
      progress: async status => {
        if (status.unit && status.run) await saveRdStatus(status.unit.value, { run: status.run, running: true });
        const { unit: currentUnit, ...batchStatus } = status;
        await saveRdStatus('all', { ...batchStatus, currentUnit });
      },
    });
  })() : globalThis.SuapeRdSync.collect({ unit, post: postRdAction, capture, stopped: () => job.stopped, forceFull:message.forceFull === true, progress: run => saveRdStatus(unit, { run, running: true }) });
  void collect.then(async result => {
    if (unit === 'all') {
      for (const entry of result.results) await saveRdStatus(entry.unit, { run: entry.run, error: entry.error, running: false });
      await saveRdStatus('all', result);
    } else await saveRdStatus(unit, { run: result, running: false, paused: job.stopped });
  })
    .catch(async error => {
      const latest = unit === 'all' ? null : await postRdAction({ action: 'status', suapUnitCode: unit }).catch(() => null);
      await saveRdStatus(unit, { run: latest?.run, running: false, error: error instanceof Error ? error.message : 'Coleta interrompida. Retome pela extensão.' });
    }).finally(() => rdJobs.delete(unit));
  return { started: true };
}

if (chrome?.action?.onClicked) {
  chrome.action.onClicked.addListener(async (tab) => {
    try {
      if (tab?.id && isSiafiPageUrl(tab.url)) {
        await syncActionPopupForTab(tab);
        if (typeof chrome.action?.openPopup === 'function') {
          try {
            await chrome.action.openPopup(Number.isInteger(tab.windowId) ? { windowId: tab.windowId } : {});
            return;
          } catch {
            // Se openPopup falhar ou não estiver disponível, abre em aba completa.
          }
        }
      }
      await openSettingsTab(tab);
    } catch {
      // Ignora erro ao abrir configurações.
    }
  });
}

if (chrome?.tabs?.onUpdated && chrome?.action?.setPopup) {
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo?.url || changeInfo?.status === 'loading' || changeInfo?.status === 'complete') {
      void syncActionPopupForTab({ id: tabId, url: changeInfo?.url || tab?.url });
    }
  });
}

if (chrome?.tabs?.onActivated && chrome?.action?.setPopup && chrome?.tabs?.get) {
  chrome.tabs.onActivated.addListener((activeInfo) => {
    void Promise.resolve(chrome.tabs.get(activeInfo.tabId))
      .then((tab) => syncActionPopupForTab(tab))
      .catch(() => undefined);
  });
}

if (chrome?.tabs?.onActivated) {
  chrome.tabs.onActivated.addListener(async (activeInfo) => {
    try {
      const stored = await chrome.storage.local.get(STORAGE_ACTIVE_PROCESSES);
      const activeMap = stored?.[STORAGE_ACTIVE_PROCESSES];
      if (activeMap && activeMap[activeInfo.tabId]) {
        activeMap[activeInfo.tabId].activeAt = Date.now();
        await chrome.storage.local.set({ [STORAGE_ACTIVE_PROCESSES]: activeMap });
      }
    } catch {
      // Ignora erro
    }
  });
}

if (chrome?.tabs?.onActivated) {
  chrome.tabs.onActivated.addListener(({ windowId }) => { void checkPendingSiafiUploads(windowId).catch(() => {}); });
}
if (chrome?.windows?.onFocusChanged) {
  chrome.windows.onFocusChanged.addListener((windowId) => { void checkPendingSiafiUploads(windowId).catch(() => {}); });
}

if (chrome?.tabs?.onRemoved) {
  chrome.tabs.onRemoved.addListener(async (tabId) => {
    try {
      const stored = await chrome.storage.local.get(STORAGE_ACTIVE_PROCESSES);
      const activeMap = stored?.[STORAGE_ACTIVE_PROCESSES];
      if (activeMap && activeMap[tabId]) {
        const closed = activeMap[tabId];
        delete activeMap[tabId];
        await chrome.storage.local.set({ [STORAGE_ACTIVE_PROCESSES]: activeMap });
        releaseSharedProcess(closed, activeMap);
      }
    } catch {
      // Ignora erro
    }
  });
}

if (chrome?.commands?.onCommand) {
  chrome.commands.onCommand.addListener(async (command, tab) => {
    trackExtensionUsage('keyboard_command', command, tab?.url || '');
    if (command === 'open-command-palette' || command === 'toggle-command-palette') {
      try {
        await triggerCommandPaletteInTab(tab);
      } catch {
        // Ignora erro
      }
      return;
    }
    if (command === 'open-process-paste') {
      try {
        await triggerProcessPasteInTab(tab);
      } catch {
        // Ignora erro
      }
    }
  });
}

async function ensureSessionRefreshAlarm() {
  const existingAlarm = await chrome.alarms.get?.(SESSION_REFRESH_ALARM);
  if (!existingAlarm) chrome.alarms.create(SESSION_REFRESH_ALARM, { periodInMinutes: 15 });
}

function getProcessBoxSyncStatus(state = {}) {
  const nextRunAt = PROCESS_BOX_SYNC?.getNextRunAt?.();
  return {
    phase: state.phase || 'idle',
    startedAt: state.startedAt || null,
    finishedAt: state.finishedAt || null,
    nextRunAt: nextRunAt?.toISOString?.() || state.nextRunAt || null,
    message: state.message || 'Sincronização programada para dias úteis às 07h, 10h, 13h e 15h.',
    boxesRead: Number(state.boxesRead || 0),
    processCount: Number(state.processCount || 0),
    completedCount: Number(state.completedCount || 0),
    errorCount: Number(state.errorCount || 0),
    lastError: state.lastError || null,
    currentProcess: state.currentProcess || null,
  };
}

async function readProcessBoxSyncState() {
  const stored = await chrome.storage.local.get(PROCESS_BOX_SYNC_STORAGE_KEY);
  return stored?.[PROCESS_BOX_SYNC_STORAGE_KEY] || {};
}

async function writeProcessBoxSyncState(state) {
  await chrome.storage.local.set({ [PROCESS_BOX_SYNC_STORAGE_KEY]: state });
}

async function ensureProcessBoxSyncAlarm() {
  if (!PROCESS_BOX_SYNC?.getNextRunAt || !chrome?.alarms?.create) return;
  const nextRunAt = PROCESS_BOX_SYNC.getNextRunAt();
  if (!nextRunAt) return;
  const existing = await chrome.alarms.get?.(PROCESS_BOX_SYNC_ALARM);
  if (!existing || Math.abs(Number(existing.scheduledTime || 0) - nextRunAt.getTime()) > 60_000) {
    chrome.alarms.create(PROCESS_BOX_SYNC_ALARM, { when: nextRunAt.getTime() });
  }
  const state = await readProcessBoxSyncState().catch(() => ({}));
  await writeProcessBoxSyncState({ ...state, nextRunAt: nextRunAt.toISOString() });
}

function supabaseHeaders(accessToken, extra = {}) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function fetchSupabaseRest(path, accessToken, options = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: supabaseHeaders(accessToken, options.headers || {}),
  });
  const body = await response.text().catch(() => '');
  if (!response.ok) {
    let detail = '';
    try { detail = JSON.parse(body)?.message || ''; } catch { /* Resposta sem JSON. */ }
    throw new Error(detail || `O SIAGES recusou a sincronização (HTTP ${response.status}).`);
  }
  if (!body) return null;
  try { return JSON.parse(body); } catch { return body; }
}

function safeProcessSyncError(error, secrets = []) {
  let message = error instanceof Error ? error.message : String(error || 'Falha ao sincronizar as caixas do SUAP.');
  for (const secret of secrets) {
    if (secret) message = message.split(secret).join('[oculto]');
  }
  return message.slice(0, 300);
}

async function getAuthenticatedTenant(accessToken) {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error('Entre novamente na extensão para sincronizar as caixas do SUAP.');
  const user = await response.json();
  if (!user?.id) throw new Error('Não foi possível identificar o usuário do SIAGES.');
  return user.id;
}

function normalizeProcessBoxIdentity(value) {
  try {
    const url = new URL(value);
    const params = new URLSearchParams(url.search);
    return `${url.origin}${url.pathname}?${[...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, val]) => `${key}=${val}`).join('&')}`;
  } catch {
    return String(value || '').trim();
  }
}

async function loadOrCreateDefaultProcessBoxes(tenantId, accessToken) {
  const defaults = PROCESS_BOX_SYNC?.DEFAULT_PROCESS_BOXES || [];
  const existing = await fetchSupabaseRest(
    `suap_caixas?select=id,nome,url,sync_automatica&tenant_id=eq.${encodeURIComponent(tenantId)}`,
    accessToken,
  );
  const rows = Array.isArray(existing) ? existing : [];
  const byIdentity = new Map(rows.map((box) => [normalizeProcessBoxIdentity(box.url), box]));

  for (const box of defaults) {
    const identity = normalizeProcessBoxIdentity(box.url);
    if (byIdentity.has(identity)) continue;
    const inserted = await fetchSupabaseRest('suap_caixas?select=id,nome,url,sync_automatica', accessToken, {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ tenant_id: tenantId, nome: box.name, url: box.url, sync_automatica: true }),
    });
    const row = Array.isArray(inserted) ? inserted[0] : null;
    if (row) {
      rows.push(row);
      byIdentity.set(identity, row);
    }
  }
  return defaults
    .map((box) => byIdentity.get(normalizeProcessBoxIdentity(box.url)))
    .filter((box) => box?.id && box.sync_automatica !== false);
}

async function getSuapSessionCookie() {
  if (!chrome?.cookies?.get) throw new Error('Permissão para consultar a sessão do SUAP indisponível. Recarregue a extensão.');
  const cookie = await chrome.cookies.get({ url: 'https://suap.ifrn.edu.br/', name: 'sessionid' });
  if (!cookie?.value) throw new Error('Faça login no SUAP no Chrome para sincronizar as caixas.');
  return cookie.value;
}

async function fetchProcessBoxHtml(url, sessionId, accessToken) {
  const parsedUrl = new URL(url);
  const path = `${parsedUrl.pathname}${parsedUrl.search}`;
  const response = await fetch(`${SUPABASE_URL}/functions/v1/suap-proxy`, {
    method: 'POST',
    headers: supabaseHeaders(accessToken),
    body: JSON.stringify({ path, method: 'GET', suapSessionId: sessionId }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.error) throw new Error(payload?.error || `Falha ao ler uma caixa do SUAP (HTTP ${response.status}).`);
  if (typeof payload?.text !== 'string') throw new Error('O SUAP não devolveu o conteúdo da caixa de processos.');
  if (!payload.text.trim()) throw new Error('O SUAP devolveu uma caixa vazia; o inventário anterior foi preservado.');
  return PROCESS_BOX_SYNC.parseProcessBoxHtml(payload.text);
}

async function fetchAllTenantProcesses(tenantId, accessToken) {
  const all = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await fetchSupabaseRest(
      `processos?select=id,suap_id,status,num_processo,pdf_url&tenant_id=eq.${encodeURIComponent(tenantId)}&order=created_at.asc`,
      accessToken,
      { headers: { Range: `${offset}-${offset + 999}`, 'Range-Unit': 'items' } },
    );
    const rows = Array.isArray(page) ? page : [];
    all.push(...rows);
    if (rows.length < 1000) return all;
  }
}

async function reconcileProcessBox(box, scraped, rowsBySuapId, tenantId, accessToken) {
  const processIds = [...new Set(scraped.map((process) => rowsBySuapId.get(process.suapId)?.id).filter(Boolean))];
  const encodedBoxId = encodeURIComponent(box.id);
  const encodedTenantId = encodeURIComponent(tenantId);
  const current = await fetchSupabaseRest(
    `suap_processo_caixas?select=processo_id&tenant_id=eq.${encodedTenantId}&caixa_id=eq.${encodedBoxId}`,
    accessToken,
  );
  const observed = new Set(processIds);
  const stale = (Array.isArray(current) ? current : []).map((row) => row.processo_id).filter((id) => !observed.has(id));
  for (let offset = 0; offset < stale.length; offset += 100) {
    const staleBatch = stale.slice(offset, offset + 100);
    await fetchSupabaseRest(
      `suap_processo_caixas?tenant_id=eq.${encodedTenantId}&caixa_id=eq.${encodedBoxId}&processo_id=in.(${staleBatch.map(encodeURIComponent).join(',')})`,
      accessToken,
      { method: 'DELETE' },
    );
  }
  if (processIds.length) {
    const memberships = processIds.map((processo_id) => ({ processo_id, caixa_id: box.id, tenant_id: tenantId, last_seen_at: new Date().toISOString() }));
    await fetchSupabaseRest(
      'suap_processo_caixas?on_conflict=processo_id,caixa_id',
      accessToken,
      { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(memberships) },
    );
  }
  await fetchSupabaseRest(`suap_caixas?id=eq.${encodedBoxId}&tenant_id=eq.${encodedTenantId}`, accessToken, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ last_sync_at: new Date().toISOString() }),
  });
}

let processBoxSyncInFlight = null;
let processQueueAdvanceInFlight = null;

// Processos que não são de pagamento (process-document.js grava a decisão) não voltam à fila a cada sincronização.
// O de empenho é revisto todo dia, porque pode receber a nota fiscal; os demais, uma vez por semana.
const PROCESS_DECISION_KEY_PREFIX = 'siages-process-decision:';
const PROCESS_RECHECK_MS = { empenho: 20 * 60 * 60 * 1000, outros: 7 * 24 * 60 * 60 * 1000 };
async function removeSkippedProcesses(queue, now = Date.now()) {
  if (!queue.length) return queue;
  const keys = queue.map((process) => `${PROCESS_DECISION_KEY_PREFIX}${process.suapId}`);
  const stored = await new Promise((resolve) => chrome.storage.local.get(keys, (values) => resolve(values || {})));
  return queue.filter((_process, index) => {
    const decision = stored[keys[index]];
    if (!decision?.skipped) return true;
    return now - Number(decision.at || 0) >= (PROCESS_RECHECK_MS[decision.kind] || PROCESS_RECHECK_MS.outros);
  });
}

async function startNextQueuedProcess() {
  if (processQueueAdvanceInFlight) return processQueueAdvanceInFlight;
  processQueueAdvanceInFlight = (async () => {
    let state = await readProcessBoxSyncState();
    if (state.phase !== 'processing' || state.activeTabId != null) return;
    const queue = Array.isArray(state.queue) ? state.queue : [];
    while (Number(state.queueIndex || 0) < queue.length) {
      const index = Number(state.queueIndex || 0);
      const process = queue[index];
      await writeProcessBoxSyncState({ ...state, currentProcess: process.numProcesso || `Processo ${process.suapId}`, message: `Processando ${process.numProcesso || process.suapId} (${index + 1}/${queue.length})...` });
      try {
        const tab = await chrome.tabs.create({ url: process.url, active: false });
        await writeProcessBoxSyncState({ ...state, activeTabId: tab.id, activeSuapId: process.suapId, currentProcess: process.numProcesso || `Processo ${process.suapId}`, message: `Processando ${process.numProcesso || process.suapId} (${index + 1}/${queue.length})...` });
        return;
      } catch {
        state = { ...state, queueIndex: index + 1, errorCount: Number(state.errorCount || 0) + 1, lastError: `Não foi possível abrir o processo ${process.suapId}.` };
        await writeProcessBoxSyncState(state);
      }
    }

    {
      const finished = {
        ...state,
        phase: state.errorCount ? 'completed_with_errors' : 'completed',
        finishedAt: new Date().toISOString(),
        message: `Sincronização concluída: ${state.completedCount || 0} processo(s) processado(s), ${state.errorCount || 0} erro(s).`,
        currentProcess: null,
        queue: [],
        queueIndex: 0,
        activeTabId: null,
      };
      delete finished.lastError;
      await writeProcessBoxSyncState(finished);
    }
  })().finally(() => { processQueueAdvanceInFlight = null; });
  return processQueueAdvanceInFlight;
}

async function finishActiveQueuedProcess(status, sender) {
  const state = await readProcessBoxSyncState();
  if (state.phase !== 'processing' || state.activeTabId !== sender?.tab?.id || String(state.activeSuapId) !== String(status?.suapId)) return { accepted: false };
  if (!['ready', 'error'].includes(status?.status)) return { accepted: true };

  const updated = {
    ...state,
    activeTabId: null,
    activeSuapId: null,
    queueIndex: Number(state.queueIndex || 0) + 1,
    completedCount: Number(state.completedCount || 0) + (status.status === 'ready' ? 1 : 0),
    errorCount: Number(state.errorCount || 0) + (status.status === 'error' ? 1 : 0),
    lastError: status.status === 'error' ? String(status.message || 'Falha no processamento do processo.').slice(0, 300) : state.lastError,
    currentProcess: null,
  };
  await writeProcessBoxSyncState(updated);
  chrome.tabs.remove(sender.tab.id, () => void chrome.runtime.lastError);
  await startNextQueuedProcess();
  return { accepted: true };
}

async function runProcessBoxSync(trigger = 'scheduled') {
  if (processBoxSyncInFlight) return processBoxSyncInFlight;
  processBoxSyncInFlight = (async () => {
    const previous = await readProcessBoxSyncState();
    if (previous.phase === 'processing') return { started: false, message: 'A sincronização já está em andamento.' };

    const startedAt = new Date().toISOString();
    let state = {
      phase: 'inventory',
      trigger,
      startedAt,
      finishedAt: null,
      message: 'Lendo as caixas de processos do SUAP...',
      boxesRead: 0,
      processCount: 0,
      completedCount: 0,
      errorCount: 0,
      queue: [],
      queueIndex: 0,
      activeTabId: null,
      activeSuapId: null,
      nextRunAt: PROCESS_BOX_SYNC?.getNextRunAt?.()?.toISOString?.() || null,
    };
    await writeProcessBoxSyncState(state);
    const secrets = [];
    try {
      const session = await refreshSessionIfNeeded();
      if (!session?.accessToken) throw new Error('Entre na extensão com a conta do SIAGES para sincronizar as caixas.');
      secrets.push(session.accessToken);
      const tenantId = await getAuthenticatedTenant(session.accessToken);
      const boxes = await loadOrCreateDefaultProcessBoxes(tenantId, session.accessToken);
      if (!boxes.length) throw new Error('Ative a sincronização automática em pelo menos uma das duas caixas padrão do SUAP.');
      const suapSessionId = await getSuapSessionCookie();
      secrets.push(suapSessionId);
      const scrapedByBox = new Map();
      let boxErrors = 0;

      for (const box of boxes) {
        try {
          const scraped = await fetchProcessBoxHtml(box.url, suapSessionId, session.accessToken);
          scrapedByBox.set(box.id, { box, processes: scraped.map((process) => ({ ...process, caixa: box.nome })) });
          state = { ...state, boxesRead: state.boxesRead + 1, message: `Caixa lida: ${box.nome} (${scraped.length} processo(s)).` };
          await writeProcessBoxSyncState(state);
        } catch (error) {
          boxErrors += 1;
          state = { ...state, errorCount: boxErrors, lastError: safeProcessSyncError(error, secrets) };
          await writeProcessBoxSyncState(state);
        }
      }
      if (!scrapedByBox.size) throw new Error(state.lastError || 'Nenhuma das caixas padrão pôde ser lida.');

      const allProcesses = [...scrapedByBox.values()].flatMap(({ processes }) => processes);
      const uniqueProcesses = [...new Map(allProcesses.map((process) => [process.suapId, process])).values()];
      const existingRows = await fetchAllTenantProcesses(tenantId, session.accessToken);
      const rowsBySuapId = new Map(existingRows.map((row) => [String(row.suap_id), row]));
      const missingProcesses = uniqueProcesses.filter((process) => !rowsBySuapId.has(process.suapId));
      for (let offset = 0; offset < missingProcesses.length; offset += 100) {
        const batch = missingProcesses.slice(offset, offset + 100);
        const insertedPayload = batch.map((process) => ({
          tenant_id: tenantId,
          suap_id: process.suapId,
          url: process.url,
          status: 'pending_extraction',
          updated_at: new Date().toISOString(),
          ...(process.numProcesso ? { num_processo: process.numProcesso } : {}),
          ...(process.caixa ? { caixa: process.caixa } : {}),
        }));
        try {
          const insertedRows = await fetchSupabaseRest('processos?select=id,suap_id,status,num_processo,pdf_url', session.accessToken, {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify(insertedPayload),
          });
          for (const row of Array.isArray(insertedRows) ? insertedRows : []) rowsBySuapId.set(String(row.suap_id), row);
          if (batch.some((process) => !rowsBySuapId.has(process.suapId))) {
            throw new Error('O SIAGES não confirmou todos os processos novos.');
          }
        } catch (error) {
          const refreshed = await fetchAllTenantProcesses(tenantId, session.accessToken);
          for (const row of refreshed) rowsBySuapId.set(String(row.suap_id), row);
          if (batch.some((process) => !rowsBySuapId.has(process.suapId))) throw error;
        }
      }
      for (const { box, processes } of scrapedByBox.values()) {
        await reconcileProcessBox(box, processes, rowsBySuapId, tenantId, session.accessToken);
      }

      const processQueue = await removeSkippedProcesses(uniqueProcesses
        .map((process) => ({ process, row: rowsBySuapId.get(process.suapId) }))
        .filter(({ row }) => ['pending_extraction', 'pdf_uploaded'].includes(row?.status))
        .map(({ process, row }) => ({ suapId: process.suapId, numProcesso: process.numProcesso || row.num_processo || '', url: process.url })));
      state = {
        ...state,
        phase: 'processing',
        processCount: uniqueProcesses.length,
        errorCount: boxErrors,
        lastError: boxErrors ? state.lastError : null,
        queue: processQueue,
        queueIndex: 0,
        activeTabId: null,
        activeSuapId: null,
        message: `${uniqueProcesses.length} processo(s) sincronizado(s); ${processQueue.length} pendente(s) de PDF/IA.`,
      };
      await writeProcessBoxSyncState(state);
      await startNextQueuedProcess();
      return { started: true };
    } catch (error) {
      const failed = {
        ...state,
        phase: 'error',
        finishedAt: new Date().toISOString(),
        message: safeProcessSyncError(error, secrets),
        lastError: safeProcessSyncError(error, secrets),
        queue: [],
        activeTabId: null,
        activeSuapId: null,
      };
      await writeProcessBoxSyncState(failed);
      return { started: false, error: failed.message };
    }
  })().finally(() => { processBoxSyncInFlight = null; });
  return processBoxSyncInFlight;
}

async function handleProcessBoxSyncMessage(message, sender) {
  if (message.type === 'get-status') return { status: getProcessBoxSyncStatus(await readProcessBoxSyncState()) };
  if (message.type === 'sync-now') {
    void runProcessBoxSync('manual').catch(() => undefined);
    return { started: true, message: 'Sincronização solicitada. Acompanhe o andamento no popup da extensão.' };
  }
  if (message.type === 'process-status') return finishActiveQueuedProcess(message.payload || {}, sender);
  throw new Error('Operação de sincronização de caixas desconhecida.');
}

async function resumeQueuedProcessSync() {
  const state = await readProcessBoxSyncState().catch(() => ({}));
  if (state.phase !== 'processing') return;
  if (state.activeTabId != null) {
    try {
      await chrome.tabs.get(state.activeTabId);
      return;
    } catch {
      await writeProcessBoxSyncState({ ...state, activeTabId: null, activeSuapId: null, errorCount: Number(state.errorCount || 0) + 1, lastError: 'O Chrome encerrou uma aba durante o processamento; retomando a fila.' });
    }
  }
  await startNextQueuedProcess();
}

if (chrome?.tabs?.onRemoved) {
  chrome.tabs.onRemoved.addListener(async (tabId) => {
    const state = await readProcessBoxSyncState().catch(() => ({}));
    if (state.phase !== 'processing' || state.activeTabId !== tabId) return;
    await writeProcessBoxSyncState({ ...state, activeTabId: null, activeSuapId: null, queueIndex: Number(state.queueIndex || 0) + 1, errorCount: Number(state.errorCount || 0) + 1, lastError: 'A aba de um processo foi fechada antes da conclusão.' });
    await startNextQueuedProcess();
  });
}

async function scheduleProcessBoxSync() {
  await ensureProcessBoxSyncAlarm();
  const state = await readProcessBoxSyncState().catch(() => ({}));
  if (state.phase === 'inventory') {
    void runProcessBoxSync('resume').catch(() => undefined);
    return;
  }
  await resumeQueuedProcessSync();
}

function scheduleSessionRefresh() {
  void ensureSessionRefreshAlarm();
  void refreshSessionIfNeeded().catch(() => undefined);
  void snippetsSync?.reconcile();
  void flowsSync?.reconcile();
  void preferencesSync?.reconcile();
  void publishOpenProcessTabs().catch(() => undefined);
  void syncActionPopupForAllTabs().catch(() => undefined);
}

// Edição de atalhos e preferências neste perfil sobe para o SIAGES; o que acabou de chegar de lá não retorna.
chrome.storage.onChanged?.addListener((changes, area) => {
  if (area === 'sync' && changes?.[SNIPPETS_SYNC?.SNIPPETS_KEY]) void snippetsSync?.reconcile();
  if (area === 'sync' && changes?.[globalThis.SiagesFlowsSync?.FLOWS_KEY]) void flowsSync?.reconcile();
  if (area === 'sync' && changes?.[PREFERENCES_SYNC?.PREFERENCES_KEY]) void preferencesSync?.reconcile();
  if ((area === 'sync' || area === 'local') && changes?.[PREFERENCES_SYNC?.CUSTOM_MODELS_KEY]) void preferencesSync?.reconcile();
  if ((area === 'local' || area === 'sync') && changes?.[PREFERENCES_SYNC?.DEDUCTION_PATTERNS_KEY]) void preferencesSync?.reconcile();
});

// Retorno do login SUAP iniciado pela extensão: lê o código da aba antes do site e fecha a aba.
chrome.tabs?.onUpdated?.addListener?.((tabId, changeInfo, tab) => {
  onSuapCallbackTab(tabId, changeInfo?.url || tab?.url);
});
chrome.tabs?.onReplaced?.addListener?.((addedTabId) => {
  if (!chrome.tabs?.get) return;
  void Promise.resolve(chrome.tabs.get(addedTabId))
    .then((tab) => onSuapCallbackTab(addedTabId, tab?.url))
    .catch(() => undefined);
});

void ensureSessionRefreshAlarm();
void scheduleProcessBoxSync().catch(() => undefined);
void syncActionPopupForAllTabs().catch(() => undefined);
chrome.runtime.onInstalled.addListener(scheduleSessionRefresh);
chrome.runtime.onStartup.addListener(scheduleSessionRefresh);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SESSION_REFRESH_ALARM) {
    void refreshSessionIfNeeded().catch(() => undefined);
    void snippetsSync?.reconcileIfStale();
    void flowsSync?.reconcileIfStale();
    void preferencesSync?.reconcileIfStale();
    void usageTelemetry?.flush().catch(() => undefined);
    void publishOpenProcessTabs().catch(() => undefined);
  }
  if (alarm.name === PROCESS_BOX_SYNC_ALARM) {
    void ensureProcessBoxSyncAlarm().catch(() => undefined);
    void runProcessBoxSync('scheduled').catch(() => undefined);
  }
});
