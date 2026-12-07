import { ArrowLeft, Eye } from 'lucide-react';
import { useEffect } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';

import { CampusViewProvider, useAuth } from '@/contexts/AuthContext';
import { DataProvider } from '@/contexts/DataContext';
import { getIfrnCampus } from '@/lib/ifrnCampuses';
import { isReitoriaUasg } from '@/lib/reitoriaProadScope';
import Dashboard from '@/pages/Dashboard';

/** Só quem está no escopo da PROAD (Reitoria) ou é superadministrador abre o painel de outro campus. */
export function canOpenCampusPanel(auth: { userCampus: { codigo: string }; isSuperAdmin: boolean }) {
  return auth.isSuperAdmin || isReitoriaUasg(auth.userCampus.codigo);
}

/**
 * Painel de execução de um campus aberto pela PROAD a partir do card "Execução por campus".
 * Troca o campus só nesta tela: o "Campus dos dados" salvo do usuário continua sendo a Reitoria.
 */
export default function PainelCampus() {
  const { uasg } = useParams<{ uasg: string }>();
  const auth = useAuth();
  const campus = getIfrnCampus(uasg);

  // O card fica no fim do painel da PROAD: ao abrir um campus, começa do topo, com o aviso à vista.
  useEffect(() => {
    window.scrollTo?.(0, 0);
    document.querySelector('main')?.scrollTo?.(0, 0);
  }, [uasg]);

  if (!canOpenCampusPanel(auth) || !campus || isReitoriaUasg(campus.codigo)) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="space-y-4">
      <div
        role="note"
        data-testid="painel-campus-aviso"
        className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2.5 text-sm sm:px-4"
      >
        <Eye aria-hidden className="h-4 w-4 shrink-0 text-primary" />
        <p className="min-w-0 flex-1 leading-snug">
          <span className="block text-xs text-muted-foreground">Consultando o painel do campus</span>
          <strong className="block truncate">{campus.nome}</strong>
        </p>
        <Link
          to="/"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ArrowLeft aria-hidden className="h-3.5 w-3.5" />
          Voltar à PROAD
        </Link>
      </div>
      <CampusViewProvider campus={campus}>
        <DataProvider>
          <Dashboard key={campus.codigo} />
        </DataProvider>
      </CampusViewProvider>
    </div>
  );
}
