export const WEB_UI_THEME_ATTR = 'data-web-theme';
export const WEB_UI_OFFICIAL_THEME = 'govbr-verde';

const LEGACY_PREVIEW_STORAGE_KEY = 'siages-web-ui-theme';
const EXTENSION_ROUTE_PREFIXES = ['/suap-extensao', '/comprasnet-extensao'];

export function isExtensionRoute(pathname: string): boolean {
  const normalized = (pathname || '').toLowerCase();
  return EXTENSION_ROUTE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

/**
 * Aplica o padrão visual oficial do SIAGES Web (Gov.br DS + Verde IFRN)
 * exclusivamente nas rotas web, preservando as rotas embarcadas da extensão
 * (/suap-extensao/* e /comprasnet-extensao/*) intactas.
 */
export function syncWebUiThemeForPath(pathname: string): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(LEGACY_PREVIEW_STORAGE_KEY);
    } catch {
      // ignore storage errors in private/sandboxed contexts
    }
  }

  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (isExtensionRoute(pathname)) {
    root.removeAttribute(WEB_UI_THEME_ATTR);
    return;
  }
  root.setAttribute(WEB_UI_THEME_ATTR, WEB_UI_OFFICIAL_THEME);
}
