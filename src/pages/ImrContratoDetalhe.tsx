import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, FileCheck2, Link2, ListChecks, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { ImrContratoConfigDialog } from '@/components/imr/ImrContratoConfigDialog';
import { ImrLinkFornecedorDialog } from '@/components/imr/ImrLinkFornecedorDialog';
import { COMPETENCIA_STATUS_META, formatIsoDateBr } from '@/components/imr/imrStatusUi';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/contexts/AuthContext';
import {
  computeCompetenciaSummary,
  formatCnpj,
  formatCompetenciaLabel,
  formatSuapAccessIdentifier,
  type ImrCompetencia,
  type ImrContrato,
} from '@/lib/imrDocumentacao';
import { imrDocumentacaoService } from '@/services/imrDocumentacaoService';

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, idx) => ({
  value: String(idx + 1),
  label: formatCompetenciaLabel(2026, idx + 1).monthName,
}));

function InfoField({ label, value, full }: { label: string; value: React.ReactNode; full?: boolean }) {
  return (
    <div className={full ? 'sm:col-span-2' : undefined}>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="m-0 mt-0.5 break-words text-sm text-foreground">{value || '-'}</dd>
    </div>
  );
}

export default function ImrContratoDetalhePage() {
  const { imrContratoId = '' } = useParams<{ imrContratoId: string }>();
  const navigate = useNavigate();
  const { userCampus } = useAuth();

  const now = useMemo(() => new Date(), []);
  const [ano, setAno] = useState<number>(now.getFullYear());
  const [mes, setMes] = useState<number>(now.getMonth() + 1);

  const [contrato, setContrato] = useState<ImrContrato | null>(null);
  const [competencias, setCompetencias] = useState<ImrCompetencia[]>([]);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [linkDialogComp, setLinkDialogComp] = useState<ImrCompetencia | null>(null);
  const [sessionPortalUrls, setSessionPortalUrls] = useState<Record<string, string>>({});

  const yearOptions = useMemo(() => {
    const base = now.getFullYear();
    return [base - 1, base, base + 1];
  }, [now]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const result = await imrDocumentacaoService.getContratoImrDetalhe(imrContratoId);
      setContrato(result.contrato);
      setCompetencias(result.competencias);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao carregar o contrato.');
    } finally {
      setLoading(false);
    }
  }, [imrContratoId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedLabel = formatCompetenciaLabel(ano, mes);
  const existingForSelected = competencias.find((c) => c.ano === ano && c.mes === mes);

  const handleOpenCompetencia = async () => {
    if (!contrato) return;
    setOpening(true);
    try {
      const { competencia, portalUrl } = await imrDocumentacaoService.openCompetencia({
        imrContratoId: contrato.id,
        ano,
        mes,
      });
      setSessionPortalUrls((prev) => ({ ...prev, [competencia.id]: portalUrl }));
      toast.success(`Medição de ${selectedLabel.short} aberta.`);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao abrir a medição.');
    } finally {
      setOpening(false);
    }
  };

  const handleDelete = async () => {
    if (!contrato) return;
    if (!window.confirm(`Tirar o contrato ${contrato.contrato_numero} da Documentação IMR? Medições e arquivos vinculados também serão removidos.`)) {
      return;
    }
    try {
      await imrDocumentacaoService.deleteContratoConfig(contrato.id);
      toast.success('Contrato removido da Documentação IMR.');
      navigate('/imr-documentacao');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao remover o contrato.');
    }
  };

  if (loading && !contrato) {
    return <PageLoadingSkeleton />;
  }

  if (!contrato) {
    return (
      <div className="space-y-4">
        <Button type="button" variant="outline" onClick={() => navigate('/imr-documentacao')}>
          <ArrowLeft className="mr-1.5 h-4 w-4" />
          Voltar para Documentação IMR
        </Button>
        <SectionPanel title="Contrato não encontrado">
          <p className="text-sm text-muted-foreground">O contrato não existe na Documentação IMR ou pertence a outro campus.</p>
        </SectionPanel>
      </div>
    );
  }

  const itens = contrato.itens || [];
  const acessos = (contrato.fornecedor_cpfs_autorizados || []).map(formatSuapAccessIdentifier);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Documentação IMR"
        title={`Contrato ${contrato.contrato_numero}`}
        description={contrato.fornecedor_nome}
        actions={
          <Button type="button" variant="outline" onClick={() => navigate('/imr-documentacao')}>
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Voltar
          </Button>
        }
      />

      <SectionPanel
        title={`Contrato ${contrato.contrato_numero}`}
        description={
          contrato.contrato_api_id
            ? 'Vêm do Contratos.gov.br e não são editados aqui.'
            : 'Dados registrados quando o contrato foi incluído na Documentação IMR.'
        }
        actions={<Badge variant={contrato.ativo ? 'success' : 'secondary'}>{contrato.ativo ? 'Ativo' : 'Inativo'}</Badge>}
      >
        <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          <InfoField label="Fornecedor" value={contrato.fornecedor_nome} />
          <InfoField label="CNPJ" value={contrato.fornecedor_cnpj ? formatCnpj(contrato.fornecedor_cnpj) : ''} />
          <InfoField label="Objeto" value={contrato.objeto} full />
          <InfoField
            label="Preposto"
            value={
              contrato.preposto_nome || contrato.preposto_email ? (
                <>
                  {contrato.preposto_nome}
                  {contrato.preposto_email ? (
                    <span className="block text-xs text-muted-foreground">{contrato.preposto_email}</span>
                  ) : null}
                </>
              ) : (
                ''
              )
            }
          />
          <InfoField label="Processo" value={contrato.suap_processo_padrao} />
        </dl>
      </SectionPanel>

      <SectionPanel
        title={`Medições (${competencias.length})`}
        description="Toque numa medição para conferir os documentos enviados pelo fornecedor."
      >
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/40 p-3">
          <Select value={String(mes)} onValueChange={(v) => setMes(Number(v))}>
            <SelectTrigger className="w-[140px] max-sm:min-w-0 max-sm:flex-1" aria-label="Mês da medição">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MONTH_OPTIONS.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
            <SelectTrigger className="w-[96px]" aria-label="Ano da medição">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {yearOptions.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {existingForSelected ? (
            <Button
              type="button"
              variant="outline"
              className="max-sm:w-full"
              onClick={() => navigate(`/imr-documentacao/${existingForSelected.id}`)}
            >
              Ver medição de {selectedLabel.short}
            </Button>
          ) : (
            <Button
              type="button"
              className="max-sm:w-full"
              onClick={() => void handleOpenCompetencia()}
              disabled={opening}
            >
              {opening ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FileCheck2 className="mr-1.5 h-4 w-4" />}
              Abrir medição de {selectedLabel.short}
            </Button>
          )}
        </div>

        {competencias.length === 0 ? (
          <p className="m-0 py-6 text-center text-sm text-muted-foreground">
            Nenhuma medição aberta ainda para este contrato.
          </p>
        ) : (
          <ul className="m-0 list-none divide-y divide-border overflow-hidden rounded-xl border border-border p-0">
            {competencias.map((comp) => {
              const summary = computeCompetenciaSummary(comp.documentos || []);
              const meta = COMPETENCIA_STATUS_META[comp.status];
              const label = formatCompetenciaLabel(comp.ano, comp.mes);
              return (
                <li key={comp.id} className="flex items-center gap-2 bg-card pr-2 hover:bg-accent/50">
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 flex-col gap-1 px-3 py-3 text-left sm:flex-row sm:items-center sm:gap-4 sm:px-4"
                    onClick={() => navigate(`/imr-documentacao/${comp.id}`)}
                    aria-label={`Abrir medição de ${label.long}`}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{label.long}</span>
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                    </span>
                    <span className="text-xs text-muted-foreground sm:ml-auto">
                      Prazo {formatIsoDateBr(comp.prazo_entrega)} · Enviados {summary.enviados}/{summary.total} · OK {summary.aprovados}/{summary.total}
                    </span>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    aria-label={`Link do fornecedor de ${label.long}`}
                    title="Link do fornecedor"
                    onClick={() => setLinkDialogComp(comp)}
                  >
                    <Link2 className="h-4 w-4" />
                  </Button>
                  <ChevronRight className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" aria-hidden />
                </li>
              );
            })}
          </ul>
        )}
      </SectionPanel>

      <SectionPanel
        title={`Checklist de documentos (${itens.length})`}
        description="O que o fornecedor envia todo mês e como cada documento vai para o SUAP."
        actions={
          <Button type="button" variant="outline" size="sm" onClick={() => setChecklistOpen(true)}>
            <ListChecks className="mr-1.5 h-4 w-4" />
            Editar checklist
          </Button>
        }
      >
        {itens.length === 0 ? (
          <p className="m-0 text-sm text-muted-foreground">Nenhum documento no checklist.</p>
        ) : (
          <ol className="m-0 space-y-1.5 p-0">
            {itens.map((item, idx) => (
              <li key={item.id || idx} className="flex items-baseline gap-2 text-sm text-foreground">
                <span className="w-5 shrink-0 text-right font-mono text-xs text-muted-foreground">{idx + 1}</span>
                <span className="min-w-0 flex-1">
                  {item.titulo}
                  {!item.anexar_no_suap && <span className="ml-1.5 text-xs text-muted-foreground">(não vai para o SUAP)</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
        <dl className="m-0 mt-4 grid grid-cols-1 gap-x-6 gap-y-3 border-t border-border pt-4 sm:grid-cols-3">
          <InfoField label="Dia limite no mês seguinte" value={`Dia ${contrato.dia_vencimento_mensal}`} />
          <InfoField label="ID do processo no SUAP" value={contrato.suap_processo_id_padrao} />
          <InfoField label="Acesso pelo SUAP" value={acessos.length > 0 ? acessos.join(', ') : 'Ninguém liberado'} />
        </dl>
      </SectionPanel>

      <div className="flex justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive"
          onClick={() => void handleDelete()}
        >
          <Trash2 className="mr-1.5 h-4 w-4" />
          Tirar contrato da Documentação IMR
        </Button>
      </div>

      <ImrContratoConfigDialog
        open={checklistOpen}
        onOpenChange={setChecklistOpen}
        campusUasg={userCampus.codigo}
        editingContrato={contrato}
        onSaved={() => {
          void loadData();
        }}
      />

      {linkDialogComp && (
        <ImrLinkFornecedorDialog
          open={Boolean(linkDialogComp)}
          onOpenChange={(open) => {
            if (!open) setLinkDialogComp(null);
          }}
          competencia={linkDialogComp}
          initialPortalUrl={sessionPortalUrls[linkDialogComp.id] || null}
          onUpdated={loadData}
        />
      )}
    </div>
  );
}
