import { Flag, Lock, Receipt, Wallet } from 'lucide-react';
import { StatCard } from '@/components/StatCard';
import { formatCurrency } from '@/lib/utils';
import { DashboardRapAnnualEvolutionPanel } from './DashboardRapAnnualEvolutionPanel';
import { DashboardRapOrigemPanel, type RapResumo } from './DashboardRapOrigemPanel';
import type { Atividade, Empenho } from '@/types';

type DashboardRapTabProps = {
  isLoading: boolean;
  rapTotalInscrito: number;
  rapTotalReinscrito: number;
  rapTotalLiquidadoNoAno: number;
  rapTotalSaldoAtual: number;
  filteredRapCount: number;
  dadosRapPorOrigem: RapResumo[];
  empenhosRap?: Empenho[];
  rapReferenceYear?: number;
  atividades?: Atividade[];
  onSaveEmpenho?: (updated: Empenho) => Promise<void> | void;
};

export function DashboardRapTab({
  isLoading,
  rapTotalInscrito,
  rapTotalReinscrito,
  rapTotalLiquidadoNoAno,
  rapTotalSaldoAtual,
  filteredRapCount,
  dadosRapPorOrigem,
  empenhosRap = [],
  rapReferenceYear = new Date().getFullYear(),
  atividades = [],
  onSaveEmpenho,
}: DashboardRapTabProps) {
  const rapTotalBaseVigente = rapTotalInscrito + rapTotalReinscrito;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Inscrito"
          value={formatCurrency(rapTotalInscrito)}
          subtitle="Ano anterior"
          icon={Flag}
          stitchColor="vibrant-blue"
          progress={rapTotalBaseVigente > 0 ? (rapTotalInscrito / rapTotalBaseVigente) * 100 : 0}
          isLoading={isLoading}
        />
        <StatCard
          title="Reinscrito"
          value={formatCurrency(rapTotalReinscrito)}
          subtitle={`${filteredRapCount} RAPs filtrados`}
          icon={Receipt}
          stitchColor="amber"
          progress={rapTotalBaseVigente > 0 ? (rapTotalReinscrito / rapTotalBaseVigente) * 100 : 0}
          isLoading={isLoading}
        />
        <StatCard
          title="Liquidado no ano"
          value={formatCurrency(rapTotalLiquidadoNoAno)}
          icon={Lock}
          stitchColor="purple"
          progress={rapTotalBaseVigente > 0 ? (rapTotalLiquidadoNoAno / rapTotalBaseVigente) * 100 : 0}
          isLoading={isLoading}
        />
        <StatCard
          title="Saldo atual"
          value={formatCurrency(rapTotalSaldoAtual)}
          icon={Wallet}
          stitchColor="emerald-green"
          progress={rapTotalBaseVigente > 0 ? (rapTotalSaldoAtual / rapTotalBaseVigente) * 100 : 0}
          isLoading={isLoading}
        />
      </div>

      <DashboardRapAnnualEvolutionPanel />

      <DashboardRapOrigemPanel
        dadosRapPorOrigem={dadosRapPorOrigem}
        empenhosRap={empenhosRap}
        rapReferenceYear={rapReferenceYear}
        atividades={atividades}
        onSaveEmpenho={onSaveEmpenho}
      />
    </div>
  );
}
