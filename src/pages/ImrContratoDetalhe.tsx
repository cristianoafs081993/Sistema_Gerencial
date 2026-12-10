import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Link2, ListChecks, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { ImrContratoConfigDialog } from '@/components/imr/ImrContratoConfigDialog';
import { ImrLinkFornecedorDialog } from '@/components/imr/ImrLinkFornecedorDialog';
import { COMPETENCIA_STATUS_META } from '@/components/imr/imrStatusUi';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import {
  computeCompetenciaSummary,
  formatCnpj,
  formatCompetenciaLabel,
  type ImrCompetencia,
  type ImrContrato,
} from '@/lib/imrDocumentacao';
import { imrDocumentacaoService } from '@/services/imrDocumentacaoService';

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

  const [contrato, setContrato] = useState<ImrContrato | null>(null);
  const [competencias, setCompetencias] = useState<ImrCompetencia[]>([]);
  const [loading, setLoading] = useState(true);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [linkDialogComp, setLinkDialogComp] = useState<ImrCompetencia | null>(null);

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
        actions={<Badge variant={contrato.ativo ? 'success' : 'secondary'}>{contrato.ativo ? 'Ativo' : 'Inativo'}</Badge>}
      >
        <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          <InfoField label="Fornecedor" value={contrato.fornecedor_nome} />
          <InfoField label="CNPJ" value={contrato.fornecedor_cnpj ? formatCnpj(contrato.fornecedor_cnpj) : ''} />
          <InfoField label="Objeto" value={contrato.objeto} full />
          <InfoField label="Processo" value={contrato.suap_processo_padrao} />
        </dl>
      </SectionPanel>

      <SectionPanel
        title="Checklist de documentos"
        actions={
          // No celular só o ícone, para o botão ficar na linha do título.
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="max-sm:h-9 max-sm:w-9 max-sm:p-0"
            aria-label="Editar checklist"
            title="Editar checklist"
            onClick={() => setChecklistOpen(true)}
          >
            <ListChecks className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Editar checklist</span>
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
      </SectionPanel>

      <SectionPanel
        title={`Medições (${competencias.length})`}
        description="Toque numa medição para conferir os documentos enviados pelo fornecedor."
      >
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
                    <span className="text-xs text-muted-foreground sm:ml-auto sm:text-right">
                      <span className="block sm:inline">
                        {comp.suap_processo_numero ? `Processo ${comp.suap_processo_numero}` : 'Sem processo SUAP'}
                        <span className="hidden sm:inline">{' · '}</span>
                      </span>
                      Enviados {summary.enviados}/{summary.total} · OK {summary.aprovados}/{summary.total}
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
          onUpdated={loadData}
        />
      )}
    </div>
  );
}
