import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarPlus, ChevronRight, ExternalLink, ListChecks, Loader2, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';

import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { FilterPanel } from '@/components/design-system/FilterPanel';
import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { MobileCardList, MobileDataCard } from '@/components/design-system/ResponsiveDataView';
import { ImrChecklistModelosDialog } from '@/components/imr/ImrChecklistModelosDialog';
import { ImrContratoConfigDialog } from '@/components/imr/ImrContratoConfigDialog';
import { COMPETENCIA_STATUS_META } from '@/components/imr/imrStatusUi';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  formatCnpj,
  formatCompetenciaLabel,
  type ImrCompetencia,
  type ImrContrato,
} from '@/lib/imrDocumentacao';
import { imrDocumentacaoService } from '@/services/imrDocumentacaoService';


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
  const [search, setSearch] = useState('');

  const [competencias, setCompetencias] = useState<ImrCompetencia[]>([]);
  const [contratos, setContratos] = useState<ImrContrato[]>([]);
  const [loading, setLoading] = useState(true);
  const [openingBatch, setOpeningBatch] = useState(false);

  const [configDialogOpen, setConfigDialogOpen] = useState(false);
  const [modelosDialogOpen, setModelosDialogOpen] = useState(false);
  const [initialContratoApiId, setInitialContratoApiId] = useState<string | null>(null);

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
      setSearchParams({}, { replace: true });
      navigate(`/imr-documentacao/contrato/${existing.id}`);
      return;
    }

    setInitialContratoApiId(contratoApiId);
    setConfigDialogOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, contratos, loading, navigate, setSearchParams]);

  const competenciaPorContrato = useMemo(() => {
    const map = new Map<string, ImrCompetencia>();
    for (const comp of competencias) map.set(comp.imr_contrato_id, comp);
    return map;
  }, [competencias]);

  const filteredContratos = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contratos;
    return contratos.filter((c) =>
      [c.contrato_numero, c.fornecedor_nome, c.fornecedor_cnpj, c.objeto]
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
      toast.success(`${result.created.length} competência(s) aberta(s) para ${formatCompetenciaLabel(ano, mes).short}.`);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao abrir competências do mês.');
    } finally {
      setOpeningBatch(false);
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
              size="icon"
              className="shrink-0"
              aria-label="Modelos de checklist"
              title="Modelos de checklist"
              onClick={() => setModelosDialogOpen(true)}
            >
              <ListChecks className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              className="max-sm:px-3"
              aria-label="Configurar contrato"
              title="Configurar contrato"
              onClick={() => {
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

      <FilterPanel>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por contrato, fornecedor ou CNPJ..."
            className="pl-9"
            aria-label="Buscar contrato"
          />
        </div>
      </FilterPanel>

      <DataTablePanel
        title="Contratos na Documentação IMR"
        description={`Toque num contrato para ver os dados, as medições e o checklist. A coluna de medição mostra ${formatCompetenciaLabel(ano, mes).long}.`}
        mobile={
          <MobileCardList
            isEmpty={filteredContratos.length === 0}
            empty={contratos.length === 0 ? 'Nenhum contrato configurado ainda. Toque em "Contrato" para começar.' : 'Nenhum contrato encontrado.'}
          >
            {filteredContratos.map((c) => {
              const comp = competenciaPorContrato.get(c.id);
              const meta = comp ? COMPETENCIA_STATUS_META[comp.status] : null;
              return (
                <MobileDataCard
                  key={c.id}
                  badges={<Badge variant={c.ativo ? 'success' : 'secondary'}>{c.ativo ? 'Ativo' : 'Inativo'}</Badge>}
                  title={`Contrato ${c.contrato_numero}`}
                  subtitle={c.fornecedor_nome}
                  value={`${(c.itens || []).length} itens`}
                  valueLabel="Checklist"
                  fields={[
                    {
                      label: `Medição ${formatCompetenciaLabel(ano, mes).short}`,
                      value: meta ? <Badge variant={meta.variant}>{meta.label}</Badge> : 'Não aberta',
                      full: true,
                    },
                  ]}
                  ariaLabel={`Abrir contrato ${c.contrato_numero}`}
                  onClick={() => navigate(`/imr-documentacao/contrato/${c.id}`)}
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
              <TableHead>Checklist</TableHead>
              <TableHead>Medição {formatCompetenciaLabel(ano, mes).short}</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-8" aria-label="Abrir" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredContratos.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-28 text-center text-sm text-muted-foreground">
                  {contratos.length === 0
                    ? 'Nenhum contrato configurado ainda. Clique em "Configurar contrato" para começar.'
                    : 'Nenhum contrato encontrado.'}
                </TableCell>
              </TableRow>
            ) : (
              filteredContratos.map((c) => {
                const comp = competenciaPorContrato.get(c.id);
                const meta = comp ? COMPETENCIA_STATUS_META[comp.status] : null;
                return (
                  <TableRow
                    key={c.id}
                    className="cursor-pointer hover:bg-accent/50"
                    onClick={() => navigate(`/imr-documentacao/contrato/${c.id}`)}
                  >
                    <TableCell>
                      <div className="font-semibold text-foreground">Contrato {c.contrato_numero}</div>
                      <div className="text-xs text-muted-foreground">
                        {c.fornecedor_nome}
                        {c.fornecedor_cnpj ? ` · ${formatCnpj(c.fornecedor_cnpj)}` : ''}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{(c.itens || []).length} documento(s)</TableCell>
                    <TableCell>
                      {meta ? (
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">Não aberta</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={c.ativo ? 'success' : 'secondary'}>{c.ativo ? 'Ativo' : 'Inativo'}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <ChevronRight className="inline h-4 w-4 text-muted-foreground" aria-hidden />
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </DataTablePanel>

      <ImrChecklistModelosDialog
        open={modelosDialogOpen}
        onOpenChange={setModelosDialogOpen}
        campusUasg={userCampus.codigo}
      />

      <ImrContratoConfigDialog
        open={configDialogOpen}
        onOpenChange={setConfigDialogOpen}
        campusUasg={userCampus.codigo}
        editingContrato={null}
        initialContratoApiId={initialContratoApiId}
        onSaved={(saved) => {
          if (saved?.id) {
            navigate(`/imr-documentacao/contrato/${saved.id}`);
            return;
          }
          void loadData();
        }}
      />

    </div>
  );
}
