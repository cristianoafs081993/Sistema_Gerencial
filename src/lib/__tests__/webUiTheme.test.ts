import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  WEB_UI_OFFICIAL_THEME,
  WEB_UI_THEME_ATTR,
  isExtensionRoute,
  syncWebUiThemeForPath,
} from '@/lib/webUiTheme';

describe('webUiTheme', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute(WEB_UI_THEME_ATTR);
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute(WEB_UI_THEME_ATTR);
  });

  it('identifica rotas embarcadas da extensão para mantê-las isoladas', () => {
    expect(isExtensionRoute('/suap-extensao/despacho')).toBe(true);
    expect(isExtensionRoute('/suap-extensao/processo-info')).toBe(true);
    expect(isExtensionRoute('/suap-extensao/documento-analise')).toBe(true);
    expect(isExtensionRoute('/suap-extensao/lc')).toBe(true);
    expect(isExtensionRoute('/suap-extensao/plano-resumo')).toBe(true);
    expect(isExtensionRoute('/comprasnet-extensao/etp')).toBe(true);

    expect(isExtensionRoute('/')).toBe(false);
    expect(isExtensionRoute('/contratos')).toBe(false);
    expect(isExtensionRoute('/suap')).toBe(false);
    expect(isExtensionRoute('/auth')).toBe(false);
  });

  it('aplica govbr-verde em rotas do SIAGES Web e remove o atributo em rotas da extensão', () => {
    syncWebUiThemeForPath('/contratos');
    expect(document.documentElement.getAttribute(WEB_UI_THEME_ATTR)).toBe(WEB_UI_OFFICIAL_THEME);

    syncWebUiThemeForPath('/auth');
    expect(document.documentElement.getAttribute(WEB_UI_THEME_ATTR)).toBe('govbr-verde');

    syncWebUiThemeForPath('/suap-extensao/processo-info');
    expect(document.documentElement.getAttribute(WEB_UI_THEME_ATTR)).toBeNull();

    syncWebUiThemeForPath('/comprasnet-extensao/etp');
    expect(document.documentElement.getAttribute(WEB_UI_THEME_ATTR)).toBeNull();
  });

  it('limpa eventual chave legada de preview no localStorage', () => {
    localStorage.setItem('siages-web-ui-theme', 'moderno');
    syncWebUiThemeForPath('/');
    expect(localStorage.getItem('siages-web-ui-theme')).toBeNull();
    expect(document.documentElement.getAttribute(WEB_UI_THEME_ATTR)).toBe('govbr-verde');
  });
});
