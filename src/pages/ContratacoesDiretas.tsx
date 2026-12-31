import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  FileCheck2,
  Gavel,
  Loader2,
  RefreshCw,
  Scale,
  Search,
  X,
} from 'lucide-react';

import { HeaderSubtitle } from '@/components/HeaderParts';
import { StatCard } from '@/components/StatCard';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { FilterPanel } from '@/components/design-system/FilterPanel';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Contratacao14133DetalheSheet } from '@/components/licitacoes/Contratacao14133DetalheSheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { formatDataCurta, formatMoeda } from '@/lib/atasSaldoView';
import { DEFAULT_IFRN_CAMPUS_UASG, IFRN_CAMPUSES } from '@/lib/ifrnCampuses';
import {
  MODALIDADE_DISPENSA,
  MODALIDADE_INEXIGIBILIDADE,
  normalizeSearchText,
  type Contratacao14133,
} from '@/lib/contratacoes14133';
import { cn } from '@/lib/utils';
import { contratacoes14133Service } from '@/services/contratacoes14133';

type ModalidadeFiltro = 'diretas' | '8' | '9' | '4' | '6' | '12';
type EscopoLista = 'campus' | 'ifrn';

const TODO_IFRN = '__ifrn__';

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

function modalidadesParaFiltro(filtro: ModalidadeFiltro): number[] {
  if (filtro === 'diretas') return [MODALIDADE_DISPENSA, MODALIDADE_INEXIGIBILIDADE];
  return [Number(filtro)];
}

export default function ContratacoesDiretas() {
  const { userCampus, isSuperAdmin } = useAuth();
  const [syncingManual, setSyncingManual] = useState(false);
  const defaultCampus = userCampus?.codigo ?? DEFAULT_IFRN_CAMPUS_UASG;
  const currentYear = new Date().getUTCFullYear();
  const yearOptions = useMemo(
    () => [currentYear, currentYear - 1, currentYear - 2, currentYear - 3].filter((y) => y >= 2021),
    [currentYear],
  );

  const [ano, setAno] = useState<number>(currentYear);
  const [campusOverride, setCampusOverride] = useState<string | null>(null);
  const campusUasg = campusOverride ?? defaultCampus;

  const [escopoLista, setEscopoLista] = useState<EscopoLista>('campus');
  const [modalidadeFiltro, setModalidadeFiltro] = useState<ModalidadeFiltro>('diretas');
  const [searchDiretas, setSearchDiretas] = useState('');
  const [somenteArt75, setSomenteArt75] = useState(false);
  const [selectedContratacao, setSelectedContratacao] = useState<Contratacao14133 | null>(null);

  const diretasQuery = useQuery({
    queryKey: ['contratacoes-14133-listar', ano, escopoLista, campusUasg, modalidadeFiltro],
    queryFn: () =>
      contratacoes14133Service.listar({
        ano,
        modalidades: modalidadesParaFiltro(modalidadeFiltro),
        escopo: escopoLista,
        unidadeOrgaoCodigoUnidade: escopoLista === 'campus' ? campusUasg : undefined,
      }),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const contratacoesLista = useMemo(
    () => diretasQuery.data?.contratacoes ?? [],
    [diretasQuery.data?.contratacoes],
  );

  const filteredContratacoes = useMemo(() => {
    const needle = normalizeSearchText(searchDiretas);
    return contratacoesLista.filter((c) => {
      if (somenteArt75 && c.enquadramentoArt75 !== 'inciso-i' && c.enquadramentoArt75 !== 'inciso-ii') {
        return false;
      }
      if (!needle) return true;
      const hay = normalizeSearchText(
        [
          c.numeroCompra,
          c.processo,
          c.objetoCompra,
          c.amparoLegalNome,
          c.modalidadeNome,
          c.uasgCodigo,
          c.uasgNome,
          c.numeroControlePncp,
        ]
          .filter(Boolean)
          .join(' '),
      );
      return needle.split(' ').every((part) => hay.includes(part));
    });
  }, [contratacoesLista, searchDiretas, somenteArt75]);

  const kpisDiretas = useMemo(() => {
    let dispensas = 0;
    let art75Valor = 0;
    let inexigibilidades = 0;
    let estimado = 0;
    let homologado = 0;
    for (const c of filteredContratacoes) {
      if (c.modalidadeId === MODALIDADE_DISPENSA) dispensas += 1;
      if (c.enquadramentoArt75 === 'inciso-i' || c.enquadramentoArt75 === 'inciso-ii') art75Valor += 1;
      if (c.modalidadeId === MODALIDADE_INEXIGIBILIDADE) inexigibilidades += 1;
      estimado += c.valorTotalEstimado ?? 0;
      homologado += c.valorTotalHomologado ?? 0;
    }
    return { dispensas, art75Valor, inexigibilidades, estimado, homologado };
  }, [filteredContratacoes]);

  const activeFetching = syncingManual || diretasQuery.isFetching;
  const lastSyncLabel = formatSyncDateTime(diretasQuery.data?.lastSyncAt);

  const handleManualSync = async () => {
    setSyncingManual(true);
    try {
      await contratacoes14133Service.syncYear(ano);
      await diretasQuery.refetch();
    } finally {
      setSyncingManual(false);
    }
  };

  return (
    <div className="space-y-5 pb-10">
      <HeaderSubtitle>Licitações / Contratações Diretas (Lei 14.133)</HeaderSubtitle>

      <PageHeader
        compact
        actions={
          lastSyncLabel || isSuperAdmin ? (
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
                  disabled={activeFetching}
                  aria-label="Sincronizar ano com o PNCP"
                  onClick={() => void handleManualSync()}
                >
                  <RefreshCw className={cn('h-3.5 w-3.5', activeFetching && 'animate-spin')} />
                  <span className="hidden sm:inline">Sincronizar</span>
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          title={`Contratações (${ano})`}
          value={String(filteredContratacoes.length)}
          isLoading={diretasQuery.isLoading}
          icon={Gavel}
          stitchColor="vibrant-blue"
          progress={100}
          progressLabel={escopoLista === 'ifrn' ? 'Todos os campi do IFRN' : `UASG ${campusUasg} · ${campusNome(campusUasg)}`}
        />
        <StatCard
          title="Dispensas de Licitação"
          value={String(kpisDiretas.dispensas)}
          isLoading={diretasQuery.isLoading}
          icon={Scale}
          stitchColor="amber"
          progress={filteredContratacoes.length > 0 ? Math.round((kpisDiretas.dispensas / filteredContratacoes.length) * 100) : 0}
          progressLabel={`${kpisDiretas.art75Valor} pelo Art. 75 I/II (valor)`}
        />
        <StatCard
          title="Inexigibilidades"
          value={String(kpisDiretas.inexigibilidades)}
          isLoading={diretasQuery.isLoading}
          icon={FileCheck2}
          stitchColor="purple"
          progress={filteredContratacoes.length > 0 ? Math.round((kpisDiretas.inexigibilidades / filteredContratacoes.length) * 100) : 0}
          progressLabel="Art. 74 da Lei 14.133/2021"
        />
        <StatCard
          title="Valor homologado"
          value={formatMoeda(kpisDiretas.homologado)}
          isLoading={diretasQuery.isLoading}
          icon={CheckCircle2}
          stitchColor="emerald-green"
          progress={kpisDiretas.estimado > 0 ? Math.min(100, Math.round((kpisDiretas.homologado / kpisDiretas.estimado) * 100)) : 0}
          progressLabel={`Estimado ${formatMoeda(kpisDiretas.estimado)}`}
        />
      </div>

      <FilterPanel title={null}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-12">
          <div className="relative col-span-2 md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <Input
              value={searchDiretas}
              onChange={(e) => setSearchDiretas(e.target.value)}
              className="pl-9 pr-8"
              placeholder="Buscar por objeto, número da compra, processo ou amparo legal..."
            />
            {searchDiretas ? (
              <button
                type="button"
                onClick={() => setSearchDiretas('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Limpar busca"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          <div className="col-span-2 sm:col-span-1 md:col-span-3">
            <Select
              value={escopoLista === 'ifrn' ? TODO_IFRN : campusUasg}
              onValueChange={(value) => {
                if (value === TODO_IFRN) {
                  setEscopoLista('ifrn');
                } else {
                  setEscopoLista('campus');
                  setCampusOverride(value);
                }
              }}
            >
              <SelectTrigger aria-label="Escopo IFRN">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODO_IFRN}>Todo o IFRN (19 campi)</SelectItem>
                {IFRN_CAMPUSES.map((c) => (
                  <SelectItem key={c.codigo} value={c.codigo}>
                    {c.nome} ({c.codigo})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-1 md:col-span-2">
            <Select value={modalidadeFiltro} onValueChange={(v) => setModalidadeFiltro(v as ModalidadeFiltro)}>
              <SelectTrigger aria-label="Modalidade da Lei 14.133">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="diretas">Diretas (Dispensa + Inexig.)</SelectItem>
                <SelectItem value="8">Somente Dispensa (8)</SelectItem>
                <SelectItem value="9">Somente Inexigibilidade (9)</SelectItem>
                <SelectItem value="4">Concorrência Eletrônica (4)</SelectItem>
                <SelectItem value="6">Pregão Eletrônico (6)</SelectItem>
                <SelectItem value="12">Credenciamento (12)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-1 md:col-span-2">
            <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
              <SelectTrigger aria-label="Ano de exercício">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {yearOptions.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    Exercício {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2 flex items-center gap-2 md:col-span-12">
            <Checkbox
              id="somente-art75"
              checked={somenteArt75}
              onCheckedChange={(checked) => setSomenteArt75(Boolean(checked))}
            />
            <label htmlFor="somente-art75" className="cursor-pointer select-none text-xs font-medium text-text-secondary">
              Somente Art. 75, I e II (limite por valor)
            </label>
          </div>
        </div>
      </FilterPanel>

      {(diretasQuery.data?.warnings?.length ?? 0) > 0 ? (
        <div className="rounded-lg border border-warning/35 bg-warning/10 px-4 py-2.5 text-xs text-warning">
          {diretasQuery.data?.warnings?.join(' · ')}
        </div>
      ) : null}

      <DataTablePanel>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Contratação / Campus</TableHead>
              <TableHead>Objeto & Amparo Legal</TableHead>
              <TableHead>Situação / Publicação</TableHead>
              <TableHead className="text-right">Estimado</TableHead>
              <TableHead className="text-right">Homologado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {diretasQuery.isLoading ? (
              <TableRow>
                <TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">
                  <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
                  Consultando contratações da Lei 14.133...
                </TableCell>
              </TableRow>
            ) : diretasQuery.error ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-sm text-destructive">
                  Erro ao consultar contratações: {diretasQuery.error instanceof Error ? diretasQuery.error.message : 'erro desconhecido'}
                </TableCell>
              </TableRow>
            ) : filteredContratacoes.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                  Nenhuma contratação encontrada para este filtro no exercício {ano}.
                </TableCell>
              </TableRow>
            ) : (
              filteredContratacoes.map((c) => (
                <TableRow
                  key={c.key}
                  className="cursor-pointer bg-card transition-colors hover:bg-muted/30"
                  onClick={() => setSelectedContratacao(c)}
                >
                  <TableCell className="align-top text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-semibold',
                          c.modalidadeId === MODALIDADE_DISPENSA
                            ? 'border-warning/40 bg-warning/10 text-warning'
                            : c.modalidadeId === MODALIDADE_INEXIGIBILIDADE
                              ? 'border-brand-500/35 bg-brand-50 text-brand-700'
                              : 'border-border bg-muted text-muted-foreground',
                        )}
                      >
                        {c.modalidadeNome}
                      </Badge>
                      <span className="font-mono font-bold text-text-primary">
                        {c.numeroCompra ?? c.sequencialCompra ?? '-'}/{c.anoCompra ?? ano}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      {campusNome(c.uasgCodigo)} ({c.uasgCodigo ?? '-'})
                    </div>
                    {c.processo ? (
                      <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">Proc. {c.processo}</div>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-w-[400px] align-top">
                    <div className="line-clamp-2 text-sm font-semibold text-text-primary">
                      {c.objetoCompra ?? '-'}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      {c.enquadramentoArt75 === 'inciso-i' ? (
                        <Badge variant="outline" className="border-brand-500/35 bg-brand-50 text-[10px] text-brand-700">
                          Art. 75, I
                        </Badge>
                      ) : c.enquadramentoArt75 === 'inciso-ii' ? (
                        <Badge variant="outline" className="border-brand-500/35 bg-brand-50 text-[10px] text-brand-700">
                          Art. 75, II
                        </Badge>
                      ) : null}
                      <span className="line-clamp-1">{c.amparoLegalNome ?? 'Amparo não informado'}</span>
                    </div>
                  </TableCell>
                  <TableCell className="align-top text-xs">
                    <div className="font-medium text-text-primary">{c.situacaoCompraNome ?? '-'}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                      {formatDataCurta(c.dataPublicacaoPncp)}
                    </div>
                  </TableCell>
                  <TableCell className="align-top text-right font-mono text-xs tabular-nums">
                    {c.valorTotalEstimado !== null ? formatMoeda(c.valorTotalEstimado) : '-'}
                  </TableCell>
                  <TableCell className="align-top text-right font-mono text-xs font-bold tabular-nums text-emerald-700">
                    {c.valorTotalHomologado !== null ? formatMoeda(c.valorTotalHomologado) : '-'}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </DataTablePanel>

      <Contratacao14133DetalheSheet
        contratacao={selectedContratacao}
        onOpenChange={(open) => {
          if (!open) setSelectedContratacao(null);
        }}
      />
    </div>
  );
}
