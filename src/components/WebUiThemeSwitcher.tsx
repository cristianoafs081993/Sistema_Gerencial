import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { syncWebUiThemeForPath } from '@/lib/webUiTheme';

/**
 * Mantém o padrão visual oficial do SIAGES Web (`data-web-theme="govbr-verde"`)
 * ativo em todas as rotas web e garante que rotas embarcadas da extensão
 * (/suap-extensao/* e /comprasnet-extensao/*) nunca recebam este tema.
 */
export function WebUiThemeSync() {
  const location = useLocation();

  useEffect(() => {
    syncWebUiThemeForPath(location.pathname);
  }, [location.pathname]);

  return null;
}
