import { readFileSync } from 'node:fs';
import { fireEvent, waitFor } from '@testing-library/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { extensionFixturePath } from '@/test/extensionFixtures';

type ThemeTokens = {
  mode: 'light' | 'dark' | 'high-contrast';
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  muted: string;
  primary: string;
  primaryStrong: string;
  onPrimary: string;
  primarySoft: string;
  danger: string;
  heading: string;
};

type DetectedTheme = {
  isSuap: boolean;
  detected: boolean;
  mode: 'light' | 'dark' | 'high-contrast';
  themeId: string;
  label: string;
  tokens: ThemeTokens | null;
  signature: string;
};

type SuapThemeApi = {
  parseCssColor: (raw: string) => { r: number; g: number; b: number; a: number } | null;
  relativeLuminance: (rgb: { r: number; g: number; b: number }) => number;
  contrastRatio: (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) => number;
  ensureContrast: (fg: { r: number; g: number; b: number }, bg: { r: number; g: number; b: number }, minRatio?: number) => { r: number; g: number; b: number; a: number };
  isSuapHost: (win?: Window) => boolean;
  detectSuapTheme: (options?: { doc?: Document; win?: Window; hostEl?: Element | null; force?: boolean }) => DetectedTheme;
  applyToToolkit: (elements: Element | Element[], themeResult: DetectedTheme | null, options?: { overrideMode?: string }) => string;
  applyToCommandPalette: (elements: Element | Element[], themeResult: DetectedTheme | null, options?: { overrideMode?: string }) => string;
  applyToPastePicker: (elements: Element | Element[], themeResult: DetectedTheme | null) => string;
  getNoticeStyles: (tone: string, themeResult: DetectedTheme | null) => {
    bg: string;
    border: string;
    text: string;
    muted: string;
    badgeBg: string;
    badgeText: string;
    accentBg: string;
    accentText: string;
  };
};

const themeScript = readFileSync(extensionFixturePath('suap-theme.js'), 'utf8');
const processScript = readFileSync(extensionFixturePath('process-document.js'), 'utf8');
const authScript = readFileSync(extensionFixturePath('extension-auth-client.js'), 'utf8');
const paletteScript = readFileSync(extensionFixturePath('command-palette.js'), 'utf8');
const pasteScript = readFileSync(extensionFixturePath('process-paste-picker.js'), 'utf8');
const originalLocationDescriptor = Object.getOwnPropertyDescriptor(window, 'location');

function stubLocation(url: string) {
  const parsed = new URL(url);
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      href: parsed.href,
      origin: parsed.origin,
      protocol: parsed.protocol,
      host: parsed.host,
      hostname: parsed.hostname,
      pathname: parsed.pathname,
      search: parsed.search,
      hash: parsed.hash,
      assign: vi.fn(),
      replace: vi.fn(),
      reload: vi.fn(),
    },
  });
}

function loadSuapTheme(): SuapThemeApi {
  const win = window as typeof window & { SiagesSuapTheme?: SuapThemeApi };
  delete win.SiagesSuapTheme;
  window.eval(themeScript);
  if (!win.SiagesSuapTheme) throw new Error('suap-theme.js nao carregado');
  return win.SiagesSuapTheme;
}

function setupSuapThemeDom({
  stylesheetHref = '/static/css/main_default.css?v=1',
  bodyBg = '#f5f5f5',
  cardBg = '#ffffff',
  cardBorder = '#dcdcdc',
  textColor = '#222222',
  accentBg = '#2f9e41',
  bodyClass = '',
}: {
  stylesheetHref?: string;
  bodyBg?: string;
  cardBg?: string;
  cardBorder?: string;
  textColor?: string;
  accentBg?: string;
  bodyClass?: string;
}) {
  document.head.innerHTML = stylesheetHref ? `<link rel="stylesheet" href="${stylesheetHref}">` : '';
  document.body.className = bodyClass;
  document.body.style.backgroundColor = bodyBg;
  document.body.style.color = textColor;
  document.body.innerHTML = `
    <main>
      <a class="btn primary" style="background-color: ${accentBg}; color: #ffffff;" href="#">Ação</a>
      <aside class="right">
        <div class="box" style="background-color: ${cardBg}; border: 1px solid ${cardBorder}; color: ${textColor};">
          <div>Recebido por COFINC/CN</div>
        </div>
      </aside>
      <p>Processo 23035.000001.2026-11</p>
    </main>
  `;
}

describe('Adaptacao automatica ao tema do SUAP (suap-theme.js)', () => {
  beforeEach(() => {
    stubLocation('https://suap.ifrn.edu.br/processo_eletronico/processo/321/');
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    document.body.className = '';
    document.body.removeAttribute('style');
    document.documentElement.className = '';
    document.documentElement.removeAttribute('style');
    try { localStorage.removeItem('siages-palette-theme'); } catch { /* noop */ }
  });

  afterEach(() => {
    const win = window as typeof window & Record<string, unknown>;
    (win.__suapeSolrecfin as { destroy?: () => void } | undefined)?.destroy?.();
    (win.__siagesSuapProcessDocument as { disposeDocumentAnalysis?: () => void } | undefined)?.disposeDocumentAnalysis?.();
    delete win.SiagesSuapTheme;
    delete win.SiagesExtensionAuth;
    delete win.__SIAGES_SUAP_PROCESS_TEST__;
    delete win.__siagesSuapProcessDocument;
    delete win.__suapeProcessPastePickerLoaded;
    delete win.__suapeProcessPastePicker;
    delete win.__suapeCommandPaletteLoaded;
    delete win.chrome;
    if (originalLocationDescriptor) {
      Object.defineProperty(window, 'location', originalLocationDescriptor);
    }
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    document.body.className = '';
    document.body.removeAttribute('style');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('interpreta cores CSS e garante contraste WCAG minimo', () => {
    const api = loadSuapTheme();
    expect(api.parseCssColor('#0f172a')).toEqual({ r: 15, g: 23, b: 42, a: 1 });
    expect(api.parseCssColor('rgb(47, 158, 65)')).toEqual({ r: 47, g: 158, b: 65, a: 1 });
    expect(api.parseCssColor('rgba(0, 0, 0, 0)')).toBeNull();
    expect(api.parseCssColor('transparent')).toBeNull();

    const surface = { r: 255, g: 255, b: 255, a: 1 };
    const lowContrast = { r: 210, g: 210, b: 210, a: 1 };
    const adjusted = api.ensureContrast(lowContrast, surface, 4.5);
    expect(api.contrastRatio(adjusted, surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('detecta tema Luna (escuro) e extrai paleta escura com textos claros e cor nativa do botao do SUAP', () => {
    document.head.innerHTML = '<link rel="stylesheet" href="/static/css/main_luna.css?v=9">';
    document.body.style.backgroundColor = '#12141a';
    document.body.style.color = '#888888';
    document.body.innerHTML = `
      <main>
        <ul class="action-bar">
          <li><a class="btn primary" style="background-color: #00a8ff; color: #111827;" href="#">Encaminhar</a></li>
        </ul>
        <div class="box" style="background-color: #1c202a; border: 1px solid #303746; color: #9ca3af;">
          <h3 style="color: #20c997;">Dados gerais</h3>
          <dl>
            <dt style="color: #9ca3af;">Tipo:</dt>
            <dd style="color: #ffffff;">Gestão de Contrato</dd>
          </dl>
        </div>
        <aside class="right"><div class="box" style="background-color: #1c202a; border: 1px solid #303746;"></div></aside>
      </main>
    `;
    const api = loadSuapTheme();
    const detected = api.detectSuapTheme();

    expect(detected.isSuap).toBe(true);
    expect(detected.detected).toBe(true);
    expect(detected.mode).toBe('dark');
    expect(detected.themeId).toBe('luna');
    expect(detected.label).toBe('Escuro (Luna)');
    expect(detected.tokens?.bg).toBe('#12141a');
    expect(detected.tokens?.surface).toBe('#1c202a');
    expect(detected.tokens?.text).toBe('#ffffff');
    expect(detected.tokens?.heading).toBe('#20c997');
    expect(detected.tokens?.primaryStrong).toBe('#20c997');
    expect(detected.tokens?.onPrimary).toBe('#000000');

    // Contraste alto nos valores, rotulos e botao nativo do SUAP
    const textRgb = api.parseCssColor(detected.tokens!.text)!;
    const mutedRgb = api.parseCssColor(detected.tokens!.muted)!;
    const surfaceRgb = api.parseCssColor(detected.tokens!.surface)!;
    const primaryStrongRgb = api.parseCssColor(detected.tokens!.primaryStrong)!;
    const onPrimaryRgb = api.parseCssColor(detected.tokens!.onPrimary)!;
    expect(api.contrastRatio(textRgb, surfaceRgb)).toBeGreaterThanOrEqual(12);
    expect(api.contrastRatio(mutedRgb, surfaceRgb)).toBeGreaterThanOrEqual(5.5);
    expect(api.contrastRatio(primaryStrongRgb, onPrimaryRgb)).toBeGreaterThanOrEqual(4.5);
  });

  it('detecta tema Aurora (claro) e herda cor primaria lilas em vez do verde fixo', () => {
    setupSuapThemeDom({
      stylesheetHref: '/static/css/main_aurora.css?v=2',
      bodyBg: '#f7f5fa',
      cardBg: '#ffffff',
      cardBorder: '#e3daf0',
      textColor: '#2d2338',
      accentBg: '#6b46c1',
    });
    const api = loadSuapTheme();
    const detected = api.detectSuapTheme();

    expect(detected.mode).toBe('light');
    expect(detected.themeId).toBe('aurora');
    expect(detected.label).toBe('Claro (Aurora)');
    expect(detected.tokens?.bg).toBe('#f7f5fa');
    // Cor primaria deriva do lilas/roxo do Aurora (componente azul > verde)
    const primaryRgb = api.parseCssColor(detected.tokens!.primary)!;
    expect(primaryRgb.b).toBeGreaterThan(primaryRgb.g);
    expect(api.contrastRatio(primaryRgb, api.parseCssColor(detected.tokens!.surface)!)).toBeGreaterThanOrEqual(4.5);
  });

  it('preserva a cor de texto real do SUAP no tema claro mesmo quando o body tem fundo escuro da barra lateral', () => {
    document.head.innerHTML = '<link rel="stylesheet" href="/static/css/main_default.css?v=1">';
    document.body.style.backgroundColor = '#12151c';
    document.body.style.color = '#1a1a1a';
    document.body.innerHTML = `
      <main>
        <a class="btn success" style="background-color: #1b7a1f; color: #ffffff;" href="#">Ação</a>
        <div class="box" style="background-color: #ffffff; border: 1px solid #e0e0e0; color: #1a1a1a;">
          <h3 style="color: #097164;">Dados gerais</h3>
          <dl>
            <dt style="color: #666666;">Tipo:</dt>
            <dd style="color: #1a1a1a;">Gestão de Contrato: Processo de Pagamento</dd>
          </dl>
        </div>
        <aside class="right" style="background-color: #f2f2f2;"></aside>
      </main>
    `;
    const api = loadSuapTheme();
    const hostEl = document.querySelector('aside.right');
    const detected = api.detectSuapTheme({ hostEl });

    expect(detected.mode).toBe('light');
    expect(detected.tokens?.surface).toBe('#ffffff');
    // Fundo claro coerente com o tema claro (nunca herda o #12151c escuro do body)
    expect(api.relativeLuminance(api.parseCssColor(detected.tokens!.bg)!)).toBeGreaterThanOrEqual(0.28);
    // Mantem exatamente a cor de texto e de rotulo do SUAP sem lavar para cinza claro
    expect(detected.tokens?.text).toBe('#1a1a1a');
    expect(detected.tokens?.muted).toBe('#666666');
  });

  it('detecta tema Alto Contraste e aplica texto preto legivel sobre destaque amarelo', () => {
    setupSuapThemeDom({
      stylesheetHref: '/static/css/main_contraste.css?v=1',
      bodyBg: '#000000',
      cardBg: '#000000',
      cardBorder: '#ffff00',
      textColor: '#ffffff',
      accentBg: '#ffff00',
    });
    const api = loadSuapTheme();
    const detected = api.detectSuapTheme();

    expect(detected.mode).toBe('high-contrast');
    expect(detected.themeId).toBe('contraste');
    expect(detected.label).toBe('Alto contraste');
    expect(detected.tokens?.bg).toBe('#000000');
    expect(detected.tokens?.onPrimary).toBe('#000000');
    const primaryRgb = api.parseCssColor(detected.tokens!.primary)!;
    const onPrimaryRgb = api.parseCssColor(detected.tokens!.onPrimary)!;
    expect(api.contrastRatio(primaryRgb, onPrimaryRgb)).toBeGreaterThanOrEqual(7);
  });

  it('classifica como escuro pela luminancia real mesmo com main_default.css (ex.: Dark Reader)', () => {
    setupSuapThemeDom({
      stylesheetHref: '/static/css/main_default.css?v=1',
      bodyBg: '#181a1b',
      cardBg: '#202325',
      cardBorder: '#3a3e41',
      textColor: '#e8e6e3',
      accentBg: '#22c55e',
    });
    const api = loadSuapTheme();
    const detected = api.detectSuapTheme();

    expect(detected.mode).toBe('dark');
    expect(detected.tokens?.surface).toBe('#202325');
  });

  it('nao confunde tema escuro normal (fundo #141414, texto branco e botao menta) com alto contraste e mantem bordas sutis', () => {
    document.head.innerHTML = '<link rel="stylesheet" href="/static/css/main_default.css?v=1">';
    document.body.style.backgroundColor = '#141414';
    document.body.innerHTML = `
      <main>
        <ul class="action-bar">
          <li><a class="btn primary" style="background-color: #00a8ff; color: #111827;" href="#">Encaminhar</a></li>
          <li><a class="btn" style="background-color: #a7f3d0; color: #111827;" href="#">Ações</a></li>
        </ul>
        <div class="box" style="background-color: #161818; border: 1px solid #a7f3d0; color: #a1a1aa;">
          <dl>
            <dt style="color: #9ca3af;">Tipo:</dt>
            <dd style="color: #ffffff;">Processo</dd>
          </dl>
        </div>
      </main>
    `;
    const api = loadSuapTheme();
    const detected = api.detectSuapTheme();

    expect(detected.mode).toBe('dark');
    expect(detected.tokens?.text).toBe('#ffffff');
    expect(detected.tokens?.heading).toBe('#14b8aa');
    expect(detected.tokens?.primaryStrong).toBe('#14b8aa');
    expect(detected.tokens?.onPrimary).toBe('#000000');
    const borderRgb = api.parseCssColor(detected.tokens!.border)!;
    const surfaceRgb = api.parseCssColor(detected.tokens!.surface)!;
    // Borda continua discreta e neutra, sem puxar o ciano neon do tema
    expect(api.contrastRatio(borderRgb, surfaceRgb)).toBeLessThan(3.2);
    expect(Math.abs(borderRgb.g - borderRgb.r)).toBeLessThanOrEqual(15);
  });

  it('nao aplica deteccao do SUAP em outros dominios', () => {
    stubLocation('https://docs.google.com/document/d/123');
    setupSuapThemeDom({
      stylesheetHref: '/static/css/main_luna.css',
      bodyBg: '#121212',
      cardBg: '#1f1f1f',
    });
    const api = loadSuapTheme();
    const detected = api.detectSuapTheme();

    expect(detected.isSuap).toBe(false);
    expect(detected.detected).toBe(false);
  });

  it('integra process-document.js sempre no modo automatico, ignorando a preferencia antiga salva', async () => {
    setupSuapThemeDom({
      stylesheetHref: '/static/css/main_aurora.css?v=4',
      bodyBg: '#f7f5fa',
      cardBg: '#ffffff',
      cardBorder: '#dfd6ee',
      textColor: '#2d2338',
      accentBg: '#6b46c1',
    });
    const localValues: Record<string, unknown> = {
      'siages-toolkit-theme': 'dark',
      'siages-extension-session': { accessToken: 'tok', refreshToken: 'ref', expiresAt: Date.now() / 1000 + 3600 },
    };
    const syncValues: Record<string, unknown> = { 'siages-snippets': { '/cn': 'Currais Novos' } };
    const area = (store: Record<string, unknown>) => ({
      get: vi.fn((key: string, cb: (r: Record<string, unknown>) => void) => cb({ [key]: store[key] })),
      set: vi.fn((entries: Record<string, unknown>, cb?: () => void) => { Object.assign(store, entries); cb?.(); }),
      remove: vi.fn((key: string, cb?: () => void) => { delete store[key]; cb?.(); }),
    });
    const win = window as typeof window & Record<string, unknown>;
    win.__SIAGES_SUAP_PROCESS_TEST__ = true;
    win.chrome = {
      storage: { local: area(localValues), sync: area(syncValues), onChanged: { addListener: vi.fn() } },
      runtime: { lastError: undefined, sendMessage: vi.fn((_m: unknown, cb: (r: unknown) => void) => cb({ ok: true, session: localValues['siages-extension-session'] })) },
    };

    window.eval(authScript);
    window.eval(themeScript);
    window.eval(processScript);

    const processApi = win.__siagesSuapProcessDocument as {
      installToolkit: () => Promise<void>;
    };
    await processApi.installToolkit();

    const root = document.getElementById('siages-suap-toolkit') as HTMLElement;
    expect(root.dataset.theme).toBe('light');
    expect(root.dataset.suapTheme).toBe('aurora');
    expect(root.style.getPropertyValue('--suape-bg')).toBe('#f7f5fa');
    expect(root.style.getPropertyValue('--suape-primary')).not.toBe('');

  });

  it('integra command-palette.js no SUAP seguindo automaticamente o tema Luna', () => {
    setupSuapThemeDom({
      stylesheetHref: '/static/css/main_luna.css?v=3',
      bodyBg: '#12141a',
      cardBg: '#1c202a',
      cardBorder: '#303746',
      textColor: '#e5e7eb',
      accentBg: '#3b82f6',
    });
    const win = window as typeof window & Record<string, unknown>;
    win.chrome = {
      storage: {
        local: { get: vi.fn((_k: unknown, cb: (r: Record<string, unknown>) => void) => cb({})), set: vi.fn() },
        sync: { get: vi.fn((_k: unknown, cb: (r: Record<string, unknown>) => void) => cb({})), set: vi.fn() },
        onChanged: { addListener: vi.fn() },
      },
      runtime: { lastError: undefined, onMessage: { addListener: vi.fn() }, sendMessage: vi.fn() },
    };

    window.eval(themeScript);
    window.eval(paletteScript);

    fireEvent.keyDown(document.body, { key: 'k', code: 'KeyK', ctrlKey: true });
    const overlay = document.getElementById('suape-cp-overlay') as HTMLElement;
    expect(overlay).toBeTruthy();
    expect(overlay.dataset.theme).toBe('dark');
    expect(overlay.dataset.suapTheme).toBe('luna');
    expect(overlay.style.getPropertyValue('--suape-cp-dialog-bg')).toBe('#1c202a');
    expect(overlay.style.getPropertyValue('--suape-cp-text')).not.toBe('');
  });

  it('integra process-paste-picker.js (Alt+V) no SUAP aplicando variaveis do tema ativo', async () => {
    setupSuapThemeDom({
      stylesheetHref: '/static/css/main_luna.css?v=3',
      bodyBg: '#111827',
      cardBg: '#1f2937',
      cardBorder: '#374151',
      textColor: '#f3f4f6',
      accentBg: '#10b981',
    });
    const win = window as typeof window & Record<string, unknown>;
    win.chrome = {
      storage: {
        local: { get: vi.fn((_k: unknown, cb: (r: Record<string, unknown>) => void) => cb({})), set: vi.fn() },
        onChanged: { addListener: vi.fn() },
      },
      runtime: {
        lastError: undefined,
        onMessage: { addListener: vi.fn() },
        sendMessage: vi.fn((_m: unknown, cb?: (r: unknown) => void) => cb?.({ ok: true, processes: [] })),
      },
    };

    window.eval(themeScript);
    window.eval(pasteScript);

    fireEvent.keyDown(document.body, { key: 'v', code: 'KeyV', altKey: true });
    await waitFor(() => expect(document.getElementById('suape-paste-overlay')).toBeTruthy());

    const overlay = document.getElementById('suape-paste-overlay') as HTMLElement;
    expect(overlay.dataset.theme).toBe('dark');
    expect(overlay.dataset.suapTheme).toBe('luna');
    expect(overlay.style.getPropertyValue('--suape-paste-surface')).toBe('#1f2937');
    expect(overlay.style.getPropertyValue('--suape-paste-bg')).toBe('#111827');
  });

  it('adapta estilos de avisos (upload/clonagem) para tema escuro e alto contraste', () => {
    setupSuapThemeDom({
      stylesheetHref: '/static/css/main_contraste.css',
      bodyBg: '#000000',
      cardBg: '#000000',
      cardBorder: '#ffff00',
      textColor: '#ffffff',
      accentBg: '#ffff00',
    });
    const api = loadSuapTheme();
    const detected = api.detectSuapTheme();
    const infoNotice = api.getNoticeStyles('info', detected);
    const errorNotice = api.getNoticeStyles('error', detected);

    expect(infoNotice.bg).toBe('#000000');
    expect(infoNotice.accentText).toBe('#000000');
    expect(errorNotice.bg).toBe('#000000');
    expect(errorNotice.border).toBe(detected.tokens?.danger);
  });
});
