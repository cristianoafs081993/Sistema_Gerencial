import { useEffect } from 'react';
import { Navigate, useParams } from 'react-router-dom';

import { useAuth } from '@/contexts/AuthContext';
import { useCampusConsulta } from '@/contexts/CampusConsultaContext';
import Dashboard from '@/pages/Dashboard';

export { canOpenCampusPanel } from '@/contexts/CampusConsultaContext';

/**
 * Painel de execução de um campus aberto pela PROAD a partir do card "Execução por campus".
 * O campus em consulta vem do CampusConsultaProvider (no AppShell), que também leva esse campus
 * para empenhos, descentralizações e as demais telas orçamentárias. A trilha no topo mostra onde se está.
 */
export default function PainelCampus() {
  const { uasg } = useParams<{ uasg: string }>();
  const { isAccessLoading } = useAuth();
  const { campus } = useCampusConsulta();

  // O card fica no fim do painel da PROAD: ao abrir um campus, começa do topo.
  useEffect(() => {
    window.scrollTo?.(0, 0);
    document.querySelector('main')?.scrollTo?.(0, 0);
  }, [uasg]);

  if (isAccessLoading) return null;
  if (!campus || campus.codigo !== uasg) {
    return <Navigate to="/" replace />;
  }

  return <Dashboard key={campus.codigo} />;
}
