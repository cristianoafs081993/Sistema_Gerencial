import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { Fragment, useEffect, useMemo, useState } from 'react';

import { Plus, Pencil, Search, Filter, Calendar, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ChevronDown, Layers, X, Star, Download } from 'lucide-react';
import { toast } from 'sonner';
import { exportEmpenhosToExcel } from '@/lib/empenhosExport';
import { useData } from '@/contexts/DataContext';
import { Empenho, DIMENSOES, COMPONENTES_POR_DIMENSAO } from '@/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { EmpenhoDialog } from '@/components/modals/EmpenhoDialog';
import { PageHeader } from '@/components/design-system/PageHeader';
import { SegmentedControl } from '@/components/design-system/SegmentedControl';
import { FilterPanel } from '@/components/design-system/FilterPanel';
import { ActiveFilterChips, type ActiveFilterItem } from '@/components/design-system/ActiveFilterChips';
import { TablePagination } from '@/components/design-system/TablePagination';
import {
  MobileCardList,
  MobileDataCard,
  MobileSortControl,
  type MobileSortOption,
} from '@/components/design-system/ResponsiveDataView';

import { formatCurrency, formatarDocumento } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { getRapReferenceYear, isRapReinscrito } from '@/utils/rapMetrics';
import { useAuth } from '@/contexts/AuthContext';
import { useUserFavorites } from '@/services/userFavorites';
import { useQuery } from '@tanstack/react-query';
import { useEmpenhoAnulado } from '@/hooks/useEmpenhoAnulado';
import { getAuthUserMatricula, permissionMatchesAuthUser } from '@/lib/terceirizadoIdentity';
import { requisicoesCompraService } from '@/services/requisicoesCompra';
import { filterEmpenhos, getRapBase, getRapLiquidado, getRapSaldo } from './empenhosFilters';


const statusColors: Record<string, string> = {
  pendente: 'bg-status-warning/20 text-status-warning border-status-warning/30',
  liquidado: 'bg-action-primary/20 text-action-primary border-action-primary/30',
  pago: 'bg-status-success/20 text-status-success border-status-success/30',
  cancelado: 'bg-status-error/20 text-status-error border-status-error/30',
};

const statusLabels: Record<string, string> = {
  pendente: 'Pendente',
  liquidado: 'Liquidado',
  pago: 'Pago',
  cancelado: 'Cancelado',
};

export default function Empenhos() {
  const { isSuperAdmin, user = null, userGroups = [] } = useAuth();
  const { empenhos, atividades, isLoading, addEmpenho, updateEmpenho, deleteEmpenho, refreshData } = useData();
  const isTerceirizado = userGroups.some((group) => group.slug === 'terceirizado');
  const userMatricula = getAuthUserMatricula(user);
  const userIdentity = useMemo(
    () => ({
      id: user?.id,
      email: user?.email,
      user_metadata: { matricula: userMatricula },
    }),
    [user?.email, user?.id, userMatricula],
  );

  const { data: permissions = [], isLoading: isLoadingPermissions } = useQuery({
    queryKey: ['terceirizado-permissions'],
    queryFn: () => requisicoesCompraService.listPermissions(),
    enabled: isTerceirizado && !isSuperAdmin,
  });

  const allowedEmpenhos = useMemo(() => {
    if (!isTerceirizado || isSuperAdmin) return empenhos;

    const userPerms = permissions.filter(
      (p) => permissionMatchesAuthUser(p, userIdentity) && p.empenhoId,
    );
    const allowedEmpenhoIds = new Set(userPerms.map((p) => p.empenhoId));

    return empenhos.filter((e) => allowedEmpenhoIds.has(e.id));
  }, [empenhos, permissions, isTerceirizado, isSuperAdmin, userIdentity]);

  const isEmpenhosLoading = isLoading || (isTerceirizado && !isSuperAdmin && isLoadingPermissions);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('pendente');
  const [filterDimensao, setFilterDimensao] = useState('all');

  // Novos Filtros
  const [filterComponente, setFilterComponente] = useState('all');
  const [filterOrigem, setFilterOrigem] = useState('all');
  const [filterPlanoInterno, setFilterPlanoInterno] = useState('all');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [activeTab, setActiveTab] = useState('execucao');
  const [favoritesFilter, setFavoritesFilter] = useState<'all' | 'favorites'>('all');
  const { favoriteIdsByType, isFavorite, toggleFavorite, isPending: isFavoritePending } = useUserFavorites();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedEmpenho, setSelectedEmpenho] = useState<Empenho | null>(null);

  // Extrair opções únicas para filtros
  const componentesUnicos = Array.from(new Set(allowedEmpenhos.map(e => e.componenteFuncional?.trim()).filter(Boolean))).sort();
  const origensUnicas = Array.from(new Set(allowedEmpenhos.map(e => e.origemRecurso?.trim()).filter(Boolean))).sort();
  const planosUnicos = Array.from(new Set(allowedEmpenhos.map(e => e.planoInterno?.trim()).filter(Boolean))).sort();
  const filteredEmpenhos = useMemo(
    () => {
      const baseEmpenhos = favoritesFilter === 'favorites'
        ? allowedEmpenhos.filter((empenho) => favoriteIdsByType.empenho.has(empenho.id))
        : allowedEmpenhos;

      return filterEmpenhos(baseEmpenhos, {
        searchTerm,
        filterStatus,
        filterDimensao,
        filterComponente,
        filterOrigem,
        filterPlanoInterno,
        dataInicio,
        dataFim,
      });
    },
    [
      allowedEmpenhos,
      favoriteIdsByType,
      favoritesFilter,
      searchTerm,
      filterStatus,
      filterDimensao,
      filterComponente,
      filterOrigem,
      filterPlanoInterno,
      dataInicio,
      dataFim,
    ],
  );

  const handleOpenDialog = (empenho?: Empenho) => {
    setSelectedEmpenho(empenho || null);
    setIsDialogOpen(true);
  };

  const handleSaveEmpenho = (id: string, data: Partial<Empenho>) => {
    updateEmpenho(id, data);
    setIsDialogOpen(false);
  };

  const handleClearAllFilters = () => {

    setSearchTerm('');
    setFilterStatus('all');
    setFilterDimensao('all');
    setFilterComponente('all');
    setFilterOrigem('all');
    setFilterPlanoInterno('all');
    setDataInicio('');
    setDataFim('');
    setFavoritesFilter('all');
  };

  const activeFilterList = useMemo<ActiveFilterItem[]>(() => {
    const list: ActiveFilterItem[] = [];

    if (searchTerm.trim()) {
      list.push({
        id: 'search',
        label: 'Busca',
        value: `"${searchTerm.trim()}"`,
        onRemove: () => setSearchTerm(''),
      });
    }

    if (filterDimensao !== 'all') {
      const dimName = DIMENSOES.find((d) => d.codigo === filterDimensao)?.nome || filterDimensao;
      list.push({
        id: 'dimensao',
        label: 'Dimensão',
        value: dimName,
        onRemove: () => setFilterDimensao('all'),
      });
    }

    if (filterStatus !== 'all') {
      list.push({
        id: 'status',
        label: 'Status',
        value: statusLabels[filterStatus] || filterStatus,
        onRemove: () => setFilterStatus('all'),
      });
    }

    if (favoritesFilter === 'favorites') {
      list.push({
        id: 'favorites',
        label: 'Filtro',
        value: 'Apenas Favoritos',
        onRemove: () => setFavoritesFilter('all'),
      });
    }

    if (filterComponente !== 'all') {
      list.push({
        id: 'componente',
        label: 'Componente',
        value: filterComponente,
        onRemove: () => setFilterComponente('all'),
      });
    }

    if (filterOrigem !== 'all') {
      list.push({
        id: 'origem',
        label: 'Origem',
        value: filterOrigem,
        onRemove: () => setFilterOrigem('all'),
      });
    }

    if (filterPlanoInterno !== 'all') {
      list.push({
        id: 'pi',
        label: 'Plano Interno',
        value: filterPlanoInterno,
        onRemove: () => setFilterPlanoInterno('all'),
      });
    }

    if (dataInicio || dataFim) {
      list.push({
        id: 'periodo',
        label: 'Período',
        value: `${dataInicio || 'Início'} até ${dataFim || 'Fim'}`,
        onRemove: () => {
          setDataInicio('');
          setDataFim('');
        },
      });
    }

    return list;
  }, [
    searchTerm,
    filterDimensao,
    filterStatus,
    favoritesFilter,
    filterComponente,
    filterOrigem,
    filterPlanoInterno,
    dataInicio,
    dataFim,
  ]);

  const currentYear = new Date().getFullYear();
  const empenhosExecucao = filteredEmpenhos.filter(
    (e) => e.tipo === 'exercicio' || (!e.tipo && e.numero.includes(String(currentYear))),
  );
  const empenhosRestos = filteredEmpenhos.filter(
    (e) => e.tipo === 'rap' || (!e.tipo && !e.numero.includes(String(currentYear))),
  );

  return (
    <div className="space-y-space-6 pb-space-10">
      <div hidden={isDialogOpen} className="space-y-6">
      <PageHeader
        compact
        title="Empenhos"
        toolbar={
          <SegmentedControl
            aria-label="Tipo de empenho"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'execucao', label: `Execução ${currentYear}`, count: empenhosExecucao.length },
              { value: 'restos', label: 'Restos a Pagar', count: empenhosRestos.length },
            ]}
          />
        }
        className="mb-0"
      />
      <FilterPanel>
        <CardContent className="p-0">
          {/* Linha 1: Busca e Filtros Básicos */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap gap-2 sm:gap-4">

            <div className="relative flex-1 sm:min-w-[220px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                aria-label="Buscar empenhos"
                placeholder="Buscar por NE, favorecido, processo ou PI..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-10 text-sm input-system"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:contents">
              <div className="min-w-0 sm:w-[150px]">
                <Select value={filterDimensao} onValueChange={setFilterDimensao}>
                  <SelectTrigger className="input-system h-10" aria-label="Dimensão">
                    <SelectValue placeholder="Dimensão" />
                  </SelectTrigger>
                  <SelectContent className="rounded-sm">
                    <SelectItem value="all">Todas dimensões</SelectItem>
                    {DIMENSOES.map((d) => (
                      <SelectItem key={d.codigo} value={d.codigo}>
                        {d.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 sm:w-[150px]">
                <Select value={filterStatus} onValueChange={setFilterStatus}>
                  <SelectTrigger className="input-system h-10" aria-label="Status">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent className="rounded-sm">
                    <SelectItem value="all">Todos status</SelectItem>
                    <SelectItem value="pendente">Pendente</SelectItem>
                    {activeTab !== 'restos' && <SelectItem value="liquidado">Liquidado</SelectItem>}
                    <SelectItem value="pago">Pago</SelectItem>
                    <SelectItem value="cancelado">Cancelado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="inline-flex h-10 min-w-0 overflow-hidden rounded-lg border border-border bg-card">
                <Button
                  type="button"
                  variant={favoritesFilter === 'all' ? 'default' : 'ghost'}
                  className="h-10 flex-1 rounded-none px-2 sm:px-4 text-xs font-semibold"
                  onClick={() => setFavoritesFilter('all')}
                >
                  Todos
                </Button>
                <Button
                  type="button"
                  variant={favoritesFilter === 'favorites' ? 'default' : 'ghost'}
                  className="h-10 flex-1 gap-1 rounded-none px-2 sm:px-4 text-xs font-semibold"
                  onClick={() => setFavoritesFilter('favorites')}
                >
                  <Star className="h-3.5 w-3.5" />
                  Favoritos
                </Button>
              </div>
              <Button
                variant={showAdvancedFilters ? "secondary" : "outline"}
                onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
                className="gap-2 h-10"
                aria-expanded={showAdvancedFilters}
              >
                <Filter className="w-4 h-4" />
                Mais filtros
              </Button>
            </div>
          </div>

          {/* Linha 2: Filtros Avançados (Colapsável) */}
          {showAdvancedFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 p-3 md:p-4 mt-3 md:mt-4 bg-muted rounded-lg border border-border">
              <div className="space-y-1">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Componente Funcional</label>
                <Select value={filterComponente} onValueChange={setFilterComponente}>
                  <SelectTrigger className="input-system">
                    <SelectValue placeholder="Selecione..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    {componentesUnicos.map(comp => (
                      <SelectItem key={comp} value={comp}>{comp}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Origem de Recurso</label>
                <Select value={filterOrigem} onValueChange={setFilterOrigem}>
                  <SelectTrigger className="input-system">
                    <SelectValue placeholder="Selecione..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas</SelectItem>
                    {origensUnicas.map(origem => (
                      <SelectItem key={origem} value={origem}>{origem}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Plano Interno</label>
                <Select value={filterPlanoInterno} onValueChange={setFilterPlanoInterno}>
                  <SelectTrigger className="input-system">
                    <SelectValue placeholder="Selecione..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    {planosUnicos.map(plano => (
                      <SelectItem key={plano} value={plano}>{plano}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Período (Início)</label>
                <Input
                  type="date"
                  value={dataInicio}
                  onChange={(e) => setDataInicio(e.target.value)}
                  className="input-system h-10"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Período (Fim)</label>
                <div className="flex gap-2">
                  <Input
                    type="date"
                    value={dataFim}
                    onChange={(e) => setDataFim(e.target.value)}
                    className="input-system h-10"
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Limpar Filtros"
                    onClick={() => {
                      setFilterDimensao('all');
                      setFilterStatus('all');
                      setFilterComponente('all');
                      setFilterOrigem('all');
                      setFilterPlanoInterno('all');
                      setDataInicio('');
                      setDataFim('');
                      setSearchTerm('');
                      setFavoritesFilter('all');
                    }}
                    className="h-10 w-10 hover:bg-destructive/10 hover:text-destructive transition-colors"
                  >
                    <X className="w-4 h-4" />
                    <span className="sr-only">Limpar</span>
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Chips de Filtros Ativos (Eixo 04) */}
          <ActiveFilterChips
            filters={activeFilterList}
            onClearAll={activeFilterList.length > 0 ? handleClearAllFilters : undefined}
            filteredCount={filteredEmpenhos.length}
            totalCount={allowedEmpenhos.length}
          />
        </CardContent>
      </FilterPanel>


      <div>
        {/* Card Principal de Conteúdo */}
        {activeTab === 'execucao' ? (
          <EmpenhosTable
            empenhos={empenhosExecucao}
            type="execucao"
            handleOpenDialog={handleOpenDialog}
            isFavorite={isFavorite}
            toggleFavorite={toggleFavorite}
            isFavoritePending={isFavoritePending}
            isLoading={isEmpenhosLoading}
            isFirstTabActive={true}
            isTerceirizado={isTerceirizado && !isSuperAdmin}
          />
        ) : (
          <EmpenhosTable
            empenhos={empenhosRestos}
            type="restos"
            handleOpenDialog={handleOpenDialog}
            isFavorite={isFavorite}
            toggleFavorite={toggleFavorite}
            isFavoritePending={isFavoritePending}
            isLoading={isEmpenhosLoading}
            isFirstTabActive={false}
            isTerceirizado={isTerceirizado && !isSuperAdmin}
          />
        )}
      </div>

      </div>
      <EmpenhoDialog
        presentation="page"
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        empenho={selectedEmpenho}
        atividades={atividades}
        onSave={handleSaveEmpenho}
        readOnly={isTerceirizado && !isSuperAdmin}
      />
    </div>
  );
}

function EmpenhoRow({
  empenho,
  type,
  handleOpenDialog,
  isFavorite,
  toggleFavorite,
  isFavoritePending,
  rapReferenceYear,
  isChild = false
}: {
  empenho: Empenho;
  type: 'execucao' | 'restos';
  handleOpenDialog: (e: Empenho) => void;
  isFavorite: (entityType: 'empenho', entityId: string) => boolean;
  toggleFavorite: (entityType: 'empenho', entityId: string) => Promise<unknown>;
  isFavoritePending?: boolean;
  rapReferenceYear: number;
  isChild?: boolean;
}) {
  const rapBase = type === 'restos' ? getRapBase(empenho, rapReferenceYear) : 0;
  const rapSaldoAtual = type === 'restos' ? getRapSaldo(empenho, rapReferenceYear) : 0;
  const rapBaseLabel = isRapReinscrito(empenho, rapReferenceYear) ? 'Reinscrito' : 'Inscrito';
  const favorite = isFavorite('empenho', empenho.id);
  const anulado = useEmpenhoAnulado(empenho, type === 'execucao');

  return (
    <TableRow
      className={`hover:bg-muted/60 transition-colors border-b border-border-default/50 cursor-pointer ${isChild ? 'bg-muted/30' : ''}`}
      onClick={() => handleOpenDialog(empenho)}
    >
      <TableCell className={`py-3 pl-3 pr-2 sm:pl-4 sm:pr-2.5 align-top ${isChild ? 'pl-8' : ''}`}>
        <div className="flex flex-col gap-1">
          <button
            type="button"
            className="w-fit font-mono text-sm font-semibold whitespace-nowrap text-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenDialog(empenho);
            }}
          >
            {empenho.numero}
          </button>
          {empenho.processo && (
            <span className="text-xs text-muted-foreground whitespace-nowrap" title="Processo">
              {empenho.processo}
            </span>
          )}
        </div>
      </TableCell>
      <TableCell className="py-3 px-2 sm:px-2.5 align-top">
        <div className="flex flex-col">
          <span className="text-sm font-medium line-clamp-2" title={empenho.favorecidoNome}>{empenho.favorecidoNome || '-'}</span>
          <span className="text-xs text-muted-foreground">
            {formatarDocumento(empenho.favorecidoDocumento || '')}
          </span>
        </div>
      </TableCell>
      <TableCell className="py-3 px-2 sm:px-2.5 align-top">
        <div className="flex flex-col gap-1">
          <span className="text-sm line-clamp-2" title={empenho.descricao}>{empenho.descricao || '-'}</span>
          {type === 'execucao' && (empenho.origemRecurso || empenho.planoInterno) && (
            <span
              className="text-xs text-muted-foreground truncate"
              title={[empenho.origemRecurso, empenho.planoInterno].filter(Boolean).join(' • ')}
            >
              {[empenho.origemRecurso, empenho.planoInterno].filter(Boolean).join(' • ')}
            </span>
          )}
        </div>
      </TableCell>
      <TableCell className="py-3 px-2 sm:px-2.5 text-right align-top whitespace-nowrap font-data text-sm">
        {formatCurrency(type === 'restos' ? rapBase : anulado?.valorOriginal ?? empenho.valor)}
        {anulado && (
          <span className="block font-sans text-xs text-muted-foreground">Anulado em {anulado.dataAnulacao}</span>
        )}
      </TableCell>
      <TableCell className="py-3 px-2 sm:px-2.5 text-right align-top whitespace-nowrap">
        {(() => {
          if (type === 'restos') {
            return (
              <span className={`font-semibold text-sm ${rapSaldoAtual > 0 ? 'text-status-warning' : 'text-muted-foreground'}`}>
                {formatCurrency(rapSaldoAtual)}
              </span>
            );
          }
          const saldo = empenho.valor - (empenho.valorLiquidado || 0);
          return (
            <span className={`font-semibold text-sm ${saldo > 0 ? 'text-status-success' : saldo < 0 ? 'text-status-error' : 'text-muted-foreground'}`}>
              {formatCurrency(saldo)}
            </span>
          );
        })()}
      </TableCell>

      <TableCell className="py-3 px-1 sm:px-1.5 align-top whitespace-nowrap w-[48px] min-w-[44px]">
        <div className="flex items-center justify-center">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={favorite ? `Remover empenho ${empenho.numero} dos favoritos` : `Favoritar empenho ${empenho.numero}`}
                className={`h-8 w-8 ${favorite ? 'text-amber-500 hover:text-amber-600' : 'text-muted-foreground hover:text-amber-500'} hover:bg-amber-50`}
                disabled={isFavoritePending}
                onClick={(e) => {
                  e.stopPropagation();
                  void toggleFavorite('empenho', empenho.id);
                }}
              >
                <Star className={`h-4 w-4 ${favorite ? 'fill-current' : ''}`} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{favorite ? 'Remover dos favoritos' : 'Favoritar empenho'}</TooltipContent>
          </Tooltip>
        </div>
      </TableCell>
    </TableRow>
  );
}

function EmpenhoCard({
  empenho,
  type,
  handleOpenDialog,
  isFavorite,
  toggleFavorite,
  isFavoritePending,
  rapReferenceYear,
  isChild = false,
}: {
  empenho: Empenho;
  type: 'execucao' | 'restos';
  handleOpenDialog: (e: Empenho) => void;
  isFavorite: (entityType: 'empenho', entityId: string) => boolean;
  toggleFavorite: (entityType: 'empenho', entityId: string) => Promise<unknown>;
  isFavoritePending?: boolean;
  rapReferenceYear: number;
  isChild?: boolean;
}) {
  const favorite = isFavorite('empenho', empenho.id);
  const anulado = useEmpenhoAnulado(empenho, type === 'execucao');
  const valorPrincipal = type === 'restos' ? getRapBase(empenho, rapReferenceYear) : anulado?.valorOriginal ?? empenho.valor;
  const saldo = type === 'restos'
    ? getRapSaldo(empenho, rapReferenceYear)
    : empenho.valor - (empenho.valorLiquidado || 0);
  const saldoClass = type === 'restos'
    ? (saldo > 0 ? 'text-status-warning' : 'text-muted-foreground')
    : (saldo > 0 ? 'text-status-success' : saldo < 0 ? 'text-status-error' : 'text-muted-foreground');
  const dataEmpenho = empenho.dataEmpenho instanceof Date && !Number.isNaN(empenho.dataEmpenho.getTime())
    ? format(empenho.dataEmpenho, 'dd/MM/yyyy')
    : undefined;
  const orcamento = [empenho.origemRecurso, empenho.planoInterno].filter(Boolean).join(' • ');

  return (
    <MobileDataCard
      className={isChild ? 'ml-3 bg-muted/30' : undefined}
      onClick={() => handleOpenDialog(empenho)}
      ariaLabel={`Abrir empenho ${empenho.numero}`}
      eyebrow={dataEmpenho}
      badges={
        <Badge variant="outline" className={`h-5 px-1.5 text-[10px] font-semibold ${statusColors[empenho.status] || ''}`}>
          {statusLabels[empenho.status] || empenho.status}
        </Badge>
      }
      actions={
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={favorite ? `Remover empenho ${empenho.numero} dos favoritos` : `Favoritar empenho ${empenho.numero}`}
          className={`h-9 w-9 ${favorite ? 'text-amber-500' : 'text-muted-foreground'}`}
          disabled={isFavoritePending}
          onClick={() => void toggleFavorite('empenho', empenho.id)}
        >
          <Star className={`h-4 w-4 ${favorite ? 'fill-current' : ''}`} />
        </Button>
      }
      title={<span className="font-mono text-primary">{empenho.numero}</span>}
      subtitle={empenho.favorecidoNome || '-'}
      valueLabel={type === 'execucao' ? 'Empenhado' : 'Inscrito'}
      value={formatCurrency(valorPrincipal)}
      description={empenho.descricao || undefined}
      fields={[
        {
          label: type === 'execucao' ? 'A liquidar' : 'Saldo atual',
          value: <span className={`font-semibold ${saldoClass}`}>{formatCurrency(saldo)}</span>,
        },
        { label: 'Anulado em', value: anulado?.dataAnulacao },
        { label: 'CNPJ/CPF', value: empenho.favorecidoDocumento ? formatarDocumento(empenho.favorecidoDocumento) : undefined },
        { label: 'Processo', value: empenho.processo || undefined, full: true },
        type === 'execucao' ? { label: 'PTRES • PI', value: orcamento || undefined, full: true } : { label: 'PTRES • PI', value: undefined },
      ]}
    />
  );
}

function EmpenhosTable({
  empenhos,
  type,
  handleOpenDialog,
  isFavorite,
  toggleFavorite,
  isFavoritePending,
  isLoading,
  isFirstTabActive = true,
  isTerceirizado = false,
}: {
  empenhos: Empenho[];
  type: 'execucao' | 'restos';
  handleOpenDialog: (e: Empenho) => void;
  isFavorite: (entityType: 'empenho', entityId: string) => boolean;
  toggleFavorite: (entityType: 'empenho', entityId: string) => Promise<unknown>;
  isFavoritePending?: boolean;
  isLoading?: boolean;
  isFirstTabActive?: boolean;
  isTerceirizado?: boolean;
}) {
  const [sortKey, setSortKey] = useState<string>('numero');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const [groupBy, setGroupBy] = useState<'none' | 'favorecido'>('none');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const rapReferenceYear = useMemo(() => getRapReferenceYear(empenhos), [empenhos]);

  // Exporta todos os registros ja filtrados da aba (independe de paginacao/agrupamento)
  const handleExportExcel = () => {
    try {
      const total = exportEmpenhosToExcel(empenhos, type);
      toast.success(`${total} empenho(s) exportado(s) para Excel.`);
    } catch (error) {
      console.error('Erro ao exportar empenhos:', error);
      toast.error('Não foi possível exportar os empenhos.');
    }
  };

  const toggleGroup = (name: string) => {
    setExpandedGroups(prev => ({ ...prev, [name]: !prev[name] }));
  };

  const processData = useMemo(() => {
    if (groupBy === 'none') {
      return empenhos.map(e => ({ isGroup: false as const, item: e }));
    }

    const groups = new Map<string, Empenho[]>();
    empenhos.forEach(e => {
      const key = e.favorecidoNome || 'Não informado';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(e);
    });

    return Array.from(groups.entries()).map(([name, items]) => ({
      isGroup: true as const,
      name,
      items,
      valorTotal: items.reduce((acc, e) => acc + (type === 'restos' ? getRapBase(e, rapReferenceYear) : e.valor), 0),
      saldoTotal: items.reduce((acc, e) => acc + (type === 'restos' ? getRapSaldo(e, rapReferenceYear) : (e.valor - (e.valorLiquidado || 0))), 0),
      pagoTotal: items.reduce((acc, e) => acc + (type === 'restos' ? getRapLiquidado(e) : (e.valorPago || 0)), 0),
      liquidadoTotal: items.reduce((acc, e) => acc + (type === 'restos' ? getRapLiquidado(e) : (e.valorLiquidado || 0)), 0),
    }));
  }, [empenhos, groupBy, rapReferenceYear, type]);

  const sortedData = useMemo(() => {
    const sorted = [...processData].sort((a, b) => {
      let valA: number | string = 0;
      let valB: number | string = 0;

      if (a.isGroup && b.isGroup) {
        switch (sortKey) {
          case 'favorecido': valA = a.name; valB = b.name; break;
          case 'valor': valA = a.valorTotal; valB = b.valorTotal; break;
          case 'saldo': valA = a.saldoTotal; valB = b.saldoTotal; break;
          case 'pago': valA = a.pagoTotal; valB = b.pagoTotal; break;
          default: valA = a.name; valB = b.name; break;
        }
      } else {
        const itemA = (a as { isGroup: false; item: Empenho }).item;
        const itemB = (b as { isGroup: false; item: Empenho }).item;
        switch (sortKey) {
          case 'numero': valA = itemA.numero; valB = itemB.numero; break;
          case 'favorecido': valA = itemA.favorecidoNome || ''; valB = itemB.favorecidoNome || ''; break;
          case 'valor':
            valA = type === 'restos' ? getRapBase(itemA, rapReferenceYear) : itemA.valor;
            valB = type === 'restos' ? getRapBase(itemB, rapReferenceYear) : itemB.valor;
            break;
          case 'saldo':
            valA = type === 'restos' ? getRapSaldo(itemA, rapReferenceYear) : (itemA.valor - (itemA.valorLiquidado || 0));
            valB = type === 'restos' ? getRapSaldo(itemB, rapReferenceYear) : (itemB.valor - (itemB.valorLiquidado || 0));
            break;
          case 'pago':
            valA = type === 'restos' ? getRapLiquidado(itemA) : (itemA.valorPago || 0);
            valB = type === 'restos' ? getRapLiquidado(itemB) : (itemB.valorPago || 0);
            break;
          default: valA = itemA.numero; valB = itemB.numero;
        }
      }

      if (typeof valA === 'string') {
        return sortDir === 'asc' ? valA.localeCompare(valB as string) : (valB as string).localeCompare(valA);
      }
      return sortDir === 'asc' ? (valA as number) - (valB as number) : (valB as number) - (valA as number);
    });
    return sorted;
  }, [processData, rapReferenceYear, sortKey, sortDir, type]);

  const totalRecords = sortedData.length;
  const totalPages = Math.ceil(totalRecords / perPage);
  const safePage = Math.min(page, Math.max(1, totalPages));
  const paginatedData = sortedData.slice((safePage - 1) * perPage, safePage * perPage);

  useEffect(() => {
    setPage(1);
  }, [empenhos.length, perPage, groupBy]);

  const mobileSortOptions: MobileSortOption[] = [
    { value: 'numero', label: 'Número' },
    { value: 'favorecido', label: 'Favorecido' },
    { value: 'valor', label: type === 'execucao' ? 'Empenhado' : 'Inscrito' },
    { value: 'saldo', label: type === 'execucao' ? 'A liquidar' : 'Saldo atual' },
  ];

  const emptyState = isTerceirizado ? (
    <div className="flex flex-col items-center justify-center gap-1.5 py-4 not-italic">
      <span className="font-semibold text-text-primary text-sm">Nenhum empenho atribuído</span>
      <span className="text-xs text-muted-foreground max-w-md">
        Você não possui empenhos vinculados ao seu usuário no momento. Solicite ao fiscal ou gestor do contrato a vinculação das Notas de Empenho em Cadastro de Terceirizados.
      </span>
    </div>
  ) : (
    'Nenhum empenho encontrado.'
  );

  const pagination = (
    <TablePagination
      page={safePage}
      totalPages={totalPages}
      onPageChange={setPage}
      totalItems={totalRecords}
      pageSize={perPage}
      onPageSizeChange={(value) => {
        setPerPage(value);
        setPage(1);
      }}
    />
  );

  const mobileList = (
    <div className="space-y-3">
      <MobileSortControl
        options={mobileSortOptions}
        value={sortKey}
        direction={sortDir}
        onValueChange={(key) => {
          setSortKey(key);
          setPage(1);
        }}
        onDirectionChange={(direction) => {
          setSortDir(direction);
          setPage(1);
        }}
      />
      <MobileCardList isLoading={isLoading} isEmpty={paginatedData.length === 0} empty={emptyState}>
        {paginatedData.map((row, idx) => {
          if (row.isGroup) {
            const isExpanded = expandedGroups[row.name];
            const saldoClass = type === 'restos'
              ? (row.saldoTotal > 0 ? 'text-status-warning' : 'text-muted-foreground')
              : (row.saldoTotal > 0 ? 'text-status-success' : row.saldoTotal < 0 ? 'text-status-error' : 'text-muted-foreground');
            return (
              <Fragment key={`group-${idx}`}>
                <MobileDataCard
                  className="bg-muted/50"
                  onClick={() => toggleGroup(row.name)}
                  ariaLabel={`${isExpanded ? 'Recolher' : 'Expandir'} empenhos de ${row.name}`}
                  eyebrow={
                    <span className="inline-flex items-center gap-1">
                      <ChevronRight className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                      {row.items.length} {row.items.length === 1 ? 'empenho' : 'empenhos'}
                    </span>
                  }
                  title={row.name}
                  valueLabel={type === 'execucao' ? 'Empenhado' : 'Inscrito'}
                  value={formatCurrency(row.valorTotal)}
                  fields={[
                    {
                      label: type === 'execucao' ? 'A liquidar' : 'Saldo atual',
                      value: <span className={`font-semibold ${saldoClass}`}>{formatCurrency(row.saldoTotal)}</span>,
                    },
                  ]}
                />
                {isExpanded && row.items.map((empenho) => (
                  <EmpenhoCard
                    key={empenho.id}
                    empenho={empenho}
                    type={type}
                    handleOpenDialog={handleOpenDialog}
                    isFavorite={isFavorite}
                    toggleFavorite={toggleFavorite}
                    isFavoritePending={isFavoritePending}
                    rapReferenceYear={rapReferenceYear}
                    isChild
                  />
                ))}
              </Fragment>
            );
          }
          const single = row as { isGroup: false; item: Empenho };
          return (
            <EmpenhoCard
              key={single.item.id}
              empenho={single.item}
              type={type}
              handleOpenDialog={handleOpenDialog}
              isFavorite={isFavorite}
              toggleFavorite={toggleFavorite}
              isFavoritePending={isFavoritePending}
              rapReferenceYear={rapReferenceYear}
            />
          );
        })}
      </MobileCardList>
    </div>
  );

  const SortHeader = ({ label, colKey, align = 'left', className = '' }: { label: string; colKey: string; align?: 'left' | 'right' | 'center'; className?: string }) => (
    <TableHead
      className={`h-11 px-2 sm:px-2.5 text-xs font-semibold cursor-pointer hover:bg-muted/80 transition-colors select-none ${align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : ''} ${className}`}
      aria-sort={sortKey === colKey ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button type="button" onClick={() => handleSort(colKey)} className={`inline-flex items-center gap-1 ${align === 'right' ? 'justify-end' : ''}`}>
        {label}
        {sortKey === colKey && (
          <span className="text-action-primary text-xs transition-transform duration-200">{sortDir === 'asc' ? '▲' : '▼'}</span>
        )}
      </button>
    </TableHead>
  );

  return (
    <DataTablePanel
      mobile={mobileList}
      footer={pagination}
      actions={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportExcel}
            disabled={isLoading || empenhos.length === 0}
            className="h-8 gap-2 btn-secondary"
            title="Exporta todos os empenhos desta aba, respeitando os filtros aplicados"
            aria-label="Exportar Excel"
          >
            <Download className="h-4 w-4" />
            <span className="hidden sm:inline">Exportar Excel</span>
            <span className="sm:hidden">Excel</span>
          </Button>
          <Button
            variant={groupBy === 'favorecido' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setGroupBy(g => g === 'none' ? 'favorecido' : 'none')}
            className="h-8 gap-2 btn-secondary"
          >
            <Layers className="h-4 w-4" />
            {groupBy === 'favorecido' ? 'Desagrupar' : (
              <>
                <span className="hidden sm:inline">Agrupar por Favorecido</span>
                <span className="sm:hidden">Agrupar</span>
              </>
            )}
          </Button>
        </div>
      }>
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent border-b border-border-default/50">
              <SortHeader label="Número" colKey="numero" className="w-[12%] pl-3 pr-2 sm:pl-4 sm:pr-2.5" />
              <SortHeader label="Favorecido" colKey="favorecido" className="w-[28%] px-2 sm:px-2.5" />
              <TableHead className="h-11 px-2 sm:px-2.5 text-xs font-semibold">Descrição</TableHead>
              <SortHeader label={type === 'execucao' ? 'Empenhado' : 'Inscrito / reinscrito'} colKey="valor" align="right" className="w-[13%] px-2 sm:px-2.5" />
              <SortHeader label={type === 'execucao' ? 'A liquidar' : 'Saldo atual'} colKey="saldo" align="right" className="w-[13%] px-2 sm:px-2.5" />
              <TableHead className="h-11 px-1 sm:px-1.5 text-center text-xs font-semibold w-[48px] min-w-[44px]">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell className="pl-3 pr-2 sm:pl-4 sm:pr-2.5"><Skeleton className="h-8 w-20" /></TableCell>
                  <TableCell className="px-2 sm:px-2.5"><Skeleton className="h-8 w-28" /></TableCell>
                  <TableCell className="px-2 sm:px-2.5"><Skeleton className="h-8 w-32" /></TableCell>
                  <TableCell className="px-2 sm:px-2.5"><Skeleton className="h-8 w-20 ml-auto" /></TableCell>
                  <TableCell className="px-2 sm:px-2.5"><Skeleton className="h-8 w-20 ml-auto" /></TableCell>
                  <TableCell className="px-1 sm:px-1.5"><Skeleton className="h-8 w-8 mx-auto" /></TableCell>
                </TableRow>
              ))
            ) : paginatedData.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center text-muted-foreground italic px-4">
                  {isTerceirizado ? (
                    <div className="flex flex-col items-center justify-center gap-1.5 py-4 not-italic">
                      <span className="font-semibold text-text-primary text-sm">Nenhum empenho atribuído</span>
                      <span className="text-xs text-muted-foreground max-w-md">
                        Você não possui empenhos vinculados ao seu usuário no momento. Solicite ao fiscal ou gestor do contrato a vinculação das Notas de Empenho em Cadastro de Terceirizados.
                      </span>
                    </div>
                  ) : (
                    'Nenhum empenho encontrado.'
                  )}
                </TableCell>
              </TableRow>
            ) : (
              paginatedData.map((row, idx) => {
                if (row.isGroup) {
                  const isExpanded = expandedGroups[row.name];
                  return (
                    <Fragment key={`group-${idx}`}>
                      <TableRow
                        className="bg-muted/50 hover:bg-muted/80 transition-colors cursor-pointer border-b border-border-default/50"
                        onClick={() => toggleGroup(row.name)}
                      >
                        <TableCell className="py-3 pl-3 pr-2 sm:pl-4 sm:pr-2.5 font-medium" colSpan={2}>
                          <div className="flex items-center gap-2">
                            <ChevronRight className={`h-4 w-4 text-slate-500 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                            <span>{row.name}</span>
                            <Badge variant="secondary" className="ml-2 bg-card text-xs">{row.items.length}</Badge>
                          </div>
                        </TableCell>
                        <TableCell className="py-3 px-2 sm:px-2.5 text-sm text-muted-foreground">
                          -
                        </TableCell>
                        <TableCell className="py-3 px-2 sm:px-2.5 text-right font-data text-sm whitespace-nowrap">{formatCurrency(row.valorTotal)}</TableCell>
                        <TableCell className="py-3 px-2 sm:px-2.5 text-right">
                          {(() => {
                            if (type === 'restos') {
                              return (
                                <span className={`font-bold text-sm ${row.saldoTotal > 0 ? 'text-status-warning' : 'text-muted-foreground'}`}>
                                  {formatCurrency(row.saldoTotal)}
                                </span>
                              );
                            }
                            return (
                              <span className={`font-bold text-sm ${row.saldoTotal > 0 ? 'text-status-success' : row.saldoTotal < 0 ? 'text-status-error' : 'text-muted-foreground'}`}>
                                {formatCurrency(row.saldoTotal)}
                              </span>
                            );
                          })()}
                        </TableCell>
                        <TableCell className="py-3 px-1 sm:px-1.5 text-center w-[48px] min-w-[44px]"></TableCell>
                      </TableRow>
                        {isExpanded && row.items.map(empenho => (
                          <EmpenhoRow
                            key={empenho.id}
                            empenho={empenho}
                            type={type}
                            handleOpenDialog={handleOpenDialog}
                            isFavorite={isFavorite}
                            toggleFavorite={toggleFavorite}
                            isFavoritePending={isFavoritePending}
                            rapReferenceYear={rapReferenceYear}
                            isChild
                          />
                        ))}
                      </Fragment>
                    );
                  } else {
                    const singleRow = row as { isGroup: false; item: Empenho };
                    return (
                      <EmpenhoRow
                        key={singleRow.item.id}
                        empenho={singleRow.item}
                        type={type}
                        handleOpenDialog={handleOpenDialog}
                        isFavorite={isFavorite}
                        toggleFavorite={toggleFavorite}
                        isFavoritePending={isFavoritePending}
                        rapReferenceYear={rapReferenceYear}
                      />
                    );
                  }
                })
              )}
            </TableBody>
          </Table>
    </DataTablePanel>
  );
}




