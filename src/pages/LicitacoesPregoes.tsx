import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ExternalLink,
  FileText,
  Loader2,
  Search,
} from 'lucide-react';

import { HeaderActions, HeaderSubtitle } from '@/components/HeaderParts';
import { HeaderSyncStatus } from '@/components/HeaderSyncStatus';
import { BOTAO_MINUTA_CLASSE, MinutaContratoButton } from '@/components/licitacoes/MinutaContratoButton';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { FilterPanel } from '@/components/design-system/FilterPanel';
import { SegmentedControl } from '@/components/design-system/SegmentedControl';
import { TablePagination } from '@/components/design-system/TablePagination';
import { MobileCardList, MobileDataCard } from '@/components/design-system/ResponsiveDataView';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { formatDataCurta, formatMoeda, formatQuantidade, formatTempoDecorrido } from '@/lib/atasSaldoView';
import { FASE_PREGAO_LABEL, calcularEconomia, formatSessaoPregao, getFasePregao, type FasePregao } from '@/lib/licitacoesPncp';
import { cn } from '@/lib/utils';
import { baixarArquivo, gerarMinutasAtaDoPregao, podeGerarMinutasAta } from '@/services/minutasAtaRegistroPrecos';
import {
  getLicitacaoLinks,
  isPregaoDeOutroOrgao,
  licitacoesPncpService,
  type LicitacaoPncpRow,
  type PregaoFaseFiltro,
  type PregaoItem,
} from '@/services/licitacoesPncp';

const TODO_IFRN = 'ifrn';

const faseOptions: Array<{ value: PregaoFaseFiltro; label: string }> = [
  { value: 'todas', label: 'Todos' },
  { value: 'propostas', label: 'Recebendo propostas' },
  { value: 'julgamento', label: 'Em julgamento' },
  { value: 'homologado', label: 'Homologados' },
  { value: 'cancelado', label: 'Revogados/suspensos' },
];

const faseBadgeClass: Record<FasePregao, string> = {
  propostas: 'border-primary/30 bg-primary/10 text-primary',
  julgamento: 'border-warning/30 bg-warning/10 text-warning',
  homologado: 'border-success/30 bg-success/10 text-success',
  cancelado: 'border-border bg-muted text-muted-foreground',
  suspenso: 'border-destructive/30 bg-destructive/10 text-destructive',
  'sem-data': 'border-border bg-muted/50 text-muted-foreground',
};

function campusNome(codigo: string | null | undefined) {
  return IFRN_CAMPUSES.find((campus) => campus.codigo === codigo)?.nome ?? null;
}

function formatPercentual(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  return `${(value * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
}

function numeroPregao(row: Pick<LicitacaoPncpRow, 'numeroCompra' | 'anoCompra'>) {
  return row.numeroCompra ? `${row.numeroCompra}/${row.anoCompra}` : `-/${row.anoCompra}`;
}

function FilterField({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <span className="font-ui text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">{label}</span>
      {children}
    </div>
  );
}

function FaseBadge({ row }: { row: LicitacaoPncpRow }) {
  const fase = getFasePregao(row);
  return (
    <Badge variant="outline" className={cn('whitespace-nowrap text-[11px] font-semibold', faseBadgeClass[fase])}>
      {FASE_PREGAO_LABEL[fase]}
    </Badge>
  );
}

function EconomiaCell({ row }: { row: LicitacaoPncpRow }) {
  if (!row.valorTotalHomologado) {
    return <span className="text-xs text-muted-foreground">{formatMoeda(row.valorTotalEstimado)} estimado</span>;
  }
  const economia = calcularEconomia([{ valorTotalEstimado: row.valorTotalEstimado, valorTotalHomologado: row.valorTotalHomologado }]);
  return (
    <div className="text-right">
      <div className="font-semibold tabular-nums text-text-primary">{formatMoeda(row.valorTotalHomologado)}</div>
      <div className="text-[11px] tabular-nums text-muted-foreground">
        de {formatMoeda(row.valorTotalEstimado)}
        {economia.percentual !== null && economia.percentual > 0 ? <span className="ml-1 text-success">−{formatPercentual(economia.percentual)}</span> : null}
      </div>
    </div>
  );
}

function SyncStatusBar({ ultimoSucesso, ultimaFalhou, isLoading }: { ultimoSucesso: string | null; ultimaFalhou: boolean; isLoading: boolean }) {
  const decorrido = formatTempoDecorrido(ultimoSucesso);
  return (
    <HeaderSyncStatus data-testid="pregoes-sync-status">
      {isLoading ? 'Verificando atualização...' : decorrido ? `Dados atualizados ${decorrido}` : 'Ainda sem sincronização registrada'}
      {ultimaFalhou ? (
        <span className="ml-2 inline-flex items-center gap-1 text-warning">
          <AlertTriangle className="h-3.5 w-3.5" />
          última tentativa falhou
        </span>
      ) : null}
    </HeaderSyncStatus>
  );
}

function ItemResultadoRow({ item }: { item: PregaoItem }) {
  const economia = calcularEconomia([{ valorTotalEstimado: item.valorTotalEstimado, valorTotalHomologado: item.valorTotalHomologado }]);
  const vencedor = item.resultados[0];
  return (
    <TableRow>
      <TableCell className="max-w-[300px] align-top">
        <div className="line-clamp-2 text-sm font-medium text-text-primary">{item.numeroItem}. {item.descricao ?? '-'}</div>
        <div className="text-xs text-muted-foreground">
          {formatQuantidade(item.quantidade)} {item.unidadeMedida ?? ''} · {item.situacaoItem ?? 'sem situação'}
        </div>
      </TableCell>
      <TableCell className="align-top text-xs">
        {vencedor ? (
          <>
            <div className="text-text-primary">{vencedor.fornecedorNome ?? '-'}</div>
            <div className="text-muted-foreground">{vencedor.porteFornecedor ? `${vencedor.porteFornecedor} · ` : ''}{vencedor.fornecedorNi ?? ''}</div>
            {item.resultados.length > 1 ? <div className="text-muted-foreground">+{item.resultados.length - 1} fornecedor(es) no cadastro reserva</div> : null}
          </>
        ) : (
          <span className="text-muted-foreground">{item.temResultado ? 'Resultado ainda não sincronizado' : 'Sem resultado'}</span>
        )}
      </TableCell>
      <TableCell className="text-right align-top text-xs tabular-nums">
        <div>{formatMoeda(item.valorUnitarioEstimado)}</div>
        <div className="text-muted-foreground">estimado</div>
      </TableCell>
      <TableCell className="text-right align-top text-xs tabular-nums">
        {vencedor ? (
          <>
            <div className="font-semibold text-text-primary">{formatMoeda(vencedor.valorUnitarioHomologado)}</div>
            {economia.percentual !== null && economia.percentual > 0 ? <div className="text-success">−{formatPercentual(economia.percentual)}</div> : null}
          </>
        ) : '-'}
      </TableCell>
    </TableRow>
  );
}

function ExecucaoSection({ pregao }: { pregao: LicitacaoPncpRow }) {
  const homologado = getFasePregao(pregao) === 'homologado';
  const { data, isLoading, error } = useQuery({
    queryKey: ['pregao-execucao', pregao.numeroControlePncp],
    queryFn: () => licitacoesPncpService.getExecucao(pregao.numeroControlePncp),
    enabled: homologado,
    staleTime: 60_000,
  });

  if (!homologado) return null;

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-text-primary">{isPregaoDeOutroOrgao(pregao) ? 'Execução no IFRN' : 'Execução (empenhado × a empenhar)'}</h3>
      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</div>
      ) : error ? (
        <p className="text-sm text-destructive">Não foi possível carregar: {error instanceof Error ? error.message : 'erro desconhecido'}</p>
      ) : data ? (
        <>
          <div className={cn('grid gap-3', data.aEmpenhar === null ? 'sm:grid-cols-3' : 'sm:grid-cols-4')}>
            {[
              ['Empenhado', data.empenhado],
              ...(data.aEmpenhar === null ? [] : [['A empenhar', data.aEmpenhar]]),
              ['Liquidado', data.liquidado],
              ['Pago', data.pago],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-border p-3">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
                <div className="font-semibold tabular-nums">{formatMoeda(value as number | null)}</div>
              </div>
            ))}
          </div>
          {data.empenhos.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma nota de empenho ligada a este pregão.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Empenho</TableHead>
                    <TableHead>Favorecido</TableHead>
                    <TableHead className="text-right">Empenhado</TableHead>
                    <TableHead className="text-right">Liquidado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.empenhos.map((empenho) => (
                    <TableRow key={empenho.empenho}>
                      <TableCell className="text-xs">
                        <div className="flex items-center gap-1.5 font-medium text-text-primary">
                          {empenho.empenhoResumido ?? empenho.empenho}
                          {empenho.origem === 'provavel' ? <Badge variant="outline" className="text-[10px]">provável</Badge> : null}
                        </div>
                        <div className="text-muted-foreground">
                          {campusNome(empenho.ugEmitente) ?? empenho.ugEmitente ?? '-'} · {formatDataCurta(empenho.dataEmissao)}
                          {empenho.contrato ? ` · Contrato ${empenho.contrato}` : ''}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[220px] text-xs">{empenho.favorecidoNome ?? empenho.observacao ?? '-'}</TableCell>
                      <TableCell className="text-right text-xs tabular-nums">{formatMoeda(empenho.valor)}</TableCell>
                      <TableCell className="text-right text-xs tabular-nums">{empenho.naBaseLocal ? formatMoeda(empenho.valorLiquidado) : 'fora da base SIAFI'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}

function MinutasAtaButton({ pregao, itens }: { pregao: LicitacaoPncpRow; itens: PregaoItem[] }) {
  const gerar = useMutation({
    mutationFn: () => gerarMinutasAtaDoPregao(pregao, itens),
    onSuccess: (resultado) => {
      baixarArquivo(resultado.blob, resultado.nomeArquivo);
      const semCadastro = resultado.minutas.filter((m) => !m.comCadastro).length;
      if (semCadastro) toast.warning(`Não foi possível consultar a Receita para ${semCadastro} fornecedor(es); endereço e representante ficaram para preencher.`);
      toast.success(
        resultado.minutas.length === 1
          ? `Minuta da ata ${resultado.minutas[0].numeroAta} gerada.`
          : `${resultado.minutas.length} minutas geradas (atas ${resultado.minutas[0].numeroAta} a ${resultado.minutas[resultado.minutas.length - 1].numeroAta}).`,
      );
    },
    onError: (erro) => toast.error(erro instanceof Error ? erro.message : 'Não foi possível gerar as minutas.'),
  });
  if (!podeGerarMinutasAta(pregao, itens)) return null;
  return (
    <Button size="sm" variant="outline" className={`gap-2 ${BOTAO_MINUTA_CLASSE}`} onClick={() => gerar.mutate()} disabled={gerar.isPending} title="Gera as minutas de ata (modelo AGU), uma por fornecedor vencedor">
      {gerar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
      Minutas de ata
    </Button>
  );
}

function PregaoDetalheSheet({ pregao, abrindo = null, onOpenChange }: {
  pregao: LicitacaoPncpRow | null;
  /** Número de controle vindo de um link: o painel já abre, em carregamento, antes de o pregão chegar. */
  abrindo?: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const controle = pregao?.numeroControlePncp ?? abrindo;
  const { data, isLoading, error } = useQuery({
    queryKey: ['pregao-detalhe', controle],
    queryFn: () => licitacoesPncpService.getDetalhe(controle ?? ''),
    enabled: Boolean(controle),
    staleTime: 60_000,
  });

  const links = pregao ? getLicitacaoLinks(pregao) : null;
  const outroOrgao = pregao ? isPregaoDeOutroOrgao(pregao) : false;
  const itens = data?.itens ?? [];
  const comVencedor = itens.filter((item) => item.resultados.length > 0).length;

  return (
    <Sheet open={Boolean(controle)} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <SheetHeader className="flex-row items-baseline gap-2 space-y-0 border-b border-border px-6 py-4 pr-12 text-left">
          <SheetTitle className="shrink-0 whitespace-nowrap">Pregão {pregao ? numeroPregao(pregao) : ''}</SheetTitle>
          <SheetDescription className="min-w-0 truncate text-xs sm:text-sm">
            {pregao ? `${campusNome(pregao.uasgCodigo) ?? pregao.uasgNome ?? ''} · UASG ${pregao.uasgCodigo ?? '-'}` : ''}
          </SheetDescription>
        </SheetHeader>
        {pregao ? (
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            <div className="flex flex-wrap items-center gap-2">
              <FaseBadge row={pregao} />
              {pregao.srp ? <Badge variant="outline" className="text-[11px]">Registro de preços</Badge> : null}
              <span className="text-xs text-muted-foreground">Sessão {formatSessaoPregao(pregao.dataEncerramentoProposta)}</span>
              {pregao.processo ? <span className="text-xs text-muted-foreground">· Processo {pregao.processo}</span> : null}
            </div>
            {pregao.objetoCompra ? <p className="text-sm leading-6 text-text-primary">{pregao.objetoCompra}</p> : null}
            {/* Ações (verde) na primeira linha e links (branco) na segunda; no celular, duas colunas iguais. */}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {isLoading || outroOrgao ? null : <MinutasAtaButton pregao={pregao} itens={itens} />}
              {isLoading || outroOrgao ? null : <MinutaContratoButton pregao={pregao} itens={itens} />}
              {links?.pncpUrl ? (
                <Button asChild variant="outline" size="sm" className="gap-2 sm:order-last">
                  <a href={links.pncpUrl} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" />Edital no PNCP</a>
                </Button>
              ) : null}
              {links?.comprasGovUrl ? (
                <Button asChild variant="outline" size="sm" className="gap-2 sm:order-last">
                  <a href={links.comprasGovUrl} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" />Compras.gov</a>
                </Button>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border p-3">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Estimado</div>
                <div className="font-semibold tabular-nums">{formatMoeda(pregao.valorTotalEstimado)}</div>
              </div>
              <div className="rounded-lg border border-border p-3">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Homologado</div>
                <div className="font-semibold tabular-nums">{pregao.valorTotalHomologado ? formatMoeda(pregao.valorTotalHomologado) : '-'}</div>
              </div>
            </div>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-text-primary">O que saiu deste pregão</h3>
              {isLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</div>
              ) : error ? (
                <p className="text-sm text-destructive">Não foi possível carregar: {error instanceof Error ? error.message : 'erro desconhecido'}</p>
              ) : (data?.atas.length ?? 0) === 0 && (data?.contratos.length ?? 0) === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {getFasePregao(pregao) !== 'homologado'
                    ? 'Atas e contratos aparecem aqui depois da homologação.'
                    : outroOrgao
                      ? 'Nenhum contrato do IFRN ligado a este pregão foi encontrado ainda.'
                      : 'Nenhuma ata ou contrato ligado a este pregão foi encontrado ainda.'}
                </p>
              ) : (
                <ul className="space-y-2">
                  {data?.atas.map((ata) => (
                    <li key={ata.ataKey} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                      <div>
                        <div className="font-medium text-text-primary">Ata {ata.numeroAta}</div>
                        <div className="text-xs text-muted-foreground">
                          {ata.vigente ? 'Vigente' : 'Vencida'} até {formatDataCurta(ata.dataVigenciaFinal)} · {ata.fornecedores} fornecedor(es)
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Button asChild variant="outline" size="sm">
                          <Link to={`/atas-registro-precos?ata=${encodeURIComponent(ata.ataKey)}`}>Ver saldo</Link>
                        </Button>
                        {ata.linkAtaPncp ? (
                          <Button asChild variant="ghost" size="icon" className="h-8 w-8">
                            <a href={ata.linkAtaPncp} target="_blank" rel="noreferrer" aria-label="Abrir ata no PNCP"><ExternalLink className="h-4 w-4" /></a>
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                  {data?.contratos.map((contrato) => (
                    <li key={contrato.id} className="rounded-lg border border-border px-3 py-2 text-sm">
                      <div className="font-medium text-text-primary">Contrato {contrato.numero}</div>
                      <div className="text-xs text-muted-foreground">
                        {contrato.fornecedorNome ?? '-'} · {formatMoeda(contrato.valorGlobal)} · vigência {formatDataCurta(contrato.vigenciaInicio)} a {formatDataCurta(contrato.vigenciaFim)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <ExecucaoSection pregao={pregao} />

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-text-primary">
                Resultado por item {itens.length ? <span className="font-normal text-muted-foreground">· {comVencedor} de {itens.length} com vencedor</span> : null}
              </h3>
              {isLoading ? null : itens.length === 0 ? (
                <p className="text-sm text-muted-foreground">Os itens deste pregão ainda não foram sincronizados. A atualização automática passa por todos os campi ao longo do dia.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Item</TableHead>
                        <TableHead>Vencedor</TableHead>
                        <TableHead className="text-right">Estimado (un.)</TableHead>
                        <TableHead className="text-right">Homologado (un.)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {itens.map((item) => <ItemResultadoRow key={item.numeroItem} item={item} />)}
                    </TableBody>
                  </Table>
                </div>
              )}
            </section>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando o pregão...
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

export default function LicitacoesPregoes() {
  const { userCampus } = useAuth();
  const [campus, setCampus] = useState<string>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('pncp')
      ? TODO_IFRN
      : userCampus?.codigo ?? TODO_IFRN,
  );
  const [fase, setFase] = useState<PregaoFaseFiltro>('todas');
  // Vindo do detalhe do contrato: ?pncp=<número de controle> abre direto o pregão de origem.
  const [pncpAlvo, setPncpAlvo] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('pncp'),
  );
  const [searchInput, setSearchInput] = useState(() => pncpAlvo ?? '');
  const [search, setSearch] = useState(() => pncpAlvo ?? '');
  const [apenasSrp, setApenasSrp] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selected, setSelected] = useState<LicitacaoPncpRow | null>(null);

  useEffect(() => {
    if (userCampus?.codigo && !pncpAlvo) setCampus(userCampus.codigo);
  }, [userCampus?.codigo, pncpAlvo]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const unidade = campus === TODO_IFRN ? null : campus;

  const listParams = useMemo(() => ({ unidadeCodigo: unidade, fase, search, srp: apenasSrp, page, pageSize }), [apenasSrp, fase, page, pageSize, search, unidade]);

  const listQuery = useQuery({
    queryKey: ['pregoes', listParams],
    queryFn: () => licitacoesPncpService.listPregoes(listParams),
    staleTime: 30_000,
  });

  // O pregão do link não espera a pesquisa da lista, que é mais lenta.
  const alvoQuery = useQuery({
    queryKey: ['pregao', pncpAlvo],
    queryFn: () => licitacoesPncpService.getPregao(pncpAlvo ?? ''),
    enabled: Boolean(pncpAlvo),
    retry: 1,
    staleTime: 60_000,
  });

  const syncStatusQuery = useQuery({
    queryKey: ['pregoes-sync-status'],
    queryFn: () => licitacoesPncpService.getSyncStatus(),
    staleTime: 60_000,
  });

  const ultimoSucesso = syncStatusQuery.data?.ultimoSucesso ?? null;
  const ultimaExecucao = syncStatusQuery.data?.ultimaExecucao ?? null;
  const result = listQuery.data ?? { rows: [], count: 0 };

  useEffect(() => {
    if (!pncpAlvo || alvoQuery.isPending) return;
    if (alvoQuery.data) setSelected(alvoQuery.data);
    setPncpAlvo(null);
  }, [alvoQuery.data, alvoQuery.isPending, pncpAlvo]);
  const totalPages = Math.max(1, Math.ceil(result.count / pageSize));

  const aplicarFase = (proxima: PregaoFaseFiltro) => {
    setFase(proxima);
    setPage(1);
  };

  return (
    <div className="space-y-6 pb-10">
      <HeaderSubtitle>
        <span>Licitações / Pregões do IFRN</span>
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
                className="pl-9"
                placeholder="Objeto, item, número do pregão ou processo"
                aria-label="Buscar pregão"
              />
            </div>
          </FilterField>
          <FilterField label="Campus" className="xl:col-span-3">
            <Select value={campus} onValueChange={(value) => { setCampus(value); setPage(1); }}>
              <SelectTrigger aria-label="Campus"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={TODO_IFRN}>Todo o IFRN</SelectItem>
                {IFRN_CAMPUSES.map((item) => (
                  <SelectItem key={item.codigo} value={item.codigo}>{item.nome} ({item.codigo})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
          <div className="flex items-end xl:col-span-3">
            <label className="flex items-center gap-2 pb-2 text-xs text-muted-foreground">
              <Switch checked={apenasSrp} onCheckedChange={(checked) => { setApenasSrp(checked); setPage(1); }} aria-label="Só registro de preços" />
              Só registro de preços (SRP)
            </label>
          </div>
        </div>
        <div className="mt-3 overflow-x-auto">
          <SegmentedControl<PregaoFaseFiltro> aria-label="Fase" value={fase} onChange={aplicarFase} options={faseOptions} />
        </div>
      </FilterPanel>

      <DataTablePanel
        mobile={
          listQuery.error ? (
            <div className="rounded-xl border border-dashed border-destructive/40 px-4 py-8 text-center text-sm text-destructive">
              Não foi possível carregar os pregões: {listQuery.error instanceof Error ? listQuery.error.message : 'erro desconhecido'}
            </div>
          ) : (
            <MobileCardList
              isLoading={listQuery.isLoading}
              isEmpty={result.rows.length === 0}
              empty="Nenhum pregão encontrado neste filtro."
            >
              {result.rows.map((row) => (
                <MobileDataCard
                  key={row.numeroControlePncp}
                  onClick={() => setSelected(row)}
                  ariaLabel={`Ver detalhes do ${numeroPregao(row)}`}
                  eyebrow={<span className="capitalize">{formatSessaoPregao(row.dataEncerramentoProposta)}</span>}
                  badges={
                    <>
                      <FaseBadge row={row} />
                      {row.srp ? <Badge variant="outline" className="h-5 px-1.5 text-[10px]">SRP</Badge> : null}
                    </>
                  }
                  title={numeroPregao(row)}
                  subtitle={campusNome(row.uasgCodigo) ?? row.uasgNome ?? row.uasgCodigo}
                  value={<EconomiaCell row={row} />}
                  valueClassName="text-sm font-normal font-ui"
                  description={row.objetoCompra ?? undefined}
                />
              ))}
            </MobileCardList>
          )
        }
        footer={
          <TablePagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={result.count}
            pageSize={pageSize}
            pageSizeOptions={[25, 50, 100]}
            onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
          />
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sessão</TableHead>
              <TableHead>Pregão</TableHead>
              <TableHead>Objeto</TableHead>
              <TableHead>Fase</TableHead>
              <TableHead className="text-right">Valor</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {listQuery.isLoading ? (
              <TableRow><TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Carregando pregões...</TableCell></TableRow>
            ) : listQuery.error ? (
              <TableRow><TableCell colSpan={5} className="py-10 text-center text-sm text-destructive">Não foi possível carregar os pregões: {listQuery.error instanceof Error ? listQuery.error.message : 'erro desconhecido'}</TableCell></TableRow>
            ) : result.rows.length === 0 ? (
              <TableRow><TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">Nenhum pregão encontrado neste filtro.</TableCell></TableRow>
            ) : result.rows.map((row) => (
              <TableRow key={row.numeroControlePncp} className="cursor-pointer" onClick={() => setSelected(row)}>
                <TableCell className="whitespace-nowrap text-xs capitalize tabular-nums">{formatSessaoPregao(row.dataEncerramentoProposta)}</TableCell>
                <TableCell className="text-xs">
                  <div className="font-medium text-text-primary">{numeroPregao(row)}</div>
                  <div className="text-muted-foreground">{campusNome(row.uasgCodigo) ?? row.uasgNome ?? row.uasgCodigo}</div>
                  {row.srp ? <div className="text-muted-foreground">SRP</div> : null}
                </TableCell>
                <TableCell className="max-w-[420px]"><div className="line-clamp-2 text-sm">{row.objetoCompra ?? '-'}</div></TableCell>
                <TableCell><FaseBadge row={row} /></TableCell>
                <TableCell className="text-right"><EconomiaCell row={row} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DataTablePanel>

      <PregaoDetalheSheet
        pregao={selected}
        abrindo={pncpAlvo}
        onOpenChange={(open) => { if (!open) { setSelected(null); setPncpAlvo(null); } }}
      />
    </div>
  );
}
