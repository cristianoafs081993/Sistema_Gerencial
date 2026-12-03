import { useMemo, useState, type ReactNode } from 'react';
import {
  Eye,
  Layers,
  Wallet,
  CircleDollarSign,
  Hourglass,
  FileText,
  Search,
  PiggyBank,
  TrendingUp,
  ChevronRight,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { AtividadeDialog } from '@/components/modals/AtividadeDialog';
import { EmpenhoDialog } from '@/components/modals/EmpenhoDialog';
import { formatCurrency, normalizeCurrencyZero } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-mobile';
import { getOrigemKey, somarSaldoSuap } from '@/utils/origemSaldo';
import { extractPlanoInternoCode, matchEmpenhosToAtividades } from '@/utils/atividadeEmpenhoMatching';
import type { Atividade, Empenho } from '@/types';
import { useQuery } from '@tanstack/react-query';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { getSuapPlanUnitForCampus } from '@/lib/suapPlanUnits';
import { suapRdService, type RdLink } from '@/services/suapRdService';
import { SuapRdCaptureNotice } from '@/components/suap/SuapRdCaptureNotice';

const NAO_ASSOCIADOS_KEY = '__nao_associados__';

const saldoClassName = (saldo: number) =>
  saldo > 0 ? 'text-status-success' : saldo < 0 ? 'text-status-error' : 'text-muted-foreground';

type EmpenhosListaPopoverProps = {
  titulo: string;
  empenhos: Empenho[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (empenho: Empenho) => void;
  triggerClassName?: string;
  nota?: string;
  children: ReactNode;
};

function EmpenhosListaPopover({ titulo, empenhos, open, onOpenChange, onSelect, triggerClassName, nota, children }: EmpenhosListaPopoverProps) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`text-primary underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none ${triggerClassName ?? ''}`}
          title={titulo}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b border-border-default/60 px-3 py-2">
          <p className="text-xs font-semibold text-text-primary">{titulo}</p>
          {nota && <p className="mt-0.5 text-[11px] text-muted-foreground">{nota}</p>}
        </div>
        <ul className="max-h-64 overflow-y-auto py-1" aria-label={titulo}>
          {[...empenhos]
            .sort((left, right) => (right.valor || 0) - (left.valor || 0))
            .map((empenho) => (
              <li key={empenho.id || empenho.numero}>
                <button
                  type="button"
                  onClick={() => onSelect(empenho)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-xs font-semibold text-text-primary">{empenho.numero}</div>
                    {empenho.favorecidoNome && (
                      <div className="truncate text-[11px] text-muted-foreground" title={empenho.favorecidoNome}>
                        {empenho.favorecidoNome}
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 text-xs font-medium text-text-primary">{formatCurrency(empenho.valor || 0)}</span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

export interface DashboardOrigemAtividadesModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  origem: string | null;
  atividades: Atividade[];
  empenhos?: Empenho[];
  onSuccessAtividade?: () => void;
}

export function DashboardOrigemAtividadesModal({
  open,
  onOpenChange,
  origem,
  atividades = [],
  empenhos = [],
  onSuccessAtividade,
}: DashboardOrigemAtividadesModalProps) {
  const auth = useOptionalAuth();
  const org = auth?.userOrg?.id;
  const campus = auth?.userCampus.codigo ?? '158366';
  const unit = getSuapPlanUnitForCampus(campus).value;
  const rdQuery = useQuery({ queryKey: ['suap-rds', 'links', org, campus, unit],
    queryFn: () => suapRdService.read<RdLink>('atividade_empenho_vinculos', org!, campus, unit),
    enabled: open && !!org, staleTime: 60000, retry: false });
  const [selectedAtividadeForDialog, setSelectedAtividadeForDialog] = useState<Atividade | null>(null);
  const [isAtividadeDialogOpen, setIsAtividadeDialogOpen] = useState(false);
  const [empenhosPopoverAtividadeId, setEmpenhosPopoverAtividadeId] = useState<string | null>(null);
  const [selectedEmpenhoForDialog, setSelectedEmpenhoForDialog] = useState<Empenho | null>(null);
  const [apenasComSaldo, setApenasComSaldo] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const isMobile = useIsMobile();

  // Filtra as atividades pertencentes à origem selecionada
  const atividadesDaOrigem = useMemo(() => {
    if (!origem) return [];
    return atividades.filter((a) => getOrigemKey(a.origemRecurso) === origem);
  }, [atividades, origem]);

  // Empenhos totais da origem
  const empenhosDaOrigem = useMemo(() => {
    if (!origem) return [];
    return empenhos.filter((e) => getOrigemKey(e.origemRecurso) === origem && e.status !== 'cancelado');
  }, [empenhos, origem]);

  // Resolve before filtering by origin so classification differences cannot reassign official links.
  const { empenhosPorAtividadeMap, unmatchedEmpenhos } = useMemo(() => {
    if (!origem) return { empenhosPorAtividadeMap: new Map(), unmatchedEmpenhos: [] as Empenho[] };
    const resolved = matchEmpenhosToAtividades(atividades, empenhos, rdQuery.data ?? []);
    return { empenhosPorAtividadeMap: resolved.empenhosPorAtividadeMap,
      unmatchedEmpenhos: resolved.unmatchedEmpenhos.filter(e => empenhosDaOrigem.some(item => item.id === e.id)) };
  }, [atividades, empenhos, rdQuery.data, empenhosDaOrigem, origem]);

  const totalEmpenhadoOrigem = useMemo(
    () => empenhosDaOrigem.reduce((total, empenho) => total + (empenho.valor || 0), 0),
    [empenhosDaOrigem],
  );
  const totalNaoAssociado = useMemo(
    () => unmatchedEmpenhos.reduce((total, empenho) => total + (empenho.valor || 0), 0),
    [unmatchedEmpenhos],
  );

  // Enriquece as atividades com execução e com o saldo oficial do Plano 8 do SUAP.
  // O fallback preserva atividades legadas que ainda não possuem o campo sincronizado.
  const enrichedAtividades = useMemo(() => {
    return atividadesDaOrigem.map((atividade) => {
      const empInfo = empenhosPorAtividadeMap.get(atividade.id) || { total: 0, count: 0, empenhos: [] };
      const planejado = atividade.valorTotal || 0;
      const empenhadoIdentificado = empInfo.total;
      const saldo = atividade.saldoDisponivel ?? (planejado - empenhadoIdentificado);
      // Com o saldo oficial do SUAP, o empenhado e o que o SUAP ja consumiu da atividade
      // (planejado - saldo), para que Planejado - Empenhado = Saldo nos cards e nas linhas.
      const empenhado = atividade.saldoDisponivel != null ? Math.max(0, planejado - saldo) : empenhadoIdentificado;
      const percentual = planejado > 0 ? (empenhado / planejado) * 100 : 0;

      return {
        atividade,
        planejado,
        empenhado,
        saldo,
        percentual,
        empenhadoIdentificado,
        qtdEmpenhos: empInfo.count,
        empenhos: empInfo.empenhos,
      };
    });
  }, [atividadesDaOrigem, empenhosPorAtividadeMap]);

  // Métricas agregadas da origem inteira
  type AtividadeEnriquecida = (typeof enrichedAtividades)[number];

  // Totais da origem inteira (independem da busca e do filtro): batem com a linha da tabela
  // "Detalhamento por origem", que usa o mesmo saldo oficial do SUAP (ver origemSaldo.ts).
  const metricasOrigem = useMemo(() => {
    const totais = enrichedAtividades.reduce(
      (acc, item) => ({
        planejado: acc.planejado + item.planejado,
        empenhado: acc.empenhado + item.empenhado,
        saldo: acc.saldo + item.saldo,
        comSaldo: acc.comSaldo + (item.saldo > 0 ? 1 : 0),
      }),
      { planejado: 0, empenhado: 0, saldo: 0, comSaldo: 0 },
    );
    return {
      ...totais,
      saldo: normalizeCurrencyZero(totais.saldo),
      totalAtividades: enrichedAtividades.length,
      fonteSuap: somarSaldoSuap(atividadesDaOrigem) !== null,
    };
  }, [enrichedAtividades, atividadesDaOrigem]);

  // Lista filtrada e ordenada (maior saldo primeiro)
  const filteredAtividades = useMemo(() => {
    return enrichedAtividades
      .filter((item) => {
        if (apenasComSaldo && item.saldo <= 0) {
          return false;
        }

        if (!searchTerm.trim()) return true;
        const search = searchTerm.trim().toLowerCase();
        const matchCodigo = (item.atividade.atividade || '').toLowerCase().includes(search);
        const matchDesc = (item.atividade.descricao || '').toLowerCase().includes(search);
        const matchDim = (item.atividade.dimensao || '').toLowerCase().includes(search);
        const matchComp = (item.atividade.componenteFuncional || '').toLowerCase().includes(search);
        const matchPi = (item.atividade.planoInterno || '').toLowerCase().includes(search);
        const matchNd = (item.atividade.naturezaDespesa || '').toLowerCase().includes(search);

        return matchCodigo || matchDesc || matchDim || matchComp || matchPi || matchNd;
      })
      .sort((a, b) => {
        if (b.saldo !== a.saldo) {
          return b.saldo - a.saldo;
        }
        return (a.atividade.atividade || '').localeCompare(b.atividade.atividade || '');
      });
  }, [enrichedAtividades, apenasComSaldo, searchTerm]);

  // Totais dos itens exibidos
  const totaisVisiveis = useMemo(() => {
    return filteredAtividades.reduce(
      (acc, item) => ({
        planejado: acc.planejado + item.planejado,
        empenhado: acc.empenhado + item.empenhado,
        saldo: acc.saldo + item.saldo,
      }),
      { planejado: 0, empenhado: 0, saldo: 0 },
    );
  }, [filteredAtividades]);

  const handleOpenAtividadeDetails = (atv: Atividade) => {
    setSelectedAtividadeForDialog(atv);
    setIsAtividadeDialogOpen(true);
  };

  const handleOpenEmpenhoDetails = (empenho: Empenho) => {
    setEmpenhosPopoverAtividadeId(null);
    setSelectedEmpenhoForDialog(empenho);
  };

  // Mesmos números da linha na tabela "Detalhamento por origem" (ver origemSaldo.ts).
  const aEmpenhar = normalizeCurrencyZero(metricasOrigem.planejado - totalEmpenhadoOrigem);
  const execucaoOrigem = metricasOrigem.planejado > 0 ? (totalEmpenhadoOrigem / metricasOrigem.planejado) * 100 : 0;
  const emRequisicao = metricasOrigem.fonteSuap ? normalizeCurrencyZero(aEmpenhar - metricasOrigem.saldo) : 0;
  const vazioMensagem = apenasComSaldo
    ? 'Nenhuma atividade com saldo remanescente nesta origem.'
    : 'Nenhuma atividade encontrada nesta origem com os filtros atuais.';

  const renderEmpenhosLink = (item: AtividadeEnriquecida, className: string) =>
    item.qtdEmpenhos > 0 ? (
      <EmpenhosListaPopover
        titulo="Empenhos identificados"
        empenhos={item.empenhos}
        open={empenhosPopoverAtividadeId === item.atividade.id}
        onOpenChange={(isOpen) => setEmpenhosPopoverAtividadeId(isOpen ? item.atividade.id : null)}
        onSelect={handleOpenEmpenhoDetails}
        triggerClassName={className}
        nota={
          Math.abs(item.empenhadoIdentificado - item.empenhado) >= 0.01
            ? `Somam ${formatCurrency(item.empenhadoIdentificado)}; o SUAP indica ${formatCurrency(item.empenhado)} já consumido da atividade.`
            : undefined
        }
      >
        ({item.qtdEmpenhos} {item.qtdEmpenhos === 1 ? 'empenho' : 'empenhos'})
      </EmpenhosListaPopover>
    ) : null;

  const renderPlanoInterno = (atividade: Atividade) => {
    if (!atividade.planoInterno) return null;
    const codigo = extractPlanoInternoCode(atividade.planoInterno) || atividade.planoInterno;
    return (
      <span
        className="inline-flex max-w-full items-center rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold text-text-secondary"
        title={atividade.planoInterno}
      >
        PI {codigo}
      </span>
    );
  };

  const emptyState = (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center text-muted-foreground">
      <FileText className="h-8 w-8 text-slate-300 dark:text-slate-600" />
      <span className="text-sm">{vazioMensagem}</span>
      {apenasComSaldo && metricasOrigem.totalAtividades > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setApenasComSaldo(false)}
          className="text-xs text-primary underline hover:bg-transparent"
        >
          Ver todas as {metricasOrigem.totalAtividades} atividades
        </Button>
      )}
    </div>
  );

  const listaMobile = (
    <ul className="divide-y divide-border" aria-label="Atividades da origem">
      {filteredAtividades.map((item) => {
        const { atividade, planejado, empenhado, saldo, percentual } = item;
        return (
          <li key={atividade.id || atividade.atividade} className="px-4 py-3.5">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-snug text-text-primary">{atividade.atividade || 'Sem código'}</p>
                {atividade.descricao && atividade.descricao !== atividade.atividade ? (
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{atividade.descricao}</p>
                ) : null}
              </div>
              <div className="shrink-0 text-right">
                <p className={`text-sm font-bold tabular-nums ${saldoClassName(saldo)}`}>{formatCurrency(saldo)}</p>
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">livre SUAP</p>
              </div>
            </div>
            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(percentual, 100))}%` }} />
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="tabular-nums">
                {formatCurrency(empenhado)} de {formatCurrency(planejado)} · {percentual.toFixed(0)}%
              </span>
              {renderEmpenhosLink(item, 'text-[11px]')}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                {renderPlanoInterno(atividade)}
                {atividade.tipoAtividade && (
                  <span className="rounded-md border border-border-default/60 px-1.5 py-0.5 text-[10px] font-medium uppercase text-muted-foreground">
                    {atividade.tipoAtividade}
                  </span>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleOpenAtividadeDetails(atividade)}
                className="h-8 shrink-0 gap-1 px-2 text-xs text-primary"
              >
                <Eye className="h-3.5 w-3.5" />
                Ver detalhes
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );

  const tabelaDesktop = (
    <Table>
      <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm">
        <TableRow className="border-b border-border-default/60 hover:bg-transparent">
          <TableHead className="h-10 px-5 text-[11px] font-semibold uppercase tracking-wider">Atividade</TableHead>
          <TableHead className="h-10 px-3 text-[11px] font-semibold uppercase tracking-wider">Classificação</TableHead>
          <TableHead className="h-10 px-3 text-right text-[11px] font-semibold uppercase tracking-wider">Planejado</TableHead>
          <TableHead className="h-10 px-3 text-right text-[11px] font-semibold uppercase tracking-wider" title="Planejado menos o saldo disponível no SUAP">Consumido (SUAP)</TableHead>
          <TableHead className="h-10 px-3 text-right text-[11px] font-semibold uppercase tracking-wider">Livre (SUAP)</TableHead>
          <TableHead className="h-10 px-3 text-right text-[11px] font-semibold uppercase tracking-wider">Execução</TableHead>
          <TableHead className="h-10 w-12 px-3"><span className="sr-only">Ações</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {filteredAtividades.map((item) => {
          const { atividade, planejado, empenhado, saldo, percentual } = item;
          return (
            <TableRow key={atividade.id || atividade.atividade} className="border-b border-border-default/40 transition-colors hover:bg-muted/40">
              <TableCell className="max-w-[340px] px-5 py-3 align-top">
                <div className="flex items-start gap-2">
                  <p className="text-[13px] font-semibold leading-snug text-text-primary">{atividade.atividade || 'Sem código'}</p>
                  {atividade.tipoAtividade && (
                    <span className="mt-0.5 shrink-0 rounded border border-border-default/60 px-1 text-[9px] font-medium uppercase text-muted-foreground">
                      {atividade.tipoAtividade}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground" title={atividade.descricao}>
                  {atividade.descricao || 'Sem descrição cadastrada'}
                </p>
              </TableCell>
              <TableCell className="max-w-[220px] px-3 py-3 align-top text-xs">
                <div className="flex flex-col items-start gap-1">
                  {renderPlanoInterno(atividade) ?? <span className="text-muted-foreground">—</span>}
                  <span className="max-w-full truncate text-[11px] text-muted-foreground" title={[atividade.dimensao, atividade.componenteFuncional].filter(Boolean).join(' · ')}>
                    {atividade.dimensao || '—'}
                  </span>
                  {atividade.naturezaDespesa && (
                    <span className="max-w-full truncate font-mono text-[10px] text-muted-foreground" title={atividade.naturezaDespesa}>
                      ND {atividade.naturezaDespesa}
                    </span>
                  )}
                </div>
              </TableCell>
              <TableCell className="px-3 py-3 text-right align-top text-xs tabular-nums text-text-primary">{formatCurrency(planejado)}</TableCell>
              <TableCell className="px-3 py-3 text-right align-top text-xs tabular-nums text-text-primary">
                <div>{formatCurrency(empenhado)}</div>
                {renderEmpenhosLink(item, 'text-[10px]')}
              </TableCell>
              <TableCell className={`px-3 py-3 text-right align-top text-xs font-bold tabular-nums ${saldoClassName(saldo)}`}>
                {formatCurrency(saldo)}
              </TableCell>
              <TableCell className="px-3 py-3 text-right align-top">
                <div className="flex items-center justify-end gap-1.5">
                  <Progress value={Math.min(percentual, 100)} className="h-1.5 w-14" />
                  <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{percentual.toFixed(0)}%</span>
                </div>
              </TableCell>
              <TableCell className="px-3 py-3 text-center align-top">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleOpenAtividadeDetails(atividade)}
                  title="Ver / Editar detalhes da atividade"
                  className="h-7 w-7 p-0 text-text-muted hover:text-primary"
                >
                  <Eye className="h-4 w-4" />
                  <span className="sr-only">Ver detalhes</span>
                </Button>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );

  const filtroBotao = (ativo: boolean, label: string, count: number, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      className={`inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors sm:flex-none ${
        ativo ? 'bg-background text-text-primary shadow-sm' : 'text-muted-foreground hover:text-text-primary'
      }`}
    >
      {label}
      <span className={`rounded-full px-1.5 text-[10px] tabular-nums ${ativo ? 'bg-primary/10 text-primary' : 'bg-muted-foreground/10'}`}>{count}</span>
    </button>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-surface-card p-0 shadow-2xl sm:h-auto sm:max-h-[90vh] sm:w-[calc(100vw-2rem)] sm:max-w-6xl sm:rounded-xl sm:border sm:border-border-default [&>button:last-child]:z-20 [&>button:last-child]:bg-surface-card [&>button:last-child]:opacity-100">
          {/* No celular, cabeçalho e lista rolam juntos; no desktop, só a lista rola. */}
          <div className="min-h-0 flex-1 overflow-y-auto sm:flex sm:flex-col sm:overflow-hidden">
          {/* Cabeçalho */}
          <DialogHeader className="shrink-0 space-y-0 border-b border-border-default/60 px-4 pb-4 pt-4 text-left sm:px-6 sm:pt-5">
            <div className="flex items-start gap-3 pr-8">
              <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:flex">
                <Layers className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <DialogTitle className="text-base font-semibold text-text-primary">Atividades com Saldo da Origem</DialogTitle>
                  <Badge variant="brand" className="font-mono text-xs font-semibold">
                    PTRES {origem || 'Sem origem'}
                  </Badge>
                </div>
                <DialogDescription className="mt-1 hidden text-xs text-muted-foreground sm:block">
                  Quanto falta empenhar na origem e o que cada atividade ainda tem livre no SUAP.
                </DialogDescription>
              </div>
            </div>

            {/* Resumo da origem: os mesmos números da linha na tabela "Detalhamento por origem". */}
            <div className="mt-4 rounded-xl border border-border-default/70 bg-muted/30 p-3 sm:p-4" data-testid="origem-resumo">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <PiggyBank className="h-3.5 w-3.5" />
                    <span>Planejado</span>
                  </div>
                  <div className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary sm:text-base">{formatCurrency(metricasOrigem.planejado)}</div>
                </div>
                <div>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <TrendingUp className="h-3.5 w-3.5" />
                    <span>Empenhado (SIAFI)</span>
                  </div>
                  <div className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary sm:text-base">{formatCurrency(totalEmpenhadoOrigem)}</div>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-status-success">
                    <Wallet className="h-3.5 w-3.5" />
                    <span>A empenhar (SIAFI)</span>
                  </div>
                  <div className={`mt-0.5 text-lg font-bold tabular-nums sm:text-2xl ${saldoClassName(aEmpenhar)}`} data-testid="origem-a-empenhar">
                    {formatCurrency(aEmpenhar)}
                  </div>
                </div>
                <div
                  className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-2.5 py-1.5 -my-1.5 -mx-1"
                  data-testid="origem-em-requisicao"
                  title="Planejado já comprometido em requisições do SUAP (ex.: aguardando emissão do CDO) que ainda não viraram empenho no SIAFI"
                >
                  <div className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                    <Hourglass className="h-3.5 w-3.5" />
                    <span>Requisições em andamento</span>
                  </div>
                  <div className="mt-0.5 text-lg font-bold tabular-nums text-text-primary sm:text-2xl">
                    {metricasOrigem.fonteSuap ? formatCurrency(emRequisicao) : '—'}
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
                    <CircleDollarSign className="h-3.5 w-3.5" />
                    <span>Livre no SUAP</span>
                  </div>
                  <div className="mt-0.5 text-lg font-bold tabular-nums text-text-primary sm:text-2xl" data-testid="origem-livre-suap">
                    {metricasOrigem.fonteSuap ? formatCurrency(metricasOrigem.saldo) : '—'}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Progress value={Math.min(execucaoOrigem, 100)} className="h-2 flex-1" />
                <span className="text-xs font-semibold tabular-nums text-text-primary">{execucaoOrigem.toFixed(0)}% empenhado</span>
              </div>
              {metricasOrigem.fonteSuap ? (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Planejado − empenhado = a empenhar, que se divide em requisições em andamento no SUAP e livre no SUAP.
                </p>
              ) : null}
              <div
                className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border-default/60 pt-2.5 text-[11px] text-muted-foreground"
                data-testid="origem-empenhos-resumo"
              >
                <span>
                  Empenhado na origem (SIAFI):{' '}
                  <strong className="text-text-primary">{formatCurrency(totalEmpenhadoOrigem)}</strong> em {empenhosDaOrigem.length}{' '}
                  {empenhosDaOrigem.length === 1 ? 'empenho' : 'empenhos'}
                </span>
                {unmatchedEmpenhos.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <EmpenhosListaPopover
                      titulo="Empenhos sem atividade identificada"
                      empenhos={unmatchedEmpenhos}
                      open={empenhosPopoverAtividadeId === NAO_ASSOCIADOS_KEY}
                      onOpenChange={(isOpen) => setEmpenhosPopoverAtividadeId(isOpen ? NAO_ASSOCIADOS_KEY : null)}
                      onSelect={handleOpenEmpenhoDetails}
                      triggerClassName="text-[11px]"
                    >
                      {formatCurrency(totalNaoAssociado)} em {unmatchedEmpenhos.length}{' '}
                      {unmatchedEmpenhos.length === 1 ? 'empenho' : 'empenhos'} sem atividade identificada
                    </EmpenhosListaPopover>
                  </>
                )}
              </div>
            </div>

            {rdQuery.isError && <p className="mt-2 text-xs text-status-warning" role="alert">Não foi possível consultar os vínculos oficiais das RDs.</p>}
            {!rdQuery.isLoading && !rdQuery.isError && !rdQuery.data?.length && <SuapRdCaptureNotice campus={campus} unit={unit} enabled={open} />}

            {/* Busca e filtro */}
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:max-w-sm">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Buscar atividade, descrição, PI, componente..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-9 bg-background pl-8 text-xs"
                />
              </div>
              <div className="flex rounded-lg bg-muted p-1" role="group" aria-label="Filtrar atividades">
                {filtroBotao(apenasComSaldo, 'Com saldo', metricasOrigem.comSaldo, () => setApenasComSaldo(true))}
                {filtroBotao(!apenasComSaldo, 'Todas', metricasOrigem.totalAtividades, () => setApenasComSaldo(false))}
              </div>
            </div>
          </DialogHeader>

          {/* Lista */}
          <div className="sm:min-h-0 sm:flex-1 sm:overflow-auto">
            {filteredAtividades.length === 0 ? emptyState : isMobile ? listaMobile : tabelaDesktop}
          </div>
          </div>

          {/* Rodapé com os totais das atividades exibidas */}
          <DialogFooter className="flex-row items-center justify-between gap-3 border-t border-border-default/60 bg-muted/30 px-4 py-3 sm:space-x-0 sm:px-6">
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-text-muted">
              <span>
                Atividades exibidas: <strong className="text-text-primary">{filteredAtividades.length}</strong>
              </span>
              <span className="hidden sm:inline">
                Planejado: <strong className="text-text-primary">{formatCurrency(totaisVisiveis.planejado)}</strong>
              </span>
              <span className="hidden sm:inline">
                Consumido (SUAP): <strong className="text-text-primary">{formatCurrency(totaisVisiveis.empenhado)}</strong>
              </span>
              <span>
                Livre (SUAP): <strong className={`font-bold ${saldoClassName(totaisVisiveis.saldo)}`}>{formatCurrency(totaisVisiveis.saldo)}</strong>
              </span>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)} className="h-8 shrink-0 px-4 text-xs">
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {selectedEmpenhoForDialog && (
        <EmpenhoDialog
          readOnly
          open={!!selectedEmpenhoForDialog}
          onOpenChange={(isOpen) => {
            if (!isOpen) setSelectedEmpenhoForDialog(null);
          }}
          empenho={selectedEmpenhoForDialog}
          atividades={atividades}
          onSave={() => {}}
        />
      )}

      {/* Modal de Detalhes da Atividade individual quando o usuário clica em "Ver detalhes" */}
      {selectedAtividadeForDialog && (
        <AtividadeDialog
          open={isAtividadeDialogOpen}
          onOpenChange={(isOpen) => {
            setIsAtividadeDialogOpen(isOpen);
            if (!isOpen) {
              setSelectedAtividadeForDialog(null);
            }
          }}
          atividade={selectedAtividadeForDialog}
          defaultTipoAtividade={selectedAtividadeForDialog.tipoAtividade || 'campus'}
          onSuccess={() => {
            if (onSuccessAtividade) {
              onSuccessAtividade();
            }
          }}
        />
      )}
    </>
  );
}
