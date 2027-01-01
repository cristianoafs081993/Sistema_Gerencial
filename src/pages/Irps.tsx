import type { FormEvent, ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { HeaderSubtitle } from '@/components/HeaderParts';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { FilterPanel } from '@/components/design-system/FilterPanel';
import { PageHeader } from '@/components/design-system/PageHeader';
import { MobileCardList, MobileDataCard } from '@/components/design-system/ResponsiveDataView';
import { SegmentedControl } from '@/components/design-system/SegmentedControl';
import { TablePagination } from '@/components/design-system/TablePagination';
import { IrpDetalheSheet, type IrpDetalheTab } from '@/components/licitacoes/IrpDetalheSheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { formatDataCurta, formatMoeda, formatQuantidade } from '@/lib/atasSaldoView';
import { DEFAULT_IFRN_CAMPUS_UASG, IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import {
  BRASIL_UFS,
  diasParaConclusaoIrp,
  formatPrazoManifestacao,
  getIrpSituacaoTone,
  isIrpPrazoEncerrado,
  matchesIrpSearch,
  mesclarParticipacoes,
  normalizeIrpUasg,
  parseIrpCodigoManual,
  parseIrpKey,
  type IrpParticipacaoResumo,
  type IrpResumo,
  type IrpSituacao,
  type IrpSituacaoTone,
} from '@/lib/irpsCompras';
import { cn } from '@/lib/utils';
import { irpsComprasService } from '@/services/irpsCompras';

type IrpViewMode = 'ifrn' | 'participacoes' | 'abertas-brasil' | 'consulta-geral';
const TODO_IFRN = '__ifrn__';
const TODAS_UFS = '__todas_ufs__';
const TODAS_SITUACOES = '__todas__';
const TODOS_ANOS = '__todos__';

const situacaoBadgeClass: Record<IrpSituacaoTone, string> = {
  open: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700',
  ndc: 'border-warning/30 bg-warning/10 text-warning',
  finished: 'border-border bg-muted text-muted-foreground',
  unknown: 'border-border bg-muted/50 text-muted-foreground',
};

function campusNome(codigo: string | null | undefined) {
  return IFRN_CAMPUSES.find((campus) => campus.codigo === codigo)?.nome ?? null;
}

function FilterField({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <span className="font-ui text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">{label}</span>
      {children}
    </div>
  );
}

function SituacaoBadge({
  situacao,
  dataConclusaoEstimada,
}: {
  situacao: string | null;
  dataConclusaoEstimada?: string | null;
}) {
  const prazoEncerrado = isIrpPrazoEncerrado({
    situacao,
    dataConclusaoEstimada: dataConclusaoEstimada ?? null,
  });
  if (prazoEncerrado) {
    return (
      <Badge
        variant="outline"
        title="Situação no Compras.gov.br: Aberta (prazo de manifestação já vencido; aguardando finalização pelo órgão gerenciador)"
        className="whitespace-nowrap border-warning/40 bg-warning/10 text-[11px] font-semibold text-warning"
      >
        Prazo encerrado
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className={cn('whitespace-nowrap text-[11px] font-semibold', situacaoBadgeClass[getIrpSituacaoTone(situacao)])}>
      {situacao ?? 'Sem situação'}
    </Badge>
  );
}

function ParticipacaoManifestacoesResumo({ item }: { item: IrpParticipacaoResumo }) {
  if (item.totalManifestacoes === 0) {
    return (
      <div className="text-xs text-muted-foreground">
        Acompanhando · sem manifestação registrada
      </div>
    );
  }

  return (
    <div className="space-y-1 text-xs">
      <div className="font-medium text-text-primary tabular-nums">
        {item.itensManifestados || item.totalManifestacoes} item(ns)
        {item.quantidadeTotal > 0 ? ` · Qtd. ${formatQuantidade(item.quantidadeTotal)}` : ''}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {item.aceitas > 0 ? (
          <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-[10px] font-semibold text-emerald-700">
            {item.aceitas} aceita(s)
          </Badge>
        ) : null}
        {item.emAnalise > 0 ? (
          <Badge variant="outline" className="border-warning/30 bg-warning/10 text-[10px] font-semibold text-warning">
            {item.emAnalise} em análise
          </Badge>
        ) : null}
        {item.recusadas > 0 ? (
          <Badge variant="outline" className="border-destructive/30 bg-destructive/10 text-[10px] font-semibold text-destructive">
            {item.recusadas} recusada(s)
          </Badge>
        ) : null}
      </div>
    </div>
  );
}

export default function Irps() {
  const { userCampus, userOrg } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentYear = new Date().getUTCFullYear();
  const yearOptions = useMemo(() => [currentYear, currentYear - 1, currentYear - 2], [currentYear]);
  const defaultCampusUasg = userCampus?.codigo ?? DEFAULT_IFRN_CAMPUS_UASG;

  const [viewMode, setViewMode] = useState<IrpViewMode>('ifrn');
  const [campusIfrn, setCampusIfrn] = useState<string>(TODO_IFRN);
  const [campusParticipanteOverride, setCampusParticipanteOverride] = useState<string | null>(null);
  const campusParticipante = campusParticipanteOverride ?? defaultCampusUasg;
  const setCampusParticipante = (value: string) => setCampusParticipanteOverride(value);
  const [uf, setUf] = useState<string>(TODAS_UFS);
  const [incluirPrazoEncerrado, setIncluirPrazoEncerrado] = useState(false);
  const [uasgInput, setUasgInput] = useState('');
  const [situacao, setSituacao] = useState<string>(TODAS_SITUACOES);
  const [ano, setAno] = useState<string>(String(currentYear));
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  // Acompanhar IRP externa manualmente
  const [codigoExterno, setCodigoExterno] = useState('');
  const [codigoErro, setCodigoErro] = useState<string | null>(null);

  // Filtros avancados
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [tipoContratacao, setTipoContratacao] = useState('');
  const [contratacao, setContratacao] = useState('');
  const [dataAberturaDe, setDataAberturaDe] = useState('');
  const [dataAberturaAte, setDataAberturaAte] = useState('');
  const [dataConclusaoDe, setDataConclusaoDe] = useState('');
  const [dataConclusaoAte, setDataConclusaoAte] = useState('');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedIrp, setSelectedIrp] = useState<IrpResumo | null>(null);
  const [sheetOptions, setSheetOptions] = useState<{
    initialTab: IrpDetalheTab;
    initialUasgParticipante: string | null;
  }>({ initialTab: 'resumo', initialUasgParticipante: null });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Deep link vindo da Central de Notificacoes (/irps?irp=UASG-ANO-SEQ)
  const deepLinkIrpParam = searchParams.get('irp');
  useEffect(() => {
    const parsed = parseIrpKey(deepLinkIrpParam);
    if (!parsed) return;
    setSheetOptions({ initialTab: 'resumo', initialUasgParticipante: null });
    setSelectedIrp({
      key: `${parsed.uasgGerenciadora}-${parsed.anoIrp}-${parsed.sequencialIrp}`,
      uasgGerenciadora: parsed.uasgGerenciadora,
      nomeUasgGerenciadora: null,
      anoIrp: parsed.anoIrp,
      sequencialIrp: parsed.sequencialIrp,
      numeroIrp: `${parsed.sequencialIrp}/${parsed.anoIrp}`,
      quantidadeArtefatosDigitais: 0,
      artefatosDigitais: [],
      contratacao: null,
      tipoContratacao: null,
      titulo: null,
      valorEstimado: null,
      dataAbertura: null,
      dataConclusaoEstimada: null,
      dataFimValidadeAta: null,
      situacao: null,
    });
  }, [deepLinkIrpParam]);

  const handleViewChange = (next: IrpViewMode) => {
    setViewMode(next);
    setPage(1);
    if (next === 'abertas-brasil') {
      setSituacao('Aberta');
      setAno(TODOS_ANOS);
    } else if (next === 'ifrn' || next === 'participacoes') {
      setSituacao(TODAS_SITUACOES);
      setAno(String(currentYear));
      if (next === 'participacoes') setShowAdvanced(false);
    } else {
      setSituacao(TODAS_SITUACOES);
    }
  };

  const openIrpDetalhe = (
    irp: IrpResumo,
    options?: { initialTab?: IrpDetalheTab; initialUasgParticipante?: string | null },
  ) => {
    setSheetOptions({
      initialTab: options?.initialTab ?? 'resumo',
      initialUasgParticipante: options?.initialUasgParticipante ?? null,
    });
    setSelectedIrp(irp);
  };

  const isParticipacoes = viewMode === 'participacoes';
  const isTodoIfrn = viewMode === 'ifrn' && campusIfrn === TODO_IFRN;
  const uasgAtiva = viewMode === 'ifrn'
    ? (campusIfrn === TODO_IFRN ? undefined : campusIfrn)
    : (normalizeIrpUasg(uasgInput) ?? undefined);
  const ufEfetiva = !isParticipacoes && viewMode !== 'ifrn' && uf !== TODAS_UFS ? uf : undefined;
  const somenteNoPrazo = viewMode === 'abertas-brasil' && !incluirPrazoEncerrado;
  const isClientPaginated = isTodoIfrn || Boolean((ufEfetiva || somenteNoPrazo) && !uasgAtiva);
  const situacaoEfetiva: IrpSituacao | undefined = viewMode === 'abertas-brasil'
    ? 'Aberta'
    : (situacao === TODAS_SITUACOES ? undefined : (situacao as IrpSituacao));
  const anoEfetivo = ano === TODOS_ANOS ? undefined : Number(ano);

  const acompanhamentosQuery = useQuery({
    queryKey: ['irp-acompanhamentos', campusParticipante],
    queryFn: () => irpsComprasService.listAcompanhamentos(campusParticipante),
    staleTime: 2 * 60_000,
  });

  const acompanhamentos = acompanhamentosQuery.data ?? [];
  const acompanhadasKeys = useMemo(
    () => new Set(acompanhamentos.map((item) => item.key)),
    [acompanhamentos],
  );
  const acompanhadasSignature = useMemo(
    () => acompanhamentos.map((item) => item.key).sort().join(','),
    [acompanhamentos],
  );

  const queryParams = useMemo(() => ({
    escopoIfrn: isTodoIfrn,
    somenteNoPrazo,
    uasgGerenciadora: uasgAtiva,
    uf: ufEfetiva,
    anoIrp: anoEfetivo,
    situacao: situacaoEfetiva,
    tipoContratacao: tipoContratacao.trim() || undefined,
    contratacao: contratacao.trim() || undefined,
    dataInicioRecebimentoDe: dataAberturaDe || undefined,
    dataInicioRecebimentoAte: dataAberturaAte || undefined,
    dataConclusaoEstimadaDe: dataConclusaoDe || undefined,
    dataConclusaoEstimadaAte: dataConclusaoAte || undefined,
    pagina: isClientPaginated ? 1 : page,
    tamanhoPagina: isClientPaginated ? 100 : pageSize,
  }), [
    anoEfetivo,
    contratacao,
    dataAberturaAte,
    dataAberturaDe,
    dataConclusaoAte,
    dataConclusaoDe,
    isClientPaginated,
    isTodoIfrn,
    page,
    pageSize,
    situacaoEfetiva,
    somenteNoPrazo,
    tipoContratacao,
    uasgAtiva,
    ufEfetiva,
  ]);

  const irpsQuery = useQuery({
    queryKey: ['irps-compras-list', queryParams],
    queryFn: () => irpsComprasService.list(queryParams),
    enabled: !isParticipacoes,
    staleTime: 2 * 60_000,
    retry: 1,
  });

  const participacoesQuery = useQuery({
    queryKey: [
      'irps-compras-participacoes',
      campusParticipante,
      anoEfetivo ?? 'todos',
      situacaoEfetiva ?? 'todas',
      acompanhadasSignature,
    ],
    queryFn: () => irpsComprasService.listParticipacoes({
      uasgParticipante: campusParticipante,
      anoIrp: anoEfetivo,
      situacao: situacaoEfetiva,
      acompanhadas: acompanhamentos,
    }),
    enabled: isParticipacoes && !acompanhamentosQuery.isLoading,
    staleTime: 2 * 60_000,
    retry: 1,
  });

  // Varredura diaria: participacoes em IRPs de qualquer orgao do pais.
  const gravadasQuery = useQuery({
    queryKey: ['irps-participacoes-gravadas', campusParticipante, anoEfetivo ?? 'todos', situacaoEfetiva ?? 'todas'],
    queryFn: () => irpsComprasService.listParticipacoesGravadas({
      uasgParticipante: campusParticipante,
      anoIrp: anoEfetivo,
      situacao: situacaoEfetiva,
    }),
    enabled: isParticipacoes,
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const seguirMutation = useMutation({
    mutationFn: (input: {
      uasgGerenciadora: string;
      anoIrp: number;
      sequencialIrp: number;
      numeroIrp?: string | null;
      nomeUasgGerenciadora?: string | null;
      titulo?: string | null;
      situacao?: string | null;
      dataConclusaoEstimada?: string | null;
    }) => irpsComprasService.seguirIrp({
      campusUasg: campusParticipante,
      orgId: userOrg?.id ?? null,
      ...input,
    }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['irp-acompanhamentos', campusParticipante] });
      void queryClient.invalidateQueries({ queryKey: ['irps-compras-participacoes', campusParticipante] });
      toast.success('IRP adicionada ao acompanhamento.');
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'Não foi possível acompanhar esta IRP.');
    },
  });

  const deixarMutation = useMutation({
    mutationFn: (input: { uasgGerenciadora: string; anoIrp: number; sequencialIrp: number }) =>
      irpsComprasService.deixarDeSeguirIrp({
        campusUasg: campusParticipante,
        ...input,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['irp-acompanhamentos', campusParticipante] });
      void queryClient.invalidateQueries({ queryKey: ['irps-compras-participacoes', campusParticipante] });
      toast.success('IRP removida do acompanhamento.');
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'Não foi possível remover o acompanhamento.');
    },
  });

  const isMutatingAcompanhamento = seguirMutation.isPending || deixarMutation.isPending;

  const handleToggleAcompanhar = (irp: IrpResumo) => {
    if (acompanhadasKeys.has(irp.key)) {
      deixarMutation.mutate({
        uasgGerenciadora: irp.uasgGerenciadora,
        anoIrp: irp.anoIrp,
        sequencialIrp: irp.sequencialIrp,
      });
    } else {
      seguirMutation.mutate({
        uasgGerenciadora: irp.uasgGerenciadora,
        anoIrp: irp.anoIrp,
        sequencialIrp: irp.sequencialIrp,
        numeroIrp: irp.numeroIrp,
        nomeUasgGerenciadora: irp.nomeUasgGerenciadora,
        titulo: irp.titulo,
        situacao: irp.situacao,
        dataConclusaoEstimada: irp.dataConclusaoEstimada,
      });
    }
  };

  const handleSeguirPorCodigo = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseIrpCodigoManual(codigoExterno);
    if (!parsed) {
      setCodigoErro('Use o formato UASG-nº/ano, por exemplo 160455-73/2026.');
      return;
    }
    setCodigoErro(null);
    await seguirMutation.mutateAsync({
      uasgGerenciadora: parsed.uasgGerenciadora,
      anoIrp: parsed.anoIrp,
      sequencialIrp: parsed.sequencialIrp,
      numeroIrp: `${parsed.sequencialIrp}/${parsed.anoIrp}`,
    });
    setCodigoExterno('');
  };

  // Listagem geral (IFRN / Abertas / Consulta geral)
  const rawRows = irpsQuery.data?.resultado ?? [];
  const filteredRows = useMemo(
    () => rawRows.filter((row) => {
      if (somenteNoPrazo && isIrpPrazoEncerrado(row)) return false;
      return search ? matchesIrpSearch(row, search) : true;
    }),
    [rawRows, search, somenteNoPrazo],
  );
  const visibleRows = useMemo(() => {
    if (!isClientPaginated) return filteredRows;
    const start = (page - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, isClientPaginated, page, pageSize]);

  // Listagem de participacoes da UASG
  const rawParticipacoes = useMemo(
    () => mesclarParticipacoes(gravadasQuery.data?.resultado ?? [], participacoesQuery.data?.resultado ?? [], acompanhadasKeys),
    [acompanhadasKeys, gravadasQuery.data?.resultado, participacoesQuery.data?.resultado],
  );
  // As gravadas aparecem na hora; a consulta ao Compras.gov completa a lista quando responder.
  const participacoesCarregando = rawParticipacoes.length === 0
    && (participacoesQuery.isLoading || acompanhamentosQuery.isLoading || gravadasQuery.isLoading);
  const participacoesErro = rawParticipacoes.length === 0 ? participacoesQuery.error : null;
  const filteredParticipacoes = useMemo(
    () => (search ? rawParticipacoes.filter((row) => matchesIrpSearch(row.irp, search)) : rawParticipacoes),
    [rawParticipacoes, search],
  );
  const visibleParticipacoes = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredParticipacoes.slice(start, start + pageSize);
  }, [filteredParticipacoes, page, pageSize]);

  const totalItems = isParticipacoes
    ? filteredParticipacoes.length
    : isClientPaginated
      ? filteredRows.length
      : (search ? filteredRows.length : (irpsQuery.data?.totalRegistros ?? filteredRows.length));

  const totalPages = isParticipacoes
    ? Math.max(1, Math.ceil(filteredParticipacoes.length / pageSize))
    : isClientPaginated
      ? Math.max(1, Math.ceil(filteredRows.length / pageSize))
      : Math.max(1, search ? 1 : (irpsQuery.data?.totalPaginas ?? 1));

  const advancedCount = [
    tipoContratacao.trim(),
    contratacao.trim(),
    dataAberturaDe && dataAberturaAte ? '1' : '',
    dataConclusaoDe && dataConclusaoAte ? '1' : '',
  ].filter(Boolean).length;

  const activeFetching = isParticipacoes
    ? (participacoesQuery.isFetching || acompanhamentosQuery.isFetching || gravadasQuery.isFetching)
    : irpsQuery.isFetching;
  const warnings = isParticipacoes
    ? [
        ...(participacoesQuery.data?.warnings ?? []),
        ...(gravadasQuery.error ? ['Não foi possível ler as participações em IRPs de outros órgãos.'] : []),
        ...(participacoesQuery.error && !participacoesErro ? ['O Compras.gov não respondeu agora; a lista mostra a última verificação diária.'] : []),
      ]
    : (irpsQuery.data?.warnings ?? []);

  return (
    <div className="space-y-5 pb-10">
      <HeaderSubtitle>
        <span>Licitações / Intenções de Registro de Preços (IRP)</span>
      </HeaderSubtitle>

      <PageHeader
        compact
        toolbar={
          <SegmentedControl<IrpViewMode>
            aria-label="Escopo de consulta de IRPs"
            value={viewMode}
            onChange={handleViewChange}
            options={[
              { value: 'ifrn', label: 'IFRN' },
              { value: 'participacoes', label: 'Minhas participações' },
              { value: 'abertas-brasil', label: 'Abertas (Brasil)' },
              { value: 'consulta-geral', label: 'Consulta geral' },
            ]}
          />
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={activeFetching}
            onClick={() => {
              if (isParticipacoes) {
                void acompanhamentosQuery.refetch();
                void gravadasQuery.refetch();
                void participacoesQuery.refetch();
              } else {
                void irpsQuery.refetch();
              }
            }}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', activeFetching && 'animate-spin')} />
            Atualizar
          </Button>
        }
      />

      <FilterPanel title={null}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-12">
          <FilterField
            label="Buscar"
            className={cn(
              'md:col-span-2',
              isParticipacoes || viewMode === 'ifrn' ? 'xl:col-span-5' : 'xl:col-span-4',
            )}
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                className="pl-9 pr-8"
                placeholder="Objeto, nº da IRP, contratação ou órgão (na página atual)"
                aria-label="Buscar IRP por objeto, número ou órgão"
              />
              {searchInput ? (
                <button
                  type="button"
                  onClick={() => { setSearchInput(''); setSearch(''); setPage(1); }}
                  aria-label="Limpar busca"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </FilterField>

          {isParticipacoes ? (
            <FilterField label="UASG participante" className="xl:col-span-3">
              <Select value={campusParticipante} onValueChange={(value) => { setCampusParticipante(value); setPage(1); }}>
                <SelectTrigger aria-label="UASG participante"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {IFRN_CAMPUSES.map((item) => (
                    <SelectItem key={item.codigo} value={item.codigo}>{item.nome} ({item.codigo})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterField>
          ) : viewMode === 'ifrn' ? (
            <FilterField label="Campus gerenciador" className="xl:col-span-3">
              <Select value={campusIfrn} onValueChange={(value) => { setCampusIfrn(value); setPage(1); }}>
                <SelectTrigger aria-label="Campus gerenciador"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODO_IFRN}>Todo o IFRN (19 campi)</SelectItem>
                  {IFRN_CAMPUSES.map((item) => (
                    <SelectItem key={item.codigo} value={item.codigo}>{item.nome} ({item.codigo})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterField>
          ) : (
            <>
              <FilterField label="Estado (UF)" className="xl:col-span-2">
                <Select value={uf} onValueChange={(value) => { setUf(value); setPage(1); }}>
                  <SelectTrigger aria-label="Estado (UF)"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={TODAS_UFS}>Todos os estados</SelectItem>
                    {BRASIL_UFS.map((item) => (
                      <SelectItem key={item.sigla} value={item.sigla}>{item.sigla} — {item.nome}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterField>
              <FilterField label="UASG gerenciadora" className="xl:col-span-2">
                <Input
                  value={uasgInput}
                  maxLength={6}
                  onChange={(event) => { setUasgInput(event.target.value.replace(/\D/g, '')); setPage(1); }}
                  placeholder="Opcional (6 díg.)"
                  aria-label="UASG gerenciadora"
                />
              </FilterField>
            </>
          )}

          <FilterField label="Situação" className="xl:col-span-2">
            <Select
              value={viewMode === 'abertas-brasil' ? 'Aberta' : situacao}
              disabled={viewMode === 'abertas-brasil'}
              onValueChange={(value) => { setSituacao(value); setPage(1); }}
            >
              <SelectTrigger aria-label="Situação da IRP"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={TODAS_SITUACOES}>Todas</SelectItem>
                <SelectItem value="Aberta">Aberta</SelectItem>
                <SelectItem value="Em Divulgação NDC">Em Divulgação NDC</SelectItem>
                <SelectItem value="Finalizada">Finalizada</SelectItem>
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Ano" className="xl:col-span-2">
            <div className="flex items-center gap-2">
              <Select value={ano} onValueChange={(value) => { setAno(value); setPage(1); }}>
                <SelectTrigger aria-label="Ano da IRP"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODOS_ANOS}>Todos</SelectItem>
                  {yearOptions.map((item) => (
                    <SelectItem key={item} value={String(item)}>{item}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!isParticipacoes ? (
                <Button
                  type="button"
                  variant={showAdvanced || advancedCount > 0 ? 'secondary' : 'outline'}
                  size="icon"
                  className="h-10 w-10 shrink-0"
                  aria-label="Mais filtros"
                  aria-expanded={showAdvanced}
                  onClick={() => setShowAdvanced((prev) => !prev)}
                  title="Mais filtros"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          </FilterField>
        </div>

        {viewMode === 'abertas-brasil' ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-xs text-muted-foreground">
            <span>
              {incluirPrazoEncerrado
                ? 'Exibindo todas as IRPs marcadas como Abertas no Compras.gov.br, inclusive com prazo de manifestação vencido.'
                : 'Exibindo apenas IRPs ainda dentro do prazo de manifestação.'}
            </span>
            <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-text-secondary select-none">
              <input
                type="checkbox"
                className="h-3.5 w-3.5 rounded border-border accent-primary"
                checked={incluirPrazoEncerrado}
                onChange={(event) => {
                  setIncluirPrazoEncerrado(event.target.checked);
                  setPage(1);
                }}
              />
              Incluir prazo encerrado
            </label>
          </div>
        ) : null}

        {isParticipacoes ? (
          <div className="mt-3 flex flex-col gap-2 border-t border-border/70 pt-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="text-xs text-muted-foreground">
              Busca diária nas IRPs de todo o Brasil.
              {gravadasQuery.data ? (
                <span className="ml-1 font-medium text-text-secondary">
                  ({gravadasQuery.data.totalVerificadas.toLocaleString('pt-BR')} IRP(s) verificada(s)
                  {gravadasQuery.data.verificadaEm
                    ? `, última em ${new Date(gravadasQuery.data.verificadaEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
                    : ''})
                </span>
              ) : null}
            </div>
            <form onSubmit={handleSeguirPorCodigo} className="flex flex-col gap-1 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <Input
                  value={codigoExterno}
                  onChange={(event) => {
                    setCodigoExterno(event.target.value);
                    if (codigoErro) setCodigoErro(null);
                  }}
                  placeholder="Acompanhar IRP externa (ex.: 160455-73/2026)"
                  aria-label="Código da IRP externa para acompanhar"
                  className="h-9 w-full text-xs sm:w-72"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="outline"
                  className="h-9 shrink-0 gap-1.5"
                  disabled={seguirMutation.isPending || !codigoExterno.trim()}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Acompanhar
                </Button>
              </div>
              {codigoErro ? <span className="text-[11px] text-destructive">{codigoErro}</span> : null}
            </form>
          </div>
        ) : showAdvanced ? (
          <div className="mt-3 grid gap-3 border-t border-border/70 pt-3 md:grid-cols-2 xl:grid-cols-6">
            <FilterField label="Modalidade">
              <Input
                value={tipoContratacao}
                onChange={(event) => { setTipoContratacao(event.target.value); setPage(1); }}
                placeholder="Ex.: Pregão"
                aria-label="Modalidade da contratação"
              />
            </FilterField>
            <FilterField label="Contratação">
              <Input
                value={contratacao}
                onChange={(event) => { setContratacao(event.target.value); setPage(1); }}
                placeholder="UASG-num/ano"
                aria-label="Chave da contratação"
              />
            </FilterField>
            <FilterField label="Abertura de">
              <Input
                type="date"
                value={dataAberturaDe}
                onChange={(event) => { setDataAberturaDe(event.target.value); setPage(1); }}
                aria-label="Data inicial de abertura"
              />
            </FilterField>
            <FilterField label="Abertura até">
              <Input
                type="date"
                value={dataAberturaAte}
                onChange={(event) => { setDataAberturaAte(event.target.value); setPage(1); }}
                aria-label="Data final de abertura"
              />
            </FilterField>
            <FilterField label="Conclusão est. de">
              <Input
                type="date"
                value={dataConclusaoDe}
                onChange={(event) => { setDataConclusaoDe(event.target.value); setPage(1); }}
                aria-label="Data inicial de conclusão estimada"
              />
            </FilterField>
            <FilterField label="Conclusão est. até">
              <Input
                type="date"
                value={dataConclusaoAte}
                onChange={(event) => { setDataConclusaoAte(event.target.value); setPage(1); }}
                aria-label="Data final de conclusão estimada"
              />
            </FilterField>
          </div>
        ) : null}
      </FilterPanel>

      {warnings.length > 0 ? (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {warnings.length === 1 && /^(A consulta nacional|O Compras\.gov não respondeu|Não foi possível ler)/.test(warnings[0])
              ? warnings[0]
              : `Algumas consultas ao Compras.gov oscilaram (${warnings.length}). Os demais resultados foram carregados normalmente.`}
          </span>
        </div>
      ) : null}

      {isParticipacoes ? (
        <DataTablePanel
          mobile={
            <MobileCardList
              isLoading={participacoesCarregando}
              isEmpty={
                !participacoesCarregando
                && !acompanhamentosQuery.isLoading
                && !participacoesErro
                && visibleParticipacoes.length === 0
              }
              empty={
                participacoesErro
                  ? `Erro ao consultar participações no Compras.gov: ${participacoesErro instanceof Error ? participacoesErro.message : 'erro desconhecido'}`
                  : 'Nenhuma manifestação encontrada para esta UASG neste filtro.'
              }
            >
              {visibleParticipacoes.map((item) => {
                const { irp } = item;
                const dias = diasParaConclusaoIrp(irp.dataConclusaoEstimada);
                const prazo = formatPrazoManifestacao(dias, irp.situacao);
                return (
                  <MobileDataCard
                    key={irp.key}
                    onClick={() => openIrpDetalhe(irp, { initialTab: 'manifestacoes', initialUasgParticipante: campusParticipante })}
                    eyebrow={`IRP ${irp.numeroIrp}`}
                    badges={
                      <>
                        <SituacaoBadge situacao={irp.situacao} dataConclusaoEstimada={irp.dataConclusaoEstimada} />
                        {item.origem !== 'ifrn' ? <Badge variant="outline" className="text-[10px]">Externa</Badge> : null}
                        {item.acompanhada ? <Badge variant="secondary" className="text-[10px]">Acompanhada</Badge> : null}
                        {prazo ? <Badge variant="outline" className="text-[10px]">{prazo}</Badge> : null}
                      </>
                    }
                    title={campusNome(irp.uasgGerenciadora) ?? irp.nomeUasgGerenciadora ?? `UASG ${irp.uasgGerenciadora}`}
                    subtitle={irp.contratacao ? `Contratação ${irp.contratacao}` : undefined}
                    value={item.totalManifestacoes > 0 ? `${item.itensManifestados || item.totalManifestacoes} item(ns)` : 'Seguindo'}
                    valueLabel="Participação"
                    description={irp.titulo ?? '-'}
                    fields={[
                      { label: 'Aceitas', value: String(item.aceitas) },
                      { label: 'Em análise', value: String(item.emAnalise) },
                      { label: 'Recusadas', value: String(item.recusadas) },
                      { label: 'Prazo', value: formatDataCurta(irp.dataConclusaoEstimada) },
                    ]}
                  />
                );
              })}
            </MobileCardList>
          }
          footer={
            <TablePagination
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
              totalItems={totalItems}
              pageSize={pageSize}
              pageSizeOptions={[25, 50, 100]}
              onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
            />
          }
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>IRP / Gerenciadora</TableHead>
                <TableHead>Objeto / Modalidade</TableHead>
                <TableHead>Situação / Prazo</TableHead>
                <TableHead>Manifestações da UASG</TableHead>
                <TableHead className="w-12 text-right">Seguir</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {participacoesCarregando ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                    <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
                    Verificando manifestações da UASG {campusParticipante} no Compras.gov.br...
                  </TableCell>
                </TableRow>
              ) : participacoesErro ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-sm text-destructive">
                    Não foi possível consultar as participações: {participacoesErro instanceof Error ? participacoesErro.message : 'erro desconhecido'}
                  </TableCell>
                </TableRow>
              ) : visibleParticipacoes.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                    Nenhuma manifestação encontrada para a UASG {campusParticipante} neste filtro. Uma manifestação recente em outro órgão aparece após a próxima busca diária; para vê-la antes, informe o código da IRP acima (ex.: 160455-73/2026).
                  </TableCell>
                </TableRow>
              ) : visibleParticipacoes.map((item) => {
                const { irp } = item;
                const dias = diasParaConclusaoIrp(irp.dataConclusaoEstimada);
                const prazo = formatPrazoManifestacao(dias, irp.situacao);
                const nomeCampus = campusNome(irp.uasgGerenciadora);
                return (
                  <TableRow
                    key={irp.key}
                    className="cursor-pointer bg-card transition-colors hover:bg-muted/30"
                    onClick={() => openIrpDetalhe(irp, { initialTab: 'manifestacoes', initialUasgParticipante: campusParticipante })}
                  >
                    <TableCell className="align-top text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex shrink-0 items-center rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                          IRP
                        </span>
                        <span className="font-mono text-xs font-bold text-text-primary">{irp.numeroIrp}</span>
                        {item.origem !== 'ifrn' ? (
                          <Badge variant="outline" className="text-[10px]">Externa</Badge>
                        ) : null}
                      </div>
                      <div className="mt-1 font-medium text-text-primary">
                        {nomeCampus ?? irp.nomeUasgGerenciadora ?? `UASG ${irp.uasgGerenciadora}`}
                      </div>
                      <div className="text-muted-foreground">
                        UASG {irp.uasgGerenciadora}
                        {irp.contratacao ? ` · ${irp.contratacao}` : ''}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[380px] align-top">
                      <div className="line-clamp-2 text-sm font-semibold text-text-primary">{irp.titulo ?? '-'}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {irp.tipoContratacao ?? '-'}
                        {irp.valorEstimado !== null ? ` · ${formatMoeda(irp.valorEstimado)}` : ''}
                      </div>
                    </TableCell>
                    <TableCell className="align-top text-xs">
                      <SituacaoBadge situacao={irp.situacao} dataConclusaoEstimada={irp.dataConclusaoEstimada} />
                      <div className="mt-1 tabular-nums text-muted-foreground">
                        {formatDataCurta(irp.dataAbertura)} → {formatDataCurta(irp.dataConclusaoEstimada)}
                      </div>
                      {prazo ? (
                        <div className={cn(
                          'mt-0.5 font-semibold',
                          dias !== null && dias <= 3 ? 'text-destructive' : dias !== null && dias <= 7 ? 'text-warning' : 'text-emerald-700',
                        )}>
                          {prazo}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="align-top">
                      <ParticipacaoManifestacoesResumo item={item} />
                    </TableCell>
                    <TableCell className="align-top text-right">
                      <Button
                        type="button"
                        variant={item.acompanhada ? 'secondary' : 'ghost'}
                        size="icon"
                        className="h-8 w-8"
                        disabled={isMutatingAcompanhamento}
                        aria-label={item.acompanhada ? `Deixar de acompanhar IRP ${irp.numeroIrp}` : `Acompanhar IRP ${irp.numeroIrp}`}
                        title={item.acompanhada ? 'Deixar de acompanhar' : 'Acompanhar IRP'}
                        onClick={(event) => {
                          event.stopPropagation();
                          handleToggleAcompanhar(irp);
                        }}
                      >
                        {item.acompanhada ? (
                          <BookmarkCheck className="h-4 w-4 text-primary" />
                        ) : (
                          <Bookmark className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </DataTablePanel>
      ) : (
        <DataTablePanel
          mobile={
            <MobileCardList
              isLoading={irpsQuery.isLoading}
              isEmpty={!irpsQuery.isLoading && !irpsQuery.error && visibleRows.length === 0}
              empty={
                irpsQuery.error
                  ? `Erro ao consultar o Compras.gov: ${irpsQuery.error instanceof Error ? irpsQuery.error.message : 'erro desconhecido'}`
                  : 'Nenhuma IRP encontrada neste filtro.'
              }
            >
              {visibleRows.map((irp) => {
                const dias = diasParaConclusaoIrp(irp.dataConclusaoEstimada);
                const prazo = formatPrazoManifestacao(dias, irp.situacao);
                const isAcompanhada = acompanhadasKeys.has(irp.key);
                return (
                  <MobileDataCard
                    key={irp.key}
                    onClick={() => openIrpDetalhe(irp)}
                    eyebrow={`IRP ${irp.numeroIrp}`}
                    badges={
                      <>
                        <SituacaoBadge situacao={irp.situacao} dataConclusaoEstimada={irp.dataConclusaoEstimada} />
                        {isAcompanhada ? <Badge variant="secondary" className="text-[10px]">Acompanhando</Badge> : null}
                        {prazo ? <Badge variant="outline" className="text-[10px]">{prazo}</Badge> : null}
                      </>
                    }
                    title={campusNome(irp.uasgGerenciadora) ?? irp.nomeUasgGerenciadora ?? `UASG ${irp.uasgGerenciadora}`}
                    subtitle={irp.contratacao ? `Contratação ${irp.contratacao} · ${irp.tipoContratacao ?? ''}` : irp.tipoContratacao ?? undefined}
                    value={irp.valorEstimado !== null ? formatMoeda(irp.valorEstimado) : 'Sigiloso'}
                    valueLabel="Valor est."
                    description={irp.titulo ?? '-'}
                    fields={[
                      { label: 'Abertura', value: formatDataCurta(irp.dataAbertura) },
                      { label: 'Conclusão est.', value: formatDataCurta(irp.dataConclusaoEstimada) },
                    ]}
                  />
                );
              })}
            </MobileCardList>
          }
          footer={
            <TablePagination
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
              totalItems={totalItems}
              pageSize={pageSize}
              pageSizeOptions={[25, 50, 100]}
              onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
            />
          }
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>IRP / Gerenciadora</TableHead>
                <TableHead>Objeto / Modalidade</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead>Prazo manifestação</TableHead>
                <TableHead className="text-right">Valor estimado</TableHead>
                <TableHead className="w-12 text-right">Seguir</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {irpsQuery.isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                    <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
                    Consultando IRPs no Compras.gov.br...
                  </TableCell>
                </TableRow>
              ) : irpsQuery.error ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-sm text-destructive">
                    Não foi possível consultar as IRPs: {irpsQuery.error instanceof Error ? irpsQuery.error.message : 'erro desconhecido'}
                  </TableCell>
                </TableRow>
              ) : visibleRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                    Nenhuma IRP encontrada neste filtro.
                  </TableCell>
                </TableRow>
              ) : visibleRows.map((irp) => {
                const dias = diasParaConclusaoIrp(irp.dataConclusaoEstimada);
                const prazo = formatPrazoManifestacao(dias, irp.situacao);
                const nomeCampus = campusNome(irp.uasgGerenciadora);
                const isAcompanhada = acompanhadasKeys.has(irp.key);
                return (
                  <TableRow
                    key={irp.key}
                    className="cursor-pointer bg-card transition-colors hover:bg-muted/30"
                    onClick={() => openIrpDetalhe(irp)}
                  >
                    <TableCell className="align-top text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex shrink-0 items-center rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                          IRP
                        </span>
                        <span className="font-mono text-xs font-bold text-text-primary">{irp.numeroIrp}</span>
                      </div>
                      <div className="mt-1 font-medium text-text-primary">
                        {nomeCampus ?? irp.nomeUasgGerenciadora ?? `UASG ${irp.uasgGerenciadora}`}
                      </div>
                      <div className="text-muted-foreground">
                        UASG {irp.uasgGerenciadora}
                        {irp.contratacao ? ` · ${irp.contratacao}` : ''}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[440px] align-top">
                      <div className="line-clamp-2 text-sm font-semibold text-text-primary">{irp.titulo ?? '-'}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {irp.tipoContratacao ?? '-'}
                        {irp.quantidadeArtefatosDigitais > 0
                          ? ` · ${irp.quantidadeArtefatosDigitais} artefato(s) digital(is)`
                          : ''}
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <SituacaoBadge situacao={irp.situacao} dataConclusaoEstimada={irp.dataConclusaoEstimada} />
                    </TableCell>
                    <TableCell className="align-top text-xs">
                      <div className="tabular-nums text-text-primary">
                        {formatDataCurta(irp.dataAbertura)} → {formatDataCurta(irp.dataConclusaoEstimada)}
                      </div>
                      {prazo ? (
                        <div className={cn(
                          'mt-0.5 font-semibold',
                          dias !== null && dias <= 3 ? 'text-destructive' : dias !== null && dias <= 7 ? 'text-warning' : 'text-emerald-700',
                        )}>
                          {prazo}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="align-top text-right font-mono text-xs font-semibold tabular-nums text-text-primary">
                      {irp.valorEstimado !== null ? formatMoeda(irp.valorEstimado) : (
                        <span className="font-sans font-normal text-muted-foreground">Sigiloso</span>
                      )}
                    </TableCell>
                    <TableCell className="align-top text-right">
                      <Button
                        type="button"
                        variant={isAcompanhada ? 'secondary' : 'ghost'}
                        size="icon"
                        className="h-8 w-8"
                        disabled={isMutatingAcompanhamento}
                        aria-label={isAcompanhada ? `Deixar de acompanhar IRP ${irp.numeroIrp}` : `Acompanhar IRP ${irp.numeroIrp}`}
                        title={isAcompanhada ? 'Deixar de acompanhar' : 'Acompanhar IRP em Minhas participações'}
                        onClick={(event) => {
                          event.stopPropagation();
                          handleToggleAcompanhar(irp);
                        }}
                      >
                        {isAcompanhada ? (
                          <BookmarkCheck className="h-4 w-4 text-primary" />
                        ) : (
                          <Bookmark className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </DataTablePanel>
      )}

      <IrpDetalheSheet
        irp={selectedIrp}
        campus={isParticipacoes ? campusParticipante : (userCampus?.codigo ?? null)}
        initialTab={sheetOptions.initialTab}
        initialUasgParticipante={sheetOptions.initialUasgParticipante}
        isAcompanhada={selectedIrp ? acompanhadasKeys.has(selectedIrp.key) : false}
        isTogglingAcompanhamento={isMutatingAcompanhamento}
        onToggleAcompanhar={handleToggleAcompanhar}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedIrp(null);
            if (searchParams.has('irp')) {
              const next = new URLSearchParams(searchParams);
              next.delete('irp');
              setSearchParams(next, { replace: true });
            }
          }
        }}
      />
    </div>
  );
}
