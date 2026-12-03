import type { ReactNode } from 'react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  PackageCheck,
  Search,
  Wallet,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { toast } from 'sonner';

import { HeaderActions, HeaderSubtitle } from '@/components/HeaderParts';
import { StatCard } from '@/components/StatCard';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { FilterPanel } from '@/components/design-system/FilterPanel';
import { SegmentedControl } from '@/components/design-system/SegmentedControl';
import { TablePagination } from '@/components/design-system/TablePagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { DEFAULT_PNCP_UASGS } from '@/lib/licitacoesPncp';
import type { AtaCaronaItem } from '@/lib/atasRegistroPrecos';
import {
  buildItensSaldoExportRows,
  diasParaVencerDe,
  formatDataCurta,
  formatMoeda,
  formatQuantidade,
  formatTempoDecorrido,
  formatVencimento,
  getItensSaldoExportFileName,
  getSaldoTone,
  getVigenciaTone,
  papelDaUnidade,
  valorEmpenhadoDe,
  type VigenciaTone,
} from '@/lib/atasSaldoView';
import { cn } from '@/lib/utils';
import {
  atasRegistroPrecosService,
  type AtaEmpenhoVinculo,
  type AtaItemSaldoEscopo,
  type AtaItemSaldoOrdem,
  type AtaItemSaldoRow,
  type AtaItemSaldoSituacao,
  type AtaRegistroPrecoRow,
} from '@/services/atasRegistroPrecos';

type Visao = 'itens' | 'atas' | 'carona';

const situacaoOptions: Array<{ value: AtaItemSaldoSituacao; label: string }> = [
  { value: 'todos', label: 'Todos os itens' },
  { value: 'com-saldo', label: 'Com saldo' },
  { value: 'saldo-baixo', label: 'Saldo baixo (< 20%)' },
  { value: 'sem-saldo', label: 'Sem saldo' },
  { value: 'vencendo-30', label: 'Vencendo em 30 dias' },
  { value: 'vencendo-90', label: 'Vencendo em 90 dias' },
];

const ordemOptions: Array<{ value: AtaItemSaldoOrdem; label: string }> = [
  { value: 'vencimento', label: 'Vence primeiro' },
  { value: 'valor-saldo', label: 'Maior saldo (R$)' },
  { value: 'menor-preco', label: 'Menor preço' },
  { value: 'descricao', label: 'Descrição (A-Z)' },
];

const vigenciaBadgeClass: Record<VigenciaTone, string> = {
  critical: 'border-destructive/30 bg-destructive/10 text-destructive',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  ok: 'border-border bg-muted/50 text-muted-foreground',
  expired: 'border-border bg-muted text-muted-foreground line-through',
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

function VigenciaBadge({ dias }: { dias: number | null }) {
  return (
    <Badge variant="outline" className={cn('whitespace-nowrap text-[11px] font-semibold', vigenciaBadgeClass[getVigenciaTone(dias)])}>
      {formatVencimento(dias)}
    </Badge>
  );
}

function SaldoCell({ row }: { row: AtaItemSaldoRow }) {
  const tone = getSaldoTone(row);
  if (tone === 'unknown') {
    return <span className="text-xs text-muted-foreground">Aguardando sincronização</span>;
  }
  const percent = Math.max(0, Math.min(100, Math.round((row.percentualSaldo ?? 0) * 100)));
  const bar = tone === 'empty' ? 'bg-muted-foreground/40' : tone === 'low' ? 'bg-warning' : 'bg-primary';
  return (
    <div className="min-w-[150px] space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className={cn('font-semibold tabular-nums', tone === 'empty' ? 'text-muted-foreground' : 'text-text-primary')}>
          {formatQuantidade(row.saldoEmpenho)}
          <span className="font-normal text-muted-foreground"> de {formatQuantidade(row.quantidadeRegistrada)}</span>
        </span>
        <span className="text-[11px] tabular-nums text-muted-foreground">{percent}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Saldo restante" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div className={cn('h-full rounded-full', bar)} style={{ width: `${percent}%` }} />
      </div>
      <div className="text-[11px] tabular-nums text-muted-foreground">
        {formatMoeda(row.valorSaldo)} a empenhar · {formatMoeda(valorEmpenhadoDe(row))} empenhado
      </div>
    </div>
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

function EmpenhosDaAta({ ataKey, campus }: { ataKey: string; campus: string }) {
  const { data: empenhos = [], isLoading, error } = useQuery({
    queryKey: ['atas-empenhos-ata', ataKey],
    queryFn: () => atasRegistroPrecosService.listEmpenhosDaAta(ataKey),
    staleTime: 60_000,
  });
  const temProvavel = empenhos.some((empenho) => empenho.origem === 'provavel');

  return (
    <section className="space-y-2" aria-label="Empenhos desta ata">
      <h3 className="text-sm font-semibold text-text-primary">Empenhos desta ata</h3>
      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</div>
      ) : error ? (
        <p className="text-sm text-destructive">Não foi possível carregar os empenhos: {error instanceof Error ? error.message : 'erro desconhecido'}</p>
      ) : empenhos.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma nota de empenho ligada a esta ata.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Empenho</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead className="text-right">Liquidado</TableHead>
                <TableHead className="text-right">Pago</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {empenhos.map((empenho: AtaEmpenhoVinculo) => (
                <TableRow
                  key={`${empenho.ugEmitente}-${empenho.empenho}-${empenho.numeroItem ?? ''}`}
                  className={empenho.ugEmitente === campus ? 'bg-primary/[0.04]' : undefined}
                >
                  <TableCell className="text-xs tabular-nums">{empenho.numeroItem ?? '-'}</TableCell>
                  <TableCell className="text-xs">
                    <div className="flex items-center gap-1.5 font-medium text-text-primary">
                      {empenho.empenho}
                      {empenho.origem === 'provavel' ? <Badge variant="outline" className="text-[10px]">provável</Badge> : null}
                    </div>
                    <div className="text-muted-foreground">
                      {campusNome(empenho.ugEmitente) ?? empenho.ugEmitente ?? '-'}
                      {empenho.dataEmissao ? ` · ${formatDataCurta(empenho.dataEmissao)}` : ''}
<<<<<<< HEAD
                      {empenho.contrato ? ` · Contrato ${empenho.contrato}` : ''}
=======
>>>>>>> 62384109d59a1568d42506a21c7182e656555b35
                      {empenho.quantidade != null ? ` · ${formatQuantidade(empenho.quantidade)} un.` : ''}
                    </div>
                  </TableCell>
                  <TableCell className="text-right text-xs tabular-nums">
                    {formatMoeda(empenho.valorItem ?? empenho.valorEmpenho)}
                    {empenho.valorItem != null && empenho.valorEmpenho != null && empenho.valorEmpenho !== empenho.valorItem ? (
                      <div className="text-muted-foreground">NE: {formatMoeda(empenho.valorEmpenho)}</div>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{empenho.naBaseSiafi ? formatMoeda(empenho.valorLiquidado) : 'fora da base SIAFI'}</TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{empenho.naBaseSiafi ? formatMoeda(empenho.valorPago) : '-'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">
<<<<<<< HEAD
        Origem do vínculo: NE registrada no Contratos.gov, sozinha (com a licitação e o item da compra) ou dentro do contrato.
=======
        Origem do vínculo: NE registrada no Contratos.gov com a licitação e o item da compra.
>>>>>>> 62384109d59a1568d42506a21c7182e656555b35
        {temProvavel ? ' As marcadas como provável foram achadas pelo texto da NE no SIAFI (pregão, UASG e item citados), sem registro no Contratos.gov.' : ''}
        {' '}Liquidado e pago vêm da base SIAFI do sistema.
      </p>
    </section>
  );
}

function AtaDetalheSheet({
  ataKey,
  campus,
  onOpenChange,
}: {
  ataKey: string | null;
  campus: string;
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
                      <TableHead className="text-right">Registrado</TableHead>
                      <TableHead>Saldo</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {itens.map(({ item, unidades }) => (
                      <Fragment key={item.itemKey}>
                        <TableRow className="bg-muted/30">
                          <TableCell colSpan={4} className="py-2">
                            <div className="text-sm font-semibold text-text-primary">
                              Item {item.numeroItem} · {item.descricaoItem ?? '-'}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {item.fornecedorNome ?? 'Fornecedor não informado'} · {formatMoeda(item.valorUnitario)} por unidade
                              {item.codigoItem ? ` · código ${item.codigoItem}` : ''}
                            </div>
                          </TableCell>
                        </TableRow>
                        {unidades.length === 0 ? (
                          <TableRow>
                            <TableCell />
                            <TableCell colSpan={3} className="text-xs text-muted-foreground">
                              Saldo por unidade ainda não sincronizado.
                            </TableCell>
                          </TableRow>
                        ) : unidades.map((unidade) => (
                          <TableRow key={unidade.linhaKey} className={unidade.unidadeCodigo === campus ? 'bg-primary/[0.04]' : undefined}>
                            <TableCell />
                            <TableCell className="text-xs">
                              <div className="font-medium text-text-primary">
                                {campusNome(unidade.unidadeCodigo) ?? unidade.unidadeNome ?? unidade.unidadeCodigo}
                                {unidade.unidadeCodigo === campus ? <span className="ml-1 text-primary">(seu campus)</span> : null}
                              </div>
                              <div className="text-muted-foreground">{unidade.unidadeCodigo} · {papelDaUnidade(unidade.tipoUnidade)}</div>
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">{formatQuantidade(unidade.quantidadeRegistrada)}</TableCell>
                            <TableCell><SaldoCell row={unidade} /></TableCell>
                          </TableRow>
                        ))}
                      </Fragment>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {ataKey ? <EmpenhosDaAta ataKey={ataKey} campus={campus} /> : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Ata sem itens sincronizados.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function CaronaPanel({ search }: { search: string }) {
  const [termo, setTermo] = useState<string | null>(null);
  const { data, isFetching, error } = useQuery({
    queryKey: ['atas-carona', termo],
    queryFn: () => atasRegistroPrecosService.buscarCarona(termo ?? ''),
    enabled: Boolean(termo),
    staleTime: 10 * 60_000,
    retry: false,
  });

  const itens: AtaCaronaItem[] = data?.itens ?? [];

  return (
    <DataTablePanel
      title="Atas de outros órgãos (carona)"
      description="Itens de atas vigentes de qualquer órgão com o mesmo código CATMAT/CATSER, do menor para o maior preço. A consulta vai ao Compras.gov na hora."
      actions={(
        <Button type="button" size="sm" className="gap-2" onClick={() => setTermo(search.trim())} disabled={!search.trim() || isFetching}>
          {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Buscar em outros órgãos
        </Button>
      )}
    >
      {!termo ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          Digite o item na busca acima (por exemplo, "botijão de gás" ou o código CATMAT) e clique em "Buscar em outros órgãos".
        </p>
      ) : isFetching ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Consultando o Compras.gov...
        </div>
      ) : error ? (
        <p className="px-4 py-8 text-center text-sm text-destructive">
          {error instanceof Error ? error.message : 'Não foi possível consultar o Compras.gov agora.'}
        </p>
      ) : itens.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          {data?.codigos.length
            ? `Nenhuma ata vigente encontrada para o(s) código(s) ${data.codigos.join(', ')}.`
            : 'Não achei o código CATMAT/CATSER desse item nas atas do IFRN. Tente buscar pelo código.'}
        </p>
      ) : (
        <>
          <p className="px-4 pb-2 text-xs text-muted-foreground">
            Códigos consultados: {data?.codigos.join(', ')} · {itens.length} item(ns). Confirme no PNCP se a ata aceita adesão e o saldo disponível antes de pedir a carona.
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Órgão gerenciador</TableHead>
                <TableHead>Fornecedor</TableHead>
                <TableHead className="text-right">Valor unitário</TableHead>
                <TableHead className="text-right">Máx. adesão</TableHead>
                <TableHead>Vigência</TableHead>
                <TableHead className="text-right">Ata</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {itens.map((item) => (
                <TableRow key={item.chave}>
                  <TableCell className="max-w-[320px]">
                    <div className="line-clamp-2 text-sm text-text-primary">{item.descricaoItem ?? '-'}</div>
                    <div className="text-xs text-muted-foreground">Código {item.codigoItem ?? '-'} · item {item.numeroItem}</div>
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="text-text-primary">{item.unidadeGerenciadoraNome ?? '-'}</div>
                    <div className="text-muted-foreground">UASG {item.unidadeGerenciadoraCodigo} · Ata {item.numeroAta}</div>
                  </TableCell>
                  <TableCell className="text-xs">{item.fornecedorNome ?? '-'}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatMoeda(item.valorUnitario)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatQuantidade(item.maximoAdesao)}</TableCell>
                  <TableCell><VigenciaBadge dias={diasParaVencerDe(item.dataVigenciaFinal)} /></TableCell>
                  <TableCell className="text-right">
                    {item.linkAtaPncp ? (
                      <Button asChild variant="ghost" size="icon" className="h-8 w-8">
                        <a href={item.linkAtaPncp} target="_blank" rel="noreferrer" aria-label="Abrir ata no PNCP"><ExternalLink className="h-4 w-4" /></a>
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </DataTablePanel>
  );
}

export default function AtasRegistroPrecos() {
  const { userCampus } = useAuth();
  const [campus, setCampus] = useState(userCampus?.codigo ?? DEFAULT_PNCP_UASGS[0]);
  const [visao, setVisao] = useState<Visao>('itens');
  const [escopo, setEscopo] = useState<AtaItemSaldoEscopo>('campus');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [situacao, setSituacao] = useState<AtaItemSaldoSituacao>('todos');
  const [ordem, setOrdem] = useState<AtaItemSaldoOrdem>('vencimento');
  const [incluirVencidas, setIncluirVencidas] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [searchParams, setSearchParams] = useSearchParams();
  // Vindo da tela de Pregões ("Ver saldo"), abre direto o detalhe da ata.
  const [selectedAtaKey, setSelectedAtaKey] = useState<string | null>(() => searchParams.get('ata'));
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (userCampus?.codigo) setCampus(userCampus.codigo);
  }, [userCampus?.codigo]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const campusLabel = campusNome(campus) ?? campus;

  const itensParams = useMemo(() => ({
    escopo,
    unidadeCodigo: campus,
    search,
    situacao,
    ordem,
    incluirVencidas,
    page,
    pageSize,
  }), [campus, escopo, incluirVencidas, ordem, page, pageSize, search, situacao]);

  const itensQuery = useQuery({
    queryKey: ['atas-itens-saldo', itensParams],
    queryFn: () => atasRegistroPrecosService.listItensSaldo(itensParams),
    enabled: visao === 'itens',
    staleTime: 30_000,
  });

  const atasParams = useMemo(() => ({
    page,
    pageSize,
    uasgCodigo: campus,
    vinculo: 'qualquer-vinculo' as const,
    search,
    apenasVigentes: !incluirVencidas,
  }), [campus, incluirVencidas, page, pageSize, search]);

  const atasQuery = useQuery({
    queryKey: ['atas-registro-precos', atasParams],
    queryFn: () => atasRegistroPrecosService.list(atasParams),
    enabled: visao === 'atas',
    staleTime: 30_000,
  });

  const indicadoresQuery = useQuery({
    queryKey: ['atas-indicadores', campus],
    queryFn: () => atasRegistroPrecosService.getIndicadores(campus),
    staleTime: 60_000,
  });

  const syncStatusQuery = useQuery({
    queryKey: ['atas-sync-status'],
    queryFn: () => atasRegistroPrecosService.getSyncStatus(),
    staleTime: 60_000,
  });

  const indicadores = indicadoresQuery.data;
  const ultimaExecucao = syncStatusQuery.data?.ultimaExecucao ?? null;
  const ultimoSucesso = syncStatusQuery.data?.ultimoSucesso ?? null;

  const resetPage = () => setPage(1);

  const aplicarAtalho = (proximaVisao: Visao, proximaSituacao: AtaItemSaldoSituacao) => {
    setVisao(proximaVisao);
    setEscopo('campus');
    setSituacao(proximaSituacao);
    resetPage();
  };


  const handleExport = async () => {
    setIsExporting(true);
    try {
      const { rows } = await atasRegistroPrecosService.listItensSaldo({ ...itensParams, page: 1, pageSize: 5000 });
      const exportRows = buildItensSaldoExportRows(rows, escopo);
      const worksheet = XLSX.utils.json_to_sheet(exportRows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Itens de atas');
      XLSX.writeFile(workbook, getItensSaldoExportFileName(escopo, escopo === 'campus' ? campus : null));
      toast.success(`${exportRows.length} item(ns) exportado(s).`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível exportar.');
    } finally {
      setIsExporting(false);
    }
  };

  const itensResult = itensQuery.data ?? { rows: [], count: 0 };
  const atasResult = atasQuery.data ?? { rows: [] as AtaRegistroPrecoRow[], count: 0 };
  const total = visao === 'atas' ? atasResult.count : itensResult.count;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const isCampusScope = escopo === 'campus';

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

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button type="button" className="text-left" onClick={() => { setVisao('atas'); resetPage(); }} aria-label="Ver atas vigentes do campus">
          <StatCard title="Atas vigentes" value={indicadores?.atasVigentes ?? 0} subtitle={`em que ${campusLabel} tem saldo registrado`} icon={FileText} stitchColor="vibrant-blue" isLoading={indicadoresQuery.isLoading} />
        </button>
        <button type="button" className="text-left" onClick={() => aplicarAtalho('itens', 'com-saldo')} aria-label="Ver itens com saldo">
          <StatCard title="Itens com saldo" value={indicadores?.itensComSaldo ?? 0} subtitle={`${formatMoeda(indicadores?.valorSaldo ?? 0)} a empenhar · ${formatMoeda(indicadores?.valorEmpenhado ?? 0)} já empenhado`} icon={Wallet} stitchColor="emerald-green" isLoading={indicadoresQuery.isLoading} />
        </button>
        <button type="button" className="text-left" onClick={() => aplicarAtalho('itens', 'saldo-baixo')} aria-label="Ver itens com saldo baixo">
          <StatCard title="Saldo baixo" value={indicadores?.itensSaldoBaixo ?? 0} subtitle="itens com menos de 20% do registrado" icon={PackageCheck} stitchColor="amber" isLoading={indicadoresQuery.isLoading} />
        </button>
        <button type="button" className="text-left" onClick={() => aplicarAtalho('itens', 'vencendo-90')} aria-label="Ver itens de atas vencendo em 90 dias">
          <StatCard title="Vencendo em 90 dias" value={indicadores?.atasVencendo90 ?? 0} subtitle="atas para planejar a renovação" icon={CalendarClock} stitchColor="red-500" isLoading={indicadoresQuery.isLoading} />
        </button>
      </div>

      <FilterPanel
        title="Encontrar item"
        actions={(
          <SegmentedControl<Visao>
            aria-label="Visão"
            value={visao}
            onChange={(value) => { setVisao(value); resetPage(); }}
            options={[
              { value: 'itens', label: 'Itens' },
              { value: 'atas', label: 'Atas' },
              { value: 'carona', label: 'Carona' },
            ]}
          />
        )}
      >
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-12">
          <FilterField label="Buscar" className="md:col-span-2 xl:col-span-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                className="pl-9"
                placeholder="Item, código CATMAT/CATSER, fornecedor ou nº da ata"
                aria-label="Buscar item"
              />
            </div>
          </FilterField>
          <FilterField label="Campus" className="xl:col-span-3">
            <Select value={campus} onValueChange={(value) => { setCampus(value); resetPage(); }}>
              <SelectTrigger aria-label="Campus"><SelectValue /></SelectTrigger>
              <SelectContent>
                {IFRN_CAMPUSES.map((item) => (
                  <SelectItem key={item.codigo} value={item.codigo}>{item.nome} ({item.codigo})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
          {visao === 'itens' ? (
            <>
              <FilterField label="Situação" className="xl:col-span-2">
                <Select value={situacao} onValueChange={(value) => { setSituacao(value as AtaItemSaldoSituacao); resetPage(); }}>
                  <SelectTrigger aria-label="Situação"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {situacaoOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </FilterField>
              <FilterField label="Ordenar" className="xl:col-span-2">
                <Select value={ordem} onValueChange={(value) => { setOrdem(value as AtaItemSaldoOrdem); resetPage(); }}>
                  <SelectTrigger aria-label="Ordenar"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ordemOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </FilterField>
            </>
          ) : null}
        </div>
        {visao !== 'carona' ? (
          <div className="mt-3 flex flex-wrap items-center gap-4">
            {visao === 'itens' ? (
              <SegmentedControl<AtaItemSaldoEscopo>
                aria-label="Escopo"
                value={escopo}
                onChange={(value) => { setEscopo(value); resetPage(); }}
                options={[
                  { value: 'campus', label: `Saldo de ${campusLabel}` },
                  { value: 'ifrn', label: 'Todas as atas do IFRN' },
                ]}
              />
            ) : null}
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Switch checked={incluirVencidas} onCheckedChange={(checked) => { setIncluirVencidas(checked); resetPage(); }} aria-label="Incluir atas vencidas" />
              Incluir atas vencidas
            </label>
          </div>
        ) : null}
      </FilterPanel>

      {visao === 'carona' ? <CaronaPanel search={searchInput} /> : null}

      {visao === 'itens' ? (
        <DataTablePanel
          title={isCampusScope ? `Itens de atas com saldo para ${campusLabel}` : 'Itens de atas gerenciadas pelo IFRN'}
          description={isCampusScope
            ? `${itensResult.count} item(ns) no filtro atual · empenhado = registrado − saldo para empenho, informado pelo Compras.gov`
            : `${itensResult.count} item(ns) no filtro atual`}
          actions={(
            <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => void handleExport()} disabled={isExporting || itensResult.count === 0}>
              {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Exportar
            </Button>
          )}
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Ata</TableHead>
                <TableHead>Fornecedor</TableHead>
                <TableHead className="text-right">Valor unitário</TableHead>
                {isCampusScope ? <TableHead>Saldo do campus</TableHead> : <TableHead className="text-right">Qtd. homologada</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {itensQuery.isLoading ? (
                <TableRow><TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Carregando itens...</TableCell></TableRow>
              ) : itensQuery.error ? (
                <TableRow><TableCell colSpan={5} className="py-10 text-center text-sm text-destructive">Não foi possível carregar os itens: {itensQuery.error instanceof Error ? itensQuery.error.message : 'erro desconhecido'}</TableCell></TableRow>
              ) : itensResult.rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                    {search
                      ? 'Nenhum item encontrado. Tente a aba Carona para procurar em atas de outros órgãos.'
                      : isCampusScope
                        ? `Nenhum item de ata com saldo registrado para ${campusLabel} neste filtro.`
                        : 'Nenhum item encontrado neste filtro.'}
                  </TableCell>
                </TableRow>
              ) : itensResult.rows.map((row) => (
                <TableRow key={row.linhaKey} className="cursor-pointer" onClick={() => setSelectedAtaKey(row.ataKey)}>
                  <TableCell className="max-w-[360px]">
                    <div className="line-clamp-2 text-sm font-medium text-text-primary">{row.descricaoItem ?? '-'}</div>
                    <div className="text-xs text-muted-foreground">Item {row.numeroItem}{row.codigoItem ? ` · código ${row.codigoItem}` : ''}</div>
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="font-medium text-text-primary">{row.numeroAta}</div>
                    <div className="text-muted-foreground">{campusNome(row.unidadeGerenciadoraCodigo) ?? row.unidadeGerenciadoraNome ?? row.unidadeGerenciadoraCodigo}</div>
                    <div className="mt-1"><VigenciaBadge dias={row.diasParaVencer} /></div>
                  </TableCell>
                  <TableCell className="max-w-[220px] text-xs">{row.fornecedorNome ?? '-'}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatMoeda(row.valorUnitario)}</TableCell>
                  {isCampusScope ? (
                    <TableCell><SaldoCell row={row} /></TableCell>
                  ) : (
                    <TableCell className="text-right tabular-nums">{formatQuantidade(row.quantidadeHomologada)}</TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <TablePagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={itensResult.count}
            pageSize={pageSize}
            pageSizeOptions={[25, 50, 100]}
            onPageSizeChange={(size) => { setPageSize(size); resetPage(); }}
          />
        </DataTablePanel>
      ) : null}

      {visao === 'atas' ? (
        <DataTablePanel title={`Atas com participação de ${campusLabel}`} description={`${atasResult.count} ata(s) no filtro atual`}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ata / compra</TableHead>
                <TableHead>Objeto</TableHead>
                <TableHead>Papel do campus</TableHead>
                <TableHead>Vigência</TableHead>
                <TableHead className="text-right">Itens</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {atasQuery.isLoading ? (
                <TableRow><TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Carregando atas...</TableCell></TableRow>
              ) : atasResult.rows.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">Nenhuma ata encontrada neste filtro.</TableCell></TableRow>
              ) : atasResult.rows.map((ata) => {
                const papel = ata.unidadeGerenciadoraCodigo === campus
                  ? 'Gerenciador'
                  : ata.unidadesParticipantes.includes(campus)
                    ? 'Participante'
                    : ata.unidadesAderentes.includes(campus)
                      ? 'Aderente (carona)'
                      : '-';
                return (
                  <TableRow key={ata.ataKey} className="cursor-pointer" onClick={() => setSelectedAtaKey(ata.ataKey)}>
                    <TableCell className="text-xs">
                      <div className="font-medium text-text-primary">{ata.numeroAta}</div>
                      <div className="text-muted-foreground">{ata.numeroCompra ? `Compra ${ata.numeroCompra}/${ata.anoCompra ?? ''}` : '-'}</div>
                      <div className="text-muted-foreground">{campusNome(ata.unidadeGerenciadoraCodigo) ?? ata.unidadeGerenciadoraNome}</div>
                    </TableCell>
                    <TableCell className="max-w-[420px]"><div className="line-clamp-2 text-sm">{ata.objeto ?? '-'}</div></TableCell>
                    <TableCell className="text-xs">{papel}</TableCell>
                    <TableCell><VigenciaBadge dias={diasParaVencerDe(ata.dataVigenciaFinal)} /></TableCell>
                    <TableCell className="text-right tabular-nums">{ata.totalItens}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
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
      ) : null}

      <AtaDetalheSheet
        ataKey={selectedAtaKey}
        campus={campus}
        onOpenChange={(open) => {
          if (open) return;
          setSelectedAtaKey(null);
          if (searchParams.has('ata')) setSearchParams({}, { replace: true });
        }}
      />
    </div>
  );
}
