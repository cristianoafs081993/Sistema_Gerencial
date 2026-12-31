import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  Clock3,
  ExternalLink,
  FileStack,
  Layers,
  Leaf,
  Loader2,
  Package,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';

import { HeaderSubtitle } from '@/components/HeaderParts';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { FilterPanel } from '@/components/design-system/FilterPanel';
import { PageHeader } from '@/components/design-system/PageHeader';
import { SegmentedControl } from '@/components/design-system/SegmentedControl';
import { StatCard } from '@/components/StatCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { formatDataCurta, formatMoeda, formatQuantidade } from '@/lib/atasSaldoView';
import { DEFAULT_IFRN_CAMPUS_UASG, IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import {
  PCA_ESTAGIO_META,
  PCA_PRIORIDADE_LABEL,
  normalizePcaText,
  type PcaContratacaoCruzada,
  type PcaEstagioCiclo,
  type PcaFonteDados,
} from '@/lib/pcaCompras';
import { cn } from '@/lib/utils';
import { pcaComprasService } from '@/services/pcaCompras';

type PcaViewTab = 'campus' | 'cronograma' | 'rede-ifrn';

const MESES_LABELS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const stageBadgeStyles: Record<'emerald' | 'blue' | 'amber' | 'destructive' | 'muted', string> = {
  emerald: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700',
  blue: 'border-brand-500/30 bg-brand-50 text-brand-700',
  amber: 'border-warning/35 bg-warning/10 text-warning',
  destructive: 'border-destructive/35 bg-destructive/10 text-destructive',
  muted: 'border-border bg-muted text-muted-foreground',
};

const fonteLabel: Record<PcaFonteDados, string> = {
  'pncp+pgc': 'PNCP + PGC',
  pncp: 'PNCP',
  pgc: 'PGC',
};

function campusNome(codigo: string | null | undefined) {
  return IFRN_CAMPUSES.find((c) => c.codigo === codigo)?.nome ?? codigo ?? '-';
}

function formatSyncDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function EstagioBadge({
  estagio,
  itensAtendidosCount,
  itensCount,
}: {
  estagio: PcaEstagioCiclo;
  itensAtendidosCount?: number;
  itensCount?: number;
}) {
  const meta = PCA_ESTAGIO_META[estagio];
  const label =
    estagio === 'atendimento-parcial' && itensAtendidosCount !== undefined && itensCount !== undefined
      ? `Parcial (${itensAtendidosCount}/${itensCount} itens)`
      : meta.label;
  return (
    <Badge variant="outline" className={cn('whitespace-nowrap text-[11px] font-semibold', stageBadgeStyles[meta.tone])}>
      {label}
    </Badge>
  );
}

function FonteBadge({ fonte }: { fonte: PcaFonteDados }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        'text-[10px] font-medium',
        fonte === 'pncp+pgc'
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700'
          : fonte === 'pncp'
            ? 'border-brand-500/30 bg-brand-50 text-brand-700'
            : 'border-border bg-muted text-muted-foreground',
      )}
    >
      {fonteLabel[fonte]}
    </Badge>
  );
}

function CicloDetalheSheet({
  contratacao,
  onOpenChange,
}: {
  contratacao: PcaContratacaoCruzada | null;
  onOpenChange: (open: boolean) => void;
}) {
  if (!contratacao) return null;

  const etapas = [
    {
      label: 'PCA / DFD',
      ok: true,
      detail: contratacao.grupoContratacaoCodigo ?? `Artefato ${contratacao.descricaoArtefato}`,
    },
    {
      label: 'IRP (chave oficial)',
      ok: contratacao.irps.length > 0,
      detail: contratacao.irps[0] ? `IRP ${contratacao.irps[0].numeroIrp} (${contratacao.irps[0].situacao ?? '-'})` : 'Sem vínculo exato',
    },
    {
      label: 'Pregão PNCP',
      ok: contratacao.pregoes.length > 0,
      detail: contratacao.pregoes[0]
        ? `PE ${contratacao.pregoes[0].numeroCompra ?? '-'}/${contratacao.pregoes[0].anoCompra}`
        : 'Sem vínculo exato',
    },
    {
      label: 'Ata ARP',
      ok: contratacao.atas.length > 0,
      detail: contratacao.atas[0] ? `Ata ${contratacao.atas[0].numeroAta}` : 'Sem vínculo exato',
    },
    {
      label: 'Contrato',
      ok: contratacao.contratos.length > 0,
      detail: contratacao.contratos[0] ? `Contrato ${contratacao.contratos[0].numero}` : 'Sem vínculo exato',
    },
  ];

  const prioridadeTexto =
    contratacao.nivelPrioridadeDfd !== null
      ? (PCA_PRIORIDADE_LABEL[contratacao.nivelPrioridadeDfd] ?? String(contratacao.nivelPrioridadeDfd))
      : null;

  const itensAtendidosSet = new Set(contratacao.itensAtendidosKeys);

  return (
    <Sheet open={Boolean(contratacao)} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <SheetHeader className="border-b border-border px-6 py-4 pr-12 text-left">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle>
                {contratacao.grupoContratacaoCodigo ?? `DFD / Artefato ${contratacao.descricaoArtefato}`}
              </SheetTitle>
              <EstagioBadge
                estagio={contratacao.estagio}
                itensAtendidosCount={contratacao.itensAtendidosCount}
                itensCount={contratacao.itensCount}
              />
              <FonteBadge fonte={contratacao.fontes} />
              {(contratacao.categoriasPca.length > 0 ? contratacao.categoriasPca : [contratacao.tipoPredominante]).map((cat) => (
                <Badge key={cat} variant="outline" className="text-[11px]">{cat}</Badge>
              ))}
              {prioridadeTexto ? (
                <Badge variant="secondary" className="text-[11px]">Prioridade {prioridadeTexto}</Badge>
              ) : null}
            </div>
            {contratacao.urlPncp ? (
              <Button asChild size="sm" variant="outline" className="h-7 gap-1 text-xs">
                <a href={contratacao.urlPncp} target="_blank" rel="noreferrer">
                  Ver PCA no PNCP <ExternalLink className="h-3 w-3" />
                </a>
              </Button>
            ) : null}
          </div>
          <SheetDescription className="text-xs">
            {campusNome(contratacao.codigoUasg)} (UASG {contratacao.codigoUasg}) · PCA {contratacao.anoPca} ·{' '}
            {contratacao.itensCount} item(ns) · Estimado {formatMoeda(contratacao.valorTotalEstimado)}
            {contratacao.valorOrcamentoExercicio > 0
              ? ` · Orçamento exercício ${formatMoeda(contratacao.valorOrcamentoExercicio)}`
              : ''}
            {contratacao.numeroControlePncp ? ` · Controle ${contratacao.numeroControlePncp}` : ''}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Objeto */}
          <div className="rounded-lg border border-border bg-muted/25 p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {contratacao.tituloProjetoCompra ? `Projeto: ${contratacao.tituloProjetoCompra}` : 'Objeto planejado no PCA'}
            </div>
            <p className="mt-1 text-sm font-medium text-text-primary">
              {contratacao.descricaoObjetoDfd ?? contratacao.grupoContratacaoNome ?? contratacao.tituloProjetoCompra ?? '-'}
            </p>
            {contratacao.descricaoProjetoCompra ? (
              <p className="mt-1.5 text-xs text-muted-foreground">{contratacao.descricaoProjetoCompra}</p>
            ) : null}
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
              {contratacao.dataDesejada ? (
                <span>Data desejada (PNCP): <strong className="text-text-primary">{formatDataCurta(contratacao.dataDesejada)}</strong></span>
              ) : null}
              {contratacao.dataPrevistaFormalizacao ? (
                <span>Formalização prevista: <strong className="text-text-primary">{formatDataCurta(contratacao.dataPrevistaFormalizacao)}</strong></span>
              ) : null}
              {contratacao.dataInicioProcessoCompra ? (
                <span>Início do processo (PGC): <strong className="text-text-primary">{formatDataCurta(contratacao.dataInicioProcessoCompra)}</strong></span>
              ) : null}
              {contratacao.dataFimProcessoCompra ? (
                <span>Conclusão prevista (PGC): <strong className="text-text-primary">{formatDataCurta(contratacao.dataFimProcessoCompra)}</strong></span>
              ) : null}
              {contratacao.duracaoDias ? (
                <span>Duração: <strong className="text-text-primary">{contratacao.duracaoDias} dias</strong></span>
              ) : null}
              {contratacao.unidadesRequisitantes.length > 0 ? (
                <span>Requisitante: <strong className="text-text-primary">{contratacao.unidadesRequisitantes.join(', ')}</strong></span>
              ) : null}
              {contratacao.codigoAreaDfd ? (
                <span>Área DFD: <strong className="text-text-primary">{contratacao.codigoAreaDfd}</strong></span>
              ) : null}
              {contratacao.dataUltimaAtualizacao ? (
                <span>Atualizado em: <strong className="text-text-primary">{formatDataCurta(contratacao.dataUltimaAtualizacao)}</strong></span>
              ) : null}
            </div>
          </div>

          {/* Trilha do ciclo de compras */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Rastreamento determinístico no SIAGES
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {etapas.map((etapa) => (
                <div
                  key={etapa.label}
                  className={cn(
                    'rounded-lg border p-2.5 text-xs',
                    etapa.ok
                      ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
                      : 'border-border/70 bg-card text-muted-foreground',
                  )}
                >
                  <div className="flex items-center gap-1 font-semibold text-text-primary">
                    {etapa.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <Clock3 className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
                    )}
                    <span className="truncate">{etapa.label}</span>
                  </div>
                  <div className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{etapa.detail}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Vínculos encontrados no SIAGES */}
          {(contratacao.irps.length > 0 || contratacao.pregoes.length > 0 || contratacao.atas.length > 0 || contratacao.contratos.length > 0) ? (
            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Desdobramentos encontrados no SIAGES
              </h3>
              <div className="space-y-2">
                {contratacao.irps.map((irp) => (
                  <div key={irp.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 font-semibold text-text-primary">
                        <Badge variant="outline" className="text-[10px]">IRP</Badge>
                        <span>IRP {irp.numeroIrp}</span>
                        {irp.situacao ? <Badge variant="secondary" className="text-[10px]">{irp.situacao}</Badge> : null}
                      </div>
                      <div className="mt-0.5 truncate text-muted-foreground">{irp.titulo ?? '-'} · {irp.motivo}</div>
                    </div>
                    <Button asChild size="sm" variant="outline" className="h-7 gap-1 text-xs">
                      <Link to={`/irps?irp=${encodeURIComponent(irp.key)}`}>
                        Abrir IRP <ExternalLink className="h-3 w-3" />
                      </Link>
                    </Button>
                  </div>
                ))}

                {contratacao.pregoes.map((pregao) => (
                  <div key={pregao.numeroControlePncp} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-text-primary">
                        <Badge variant="outline" className="border-brand-500/30 bg-brand-50 text-[10px] text-brand-700">Pregão PNCP</Badge>
                        <span>PE {pregao.numeroCompra ?? '-'}/{pregao.anoCompra}</span>
                        {pregao.valorHomologado ? (
                          <span className="font-mono text-emerald-700">Homologado {formatMoeda(pregao.valorHomologado)}</span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 truncate text-muted-foreground">{pregao.objeto ?? '-'} · {pregao.motivo}</div>
                    </div>
                    <Button asChild size="sm" variant="outline" className="h-7 gap-1 text-xs">
                      <Link to={`/licitacoes-pregoes?pncp=${encodeURIComponent(pregao.numeroControlePncp)}`}>
                        Abrir Pregão <ExternalLink className="h-3 w-3" />
                      </Link>
                    </Button>
                  </div>
                ))}

                {contratacao.atas.map((ata) => (
                  <div key={ata.ataKey} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-text-primary">
                        <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-700">Ata Vigente</Badge>
                        <span>Ata {ata.numeroAta}</span>
                        {ata.vigenciaFinal ? <span className="text-muted-foreground">vence {formatDataCurta(ata.vigenciaFinal)}</span> : null}
                      </div>
                      <div className="mt-0.5 truncate text-muted-foreground">{ata.objeto ?? '-'} · {ata.motivo}</div>
                    </div>
                    <Button asChild size="sm" variant="outline" className="h-7 gap-1 text-xs">
                      <Link to={`/atas-registro-precos?ata=${encodeURIComponent(ata.ataKey)}`}>
                        Abrir Ata <ExternalLink className="h-3 w-3" />
                      </Link>
                    </Button>
                  </div>
                ))}

                {contratacao.contratos.map((contrato) => (
                  <div key={contrato.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-text-primary">
                        <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-700">Contrato</Badge>
                        <span>Contrato {contrato.numero}</span>
                        {contrato.valorGlobal ? <span className="font-mono">{formatMoeda(contrato.valorGlobal)}</span> : null}
                      </div>
                      <div className="mt-0.5 truncate text-muted-foreground">{contrato.fornecedorNome ?? '-'} · {contrato.motivo}</div>
                    </div>
                    <Button asChild size="sm" variant="outline" className="h-7 gap-1 text-xs">
                      <Link to="/contratos">
                        Ver Contratos <ExternalLink className="h-3 w-3" />
                      </Link>
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Itens do DFD */}
          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Package className="h-3.5 w-3.5" /> Itens planejados no PCA ({contratacao.itens.length})
              </h3>
              {contratacao.estagio === 'atendimento-parcial' ? (
                <span className="text-[11px] font-medium text-warning">
                  {contratacao.itensAtendidosCount} de {contratacao.itensCount} item(ns) com CATMAT/CATSER localizado · {formatMoeda(contratacao.valorItensAtendidos)} cobertos
                </span>
              ) : null}
            </div>
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item / CATMAT</TableHead>
                    <TableHead>Descrição / Classificação</TableHead>
                    <TableHead className="text-right">Qtd.</TableHead>
                    <TableHead className="text-right">Unitário</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {contratacao.itens.map((item) => {
                    const itemAtendido = itensAtendidosSet.has(item.key);
                    return (
                    <TableRow key={item.key}>
                      <TableCell className="align-top font-mono text-xs">
                        <div>{item.codigoItemCatalogo ?? (item.numeroItemPncp ? `#${item.numeroItemPncp}` : '-')}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <Badge variant="outline" className="text-[10px]">
                            {item.categoriaItemPca ?? (item.tipoItem === 'S' ? 'Serviço' : 'Material')}
                          </Badge>
                          {contratacao.estagio === 'atendimento-parcial' ? (
                            itemAtendido ? (
                              <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-700">
                                CATMAT atendido
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                                Pendente
                              </Badge>
                            )
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="align-top text-xs">
                        <div className="font-medium text-text-primary">{item.descricaoItemCatalogo ?? '-'}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span>
                            {item.nomePdmMaterial ?? item.classificacaoSuperiorNome ?? item.nomeClasseServico ?? item.nomeClasseMaterial ?? '-'}
                          </span>
                          {item.dataDesejada ? <span>· Desejada {formatDataCurta(item.dataDesejada)}</span> : null}
                          {item.unidadeRequisitante ? <span>· {item.unidadeRequisitante}</span> : null}
                          {item.itemSustentavel ? (
                            <span className="inline-flex items-center gap-0.5 text-emerald-700">
                              <Leaf className="h-3 w-3" /> Sustentável
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="align-top text-right font-mono text-xs tabular-nums">
                        {item.quantidadeItem && item.quantidadeItem > 0
                          ? `${formatQuantidade(item.quantidadeItem)} ${item.siglaUnidadeFornecimento ?? ''}`.trim()
                          : '-'}
                      </TableCell>
                      <TableCell className="align-top text-right font-mono text-xs tabular-nums">
                        {item.valorUnitarioItem && item.valorUnitarioItem > 0 ? formatMoeda(item.valorUnitarioItem) : '-'}
                      </TableCell>
                      <TableCell className="align-top text-right font-mono text-xs font-semibold tabular-nums">
                        <div>{item.valorTotalItem !== null ? formatMoeda(item.valorTotalItem) : '-'}</div>
                        {item.valorOrcamentoExercicio && item.valorOrcamentoExercicio > 0 ? (
                          <div className="text-[10px] font-normal text-muted-foreground">
                            Orç. exerc.: {formatMoeda(item.valorOrcamentoExercicio)}
                          </div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export default function Pca() {
  const { userCampus, isSuperAdmin } = useAuth();
  const defaultCampus = userCampus?.codigo ?? DEFAULT_IFRN_CAMPUS_UASG;
  const [syncingManual, setSyncingManual] = useState(false);
  const [viewTab, setViewTab] = useState<PcaViewTab>('campus');
  const [campusOverride, setCampusOverride] = useState<string | null>(null);
  const campusUasg = campusOverride ?? defaultCampus;
  const [ano, setAno] = useState<number>(2026);
  const [search, setSearch] = useState('');
  const [estagioFiltro, setEstagioFiltro] = useState<'todos' | PcaEstagioCiclo>('todos');
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('todos');
  const [selectedContratacao, setSelectedContratacao] = useState<PcaContratacaoCruzada | null>(null);

  const campusQuery = useQuery({
    queryKey: ['pca-campus', campusUasg, ano],
    queryFn: () => pcaComprasService.getCampusPcaContext(campusUasg, ano),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const redeQuery = useQuery({
    queryKey: ['pca-rede', ano],
    queryFn: () => pcaComprasService.getRedeIfrnPca(ano),
    enabled: viewTab === 'rede-ifrn',
    staleTime: 10 * 60_000,
    retry: 1,
  });

  const contratacoes = useMemo(
    () => campusQuery.data?.contratacoes ?? [],
    [campusQuery.data?.contratacoes],
  );

  const categoriasDisponiveis = useMemo(() => {
    const set = new Set<string>();
    for (const c of contratacoes) {
      if (c.categoriasPca.length > 0) {
        for (const cat of c.categoriasPca) set.add(cat);
      } else {
        set.add(c.tipoPredominante);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [contratacoes]);

  const stageCounts = useMemo(() => {
    const counts: Record<PcaEstagioCiclo, { qtd: number; valor: number }> = {
      contrato: { qtd: 0, valor: 0 },
      ata: { qtd: 0, valor: 0 },
      'pregao-homologado': { qtd: 0, valor: 0 },
      'pregao-andamento': { qtd: 0, valor: 0 },
      irp: { qtd: 0, valor: 0 },
      'atendimento-parcial': { qtd: 0, valor: 0 },
      atrasado: { qtd: 0, valor: 0 },
      planejado: { qtd: 0, valor: 0 },
    };
    for (const c of contratacoes) {
      counts[c.estagio].qtd += 1;
      counts[c.estagio].valor += c.valorTotalEstimado;
    }
    return counts;
  }, [contratacoes]);

  const totalPcaValor = useMemo(
    () => contratacoes.reduce((acc, c) => acc + c.valorTotalEstimado, 0),
    [contratacoes],
  );
  const totalOrcamentoExercicio = useMemo(
    () => contratacoes.reduce((acc, c) => acc + c.valorOrcamentoExercicio, 0),
    [contratacoes],
  );
  const coberturaCompletaCount = useMemo(
    () => contratacoes.filter((c) => !['planejado', 'atrasado', 'atendimento-parcial'].includes(c.estagio)).length,
    [contratacoes],
  );
  const valorCobertoPca = useMemo(
    () => contratacoes.reduce((acc, c) => acc + c.valorItensAtendidos, 0),
    [contratacoes],
  );
  const coberturaPct = contratacoes.length > 0 ? Math.round((coberturaCompletaCount / contratacoes.length) * 100) : 0;
  const valorCobertoPct = totalPcaValor > 0 ? Math.min(100, Math.round((valorCobertoPca / totalPcaValor) * 100)) : 0;

  const filteredContratacoes = useMemo(() => {
    const needle = normalizePcaText(search);
    return contratacoes.filter((c) => {
      if (estagioFiltro !== 'todos' && c.estagio !== estagioFiltro) return false;
      if (categoriaFiltro !== 'todos') {
        const hasCat = c.categoriasPca.includes(categoriaFiltro) || c.tipoPredominante === categoriaFiltro;
        if (!hasCat) return false;
      }
      if (!needle) return true;
      const hay = normalizePcaText([
        c.descricaoArtefato,
        c.grupoContratacaoCodigo,
        c.grupoContratacaoNome,
        c.tituloProjetoCompra,
        c.descricaoObjetoDfd,
        ...c.categoriasPca,
        ...c.unidadesRequisitantes,
        ...c.classificacoesSuperiores,
        ...c.pdms,
        ...c.codigosCatalogo,
      ].filter(Boolean).join(' '));
      return needle.split(' ').every((part) => hay.includes(part));
    });
  }, [contratacoes, estagioFiltro, search, categoriaFiltro]);

  // Agrupamento por mes do cronograma (para a aba Cronograma)
  const porMes = useMemo(() => {
    const buckets = Array.from({ length: 12 }, (_, idx) => ({
      mesIndex: idx,
      label: MESES_LABELS[idx],
      contratacoes: [] as PcaContratacaoCruzada[],
      valor: 0,
    }));
    for (const c of contratacoes) {
      const refDate = c.dataInicioProcessoCompra ?? c.dataPrevistaFormalizacao ?? c.dataDesejada ?? c.dataFimProcessoCompra;
      if (!refDate) continue;
      const month = Number(refDate.slice(5, 7)) - 1;
      if (month >= 0 && month < 12) {
        buckets[month].contratacoes.push(c);
        buckets[month].valor += c.valorTotalEstimado;
      }
    }
    return buckets;
  }, [contratacoes]);

  const oportunidadesFiltradas = useMemo(() => {
    const list = redeQuery.data?.oportunidadesConjuntas ?? [];
    const needle = normalizePcaText(search);
    if (!needle) return list.slice(0, 60);
    return list
      .filter((op) => normalizePcaText(`${op.nomeGrupoOuPdm} ${op.codigoGrupoOuPdm} ${op.campi.map((c) => campusNome(c.codigoUasg)).join(' ')}`).includes(needle))
      .slice(0, 60);
  }, [redeQuery.data?.oportunidadesConjuntas, search]);

  const activeFetching = syncingManual || (viewTab === 'rede-ifrn' ? redeQuery.isFetching : campusQuery.isFetching);
  const activeWarnings = viewTab === 'rede-ifrn' ? redeQuery.data?.warnings : campusQuery.data?.warnings;
  const unidadePncp = campusQuery.data?.unidadePncp ?? null;
  const origensCampus = campusQuery.data?.origens ?? null;
  const lastSyncLabel = formatSyncDateTime(
    viewTab === 'rede-ifrn' ? redeQuery.data?.lastSyncAt : campusQuery.data?.lastSyncAt,
  );

  const handleManualSync = async () => {
    setSyncingManual(true);
    try {
      await pcaComprasService.syncYear(ano);
      await Promise.all([
        campusQuery.refetch(),
        viewTab === 'rede-ifrn' ? redeQuery.refetch() : Promise.resolve(),
      ]);
    } finally {
      setSyncingManual(false);
    }
  };

  return (
    <div className="space-y-5 pb-10">
      <HeaderSubtitle>
        <span className="inline-flex items-center gap-2">
          <span>Licitações / PCA — Plano de Contratações Anual</span>
          <Badge variant="outline" className="border-brand-500/35 bg-brand-50 text-[10px] font-semibold text-brand-700">
            PNCP + PGC · Dados reais IFRN
          </Badge>
        </span>
      </HeaderSubtitle>

      <PageHeader
        compact
        toolbar={
          <SegmentedControl<PcaViewTab>
            aria-label="Visões do acompanhamento do PCA"
            value={viewTab}
            onChange={(next) => { setViewTab(next); setSearch(''); }}
            options={[
              { value: 'campus', label: 'Ciclo do Campus' },
              { value: 'cronograma', label: 'Cronograma' },
              { value: 'rede-ifrn', label: 'Compras Conjuntas' },
            ]}
          />
        }
        actions={
          <div className="flex items-center gap-2">
            {lastSyncLabel ? (
              <span className="hidden text-[11px] font-medium text-muted-foreground tabular-nums md:inline">
                Atualizado em {lastSyncLabel}
              </span>
            ) : null}
            {isSuperAdmin ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                aria-label="Sincronizar PCA com o PNCP"
                disabled={activeFetching}
                onClick={() => void handleManualSync()}
              >
                <RefreshCw className={cn('h-3.5 w-3.5', activeFetching && 'animate-spin')} />
                <span className="hidden sm:inline">Sincronizar</span>
              </Button>
            ) : null}
          </div>
        }
      />

      {/* Controles de escopo (Campus, Ano e link oficial PNCP) — responsivos sem esmagar as abas no celular */}
      <div className="flex flex-wrap items-center gap-2">
        {viewTab !== 'rede-ifrn' ? (
          <Select
            value={campusUasg}
            onValueChange={(next) => {
              setCampusOverride(next);
              setCategoriaFiltro('todos');
            }}
          >
            <SelectTrigger className="h-9 flex-1 text-xs sm:w-[230px] sm:flex-none" aria-label="Campus do PCA">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {IFRN_CAMPUSES.map((c) => (
                <SelectItem key={c.codigo} value={c.codigo}>{c.nome} ({c.codigo})</SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <Select value={String(ano)} onValueChange={(v) => { setAno(Number(v)); setCategoriaFiltro('todos'); }}>
          <SelectTrigger className="h-9 w-[110px] shrink-0 text-xs" aria-label="Ano do PCA">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="2027">PCA 2027</SelectItem>
            <SelectItem value="2026">PCA 2026</SelectItem>
            <SelectItem value="2025">PCA 2025</SelectItem>
          </SelectContent>
        </Select>
        {viewTab !== 'rede-ifrn' && unidadePncp?.urlPncp ? (
          <Button asChild size="sm" variant="outline" className="h-9 gap-1.5 text-xs">
            <a href={unidadePncp.urlPncp} target="_blank" rel="noreferrer">
              PCA no PNCP <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </Button>
        ) : null}
      </div>

      {/* Faixa explicativa das fontes integradas */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-500/20 bg-brand-50/50 px-4 py-2.5 text-xs text-text-secondary">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0 text-primary" />
          <span>
            <strong>Base sincronizada no SIAGES:</strong> combina o PCA oficial do <strong>PNCP</strong> com o <strong>PGC (Compras.gov.br)</strong> em rotina diária automática. O rastreio exibe apenas <strong>vínculos determinísticos</strong> (chave oficial da contratação na IRP, CATMAT/CATSER exato em Pregões/Atas e licitação/ano exata em Contratos — sem estimativas por texto).
          </span>
        </div>
        {campusQuery.data && viewTab !== 'rede-ifrn' ? (
          <span className="font-mono text-[11px] text-muted-foreground">
            {origensCampus
              ? `PNCP: ${origensCampus.pncpItensCount} · PGC enriquecidos: ${origensCampus.itensEnriquecidosCount}${origensCampus.itensSomentePgcCount > 0 ? ` (+${origensCampus.itensSomentePgcCount} só PGC)` : ''}`
              : `${campusQuery.data.totalItensDeduplicados} itens`}
            {unidadePncp?.dataAtualizacao ? ` · PNCP atual. ${formatDataCurta(unidadePncp.dataAtualizacao)}` : ''}
          </span>
        ) : redeQuery.data && viewTab === 'rede-ifrn' && redeQuery.data.origens ? (
          <span className="font-mono text-[11px] text-muted-foreground">
            PNCP: {redeQuery.data.origens.pncpItensCount} itens ({redeQuery.data.unidadesPncpCount ?? redeQuery.data.resumoPorCampus.length} campi) · PGC enriquecidos: {redeQuery.data.origens.itensEnriquecidosCount}
          </span>
        ) : null}
      </div>

      {activeWarnings && activeWarnings.length > 0 ? (
        <div className="rounded-lg border border-warning/35 bg-warning/10 px-4 py-2.5 text-xs text-warning">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Avisos da consulta externa
          </div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {activeWarnings.map((warning, idx) => (
              <li key={idx}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {viewTab !== 'rede-ifrn' ? (
        <>
          {/* KPIs do Campus */}
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard
              title={`Planejado no PCA ${ano}`}
              value={formatMoeda(totalPcaValor)}
              isLoading={campusQuery.isLoading}
              icon={Layers}
              stitchColor="vibrant-blue"
              progress={100}
              progressLabel={
                totalOrcamentoExercicio > 0
                  ? `${contratacoes.length} contratações · Orç. exerc. ${formatMoeda(totalOrcamentoExercicio)}`
                  : `${contratacoes.length} contratação(ões) · ${campusQuery.data?.totalItensDeduplicados ?? 0} itens`
              }
            />
            <StatCard
              title="Cobertura no ciclo"
              value={`${coberturaPct}%`}
              isLoading={campusQuery.isLoading}
              icon={CheckCircle2}
              stitchColor="emerald-green"
              progress={coberturaPct}
              progressLabel={
                stageCounts['atendimento-parcial'].qtd > 0
                  ? `${coberturaCompletaCount} integral(is) + ${stageCounts['atendimento-parcial'].qtd} parcial(is) de ${contratacoes.length}`
                  : `${coberturaCompletaCount} de ${contratacoes.length} com vínculo integral/oficial`
              }
            />
            <StatCard
              title="Atrasadas s/ licitação"
              value={String(stageCounts.atrasado.qtd)}
              isLoading={campusQuery.isLoading}
              icon={AlertTriangle}
              stitchColor={stageCounts.atrasado.qtd > 0 ? 'red-500' : 'emerald-green'}
              progress={contratacoes.length > 0 ? Math.round((stageCounts.atrasado.qtd / contratacoes.length) * 100) : 0}
              progressLabel={formatMoeda(stageCounts.atrasado.valor)}
            />
            <StatCard
              title="Valor com vínculo exato"
              value={formatMoeda(valorCobertoPca)}
              isLoading={campusQuery.isLoading}
              icon={Wallet}
              stitchColor="amber"
              progress={valorCobertoPct}
              progressLabel="do total planejado com vínculo confirmado"
            />
          </div>

          {viewTab === 'campus' ? (
            <>
              {/* Funil clicável do ciclo */}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={estagioFiltro === 'todos' ? 'default' : 'outline'}
                  className="h-8 text-xs"
                  onClick={() => setEstagioFiltro('todos')}
                >
                  Todas ({contratacoes.length})
                </Button>
                {(['atrasado', 'planejado', 'atendimento-parcial', 'irp', 'pregao-andamento', 'pregao-homologado', 'ata', 'contrato'] as PcaEstagioCiclo[]).map((st) => {
                  const info = stageCounts[st];
                  if (info.qtd === 0 && estagioFiltro !== st) return null;
                  return (
                    <Button
                      key={st}
                      type="button"
                      size="sm"
                      variant={estagioFiltro === st ? 'default' : 'outline'}
                      className="h-8 gap-1.5 text-xs"
                      onClick={() => setEstagioFiltro(estagioFiltro === st ? 'todos' : st)}
                    >
                      <span>{PCA_ESTAGIO_META[st].label}</span>
                      <span className="rounded bg-background/20 px-1 font-mono text-[10px]">{info.qtd}</span>
                    </Button>
                  );
                })}
              </div>

              <FilterPanel title={null}>
                <div className="grid gap-3 md:grid-cols-12">
                  <div className="relative md:col-span-8">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-9 pr-8"
                      placeholder="Buscar por objeto, grupo PNCP, categoria, setor requisitante, PDM ou CATMAT/CATSER"
                    />
                    {search ? (
                      <button
                        type="button"
                        onClick={() => setSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        aria-label="Limpar busca"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                  <div className="md:col-span-4">
                    <Select value={categoriaFiltro} onValueChange={setCategoriaFiltro}>
                      <SelectTrigger aria-label="Categoria do item no PCA"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="todos">Todas as categorias ({categoriasDisponiveis.length || 0})</SelectItem>
                        {categoriasDisponiveis.map((cat) => (
                          <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </FilterPanel>

              <DataTablePanel>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Grupo / Artefato</TableHead>
                      <TableHead>Objeto / Projeto no PCA</TableHead>
                      <TableHead>Cronograma previsto</TableHead>
                      <TableHead>Rastreio no SIAGES</TableHead>
                      <TableHead className="text-right">Estimado PCA</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {campusQuery.isLoading ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">
                          <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
                          Consultando PCA {ano} de {campusNome(campusUasg)} no PNCP + PGC e cruzando com o SIAGES...
                        </TableCell>
                      </TableRow>
                    ) : campusQuery.error ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-10 text-center text-sm text-destructive">
                          Erro ao carregar PCA: {campusQuery.error instanceof Error ? campusQuery.error.message : 'erro desconhecido'}
                        </TableCell>
                      </TableRow>
                    ) : filteredContratacoes.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                          Nenhuma contratação encontrada no PCA {ano} para este filtro.
                        </TableCell>
                      </TableRow>
                    ) : filteredContratacoes.map((c) => (
                      <TableRow
                        key={c.key}
                        className="cursor-pointer bg-card transition-colors hover:bg-muted/30"
                        onClick={() => setSelectedContratacao(c)}
                      >
                        <TableCell className="align-top text-xs">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="inline-flex rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary">
                              {c.grupoContratacaoCodigo ?? `PCA ${c.descricaoArtefato}`}
                            </span>
                            <FonteBadge fonte={c.fontes} />
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {(c.categoriasPca.length > 0 ? c.categoriasPca.slice(0, 2) : [c.tipoPredominante]).map((cat) => (
                              <Badge key={cat} variant="outline" className="text-[10px]">{cat}</Badge>
                            ))}
                            <span className="text-[11px] text-muted-foreground">{c.itensCount} item(ns)</span>
                          </div>
                          {c.unidadesRequisitantes.length > 0 ? (
                            <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                              {c.unidadesRequisitantes[0]}
                            </div>
                          ) : c.codigoAreaDfd ? (
                            <div className="mt-0.5 text-[11px] text-muted-foreground">Área {c.codigoAreaDfd}</div>
                          ) : null}
                        </TableCell>
                        <TableCell className="max-w-[380px] align-top">
                          <div className="line-clamp-2 text-sm font-semibold text-text-primary">
                            {c.descricaoObjetoDfd ?? c.grupoContratacaoNome ?? c.tituloProjetoCompra ?? '-'}
                          </div>
                          {c.tituloProjetoCompra && c.tituloProjetoCompra !== c.descricaoObjetoDfd ? (
                            <div className="mt-0.5 truncate text-xs text-muted-foreground">
                              Projeto: {c.tituloProjetoCompra}
                            </div>
                          ) : null}
                          {c.pdms.length > 0 ? (
                            <div className="mt-1 line-clamp-1 text-[11px] text-muted-foreground">
                              {c.pdms.slice(0, 3).join(' · ')}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="align-top text-xs">
                          {c.dataInicioProcessoCompra || c.dataFimProcessoCompra ? (
                            <div className="tabular-nums text-text-primary">
                              {formatDataCurta(c.dataInicioProcessoCompra ?? c.dataPrevistaFormalizacao)} → {formatDataCurta(c.dataFimProcessoCompra ?? c.dataDesejada)}
                            </div>
                          ) : c.dataDesejada ? (
                            <div className="tabular-nums text-text-primary">
                              Desejada: {formatDataCurta(c.dataDesejada)}
                            </div>
                          ) : (
                            <div className="text-muted-foreground">-</div>
                          )}
                          {c.duracaoDias ? (
                            <div className="mt-0.5 text-[11px] text-muted-foreground">Duração est.: {c.duracaoDias} dias</div>
                          ) : c.dataDesejada && c.dataInicioProcessoCompra ? (
                            <div className="mt-0.5 text-[11px] text-muted-foreground">Desejada PNCP: {formatDataCurta(c.dataDesejada)}</div>
                          ) : null}
                          {(c.estagio === 'atrasado' || c.estagio === 'atendimento-parcial') && c.diasParaInicio !== null && c.diasParaInicio < 0 ? (
                            <div className="mt-0.5 font-semibold text-destructive">
                              {c.estagio === 'atendimento-parcial'
                                ? `${c.itensCount - c.itensAtendidosCount} pendente(s) · prazo há ${Math.abs(c.diasParaInicio)} dia(s)`
                                : c.dataInicioProcessoCompra
                                  ? `Início previsto há ${Math.abs(c.diasParaInicio)} dia(s)`
                                  : `Data desejada há ${Math.abs(c.diasParaInicio)} dia(s)`}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="space-y-1.5">
                            <EstagioBadge
                              estagio={c.estagio}
                              itensAtendidosCount={c.itensAtendidosCount}
                              itensCount={c.itensCount}
                            />
                            <div className="flex flex-wrap gap-1 text-[10px]">
                              {c.irps.length > 0 ? (
                                <Badge variant="secondary" className="text-[10px]">IRP {c.irps[0].numeroIrp}</Badge>
                              ) : null}
                              {c.pregoes.length > 0 ? (
                                <Badge variant="secondary" className="text-[10px]">PE {c.pregoes[0].numeroCompra}/{c.pregoes[0].anoCompra}</Badge>
                              ) : null}
                              {c.atas.length > 0 ? (
                                <Badge variant="secondary" className="text-[10px]">Ata {c.atas[0].numeroAta}</Badge>
                              ) : null}
                              {c.contratos.length > 0 ? (
                                <Badge variant="secondary" className="text-[10px]">Contrato {c.contratos[0].numero}</Badge>
                              ) : null}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="align-top text-right font-mono text-xs tabular-nums">
                          <div className="font-bold text-text-primary">{formatMoeda(c.valorTotalEstimado)}</div>
                          {c.valorOrcamentoExercicio > 0 ? (
                            <div className="mt-0.5 text-[11px] text-muted-foreground">
                              Orç. {formatMoeda(c.valorOrcamentoExercicio)}
                            </div>
                          ) : null}
                          {c.pregoes[0]?.valorHomologado ? (
                            <div className="mt-0.5 text-[11px] text-emerald-700">
                              Homolog. {formatMoeda(c.pregoes[0].valorHomologado)}
                            </div>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </DataTablePanel>
            </>
          ) : (
            /* Aba Cronograma Mensal */
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {porMes.map((bucket) => (
                <div
                  key={bucket.label}
                  className={cn(
                    'rounded-xl border border-border bg-card p-4',
                    bucket.contratacoes.length === 0 && 'opacity-55',
                  )}
                >
                  <div className="flex items-center justify-between border-b border-border/70 pb-2">
                    <div className="flex items-center gap-2 font-semibold text-text-primary">
                      <Calendar className="h-4 w-4 text-primary" />
                      <span>{bucket.label} / {ano}</span>
                    </div>
                    <span className="font-mono text-xs font-bold text-text-primary">
                      {formatMoeda(bucket.valor)}
                    </span>
                  </div>
                  {bucket.contratacoes.length === 0 ? (
                    <p className="py-4 text-xs text-muted-foreground">Sem contratações previstas para este mês.</p>
                  ) : (
                    <div className="mt-2.5 space-y-2">
                      {bucket.contratacoes.map((c) => (
                        <button
                          key={c.key}
                          type="button"
                          onClick={() => setSelectedContratacao(c)}
                          className="w-full rounded-lg border border-border/70 bg-muted/20 p-2.5 text-left text-xs transition-colors hover:border-primary/40 hover:bg-muted/40"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-primary">{c.descricaoArtefato}</span>
                            <EstagioBadge
                              estagio={c.estagio}
                              itensAtendidosCount={c.itensAtendidosCount}
                              itensCount={c.itensCount}
                            />
                          </div>
                          <div className="mt-1 line-clamp-2 font-medium text-text-primary">
                            {c.descricaoObjetoDfd ?? c.grupoContratacaoNome ?? c.tituloProjetoCompra ?? '-'}
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                            <span>
                              {c.dataInicioProcessoCompra
                                ? `${formatDataCurta(c.dataInicioProcessoCompra)} → ${formatDataCurta(c.dataFimProcessoCompra)}`
                                : `Desejada: ${formatDataCurta(c.dataDesejada)}`}
                            </span>
                            <span className="font-mono font-semibold text-text-primary">{formatMoeda(c.valorTotalEstimado)}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        /* Aba Compras Conjuntas (Rede IFRN) */
        <div className="space-y-5">
          {redeQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card py-16 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              Varrendo o PCA {ano} de todos os campi do IFRN no PNCP + Compras.gov.br para identificar compras compartilhadas...
            </div>
          ) : redeQuery.error ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
              Erro ao carregar PCA da rede IFRN: {redeQuery.error instanceof Error ? redeQuery.error.message : 'erro desconhecido'}
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard
                  title={`Total PCA ${ano} (IFRN)`}
                  value={formatMoeda((redeQuery.data?.resumoPorCampus ?? []).reduce((acc, c) => acc + c.valorTotalEstimado, 0))}
                  icon={Building2}
                  stitchColor="vibrant-blue"
                  progress={100}
                  progressLabel={`${redeQuery.data?.totalContratacoes ?? 0} contratações em ${(redeQuery.data?.resumoPorCampus ?? []).length} campi`}
                />
                <StatCard
                  title="Oportunidades conjuntas"
                  value={String(redeQuery.data?.oportunidadesConjuntas.length ?? 0)}
                  icon={Users}
                  stitchColor="emerald-green"
                  progress={100}
                  progressLabel="PDMs/classes/serviços planejados por 2+ campi no mesmo ano"
                />
                <StatCard
                  title="Potencial de escala"
                  value={formatMoeda((redeQuery.data?.oportunidadesConjuntas ?? []).reduce((acc, o) => acc + o.valorTotalCombinado, 0))}
                  icon={FileStack}
                  stitchColor="amber"
                  progress={100}
                  progressLabel="Soma estimada nos itens com demanda em múltiplos campi"
                />
              </div>

              <FilterPanel title={null}>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-9 pr-8"
                    placeholder="Filtrar oportunidades conjuntas por PDM, classe, material, serviço ou nome do campus..."
                  />
                  {search ? (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label="Limpar busca"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </FilterPanel>

              <DataTablePanel>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>PDM / Classe / Serviço comum</TableHead>
                      <TableHead>Campi do IFRN com a mesma demanda</TableHead>
                      <TableHead className="text-right">Qtd. combinada</TableHead>
                      <TableHead className="text-right">Valor combinado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {oportunidadesFiltradas.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">
                          Nenhuma oportunidade conjunta encontrada neste filtro.
                        </TableCell>
                      </TableRow>
                    ) : oportunidadesFiltradas.map((op) => (
                      <TableRow key={op.key}>
                        <TableCell className="max-w-[340px] align-top">
                          <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className="text-[10px]">{op.tipoItem}</Badge>
                            <span className="font-mono text-[11px] text-muted-foreground">{op.codigoGrupoOuPdm}</span>
                          </div>
                          <div className="mt-1 text-sm font-semibold text-text-primary">{op.nomeGrupoOuPdm}</div>
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="flex flex-wrap gap-1">
                            {op.campi.map((campus) => (
                              <button
                                key={campus.codigoUasg}
                                type="button"
                                onClick={() => {
                                  setCampusOverride(campus.codigoUasg);
                                  setViewTab('campus');
                                }}
                                title={`Abrir PCA de ${campusNome(campus.codigoUasg)} (${formatMoeda(campus.valorTotal)})`}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors hover:border-primary',
                                  campus.codigoUasg === campusUasg
                                    ? 'border-primary/40 bg-primary/10 text-primary'
                                    : 'border-border bg-muted/40 text-text-secondary',
                                )}
                              >
                                {campusNome(campus.codigoUasg)}
                                <ArrowRight className="h-2.5 w-2.5 opacity-60" />
                              </button>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell className="align-top text-right font-mono text-xs tabular-nums">
                          {op.quantidadeTotalCombinada > 0 ? formatQuantidade(op.quantidadeTotalCombinada) : '-'}
                        </TableCell>
                        <TableCell className="align-top text-right font-mono text-xs font-bold tabular-nums text-text-primary">
                          {formatMoeda(op.valorTotalCombinado)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </DataTablePanel>

              {/* Panorama por Campus do IFRN */}
              {(redeQuery.data?.resumoPorCampus ?? []).length > 0 ? (
                <section className="space-y-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Panorama do PCA {ano} por campus do IFRN ({redeQuery.data?.resumoPorCampus.length})
                  </h2>
                  <DataTablePanel>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Campus / UASG</TableHead>
                          <TableHead className="text-right">Contratações</TableHead>
                          <TableHead className="text-right">Itens</TableHead>
                          <TableHead className="text-right">Total estimado</TableHead>
                          <TableHead className="text-right">Ações</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(redeQuery.data?.resumoPorCampus ?? []).map((campus) => (
                          <TableRow key={campus.codigoUasg}>
                            <TableCell className="text-xs">
                              <div className="font-semibold text-text-primary">{campusNome(campus.codigoUasg)}</div>
                              <div className="font-mono text-[11px] text-muted-foreground">
                                UASG {campus.codigoUasg}
                                {campus.numeroControlePncp ? ` · ${campus.numeroControlePncp}` : ''}
                              </div>
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">{campus.contratacoesCount}</TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">{campus.itensCount}</TableCell>
                            <TableCell className="text-right font-mono text-xs font-bold tabular-nums text-text-primary">
                              {formatMoeda(campus.valorTotalEstimado)}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  onClick={() => {
                                    setCampusOverride(campus.codigoUasg);
                                    setViewTab('campus');
                                  }}
                                >
                                  Abrir campus
                                </Button>
                                {campus.urlPncp ? (
                                  <Button asChild size="sm" variant="ghost" className="h-7 px-2 text-xs">
                                    <a href={campus.urlPncp} target="_blank" rel="noreferrer" title="Abrir PCA oficial no PNCP">
                                      <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                  </Button>
                                ) : null}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </DataTablePanel>
                </section>
              ) : null}
            </>
          )}
        </div>
      )}

      <CicloDetalheSheet
        contratacao={selectedContratacao}
        onOpenChange={(open) => {
          if (!open) setSelectedContratacao(null);
        }}
      />
    </div>
  );
}
