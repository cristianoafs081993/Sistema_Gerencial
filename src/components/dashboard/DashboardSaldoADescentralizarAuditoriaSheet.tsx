import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn, formatCurrency } from '@/lib/utils';
import {
  faltaDescentralizar,
  saldoADescentralizarService,
  type AuditoriaCelulaAlvo,
  type AuditoriaCelulaSaldo,
  type SaldoADescentralizarCelula,
  type ValoresPorGrupo,
} from '@/services/saldoADescentralizar';

type Grupo = keyof ValoresPorGrupo;

export type ResumoCelulaAuditoria = {
  planejado: number;
  descentralizado: number;
  falta: number;
  excesso: number;
};

export type SelecaoAuditoriaCelula = {
  campusUasg: string;
  campusNome: string;
  ptres?: string;
  planoInterno?: string;
  grupo: Grupo;
  titulo: string;
  resumo: ResumoCelulaAuditoria;
  celula?: SaldoADescentralizarCelula;
};

export type LoadAuditoriaFn = (alvo: AuditoriaCelulaAlvo) => Promise<AuditoriaCelulaSaldo>;

const TOLERANCIA = 0.5;

const dateBrFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** Formata `YYYY-MM-DD` sem deslocamento de fuso e timestamps ISO no calendário local. */
export function formatDataAuditoria(value?: string | null): string | null {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const dateOnly = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return text;
  return dateBrFormatter.format(parsed);
}

const cacheKey = (alvo: AuditoriaCelulaAlvo) =>
  `${alvo.campusUasg}|${alvo.ptres ?? ''}|${alvo.planoInterno ?? ''}|${alvo.grupo ?? 'total'}`;

export function DashboardSaldoADescentralizarAuditoriaSheet({
  selecao,
  onClose,
  loadAuditoria = saldoADescentralizarService.getAuditoriaCelula,
}: {
  selecao: SelecaoAuditoriaCelula | null;
  onClose: () => void;
  loadAuditoria?: LoadAuditoriaFn;
}) {
  const [cache] = useState(() => new Map<string, AuditoriaCelulaSaldo>());
  const [dados, setDados] = useState<AuditoriaCelulaSaldo | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [buscaAtividades, setBuscaAtividades] = useState('');
  const [buscaNotas, setBuscaNotas] = useState('');

  useEffect(() => {
    setBuscaAtividades('');
    setBuscaNotas('');
    if (!selecao) {
      setDados(null);
      setCarregando(false);
      setErro(null);
      return;
    }

    const alvo: AuditoriaCelulaAlvo = {
      campusUasg: selecao.campusUasg,
      ptres: selecao.ptres,
      planoInterno: selecao.planoInterno,
      grupo: selecao.grupo,
    };
    const key = cacheKey(alvo);
    const cached = cache.get(key);
    if (cached && tentativa === 0) {
      setDados(cached);
      setCarregando(false);
      setErro(null);
      return;
    }

    let cancelled = false;
    setCarregando(true);
    setErro(null);
    loadAuditoria(alvo)
      .then((resultado) => {
        if (cancelled) return;
        cache.set(key, resultado);
        setDados(resultado);
        setCarregando(false);
      })
      .catch(() => {
        if (cancelled) return;
        setDados(null);
        setErro('Não foi possível carregar os registros desta célula.');
        setCarregando(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selecao, loadAuditoria, cache, tentativa]);

  const atividadesFiltradas = useMemo(() => {
    if (!dados) return [];
    const termo = buscaAtividades.trim().toLowerCase();
    if (!termo) return dados.atividades;
    return dados.atividades.filter((item) =>
      item.atividade.toLowerCase().includes(termo)
      || item.planoInterno.toLowerCase().includes(termo)
      || item.ptres.toLowerCase().includes(termo),
    );
  }, [dados, buscaAtividades]);

  const notasFiltradas = useMemo(() => {
    if (!dados) return [];
    const termo = buscaNotas.trim().toLowerCase();
    if (!termo) return dados.notas;
    return dados.notas.filter((item) =>
      item.descricao.toLowerCase().includes(termo)
      || item.planoInterno.toLowerCase().includes(termo)
      || item.ptres.toLowerCase().includes(termo)
      || (item.naturezaDespesa ?? '').toLowerCase().includes(termo)
      || (item.notaCredito ?? '').toLowerCase().includes(termo),
    );
  }, [dados, buscaNotas]);

  const status = useMemo(() => {
    if (!selecao) return null;
    if (selecao.resumo.excesso >= TOLERANCIA) {
      return { label: 'Recebeu a mais', className: 'bg-red-100 text-red-900' };
    }
    if (selecao.resumo.falta >= TOLERANCIA) {
      return { label: 'Falta receber', className: 'bg-amber-100 text-amber-900' };
    }
    return { label: 'Recebeu tudo', className: 'bg-emerald-100 text-emerald-900' };
  }, [selecao]);

  const descentralizadoTotal = selecao ? selecao.resumo.descentralizado + selecao.resumo.excesso : 0;
  const mostrarDivergenciaContaNotas = Boolean(
    selecao
    && dados
    && dados.fonteDescentralizado === 'conta'
    && dados.valorContaSaldo !== null
    && !selecao.planoInterno
    && selecao.grupo === 'total'
    && Math.abs(dados.valorContaSaldo - dados.somaNotas) >= 0.01,
  );
  const pisDetalhe = useMemo(() => {
    if (!selecao?.celula?.pis || selecao.celula.pis.length <= 1 || selecao.planoInterno) return [];
    return [...selecao.celula.pis]
      .filter((pi) => pi.planejado[selecao.grupo] > 0 || pi.descentralizado[selecao.grupo] > 0)
      .sort((a, b) => {
        const faltaA = Math.max(a.planejado[selecao.grupo] - a.descentralizado[selecao.grupo], 0);
        const faltaB = Math.max(b.planejado[selecao.grupo] - b.descentralizado[selecao.grupo], 0);
        return faltaB - faltaA || b.planejado[selecao.grupo] - a.planejado[selecao.grupo];
      });
  }, [selecao]);

  return (
    <Sheet open={Boolean(selecao)} onOpenChange={(open) => { if (!open) { setTentativa(0); onClose(); } }}>
      <SheetContent
        side="right"
        data-testid="saldo-a-descentralizar-auditoria-sheet"
        className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        {selecao ? (
          <>
            <SheetHeader className="border-b border-border px-5 py-4 pr-12 text-left">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle className="text-base font-semibold leading-snug">{selecao.titulo}</SheetTitle>
                {status ? (
                  <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold', status.className)}>
                    {status.label}
                  </span>
                ) : null}
              </div>
              <SheetDescription className="text-xs">
                UASG {selecao.campusUasg}
                {selecao.ptres ? ` · PTRES ${selecao.ptres}` : ' · Todos os PTRES planejados'}
                {selecao.planoInterno ? ` · PI ${selecao.planoInterno}` : ''}
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              <section aria-label="Memória de cálculo" className="space-y-2.5 rounded-lg border border-border bg-muted/20 p-3.5 text-xs">
                <div className="space-y-0.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-muted-foreground">Planejado (Plano 8 SUAP)</span>
                    <span className="font-semibold tabular-nums text-foreground">{formatCurrency(selecao.resumo.planejado)}</span>
                  </div>
                  {dados ? (
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                      <span>
                        {dados.saldoDisponivelSuap !== null
                          ? `Saldo disponível no SUAP: ${formatCurrency(dados.saldoDisponivelSuap)}`
                          : 'Saldo disponível no SUAP indisponível'}
                      </span>
                      <span>
                        {dados.atividadesCount} atividade{dados.atividadesCount === 1 ? '' : 's'}
                        {dados.ultimaAtualizacaoSuap ? ` · ${formatDataAuditoria(dados.ultimaAtualizacaoSuap)}` : ''}
                      </span>
                    </div>
                  ) : null}
                </div>

                <div className="space-y-0.5 border-t border-border/70 pt-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-muted-foreground">Descentralizado</span>
                    <span className="font-semibold tabular-nums text-foreground">{formatCurrency(descentralizadoTotal)}</span>
                  </div>
                  {dados ? (
                    <div className="space-y-0.5 text-[11px] text-muted-foreground">
                      <p>
                        {dados.fonteDescentralizado === 'conta'
                          ? `Fonte: Saldo da conta contábil${dados.atualizacaoContaSaldo ? ` (${formatDataAuditoria(dados.atualizacaoContaSaldo)})` : ''}${selecao.planoInterno ? ' · rateado pelo peso das NCs' : ''}`
                          : dados.fonteDescentralizado === 'notas'
                            ? 'Fonte: Soma das notas de crédito'
                            : 'Sem descentralizações importadas nesta UG'}
                      </p>
                      {mostrarDivergenciaContaNotas && dados.valorContaSaldo !== null ? (
                        <p className="tabular-nums">
                          Soma das NCs: {formatCurrency(dados.somaNotas)} (diferença de {formatCurrency(dados.valorContaSaldo - dados.somaNotas)} para a conta)
                        </p>
                      ) : null}
                      {dados.primeiraNotaData ? (
                        <p>
                          Período das NCs: {formatDataAuditoria(dados.primeiraNotaData)} a {formatDataAuditoria(dados.ultimaNotaData)} ({dados.notasCount} {dados.notasCount === 1 ? 'nota' : 'notas'})
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className="space-y-1 border-t border-border/70 pt-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium text-foreground">Falta descentralizar</span>
                    <span className="text-sm font-bold tabular-nums text-foreground">{formatCurrency(selecao.resumo.falta)}</span>
                  </div>
                  {selecao.resumo.excesso >= TOLERANCIA ? (
                    <div className="flex items-baseline justify-between gap-3 text-destructive">
                      <span className="font-medium">Recebido a mais</span>
                      <span className="font-bold tabular-nums">{formatCurrency(selecao.resumo.excesso)}</span>
                    </div>
                  ) : null}
                  {selecao.celula && selecao.grupo === 'total' && (selecao.celula.planejado.custeio > 0 || selecao.celula.planejado.capital > 0) ? (
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 pt-1 text-[11px] text-muted-foreground">
                      {(['custeio', 'capital'] as const)
                        .filter((g) => selecao.celula!.planejado[g] > 0 || selecao.celula!.descentralizado[g] > 0)
                        .map((g) => (
                          <span key={g} className="tabular-nums">
                            Falta em {g}: <strong className="font-medium text-foreground">{formatCurrency(faltaDescentralizar(selecao.celula!, g))}</strong>
                          </span>
                        ))}
                    </div>
                  ) : null}
                </div>
              </section>

              {pisDetalhe.length > 0 ? (
                <section aria-label="Composição por plano interno" className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-foreground">Por plano interno (PI)</h3>
                  <div className="divide-y divide-border rounded-lg border border-border text-xs">
                    {pisDetalhe.map((pi) => {
                      const plan = pi.planejado[selecao.grupo];
                      const desc = pi.descentralizado[selecao.grupo];
                      const diff = plan - desc;
                      return (
                        <div key={pi.planoInterno} className="flex items-center justify-between gap-2 px-3 py-2">
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] font-semibold text-foreground">{pi.planoInterno}</p>
                            <p className="text-[11px] tabular-nums text-muted-foreground">
                              Plan. {formatCurrency(plan)} · Desc. {formatCurrency(desc)}
                            </p>
                          </div>
                          <span
                            className={cn(
                              'shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums',
                              diff <= -TOLERANCIA
                                ? 'bg-red-100 text-red-900'
                                : diff >= TOLERANCIA
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-emerald-100 text-emerald-900',
                            )}
                          >
                            {diff <= -TOLERANCIA
                              ? `+${formatCurrency(Math.abs(diff))}`
                              : diff >= TOLERANCIA
                                ? formatCurrency(diff)
                                : '✓'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {carregando ? (
                <div role="status" aria-live="polite" aria-busy="true" className="space-y-2 py-4">
                  <div className="skeleton h-9 w-full rounded-lg" aria-hidden />
                  <div className="skeleton h-16 w-full rounded-lg" aria-hidden />
                  <div className="skeleton h-16 w-full rounded-lg" aria-hidden />
                  <span className="sr-only">Carregando atividades e notas de crédito da célula...</span>
                </div>
              ) : erro ? (
                <div role="alert" className="flex flex-col items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
                  <p>{erro}</p>
                  <button
                    type="button"
                    onClick={() => setTentativa((n) => n + 1)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 font-medium text-foreground hover:bg-muted"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                    Tentar novamente
                  </button>
                </div>
              ) : dados ? (
                <Tabs defaultValue="atividades" className="space-y-3">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="atividades">Atividades ({dados.atividadesCount})</TabsTrigger>
                    <TabsTrigger value="notas">Notas de crédito ({dados.notasCount})</TabsTrigger>
                  </TabsList>

                  <TabsContent value="atividades" className="space-y-2.5">
                    {dados.atividades.length > 6 ? (
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                        <Input
                          value={buscaAtividades}
                          onChange={(event) => setBuscaAtividades(event.target.value)}
                          placeholder="Filtrar atividades ou PI..."
                          aria-label="Filtrar atividades"
                          className="h-8 pl-8 text-xs"
                        />
                      </div>
                    ) : null}

                    {atividadesFiltradas.length === 0 ? (
                      <p className="py-4 text-center text-xs text-muted-foreground">
                        Nenhuma atividade encontrada neste recorte.
                      </p>
                    ) : (
                      <div className="divide-y divide-border rounded-lg border border-border">
                        {atividadesFiltradas.map((item) => (
                          <div key={item.id} className="flex items-start justify-between gap-3 px-3 py-2.5 text-xs">
                            <div className="min-w-0 space-y-1">
                              <p title={item.atividade} className="line-clamp-2 font-medium leading-snug text-foreground">
                                {item.atividade}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                {!selecao.ptres ? <span className="font-mono">{item.ptres}</span> : null}
                                <span className="font-mono">{item.planoInterno}</span>
                                {item.grupo ? <span className="capitalize">· {item.grupo}</span> : null}
                              </div>
                            </div>
                            <div className="shrink-0 text-right tabular-nums">
                              <p className="font-semibold text-foreground">{formatCurrency(item.valorTotal)}</p>
                              {item.saldoDisponivel !== null ? (
                                <p className="text-[11px] text-muted-foreground">
                                  Saldo: {formatCurrency(item.saldoDisponivel)}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </TabsContent>

                  <TabsContent value="notas" className="space-y-2.5">
                    {dados.contas.length > 0 ? (
                      <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs">
                        <p className="mb-1.5 font-semibold text-foreground">Saldo da conta contábil</p>
                        <div className="space-y-1">
                          {dados.contas.map((conta) => (
                            <div key={conta.ptres} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-mono text-muted-foreground">
                                PTRES {conta.ptres}
                                {conta.updatedAt ? ` · ${formatDataAuditoria(conta.updatedAt)}` : ''}
                              </span>
                              <span className="font-semibold tabular-nums text-foreground">{formatCurrency(conta.valor)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {dados.notas.length > 6 ? (
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                        <Input
                          value={buscaNotas}
                          onChange={(event) => setBuscaNotas(event.target.value)}
                          placeholder="Filtrar notas por descrição, PI ou ND..."
                          aria-label="Filtrar notas de crédito"
                          className="h-8 pl-8 text-xs"
                        />
                      </div>
                    ) : null}

                    {notasFiltradas.length === 0 ? (
                      <p className="py-4 text-center text-xs text-muted-foreground">
                        Nenhuma nota de crédito encontrada neste recorte.
                      </p>
                    ) : (
                      <div className="divide-y divide-border rounded-lg border border-border">
                        {notasFiltradas.map((nota) => (
                          <div key={nota.id} className="flex items-start justify-between gap-3 px-3 py-2.5 text-xs">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span>{formatDataAuditoria(nota.dataEmissao) ?? 'Sem data'}</span>
                                {!selecao.ptres ? <span className="font-mono">· {nota.ptres}</span> : null}
                                <span className="font-mono">· {nota.planoInterno}</span>
                                {nota.naturezaDespesa ? <span className="font-mono">· ND {nota.naturezaDespesa}</span> : null}
                              </div>
                              <p title={nota.descricao} className="line-clamp-2 leading-snug text-foreground">
                                {nota.descricao || nota.notaCredito || 'Sem descrição'}
                              </p>
                            </div>
                            <span
                              className={cn(
                                'shrink-0 font-semibold tabular-nums',
                                nota.valor < 0 ? 'text-destructive' : 'text-foreground',
                              )}
                            >
                              {formatCurrency(nota.valor)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              ) : null}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
