import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileCheck2,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { FilterPanel } from '@/components/design-system/FilterPanel';
import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { MobileCardList, MobileDataCard } from '@/components/design-system/ResponsiveDataView';
import { SegmentedControl } from '@/components/design-system/SegmentedControl';
import { ImrContratoConfigDialog } from '@/components/imr/ImrContratoConfigDialog';
import { ImrLinkFornecedorDialog } from '@/components/imr/ImrLinkFornecedorDialog';
import { COMPETENCIA_STATUS_META, formatIsoDateBr } from '@/components/imr/imrStatusUi';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  computeCompetenciaSummary,
  formatCnpj,
  formatCompetenciaLabel,
  type ImrCompetencia,
  type ImrContrato,
} from '@/lib/imrDocumentacao';
import { imrDocumentacaoService } from '@/services/imrDocumentacaoService';

type MainTab = 'competencias' | 'contratos';
type StatusFilter = 'todas' | 'aguardando_fornecedor' | 'em_conferencia' | 'com_pendencias' | 'pronto_suap' | 'anexadas';

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, idx) => ({
  value: String(idx + 1),
  label: formatCompetenciaLabel(2026, idx + 1).monthName,
}));

export default function ImrDocumentacaoPage() {
  const { userCampus } = useAuth();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const now = useMemo(() => new Date(), []);
  const [ano, setAno] = useState<number>(now.getFullYear());
  const [mes, setMes] = useState<number>(now.getMonth() + 1);
  const [mainTab, setMainTab] = useState<MainTab>('competencias');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todas');
  const [search, setSearch] = useState('');

  const [competencias, setCompetencias] = useState<ImrCompetencia[]>([]);
  const [contratos, setContratos] = useState<ImrContrato[]>([]);
  const [loading, setLoading] = useState(true);
  const [openingBatch, setOpeningBatch] = useState(false);

  const [configDialogOpen, setConfigDialogOpen] = useState(false);
  const [editingContrato, setEditingContrato] = useState<ImrContrato | null>(null);
  const [initialContratoApiId, setInitialContratoApiId] = useState<string | null>(null);

  const [linkDialogComp, setLinkDialogComp] = useState<ImrCompetencia | null>(null);
  const [sessionPortalUrls, setSessionPortalUrls] = useState<Record<string, string>>({});

  const yearOptions = useMemo(() => {
    const base = now.getFullYear();
    return [base - 1, base, base + 1];
  }, [now]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [comps, configs] = await Promise.all([
        imrDocumentacaoService.listCompetencias({ ano, mes, campusUasg: userCampus.codigo }),
        imrDocumentacaoService.listContratosConfig(userCampus.codigo),
      ]);
      setCompetencias(comps);
      setContratos(configs);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao carregar documentação IMR.');
    } finally {
      setLoading(false);
    }
  }, [ano, mes, userCampus.codigo]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Atalho vindo de ContratoApiDetailsSheet (?contratoApiId=<id>)
  useEffect(() => {
    const contratoApiId = searchParams.get('contratoApiId');
    if (!contratoApiId || loading) return;

    const existing = contratos.find((c) => c.contrato_api_id === contratoApiId);
    if (existing) {
      const comp = competencias.find((cp) => cp.imr_contrato_id === existing.id);
      setSearchParams({}, { replace: true });
      if (comp) {
        navigate(`/imr-documentacao/${comp.id}`);
      } else {
        setEditingContrato(existing);
        setInitialContratoApiId(null);
        setConfigDialogOpen(true);
      }
      return;
    }

    setEditingContrato(null);
    setInitialContratoApiId(contratoApiId);
    setConfigDialogOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, contratos, competencias, loading, navigate, setSearchParams]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      todas: competencias.length,
      aguardando_fornecedor: 0,
      em_conferencia: 0,
      com_pendencias: 0,
      pronto_suap: 0,
      anexadas: 0,
    };
    for (const comp of competencias) {
      if (comp.status === 'aguardando_fornecedor') counts.aguardando_fornecedor += 1;
      else if (comp.status === 'em_conferencia') counts.em_conferencia += 1;
      else if (comp.status === 'com_pendencias') counts.com_pendencias += 1;
      else if (comp.status === 'pronto_suap' || comp.status === 'anexando_suap') counts.pronto_suap += 1;
      else if (comp.status === 'anexado_suap' || comp.status === 'concluido') counts.anexadas += 1;
    }
    return counts;
  }, [competencias]);

  const filteredCompetencias = useMemo(() => {
    const q = search.trim().toLowerCase();
    return competencias.filter((comp) => {
      if (statusFilter !== 'todas') {
        if (statusFilter === 'anexadas') {
          if (!['anexado_suap', 'concluido'].includes(comp.status)) return false;
        } else if (statusFilter === 'pronto_suap') {
          if (!['pronto_suap', 'anexando_suap'].includes(comp.status)) return false;
        } else if (comp.status !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      const haystack = [
        comp.contrato?.contrato_numero,
        comp.contrato?.fornecedor_nome,
        comp.contrato?.fornecedor_cnpj,
        comp.suap_processo_numero,
        comp.suap_processo_id,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [competencias, statusFilter, search]);

  const filteredContratos = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contratos;
    return contratos.filter((c) =>
      [c.contrato_numero, c.fornecedor_nome, c.fornecedor_cnpj, c.preposto_nome, c.preposto_email, c.objeto]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [contratos, search]);

  const activeContractsWithoutComp = useMemo(() => {
    const openedIds = new Set(competencias.map((c) => c.imr_contrato_id));
    return contratos.filter((c) => c.ativo && !openedIds.has(c.id));
  }, [contratos, competencias]);

  const handleOpenBatch = async () => {
    if (activeContractsWithoutComp.length === 0) {
      toast.info('Todos os contratos ativos já possuem competência aberta neste mês.');
      return;
    }
    setOpeningBatch(true);
    try {
      const result = await imrDocumentacaoService.openCompetenciasEmLote({
        ano,
        mes,
        imrContratoIds: activeContractsWithoutComp.map((c) => c.id),
      });
      const newUrls: Record<string, string> = {};
      for (const item of result.created) {
        newUrls[item.competencia.id] = item.portalUrl;
      }
      setSessionPortalUrls((prev) => ({ ...prev, ...newUrls }));
      toast.success(`${result.created.length} competência(s) aberta(s) para ${formatCompetenciaLabel(ano, mes).short}.`);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao abrir competências do mês.');
    } finally {
      setOpeningBatch(false);
    }
  };

  const handleOpenSingleCompetencia = async (contrato: ImrContrato) => {
    try {
      const { competencia, portalUrl } = await imrDocumentacaoService.openCompetencia({
        imrContratoId: contrato.id,
        ano,
        mes,
      });
      setSessionPortalUrls((prev) => ({ ...prev, [competencia.id]: portalUrl }));
      toast.success(`Competência ${formatCompetenciaLabel(ano, mes).short} aberta para ${contrato.contrato_numero}.`);
      await loadData();
      setMainTab('competencias');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao abrir competência.');
    }
  };

  const handleDeleteContrato = async (contrato: ImrContrato) => {
    if (!window.confirm(`Excluir a configuração IMR do contrato ${contrato.contrato_numero}? Competências e arquivos vinculados também serão removidos.`)) {
      return;
    }
    try {
      await imrDocumentacaoService.deleteContratoConfig(contrato.id);
      toast.success('Configuração removida.');
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao excluir configuração.');
    }
  };

  if (loading && competencias.length === 0 && contratos.length === 0) {
    return <PageLoadingSkeleton />;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Contratos"
        title="Documentação IMR"
        description="Coleta mensal de PDFs e planilhas pelos fornecedores, conferência com check do fiscal e anexação automática no processo SUAP."
        // Abaixo de 1024px: abas e mês/ano em cima e ações numa linha própria (no celular, com rótulos curtos).
        className="max-lg:flex-col max-lg:items-stretch max-lg:gap-3"
        actions={
          <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-wrap">
            <Button
              type="button"
              variant="outline"
              className="max-sm:px-3"
              asChild
            >
              {/* No celular abre na mesma janela: nova aba tira o usuário do app instalado. */}
              <Link
                to="/portal-fornecedor"
                state={{ voltarPara: '/imr-documentacao' }}
                target={isMobile ? undefined : '_blank'}
                rel={isMobile ? undefined : 'noopener noreferrer'}
                aria-label="Portal Fornecedor (SUAP)"
                title="Portal Fornecedor (SUAP)"
              >
                <ExternalLink className="mr-1.5 hidden h-4 w-4 sm:block" />
                <span className="hidden sm:inline">Portal Fornecedor (SUAP)</span>
                <span className="sm:hidden">Portal</span>
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="max-sm:px-3"
              aria-label="Configurar contrato"
              title="Configurar contrato"
              onClick={() => {
                setEditingContrato(null);
                setInitialContratoApiId(null);
                setConfigDialogOpen(true);
              }}
            >
              <Plus className="mr-1 h-4 w-4 sm:mr-1.5" />
              <span className="hidden sm:inline">Configurar contrato</span>
              <span className="sm:hidden">Contrato</span>
            </Button>
            <Button
              type="button"
              className="max-sm:min-w-0 max-sm:flex-1 max-sm:px-3"
              onClick={handleOpenBatch}
              disabled={openingBatch || activeContractsWithoutComp.length === 0}
            >
              {openingBatch ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <CalendarPlus className="mr-1.5 h-4 w-4" />
              )}
              Abrir mês ({activeContractsWithoutComp.length})
            </Button>
          </div>
        }
        toolbar={
          <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
            <SegmentedControl<MainTab>
              aria-label="Visões do módulo IMR"
              value={mainTab}
              onChange={setMainTab}
              className="max-sm:flex max-sm:[&>button]:flex-1 max-sm:[&>button]:justify-center"
              options={[
                {
                  value: 'competencias',
                  label: (
                    <>
                      <span className="hidden sm:inline">Entregas do mês</span>
                      <span className="sm:hidden">Entregas</span>
                    </>
                  ),
                  count: competencias.length,
                },
                {
                  value: 'contratos',
                  label: (
                    <>
                      <span className="hidden sm:inline">Contratos configurados</span>
                      <span className="sm:hidden">Contratos</span>
                    </>
                  ),
                  count: contratos.length,
                },
              ]}
            />
            <div className="flex items-center gap-2">
              <Select value={String(mes)} onValueChange={(v) => setMes(Number(v))}>
                <SelectTrigger className="w-[140px] max-sm:min-w-0 max-sm:flex-1" aria-label="Mês de competência">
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
                <SelectTrigger className="w-[96px]" aria-label="Ano de competência">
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
            </div>
          </div>
        }
      />

      {mainTab === 'competencias' ? (
        <>
          <FilterPanel
            footer={
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['todas', 'Todas'],
                    ['aguardando_fornecedor', 'Aguardando fornecedor'],
                    ['em_conferencia', 'Em conferência'],
                    ['com_pendencias', 'Com pendências'],
                    ['pronto_suap', 'Prontas para SUAP'],
                    ['anexadas', 'Anexadas no SUAP'],
                  ] as Array<[StatusFilter, string]>
                ).map(([key, label]) => {
                  const active = statusFilter === key;
                  return (
                    <Button
                      key={key}
                      type="button"
                      size="sm"
                      variant={active ? 'default' : 'outline'}
                      className="h-7 rounded-full px-3 text-xs"
                      onClick={() => setStatusFilter(key)}
                    >
                      {label} ({statusCounts[key]})
                    </Button>
                  );
                })}
              </div>
            }
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por contrato, fornecedor, CNPJ ou processo SUAP..."
                className="pl-9"
              />
            </div>
          </FilterPanel>

          <DataTablePanel
            title={`Competência ${formatCompetenciaLabel(ano, mes).long}`}
            description="Clique em uma linha para visualizar arquivos, dar check e anexar no SUAP."
            mobile={
              <MobileCardList
                isEmpty={filteredCompetencias.length === 0}
                empty={
                  contratos.length === 0
                    ? 'Nenhum contrato configurado ainda. Toque em "Configurar contrato" para começar.'
                    : activeContractsWithoutComp.length > 0 && competencias.length === 0
                      ? `Há ${activeContractsWithoutComp.length} contrato(s) ativo(s) sem competência aberta para ${formatCompetenciaLabel(ano, mes).short}. Toque em "Abrir mês".`
                      : 'Nenhuma entrega encontrada para esta competência e filtros.'
                }
              >
                {filteredCompetencias.map((comp) => {
                  const docs = comp.documentos || [];
                  const summary = computeCompetenciaSummary(docs);
                  const meta = COMPETENCIA_STATUS_META[comp.status];
                  return (
                    <MobileDataCard
                      key={comp.id}
                      eyebrow={`Prazo ${formatIsoDateBr(comp.prazo_entrega)}`}
                      badges={<Badge variant={meta.variant}>{meta.label}</Badge>}
                      title={`Contrato ${comp.contrato?.contrato_numero || '-'}`}
                      subtitle={comp.contrato?.fornecedor_nome || '-'}
                      value={`${summary.aprovados}/${summary.total}`}
                      valueLabel="Checks OK"
                      fields={[
                        { label: 'Enviados', value: `${summary.enviados}/${summary.total}` },
                        { label: 'Anexados SUAP', value: `${summary.anexadosSuap}/${summary.anexaveisSuap}` },
                        { label: 'Processo SUAP', value: comp.suap_processo_numero || comp.suap_processo_id || '-', full: true },
                      ]}
                      actions={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Gerenciar link do fornecedor"
                          onClick={() => setLinkDialogComp(comp)}
                        >
                          <Link2 className="h-4 w-4" />
                        </Button>
                      }
                      onClick={() => navigate(`/imr-documentacao/${comp.id}`)}
                    />
                  );
                })}
              </MobileCardList>
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Contrato / Fornecedor</TableHead>
                  <TableHead>Prazo</TableHead>
                  <TableHead>Recebimento</TableHead>
                  <TableHead>Checks OK</TableHead>
                  <TableHead>Processo SUAP</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredCompetencias.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-32 text-center text-sm text-muted-foreground">
                      {contratos.length === 0
                        ? 'Nenhum contrato configurado ainda. Clique em "Configurar contrato" para definir os documentos mensais.'
                        : activeContractsWithoutComp.length > 0
                          ? `Há ${activeContractsWithoutComp.length} contrato(s) ativo(s) sem competência aberta para ${formatCompetenciaLabel(ano, mes).short}. Clique em "Abrir mês".`
                          : 'Nenhuma competência encontrada com os filtros atuais.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredCompetencias.map((comp) => {
                    const docs = comp.documentos || [];
                    const summary = computeCompetenciaSummary(docs);
                    const meta = COMPETENCIA_STATUS_META[comp.status];
                    return (
                      <TableRow
                        key={comp.id}
                        className="cursor-pointer hover:bg-accent/50"
                        onClick={() => navigate(`/imr-documentacao/${comp.id}`)}
                      >
                        <TableCell>
                          <div className="font-semibold text-foreground">
                            Contrato {comp.contrato?.contrato_numero || '-'}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {comp.contrato?.fornecedor_nome}
                            {comp.contrato?.fornecedor_cnpj ? ` · ${formatCnpj(comp.contrato.fornecedor_cnpj)}` : ''}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{formatIsoDateBr(comp.prazo_entrega)}</TableCell>
                        <TableCell className="font-mono text-xs">
                          {summary.enviados}/{summary.total} arquivo(s)
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          <span className="font-semibold text-foreground">{summary.aprovados}/{summary.total}</span>
                          {summary.rejeitados > 0 && (
                            <span className="ml-1.5 text-destructive">({summary.rejeitados} ajuste)</span>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          <div>{comp.suap_processo_numero || (comp.suap_processo_id ? `#${comp.suap_processo_id}` : '-')}</div>
                          {summary.anexaveisSuap > 0 && (
                            <div className="text-[11px] text-muted-foreground">
                              SUAP: {summary.anexadosSuap}/{summary.anexaveisSuap}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                        </TableCell>
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setLinkDialogComp(comp)}
                              title="Link do portal do fornecedor"
                            >
                              <Link2 className="mr-1 h-3.5 w-3.5" />
                              Link
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => navigate(`/imr-documentacao/${comp.id}`)}
                            >
                              <ClipboardCheck className="mr-1 h-3.5 w-3.5" />
                              Conferir
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </DataTablePanel>
        </>
      ) : (
        <>
          <FilterPanel>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar contrato configurado..."
                className="pl-9"
              />
            </div>
          </FilterPanel>

          <DataTablePanel
            title="Contratos habilitados para coleta IMR"
            description="Cada contrato define o checklist mensal padrão e os metadados de upload no SUAP."
            mobile={
              <MobileCardList isEmpty={filteredContratos.length === 0} empty="Nenhum contrato configurado.">
                {filteredContratos.map((c) => {
                  const hasCompThisMonth = competencias.some((cp) => cp.imr_contrato_id === c.id);
                  return (
                    <MobileDataCard
                      key={c.id}
                      badges={<Badge variant={c.ativo ? 'success' : 'secondary'}>{c.ativo ? 'Ativo' : 'Inativo'}</Badge>}
                      title={`Contrato ${c.contrato_numero}`}
                      subtitle={c.fornecedor_nome}
                      value={`${(c.itens || []).length} itens`}
                      valueLabel="Checklist"
                      fields={[
                        { label: 'Preposto', value: c.preposto_email || c.preposto_nome || '-' },
                        { label: 'Vencimento', value: `Dia ${c.dia_vencimento_mensal}` },
                      ]}
                      footer={
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingContrato(c);
                              setConfigDialogOpen(true);
                            }}
                          >
                            <Pencil className="mr-1 h-3.5 w-3.5" />
                            Editar
                          </Button>
                          {!hasCompThisMonth && (
                            <Button type="button" size="sm" onClick={() => void handleOpenSingleCompetencia(c)}>
                              Abrir {formatCompetenciaLabel(ano, mes).short}
                            </Button>
                          )}
                        </div>
                      }
                    />
                  );
                })}
              </MobileCardList>
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Contrato / Fornecedor</TableHead>
                  <TableHead>Preposto</TableHead>
                  <TableHead>Checklist</TableHead>
                  <TableHead>Dia limite</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredContratos.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-28 text-center text-sm text-muted-foreground">
                      Nenhum contrato configurado ainda.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredContratos.map((c) => {
                    const compDoMes = competencias.find((cp) => cp.imr_contrato_id === c.id);
                    return (
                      <TableRow key={c.id}>
                        <TableCell>
                          <div className="font-semibold text-foreground">Contrato {c.contrato_numero}</div>
                          <div className="text-xs text-muted-foreground">
                            {c.fornecedor_nome}
                            {c.fornecedor_cnpj ? ` · ${formatCnpj(c.fornecedor_cnpj)}` : ''}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div>{c.preposto_nome || '-'}</div>
                          <div className="text-muted-foreground">{c.preposto_email || ''}</div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{(c.itens || []).length} documento(s)</TableCell>
                        <TableCell className="font-mono text-xs">Dia {c.dia_vencimento_mensal}</TableCell>
                        <TableCell>
                          <Badge variant={c.ativo ? 'success' : 'secondary'}>{c.ativo ? 'Ativo' : 'Inativo'}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {compDoMes ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => navigate(`/imr-documentacao/${compDoMes.id}`)}
                              >
                                <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-success" />
                                Ver {formatCompetenciaLabel(ano, mes).short}
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => void handleOpenSingleCompetencia(c)}
                              >
                                <FileCheck2 className="mr-1 h-3.5 w-3.5" />
                                Abrir {formatCompetenciaLabel(ano, mes).short}
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              title="Editar configuração"
                              aria-label="Editar configuração"
                              onClick={() => {
                                setEditingContrato(c);
                                setConfigDialogOpen(true);
                              }}
                            >
                              <Settings2 className="h-4 w-4" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="text-destructive hover:text-destructive"
                              title="Excluir configuração"
                              aria-label="Excluir configuração"
                              onClick={() => void handleDeleteContrato(c)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </DataTablePanel>
        </>
      )}

      <ImrContratoConfigDialog
        open={configDialogOpen}
        onOpenChange={setConfigDialogOpen}
        campusUasg={userCampus.codigo}
        editingContrato={editingContrato}
        initialContratoApiId={initialContratoApiId}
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
