import type { FormEvent, ReactNode } from 'react';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  ExternalLink,
  Globe,
  Loader2,
  Search,
  X,
  XCircle,
} from 'lucide-react';

import { HeaderActions, HeaderSubtitle } from '@/components/HeaderParts';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { FilterPanel } from '@/components/design-system/FilterPanel';
import { TablePagination } from '@/components/design-system/TablePagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { DEFAULT_PNCP_UASGS } from '@/lib/licitacoesPncp';
import type { AtaAdesaoItemConsulta, AtaCaronaItem } from '@/lib/atasRegistroPrecos';
import {
  diasParaVencerDe,
  formatDataCurta,
  formatMoeda,
  formatQuantidade,
  formatTempoDecorrido,
  formatVencimento,
  getAdesaoTone,
  getVigenciaTone,
  papelDaUnidade,
  resumirObjetoAta,
  type AtaAdesaoResumo,
  type VigenciaTone,
} from '@/lib/atasSaldoView';
import { cn } from '@/lib/utils';
import {
  atasRegistroPrecosService,
  type AtaItemSaldoRow,
  type AtaRegistroPrecoRow,
  type AtaVigenciaFilter,
} from '@/services/atasRegistroPrecos';

const TODO_IFRN = '__ifrn__';
const ITENS_INLINE_LIMITE = 5;

const vigenciaOptions: Array<{ value: AtaVigenciaFilter; label: string }> = [
  { value: 'vigentes', label: 'Vigentes' },
  { value: 'vencendo-30', label: 'Vencendo em 30 dias' },
  { value: 'vencendo-90', label: 'Vencendo em 90 dias' },
  { value: 'todas', label: 'Todas (inclui vencidas)' },
];

const vigenciaBadgeClass: Record<VigenciaTone, string> = {
  critical: 'border-destructive/30 bg-destructive/10 text-destructive',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  ok: 'border-brand-500/30 bg-brand-50 text-brand-700',
  expired: 'border-border bg-muted text-muted-foreground line-through',
  unknown: 'border-border bg-muted/50 text-muted-foreground',
};

function campusNome(codigo: string | null | undefined) {
  return IFRN_CAMPUSES.find((campus) => campus.codigo === codigo)?.nome ?? null;
}

/** Destaca de forma suave o termo buscado dentro do texto do item (ignorando maiúsculas e acentos). */
function HighlightedText({ text, query }: { text: string; query: string }) {
  const termo = query.trim();
  if (!termo) return <>{text}</>;
  const normQuery = termo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (!normQuery) return <>{text}</>;

  // Mapeia cada caractere normalizado para o índice original no texto.
  const normChars: string[] = [];
  const origIndices: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const base = text[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (const ch of base) {
      normChars.push(ch);
      origIndices.push(i);
    }
  }
  const normText = normChars.join('');
  const parts: ReactNode[] = [];
  let cursor = 0;
  let searchFrom = 0;

  while (searchFrom < normText.length) {
    const idx = normText.indexOf(normQuery, searchFrom);
    if (idx === -1) break;
    const origStart = origIndices[idx];
    const origEnd = origIndices[idx + normQuery.length - 1] + 1;
    if (origStart > cursor) parts.push(text.slice(cursor, origStart));
    parts.push(
      <mark key={`${origStart}-${origEnd}`} className="rounded bg-primary/15 px-0.5 font-semibold text-text-primary">
        {text.slice(origStart, origEnd)}
      </mark>,
    );
    cursor = origEnd;
    searchFrom = idx + normQuery.length;
  }

  if (parts.length === 0) return <>{text}</>;
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

function FilterField({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <span className="font-ui text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">{label}</span>
      {children}
    </div>
  );
}

function VigenciaBadge({ dias }: { dias: number | null }) {
  return (
    <Badge variant="outline" className={cn('whitespace-nowrap text-[11px] font-semibold', vigenciaBadgeClass[getVigenciaTone(dias)])}>
      {formatVencimento(dias)}
    </Badge>
  );
}

function AdesaoItemCell({
  aceitaAdesao,
  qtdLimiteAdesao,
  saldoAdesoes,
  align = 'left',
  unknownLabel = 'Aguardando sincronização',
}: {
  aceitaAdesao: boolean | null;
  qtdLimiteAdesao: number | null;
  saldoAdesoes: number | null;
  align?: 'left' | 'right';
  unknownLabel?: string;
}) {
  const tone = getAdesaoTone({ aceitaAdesao, qtdLimiteAdesao, saldoAdesoes });
  const alignClass = align === 'right' ? 'ml-auto text-right' : 'text-left';

  if (tone === 'denied') {
    return (
      <div className={cn('min-w-[165px] space-y-0.5 text-xs text-muted-foreground', alignClass)}>
        <div className="font-semibold text-muted-foreground">Não aceita adesão</div>
        {qtdLimiteAdesao !== null && qtdLimiteAdesao > 0 ? (
          <div className="text-[11px] tabular-nums">Limite {formatQuantidade(qtdLimiteAdesao)}</div>
        ) : null}
      </div>
    );
  }

  if (tone === 'unknown') {
    return (
      <div className={cn('min-w-[150px] text-xs text-muted-foreground', alignClass)}>
        {unknownLabel}
      </div>
    );
  }

  const limite = qtdLimiteAdesao ?? 0;
  const saldo = Math.max(0, saldoAdesoes ?? 0);
  const usado = limite > 0 ? Math.min(100, Math.max(0, Math.round(((limite - saldo) / limite) * 100))) : 0;
  const bar = tone === 'empty' ? 'bg-destructive/70' : tone === 'low' ? 'bg-warning' : 'bg-brand-500';
  const labelColor = tone === 'empty' ? 'text-destructive' : tone === 'low' ? 'text-warning' : 'text-brand-700';

  return (
    <div className={cn('min-w-[180px] space-y-1', alignClass)}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={cn('text-xs font-semibold', labelColor)}>
          {tone === 'empty' ? 'Sem saldo p/ adesão' : 'Aceita adesão'}
        </span>
        {limite > 0 ? (
          <span className="text-[11px] tabular-nums text-muted-foreground">{usado}% usado</span>
        ) : null}
      </div>
      {limite > 0 ? (
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Percentual do limite de adesão já utilizado"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={usado}
        >
          <div className={cn('h-full rounded-full', bar)} style={{ width: `${usado}%` }} />
        </div>
      ) : null}
      <div className="text-[11px] tabular-nums text-muted-foreground">
        Saldo <span className="font-medium text-text-primary">{formatQuantidade(saldo)}</span>
        {qtdLimiteAdesao !== null ? ` de ${formatQuantidade(qtdLimiteAdesao)} (limite)` : ''}
      </div>
    </div>
  );
}

function AtaAdesaoResumoCell({
  resumo,
  isLoading,
}: {
  resumo: AtaAdesaoResumo | undefined;
  isLoading: boolean;
}) {
  if (!resumo || !resumo.temAdesaoSincronizada) {
    return (
      <span
        className="inline-flex items-center justify-center text-xs text-muted-foreground"
        title={isLoading ? 'Verificando adesão...' : 'Aguardando sincronização'}
        aria-label={isLoading ? 'Verificando adesão' : 'Aguardando sincronização'}
      >
        -
      </span>
    );
  }

  if (resumo.itensAceitamAdesao === 0) {
    return (
      <span
        className="inline-flex items-center justify-center text-destructive"
        title="Não aceita adesão"
        aria-label="Não aceita adesão"
      >
        <XCircle className="h-5 w-5" aria-hidden="true" />
      </span>
    );
  }

  const tooltip = resumo.itensComSaldoAdesao > 0
    ? `Aceita adesão (${resumo.itensComSaldoAdesao}/${resumo.itensAceitamAdesao} ${resumo.itensAceitamAdesao === 1 ? 'item' : 'itens'} com saldo)`
    : 'Aceita adesão (sem saldo disponível)';

  return (
    <span
      className="inline-flex items-center justify-center text-emerald-600"
      title={tooltip}
      aria-label="Aceita adesão"
    >
      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
    </span>
  );
}

function SyncStatusBar({
  ultimoSucesso,
  ultimaFalhou,
  isLoading,
}: {
  ultimoSucesso: string | null;
  ultimaFalhou: boolean;
  isLoading: boolean;
}) {
  const decorrido = formatTempoDecorrido(ultimoSucesso);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground" data-testid="atas-sync-status">
        {isLoading
          ? 'Verificando atualização...'
          : decorrido
            ? `Dados atualizados ${decorrido}`
            : 'Ainda sem sincronização registrada'}
        {ultimaFalhou ? (
          <span className="ml-2 inline-flex items-center gap-1 text-warning">
            <AlertTriangle className="h-3.5 w-3.5" />
            última tentativa falhou
          </span>
        ) : null}
      </span>
    </div>
  );
}

function AtaDetalheSheet({
  ataKey,
  campus,
  onOpenChange,
}: {
  ataKey: string | null;
  campus: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: linhas = [], isLoading } = useQuery({
    queryKey: ['atas-itens-saldo-ata', ataKey],
    queryFn: () => atasRegistroPrecosService.listItensSaldoDaAta(ataKey ?? ''),
    enabled: Boolean(ataKey),
    staleTime: 60_000,
  });

  const itens = useMemo(() => {
    const grouped = new Map<string, { item: AtaItemSaldoRow; unidades: AtaItemSaldoRow[] }>();
    for (const linha of linhas) {
      const entry = grouped.get(linha.itemKey) ?? { item: linha, unidades: [] };
      if (linha.unidadeCodigo) entry.unidades.push(linha);
      grouped.set(linha.itemKey, entry);
    }
    return Array.from(grouped.values());
  }, [linhas]);

  const ata = linhas[0] ?? null;

  return (
    <Sheet open={Boolean(ataKey)} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <SheetHeader className="border-b border-border px-6 py-4 pr-12 text-left">
          <SheetTitle>Ata {ata?.numeroAta ?? ''}</SheetTitle>
          <SheetDescription>
            {ata ? `${ata.unidadeGerenciadoraCodigo} - ${ata.unidadeGerenciadoraNome ?? ''}` : 'Carregando...'}
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando itens...
            </div>
          ) : ata ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <VigenciaBadge dias={ata.diasParaVencer} />
                <span className="text-xs text-muted-foreground">
                  Vigência {formatDataCurta(ata.dataVigenciaInicial)} a {formatDataCurta(ata.dataVigenciaFinal)}
                </span>
                {ata.numeroCompra ? (
                  <span className="text-xs text-muted-foreground">· Compra {ata.numeroCompra}/{ata.anoCompra ?? ''}</span>
                ) : null}
              </div>
              {ata.objeto ? <p className="text-sm leading-6 text-text-primary">{ata.objeto}</p> : null}
              <div className="flex flex-wrap gap-2">
                {ata.linkAtaPncp ? (
                  <Button asChild variant="outline" size="sm" className="gap-2">
                    <a href={ata.linkAtaPncp} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" />Ata no PNCP</a>
                  </Button>
                ) : null}
                {ata.linkCompraPncp ? (
                  <Button asChild variant="outline" size="sm" className="gap-2">
                    <a href={ata.linkCompraPncp} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" />Compra no PNCP</a>
                  </Button>
                ) : null}
              </div>

              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead>Unidade</TableHead>
                      <TableHead className="text-right">Qtd. registrada</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {itens.map(({ item, unidades }) => (
                      <Fragment key={item.itemKey}>
                        <TableRow className="bg-muted/30">
                          <TableCell colSpan={3} className="py-2.5">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-semibold text-text-primary">
                                  Item {item.numeroItem} · {item.descricaoItem ?? '-'}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  {item.fornecedorNome ?? 'Fornecedor não informado'} · {formatMoeda(item.valorUnitario)} por unidade
                                  {item.codigoItem ? ` · código ${item.codigoItem}` : ''}
                                </div>
                              </div>
                              <div className="shrink-0 sm:w-[215px]">
                                <AdesaoItemCell
                                  aceitaAdesao={item.aceitaAdesao}
                                  qtdLimiteAdesao={item.qtdLimiteAdesao ?? item.maximoAdesao}
                                  saldoAdesoes={item.saldoAdesoes}
                                  align="right"
                                />
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                        {unidades.length === 0 ? (
                          <TableRow>
                            <TableCell />
                            <TableCell colSpan={2} className="text-xs text-muted-foreground">
                              Unidades e dados de adesão ainda não sincronizados.
                            </TableCell>
                          </TableRow>
                        ) : unidades.map((unidade) => (
                          <TableRow key={unidade.linhaKey} className={campus && unidade.unidadeCodigo === campus ? 'bg-primary/[0.04]' : undefined}>
                            <TableCell />
                            <TableCell className="text-xs">
                              <div className="font-medium text-text-primary">
                                {campusNome(unidade.unidadeCodigo) ?? unidade.unidadeNome ?? unidade.unidadeCodigo}
                                {campus && unidade.unidadeCodigo === campus ? <span className="ml-1 text-primary">(seu campus)</span> : null}
                              </div>
                              <div className="text-muted-foreground">{unidade.unidadeCodigo} · {papelDaUnidade(unidade.tipoUnidade)}</div>
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">{formatQuantidade(unidade.quantidadeRegistrada)}</TableCell>
                          </TableRow>
                        ))}
                      </Fragment>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Ata sem itens sincronizados.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

const CARONA_PAGE_SIZE = 10;
const CARONA_AUTO_VERIFY_CONCURRENCY = 3;

function CaronaSheet({
  open,
  initialTerm,
  autoSearch,
  onOpenChange,
}: {
  open: boolean;
  initialTerm: string;
  autoSearch: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [inputValue, setInputValue] = useState(initialTerm);
  const [termoBuscado, setTermoBuscado] = useState<string | null>(autoSearch && initialTerm.trim() ? initialTerm.trim() : null);
  const [page, setPage] = useState(1);
  const [adesaoPorChave, setAdesaoPorChave] = useState<
    Record<string, { status: 'loading' } | { status: 'loaded'; data: AtaAdesaoItemConsulta } | { status: 'error'; message: string }>
  >({});
  const adesaoPorChaveRef = useRef(adesaoPorChave);
  adesaoPorChaveRef.current = adesaoPorChave;

  useEffect(() => {
    if (!open) return;
    const limpo = initialTerm.trim();
    setInputValue(limpo);
    setTermoBuscado(autoSearch && limpo ? limpo : null);
    setPage(1);
    setAdesaoPorChave({});
  }, [open, initialTerm, autoSearch]);

  const { data, isFetching, error } = useQuery({
    queryKey: ['atas-carona', termoBuscado],
    queryFn: () => atasRegistroPrecosService.buscarCarona(termoBuscado ?? ''),
    enabled: open && Boolean(termoBuscado),
    staleTime: 10 * 60_000,
    retry: false,
  });

  const itens = useMemo<AtaCaronaItem[]>(() => data?.itens ?? [], [data?.itens]);
  const totalPages = Math.max(1, Math.ceil(itens.length / CARONA_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const itensPagina = useMemo(
    () => itens.slice((safePage - 1) * CARONA_PAGE_SIZE, safePage * CARONA_PAGE_SIZE),
    [itens, safePage],
  );

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const limpo = inputValue.trim();
    if (limpo) {
      setTermoBuscado(limpo);
      setPage(1);
      setAdesaoPorChave({});
    }
  };

  const verificarAdesao = useCallback(async (item: AtaCaronaItem, shouldCancel?: () => boolean) => {
    if (shouldCancel?.()) return;
    setAdesaoPorChave((prev) => ({ ...prev, [item.chave]: { status: 'loading' } }));
    try {
      const resultado = await atasRegistroPrecosService.consultarAdesaoCarona({
        numeroAta: item.numeroAta,
        unidadeGerenciadoraCodigo: item.unidadeGerenciadoraCodigo,
        numeroItem: item.numeroItem,
        fornecedorNi: item.fornecedorNi,
      });
      if (shouldCancel?.()) return;
      setAdesaoPorChave((prev) => ({ ...prev, [item.chave]: { status: 'loaded', data: resultado } }));
    } catch (err) {
      if (shouldCancel?.()) return;
      setAdesaoPorChave((prev) => ({
        ...prev,
        [item.chave]: {
          status: 'error',
          message: err instanceof Error ? err.message : 'Erro ao consultar adesão.',
        },
      }));
    }
  }, []);

  useEffect(() => {
    if (!open || isFetching || itensPagina.length === 0) return;

    const fila = itensPagina.filter((item) => !adesaoPorChaveRef.current[item.chave]);
    if (fila.length === 0) return;

    let cancelled = false;
    let cursor = 0;
    const inFlightKeys = new Set<string>();
    const isCancelled = () => cancelled;

    const runWorker = async () => {
      while (!cancelled) {
        const currentIndex = cursor;
        cursor += 1;
        const nextItem = fila[currentIndex];
        if (!nextItem) break;
        inFlightKeys.add(nextItem.chave);
        await verificarAdesao(nextItem, isCancelled);
        inFlightKeys.delete(nextItem.chave);
      }
    };

    const workers = Array.from(
      { length: Math.min(CARONA_AUTO_VERIFY_CONCURRENCY, fila.length) },
      () => runWorker(),
    );
    void Promise.all(workers);

    return () => {
      cancelled = true;
      if (inFlightKeys.size > 0) {
        setAdesaoPorChave((prev) => {
          const next = { ...prev };
          for (const key of inFlightKeys) {
            if (next[key]?.status === 'loading') delete next[key];
          }
          return next;
        });
      }
    };
  }, [open, isFetching, itensPagina, verificarAdesao]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <SheetHeader className="border-b border-border px-6 py-4 pr-12 text-left">
          <SheetTitle>Carona em outros órgãos</SheetTitle>
          <SheetDescription>
            Consulte atas vigentes de órgãos federais no Compras.gov pelo nome do item ou código CATMAT/CATSER (Lei 14.133/2021, art. 86, § 8º).
          </SheetDescription>
        </SheetHeader>
        <div className="border-b border-border/70 bg-muted/20 px-6 py-3.5">
          <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
              <Input
                value={inputValue}
                onChange={(event) => setInputValue(event.target.value)}
                className="bg-card pl-9"
                placeholder="Ex.: botijão de gás ou código CATMAT/CATSER"
                aria-label="Buscar item em outros órgãos"
              />
            </div>
            <Button type="submit" size="sm" className="h-10 gap-2 sm:px-4" disabled={!inputValue.trim() || isFetching}>
              {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Buscar em outros órgãos
            </Button>
          </form>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {!termoBuscado ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Digite o nome do item ou código CATMAT/CATSER acima e pressione Enter para consultar atas vigentes no Compras.gov.
            </p>
          ) : isFetching ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Consultando o Compras.gov...
            </div>
          ) : error ? (
            <p className="py-10 text-center text-sm text-destructive">
              {error instanceof Error ? error.message : 'Não foi possível consultar o Compras.gov agora.'}
            </p>
          ) : itens.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {data?.codigos.length
                ? `Nenhuma ata federal vigente encontrada para o(s) código(s) ${data.codigos.join(', ')}.`
                : 'Não achei o código CATMAT/CATSER desse item nas atas do IFRN. Tente buscar pelo código.'}
            </p>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Códigos consultados: {data?.codigos.join(', ')} · {itens.length} item(ns) de órgãos federais ordenados pelo menor preço. A adesão e o saldo dos itens exibidos são verificados automaticamente no Compras.gov.
              </p>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead>Órgão gerenciador</TableHead>
                      <TableHead>Fornecedor</TableHead>
                      <TableHead className="text-right">Valor unitário</TableHead>
                      <TableHead className="text-right">Adesão</TableHead>
                      <TableHead>Vigência</TableHead>
                      <TableHead className="text-right">Ata</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {itensPagina.map((item) => {
                      const consulta = adesaoPorChave[item.chave];
                      return (
                        <TableRow key={item.chave}>
                          <TableCell className="max-w-[280px]">
                            <div className="line-clamp-2 text-sm text-text-primary">{item.descricaoItem ?? '-'}</div>
                            <div className="text-xs text-muted-foreground">Código {item.codigoItem ?? '-'} · item {item.numeroItem}</div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="text-text-primary">{item.unidadeGerenciadoraNome ?? '-'}</div>
                            <div className="text-muted-foreground">UASG {item.unidadeGerenciadoraCodigo} · Ata {item.numeroAta}</div>
                          </TableCell>
                          <TableCell className="text-xs">{item.fornecedorNome ?? '-'}</TableCell>
                          <TableCell className="text-right font-semibold tabular-nums">{formatMoeda(item.valorUnitario)}</TableCell>
                          <TableCell className="text-right">
                            {consulta?.status === 'loaded' ? (
                              <AdesaoItemCell
                                aceitaAdesao={consulta.data.aceitaAdesao}
                                qtdLimiteAdesao={consulta.data.qtdLimiteAdesao ?? item.maximoAdesao}
                                saldoAdesoes={consulta.data.saldoAdesoes}
                                align="right"
                                unknownLabel="Não informado no Compras.gov"
                              />
                            ) : consulta?.status === 'error' ? (
                              <div className="space-y-1 text-right">
                                {item.maximoAdesao !== null ? (
                                  <div className="text-[11px] tabular-nums text-muted-foreground">
                                    Limite {formatQuantidade(item.maximoAdesao)}
                                  </div>
                                ) : null}
                                <div className="text-[11px] text-destructive">Falha na consulta</div>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => verificarAdesao(item)}
                                >
                                  Tentar novamente
                                </Button>
                              </div>
                            ) : (
                              <div className="space-y-1 text-right">
                                {item.maximoAdesao !== null ? (
                                  <div className="text-[11px] tabular-nums text-muted-foreground">
                                    Limite {formatQuantidade(item.maximoAdesao)}
                                  </div>
                                ) : null}
                                <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Consultando...
                                </div>
                              </div>
                            )}
                          </TableCell>
                          <TableCell><VigenciaBadge dias={diasParaVencerDe(item.dataVigenciaFinal)} /></TableCell>
                          <TableCell className="text-right">
                            {item.linkAtaPncp ? (
                              <Button asChild variant="ghost" size="icon" className="h-8 w-8">
                                <a href={item.linkAtaPncp} target="_blank" rel="noreferrer" aria-label="Abrir ata no PNCP"><ExternalLink className="h-4 w-4" /></a>
                              </Button>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              <TablePagination
                page={safePage}
                totalPages={totalPages}
                onPageChange={setPage}
                totalItems={itens.length}
                pageSize={CARONA_PAGE_SIZE}
              />
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export default function AtasRegistroPrecos() {
  const { userCampus } = useAuth();
  const [campus, setCampus] = useState(userCampus?.codigo ?? DEFAULT_PNCP_UASGS[0]);
  const [vigencia, setVigencia] = useState<AtaVigenciaFilter>('vigentes');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [expandedMatches, setExpandedMatches] = useState<Record<string, boolean>>({});
  const [caronaState, setCaronaState] = useState<{ open: boolean; term: string; autoSearch: boolean }>({
    open: false,
    term: '',
    autoSearch: false,
  });
  const [searchParams, setSearchParams] = useSearchParams();
  // Vindo da tela de Pregões ("Ver saldo"), abre direto o detalhe da ata.
  const [selectedAtaKey, setSelectedAtaKey] = useState<string | null>(() => searchParams.get('ata'));

  useEffect(() => {
    if (userCampus?.codigo) setCampus(userCampus.codigo);
  }, [userCampus?.codigo]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
      setExpandedMatches({});
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const isCampusScope = campus !== TODO_IFRN;
  const campusCodigoAtivo = isCampusScope ? campus : null;

  const atasParams = useMemo(() => ({
    page,
    pageSize,
    uasgCodigo: campusCodigoAtivo ?? undefined,
    vinculo: isCampusScope ? ('qualquer-vinculo' as const) : undefined,
    search,
    vigencia,
  }), [campusCodigoAtivo, isCampusScope, page, pageSize, search, vigencia]);

  const atasQuery = useQuery({
    queryKey: ['atas-registro-precos', atasParams],
    queryFn: () => atasRegistroPrecosService.list(atasParams),
    staleTime: 30_000,
  });

  const atasResult = atasQuery.data ?? { rows: [] as AtaRegistroPrecoRow[], count: 0 };
  const pageAtaKeys = useMemo(() => atasResult.rows.map((row) => row.ataKey), [atasResult.rows]);

  const adesaoResumoQuery = useQuery({
    queryKey: ['atas-adesao-resumo', pageAtaKeys],
    queryFn: () => atasRegistroPrecosService.listAdesaoResumoDasAtas(pageAtaKeys),
    enabled: pageAtaKeys.length > 0,
    staleTime: 60_000,
  });

  const itensMatchQuery = useQuery({
    queryKey: ['atas-itens-match', search, campusCodigoAtivo, pageAtaKeys],
    queryFn: () => atasRegistroPrecosService.listItensCorrespondentesDasAtas({
      ataKeys: pageAtaKeys,
      search,
      unidadeCodigo: campusCodigoAtivo,
    }),
    enabled: Boolean(search) && pageAtaKeys.length > 0,
    staleTime: 30_000,
  });

  const syncStatusQuery = useQuery({
    queryKey: ['atas-sync-status'],
    queryFn: () => atasRegistroPrecosService.getSyncStatus(),
    staleTime: 60_000,
  });

  const ultimaExecucao = syncStatusQuery.data?.ultimaExecucao ?? null;
  const ultimoSucesso = syncStatusQuery.data?.ultimoSucesso ?? null;

  const resetPage = () => setPage(1);
  const totalPages = Math.max(1, Math.ceil(atasResult.count / pageSize));
  const adesaoPorAta = adesaoResumoQuery.data ?? {};
  const itensMatchPorAta = itensMatchQuery.data ?? {};
  const colSpan = isCampusScope ? 5 : 4;

  const abrirCarona = (termo?: string, autoSearch = false) => {
    setCaronaState({
      open: true,
      term: (termo ?? searchInput).trim(),
      autoSearch,
    });
  };

  return (
    <div className="space-y-6 pb-10">
      <HeaderSubtitle>
        <span>Licitações / Atas de Registro de Preços</span>
      </HeaderSubtitle>
      <HeaderActions>
        <SyncStatusBar
          ultimoSucesso={ultimoSucesso?.finishedAt ?? ultimoSucesso?.startedAt ?? null}
          ultimaFalhou={ultimaExecucao?.status === 'error'}
          isLoading={syncStatusQuery.isLoading}
        />
      </HeaderActions>

      <FilterPanel title={null}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-12">
          <FilterField label="Buscar" className="md:col-span-2 xl:col-span-6">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                className="pl-9 pr-8"
                placeholder="Item, código CATMAT/CATSER, fornecedor, objeto ou nº da ata"
                aria-label="Buscar item ou ata"
              />
              {searchInput ? (
                <button
                  type="button"
                  onClick={() => { setSearchInput(''); setSearch(''); resetPage(); }}
                  aria-label="Limpar busca"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </FilterField>
          <FilterField label="Campus" className="xl:col-span-3">
            <Select value={campus} onValueChange={(value) => { setCampus(value); resetPage(); }}>
              <SelectTrigger aria-label="Campus"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={TODO_IFRN}>Todo o IFRN</SelectItem>
                {IFRN_CAMPUSES.map((item) => (
                  <SelectItem key={item.codigo} value={item.codigo}>{item.nome} ({item.codigo})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
          <FilterField label="Vigência" className="xl:col-span-3">
            <Select value={vigencia} onValueChange={(value) => { setVigencia(value as AtaVigenciaFilter); resetPage(); }}>
              <SelectTrigger aria-label="Vigência"><SelectValue /></SelectTrigger>
              <SelectContent>
                {vigenciaOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
        </div>
      </FilterPanel>

      <DataTablePanel>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ata / compra</TableHead>
              <TableHead>Objeto</TableHead>
              {isCampusScope ? <TableHead>Papel</TableHead> : null}
              <TableHead>Vigência</TableHead>
              <TableHead className="text-center">Aceita adesão?</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {atasQuery.isLoading ? (
              <TableRow>
                <TableCell colSpan={colSpan} className="py-10 text-center text-sm text-muted-foreground">
                  <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Carregando atas...
                </TableCell>
              </TableRow>
            ) : atasQuery.error ? (
              <TableRow>
                <TableCell colSpan={colSpan} className="py-10 text-center text-sm text-destructive">
                  Não foi possível carregar as atas: {atasQuery.error instanceof Error ? atasQuery.error.message : 'erro desconhecido'}
                </TableCell>
              </TableRow>
            ) : atasResult.rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={colSpan} className="py-10 text-center">
                  <div className="mx-auto max-w-md space-y-3">
                    <p className="text-sm text-muted-foreground">
                      {search
                        ? `Nenhuma ata ou item encontrado para "${search}" neste filtro.`
                        : 'Nenhuma ata encontrada neste filtro.'}
                    </p>
                    {search ? (
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {isCampusScope ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="gap-1.5"
                            onClick={() => { setCampus(TODO_IFRN); resetPage(); }}
                          >
                            <Building2 className="h-3.5 w-3.5" />
                            Procurar em todo o IFRN
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="default"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => abrirCarona(search, true)}
                        >
                          <Globe className="h-3.5 w-3.5" />
                          Buscar carona em outros órgãos
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            ) : atasResult.rows.map((ata, index) => {
              const papel = isCampusScope
                ? ata.unidadeGerenciadoraCodigo === campus
                  ? 'Gerenciador'
                  : ata.unidadesParticipantes.includes(campus)
                    ? 'Participante'
                    : ata.unidadesAderentes.includes(campus)
                      ? 'Aderente (carona)'
                      : '-'
                : null;
              const matches = search ? (itensMatchPorAta[ata.ataKey] ?? []) : [];
              const temMatches = search.length > 0 && matches.length > 0;
              const expandido = Boolean(expandedMatches[ata.ataKey]);
              const itensVisiveis = expandido ? matches : matches.slice(0, ITENS_INLINE_LIMITE);
              const ocultos = matches.length - itensVisiveis.length;

              return (
                <Fragment key={ata.ataKey}>
                  <TableRow
                    className={cn(
                      'cursor-pointer bg-card transition-colors hover:bg-muted/30',
                      temMatches && 'border-b-0',
                      index > 0 && search && 'border-t-2 border-border',
                    )}
                    onClick={() => setSelectedAtaKey(ata.ataKey)}
                  >
                    <TableCell className="text-xs align-top">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex shrink-0 items-center rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                          Ata
                        </span>
                        <span className="font-mono text-xs font-bold text-text-primary">{ata.numeroAta}</span>
                      </div>
                      <div className="mt-1 text-muted-foreground">{ata.numeroCompra ? `Compra ${ata.numeroCompra}/${ata.anoCompra ?? ''}` : '-'}</div>
                      <div className="text-muted-foreground">{campusNome(ata.unidadeGerenciadoraCodigo) ?? ata.unidadeGerenciadoraNome}</div>
                    </TableCell>
                    <TableCell className="max-w-[440px] align-top">
                      <div className="line-clamp-2 text-sm font-semibold text-text-primary">{resumirObjetoAta(ata.objeto)}</div>
                    </TableCell>
                    {isCampusScope ? <TableCell className="align-top text-xs text-muted-foreground">{papel}</TableCell> : null}
                    <TableCell className="align-top"><VigenciaBadge dias={diasParaVencerDe(ata.dataVigenciaFinal)} /></TableCell>
                    <TableCell className="align-top text-center">
                      <AtaAdesaoResumoCell
                        resumo={adesaoPorAta[ata.ataKey]}
                        isLoading={adesaoResumoQuery.isLoading}
                      />
                    </TableCell>
                  </TableRow>
                  {temMatches ? (
                    <TableRow className="bg-card hover:bg-card">
                      <TableCell colSpan={colSpan} className="px-4 pb-4 pt-0">
                        <div className="ml-2 overflow-hidden rounded-lg border border-border bg-muted/45 shadow-2xs sm:ml-6">
                          <div className="flex items-center justify-between gap-4 border-b border-border/80 bg-muted/80 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5 text-primary">
                              <CornerDownRight className="h-3.5 w-3.5 shrink-0" />
                              {matches.length} {matches.length === 1 ? 'item encontrado' : 'itens encontrados'} nesta ata
                            </span>
                            <div className="hidden items-center gap-6 sm:flex">
                              <span className="w-28 text-right">Valor unitário</span>
                              <span className="w-[195px] text-right">Adesão</span>
                            </div>
                          </div>
                          <div className="divide-y divide-border/70 bg-card">
                            {itensVisiveis.map((item) => (
                              <div
                                key={item.linhaKey}
                                role="button"
                                tabIndex={0}
                                onClick={() => setSelectedAtaKey(ata.ataKey)}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    setSelectedAtaKey(ata.ataKey);
                                  }
                                }}
                                className="flex cursor-pointer flex-col gap-2 px-3.5 py-2.5 transition-colors hover:bg-accent/50 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                              >
                                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                                  <span className="mt-0.5 inline-flex shrink-0 items-center rounded-md border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground">
                                    Item {item.numeroItem}
                                  </span>
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="line-clamp-2 text-xs font-medium leading-relaxed text-text-primary">
                                      <HighlightedText text={item.descricaoItem ?? '-'} query={search} />
                                    </div>
                                    <div className="text-[11px] text-muted-foreground">
                                      {item.codigoItem ? (
                                        <>
                                          Código <HighlightedText text={item.codigoItem} query={search} /> ·{' '}
                                        </>
                                      ) : null}
                                      <HighlightedText text={item.fornecedorNome ?? 'Fornecedor não informado'} query={search} />
                                    </div>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-4 pl-14 sm:shrink-0 sm:justify-end sm:gap-6 sm:pl-0">
                                  <div className="sm:w-28 sm:text-right">
                                    <div className="font-mono text-xs font-bold tabular-nums text-text-primary">
                                      {formatMoeda(item.valorUnitario)}
                                    </div>
                                    <div className="text-[10px] text-muted-foreground sm:hidden">valor unitário</div>
                                  </div>
                                  <div className="sm:w-[195px]">
                                    <AdesaoItemCell
                                      aceitaAdesao={item.aceitaAdesao}
                                      qtdLimiteAdesao={item.qtdLimiteAdesao ?? item.maximoAdesao}
                                      saldoAdesoes={item.saldoAdesoes}
                                      align="right"
                                    />
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                          {ocultos > 0 || expandido ? (
                            <div className="border-t border-border/70 bg-muted/50 px-3.5 py-1.5">
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setExpandedMatches((prev) => ({ ...prev, [ata.ataKey]: !expandido }));
                                }}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                              >
                                {expandido ? (
                                  <>
                                    <ChevronUp className="h-3.5 w-3.5" />
                                    Mostrar menos itens
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown className="h-3.5 w-3.5" />
                                    Ver mais {ocultos} {ocultos === 1 ? 'item encontrado' : 'itens encontrados'}
                                  </>
                                )}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : null}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>

        {search && atasResult.rows.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/20 px-4 py-2.5 text-xs text-muted-foreground">
            <span>Não encontrou o item que procurava?</span>
            <div className="flex flex-wrap items-center gap-2">
              {isCampusScope ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 text-xs"
                  onClick={() => { setCampus(TODO_IFRN); resetPage(); }}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  Procurar em todo o IFRN
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                onClick={() => abrirCarona(search, true)}
              >
                <Globe className="h-3.5 w-3.5" />
                Buscar "{search}" em outros órgãos (carona)
              </Button>
            </div>
          </div>
        ) : null}

        <TablePagination
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
          totalItems={atasResult.count}
          pageSize={pageSize}
          pageSizeOptions={[25, 50, 100]}
          onPageSizeChange={(size) => { setPageSize(size); resetPage(); }}
        />
      </DataTablePanel>

      <AtaDetalheSheet
        ataKey={selectedAtaKey}
        campus={campusCodigoAtivo}
        onOpenChange={(open) => {
          if (open) return;
          setSelectedAtaKey(null);
          if (searchParams.has('ata')) setSearchParams({}, { replace: true });
        }}
      />

      <CaronaSheet
        open={caronaState.open}
        initialTerm={caronaState.term}
        autoSearch={caronaState.autoSearch}
        onOpenChange={(open) => setCaronaState((prev) => ({ ...prev, open }))}
      />
    </div>
  );
}
