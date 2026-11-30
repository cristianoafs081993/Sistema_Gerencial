import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

import { useAuth } from '@/contexts/AuthContext';
import { getScreenForPath } from '@/lib/appScreens';
import { getUsageTracker, installUsageTelemetry, setUsageAccessToken } from '@/services/usageTelemetry';

/**
 * Observabilidade de uso: mede sessão, tempo ativo por tela, funções chamadas, exportações e erros
 * do usuário logado. Não renderiza nada. Os dados vão para record_usage_batch (ver
 * docs/ops/USAGE_OBSERVABILITY.md).
 */
export function UsageTelemetry() {
  const { session } = useAuth();
  const location = useLocation();
  const userId = session?.user?.id ?? null;
  const screenIdRef = useRef<string | null>(null);

  screenIdRef.current = getScreenForPath(location.pathname)?.id ?? null;

  useEffect(() => {
    setUsageAccessToken(session?.access_token ?? null);
  }, [session?.access_token]);

  useEffect(() => {
    if (!userId) return;
    const tracker = getUsageTracker();
    tracker.setScreen(screenIdRef.current);
    tracker.start(document.visibilityState === 'visible');
    return installUsageTelemetry(tracker, () => screenIdRef.current);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    getUsageTracker().setScreen(screenIdRef.current);
  }, [userId, location.pathname]);

  return null;
}
