import { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  Mail,
  RotateCcw,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  getEstimatedUnitPrice,
  getSelectedStatistics,
  type PriceResearchCandidate,
  type PriceResearchItem,
  type PriceResearchMethod,
} from '@/lib/priceResearch';
import {
  classifySourceInciso,
  computeDeviationPct,
  detectOutlierLevel,
  formatCurrencyBrl,
  formatShortDate,
  OUTLIER_JUSTIFICATION_PRESETS,
  resolveDirectPncpUrl,
  WORKBENCH_UNIT_OPTIONS,
} from './priceResearchWorkbench';

type Props = {
  item: PriceResearchItem;
  method: PriceResearchMethod;
  onChangeMethod: (method: PriceResearchMethod) => void;
  onUpdateItem: (patch: Partial<PriceResearchItem>) => void;
  onRemoveCandidate: (candidateId: string) => void;
  onExcludeCandidate: (candidateId: string, reason: string) => void;
  onRestoreCandidate: (candidateId: string) => void;
  onPreviewEvidence: (candidate: PriceResearchCandidate) => void;
  onOpenMarketDrawer: () => void;
  onOpenLocalSupplierDrawer: () => void;
  onOpenEmailDialog: () => void;
  onOpenReportDrawer: () => void;
};

export function PriceBasketSidebar({
  item,
  method,
  onChangeMethod,
  onUpdateItem,
  onRemoveCandidate,
  onExcludeCandidate,
  onRestoreCandidate,
  onPreviewEvidence,
  onOpenMarketDrawer,
  onOpenLocalSupplierDrawer,
  onOpenEmailDialog,
  onOpenReportDrawer,
}: Props) {
  const [showExcluded, setShowExcluded] = useState(false);
  const [customExcludeId, setCustomExcludeId] = useState<string | null>(null);
  const [customReason, setCustomReason] = useState('');

  const selectedCandidates = item.candidates.filter((c) => c.selected);
  const excludedCandidates = item.candidates.filter((c) => !c.selected);
  const stats = getSelectedStatistics(item);
  const estimatedUnitPrice = getEstimatedUnitPrice(item, method);
  const estimatedTotal = estimatedUnitPrice * (item.quantity || 1);

  const cvTone = stats.count < 2
    ? { label: 'Aguardando amostra', className: 'border-border bg-muted text-muted-foreground' }
    : stats.coefficientOfVariation <= 25
      ? { label: `CV ${stats.coefficientOfVariation.toFixed(1)}% · Homogênea`, className: 'border-success/30 bg-success/10 text-success' }
      : stats.coefficientOfVariation <= 50
        ? { label: `CV ${stats.coefficientOfVariation.toFixed(1)}% · Atenção`, className: 'border-warning/40 bg-warning/10 text-warning' }
        : { label: `CV ${stats.coefficientOfVariation.toFixed(1)}% · Crítica`, className: 'border-destructive/35 bg-destructive/10 text-destructive' };

  const handleConfirmCustomExclude = (candidateId: string) => {
    const clean = customReason.trim();
    if (clean.length < 10) return;
    onExcludeCandidate(candidateId, clean);
    setCustomExcludeId(null);
    setCustomReason('');
  };

  return (
    <aside
      aria-label="Cesta de preços do item atual"
      className="flex flex-col rounded-xl border border-border bg-card shadow-sm lg:sticky lg:top-20"
    >
      {/* Cabeçalho do item na cesta */}
      <div className="border-b border-border px-4 py-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Cesta · Item {item.itemNumber}
              </p>
              <p className="truncate text-sm font-bold text-foreground" title={item.description || 'Item sem descrição'}>
                {item.description || 'Defina ou pesquise um item'}
              </p>
            </div>
          </div>
          <Badge variant="outline" className="shrink-0 font-mono text-[11px]">
            {selectedCandidates.length} {selectedCandidates.length === 1 ? 'preço' : 'preços'}
          </Badge>
        </div>

        {/* Edição rápida de descrição, qtd, unidade e CATMAT opcional */}
        <div className="grid grid-cols-12 gap-2">
          <div className="col-span-6 space-y-1">
            <Label htmlFor="basket-item-qty" className="text-[11px] text-muted-foreground">
              Quantidade
            </Label>
            <Input
              id="basket-item-qty"
              type="number"
              min={1}
              step="any"
              value={item.quantity}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                onUpdateItem({ quantity: Number.isFinite(parsed) && parsed > 0 ? parsed : 1 });
              }}
              className="h-8 font-mono text-xs"
            />
          </div>
          <div className="col-span-6 space-y-1">
            <Label htmlFor="basket-item-unit" className="text-[11px] text-muted-foreground">
              Unidade
            </Label>
            <Input
              id="basket-item-unit"
              list="price-workbench-units"
              value={item.unit}
              onChange={(e) => onUpdateItem({ unit: e.target.value.toUpperCase() })}
              className="h-8 font-mono text-xs uppercase"
              placeholder="UN"
            />
            <datalist id="price-workbench-units">
              {WORKBENCH_UNIT_OPTIONS.map((unit) => (
                <option key={unit} value={unit} />
              ))}
            </datalist>
          </div>
        </div>

        {item.catalogCode && (
          <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-2.5 py-1 text-[11px]">
            <span className="font-mono text-muted-foreground">
              {item.catalogType === 'service' ? 'CATSER' : 'CATMAT'}: <strong className="text-foreground">{item.catalogCode}</strong>
            </span>
            <button
              type="button"
              onClick={() => onUpdateItem({ catalogCode: '' })}
              className="rounded p-0.5 text-muted-foreground hover:text-destructive"
              title="Desvincular código de catálogo"
              aria-label="Desvincular código de catálogo"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* Painel estatístico ao vivo */}
      <div className="border-b border-border bg-muted/25 px-4 py-3 space-y-2.5">
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Método estatístico">
          {([
            { id: 'median' as const, label: 'Mediana', value: stats.median },
            { id: 'mean' as const, label: 'Média', value: stats.mean },
            { id: 'minimum' as const, label: 'Menor', value: stats.minimum },
          ]).map((opt) => {
            const active = method === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeMethod(opt.id)}
                className={`rounded-md border px-2 py-1.5 text-left transition-colors ${
                  active
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-card text-foreground hover:bg-muted/60'
                }`}
              >
                <p className="text-[10px] font-bold uppercase tracking-wide opacity-80">{opt.label}</p>
                <p className="font-mono text-xs font-bold tabular-nums">
                  {stats.count > 0 ? formatCurrencyBrl(opt.value) : '—'}
                </p>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Total estimado ({item.quantity} {item.unit || 'UN'})
            </p>
            <p className="font-mono text-lg font-extrabold text-foreground tabular-nums">
              {stats.count > 0 ? formatCurrencyBrl(estimatedTotal) : 'R$ 0,00'}
            </p>
          </div>
          <Badge variant="outline" className={`text-[10px] font-semibold ${cvTone.className}`}>
            {cvTone.label}
          </Badge>
        </div>

        {selectedCandidates.length > 0 && selectedCandidates.length < 3 && (
          <div className="flex items-start gap-1.5 rounded-md border border-warning/35 bg-warning/10 px-2.5 py-1.5 text-[11px] text-warning">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              IN 65/2021 recomenda ao menos <strong>3 cotações</strong> (faltam {3 - selectedCandidates.length}).
            </span>
          </div>
        )}
      </div>

      {/* Lista de cotações selecionadas */}
      <div className="max-h-[420px] overflow-y-auto divide-y divide-border/70">
        {selectedCandidates.length === 0 ? (
          <div className="px-4 py-8 text-center space-y-1.5">
            <CheckCircle2 className="mx-auto h-7 w-7 text-muted-foreground/50" aria-hidden="true" />
            <p className="text-xs font-semibold text-foreground">Sua cesta está vazia</p>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Clique em <strong>+ Usar preço</strong> nos resultados ao lado ou adicione cotações de internet e fornecedores abaixo.
            </p>
          </div>
        ) : (
          selectedCandidates.map((candidate) => {
            const effectivePrice = candidate.monetaryAdjustedPrice ?? candidate.comparableUnitPrice;
            const deviation = computeDeviationPct(effectivePrice, stats.median);
            const outlier = selectedCandidates.length >= 3 ? detectOutlierLevel(effectivePrice, stats.median) : 'normal';
            const inciso = classifySourceInciso(candidate);
            const directUrl = resolveDirectPncpUrl(candidate);
            const isCustomExcluding = customExcludeId === candidate.id;

            return (
              <div key={candidate.id} className="px-4 py-2.5 space-y-1.5 hover:bg-muted/20">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge variant="outline" className={`px-1.5 py-0 text-[10px] font-semibold ${inciso.badgeClass}`}>
                        {inciso.shortLabel}
                      </Badge>
                      {outlier !== 'normal' && (
                        <Badge
                          variant="outline"
                          className="border-destructive/35 bg-destructive/10 px-1.5 py-0 text-[10px] font-semibold text-destructive"
                        >
                          Outlier ({deviation > 0 ? '+' : ''}{deviation.toFixed(0)}%)
                        </Badge>
                      )}
                    </div>
                    <p className="line-clamp-2 text-xs font-semibold text-foreground leading-snug" title={candidate.description}>
                      {candidate.description}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {candidate.agencyName || candidate.supplierName || candidate.displayLink || candidate.sourceLabel}
                      {candidate.state ? ` · ${candidate.state}` : ''}
                      {' · '}
                      {formatShortDate(candidate.resultDate || candidate.purchaseDate || candidate.evidenceCapturedAt)}
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="font-mono text-sm font-bold text-foreground tabular-nums">
                      {formatCurrencyBrl(effectivePrice)}
                    </p>
                    <p className="font-mono text-[10px] text-muted-foreground">
                      /{candidate.originalUnitLabel || 'UN'}
                      {candidate.freightCost ? ` (+${formatCurrencyBrl(candidate.freightCost)} frete)` : ''}
                    </p>
                  </div>
                </div>

                {/* Ações rápidas da cotação */}
                <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                  <div className="flex items-center gap-2 text-[11px]">
                    {candidate.evidenceImage && (
                      <button
                        type="button"
                        onClick={() => onPreviewEvidence(candidate)}
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        <ImageIcon className="h-3 w-3" /> Print
                      </button>
                    )}
                    {directUrl && (
                      <a
                        href={directUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 font-semibold text-primary hover:underline"
                      >
                        Fonte <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-1.5 text-[11px] text-muted-foreground hover:text-warning"
                          title="Desconsiderar com justificativa (mantém registro na auditoria)"
                        >
                          <Ban className="mr-1 h-3 w-3" /> Justificar exclusão
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-80">
                        <DropdownMenuLabel className="text-xs">
                          Desconsiderar na memória de cálculo
                        </DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        {OUTLIER_JUSTIFICATION_PRESETS.map((preset) => (
                          <DropdownMenuItem
                            key={preset}
                            className="text-xs leading-snug whitespace-normal cursor-pointer"
                            onClick={() => onExcludeCandidate(candidate.id, preset)}
                          >
                            {preset}
                          </DropdownMenuItem>
                        ))}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-xs font-semibold text-primary cursor-pointer"
                          onClick={() => {
                            setCustomExcludeId(candidate.id);
                            setCustomReason('');
                          }}
                        >
                          Escrever justificativa personalizada...
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>

                    <button
                      type="button"
                      onClick={() => onRemoveCandidate(candidate.id)}
                      className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      title="Remover da cesta"
                      aria-label={`Remover ${candidate.description} da cesta`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isCustomExcluding && (
                  <div className="mt-1.5 space-y-1.5 rounded-md border border-warning/40 bg-warning/5 p-2">
                    <Input
                      value={customReason}
                      onChange={(e) => setCustomReason(e.target.value)}
                      placeholder="Motivo técnico (mín. 10 caracteres)..."
                      className="h-7 text-xs"
                    />
                    <div className="flex justify-end gap-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 text-[11px]"
                        onClick={() => setCustomExcludeId(null)}
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="h-6 text-[11px]"
                        disabled={customReason.trim().length < 10}
                        onClick={() => handleConfirmCustomExclude(candidate.id)}
                      >
                        Desconsiderar
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Trilha de cotações desconsideradas com justificativa */}
      {excludedCandidates.length > 0 && (
        <div className="border-t border-border bg-muted/20 px-4 py-2">
          <button
            type="button"
            onClick={() => setShowExcluded((prev) => !prev)}
            className="flex w-full items-center justify-between text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          >
            <span>Desconsideradas para auditoria ({excludedCandidates.length})</span>
            {showExcluded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          {showExcluded && (
            <div className="mt-2 space-y-2">
              {excludedCandidates.map((candidate) => (
                <div
                  key={candidate.id}
                  className="rounded-md border border-border/80 bg-card p-2 text-[11px] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-muted-foreground line-through">
                      {candidate.description}
                    </span>
                    <span className="shrink-0 font-mono text-muted-foreground">
                      {formatCurrencyBrl(candidate.comparableUnitPrice)}
                    </span>
                  </div>
                  <p className="text-[10px] text-warning">
                    Motivo: {candidate.exclusionReason || 'Sem justificativa'}
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => onRestoreCandidate(candidate.id)}
                      className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" /> Restaurar
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveCandidate(candidate.id)}
                      className="font-semibold text-destructive hover:underline"
                    >
                      Apagar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Ações de fontes complementares e emissão */}
      <div className="border-t border-border p-3.5 space-y-2">
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={onOpenMarketDrawer}
          >
            <Globe className="h-3.5 w-3.5" /> Internet / Lojas
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={onOpenLocalSupplierDrawer}
          >
            <Building2 className="h-3.5 w-3.5" /> Fornecedor
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={onOpenEmailDialog}
          >
            <Mail className="h-3.5 w-3.5" /> Pedir por e-mail
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 text-xs font-bold"
            onClick={onOpenReportDrawer}
          >
            <FileText className="h-3.5 w-3.5" /> Gerar Relatório
          </Button>
        </div>
      </div>
    </aside>
  );
}
