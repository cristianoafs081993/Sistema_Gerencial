import { Fragment, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bookmark,
  BookmarkCheck,
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Gavel,
  Loader2,
  MapPin,
  Package,
  Users,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { IrpPregaoTab } from '@/components/licitacoes/IrpPregao';
import { TablePagination } from '@/components/design-system/TablePagination';
import { IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import { formatDataCurta, formatMoeda, formatQuantidade } from '@/lib/atasSaldoView';
import {
  diasParaConclusaoIrp,
  formatDataHoraCurta,
  formatEnderecoEntrega,
  formatPrazoManifestacao,
  getIrpSituacaoTone,
  getManifestacaoTone,
  isIrpPrazoEncerrado,
  resumirManifestacoes,
  type IrpItem,
  type IrpManifestacao,
  type IrpManifestacaoSituacao,
  type IrpResumo,
  type IrpSituacaoTone,
  type IrpManifestacaoTone,
  type IrpTipoItem,
} from '@/lib/irpsCompras';
import { cn } from '@/lib/utils';
import { irpsComprasService, type IrpIdentity } from '@/services/irpsCompras';

const situacaoBadgeClass: Record<IrpSituacaoTone, string> = {
  open: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700',
  ndc: 'border-warning/30 bg-warning/10 text-warning',
  finished: 'border-border bg-muted text-muted-foreground',
  unknown: 'border-border bg-muted/50 text-muted-foreground',
};

const manifestacaoBadgeClass: Record<IrpManifestacaoTone, string> = {
  accepted: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700',
  pending: 'border-warning/30 bg-warning/10 text-warning',
  rejected: 'border-destructive/30 bg-destructive/10 text-destructive',
  unknown: 'border-border bg-muted text-muted-foreground',
};

function campusNome(codigo: string | null | undefined) {
  return IFRN_CAMPUSES.find((campus) => campus.codigo === codigo)?.nome ?? null;
}

function boolLabel(value: boolean | null | undefined) {
  if (value === true) return 'Sim';
  if (value === false) return 'Não';
  return '-';
}

function MetaItem({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value || value === '-') return null;
  return (
    <div className="rounded-lg border border-border/70 bg-card px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-0.5 break-words text-xs font-medium text-text-primary">{value}</div>
    </div>
  );
}

function ManifestacaoLocaisRow({ idManifestacao }: { idManifestacao: number }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['irp-locais-manifestacao', idManifestacao],
    queryFn: () => irpsComprasService.listLocaisEntregaManifestacao({ idManifestacao, pagina: 1, tamanhoPagina: 100 }),
    staleTime: 5 * 60_000,
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando locais de entrega da manifestação...
      </div>
    );
  }
  if (error) {
    return (
      <p className="py-1 text-xs text-destructive">
        Não foi possível carregar os locais: {error instanceof Error ? error.message : 'erro desconhecido'}
      </p>
    );
  }
  const locais = data?.resultado ?? [];
  if (locais.length === 0) {
    return <p className="py-1 text-xs text-muted-foreground">Nenhum local de entrega registrado para esta manifestação.</p>;
  }

  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Locais de entrega da manifestação #{idManifestacao} ({data?.totalRegistros ?? locais.length})
      </div>
      <div className="divide-y divide-border/60 rounded-md border border-border/70 bg-card">
        {locais.map((local) => (
          <div key={local.key} className="flex flex-col gap-1 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="font-medium text-text-primary">
                {campusNome(local.numeroUasgEntrega) ?? local.nomeUasgEntrega ?? local.numeroUasgEntrega ?? 'Local não identificado'}
                {local.numeroUasgEntrega ? (
                  <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">UASG {local.numeroUasgEntrega}</span>
                ) : null}
              </div>
              <div className="text-[11px] text-muted-foreground">{formatEnderecoEntrega(local)}</div>
            </div>
            <div className="flex shrink-0 items-center gap-4 text-right tabular-nums">
              <div>
                <div className="text-[10px] uppercase text-muted-foreground">Qtd.</div>
                <div className="font-semibold text-text-primary">{formatQuantidade(local.quantidade)}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-muted-foreground">Valor est.</div>
                <div className="font-semibold text-text-primary">
                  {local.valorTotal !== null ? formatMoeda(local.valorTotal) : 'Sigiloso'}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ResumoTab({ identity, resumoInicial }: { identity: IrpIdentity; resumoInicial: IrpResumo | null }) {
  const { data: detalhe, isLoading, error } = useQuery({
    queryKey: ['irp-detalhe', identity.uasgGerenciadora, identity.anoIrp, identity.sequencialIrp],
    queryFn: () => irpsComprasService.getDetalhe(identity),
    staleTime: 5 * 60_000,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando dados completos da IRP...
      </div>
    );
  }

  if (error) {
    return (
      <p className="py-6 text-sm text-destructive">
        Não foi possível carregar o detalhe da IRP: {error instanceof Error ? error.message : 'erro desconhecido'}
      </p>
    );
  }

  if (!detalhe) {
    return (
      <p className="py-6 text-sm text-muted-foreground">
        {resumoInicial?.titulo ?? 'Detalhes completos não disponíveis para esta IRP.'}
      </p>
    );
  }

  const adesaoTexto = detalhe.permitirAdesao === true
    ? detalhe.adesaoAta ? `Sim (fator ${detalhe.adesaoAta}x)` : 'Sim'
    : detalhe.permitirAdesao === false
      ? 'Não permite'
      : 'Não informado';

  const isUrl = detalhe.linkProcessoEletronicoJustificativa && /^https?:\/\//i.test(detalhe.linkProcessoEletronicoJustificativa);

  return (
    <div className="space-y-5">
      {detalhe.titulo ? (
        <div className="rounded-lg border border-border bg-muted/25 p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Objeto / Título</div>
          <p className="mt-1 text-sm leading-6 text-text-primary">{detalhe.titulo}</p>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Valor estimado</div>
          <div className="mt-1 font-mono text-sm font-bold tabular-nums text-text-primary">
            {detalhe.orcamentoSigiloso ? 'Sigiloso' : detalhe.valorEstimado !== null ? formatMoeda(detalhe.valorEstimado) : '-'}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Adesão na ata</div>
          <div className={cn(
            'mt-1 text-sm font-semibold',
            detalhe.permitirAdesao === true ? 'text-emerald-700' : detalhe.permitirAdesao === false ? 'text-destructive' : 'text-text-primary',
          )}>
            {adesaoTexto}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Compra SRP</div>
          <div className="mt-1 text-sm font-semibold text-text-primary">{boolLabel(detalhe.compraSrp)}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Artefatos digitais</div>
          <div className="mt-1 font-mono text-sm font-bold tabular-nums text-text-primary">{detalhe.quantidadeArtefatosDigitais}</div>
        </div>
      </div>

      <section className="space-y-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Calendar className="h-3.5 w-3.5" /> Cronograma
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <MetaItem label="Registro da IRP" value={formatDataHoraCurta(detalhe.dataHoraRegistro)} />
          <MetaItem label="Abertura p/ manifestação" value={formatDataCurta(detalhe.dataAbertura)} />
          <MetaItem label="Conclusão est. manifestação" value={formatDataCurta(detalhe.dataEstimadaConclusaoProcessoManifestacao)} />
          <MetaItem label="Início est. contratação" value={formatDataCurta(detalhe.dataEstimadaInicioProcessoContratacao)} />
          <MetaItem label="Conclusão est. contratação" value={formatDataCurta(detalhe.dataEstimadaConclusaoProcessoContratacao)} />
          <MetaItem label="Início propostas" value={formatDataHoraCurta(detalhe.dataHoraInicioRecebimentoPropostas)} />
          <MetaItem label="Fim propostas" value={formatDataHoraCurta(detalhe.dataHoraFimRecebimentoPropostas)} />
          <MetaItem label="Finalização da IRP" value={formatDataHoraCurta(detalhe.dataHoraFinalizacao)} />
          <MetaItem label="Validade da ata" value={formatDataCurta(detalhe.dataFimValidadeAta)} />
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <FileText className="h-3.5 w-3.5" /> Enquadramento e regras
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <MetaItem label="Processo administrativo" value={detalhe.numeroProcesso} />
          <MetaItem label="Contratação associada" value={detalhe.contratacao} />
          <MetaItem label="Controle interno UASG" value={detalhe.numeroControleInternoUasg} />
          <MetaItem label="Modalidade" value={detalhe.tipoContratacao} />
          <MetaItem label="Categoria" value={detalhe.categoria} />
          <MetaItem label="Tipo de objeto" value={detalhe.tipoObjeto ?? detalhe.descricaoObjeto} />
          <MetaItem label="Fundamento legal" value={detalhe.fundamentoLegal} />
          <MetaItem label="Critério de julgamento" value={detalhe.criterioJulgamento} />
          <MetaItem label="Modo de disputa" value={detalhe.modoDisputa} />
          <MetaItem label="Forma de realização" value={detalhe.formaRealizacao} />
          <MetaItem label="Regime de execução" value={detalhe.regimeExecucao} />
          <MetaItem label="Tratamento SRP" value={detalhe.tratamentoEspecificoSrp} />
          <MetaItem label="Preferência ME/EPP" value={boolLabel(detalhe.participacaoPreferencialMeEpp)} />
          <MetaItem label="Orçamento sigiloso" value={boolLabel(detalhe.orcamentoSigiloso)} />
          <MetaItem label="Contratação internacional" value={boolLabel(detalhe.contratacaoInternacional)} />
          <MetaItem label="Moeda" value={detalhe.moedaCompra} />
          <MetaItem label="Tipos de recurso" value={detalhe.tiposRecurso.length ? detalhe.tiposRecurso.join(', ') : null} />
          <MetaItem label="Prazo etapa lances" value={detalhe.prazoEtapaLances} />
          <MetaItem label="Processo eletrônico" value={boolLabel(detalhe.possuiProcessoEletronico)} />
          <MetaItem label="Contrato (recurso int.)" value={detalhe.numeroContrato} />
          <MetaItem label="Outras origens" value={detalhe.outrasOrigens} />
          <MetaItem
            label="Contrapartida"
            value={detalhe.valorContrapartida !== null ? formatMoeda(detalhe.valorContrapartida) : null}
          />
        </div>
      </section>

      {detalhe.linkProcessoEletronicoJustificativa ? (
        <div className="rounded-lg border border-border/70 bg-card p-3 text-xs">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Processo eletrônico / Justificativa
          </div>
          {isUrl ? (
            <a
              href={detalhe.linkProcessoEletronicoJustificativa}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              {detalhe.linkProcessoEletronicoJustificativa}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : (
            <p className="mt-1 text-text-primary">{detalhe.linkProcessoEletronicoJustificativa}</p>
          )}
        </div>
      ) : null}

      {detalhe.artefatosDigitais.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Artefatos digitais vinculados ({detalhe.artefatosDigitais.length})
          </h3>
          <div className="divide-y divide-border/70 rounded-lg border border-border bg-card">
            {detalhe.artefatosDigitais.map((artefato, idx) => (
              <div key={`${artefato.numeroDocumento ?? artefato.sequencial ?? idx}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                <div>
                  <span className="font-semibold text-text-primary">{artefato.tipo ?? 'Artefato'}</span>
                  {artefato.numeroDocumento ? <span className="ml-2 font-mono text-muted-foreground">{artefato.numeroDocumento}</span> : null}
                  {artefato.sequencial && artefato.ano ? (
                    <span className="ml-1.5 text-muted-foreground">({artefato.sequencial}/{artefato.ano})</span>
                  ) : null}
                </div>
                <div className="flex items-center gap-2 text-muted-foreground">
                  {artefato.statusCodigo ? <Badge variant="outline" className="text-[10px]">{artefato.statusCodigo}</Badge> : null}
                  {artefato.data ? <span>{formatDataCurta(artefato.data)}</span> : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {(detalhe.informacoesComplementares || detalhe.justificativaNaoPlanejada || detalhe.justificativaRealizacaoPresencial) ? (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Observações e justificativas
          </h3>
          {detalhe.informacoesComplementares ? (
            <div className="rounded-lg border border-border/70 bg-card p-3 text-xs">
              <div className="font-semibold text-muted-foreground">Informações complementares</div>
              <p className="mt-1 whitespace-pre-line text-text-primary">{detalhe.informacoesComplementares}</p>
            </div>
          ) : null}
          {detalhe.justificativaNaoPlanejada ? (
            <div className="rounded-lg border border-border/70 bg-card p-3 text-xs">
              <div className="font-semibold text-muted-foreground">Justificativa de ausência no PCA/PGC</div>
              <p className="mt-1 whitespace-pre-line text-text-primary">{detalhe.justificativaNaoPlanejada}</p>
            </div>
          ) : null}
          {detalhe.justificativaRealizacaoPresencial ? (
            <div className="rounded-lg border border-border/70 bg-card p-3 text-xs">
              <div className="font-semibold text-muted-foreground">Justificativa de realização presencial</div>
              <p className="mt-1 whitespace-pre-line text-text-primary">{detalhe.justificativaRealizacaoPresencial}</p>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function ItensTab({
  identity,
  onSelectItemLocais,
  onSelectItemManifestacoes,
}: {
  identity: IrpIdentity;
  onSelectItemLocais: (numeroItem: number) => void;
  onSelectItemManifestacoes: (numeroItem: number) => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [codigoItem, setCodigoItem] = useState('');
  const [tipoItem, setTipoItem] = useState<'todos' | IrpTipoItem>('todos');
  const [apenasBeneficio, setApenasBeneficio] = useState<'todos' | 'sim'>('todos');

  useEffect(() => {
    setPage(1);
  }, [identity.uasgGerenciadora, identity.anoIrp, identity.sequencialIrp]);

  const query = useQuery({
    queryKey: ['irp-itens', identity, page, pageSize, codigoItem.trim(), tipoItem, apenasBeneficio],
    queryFn: () => irpsComprasService.listItens({
      ...identity,
      codigoItem: codigoItem.trim() || undefined,
      tipoItem: tipoItem === 'todos' ? undefined : tipoItem,
      possuiBeneficio: apenasBeneficio === 'sim' ? true : undefined,
      pagina: page,
      tamanhoPagina: pageSize,
    }),
    staleTime: 5 * 60_000,
  });

  const itens = query.data?.resultado ?? [];
  const totalRegistros = query.data?.totalRegistros ?? 0;
  const totalPages = Math.max(1, query.data?.totalPaginas ?? 1);

  const grupos = useMemo(() => {
    const map = new Map<string, { numeroGrupo: number | null; apelidoGrupo: string | null; valorTotalGrupo: number | null; itens: IrpItem[] }>();
    for (const item of itens) {
      const key = item.numeroGrupo !== null ? `g-${item.numeroGrupo}` : 'sem-grupo';
      const current = map.get(key) ?? {
        numeroGrupo: item.numeroGrupo,
        apelidoGrupo: item.apelidoGrupo,
        valorTotalGrupo: item.valorTotalGrupo,
        itens: [],
      };
      current.itens.push(item);
      map.set(key, current);
    }
    return Array.from(map.values());
  }, [itens]);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Input
          value={codigoItem}
          onChange={(event) => { setCodigoItem(event.target.value); setPage(1); }}
          placeholder="Código CATMAT / CATSER"
          aria-label="Filtrar itens por código CATMAT ou CATSER"
        />
        <Select value={tipoItem} onValueChange={(value) => { setTipoItem(value as 'todos' | IrpTipoItem); setPage(1); }}>
          <SelectTrigger aria-label="Tipo do item"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Material e Serviço</SelectItem>
            <SelectItem value="Material">Somente Material</SelectItem>
            <SelectItem value="Serviço">Somente Serviço</SelectItem>
          </SelectContent>
        </Select>
        <Select value={apenasBeneficio} onValueChange={(value) => { setApenasBeneficio(value as 'todos' | 'sim'); setPage(1); }}>
          <SelectTrigger aria-label="Benefícios no item"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os itens</SelectItem>
            <SelectItem value="sim">Com benefício / margem / CIIA</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {query.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando itens da IRP...
        </div>
      ) : query.error ? (
        <p className="py-6 text-sm text-destructive">
          Não foi possível carregar os itens: {query.error instanceof Error ? query.error.message : 'erro desconhecido'}
        </p>
      ) : itens.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Nenhum item encontrado com esses filtros.</p>
      ) : (
        <div className="space-y-3">
          {grupos.map((grupo) => (
            <div key={grupo.numeroGrupo ?? 'sem-grupo'} className="overflow-hidden rounded-lg border border-border">
              {grupo.numeroGrupo !== null ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/50 px-3.5 py-2 text-xs">
                  <div className="font-semibold text-text-primary">
                    Grupo {grupo.numeroGrupo}
                    {grupo.apelidoGrupo ? ` · ${grupo.apelidoGrupo}` : ''}
                  </div>
                  {grupo.valorTotalGrupo !== null ? (
                    <div className="font-mono font-semibold tabular-nums text-text-primary">
                      Total do grupo: {formatMoeda(grupo.valorTotalGrupo)}
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="divide-y divide-border/70 bg-card">
                {grupo.itens.map((item) => (
                  <div key={item.key} className="space-y-2 p-3.5 text-xs">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center rounded border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-text-primary">
                            Item {item.numeroItem}
                          </span>
                          {item.tipoItem ? <Badge variant="outline" className="text-[10px]">{item.tipoItem}</Badge> : null}
                          {item.codigoItem ? (
                            <span className="font-mono text-[11px] text-muted-foreground">Código {item.codigoItem}</span>
                          ) : null}
                          {item.codigoNcm ? <span className="text-[11px] text-muted-foreground">· NCM {item.codigoNcm}</span> : null}
                          {item.codigoNbs ? <span className="text-[11px] text-muted-foreground">· NBS {item.codigoNbs}</span> : null}
                        </div>
                        <div className="text-sm font-semibold text-text-primary">
                          {item.apelidoItem ?? item.nomeItem ?? '-'}
                        </div>
                        {item.apelidoItem && item.nomeItem && item.apelidoItem !== item.nomeItem ? (
                          <div className="text-muted-foreground">{item.nomeItem}</div>
                        ) : null}
                        {item.descricaoItem ? (
                          <p className="line-clamp-3 leading-relaxed text-muted-foreground">{item.descricaoItem}</p>
                        ) : null}
                      </div>

                      <div className="shrink-0 space-y-1 sm:w-[190px] sm:text-right">
                        <div className="font-mono text-sm font-bold tabular-nums text-text-primary">
                          {item.orcamentoSigiloso
                            ? 'Sigiloso'
                            : item.valorEstimadoTotal !== null
                              ? formatMoeda(item.valorEstimadoTotal)
                              : '-'}
                        </div>
                        <div className="tabular-nums text-muted-foreground">
                          {formatQuantidade(item.quantidadeTotal)} {item.unidadeFornecimento ?? 'un.'}
                          {item.valorEstimadoUnitario !== null ? ` × ${formatMoeda(item.valorEstimadoUnitario)}` : ''}
                        </div>
                        {item.quantidadeMinimaAquisicao !== null ? (
                          <div className="text-[11px] text-muted-foreground">
                            Qtd. mínima: {formatQuantidade(item.quantidadeMinimaAquisicao)}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.criterioJulgamento ? (
                          <Badge variant="outline" className="text-[10px]">{item.criterioJulgamento}</Badge>
                        ) : null}
                        {item.tipoBeneficio ? (
                          <Badge variant="outline" className="border-brand-500/30 bg-brand-50 text-[10px] text-brand-700">
                            {item.tipoBeneficio}
                          </Badge>
                        ) : null}
                        {item.utilizarMargemPreferencia ? (
                          <Badge variant="outline" className="text-[10px]">
                            Margem pref.{item.margemPreferenciaNormal ? ` ${item.margemPreferenciaNormal}%` : ''}
                          </Badge>
                        ) : null}
                        {item.exigenciaConteudoNacional ? (
                          <Badge variant="outline" className="text-[10px]">Conteúdo nacional</Badge>
                        ) : null}
                        {item.numeroItemParticipacaoExclusiva !== null ? (
                          <Badge variant="outline" className="text-[10px]">
                            Cota ME/EPP: item {item.numeroItemParticipacaoExclusiva}
                          </Badge>
                        ) : null}
                        {item.numeroItemParticipacaoAberta !== null ? (
                          <Badge variant="outline" className="text-[10px]">
                            Ampla: item {item.numeroItemParticipacaoAberta}
                          </Badge>
                        ) : null}
                        {item.percentualMaximoSubcontratacao !== null ? (
                          <Badge variant="outline" className="text-[10px]">
                            Subcontratação: {item.percentualMinimoSubcontratacao ?? 0}%–{item.percentualMaximoSubcontratacao}%
                          </Badge>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 gap-1 px-2 text-xs"
                          onClick={() => onSelectItemLocais(item.numeroItem)}
                        >
                          <MapPin className="h-3 w-3" /> Locais
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 gap-1 px-2 text-xs"
                          onClick={() => onSelectItemManifestacoes(item.numeroItem)}
                        >
                          <Users className="h-3 w-3" /> Manifestações
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {totalRegistros > pageSize ? (
            <TablePagination
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
              totalItems={totalRegistros}
              pageSize={pageSize}
              pageSizeOptions={[25, 50, 100]}
              onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}

function LocaisEntregaTab({
  identity,
  campus,
  numeroItemFiltro,
  onClearNumeroItem,
}: {
  identity: IrpIdentity;
  campus: string | null;
  numeroItemFiltro: number | null;
  onClearNumeroItem: () => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [itemInput, setItemInput] = useState(numeroItemFiltro ? String(numeroItemFiltro) : '');
  const [uasgEntrega, setUasgEntrega] = useState('');
  const [uf, setUf] = useState('');
  const [municipio, setMunicipio] = useState('');

  useEffect(() => {
    setItemInput(numeroItemFiltro ? String(numeroItemFiltro) : '');
    setPage(1);
  }, [numeroItemFiltro, identity.uasgGerenciadora, identity.anoIrp, identity.sequencialIrp]);

  const parsedItem = Number(itemInput.trim());
  const numeroItem = Number.isInteger(parsedItem) && parsedItem > 0 ? parsedItem : undefined;

  const query = useQuery({
    queryKey: ['irp-locais-item', identity, page, pageSize, numeroItem, uasgEntrega.trim(), uf.trim(), municipio.trim()],
    queryFn: () => irpsComprasService.listLocaisEntregaItem({
      ...identity,
      numeroItem,
      uasgEntrega: uasgEntrega.trim() || undefined,
      uf: uf.trim() || undefined,
      municipio: municipio.trim() || undefined,
      pagina: page,
      tamanhoPagina: pageSize,
    }),
    staleTime: 5 * 60_000,
  });

  const locais = query.data?.resultado ?? [];
  const totalRegistros = query.data?.totalRegistros ?? 0;
  const totalPages = Math.max(1, query.data?.totalPaginas ?? 1);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Input
          value={itemInput}
          onChange={(event) => {
            setItemInput(event.target.value);
            if (!event.target.value.trim()) onClearNumeroItem();
            setPage(1);
          }}
          placeholder="Nº do item"
          aria-label="Filtrar locais por número do item"
        />
        <Input
          value={uasgEntrega}
          onChange={(event) => { setUasgEntrega(event.target.value); setPage(1); }}
          placeholder="UASG entrega (6 díg.)"
          aria-label="Filtrar locais por UASG de entrega"
        />
        <Input
          value={uf}
          maxLength={2}
          onChange={(event) => { setUf(event.target.value.toUpperCase()); setPage(1); }}
          placeholder="UF (ex.: RN)"
          aria-label="Filtrar locais por UF"
        />
        <Input
          value={municipio}
          onChange={(event) => { setMunicipio(event.target.value); setPage(1); }}
          placeholder="Município"
          aria-label="Filtrar locais por município"
        />
      </div>

      {query.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando locais de entrega...
        </div>
      ) : query.error ? (
        <p className="py-6 text-sm text-destructive">
          Não foi possível carregar os locais: {query.error instanceof Error ? query.error.message : 'erro desconhecido'}
        </p>
      ) : locais.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Nenhum local de entrega encontrado.</p>
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead>Unidade / Endereço</TableHead>
                  <TableHead className="text-right">Quantidade</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {locais.map((local) => {
                  const isCampus = Boolean(campus && local.uasgEntrega === campus);
                  const nomeCampus = campusNome(local.uasgEntrega);
                  return (
                    <TableRow key={local.key} className={isCampus ? 'bg-primary/[0.04]' : undefined}>
                      <TableCell className="align-top font-mono text-xs tabular-nums">{local.numeroItem}</TableCell>
                      <TableCell className="align-top text-xs">
                        <div className="font-medium text-text-primary">
                          {nomeCampus ?? local.nomeUasgEntrega ?? local.uasgEntrega ?? '-'}
                          {isCampus ? <span className="ml-1 text-primary">(seu campus)</span> : null}
                        </div>
                        <div className="text-muted-foreground">
                          {local.uasgEntrega ? `UASG ${local.uasgEntrega} · ` : ''}
                          {formatEnderecoEntrega(local)}
                        </div>
                      </TableCell>
                      <TableCell className="align-top text-right text-xs tabular-nums">
                        <div className="font-semibold text-text-primary">{formatQuantidade(local.quantidade)}</div>
                        {(local.participacaoAberta !== null || local.participacaoExclusiva !== null) ? (
                          <div className="text-[10px] text-muted-foreground">
                            Aberta {formatQuantidade(local.participacaoAberta)} · ME/EPP {formatQuantidade(local.participacaoExclusiva)}
                          </div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {totalRegistros > pageSize ? (
            <TablePagination
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
              totalItems={totalRegistros}
              pageSize={pageSize}
              pageSizeOptions={[25, 50, 100]}
              onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}

function ManifestacoesTab({
  identity,
  campus,
  numeroItemFiltro,
  initialUasgParticipante,
  onClearNumeroItem,
}: {
  identity: IrpIdentity;
  campus: string | null;
  numeroItemFiltro: number | null;
  initialUasgParticipante?: string | null;
  onClearNumeroItem: () => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [itemInput, setItemInput] = useState(numeroItemFiltro ? String(numeroItemFiltro) : '');
  const [uasgParticipante, setUasgParticipante] = useState(initialUasgParticipante ?? '');
  const [situacao, setSituacao] = useState<'todas' | IrpManifestacaoSituacao>('todas');
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  useEffect(() => {
    setItemInput(numeroItemFiltro ? String(numeroItemFiltro) : '');
    setUasgParticipante(initialUasgParticipante ?? '');
    setExpandedIds({});
    setPage(1);
  }, [numeroItemFiltro, initialUasgParticipante, identity.uasgGerenciadora, identity.anoIrp, identity.sequencialIrp]);

  const parsedItem = Number(itemInput.trim());
  const numeroItem = Number.isInteger(parsedItem) && parsedItem > 0 ? parsedItem : undefined;

  const query = useQuery({
    queryKey: ['irp-manifestacoes', identity, page, pageSize, numeroItem, uasgParticipante.trim(), situacao],
    queryFn: () => irpsComprasService.listManifestacoes({
      ...identity,
      numeroItem,
      uasgParticipante: uasgParticipante.trim() || undefined,
      situacao: situacao === 'todas' ? undefined : situacao,
      pagina: page,
      tamanhoPagina: pageSize,
    }),
    staleTime: 5 * 60_000,
  });

  const manifestacoes = query.data?.resultado ?? [];
  const totalRegistros = query.data?.totalRegistros ?? 0;
  const totalPages = Math.max(1, query.data?.totalPaginas ?? 1);
  const resumo = useMemo(() => resumirManifestacoes(manifestacoes), [manifestacoes]);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Input
          value={itemInput}
          onChange={(event) => {
            setItemInput(event.target.value);
            if (!event.target.value.trim()) onClearNumeroItem();
            setPage(1);
          }}
          placeholder="Nº do item"
          aria-label="Filtrar manifestações por número do item"
        />
        <Input
          value={uasgParticipante}
          onChange={(event) => { setUasgParticipante(event.target.value); setPage(1); }}
          placeholder="UASG participante (6 díg.)"
          aria-label="Filtrar manifestações por UASG participante"
        />
        <Select value={situacao} onValueChange={(value) => { setSituacao(value as 'todas' | IrpManifestacaoSituacao); setPage(1); }}>
          <SelectTrigger aria-label="Situação da manifestação"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas as situações</SelectItem>
            <SelectItem value="Aceita">Aceita</SelectItem>
            <SelectItem value="Em Análise">Em Análise</SelectItem>
            <SelectItem value="Recusada">Recusada</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {!query.isLoading && manifestacoes.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-medium text-text-primary">{totalRegistros} manifestação(ões)</span>
          <span>·</span>
          <span className="text-emerald-700">{resumo.aceitas} aceita(s)</span>
          <span className="text-warning">{resumo.emAnalise} em análise</span>
          <span className="text-destructive">{resumo.recusadas} recusada(s)</span>
          <span>· {resumo.uasgsUnicas} UASG(s) nesta página</span>
        </div>
      ) : null}

      {query.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando manifestações de interesse...
        </div>
      ) : query.error ? (
        <p className="py-6 text-sm text-destructive">
          Não foi possível carregar as manifestações: {query.error instanceof Error ? query.error.message : 'erro desconhecido'}
        </p>
      ) : manifestacoes.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma manifestação de interesse encontrada.</p>
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead>Participante / Avaliação</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead className="text-right">Qtd.</TableHead>
                  <TableHead className="text-right">Locais</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {manifestacoes.map((item: IrpManifestacao) => {
                  const expanded = Boolean(expandedIds[item.idManifestacao]);
                  const isCampus = Boolean(campus && item.uasgParticipante === campus);
                  const nomeCampus = campusNome(item.uasgParticipante);
                  return (
                    <Fragment key={item.key}>
                      <TableRow className={isCampus ? 'bg-primary/[0.04]' : undefined}>
                        <TableCell className="align-top font-mono text-xs tabular-nums">
                          {item.numeroItem ?? '-'}
                        </TableCell>
                        <TableCell className="align-top text-xs">
                          <div className="flex flex-wrap items-center gap-1.5 font-medium text-text-primary">
                            {nomeCampus ?? item.nomeUasgParticipante ?? item.uasgParticipante ?? '-'}
                            {isCampus ? <span className="text-primary">(seu campus)</span> : null}
                            {item.geradaAoDesdobrarItem ? (
                              <Badge variant="outline" className="text-[10px]">Desdobramento</Badge>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {item.uasgParticipante ? `UASG ${item.uasgParticipante}` : ''}
                            {item.pca ? ` · PCA ${item.pca}` : ''}
                            {item.dataHoraRegistro ? ` · Reg. ${formatDataHoraCurta(item.dataHoraRegistro)}` : ''}
                            {item.dataAvaliacao ? ` · Aval. ${formatDataCurta(item.dataAvaliacao)}` : ''}
                          </div>
                          {item.justificativaAvaliacao ? (
                            <div className="mt-1 text-[11px] text-text-secondary">
                              Justificativa: {item.justificativaAvaliacao}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="align-top">
                          <Badge variant="outline" className={cn('whitespace-nowrap text-[11px] font-semibold', manifestacaoBadgeClass[getManifestacaoTone(item.situacao)])}>
                            {item.situacao ?? '-'}
                          </Badge>
                        </TableCell>
                        <TableCell className="align-top text-right text-xs tabular-nums">
                          <div className="font-semibold text-text-primary">{formatQuantidade(item.quantidadeTotal)}</div>
                          {(item.participacaoAberta !== null || item.participacaoExclusiva !== null) ? (
                            <div className="text-[10px] text-muted-foreground">
                              Aberta {formatQuantidade(item.participacaoAberta)} · ME/EPP {formatQuantidade(item.participacaoExclusiva)}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="align-top text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1 px-2 text-xs"
                            aria-expanded={expanded}
                            onClick={() => setExpandedIds((prev) => ({ ...prev, [item.idManifestacao]: !expanded }))}
                          >
                            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                            Locais
                          </Button>
                        </TableCell>
                      </TableRow>
                      {expanded ? (
                        <TableRow className="bg-muted/25 hover:bg-muted/25">
                          <TableCell colSpan={5} className="px-4 py-3">
                            <ManifestacaoLocaisRow idManifestacao={item.idManifestacao} />
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {totalRegistros > pageSize ? (
            <TablePagination
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
              totalItems={totalRegistros}
              pageSize={pageSize}
              pageSizeOptions={[25, 50, 100]}
              onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}

export type IrpDetalheTab = 'resumo' | 'itens' | 'locais' | 'manifestacoes' | 'pregao';

export function IrpDetalheSheet({
  irp,
  campus,
  initialTab = 'resumo',
  initialUasgParticipante = null,
  temPregao = false,
  isAcompanhada = false,
  isTogglingAcompanhamento = false,
  onToggleAcompanhar,
  onOpenChange,
}: {
  irp: IrpResumo | null;
  campus: string | null;
  initialTab?: IrpDetalheTab;
  initialUasgParticipante?: string | null;
  /** A rotina diaria ja procurou o pregao gerado por esta IRP. */
  temPregao?: boolean;
  isAcompanhada?: boolean;
  isTogglingAcompanhamento?: boolean;
  onToggleAcompanhar?: (irp: IrpResumo) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [activeTab, setActiveTab] = useState<IrpDetalheTab>(initialTab);
  const [itemFiltroLocais, setItemFiltroLocais] = useState<number | null>(null);
  const [itemFiltroManifestacoes, setItemFiltroManifestacoes] = useState<number | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
    setItemFiltroLocais(null);
    setItemFiltroManifestacoes(null);
  }, [irp?.key, initialTab]);

  const identity: IrpIdentity | null = irp
    ? {
        uasgGerenciadora: irp.uasgGerenciadora,
        anoIrp: irp.anoIrp,
        sequencialIrp: irp.sequencialIrp,
      }
    : null;

  const dias = diasParaConclusaoIrp(irp?.dataConclusaoEstimada);
  const prazoTexto = formatPrazoManifestacao(dias, irp?.situacao);
  const prazoEncerrado = irp ? isIrpPrazoEncerrado(irp) : false;

  return (
    <Sheet open={Boolean(irp)} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <SheetHeader className="border-b border-border px-6 py-4 pr-12 text-left">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle>IRP {irp?.numeroIrp ?? ''}</SheetTitle>
              {irp?.situacao ? (
                <Badge
                  variant="outline"
                  title={prazoEncerrado ? 'Situação no Compras.gov.br: Aberta (prazo de manifestação já vencido)' : undefined}
                  className={cn(
                    'text-[11px] font-semibold',
                    prazoEncerrado
                      ? 'border-warning/40 bg-warning/10 text-warning'
                      : situacaoBadgeClass[getIrpSituacaoTone(irp.situacao)],
                  )}
                >
                  {prazoEncerrado ? 'Prazo encerrado' : irp.situacao}
                </Badge>
              ) : null}
              {prazoTexto ? (
                <Badge variant="outline" className="text-[11px] font-semibold">
                  {prazoTexto}
                </Badge>
              ) : null}
            </div>
            {irp && onToggleAcompanhar ? (
              <Button
                type="button"
                variant={isAcompanhada ? 'secondary' : 'outline'}
                size="sm"
                className="h-8 gap-1.5 text-xs"
                disabled={isTogglingAcompanhamento}
                onClick={() => onToggleAcompanhar(irp)}
              >
                {isAcompanhada ? (
                  <BookmarkCheck className="h-3.5 w-3.5 text-primary" />
                ) : (
                  <Bookmark className="h-3.5 w-3.5" />
                )}
                {isAcompanhada ? 'Acompanhando' : 'Acompanhar'}
              </Button>
            ) : null}
          </div>
          <SheetDescription className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className="inline-flex items-center gap-1">
              <Building2 className="h-3.5 w-3.5" />
              {irp ? `${irp.uasgGerenciadora} - ${campusNome(irp.uasgGerenciadora) ?? irp.nomeUasgGerenciadora ?? ''}` : ''}
            </span>
            {irp?.contratacao ? <span>· Contratação {irp.contratacao}</span> : null}
            {irp?.tipoContratacao ? <span>· {irp.tipoContratacao}</span> : null}
          </SheetDescription>
        </SheetHeader>

        {identity ? (
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as typeof activeTab)}
            className="flex flex-1 flex-col overflow-hidden"
          >
            <div className="border-b border-border bg-muted/20 px-6 py-2.5">
              <TabsList className={cn('w-full', temPregao ? 'flex justify-start overflow-x-auto sm:grid sm:grid-cols-5' : 'grid grid-cols-4')}>
                {temPregao ? (
                  <TabsTrigger value="pregao" className="gap-1.5 text-xs">
                    <Gavel className="hidden h-3.5 w-3.5 sm:inline" /> Pregão
                  </TabsTrigger>
                ) : null}
                <TabsTrigger value="resumo" className="gap-1.5 text-xs">
                  <FileText className="hidden h-3.5 w-3.5 sm:inline" /> Resumo
                </TabsTrigger>
                <TabsTrigger value="itens" className="gap-1.5 text-xs">
                  <Package className="hidden h-3.5 w-3.5 sm:inline" /> Itens
                </TabsTrigger>
                <TabsTrigger value="locais" className="gap-1.5 text-xs">
                  <MapPin className="hidden h-3.5 w-3.5 sm:inline" /> Locais
                </TabsTrigger>
                <TabsTrigger value="manifestacoes" className="gap-1.5 text-xs">
                  <Users className="hidden h-3.5 w-3.5 sm:inline" /> Manifestações
                </TabsTrigger>
              </TabsList>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {temPregao ? (
                <TabsContent value="pregao" className="mt-0">
                  <IrpPregaoTab identity={identity} tipoContratacao={irp?.tipoContratacao} />
                </TabsContent>
              ) : null}
              <TabsContent value="resumo" className="mt-0">
                <ResumoTab identity={identity} resumoInicial={irp} />
              </TabsContent>
              <TabsContent value="itens" className="mt-0">
                <ItensTab
                  identity={identity}
                  onSelectItemLocais={(num) => {
                    setItemFiltroLocais(num);
                    setActiveTab('locais');
                  }}
                  onSelectItemManifestacoes={(num) => {
                    setItemFiltroManifestacoes(num);
                    setActiveTab('manifestacoes');
                  }}
                />
              </TabsContent>
              <TabsContent value="locais" className="mt-0">
                <LocaisEntregaTab
                  identity={identity}
                  campus={campus}
                  numeroItemFiltro={itemFiltroLocais}
                  onClearNumeroItem={() => setItemFiltroLocais(null)}
                />
              </TabsContent>
              <TabsContent value="manifestacoes" className="mt-0">
                <ManifestacoesTab
                  identity={identity}
                  campus={campus}
                  numeroItemFiltro={itemFiltroManifestacoes}
                  initialUasgParticipante={initialUasgParticipante}
                  onClearNumeroItem={() => setItemFiltroManifestacoes(null)}
                />
              </TabsContent>
            </div>
          </Tabs>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
