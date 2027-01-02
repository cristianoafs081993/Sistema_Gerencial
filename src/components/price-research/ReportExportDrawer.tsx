import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileDown,
  FileSpreadsheet,
  FileText,
  Info,
  Loader2,
  Plus,
  Printer,
  Save,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import {
  analyzePriceResearchCompliance,
  buildDespachoConclusivoSuapText,
  buildPriceResearchManagementSummary,
  getEstimatedUnitPrice,
  getSelectedStatistics,
  type PriceResearchMethod,
  type PriceResearchReportData,
  type PriceResearchReportServer,
} from '@/lib/priceResearch';
import type { InflationIndexType } from '@/lib/monetaryAdjustment';
import { formatCurrencyBrl } from './priceResearchWorkbench';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reportData: PriceResearchReportData;
  isSaving: boolean;
  globalAdjustmentEnabled: boolean;
  globalAdjustmentIndex: InflationIndexType | 'manual';
  globalAdjustmentManualRate: string;
  onUpdateMeta: (patch: Partial<Omit<PriceResearchReportData, 'items'>>) => void;
  onUpdateMonetaryAdjustment: (
    enabled: boolean,
    index: InflationIndexType | 'manual',
    manualRate: string,
  ) => void;
  onSave: (status: 'review' | 'completed') => Promise<void>;
  onPrintPdf: () => Promise<void>;
  onExportHtml: () => Promise<void>;
  onExportWorkbook: () => Promise<void>;
  onExportCsv: () => Promise<void>;
};

export function ReportExportDrawer({
  open,
  onOpenChange,
  reportData,
  isSaving,
  globalAdjustmentEnabled,
  globalAdjustmentIndex,
  globalAdjustmentManualRate,
  onUpdateMeta,
  onUpdateMonetaryAdjustment,
  onSave,
  onPrintPdf,
  onExportHtml,
  onExportWorkbook,
  onExportCsv,
}: Props) {
  const [showInstitution, setShowInstitution] = useState(false);
  const [showAdjustment, setShowAdjustment] = useState(false);

  const summary = buildPriceResearchManagementSummary(reportData);
  const findings = analyzePriceResearchCompliance(reportData);
  const blockingFindings = findings.filter((f) => f.severity === 'error');
  const warningFindings = findings.filter((f) => f.severity === 'warning');

  const handleCopyDespachoSuap = async () => {
    const despacho = buildDespachoConclusivoSuapText({
      processNumber: reportData.processNumber || undefined,
      responsibleName: reportData.responsibleName || 'Servidor responsável',
      calculationMethod: reportData.method,
      overallEstimatedTotal: summary.estimatedTotal,
      items: reportData.items.map((item) => {
        const unitPrice = getEstimatedUnitPrice(item, reportData.method);
        const stats = getSelectedStatistics(item);
        return {
          itemNumber: item.itemNumber,
          description: item.description,
          quantity: item.quantity,
          unit: item.unit,
          estimatedUnitPrice: unitPrice,
          estimatedTotal: unitPrice * item.quantity,
          coefficientOfVariation: stats.coefficientOfVariation,
        };
      }),
    });
    try {
      await navigator.clipboard.writeText(despacho);
      toast.success('Minuta de Despacho SUAP copiada para a área de transferência.');
    } catch {
      toast.error('Não foi possível copiar automaticamente.');
    }
  };

  const addServer = () => {
    const next: PriceResearchReportServer = {
      id: `server-${crypto.randomUUID()}`,
      name: '',
      role: '',
      registration: '',
      email: '',
    };
    onUpdateMeta({ reportServers: [...(reportData.reportServers ?? []), next] });
  };

  const updateServer = (id: string, patch: Partial<PriceResearchReportServer>) => {
    onUpdateMeta({
      reportServers: (reportData.reportServers ?? []).map((srv) =>
        srv.id === id ? { ...srv, ...patch } : srv,
      ),
    });
  };

  const removeServer = (id: string) => {
    onUpdateMeta({
      reportServers: (reportData.reportServers ?? []).filter((srv) => srv.id !== id),
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <SheetHeader className="border-b border-border px-6 py-4 pr-12 text-left">
          <SheetTitle className="flex items-center gap-2 text-base">
            <FileText className="h-4 w-4 text-primary" />
            Formalizar e Emitir Relatório
          </SheetTitle>
          <SheetDescription className="text-xs">
            Instituição e campus já vêm pré-preenchidos. Complete apenas os dados do processo para emitir o mapa auditável com QR Code.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {/* Resumo da cesta */}
          <div className="grid grid-cols-3 gap-2.5 rounded-lg border border-border bg-muted/30 p-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Itens</p>
              <p className="font-mono text-base font-bold text-foreground">{summary.itemsCount}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Cotações válidas</p>
              <p className="font-mono text-base font-bold text-foreground">{summary.selectedQuotesCount}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Total estimado</p>
              <p className="font-mono text-base font-bold text-primary">{formatCurrencyBrl(summary.estimatedTotal)}</p>
            </div>
          </div>

          {/* Campos essenciais do processo */}
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="report-object" className="text-xs">
                Objeto da contratação *
              </Label>
              <Input
                id="report-object"
                value={reportData.objectDescription}
                onChange={(e) => onUpdateMeta({ objectDescription: e.target.value, title: e.target.value })}
                placeholder="Ex.: Aquisição de mobiliário para laboratórios"
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="report-process" className="text-xs">
                  Nº do Processo (SUAP)
                </Label>
                <Input
                  id="report-process"
                  value={reportData.processNumber}
                  onChange={(e) => onUpdateMeta({ processNumber: e.target.value })}
                  placeholder="23035.000000.2026-00"
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-date" className="text-xs">
                  Data da pesquisa
                </Label>
                <Input
                  id="report-date"
                  type="date"
                  value={reportData.researchDate}
                  onChange={(e) => onUpdateMeta({ researchDate: e.target.value })}
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="report-responsible" className="text-xs">
                  Agente responsável *
                </Label>
                <Input
                  id="report-responsible"
                  value={reportData.responsibleName}
                  onChange={(e) => onUpdateMeta({ responsibleName: e.target.value })}
                  placeholder="Nome do servidor"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Método estatístico</Label>
                <Select
                  value={reportData.method}
                  onValueChange={(val) => onUpdateMeta({ method: val as PriceResearchMethod })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="median">Mediana (Recomendado)</SelectItem>
                    <SelectItem value="mean">Média aritmética</SelectItem>
                    <SelectItem value="minimum">Menor preço</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="report-methodology" className="text-xs">
                Justificativa da metodologia *
              </Label>
              <Textarea
                id="report-methodology"
                rows={2}
                value={reportData.methodologyJustification}
                onChange={(e) => onUpdateMeta({ methodologyJustification: e.target.value })}
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="report-notes" className="text-xs">
                Observações / Justificativas excepcionais (opcional)
              </Label>
              <Textarea
                id="report-notes"
                rows={2}
                value={reportData.notes}
                onChange={(e) => onUpdateMeta({ notes: e.target.value })}
                placeholder="Ex.: Justificativa de amostra reduzida (<3 preços) ou escolha de fornecedores locais..."
                className="text-xs"
              />
            </div>
          </div>

          {/* Bloco recolhível: Atualização monetária */}
          <div className="rounded-lg border border-border">
            <button
              type="button"
              onClick={() => setShowAdjustment((prev) => !prev)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-bold text-foreground hover:bg-muted/30"
            >
              <span className="flex items-center gap-2">
                <TrendingUp className="h-3.5 w-3.5 text-primary" />
                Atualização monetária (IPCA / IGP-M / INPC)
                {globalAdjustmentEnabled && (
                  <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary text-[10px]">
                    Ativa ({globalAdjustmentIndex})
                  </Badge>
                )}
              </span>
              {showAdjustment ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showAdjustment && (
              <div className="border-t border-border p-3.5 space-y-3">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <Checkbox
                    checked={globalAdjustmentEnabled}
                    onCheckedChange={(checked) =>
                      onUpdateMonetaryAdjustment(Boolean(checked), globalAdjustmentIndex, globalAdjustmentManualRate)
                    }
                  />
                  Aplicar atualização monetária às cotações
                </label>
                {globalAdjustmentEnabled && (
                  <div className="grid grid-cols-2 gap-3">
                    <Select
                      value={globalAdjustmentIndex}
                      onValueChange={(val) =>
                        onUpdateMonetaryAdjustment(true, val as InflationIndexType | 'manual', globalAdjustmentManualRate)
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="IPCA">IPCA (IBGE)</SelectItem>
                        <SelectItem value="INPC">INPC (IBGE)</SelectItem>
                        <SelectItem value="IGP-M">IGP-M (FGV)</SelectItem>
                        <SelectItem value="manual">Taxa manual (%)</SelectItem>
                      </SelectContent>
                    </Select>
                    {globalAdjustmentIndex === 'manual' && (
                      <Input
                        value={globalAdjustmentManualRate}
                        onChange={(e) => onUpdateMonetaryAdjustment(true, 'manual', e.target.value)}
                        placeholder="Ex.: 4,5"
                        className="h-8 font-mono text-xs"
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bloco recolhível: Instituição, Logotipo e Equipe */}
          <div className="rounded-lg border border-border">
            <button
              type="button"
              onClick={() => setShowInstitution((prev) => !prev)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-bold text-foreground hover:bg-muted/30"
            >
              <span>
                Instituição e equipe ({reportData.institutionUnit || reportData.institutionName || 'IFRN'})
              </span>
              {showInstitution ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showInstitution && (
              <div className="border-t border-border p-3.5 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Instituição</Label>
                    <Input
                      value={reportData.institutionName || ''}
                      onChange={(e) => onUpdateMeta({ institutionName: e.target.value })}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Campus / Unidade</Label>
                    <Input
                      value={reportData.institutionUnit || ''}
                      onChange={(e) => onUpdateMeta({ institutionUnit: e.target.value })}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Dados complementares (CNPJ, setor, endereço)</Label>
                  <Textarea
                    rows={2}
                    value={reportData.institutionDetails || ''}
                    onChange={(e) => onUpdateMeta({ institutionDetails: e.target.value })}
                    className="text-xs"
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px]">Servidores participantes</Label>
                    <Button type="button" variant="outline" size="sm" className="h-7 gap-1 text-[11px]" onClick={addServer}>
                      <Plus className="h-3 w-3" /> Servidor
                    </Button>
                  </div>
                  {(reportData.reportServers ?? []).map((srv) => (
                    <div key={srv.id} className="grid grid-cols-12 gap-1.5 items-center">
                      <Input
                        value={srv.name}
                        onChange={(e) => updateServer(srv.id, { name: e.target.value })}
                        placeholder="Nome"
                        className="col-span-5 h-7 text-xs"
                      />
                      <Input
                        value={srv.role}
                        onChange={(e) => updateServer(srv.id, { role: e.target.value })}
                        placeholder="Função"
                        className="col-span-4 h-7 text-xs"
                      />
                      <Input
                        value={srv.registration}
                        onChange={(e) => updateServer(srv.id, { registration: e.target.value })}
                        placeholder="SIAPE"
                        className="col-span-2 h-7 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => removeServer(srv.id)}
                        className="col-span-1 flex justify-center text-muted-foreground hover:text-destructive"
                        aria-label="Remover servidor"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Checklist IN SEGES 65/2021 */}
          <div className="rounded-lg border border-border p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-foreground">Checklist IN SEGES/ME 65/2021</p>
              {blockingFindings.length === 0 ? (
                <Badge variant="outline" className="border-success/35 bg-success/10 text-success text-[10px]">
                  <CheckCircle2 className="mr-1 h-3 w-3" /> Pronto para emissão
                </Badge>
              ) : (
                <Badge variant="outline" className="border-destructive/35 bg-destructive/10 text-destructive text-[10px]">
                  {blockingFindings.length} pendência(s)
                </Badge>
              )}
            </div>

            {blockingFindings.length === 0 && warningFindings.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                Nenhum bloqueio ou alerta identificado para a memória de cálculo atual.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {blockingFindings.map((f) => (
                  <div key={f.id} className="flex items-start gap-1.5 rounded border border-destructive/25 bg-destructive/5 px-2.5 py-1.5 text-[11px] text-destructive">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      <strong>{f.ruleLabel}:</strong> {f.message}
                    </span>
                  </div>
                ))}
                {warningFindings.map((f) => (
                  <div key={f.id} className="flex items-start gap-1.5 rounded border border-warning/35 bg-warning/10 px-2.5 py-1.5 text-[11px] text-warning">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      <strong>{f.ruleLabel}:</strong> {f.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Rodapé de ações */}
        <div className="border-t border-border bg-muted/20 px-6 py-3.5 space-y-2.5">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              className="gap-1.5 font-bold"
              disabled={isSaving}
              onClick={() => void onPrintPdf()}
            >
              {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
              Imprimir / PDF (QR Code)
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs"
              disabled={isSaving}
              onClick={() => void onSave('completed')}
            >
              <Save className="h-3.5 w-3.5" /> Salvar
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={() => void handleCopyDespachoSuap()}
            >
              <Copy className="h-3.5 w-3.5" /> Despacho SUAP
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => void onExportWorkbook()}>
              <FileSpreadsheet className="h-3.5 w-3.5" /> Exportar XLSX
            </Button>
            <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => void onExportHtml()}>
              <FileDown className="h-3.5 w-3.5" /> Baixar HTML
            </Button>
            <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => void onExportCsv()}>
              <FileDown className="h-3.5 w-3.5" /> Pacote CSV
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
