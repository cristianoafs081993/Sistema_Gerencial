import { reloadForNewVersion } from '@/lib/chunkReload';

/**
 * Uma aba aberta antes de um deploy continua rodando o código antigo enquanto as telas dela
 * já estiverem carregadas (comum no celular, onde a aba fica dias aberta). Ao voltar para a
 * aba, comparamos o arquivo principal em uso com o publicado; se mudou, a página recarrega
 * na próxima troca de módulo, quando não há formulário aberto a perder.
 */

const CHECK_INTERVAL_MS = 60_000;
const ENTRY_PATTERN = /\/assets\/index-[\w-]+\.js/;

let outdated = false;
let lastCheckAt = 0;

/** Arquivo principal desta página; `null` em desenvolvimento, onde não há build. */
function currentEntry(): string | null {
  for (const script of Array.from(document.querySelectorAll('script[type="module"][src]'))) {
    const match = script.getAttribute('src')?.match(ENTRY_PATTERN);
    if (match) return match[0];
  }
  return null;
}

export async function checkForNewVersion(now: number = Date.now()): Promise<boolean> {
  const current = currentEntry();
  if (outdated || !current || now - lastCheckAt < CHECK_INTERVAL_MS) return outdated;
  lastCheckAt = now;
  try {
    const response = await fetch('/', { cache: 'no-store' });
    if (response.ok) {
      const published = (await response.text()).match(ENTRY_PATTERN)?.[0];
      if (published && published !== current) outdated = true;
    }
  } catch {
    // Sem rede: tenta de novo na próxima vez.
  }
  return outdated;
}

const moduleOf = (pathname: string) => pathname.split('/')[1] ?? '';

/** Chamar a cada troca de endereço. Dentro do mesmo módulo não recarrega, para não perder edição. */
export function handleNavigation(previousPath: string, nextPath: string): boolean {
  if (moduleOf(previousPath) === moduleOf(nextPath)) return false;
  if (outdated) return reloadForNewVersion();
  void checkForNewVersion();
  return false;
}

export function installNewVersionWatch(): () => void {
  const onVisible = () => {
    if (document.visibilityState === 'visible') void checkForNewVersion();
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => document.removeEventListener('visibilitychange', onVisible);
}

/** Só para testes. */
export function resetNewVersionWatchForTests() {
  outdated = false;
  lastCheckAt = 0;
}
