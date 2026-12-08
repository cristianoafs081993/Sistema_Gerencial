import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';

import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { LoadingState } from '@/components/design-system/LoadingState';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  DEFAULT_USD_BRL,
  featureLabel,
  fetchAiCostSimulation,
  formatBrl,
  formatUsd,
  groupCost,
  monthLabel,
  priceFreshness,
  ROLE_LABELS,
  summarizeByModel,
  syncAiModelPrices,
  type AiCostSimulation,
} from '@/services/aiCostService';
import { campusLabel } from '@/services/usageReportService';

type Props = { from: string; to: string };

/**
 * Quanto o uso de IA do SIAGES custaria em cada provedor se a chave do Gemini deixasse
 * de ser gratuita. Antes do registro de tokens, o uso é estimado pelas extrações de PDF.
 * Cada função que chama a IA grava os tokens usados, e a tela mostra o custo por função.
 */
export function AiCostSimulationPanel({ from, to }: Props) {
  const [simulation, setSimulation] = useState<AiCostSimulation | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rate, setRate] = useState(String(DEFAULT_USD_BRL).replace('.', ','));
  const [priceId, setPriceId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMessage(null);
    fetchAiCostSimulation(from, to)
      .then((result) => {
        if (active) setSimulation(result);
      })
      .catch((error: Error) => {
        if (active) setErrorMessage(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [from, to, reloadKey]);

  const syncPrices = useCallback(async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const summary = await syncAiModelPrices();
      const changed = summary.atualizado ?? 0;
      setSyncMessage(changed ? `${changed} preço(s) atualizado(s).` : 'Nenhum preço mudou.');
      setReloadKey((key) => key + 1);
    } catch (error) {
      setSyncMessage(`Não foi possível atualizar agora: ${(error as Error).message}`);
    } finally {
      setSyncing(false);
    }
  }, []);

  const usdBrl = Number(rate.replace(',', '.')) || DEFAULT_USD_BRL;
  const models = useMemo(() => (simulation ? summarizeByModel(simulation) : []), [simulation]);
  const selectedId = priceId ?? models.find((model) => model.price.role === 'atual')?.price.id ?? models[0]?.price.id ?? null;
  const selected = models.find((model) => model.price.id === selectedId) ?? null;

  const byUser = useMemo(
    () => (simulation && selectedId ? groupCost(simulation, selectedId, 'user', (row) => row.email ?? 'Sem usuário') : []),
    [simulation, selectedId],
  );
  const byCampus = useMemo(
    () => (simulation && selectedId ? groupCost(simulation, selectedId, 'campus', (row) => campusLabel(row.campus_uasg)) : []),
    [simulation, selectedId],
  );
  const byMonth = useMemo(
    () => (simulation && selectedId ? groupCost(simulation, selectedId, 'month', (row) => monthLabel(row.month)) : []),
    [simulation, selectedId],
  );
  const byFeature = useMemo(
    () => (simulation && selectedId ? groupCost(simulation, selectedId, 'feature', (row) => featureLabel(row.feature)) : []),
    [simulation, selectedId],
  );
  const hasEstimate = simulation?.rows.some((row) => row.basis === 'estimado') ?? false;

  if (loading) return <LoadingState label="Calculando o custo da IA..." />;
  if (errorMessage) {
    return (
      <SectionPanel className="border-destructive/30 bg-destructive/5">
        <p className="font-ui text-sm font-semibold text-destructive">{errorMessage}</p>
      </SectionPanel>
    );
  }
  if (!simulation) return null;

  return (
    <div className="space-y-6">
      <SectionPanel
        title="Custo da IA se a chave do Gemini for paga"
        description="Quanto o uso de IA do período custaria em cada provedor. Valores sem impostos nem IOF."
        actions={
          <Button type="button" variant="outline" size="sm" onClick={syncPrices} disabled={syncing}>
            <RefreshCw className={syncing ? 'mr-2 h-4 w-4 animate-spin' : 'mr-2 h-4 w-4'} />
            Atualizar preços agora
          </Button>
        }
      >
        <div className="flex flex-wrap items-end gap-4">
          <label className="space-y-1.5">
            <span className="label-eyebrow block text-[10px]">Dólar (R$)</span>
            <Input className="w-28" inputMode="decimal" value={rate} onChange={(event) => setRate(event.target.value)} />
          </label>
          <p className="max-w-2xl text-xs text-text-secondary">
            {hasEstimate
              ? 'Antes do registro de tokens, só a extração de PDF do SUAP entra, estimada por páginas, blocos e conferência de notas. Desde então, cada função que usa IA grava os tokens que o Gemini devolve. Os tokens por página dos outros provedores são estimados.'
              : 'Uso medido pelos tokens que o Gemini devolve em cada chamada, em todas as funções que usam IA.'}
          </p>
        </div>
        {syncMessage ? <p className="mt-3 text-xs text-text-secondary">{syncMessage}</p> : null}
      </SectionPanel>

      <DataTablePanel title="Por modelo" description="Clique numa linha para ver o custo por função, usuário, campus e mês.">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Modelo</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead className="text-right">US$/milhão (entrada / saída)</TableHead>
              <TableHead className="text-right">Média por mês</TableHead>
              <TableHead className="text-right">Total no período</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {models.map((model) => (
              <TableRow
                key={model.price.id}
                className={model.price.id === selectedId ? 'cursor-pointer bg-muted/60' : 'cursor-pointer'}
                onClick={() => setPriceId(model.price.id)}
              >
                <TableCell className="text-sm font-medium">
                  {model.price.label}
                  {model.price.notes ? <span className="block text-xs font-normal text-text-secondary">{model.price.notes}</span> : null}
                  <span className="block text-[11px] font-normal text-text-secondary">{priceFreshness(model.price)}</span>
                </TableCell>
                <TableCell>
                  <Badge variant={model.price.role === 'atual' ? 'default' : 'outline'}>{ROLE_LABELS[model.price.role]}</Badge>
                </TableCell>
                <TableCell className="text-right font-mono text-xs">
                  {model.price.input_usd_per_mtok.toFixed(2)} / {model.price.output_usd_per_mtok.toFixed(2)}
                </TableCell>
                <TableCell className="text-right font-mono">
                  {formatBrl(model.monthlyUsd * usdBrl)}
                  <span className="block text-xs text-text-secondary">{formatUsd(model.monthlyUsd)}</span>
                </TableCell>
                <TableCell className="text-right font-mono">{formatBrl(model.usd * usdBrl)}</TableCell>
              </TableRow>
            ))}
            {!simulation.rows.length ? (
              <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-text-secondary">Sem uso de IA no período.</TableCell></TableRow>
            ) : null}
          </TableBody>
        </Table>
      </DataTablePanel>

      {selected && simulation.rows.length ? (
        <div className="grid gap-6 xl:grid-cols-2">
          {[
            { title: 'Por função', rows: byFeature, countLabel: 'Chamadas', count: 'calls' as const },
            { title: 'Por usuário', rows: byUser, countLabel: 'Extrações', count: 'runs' as const },
            { title: 'Por campus', rows: byCampus, countLabel: 'Extrações', count: 'runs' as const },
            { title: 'Por mês', rows: byMonth, countLabel: 'Extrações', count: 'runs' as const },
          ].map((group) => (
            <DataTablePanel key={group.title} title={`${group.title} · ${selected.price.label}`}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{group.title.replace('Por ', '')}</TableHead>
                    <TableHead className="text-right">{group.countLabel}</TableHead>
                    <TableHead className="text-right">Custo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {group.rows.map((row) => (
                    <TableRow key={row.key}>
                      <TableCell className="text-sm">{row.label}</TableCell>
                      <TableCell className="text-right font-mono">{row[group.count]}</TableCell>
                      <TableCell className="text-right font-mono">{formatBrl(row.usd * usdBrl)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </DataTablePanel>
          ))}
        </div>
      ) : null}

      <p className="text-xs text-text-secondary">
        Os preços partem das páginas oficiais de cada provedor e são conferidos todo dia na lista pública de preços do LiteLLM.
        Mudança maior que cinco vezes o valor atual não é aplicada sozinha: o preço anterior fica até alguém conferir.
      </p>
    </div>
  );
}
