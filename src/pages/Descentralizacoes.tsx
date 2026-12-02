import { useMemo, useState } from 'react';
import { Search, Filter, Upload, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { Descentralizacao, DIMENSOES } from '@/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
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

import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { FilterPanel } from '@/components/design-system/FilterPanel';
import { ActiveFilterChips, type ActiveFilterItem } from '@/components/design-system/ActiveFilterChips';
import {
    MobileCardList,
    MobileDataCard,
    MobileSortControl,
    ResponsiveDataView,
    type MobileSortOption,
} from '@/components/design-system/ResponsiveDataView';
import { useIsMobile } from '@/hooks/use-mobile';
import { useAuth } from '@/contexts/AuthContext';

import { toast } from 'sonner';
import { formatCurrency } from '@/lib/utils';
import { descentralizacoesContaSaldosService } from '@/services/descentralizacoesContaSaldos';
import { descentralizacoesService } from '@/services/descentralizacoes';
import { matchesDimensionFilter } from '@/utils/dimensionFilters';
import {
    buildDescentralizacaoSummaryRows,
    getFilteredDescentralizacaoSummaryTotal,
    normalizeContaDescentralizacaoImportRows,
} from '@/utils/descentralizacoesContaSaldos';
import {
    createDescentralizacaoImportIdentity,
    isAnulacaoDescentralizacao,
    normalizeDescentralizacaoImportValue,
    summarizeNotaCredito,
} from '@/utils/descentralizacoesImport';

// Mapeamento de sufixo de PI para código de dimensão
const PI_DIMENSAO_MAP: Record<string, string> = {
    'AD': 'AD - Administração',
    'AE': 'AE - Atividades Estudantis',
    'CI': 'CI - Comunicação Institucional',
    'EN': 'EN - Ensino',
    'EX': 'EX - Extensão',
    'GE': 'GE - Gestão Estratégica e Desenvolvimento Institucional',
    'GO': 'GO - Governança',
    'GP': 'GP - Gestão de Pessoas',
    'IE': 'IE - Infraestrutura',
    'IN': 'IN - Internacionalização',
    'PI': 'PI - Pesquisa, Pós-Graduação e Inovação',
    'TI': 'TI - Tecnologia da Informação e Comunicação',
};

function deriveDimensaoFromPI(planoInterno: string): string {
    const pi = planoInterno.trim().toUpperCase();
    if (pi.length >= 3) {
        const suffix = pi.substring(pi.length - 3, pi.length - 1); // ex: "ADN" → "AD"
        return PI_DIMENSAO_MAP[suffix] || '';
    }
    return '';
}

const MOBILE_SORT_OPTIONS: MobileSortOption[] = [
    { value: 'dataEmissao', label: 'Data' },
    { value: 'valor', label: 'Valor' },
    { value: 'dimensao', label: 'Dimensão' },
    { value: 'origemRecurso', label: 'PTRES' },
    { value: 'planoInterno', label: 'PI' },
];

function formatDateBR(date: Date | undefined): string {
    if (!date) return '-';
    return date.toLocaleDateString('pt-BR');
}

function parseDateBR(dateStr: string): Date | undefined {
    // Aceita dd/mm/yyyy
    const parts = dateStr.trim().split('/');
    if (parts.length === 3) {
        const [day, month, year] = parts;
        const d = new Date(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T00:00:00`);
        if (!isNaN(d.getTime())) return d;
    }
    // Aceita yyyy-mm-dd
    const d2 = new Date(dateStr);
    if (!isNaN(d2.getTime())) return d2;
    return undefined;
}

function parseValorBR(valorStr: string): number {
    // Handle Brazilian number format: 1.000,50 → 1000.50
    const cleaned = valorStr
        .trim()
        .replace(/\./g, '')   // remove thousands separator
        .replace(',', '.');    // decimal separator
    return parseFloat(cleaned) || 0;
}

function normalizeImportComparison(value: string): string {
    return String(value || '')
        .trim()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .toUpperCase();
}

export default function Descentralizacoes() {
    const { isSuperAdmin } = useAuth();
    const {
        descentralizacoes,
        contaDescentralizacoes,
        isLoading,
        addDescentralizacao,
        updateDescentralizacao,
        refreshData,
    } = useData();
    const [searchTerm, setSearchTerm] = useState('');
    const [filterDimensao, setFilterDimensao] = useState('all');
    const [filterOrigem, setFilterOrigem] = useState('all');
    const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
    const isMobile = useIsMobile();

    // Sorting
    const [sortConfig, setSortConfig] = useState<{ key: keyof Descentralizacao; direction: 'asc' | 'desc' } | null>(null);

    // Extrair opções únicas para os filtros
    const origensUnicas = Array.from(
        new Set([
            ...descentralizacoes.map(d => d.origemRecurso?.trim()).filter(Boolean),
            ...contaDescentralizacoes.map(item => item.ptres.trim()).filter(Boolean),
        ]),
    ).sort();

    const filteredDescentralizacoes = descentralizacoes.filter((d) => {
        const matchesSearch =
            d.dimensao.toLowerCase().includes(searchTerm.toLowerCase()) ||
            d.origemRecurso.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (d.planoInterno || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
            (d.descricao || '').toLowerCase().includes(searchTerm.toLowerCase());

        const matchesDimensao = matchesDimensionFilter({
            dimensionValue: d.dimensao,
            planInternal: d.planoInterno,
            description: d.descricao,
            filterValue: filterDimensao,
        });
        const matchesOrigem = filterOrigem === 'all' || d.origemRecurso?.trim() === filterOrigem;

        return matchesSearch && matchesDimensao && matchesOrigem;
    });

    const sortedDescentralizacoes = [...filteredDescentralizacoes].sort((a, b) => {
        if (!sortConfig) return 0;
        const { key, direction } = sortConfig;
        let aValue = a[key] ?? '';
        let bValue = b[key] ?? '';
        if (aValue instanceof Date) aValue = aValue.getTime();
        if (bValue instanceof Date) bValue = bValue.getTime();
        if (typeof aValue === 'string') aValue = aValue.toLowerCase();
        if (typeof bValue === 'string') bValue = bValue.toLowerCase();
        if (aValue < bValue) return direction === 'asc' ? -1 : 1;
        if (aValue > bValue) return direction === 'asc' ? 1 : -1;
        return 0;
    });

    const requestSort = (key: keyof Descentralizacao) => {
        let direction: 'asc' | 'desc' = 'asc';
        if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
            direction = 'desc';
        }
        setSortConfig({ key, direction });
    };

    const getSortIcon = (columnName: keyof Descentralizacao) => {
        if (!sortConfig || sortConfig.key !== columnName) {
            return <ArrowUpDown className="ml-2 h-4 w-4" />;
        }
        return sortConfig.direction === 'asc'
            ? <ArrowUp className="ml-2 h-4 w-4" />
            : <ArrowDown className="ml-2 h-4 w-4" />;
    };

    // Total descentralizado filtrado
    const totalFiltrado = sortedDescentralizacoes.reduce((sum, d) => sum + d.valor, 0);
    const resumoSaldos = useMemo(
        () =>
            buildDescentralizacaoSummaryRows({
                descentralizacoes,
                contaSaldos: contaDescentralizacoes,
            }),
        [descentralizacoes, contaDescentralizacoes],
    );
    const totalResumoFiltrado = searchTerm.trim()
        ? totalFiltrado
        : getFilteredDescentralizacaoSummaryTotal({
            rows: resumoSaldos,
            filterDimensao,
            filterOrigem,
        });

    const handleClearAllFilters = () => {
        setSearchTerm('');
        setFilterDimensao('all');
        setFilterOrigem('all');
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

        if (filterOrigem !== 'all') {
            list.push({
                id: 'origem',
                label: 'Origem',
                value: filterOrigem,
                onRemove: () => setFilterOrigem('all'),
            });
        }

        return list;
    }, [searchTerm, filterDimensao, filterOrigem]);

    return (
        <div className="space-y-6 pb-10">
            {/* Filters */}
            <FilterPanel className="shadow-sm">
                <CardContent className="p-0">
                    <div className="flex flex-col sm:flex-row gap-2 sm:gap-4">
                        <div className="relative flex-1">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                            <Input
                                aria-label="Buscar descentralizações"
                                placeholder="Buscar por dimensão, PTRES, PI ou descrição..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="pl-9 h-10 text-sm input-system"
                            />
                        </div>
                        <div className="flex gap-2 sm:contents">
                            <div className="min-w-0 flex-1 sm:w-[190px] sm:flex-none">
                                <Select value={filterDimensao} onValueChange={setFilterDimensao}>
                                    <SelectTrigger className="input-system h-10" aria-label="Dimensão">
                                        <SelectValue placeholder="Dimensão" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-sm">
                                        <SelectItem value="all">Todas as dimensões</SelectItem>
                                        {DIMENSOES.map((d) => (
                                            <SelectItem key={d.codigo} value={d.codigo}>
                                                {d.nome}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <Button
                                variant={showAdvancedFilters ? "secondary" : "outline"}
                                onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
                                className="gap-2 h-10 shrink-0 font-bold"
                                aria-expanded={showAdvancedFilters}
                            >
                                <Filter className="w-4 h-4" />
                                Opções
                            </Button>
                        </div>
                    </div>

                    {showAdvancedFilters && (
                        <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 p-3 sm:p-4 bg-slate-50/50 rounded-lg border border-border-default/50">
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-slate-600">Origem de Recurso</label>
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

                            <div className="flex items-end">
                                <Button
                                    variant="ghost"
                                    className="w-full text-muted-foreground hover:text-foreground"
                                    onClick={() => {
                                        setFilterDimensao('all');
                                        setFilterOrigem('all');
                                        setSearchTerm('');
                                    }}
                                >
                                    Limpar Filtros
                                </Button>
                            </div>
                        </div>
                    )}

                    {/* Chips de Filtros Ativos (Eixo 04) */}
                    <ActiveFilterChips
                        filters={activeFilterList}
                        onClearAll={activeFilterList.length > 0 ? handleClearAllFilters : undefined}
                        filteredCount={sortedDescentralizacoes.length}
                        totalCount={descentralizacoes.length}
                    />
                </CardContent>
            </FilterPanel>


            {/* Listagem: cards no celular, tabela a partir do tablet */}
            <Card className="card-system overflow-hidden border-none shadow-none mt-4 md:mt-6 p-0 md:p-5 bg-transparent md:bg-card">
                <CardHeader className="px-0 pt-0 pb-3 md:px-6 md:py-4 border-b-0 md:border-b border-border-default/50 flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
                    <span className="text-xs text-muted-foreground md:hidden">
                        {sortedDescentralizacoes.length} {sortedDescentralizacoes.length === 1 ? 'registro' : 'registros'}
                    </span>
                    <Badge variant="secondary" className="ml-auto text-sm px-3 py-1 bg-slate-100 text-slate-700 border-none">
                        Total: {formatCurrency(totalResumoFiltrado)}
                    </Badge>
                    {isMobile ? (
                        <MobileSortControl
                            className="w-full"
                            options={MOBILE_SORT_OPTIONS}
                            value={sortConfig?.key ?? null}
                            direction={sortConfig?.direction ?? 'desc'}
                            onValueChange={(key) => setSortConfig({ key: key as keyof Descentralizacao, direction: sortConfig?.direction ?? 'desc' })}
                            onDirectionChange={(direction) => sortConfig && setSortConfig({ ...sortConfig, direction })}
                        />
                    ) : null}
                </CardHeader>
                <CardContent className="p-0">
                    <ResponsiveDataView
                        mobile={
                            <MobileCardList
                                isLoading={isLoading}
                                isEmpty={sortedDescentralizacoes.length === 0}
                                empty="Nenhuma descentralização encontrada."
                            >
                                {sortedDescentralizacoes.map((descentralizacao) => (
                                    <MobileDataCard
                                        key={descentralizacao.id}
                                        eyebrow={formatDateBR(descentralizacao.dataEmissao)}
                                        badges={
                                            <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-semibold bg-slate-100 text-slate-700">
                                                {descentralizacao.dimensao.split(' - ')[0] || '-'}
                                            </Badge>
                                        }
                                        title={
                                            <>
                                                <span className="font-normal text-muted-foreground">PTRES </span>
                                                <span className="font-mono">{descentralizacao.origemRecurso || '-'}</span>
                                            </>
                                        }
                                        subtitle={[descentralizacao.planoInterno, descentralizacao.naturezaDespesa].filter(Boolean).join(' · ') || undefined}
                                        value={formatCurrency(descentralizacao.valor)}
                                        valueClassName={descentralizacao.valor < 0 ? 'text-red-600' : 'text-action-primary'}
                                        description={descentralizacao.descricao || undefined}
                                    />
                                ))}
                            </MobileCardList>
                        }
                        table={
                    <div className="overflow-hidden">
                        <Table className="table-fixed w-full">
                            <TableHeader className="bg-slate-50/50">
                                <TableRow className="hover:bg-transparent border-b border-border-default/50">
                                    <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wider w-[108px]">
                                        <Button variant="ghost" className="hover:bg-transparent px-0 font-semibold text-xs uppercase tracking-wider" onClick={() => requestSort('dataEmissao')}>
                                            Data {getSortIcon('dataEmissao')}
                                        </Button>
                                    </TableHead>
                                    <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wider w-[112px]">
                                        <Button variant="ghost" className="hover:bg-transparent px-0 font-semibold text-xs uppercase tracking-wider" onClick={() => requestSort('dimensao')}>
                                            Dimensão {getSortIcon('dimensao')}
                                        </Button>
                                    </TableHead>
                                    <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wider w-[112px]">
                                        <Button variant="ghost" className="hover:bg-transparent px-0 font-semibold text-xs uppercase tracking-wider" onClick={() => requestSort('origemRecurso')}>
                                            PTRES {getSortIcon('origemRecurso')}
                                        </Button>
                                    </TableHead>
                                    <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wider hidden xl:table-cell w-[110px]">
                                        <Button variant="ghost" className="hover:bg-transparent px-0 font-semibold text-xs uppercase tracking-wider" onClick={() => requestSort('naturezaDespesa')}>
                                            ND {getSortIcon('naturezaDespesa')}
                                        </Button>
                                    </TableHead>
                                    <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wider hidden xl:table-cell w-[140px]">
                                        <Button variant="ghost" className="hover:bg-transparent px-0 font-semibold text-xs uppercase tracking-wider" onClick={() => requestSort('planoInterno')}>
                                            PI {getSortIcon('planoInterno')}
                                        </Button>
                                    </TableHead>
                                    <TableHead className="h-11 px-4 text-xs font-semibold uppercase tracking-wider max-w-[200px]">
                                        Descrição
                                    </TableHead>
                                    <TableHead className="h-11 px-6 text-right text-xs font-semibold uppercase tracking-wider">
                                        <Button variant="ghost" className="hover:bg-transparent px-0 font-semibold text-xs uppercase tracking-wider justify-end w-full" onClick={() => requestSort('valor')}>
                                            Valor {getSortIcon('valor')}
                                        </Button>
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isLoading ? (
                                    Array.from({ length: 5 }).map((_, i) => (
                                        <TableRow key={i}>
                                            <TableCell className="px-4"><Skeleton className="h-4 w-20" /></TableCell>
                                            <TableCell className="px-4"><Skeleton className="h-5 w-16" /></TableCell>
                                            <TableCell className="px-4"><Skeleton className="h-4 w-20" /></TableCell>
                                            <TableCell className="px-4 hidden xl:table-cell"><Skeleton className="h-4 w-16" /></TableCell>
                                            <TableCell className="px-4 hidden xl:table-cell"><Skeleton className="h-4 w-28" /></TableCell>
                                            <TableCell className="px-4"><Skeleton className="h-4 w-32" /></TableCell>
                                            <TableCell className="px-6"><Skeleton className="h-4 w-24 ml-auto" /></TableCell>
                                        </TableRow>
                                    ))
                                ) : sortedDescentralizacoes.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={7} className="h-32 text-center text-muted-foreground italic">Nenhuma descentralização encontrada.</TableCell>
                                    </TableRow>
                                ) : (
                                    sortedDescentralizacoes.map((descentralizacao) => (
                                        <TableRow key={descentralizacao.id} className="hover:bg-slate-50/80 transition-colors border-b last:border-0">
                                            <TableCell className="py-4 px-4">
                                                <span className="text-sm text-muted-foreground whitespace-nowrap">{formatDateBR(descentralizacao.dataEmissao)}</span>
                                            </TableCell>
                                            <TableCell className="py-4 px-4">
                                                <Badge variant="secondary" className="whitespace-nowrap font-medium bg-slate-100 text-slate-700">
                                                    {descentralizacao.dimensao.split(' - ')[0]}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="py-4 px-4">
                                                <span className="text-sm font-medium">{descentralizacao.origemRecurso}</span>
                                            </TableCell>
                                            <TableCell className="py-4 px-4 hidden xl:table-cell">
                                                <span className="text-sm text-muted-foreground">{descentralizacao.naturezaDespesa || '-'}</span>
                                            </TableCell>
                                            <TableCell className="py-4 px-4 hidden xl:table-cell">
                                                <span className="text-sm text-muted-foreground">{descentralizacao.planoInterno || '-'}</span>
                                            </TableCell>
                                            <TableCell className="py-4 px-4 min-w-0">
                                                <span className="text-xs text-muted-foreground block truncate" title={descentralizacao.descricao || ''}>
                                                    {descentralizacao.descricao || '-'}
                                                </span>
                                            </TableCell>
                                            <TableCell className="py-4 px-6 text-right">
                                                <span className={`font-bold text-sm ${descentralizacao.valor < 0 ? 'text-red-600' : 'text-action-primary'}`}>
                                                    {formatCurrency(descentralizacao.valor)}
                                                </span>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </div>
                        }
                    />
                </CardContent>
            </Card>
        </div>
    );
}

