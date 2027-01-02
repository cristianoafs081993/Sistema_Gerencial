import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  FolderOpen,
  Globe,
  Image,
  Info,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Loader2,
  Mail,
  Menu,
  MapPin,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShoppingBag,
  X,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
  User,
} from 'lucide-react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import { HeaderSubtitle } from '@/components/HeaderParts';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { FilterPanel } from '@/components/design-system/FilterPanel';
import { SectionPanel } from '@/components/design-system/SectionPanel';
import { TableSkeletonRows } from '@/components/design-system/TableSkeletonRows';
import { Badge } from '@/components/ui/badge';
import {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  buildPriceResearchReportHtml,
  createPriceResearchTemplate,
  exportPriceResearchCsvBundle,
  exportPriceResearchHtml,
  exportPriceResearchWorkbook,
  filterPriceResearchCandidates,
  getEstimatedUnitPrice,
  getSelectedStatistics,
  analyzePriceResearchCompliance,
  METHOD_LABELS,
  parsePriceResearchFile,
  validatePriceResearchReport,
  hasPriceResearchSearchFilters,
  type PriceResearchCandidate,
  type PriceResearchComplianceFinding,
  type PriceResearchItem,
  type PriceResearchMethod,
  type PriceResearchReportData,
  type PriceResearchReportServer,
  type PriceResearchAuthenticationOptions,
  type PriceResearchSearchFilters,
} from '@/lib/priceResearch';
import { findCatalogSuggestions } from '@/lib/priceCatalogClient';
import type { PriceCatalogSuggestion } from '@/lib/priceCatalog';
import { getServicePriceNote, needsProductDescription, readPcaPriceResearchDraft } from '@/lib/pcaPriceResearch';
import { buildSimilarCandidates, formatPackaging, isServiceUnrecognized, type PackagingOption, type SimilarSearch } from '@/lib/similarPrices';
import { priceResearchService, type PriceResearchSourceMode } from '@/services/priceResearch';
import { marketSearchService, type MarketSearchResult } from '@/services/marketSearch';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { calculateIndexFactor, type InflationIndexType } from '@/lib/monetaryAdjustment';
import { SupplierEmailDialog } from '@/components/price-research/SupplierEmailDialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const METHOD_OPTIONS: Array<{ value: PriceResearchMethod; label: string }> = [
  { value: 'minimum', label: 'Menor preço' },
  { value: 'mean', label: 'Média' },
  { value: 'median', label: 'Mediana' },
];

const UNIT_OPTIONS = [
  { value: 'UN', label: 'UN (Unidade)' },
  { value: 'PCT', label: 'PCT (Pacote)' },
  { value: 'CX', label: 'CX (Caixa)' },
  { value: 'L', label: 'L (Litro)' },
  { value: 'ML', label: 'ML (Mililitro)' },
  { value: 'KG', label: 'KG (Quilograma)' },
  { value: 'G', label: 'G (Grama)' },
  { value: 'M', label: 'M (Metro)' },
  { value: 'M2', label: 'M² (Metro Quadrado)' },
  { value: 'M3', label: 'M³ (Metro Cúbico)' },
  { value: 'KM', label: 'KM (Quilômetro)' },
  { value: 'H', label: 'H (Hora)' },
  { value: 'MES', label: 'MÊS (Mês)' },
  { value: 'DIA', label: 'DIA (Dia)' },
  { value: 'KIT', label: 'KIT (Kit)' },
  { value: 'RES', label: 'RES (Resma)' },
  { value: 'RL', label: 'RL (Rolo)' },
  { value: 'FL', label: 'FL (Folha)' },
  { value: 'PAR', label: 'PAR (Par)' },
  { value: 'DOZ', label: 'DOZ (Dúzia)' },
  { value: 'SERVICO', label: 'SERVIÇO (Serviço)' },
  { value: 'CJ', label: 'CJ (Conjunto)' },
  { value: 'GL', label: 'GL (Galão)' },
  { value: 'FR', label: 'FR (Frasco)' },
  { value: 'AMP', label: 'AMP (Ampola)' },
  { value: 'TUBO', label: 'TUBO (Tubo)' },
  { value: 'LOTE', label: 'LOTE (Lote)' },
];
const EMPTY_SEARCH_FILTERS: PriceResearchSearchFilters = {
  description: '',
  catalogCode: '',
  startDate: '',
  endDate: '',
  purchaseNumber: '',
  uasg: '',
  agencyName: '',
  supplierDocument: '',
  quantityMin: null,
  quantityMax: null,
  unit: '',
  state: '',
  region: '',
  modality: '',
  brand: '',
  srp: '',
  meEpp: '',
  sustainable: '',
  adjudicationStartDate: '',
  adjudicationEndDate: '',
  homologationStartDate: '',
  homologationEndDate: '',
  rawDataText: '',
};

const REGION_OPTIONS = ['Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul'];
const UF_OPTIONS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

const BOOLEAN_FILTER_OPTIONS = [
  { value: '', label: 'Todos' },
  { value: 'yes', label: 'Sim' },
  { value: 'no', label: 'Não' },
] as const;

function today() {
  return new Date().toISOString().slice(0, 10);
}

function currentYearMonth() {
  return today().slice(0, 7);
}

function formatCurrency(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDate(value?: string | null) {
  if (!value) return '-';
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR');
}

function candidateStatus(candidate: PriceResearchCandidate) {
  if (!candidate.unitCompatible) return { label: 'Revisar unidade', className: 'border-warning/35 bg-warning/10 text-warning' };
  if (candidate.aiScore >= 80) return { label: 'Alta aderência', className: 'border-primary/20 bg-primary/[0.08] text-primary' };
  if (candidate.aiScore >= 60) return { label: 'Aderente', className: 'border-primary/25 bg-primary/[0.08] text-primary' };
  return { label: 'Revisar descrição', className: 'border-border bg-muted/70 text-foreground' };
}

function isOfficialCandidate(candidate: PriceResearchCandidate) {
  return candidate.sourceType === 'compras_gov_precos';
}

/** Preço de outro CATMAT do mesmo PDM, ou de serviço não confirmado: entra desmarcado até alguém conferir. */
function isSimilarCandidate(candidate: PriceResearchCandidate) {
  return candidate.matchType === 'equivalent' || candidate.matchType === 'similar';
}

function isLocalCandidate(candidate: PriceResearchCandidate) {
  return candidate.sourceType === 'custom';
}

function isMarketCandidate(candidate: PriceResearchCandidate) {
  return !isOfficialCandidate(candidate) && !isLocalCandidate(candidate);
}

function formatMonetaryAdjustmentIndex(candidate: PriceResearchCandidate) {
  if (!candidate.monetaryAdjustmentEnabled) return '-';

  return (candidate.monetaryAdjustmentFactor ?? 1).toLocaleString('pt-BR', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

function shouldShowCandidateAiReason(reason?: string | null) {
  if (!reason) return false;

  const normalized = reason
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  const nonActionableReasons = [
    'descricao e unidade comparavel avaliadas por criterios objetivos',
    'descricao e unidade compativeis',
    'unidade e quantidade compativeis com o item solicitado',
    'compativel com o item solicitado',
    'compativeis com o item solicitado',
  ];

  return !nonActionableReasons.some((text) => normalized.includes(text));
}

const COMPLIANCE_SEVERITY_LABELS: Record<PriceResearchComplianceFinding['severity'], string> = {
  error: 'Bloqueantes',
  warning: 'Alertas',
  info: 'Informativos',
};

const COMPLIANCE_SEVERITY_STYLES: Record<PriceResearchComplianceFinding['severity'], string> = {
  error: 'border-destructive/30 bg-destructive/10 text-destructive',
  warning: 'border-warning/35 bg-warning/10 text-warning',
  info: 'border-border bg-muted/70 text-foreground',
};

function createReportServer(): PriceResearchReportServer {
  return {
    id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `server-${Date.now()}`,
    name: '',
    role: '',
    registration: '',
    email: '',
  };
}

type ItemSearchStage = 'queued' | 'searching' | 'reviewing';
/** `stages` só tem os itens que ainda não ficaram prontos. */
type SearchProgress = { total: number; isFirstSearch: boolean; stages: Record<string, ItemSearchStage> };

const SEARCH_STAGE_LABELS: Record<ItemSearchStage, string> = {
  queued: 'Na fila', searching: 'Buscando', reviewing: 'Gemini conferindo',
};

function SearchProgressCard({ progress }: { progress: SearchProgress }) {
  const stages = Object.values(progress.stages);
  const reviewing = stages.filter((stage) => stage === 'reviewing').length;
  const searched = progress.total - (stages.length - reviewing);
  const isReviewing = searched === progress.total && reviewing > 0;
  const items = (count: number) => (count === 1 ? 'item' : 'itens');
  return (
    <div role="status" className="rounded-radius-xl border border-primary/30 bg-primary/5 p-4 sm:p-5">
      <p className="flex items-center gap-2 font-ui text-base font-bold text-text-primary">
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
        {isReviewing
          ? `Gemini conferindo os preços de ${reviewing} ${items(reviewing)}`
          : `Buscando preços: ${searched} de ${progress.total} ${items(progress.total)}`}
      </p>
      {/* A conferência do Gemini é uma etapa só, no fim: a barra guarda 15% para ela. */}
      <Progress className="mt-3 h-2" value={Math.max(4, (searched / progress.total) * 85)} aria-label="Andamento da busca" />
    </div>
  );
}

/** Fica fora do conteúdo da página: ali a janela rolava junto e o "x" sumia atrás do cabeçalho no celular. */
function ModalOverlay({ children }: { children: ReactNode }) {
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-200">
      {children}
    </div>,
    document.body,
  );
}

export default function PesquisaPrecos() {
  const { userOrg } = useAuth();
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const consumedPcaDraft = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [researchId, setResearchId] = useState<string>();
  const [activeStep, setActiveStep] = useState(1);
  const [processNumber, setProcessNumber] = useState('');
  const [objectDescription, setObjectDescription] = useState('');
  const [responsibleName, setResponsibleName] = useState('');
  const [institutionName, setInstitutionName] = useState('Instituto Federal do Rio Grande do Norte');
  const [institutionUnit, setInstitutionUnit] = useState('Campus Currais Novos');
  const [institutionDetails, setInstitutionDetails] = useState('');
  const [institutionLogo, setInstitutionLogo] = useState('');
  const [reportServers, setReportServers] = useState<PriceResearchReportServer[]>([]);
  const [researchDate, setResearchDate] = useState(today);
  const [method, setMethod] = useState<PriceResearchMethod>('median');
  const [methodologyJustification, setMethodologyJustification] = useState(
    'A mediana foi adotada por reduzir o efeito de valores extremos, após análise crítica da comparabilidade das especificações, unidades e quantidades.',
  );
  const [notes, setNotes] = useState('');
  const [sourceFile, setSourceFile] = useState('');
  const [items, setItems] = useState<PriceResearchItem[]>([]);
  const [otherUnitsItemId, setOtherUnitsItemId] = useState<string | null>(null);
  const [priceSourceMode, setPriceSourceMode] = useState<PriceResearchSourceMode>('local');
  const [searchFilters, setSearchFilters] = useState<PriceResearchSearchFilters>(EMPTY_SEARCH_FILTERS);
  const [showOfficialFilters, setShowOfficialFilters] = useState(false);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string>();
  const [itemPanelMode, setItemPanelMode] = useState<'config' | 'curation'>('config');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [visibleSuggestionsLimit, setVisibleSuggestionsLimit] = useState(15);

  const handleSuggestionsScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
    if (scrollHeight - scrollTop - clientHeight < 60) {
      setVisibleSuggestionsLimit((prev) => prev + 15);
    }
  };

  const currentIndex = items.findIndex((item) => item.localId === selectedItemId);

  const validateCurrentItem = () => {
    const currentItem = items.find((item) => item.localId === selectedItemId);
    if (!currentItem) return true;
    if (!currentItem.description?.trim()) {
      toast.error('A descrição do item é obrigatória.');
      return false;
    }
    return true;
  };

  const handlePrevItem = () => {
    if (!validateCurrentItem()) return;
    if (currentIndex > 0) {
      setSelectedItemId(items[currentIndex - 1].localId);
    }
  };

  const handleNextItem = () => {
    if (!validateCurrentItem()) return;
    if (currentIndex >= 0 && currentIndex < items.length - 1) {
      setSelectedItemId(items[currentIndex + 1].localId);
    }
  };
  const [isParsing, setIsParsing] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchProgress, setSearchProgress] = useState<SearchProgress | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [loadingResearchId, setLoadingResearchId] = useState<string>();

  const [viewMode, setViewMode] = useState<'list' | 'wizard'>('list');
  const [searchTerm, setSearchTerm] = useState('');
  const [isDeletingId, setIsDeletingId] = useState<string | null>(null);

  // Email dialog
  const [isEmailDialogOpen, setIsEmailDialogOpen] = useState(false);

  const [curadoriaTab, setCuradoriaTab] = useState<'basket' | 'market' | 'local'>('basket');
  const [marketSearchTerm, setMarketSearchTerm] = useState('');
  const [selectedMarketProviders, setSelectedMarketProviders] = useState<string[]>(['amazon']);
  const [marketResults, setMarketResults] = useState<MarketSearchResult[]>([]);
  const [isSearchingMarket, setIsSearchingMarket] = useState(false);
  const [capturingUrls, setCapturingUrls] = useState<Set<string>>(new Set());
  const [freightCep, setFreightCep] = useState<string>(() => localStorage.getItem('pp_freight_cep') || '');

  // Fornecedores Locais State
  const [localSupplierName, setLocalSupplierName] = useState('');
  const [localSupplierDoc, setLocalSupplierDoc] = useState('');
  const [localPrice, setLocalPrice] = useState('');
  const [localFreight, setLocalFreight] = useState('');
  const [localUnit, setLocalUnit] = useState('');
  const [localQuoteDate, setLocalQuoteDate] = useState(() => new Date().toISOString().split('T')[0]);

  const [capturingCandidateId, setCapturingCandidateId] = useState<string | null>(null);
  const [previewCandidate, setPreviewCandidate] = useState<PriceResearchCandidate | null>(null);
  const [candidateExclusionDraft, setCandidateExclusionDraft] = useState<{
    itemId: string;
    candidate: PriceResearchCandidate;
    reason: string;
  } | null>(null);
  const [filterSelectionDraft, setFilterSelectionDraft] = useState<{
    reason: string;
  } | null>(null);
  const updateSearchFilter = <K extends keyof PriceResearchSearchFilters>(key: K, value: PriceResearchSearchFilters[K]) => {
    setSearchFilters((current) => ({ ...current, [key]: value }));
  };

  const clearSearchFilters = () => {
    setSearchFilters(EMPTY_SEARCH_FILTERS);
    setShowAdvancedFilters(false);
  };

  const activeSearchFilterEntries = useMemo(() => {
    const labels: Partial<Record<keyof PriceResearchSearchFilters, string>> = {
      description: 'Descrição',
      catalogCode: 'CATMAT/CATSER',
      startDate: 'Data inicial',
      endDate: 'Data final',
      purchaseNumber: 'Pregão/compra',
      uasg: 'UASG',
      agencyName: 'Órgão',
      supplierDocument: 'CNPJ/CPF',
      quantityMin: 'Qtd. mín.',
      quantityMax: 'Qtd. máx.',
      unit: 'Unidade',
      state: 'UF',
      region: 'Região',
      modality: 'Modalidade',
      brand: 'Marca',
      srp: 'SRP',
      meEpp: 'ME/EPP',
      sustainable: 'Sustentável',
      adjudicationStartDate: 'Adjudicação inicial',
      adjudicationEndDate: 'Adjudicação final',
      homologationStartDate: 'Homologação inicial',
      homologationEndDate: 'Homologação final',
      rawDataText: 'Metadados',
    };
    return Object.entries(searchFilters)
      .filter(([, value]) => value !== null && value !== undefined && value !== '')
      .map(([key, value]) => {
        const typedKey = key as keyof PriceResearchSearchFilters;
        const label = labels[typedKey] ?? key;
        const display = value === 'yes' ? 'Sim' : value === 'no' ? 'Não' : String(value);
        return { key: typedKey, label, display };
      });
  }, [searchFilters]);

  const hasActiveSearchFilters = hasPriceResearchSearchFilters(searchFilters);

  const [globalAdjustmentEnabled, setGlobalAdjustmentEnabled] = useState(false);
  const [globalAdjustmentIndex, setGlobalAdjustmentIndex] = useState<InflationIndexType | 'manual'>('IPCA');
  const [globalAdjustmentManualRate, setGlobalAdjustmentManualRate] = useState('0');
  const [isGlobalAdjustmentModalOpen, setIsGlobalAdjustmentModalOpen] = useState(false);
  const [tempIndex, setTempIndex] = useState<InflationIndexType | 'manual'>('IPCA');
  const [tempManualRate, setTempManualRate] = useState('0');
  const monetaryAdjustmentReferenceDate = today();
  const monetaryAdjustmentReferenceMonth = currentYearMonth();

  const showMonetaryAdjustmentReferenceToast = (index: InflationIndexType | 'manual') => {
    if (index === 'manual') return;

    toast.info(
      `O reajuste será calculado da contratação original até o mês atual (${monetaryAdjustmentReferenceMonth}).`,
      { duration: 4000 },
    );
  };

  const applyGlobalAdjustmentToItems = (
    itemsList: PriceResearchItem[],
    enabled: boolean,
    index: InflationIndexType | 'manual',
    manualRate: string,
    targetResearchDate: string
  ): PriceResearchItem[] => {
    return itemsList.map((item) => {
      const updatedCandidates = item.candidates.map((candidate) => {
        let factor = 1;
        let adjustedPrice = candidate.comparableUnitPrice;

        if (enabled) {
          if (index === 'manual') {
            const rate = parseFloat(manualRate) || 0;
            factor = 1 + (rate / 100);
          } else {
            const dateVal = candidate.resultDate || candidate.purchaseDate || new Date().toISOString().split('T')[0];
            const fromDate = dateVal.slice(0, 7);
            const toDate = targetResearchDate.slice(0, 7);
            const calculated = calculateIndexFactor(index, fromDate, toDate);
            factor = calculated !== null ? calculated : 1;
          }
          adjustedPrice = candidate.comparableUnitPrice * factor;
        }

        return {
          ...candidate,
          monetaryAdjustmentEnabled: enabled,
          monetaryAdjustmentIndex: enabled ? index : undefined,
          monetaryAdjustmentFactor: enabled ? factor : undefined,
          monetaryAdjustmentManualRate: enabled && index === 'manual' ? (parseFloat(manualRate) || 0) : undefined,
          monetaryAdjustedPrice: enabled ? adjustedPrice : undefined,
        };
      });

      return {
        ...item,
        candidates: updatedCandidates,
      };
    });
  };

  const updateGlobalAdjustment = (
    enabled: boolean,
    index: InflationIndexType | 'manual',
    rateStr: string,
    rDate?: string
  ) => {
    setGlobalAdjustmentEnabled(enabled);
    setGlobalAdjustmentIndex(index);
    setGlobalAdjustmentManualRate(rateStr);

    setItems((currentItems) =>
      applyGlobalAdjustmentToItems(currentItems, enabled, index, rateStr, rDate || monetaryAdjustmentReferenceDate)
    );
  };

  const deleteResearch = async (id: string) => {
    if (!window.confirm('Tem certeza de que deseja excluir esta pesquisa de preços? Isso removerá permanentemente o relatório e todos os itens orçados.')) return;
    setIsDeletingId(id);
    try {
      await priceResearchService.delete(id);
      await queryClient.invalidateQueries({ queryKey: ['price-researches'] });
      toast.success('Pesquisa de preços excluída com sucesso.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível excluir a pesquisa.');
    } finally {
      setIsDeletingId(null);
    }
  };

  const startNewResearch = () => {
    setResearchId(undefined);
    setActiveStep(1);
    setProcessNumber('');
    setObjectDescription('');
    setResponsibleName('');
    setInstitutionName('Instituto Federal do Rio Grande do Norte');
    setInstitutionUnit('Campus Currais Novos');
    setInstitutionDetails('');
    setInstitutionLogo('');
    setReportServers([]);
    setResearchDate(today());
    setGlobalAdjustmentEnabled(false);
    setGlobalAdjustmentIndex('IPCA');
    setGlobalAdjustmentManualRate('0');
    setMethod('median');
    setMethodologyJustification(
      'A mediana foi adotada por reduzir o efeito de valores extremos, após análise crítica da comparabilidade das especificações, unidades e quantidades.',
    );
    setNotes('');
    setSourceFile('');
    setSearchFilters(EMPTY_SEARCH_FILTERS);
    setShowOfficialFilters(false);
    setShowAdvancedFilters(false);
    setItems([]);
    setSelectedItemId(undefined);
    setCandidateExclusionDraft(null);
    setFilterSelectionDraft(null);
    setViewMode('wizard');
  };

  // Itens marcados no PCA chegam pelo estado da navegação: abre a pesquisa já preenchida, uma única vez.
  useEffect(() => {
    const draft = readPcaPriceResearchDraft(location.state);
    if (!draft || consumedPcaDraft.current) return;
    consumedPcaDraft.current = true;

    startNewResearch();
    setObjectDescription(draft.objectDescription);
    setInstitutionUnit(draft.institutionUnit);
    setSourceFile(draft.sourceFile);
    // A base local cobre só o RN no último mês; os códigos do PCA permitem consultar ao vivo.
    setPriceSourceMode('live');
    setItems(draft.items);
    setItemPanelMode('curation');
    setActiveStep(2);
    toast.success(`${draft.items.length} item(ns) do PCA na pesquisa.`);

    const withoutCode = draft.items.filter((item) => !item.catalogCode).length;
    if (withoutCode > 0) toast.info(`${withoutCode} item(ns) sem código no PCA. Diga o que é cada um para ver os códigos sugeridos.`);

    const withoutUnit = draft.items.filter((item) => item.catalogType === 'material' && item.catalogCode && !item.unit).length;
    if (withoutUnit > 0) {
      toast.info(`${withoutUnit} item(ns) sem unidade no PCA. Usei a unidade mais comum nas compras; confira em cada item.`);
    }
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location.state]);

  const handleInstitutionLogoFile = (file?: File) => {
    if (!file) return;
    const isAccepted = file.type.startsWith('image/') || file.name.toLowerCase().endsWith('.svg');
    if (!isAccepted) {
      toast.error('Use uma imagem PNG, JPG, WebP ou SVG para o logotipo.');
      return;
    }
    if (file.size > 1_000_000) {
      toast.error('O logotipo deve ter no máximo 1 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setInstitutionLogo(String(reader.result || ''));
      toast.success('Logotipo adicionado ao relatório.');
    };
    reader.onerror = () => toast.error('Não foi possível ler o arquivo do logotipo.');
    reader.readAsDataURL(file);
  };

  const updateReportServer = (id: string, patch: Partial<PriceResearchReportServer>) => {
    setReportServers((current) => current.map((server) => (
      server.id === id ? { ...server, ...patch } : server
    )));
  };

  const resolveDirectPncpLinks = async (targetItems: PriceResearchItem[]): Promise<PriceResearchItem[]> => {
    const keysToLookup: Array<{ uasg: string; numFull: string; numShort: string; candidateId: string; localItemId: string; modalidadeId: number }> = [];

    const getYearFromCandidate = (c: any, digits: string) => {
      const dateVal = c.resultDate || c.purchaseDate;
      if (dateVal && dateVal.length >= 4) {
        const parsedYear = dateVal.slice(0, 4);
        if (/^\d{4}$/.test(parsedYear)) {
          return parsedYear;
        }
      }
      if (digits.length === 15) {
        return digits.slice(11, 15);
      } else if (digits.length >= 17) {
        return digits.slice(13, 17);
      }
      return '';
    };

    targetItems.forEach((item) => {
      item.candidates.forEach((c) => {
        if (c.pncpSearchUrl && /\/app\/editais\/\d{14}\/\d{4}\/\d+/.test(c.pncpSearchUrl)) return;
        if (c.sourceType === 'compras_gov_precos' && c.purchaseId) {
          const digits = c.purchaseId.replace(/\D/g, '');
          let uasg = '';
          let number = '';
          if (digits.length === 15) {
            uasg = digits.slice(0, 6);
            number = digits.slice(6, 11);
          } else if (digits.length >= 17) {
            uasg = digits.slice(0, 6);
            number = digits.slice(8, 13);
          }
          const year = getYearFromCandidate(c, digits);

          if (uasg && number && year) {
            // Mapeia modalidade do SIASG para modalidade do PNCP
            let modalidadeId = 5; // default: Pregão (5)
            if (digits.length === 15) {
              modalidadeId = 1; // Dispensa
            } else if (digits.length >= 17) {
              const siasgMod = digits.slice(6, 8);
              if (siasgMod === '06') {
                modalidadeId = 1; // Dispensa
              } else if (siasgMod === '07') {
                modalidadeId = 2; // Inexigibilidade
              }
            }

            keysToLookup.push({
              localItemId: item.localId,
              candidateId: c.id,
              uasg,
              numFull: `${number}/${year}`,
              numShort: `${parseInt(number, 10)}/${year}`,
              modalidadeId
            });
          }
        }
      });
    });

    if (keysToLookup.length === 0) return targetItems;

    const getRelativeDateStr = (dateStr: string, offsetDays: number) => {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return null;
      d.setDate(d.getDate() + offsetDays);
      return d.toISOString().slice(0, 10);
    };

    try {
      const uasgs = Array.from(new Set(keysToLookup.map(k => k.uasg)));

      const { data: pncpRecords, error } = await supabase
        .from('licitacoes_pncp')
        .select('numero_controle_pncp, uasg_codigo, numero_compra, ano_compra')
        .in('uasg_codigo', uasgs);

      if (error) {
        console.error('Erro ao buscar chaves PNCP no banco local:', error);
        return targetItems;
      }

      const pncpMap = new Map<string, string>();
      if (pncpRecords && pncpRecords.length > 0) {
        pncpRecords.forEach(r => {
          if (r.numero_compra) {
            const cleanNum = r.numero_compra.includes('/') ? r.numero_compra.split('/')[0] : r.numero_compra;
            const keyFull = `${r.uasg_codigo}_${cleanNum}/${r.ano_compra}`;
            const keyShort = `${r.uasg_codigo}_${parseInt(cleanNum, 10)}/${r.ano_compra}`;
            pncpMap.set(keyFull, r.numero_controle_pncp);
            pncpMap.set(keyShort, r.numero_controle_pncp);
          }
        });
      }

      // Identifica candidatos não mapeados e dispara sincronizações rápidas em background (não bloqueante)
      const syncRequests: Array<{ uasg: string; number: string; year: string }> = [];
      const seenSyncKeys = new Set<string>();

      keysToLookup.forEach((k) => {
        const candidate = targetItems
          .find(item => item.localId === k.localItemId)
          ?.candidates.find(c => c.id === k.candidateId);

        if (candidate) {
          const keyFull = `${k.uasg}_${k.numFull}`;
          const keyShort = `${k.uasg}_${k.numShort}`;
          const isResolved = pncpMap.has(keyFull) || pncpMap.has(keyShort);

          if (!isResolved) {
            const digits = candidate.purchaseId ? candidate.purchaseId.replace(/\D/g, '') : '';
            let rawNum = '';
            if (digits.length === 15) {
              rawNum = digits.slice(6, 11);
            } else if (digits.length >= 17) {
              rawNum = digits.slice(8, 13);
            }
            const rawYear = getYearFromCandidate(candidate, digits);

            if (rawNum && rawYear) {
              const numberShort = parseInt(rawNum, 10).toString();
              const syncKey = `${k.uasg}_${numberShort}_${rawYear}`;
              if (!seenSyncKeys.has(syncKey)) {
                seenSyncKeys.add(syncKey);
                syncRequests.push({ uasg: k.uasg, number: numberShort, year: rawYear });
              }
            }
          }
        }
      });

      if (syncRequests.length > 0) {
        console.log(`[resolveDirectPncpLinks] Disparando ${syncRequests.length} resoluções rápidas em background (não bloqueante)...`);

        const runBackgroundSync = async () => {
          const syncPromises = syncRequests.map(async (req) => {
            try {
              await supabase.functions.invoke('sync-licitacoes-pncp', {
                body: {
                  resolveIndividual: true,
                  query: `${req.uasg} ${req.number}/${req.year}`
                }
              });
            } catch (err) {
              console.warn(`[resolveDirectPncpLinks] Falha na resolução rápida para UASG ${req.uasg}:`, err);
            }
          });

          await Promise.all(syncPromises);

          const { data: newPncpRecords, error: newPncpError } = await supabase
            .from('licitacoes_pncp')
            .select('numero_controle_pncp, uasg_codigo, numero_compra, ano_compra')
            .in('uasg_codigo', uasgs);

          if (!newPncpError && newPncpRecords) {
            const updatedPncpMap = new Map<string, string>();
            newPncpRecords.forEach(r => {
              if (r.numero_compra) {
                const cleanNum = r.numero_compra.includes('/') ? r.numero_compra.split('/')[0] : r.numero_compra;
                const keyFull = `${r.uasg_codigo}_${cleanNum}/${r.ano_compra}`;
                const keyShort = `${r.uasg_codigo}_${parseInt(cleanNum, 10)}/${r.ano_compra}`;
                updatedPncpMap.set(keyFull, r.numero_controle_pncp);
                updatedPncpMap.set(keyShort, r.numero_controle_pncp);
              }
            });

            // Atualiza o estado de itens de forma reativa
            setItems((currentItems) => currentItems.map((item) => {
              const updatedCandidates = item.candidates.map((c) => {
                if (c.sourceType === 'compras_gov_precos' && c.purchaseId) {
                  const digits = c.purchaseId.replace(/\D/g, '');
                  let uasg = '';
                  let number = '';
                  if (digits.length === 15) {
                    uasg = digits.slice(0, 6);
                    number = digits.slice(6, 11);
                  } else if (digits.length >= 17) {
                    uasg = digits.slice(0, 6);
                    number = digits.slice(8, 13);
                  }
                  const year = getYearFromCandidate(c, digits);

                  if (uasg && number && year) {
                    const keyFull = `${uasg}_${number}/${year}`;
                    const keyShort = `${uasg}_${parseInt(number, 10)}/${year}`;
                    const ctrlNum = updatedPncpMap.get(keyFull) || updatedPncpMap.get(keyShort);
                    if (ctrlNum) {
                      const match = ctrlNum.match(/^(\d{14})-\d+-(\d+)\/(\d{4})/);
                      if (match) {
                        return {
                          ...c,
                          pncpSearchUrl: `https://pncp.gov.br/app/editais/${match[1]}/${match[3]}/${parseInt(match[2], 10)}`
                        };
                      }
                    }
                  }
                }
                return c;
              });
              return { ...item, candidates: updatedCandidates };
            }));
            console.log('[resolveDirectPncpLinks] Links do PNCP atualizados reativamente via background sync!');
          }
        };

        // Executa sem dar await para não travar a UI
        void runBackgroundSync();
      }

      return targetItems.map((item) => {
        const updatedCandidates = item.candidates.map((c) => {
          if (c.sourceType === 'compras_gov_precos' && c.purchaseId) {
            const digits = c.purchaseId.replace(/\D/g, '');
            let uasg = '';
            let number = '';
            if (digits.length === 15) {
              uasg = digits.slice(0, 6);
              number = digits.slice(6, 11);
            } else if (digits.length >= 17) {
              uasg = digits.slice(0, 6);
              number = digits.slice(8, 13);
            }
            const year = getYearFromCandidate(c, digits);

            if (uasg && number && year) {
              const keyFull = `${uasg}_${number}/${year}`;
              const keyShort = `${uasg}_${parseInt(number, 10)}/${year}`;
              const ctrlNum = pncpMap.get(keyFull) || pncpMap.get(keyShort);
              if (ctrlNum) {
                const match = ctrlNum.match(/^(\d{14})-\d+-(\d+)\/(\d{4})/);
                if (match) {
                  return {
                    ...c,
                    pncpSearchUrl: `https://pncp.gov.br/app/editais/${match[1]}/${match[3]}/${parseInt(match[2], 10)}`
                  };
                }
              }
            }
          }
          return c;
        });
        return { ...item, candidates: updatedCandidates };
      });
    } catch (err) {
      console.error('Erro ao resolver links diretos do PNCP:', err);
    }

    return targetItems;
  };

  const { data: recentResearches = [], isFetching: isFetchingRecent } = useQuery({
    queryKey: ['price-researches'],
    queryFn: () => priceResearchService.listRecent(),
    staleTime: 15000,
  });

  const { data: localBaseStatus } = useQuery({
    queryKey: ['price-research-local-base-status'],
    queryFn: () => priceResearchService.getLocalBaseStatus(),
    staleTime: 5 * 60_000,
  });

  const selectedItem = items.find((item) => item.localId === selectedItemId) ?? items[0];
  const researchBreadcrumbLabel = researchId
    ? (objectDescription ? `Editar: ${objectDescription.slice(0, 45)}${objectDescription.length > 45 ? '...' : ''}` : 'Editar Pesquisa')
    : 'Nova Pesquisa';
  const selectedItemBreadcrumbLabel = selectedItemId && selectedItem
    ? selectedItem.description
    : null;
  const selectedOfficialCandidates = selectedItem ? selectedItem.candidates.filter(isOfficialCandidate) : [];
  const filteredOfficialCandidates = useMemo(() => (
    filterPriceResearchCandidates(selectedOfficialCandidates, searchFilters)
  ), [selectedOfficialCandidates, searchFilters]);
  const filteredOfficialCandidateIds = useMemo(() => (
    new Set(filteredOfficialCandidates.map((candidate) => candidate.id))
  ), [filteredOfficialCandidates]);
  const exactOfficialCandidates = filteredOfficialCandidates.filter((candidate) => !isSimilarCandidate(candidate) && (candidate.unitCompatible || candidate.selected));
  const similarOfficialCandidates = filteredOfficialCandidates.filter(isSimilarCandidate);
  const officialPriceCount = exactOfficialCandidates.length + similarOfficialCandidates.length;
  const otherUnitCandidates = filteredOfficialCandidates.filter((candidate) => !isSimilarCandidate(candidate) && !candidate.unitCompatible && !candidate.selected);
  const showOtherUnits = Boolean(selectedItem) && otherUnitsItemId === selectedItem?.localId;
  const officialCandidatesOutsideFilters = useMemo(() => (
    hasActiveSearchFilters
      ? selectedOfficialCandidates.filter((candidate) => !filteredOfficialCandidateIds.has(candidate.id))
      : []
  ), [filteredOfficialCandidateIds, hasActiveSearchFilters, selectedOfficialCandidates]);
  const selectedOfficialCandidatesOutsideFilters = useMemo(() => (
    officialCandidatesOutsideFilters.filter((candidate) => candidate.selected)
  ), [officialCandidatesOutsideFilters]);
  const selectedStatistics = selectedItem ? getSelectedStatistics(selectedItem) : null;
  const selectedCoefficientOfVariation = selectedStatistics?.coefficientOfVariation ?? 0;
  const selectedHasHighDispersion = selectedCoefficientOfVariation > 25;
  const completedItems = items.filter((item) => item.candidates.length > 0).length;
  const selectedQuotesCount = items.reduce(
    (total, item) => total + item.candidates.filter((candidate) => candidate.selected).length,
    0,
  );
  const estimatedTotal = items.reduce(
    (total, item) => total + (getEstimatedUnitPrice(item, method) * item.quantity),
    0,
  );

  const reportData = useMemo<PriceResearchReportData>(() => ({
    title: objectDescription || 'Pesquisa de Preços',
    processNumber,
    objectDescription,
    responsibleName,
    institutionName,
    institutionUnit,
    institutionDetails,
    institutionLogo,
    reportServers,
    researchDate,
    method,
    methodologyJustification,
    notes,
    sourceFile,
    items,
    searchFilters,
  }), [
    items,
    institutionDetails,
    institutionLogo,
    institutionName,
    institutionUnit,
    method,
    methodologyJustification,
    notes,
    objectDescription,
    processNumber,
    reportServers,
    researchDate,
    responsibleName,
    searchFilters,
    sourceFile,
  ]);

  const reportPreviewSnapshot = useMemo(() => ({
    data: reportData,
    generatedAt: new Date().toISOString(),
  }), [reportData]);
  const reportAuthenticationOptions = useMemo<PriceResearchAuthenticationOptions>(() => ({
    origin: typeof window !== 'undefined' ? window.location.origin : '',
    researchId: researchId ?? undefined,
    generatedAt: reportPreviewSnapshot.generatedAt,
  }), [reportPreviewSnapshot.generatedAt, researchId]);
  const reportPreviewHtml = useMemo(
    () => buildPriceResearchReportHtml(reportPreviewSnapshot.data, reportAuthenticationOptions),
    [reportAuthenticationOptions, reportPreviewSnapshot.data],
  );

  const updateItem = (localId: string, patch: Partial<PriceResearchItem>) => {
    setItems((current) => current.map((item) => {
      if (item.localId !== localId) return item;
      const mergedItem = { ...item, ...patch };

      if (patch.candidates && globalAdjustmentEnabled) {
        const adjustedCandidates = mergedItem.candidates.map((candidate) => {
          let factor = 1;
          let adjustedPrice = candidate.comparableUnitPrice;

          if (globalAdjustmentIndex === 'manual') {
            const rate = parseFloat(globalAdjustmentManualRate) || 0;
            factor = 1 + (rate / 100);
          } else {
            const dateVal = candidate.resultDate || candidate.purchaseDate || new Date().toISOString().split('T')[0];
            const fromDate = dateVal.slice(0, 7);
            const toDate = monetaryAdjustmentReferenceMonth;
            const calculated = calculateIndexFactor(globalAdjustmentIndex, fromDate, toDate);
            factor = calculated !== null ? calculated : 1;
          }
          adjustedPrice = candidate.comparableUnitPrice * factor;

          return {
            ...candidate,
            monetaryAdjustmentEnabled: true,
            monetaryAdjustmentIndex: globalAdjustmentIndex,
            monetaryAdjustmentFactor: factor,
            monetaryAdjustmentManualRate: globalAdjustmentIndex === 'manual' ? (parseFloat(globalAdjustmentManualRate) || 0) : undefined,
            monetaryAdjustedPrice: adjustedPrice,
          };
        });
        mergedItem.candidates = adjustedCandidates;
      }

      return mergedItem;
    }));
  };

  const deleteItem = (localId: string) => {
    setItems((current) => {
      const filtered = current.filter((item) => item.localId !== localId);
      return filtered.map((item, index) => ({
        ...item,
        itemNumber: (index + 1).toString(),
      }));
    });
    toast.success("Item removido da pesquisa.");
  };

  const handleStartManualItems = () => {
    const newItem: PriceResearchItem = {
      localId: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `item-${Date.now()}`,
      itemNumber: '1',
      description: '',
      catalogType: 'material',
      catalogCode: '',
      quantity: 1,
      unit: 'UN',
      targetCapacity: null,
      targetMeasureUnit: null,
      referenceUnitCost: null,
      candidates: [],
      searchStatus: 'idle',
      catalogMatchStatus: 'idle',
      catalogSuggestions: [],
    };
    setItems([newItem]);
    setSelectedItemId(newItem.localId);
    setItemPanelMode('config');
    setSourceFile('Inserido manualmente');
    setActiveStep(2);
  };

  const handleAddNewItem = () => {
    const nextItemNumber = (items.length + 1).toString();
    const newItem: PriceResearchItem = {
      localId: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `item-${Date.now()}`,
      itemNumber: nextItemNumber,
      description: '',
      catalogType: 'material',
      catalogCode: '',
      quantity: 1,
      unit: 'UN',
      targetCapacity: null,
      targetMeasureUnit: null,
      referenceUnitCost: null,
      candidates: [],
      searchStatus: 'idle',
      catalogMatchStatus: 'idle',
      catalogSuggestions: [],
    };
    setItems((current) => [...current, newItem]);
    setSelectedItemId(newItem.localId);
    setItemPanelMode('config');
  };

  const openItemConfig = (localId: string) => {
    setSelectedItemId(localId);
    setItemPanelMode('config');
  };

  const openItemCuration = (localId: string) => {
    setSelectedItemId(localId);
    setItemPanelMode('curation');
  };


  const handleAddLocalCandidate = () => {
    if (!selectedItem) return;
    if (!localSupplierName.trim()) {
      toast.error('Informe o nome do fornecedor.');
      return;
    }
    const priceNum = parseFloat(localPrice);
    if (isNaN(priceNum) || priceNum <= 0) {
      toast.error('Informe um preço unitário válido maior que zero.');
      return;
    }

    const freightNum = localFreight ? parseFloat(localFreight) : 0;
    const newCandidate: PriceResearchCandidate = {
      id: `local-${Date.now()}`,
      purchaseItemId: `local-${Date.now()}`,
      description: selectedItem.description,
      originalUnitPrice: priceNum,
      comparableUnitPrice: priceNum + (isNaN(freightNum) ? 0 : freightNum),
      originalUnitLabel: localUnit.trim() || selectedItem.unit || 'UN',
      quantity: selectedItem.quantity,
      supplierName: localSupplierName.trim(),
      supplierDocument: localSupplierDoc.trim(),
      agencyName: 'Fornecedor Local',
      purchaseDate: localQuoteDate || new Date().toISOString().split('T')[0],
      sourceType: 'custom',
      sourceLabel: 'Fornecedor Local',
      selected: true,
      exclusionReason: '',
      freightCost: localFreight ? freightNum : undefined,
    };

    updateItem(selectedItem.localId, {
      candidates: [...selectedItem.candidates, newCandidate],
    });

    toast.success('Cotação de fornecedor local adicionada com sucesso!');

    setLocalSupplierName('');
    setLocalSupplierDoc('');
    setLocalPrice('');
    setLocalFreight('');
  };

  const updateCandidate = (localId: string, candidateId: string, patch: Partial<PriceResearchCandidate>) => {
    setItems((current) => current.map((item) => {
      if (item.localId !== localId) return item;
      return {
        ...item,
        candidates: item.candidates.map((candidate) => {
          if (candidate.id !== candidateId) return candidate;

          const mergedCandidate = { ...candidate, ...patch };

          if (globalAdjustmentEnabled) {
            let factor = 1;
            let adjustedPrice = mergedCandidate.comparableUnitPrice;

            if (globalAdjustmentIndex === 'manual') {
              const rate = parseFloat(globalAdjustmentManualRate) || 0;
              factor = 1 + (rate / 100);
            } else {
              const dateVal = mergedCandidate.resultDate || mergedCandidate.purchaseDate || new Date().toISOString().split('T')[0];
              const fromDate = dateVal.slice(0, 7);
              const toDate = monetaryAdjustmentReferenceMonth;
              const calculated = calculateIndexFactor(globalAdjustmentIndex, fromDate, toDate);
              factor = calculated !== null ? calculated : 1;
            }
            adjustedPrice = mergedCandidate.comparableUnitPrice * factor;

            mergedCandidate.monetaryAdjustmentEnabled = true;
            mergedCandidate.monetaryAdjustmentIndex = globalAdjustmentIndex;
            mergedCandidate.monetaryAdjustmentFactor = factor;
            mergedCandidate.monetaryAdjustmentManualRate = globalAdjustmentIndex === 'manual' ? (parseFloat(globalAdjustmentManualRate) || 0) : undefined;
            mergedCandidate.monetaryAdjustedPrice = adjustedPrice;
          } else {
            mergedCandidate.monetaryAdjustmentEnabled = false;
            mergedCandidate.monetaryAdjustmentIndex = undefined;
            mergedCandidate.monetaryAdjustmentFactor = undefined;
            mergedCandidate.monetaryAdjustmentManualRate = undefined;
            mergedCandidate.monetaryAdjustedPrice = undefined;
          }

          return mergedCandidate;
        }),
      };
    }));
  };

  const requestCandidateExclusion = (itemId: string, candidate: PriceResearchCandidate) => {
    setCandidateExclusionDraft({
      itemId,
      candidate,
      reason: candidate.exclusionReason,
    });
  };

  const confirmCandidateExclusion = () => {
    if (!candidateExclusionDraft) return;
    const reason = candidateExclusionDraft.reason.trim();
    if (reason.length < 10) {
      toast.error('Informe uma justificativa objetiva para desconsiderar a cotação.');
      return;
    }
    updateCandidate(candidateExclusionDraft.itemId, candidateExclusionDraft.candidate.id, {
      selected: false,
      exclusionReason: reason,
    });
    setCandidateExclusionDraft(null);
  };

  const confirmApplyFiltersToSelection = () => {
    if (!selectedItem || !filterSelectionDraft) return;
    const reason = filterSelectionDraft.reason.trim();
    if (reason.length < 10) {
      toast.error('Informe uma justificativa objetiva para aplicar o filtro à seleção.');
      return;
    }
    const excludedIds = new Set(selectedOfficialCandidatesOutsideFilters.map((candidate) => candidate.id));
    if (excludedIds.size === 0) {
      toast.info('Nenhuma referência selecionada ficou fora dos filtros atuais.');
      setFilterSelectionDraft(null);
      return;
    }

    updateItem(selectedItem.localId, {
      candidates: selectedItem.candidates.map((candidate) => (
        excludedIds.has(candidate.id)
          ? { ...candidate, selected: false, exclusionReason: reason }
          : candidate
      )),
    });
    toast.success(`${excludedIds.size} referência(s) fora do filtro foram desmarcadas.`);
    setFilterSelectionDraft(null);
  };

  const openMissingExclusionReason = (itemId: string) => {
    const item = items.find((currentItem) => currentItem.localId === itemId);
    const candidate = item?.candidates.find((currentCandidate) => (
      !currentCandidate.selected && !currentCandidate.exclusionReason.trim()
    ));

    if (!candidate) return false;

    setSelectedItemId(itemId);
    setCuradoriaTab('basket');
    setItemPanelMode('curation');
    setActiveStep(2);
    requestCandidateExclusion(itemId, candidate);
    return true;
  };

  const handleComplianceFindingClick = (finding: PriceResearchComplianceFinding) => {
    if (!finding.itemId) return;

    if (
      finding.message.toLowerCase().includes('exclu')
      && finding.message.includes('sem justificativa')
      && openMissingExclusionReason(finding.itemId)
    ) {
      return;
    }

    setSelectedItemId(finding.itemId);
    setCuradoriaTab('basket');
    setItemPanelMode('curation');
    setActiveStep(2);
  };

  const findSuggestionsByText = async (item: PriceResearchItem) => {
    setVisibleSuggestionsLimit(15);
    updateItem(item.localId, {
      catalogMatchStatus: 'searching',
      catalogMatchError: undefined,
      catalogSuggestions: [],
    });
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      const suggestions = item.catalogClass
        ? await findCatalogSuggestions(item.description, item.catalogType, 50, item.catalogClass)
        : await findCatalogSuggestions(item.description, item.catalogType);
      updateItem(item.localId, {
        catalogMatchStatus: 'success',
        catalogSuggestions: suggestions,
        catalogMatchError: suggestions.length === 0
          ? 'Nenhum código semelhante foi localizado. Revise a descrição ou troque o catálogo.'
          : undefined,
      });
      return suggestions;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não foi possível consultar o catálogo.';
      updateItem(item.localId, {
        catalogMatchStatus: 'error',
        catalogMatchError: message,
      });
      toast.error(message);
      return [];
    }
  };

  /** Busca por texto em todos os itens e, depois, uma só rodada do Gemini para pôr os mais prováveis no topo. */
  const suggestCatalogForItems = async (targetItems: PriceResearchItem[]) => {
    const groups: Parameters<typeof priceResearchService.suggestCatalogCodes>[0] = [];
    for (const item of targetItems) {
      if (needsProductDescription(item)) {
        updateItem(item.localId, {
          catalogMatchError: `O PCA só informa a classe "${item.catalogClass}". Escreva na descrição qual é o ${item.catalogType === 'service' ? 'serviço' : 'produto'} e busque de novo.`,
        });
        continue;
      }
      const suggestions = await findSuggestionsByText(item);
      if (suggestions.length > 1) {
        groups.push({
          localId: item.localId,
          target: item.description,
          materials: suggestions.slice(0, item.catalogType === 'service' ? 60 : 30).map(({ code, description }) => ({ catalogCode: code, description })),
        });
      }
    }
    if (groups.length === 0) return;

    const picksByItem = await priceResearchService.suggestCatalogCodes(groups).catch(() => null);
    if (!picksByItem) return;
    setItems((current) => current.map((item) => {
      const picks = picksByItem.get(item.localId);
      const group = groups.find(({ localId }) => localId === item.localId);
      // A descrição pode ter mudado enquanto o Gemini respondia.
      if (!picks?.length || !item.catalogSuggestions?.length || group?.target !== item.description) return item;
      const byCode = new Map(item.catalogSuggestions.map((suggestion) => [suggestion.code, suggestion]));
      const preferred = picks.flatMap(({ catalogCode, reason }) => {
        const suggestion = byCode.get(catalogCode);
        byCode.delete(catalogCode);
        return suggestion ? [{ ...suggestion, aiReason: reason || 'Corresponde à descrição.' }] : [];
      });
      return { ...item, catalogSuggestions: [...preferred, ...byCode.values()] };
    }));
  };

  const suggestMissingCatalogCodes = (targetItems: PriceResearchItem[]) => (
    suggestCatalogForItems(targetItems.filter((item) => !item.catalogCode))
  );

  const applySuggestion = (item: PriceResearchItem, suggestion: PriceCatalogSuggestion) => {
    updateItem(item.localId, {
      catalogType: suggestion.catalogType,
      catalogCode: suggestion.code,
      candidates: [],
      searchStatus: 'idle',
      searchError: undefined,
    });
  };

  /** Uma linha do PCA sem código pode valer por vários produtos ou serviços da mesma classe. */
  const addSuggestionAsItem = (item: PriceResearchItem, suggestion: PriceCatalogSuggestion) => {
    setItems((current) => [...current, {
      ...item,
      localId: `${item.localId}-${suggestion.code}`,
      itemNumber: String(current.length + 1),
      description: suggestion.description,
      catalogCode: suggestion.code,
      quantity: 0,
      targetCapacity: null,
      targetMeasureUnit: null,
      packagingOptions: undefined,
      referenceUnitCost: null,
      candidates: [],
      searchStatus: 'idle',
      searchError: undefined,
      catalogSuggestions: [],
      marketSearchTerm: undefined,
      marketSearchResults: undefined,
    }]);
    toast.success('Item adicionado. Informe a quantidade dele na lista.');
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    setIsParsing(true);
    try {
      const parsed = await parsePriceResearchFile(file);
      setItems(globalAdjustmentEnabled ? applyGlobalAdjustmentToItems(parsed, true, globalAdjustmentIndex, globalAdjustmentManualRate, monetaryAdjustmentReferenceDate) : parsed);
      setSelectedItemId(undefined);
      setSourceFile(file.name);
      setResearchId(undefined);
      toast.success(`${parsed.length} item(ns) importado(s).`);
      const missingCodes = parsed.filter((item) => !item.catalogCode).length;
      if (missingCodes > 0) {
        toast.info(`Buscando códigos semelhantes para ${missingCodes} item(ns) sem CATMAT/CATSER.`);
        void suggestMissingCatalogCodes(parsed);
      }
      // Avança automaticamente para o Passo 2 após importar
      setActiveStep(2);
      setIsBatchModalOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível ler a planilha.');
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const searchPrices = async (targetItems?: PriceResearchItem[], overrideSourceMode?: PriceResearchSourceMode) => {
    const activeSourceMode = overrideSourceMode ?? priceSourceMode;
    const candidateItems = targetItems ?? items;
    const toSearch = candidateItems.filter((item) =>
      activeSourceMode === 'local'
        ? /^\d{4,9}$/.test(item.catalogCode) || item.description.trim().length >= 2
        : /^\d{4,9}$/.test(item.catalogCode),
    );

    if (toSearch.length === 0) {
      if (!targetItems) {
        if (activeSourceMode === 'local') {
          toast.error('Informe a descrição ou o código CATMAT/CATSER dos itens para pesquisar na base local.');
        } else {
          const invalid = items.filter((item) => !/^\d{4,9}$/.test(item.catalogCode));
          if (invalid.length > 0) {
            const missing = invalid.filter((item) => !item.catalogCode);
            if (missing.length > 0) {
              toast.info(`Confirme uma sugestão de CATMAT/CATSER para ${missing.length} item(ns).`);
              void suggestMissingCatalogCodes(missing);
            } else {
              toast.error(`Informe um CATMAT/CATSER válido para ${invalid.length} item(ns).`);
            }
          }
        }
      }
      return;
    }

    setIsSearching(true);
    setSearchProgress({
      total: toSearch.length,
      isFirstSearch: items.every((item) => item.candidates.length === 0),
      stages: Object.fromEntries(toSearch.map(({ localId }) => [localId, 'queued' as const])),
    });
    const setStage = (localId: string, stage: ItemSearchStage | null) => setSearchProgress((current) => {
      if (!current) return current;
      const { [localId]: _previous, ...others } = current.stages;
      return { ...current, stages: stage ? { ...others, [localId]: stage } : others };
    });
    setItems((current) => current.map((item) => {
      const match = toSearch.some((t) => t.localId === item.localId);
      return match ? { ...item, searchStatus: 'searching', searchError: undefined } : item;
    }));

    const withAdjustment = (item: PriceResearchItem) => (globalAdjustmentEnabled
      ? applyGlobalAdjustmentToItems([item], true, globalAdjustmentIndex, globalAdjustmentManualRate, monetaryAdjustmentReferenceDate)[0]
      : item);
    const pendingSimilar: Array<{ item: PriceResearchItem } & SimilarSearch> = [];
    let totalFound = 0;
    let anySuccess = false;
    let hasErrors = false;
    const itemsToSearch = [...toSearch];
    const concurrencyLimit = 3;

    const worker = async () => {
      while (itemsToSearch.length > 0) {
        const item = itemsToSearch.shift();
        if (!item) break;
        setStage(item.localId, 'searching');

        try {
          const results = await priceResearchService.search([item], searchFilters, {
            sourceMode: activeSourceMode,
          });
          const result = results[0];

          const searchResultItem = {
            ...item,
            candidates: result?.candidates ?? [],
            searchStatus: result?.error ? 'error' : 'success',
            searchError: result?.error,
            ...(result?.packaging && {
              unit: result.packaging.unit ?? (item.unit || result.packaging.options[0].unit),
              targetCapacity: result.packaging.capacity,
              targetMeasureUnit: result.packaging.measureUnit,
              packagingOptions: result.packaging.options,
            }),
          } satisfies PriceResearchItem;

          const resolvedItems = await resolveDirectPncpLinks([searchResultItem]);
          const finalItem = resolvedItems[0];

          if (finalItem.searchStatus === 'success') {
            anySuccess = true;
            totalFound += finalItem.candidates.length;
          }

          if (result?.similar) pendingSimilar.push({ item: finalItem, ...result.similar });
          setStage(item.localId, result?.similar ? 'reviewing' : null);
          setItems((current) => current.map((x) => (x.localId === item.localId ? withAdjustment(finalItem) : x)));
        } catch (error) {
          hasErrors = true;
          setStage(item.localId, null);
          const errMsg = error instanceof Error ? error.message : 'Falha na pesquisa.';
          toast.error(errMsg);
          setItems((current) => current.map((x) =>
            x.localId === item.localId
              ? {
                  ...x,
                  searchStatus: 'error',
                  searchError: errMsg,
                }
              : x
          ));
        }
      }
    };

    try {
      const workers = Array.from(
        { length: Math.min(concurrencyLimit, toSearch.length) },
        () => worker()
      );
      await Promise.all(workers);

      if (pendingSimilar.length > 0) {
        const reviews = await priceResearchService
          .reviewSimilar(pendingSimilar.map(({ item, kind, target, materials }) => ({ localId: item.localId, kind, target, materials })))
          .catch(() => new Map<string, never>());
        const completed = await resolveDirectPncpLinks(pendingSimilar.map(({ item, kind, target, materials }) => {
          const similar = buildSimilarCandidates({ kind, target, materials }, reviews.get(item.localId) ?? null);
          const candidates = [...item.candidates, ...similar];
          totalFound += similar.length;
          return candidates.length > 0 ? { ...item, candidates } : {
            ...item,
            searchStatus: 'error' as const,
            searchError: 'Nenhum preço nos últimos 12 meses para este CATMAT. Os materiais parecidos não servem para este item.',
          };
        }));
        const completedById = new Map(completed.map((item) => [item.localId, withAdjustment(item)]));
        setItems((current) => current.map((x) => completedById.get(x.localId) ?? x));
        const unrecognized = pendingSimilar.filter(({ item, kind }) => isServiceUnrecognized({ kind }, reviews.get(item.localId)));
        if (unrecognized.length > 0) {
          toast.warning(`O Gemini não reconheceu o serviço nas compras encontradas (item ${unrecognized.map(({ item }) => item.itemNumber).join(', ')}). Descreva melhor em "O que será contratado" e busque de novo.`);
        }
        if (reviews.size < pendingSimilar.length) {
          toast.info('O Gemini não avaliou todos os itens. Nesses, entraram os preços de descrição mais próxima.');
        }
      }

      if (anySuccess) {
        toast.success(`${totalFound} referência(s) oficial(is) encontrada(s).`);
        setActiveStep(2);
      } else if (!hasErrors && !targetItems) {
        toast.error('Nenhuma referência oficial encontrada.');
      }
    } catch (error) {
      toast.error('Ocorreu um erro durante a pesquisa de preços.');
    } finally {
      setIsSearching(false);
      setSearchProgress(null);
    }
  };

  useEffect(() => {
    if (selectedItem) {
      // Restaura o termo e resultados da última busca deste item
      setMarketSearchTerm(selectedItem.marketSearchTerm ?? selectedItem.description);
      setMarketResults(selectedItem.marketSearchResults ?? []);
      setCuradoriaTab('basket');
      // Inicializa estados do fornecedor local
      setLocalSupplierName('');
      setLocalSupplierDoc('');
      setLocalPrice('');
      setLocalFreight('');
      setLocalUnit(selectedItem.unit || 'UN');
      setLocalQuoteDate(new Date().toISOString().split('T')[0]);
    }
  }, [selectedItemId, selectedItem?.description]);

  useEffect(() => {
    if (curadoriaTab === 'market' && selectedItem) {
      const defaultSearchTerm = selectedItem.marketSearchTerm ?? selectedItem.description;
      const hasResults = selectedItem.marketSearchResults && selectedItem.marketSearchResults.length > 0;
      if (!hasResults && defaultSearchTerm.trim()) {
        const triggerAutoSearch = async () => {
          if (selectedMarketProviders.length === 0) return;
          setIsSearchingMarket(true);
          try {
            const results = await marketSearchService.search(defaultSearchTerm, selectedMarketProviders);
            setMarketResults(results);
            updateItem(selectedItem.localId, {
              marketSearchTerm: defaultSearchTerm,
              marketSearchResults: results,
            });
          } catch (error) {
            console.error('Erro na busca automática de e-commerce:', error);
          } finally {
            setIsSearchingMarket(false);
          }
        };
        void triggerAutoSearch();
      }
    }
  }, [curadoriaTab, selectedItemId]);

  function parseMarketPrice(priceStr: string): number {
    if (!priceStr) return 0;
    let clean = priceStr.replace(/[R$\s]/gi, '');
    if (clean.includes(',') && clean.includes('.')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else if (clean.includes(',')) {
      clean = clean.replace(',', '.');
    }
    const parsed = parseFloat(clean);
    return isNaN(parsed) ? 0 : parsed;
  }

  const handleMarketSearch = async () => {
    if (!marketSearchTerm.trim()) {
      toast.error('Informe um termo de busca.');
      return;
    }
    if (selectedMarketProviders.length === 0) {
      toast.error('Selecione ao menos um provedor.');
      return;
    }
    setIsSearchingMarket(true);
    try {
      const results = await marketSearchService.search(marketSearchTerm, selectedMarketProviders);
      setMarketResults(results);
      // Persiste os resultados no item para não perder ao trocar de item
      if (selectedItem) {
        updateItem(selectedItem.localId, {
          marketSearchTerm,
          marketSearchResults: results,
        });
      }
      toast.success(`${results.length} resultado(s) encontrado(s).`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Falha na pesquisa de mercado.');
    } finally {
      setIsSearchingMarket(false);
    }
  };

  const handleAddMarketCandidate = async (result: MarketSearchResult) => {
    if (!selectedItem) return;

    const alreadyAdded = selectedItem.candidates.some(
      (c) => c.sourceUrl === result.link
    );
    if (alreadyAdded) {
      toast.error('Esta oferta já foi adicionada à cesta.');
      return;
    }

    const price = parseMarketPrice(result.price);
    if (price <= 0) {
      toast.error('Não foi possível obter um preço válido para esta oferta.');
      return;
    }

    const candidateId = `market-${result.provider}-${crypto.randomUUID()}`;
    const newCandidate: PriceResearchCandidate = {
      id: candidateId,
      sourceType: result.provider as any,
      sourceLabel: result.provider.charAt(0).toUpperCase() + result.provider.slice(1),
      sourceUrl: result.link,
      thumbnailLink: result.thumbnailLink,
      displayLink: result.displayLink,
      purchaseId: 'E-COMMERCE',
      purchaseItemId: 'OFFER',
      purchaseDate: today(),
      resultDate: today(),
      supplierDocument: null,
      supplierName: result.provider.toUpperCase(),
      agencyCode: 'E-COMMERCE',
      agencyName: result.displayLink,
      state: null,
      municipality: null,
      description: result.title,
      detailedDescription: result.snippet,
      brand: null,
      quantity: 1,
      originalUnitPrice: price,
      comparableUnitPrice: price,
      originalUnitLabel: 'UN',
      unitCompatible: true,
      aiScore: 100,
      aiReason: 'Selecionado via pesquisa de mercado privada',
      selected: true,
      exclusionReason: '',
      rawData: { ...result },
    };

    updateItem(selectedItem.localId, {
      candidates: [...selectedItem.candidates, newCandidate],
    });
    toast.success('Oferta incluída na cesta. Capturando evidência...');

    // Dispara captura de print em background automaticamente
    setCapturingUrls((prev) => new Set(prev).add(result.link));
    try {
      const { imageUrl, freight } = await marketSearchService.capture(result.link, freightCep || undefined);
      const freightTotal = freight.status !== 'pending' && freight.total != null ? freight.total : undefined;
      updateCandidate(selectedItem.localId, candidateId, {
        evidenceImage: imageUrl,
        evidenceCapturedAt: new Date().toISOString(),
        freightCost: freightTotal,
        comparableUnitPrice: newCandidate.originalUnitPrice + (freightTotal ?? 0),
      });
      if (freight.status === 'free') toast.success('Evidência capturada. Frete grátis detectado automaticamente.');
      else if (freight.status === 'captured') toast.success(`Evidência capturada. Frete R$ ${freight.total?.toFixed(2).replace('.', ',')} detectado automaticamente.`);
      else toast.success('Evidência capturada. Informe o frete manualmente na coluna Frete.');
    } catch {
      toast.error('Oferta incluída, mas não foi possível capturar o print. Tente manualmente na cesta.');
    } finally {
      setCapturingUrls((prev) => { const s = new Set(prev); s.delete(result.link); return s; });
    }
  };

  const handleCaptureEvidence = async (candidateId: string, url: string, originalUnitPrice: number) => {
    setCapturingCandidateId(candidateId);
    try {
      const { imageUrl, freight } = await marketSearchService.capture(url, freightCep || undefined);
      const freightTotal = freight.status !== 'pending' && freight.total != null ? freight.total : undefined;
      updateCandidate(selectedItem.localId, candidateId, {
        evidenceImage: imageUrl,
        evidenceCapturedAt: new Date().toISOString(),
        freightCost: freightTotal,
        comparableUnitPrice: originalUnitPrice + (freightTotal ?? 0),
      });
      if (freight.status === 'free') toast.success('Evidência capturada. Frete grátis detectado automaticamente.');
      else if (freight.status === 'captured') toast.success(`Evidência capturada. Frete R$ ${freight.total?.toFixed(2).replace('.', ',')} detectado automaticamente.`);
      else toast.success('Evidência capturada. Informe o frete na coluna Frete se necessário.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Falha ao capturar a evidência.');
    } finally {
      setCapturingCandidateId(null);
    }
  };

  const choosePackaging = (item: PriceResearchItem, option: PackagingOption) => {
    void searchPrices([{ ...item, targetCapacity: option.capacity, targetMeasureUnit: option.measureUnit }], 'live');
  };

  const searchedCodes = useRef<Record<string, string>>({});

  useEffect(() => {
    if (isSearching || items.length === 0) return;

    // Dispara a busca automaticamente para qualquer item em 'idle' que possua código CATMAT/CATSER válido
    const toSearch = items.filter((item) => {
      if (!/^\d{4,9}$/.test(item.catalogCode)) return false;
      if (item.searchStatus !== 'idle') return false;
      const cacheKey = `${priceSourceMode}:${item.catalogCode}`;
      return searchedCodes.current[item.localId] !== cacheKey;
    });

    if (toSearch.length > 0) {
      toSearch.forEach((item) => {
        searchedCodes.current[item.localId] = `${priceSourceMode}:${item.catalogCode}`;
      });
      void searchPrices(toSearch, priceSourceMode);
    }
  }, [items, isSearching, priceSourceMode]);

  const saveResearch = async (status: 'review' | 'completed' = 'review', silent = false): Promise<string | null> => {
    if (items.length === 0) {
      if (!silent) toast.error('Importe uma planilha antes de salvar.');
      return null;
    }
    setIsSaving(true);
    try {
      const id = await priceResearchService.save(reportData, { id: researchId, status, orgId: userOrg?.id });
      setResearchId(id);
      await queryClient.invalidateQueries({ queryKey: ['price-researches'] });
      if (!silent) {
        toast.success(status === 'completed' ? 'Pesquisa concluída e salva.' : 'Pesquisa salva para revisão.');
      }
      return id;
    } catch (error) {
      if (!silent) {
        toast.error(error instanceof Error ? error.message : 'Não foi possível salvar a pesquisa.');
      }
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  const autoSaveResearch = async () => {
    if (items.length === 0) return;
    try {
      const id = await priceResearchService.save(reportData, { id: researchId, status: 'review', orgId: userOrg?.id });
      setResearchId(id);
      await queryClient.invalidateQueries({ queryKey: ['price-researches'] });
      toast.success('Rascunho salvo automaticamente.', { id: 'auto-save', duration: 2000 });
    } catch (error) {
      console.warn('Auto-salvamento silencioso falhou:', error);
    }
  };

  const goToStep = (step: number) => {
    if (step === activeStep) return;
    if (step >= 3 && items.length === 0) {
      toast.error('Adicione itens antes de prosseguir.');
      return;
    }

    // Bloquear Relatório (step 3) se houver itens sem código CATMAT/CATSER
    if (step >= 3) {
      if (items.some((item) => !item.description?.trim())) {
        toast.error('A descrição do item é obrigatória.');
        return;
      }
      const itemsWithoutCode = items.filter((item) => !item.catalogCode);
      if (itemsWithoutCode.length > 0) {
        toast.error(`Mapeamento pendente: associe um código CATMAT/CATSER para todos os ${itemsWithoutCode.length} item(ns) antes de prosseguir.`);
        return;
      }
    }

    // Bloquear Relatório (step 3) se a busca de preços ainda estiver pendente (idle)
    if (step >= 3) {
      const itemsNotSearched = items.filter((item) => item.searchStatus === 'idle');
      if (itemsNotSearched.length > 0) {
        toast.error('Realize a busca de preços oficiais antes de prosseguir para o Relatório.');
        return;
      }
    }

    if (step === 2) {
      setSelectedItemId(undefined);
      setItemPanelMode('curation');
    }

    setActiveStep(step);
    void autoSaveResearch();
  };

  const printReport = async () => {
    const errors = validatePriceResearchReport(reportData);
    if (errors.length > 0) {
      const firstBlockingFinding = analyzePriceResearchCompliance(reportData).find((finding) => finding.severity === 'error');
      if (
        firstBlockingFinding?.itemId
        && firstBlockingFinding.message.toLowerCase().includes('exclu')
        && firstBlockingFinding.message.includes('sem justificativa')
        && openMissingExclusionReason(firstBlockingFinding.itemId)
      ) {
        toast.error('Justifique a cotação desconsiderada para concluir o relatório.');
        return;
      }
      toast.error(errors[0]);
      return;
    }

    // Abre a janela imediatamente para evitar o bloqueador de popups do navegador
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast.error('O navegador bloqueou a abertura do relatório. Por favor, permita popups para este site.');
      return;
    }

    // Escreve uma mensagem de carregamento inicial na nova janela
    printWindow.document.write(`
      <html>
        <head>
          <title>Gerando Relatório PDF...</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              height: 100vh;
              margin: 0;
              background-color: #f8fafc;
              color: #1e293b;
            }
            .spinner {
              border: 4px solid #e2e8f0;
              border-top: 4px solid #3b82f6;
              border-radius: 50%;
              width: 40px;
              height: 40px;
              animation: spin 1s linear infinite;
              margin-bottom: 16px;
            }
            @keyframes spin {
              0% { transform: rotate(0deg); }
              100% { transform: rotate(360deg); }
            }
            h3 { margin: 0 0 8px 0; font-weight: 600; font-size: 18px; }
            p { margin: 0; color: #64748b; font-size: 14px; }
          </style>
        </head>
        <body>
          <div class="spinner"></div>
          <h3>Gerando Relatório</h3>
          <p>Processando imagens de evidências e formatando o PDF, aguarde...</p>
        </body>
      </html>
    `);
    printWindow.document.close();

    try {
      const saved = await saveResearch('completed');
      if (!saved) {
        printWindow.close();
        return;
      }

      // Pré-carrega todas as imagens de evidência como base64 para embutir no HTML
      // (evita imagens em branco no PDF causadas por carregamento assíncrono de URLs externas)
      const fetchImageAsDataUri = async (url: string): Promise<string> => {
        try {
          const res = await fetch(url);
          if (!res.ok) return url;
          const blob = await res.blob();
          return await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => resolve(url);
            reader.readAsDataURL(blob);
          });
        } catch {
          return url; // fallback: usa URL original
        }
      };

      // Clona os dados e substitui URLs por data URIs
      const reportDataWithEmbeddedImages: typeof reportData = {
        ...reportData,
        items: await Promise.all(
          reportData.items.map(async (item) => ({
            ...item,
            candidates: await Promise.all(
              item.candidates.map(async (c) => {
                if (c.evidenceImage && c.evidenceImage.startsWith('http')) {
                  return { ...c, evidenceImage: await fetchImageAsDataUri(c.evidenceImage) };
                }
                return c;
              })
            ),
          }))
        ),
      };

      printWindow.document.open();
      printWindow.document.write(buildPriceResearchReportHtml(reportDataWithEmbeddedImages, {
        ...reportAuthenticationOptions,
        researchId: saved,
        authenticationData: reportData,
      }));
      printWindow.document.close();
      printWindow.focus();
      window.setTimeout(() => printWindow.print(), 500);
    } catch (error) {
      printWindow.close();
      toast.error('Erro ao gerar o relatório em PDF.');
      console.error(error);
    }
  };


  const loadResearch = async (id: string) => {
    setLoadingResearchId(id);
    try {
      const record = await priceResearchService.getById(id);
      if (!record) throw new Error('Pesquisa não encontrada.');
      setResearchId(record.id);
      setProcessNumber(record.processNumber);
      setObjectDescription(record.objectDescription);
      setResponsibleName(record.responsibleName);
      setInstitutionName(record.institutionName || 'Instituto Federal do Rio Grande do Norte');
      setInstitutionUnit(record.institutionUnit || 'Campus Currais Novos');
      setInstitutionDetails(record.institutionDetails || '');
      setInstitutionLogo(record.institutionLogo || '');
      setReportServers(record.reportServers || []);
      setResearchDate(record.researchDate);
      setMethod(record.method);
      setMethodologyJustification(record.methodologyJustification);
      setNotes(record.notes);
      setSourceFile(record.sourceFile);
      const loadedHasSearchFilters = hasPriceResearchSearchFilters(record.searchFilters);
      setSearchFilters({ ...EMPTY_SEARCH_FILTERS, ...(record.searchFilters ?? {}) });
      setShowOfficialFilters(loadedHasSearchFilters);
      setShowAdvancedFilters(loadedHasSearchFilters);
      const resolvedItems = await resolveDirectPncpLinks(record.items);

      // Detect global monetary adjustment settings from loaded candidates
      let enabledVal = false;
      let indexVal: InflationIndexType | 'manual' = 'IPCA';
      let manualRateVal = '0';

      for (const item of resolvedItems) {
        const adjustedCandidate = item.candidates.find(c => c.monetaryAdjustmentEnabled);
        if (adjustedCandidate) {
          enabledVal = true;
          indexVal = adjustedCandidate.monetaryAdjustmentIndex ?? 'IPCA';
          manualRateVal = adjustedCandidate.monetaryAdjustmentManualRate?.toString() ?? '0';
          break;
        }
      }
      setGlobalAdjustmentEnabled(enabledVal);
      setGlobalAdjustmentIndex(indexVal);
      setGlobalAdjustmentManualRate(manualRateVal);

      const finalItems = enabledVal
        ? applyGlobalAdjustmentToItems(resolvedItems, true, indexVal, manualRateVal, monetaryAdjustmentReferenceDate)
        : resolvedItems;

      setItems(finalItems);
      setSelectedItemId(undefined);
      setCandidateExclusionDraft(null);

      // Define a etapa adequada
      setActiveStep(2);

      setViewMode('wizard');
      toast.success('Pesquisa carregada com sucesso.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível abrir a pesquisa.');
    } finally {
      setLoadingResearchId(undefined);
    }
  };

  const complianceFindings = useMemo(() => analyzePriceResearchCompliance(reportData), [reportData]);
  const complianceCounts = useMemo(() => ({
    error: complianceFindings.filter((finding) => finding.severity === 'error').length,
    warning: complianceFindings.filter((finding) => finding.severity === 'warning').length,
    info: complianceFindings.filter((finding) => finding.severity === 'info').length,
  }), [complianceFindings]);

  const totalCount = recentResearches.length;
  const reviewCount = recentResearches.filter((r) => r.status !== 'completed').length;
  const completedCount = recentResearches.filter((r) => r.status === 'completed').length;

  const filteredResearches = useMemo(() => {
    if (!searchTerm.trim()) return recentResearches;
    const term = searchTerm.toLowerCase();
    return recentResearches.filter(
      (r) =>
        r.processNumber.toLowerCase().includes(term) ||
        r.responsibleName.toLowerCase().includes(term) ||
        (r.objectDescription && r.objectDescription.toLowerCase().includes(term))
    );
  }, [recentResearches, searchTerm]);

  /** Na primeira busca a tela mostra só o andamento e os itens; os controles voltam quando ela termina. */
  const isItemListVisible = activeStep === 2 && items.length > 0 && (!selectedItemId || itemPanelMode === 'config');
  const isFirstSearchRunning = Boolean(searchProgress?.isFirstSearch) && isItemListVisible;

  const renderWizardFooter = () => {
    return (
      <div className="flex flex-wrap justify-between items-center gap-2 w-full">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="gap-2 font-semibold text-xs h-10 hover:text-primary hover:border-primary/30"
            onClick={() => goToStep(activeStep - 1)}
            disabled={activeStep === 1}
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </Button>

          {items.length > 0 && (
            <Button
              type="button"
              variant="outline"
              className="gap-2 font-semibold text-xs h-10"
              onClick={() => void saveResearch('review')}
              disabled={isSaving}
            >
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 text-muted-foreground" />}
              Salvar Rascunho
            </Button>
          )}

          {items.length > 0 && activeStep <= 2 && (
            <Button
              type="button"
              variant="outline"
              className="gap-2 font-semibold text-xs h-10 border-info/30 text-info hover:bg-info/10 hover:text-info"
              onClick={() => setIsEmailDialogOpen(true)}
              title="Solicitar cotação de preços por e-mail para fornecedores"
            >
              <Mail className="h-4 w-4" />
              Solicitar Cotação
            </Button>
          )}
        </div>

        <div className="flex gap-2">
          {items.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant={activeStep < 3 ? 'outline' : 'default'}
                  className={`gap-2 font-semibold text-xs h-10 transition-all shadow-sm ${
                    activeStep < 3
                      ? 'border-border-default hover:bg-surface-subtle text-text-primary bg-surface-card'
                      : 'bg-primary hover:bg-primary/90 text-white'
                  }`}
                  disabled={items.length === 0 || isSaving || isSearching}
                >
                  <Download className="h-4 w-4" />
                  {activeStep < 3 ? 'Exportar Relatório' : 'Finalizar e Exportar'}
                  <ChevronDown className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>Formatos</DropdownMenuLabel>
                <DropdownMenuItem onSelect={(event) => { event.preventDefault(); void printReport(); }} className="gap-2 cursor-pointer">
                  <Printer className="h-4 w-4 text-muted-foreground" />
                  Imprimir PDF
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => exportPriceResearchHtml(reportData, reportAuthenticationOptions)} className="gap-2 cursor-pointer">
                  <Globe className="h-4 w-4 text-muted-foreground" />
                  Página HTML
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void exportPriceResearchWorkbook(reportData, reportAuthenticationOptions)} className="gap-2 cursor-pointer">
                  <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
                  Planilha Excel
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => exportPriceResearchCsvBundle(reportData, reportAuthenticationOptions)} className="gap-2 cursor-pointer">
                  <FileDown className="h-4 w-4 text-muted-foreground" />
                  Arquivos CSV (PNCP)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {activeStep < 3 && (
            <Button
              type="button"
              className="gap-2 bg-primary hover:bg-primary/90 text-white font-semibold text-xs h-10 transition-all shadow-sm"
              onClick={() => goToStep(activeStep + 1)}
              disabled={activeStep === 2 && (isSearching || items.length === 0 || items.some(i => !i.catalogCode) || items.some(i => i.searchStatus === 'idle'))}
            >
              Avançar
              <ArrowRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-10">
      <HeaderSubtitle>Pesquisa de preços</HeaderSubtitle>

      {viewMode === 'list' ? (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* Header Panel / Dashboard Welcome */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 bg-surface-card border border-border-subtle/70 rounded-radius-xl shadow-soft">
            <div className="space-y-1">
              <h3 className="text-xl font-bold text-foreground">Pesquisas de Preços</h3>
              <p className="text-sm text-text-muted">
                Histórico e gerenciamento de estimativas de preços oficiais sob a IN SEGES/ME nº 65/2021.
              </p>
            </div>
            <Button
              type="button"
              className="btn-primary gap-2 bg-primary hover:bg-primary/90 text-white font-semibold text-sm h-10 px-4 rounded-radius-md transition-all shrink-0 flex items-center justify-center shadow-md shadow-primary/20"
              onClick={startNewResearch}
            >
              <Plus className="h-4 w-4" />
              Iniciar Nova Pesquisa
            </Button>
          </div>

          {/* Search & Filter Bar */}
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted" />
            <Input
              type="text"
              placeholder="Buscar por título, processo ou responsável..."
              className="pl-10 h-10 text-sm bg-surface-card border border-border-default focus-visible:ring-2 focus-visible:ring-primary"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {/* Main Listing Section */}
          {isFetchingRecent && recentResearches.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 bg-surface-card border border-border-default rounded-radius-lg">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="mt-4 text-sm text-text-secondary">Carregando pesquisas recentes...</p>
            </div>
          ) : filteredResearches.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 bg-surface-card border border-border-default rounded-radius-lg text-center p-6">
              <div className="p-4 bg-muted/70 rounded-full text-muted-foreground mb-4">
                <Search className="h-8 w-8" />
              </div>
              <h4 className="text-base font-bold text-foreground">Nenhuma pesquisa encontrada</h4>
              <p className="text-sm text-text-muted mt-1 max-w-sm">
                {searchTerm
                  ? 'Nenhum resultado corresponde à sua busca. Tente buscar por outros termos.'
                  : 'Nenhuma pesquisa de preços foi iniciada ainda no sistema.'}
              </p>
              {!searchTerm && (
                <Button type="button" className="btn-primary mt-4 bg-primary text-white" onClick={startNewResearch}>
                  <Plus className="h-4 w-4 mr-2" /> Iniciar Primeira Pesquisa
                </Button>
              )}
            </div>
          ) : (
            <DataTablePanel>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[250px]">Objeto da Contratação</TableHead>
                    <TableHead>Processo</TableHead>
                    <TableHead>Responsável</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right w-24">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredResearches.map((record) => {
                    const isCompleted = record.status === 'completed';
                    return (
                      <TableRow key={record.id} className="hover:bg-surface-subtle/40">
                        <TableCell className="max-w-[350px]">
                          <p className="font-ui text-sm font-bold text-foreground truncate" title={record.objectDescription || ''}>
                            {record.objectDescription || 'Sem objeto descrito'}
                          </p>
                        </TableCell>
                        <TableCell className="font-mono text-xs font-semibold text-text-secondary">
                          {record.processNumber || '-'}
                        </TableCell>
                        <TableCell className="font-ui text-xs text-text-secondary">
                          {record.responsibleName || '-'}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-text-secondary">
                          {formatDate(record.researchDate)}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                              isCompleted
                                ? 'bg-accent text-primary border border-primary/30'
                                : 'bg-warning/10 text-warning border border-warning/35'
                            }`}
                          >
                            {isCompleted ? 'Concluída' : 'Em Revisão'}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex gap-1 justify-end items-center">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-primary hover:text-white hover:bg-primary rounded-full transition-all flex items-center justify-center"
                              onClick={() => void loadResearch(record.id)}
                              disabled={loadingResearchId === record.id || isDeletingId === record.id}
                              title="Editar Pesquisa"
                            >
                              {loadingResearchId === record.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Pencil className="h-4 w-4" />
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive hover:text-white hover:bg-destructive rounded-full transition-all flex items-center justify-center"
                              onClick={() => void deleteResearch(record.id)}
                              disabled={loadingResearchId === record.id || isDeletingId === record.id}
                              title="Excluir Pesquisa"
                            >
                              {isDeletingId === record.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Trash2 className="h-4 w-4" />
                              )}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </DataTablePanel>
          )}
        </div>
      ) : (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* Breadcrumb e Wizard Card Unificado */}
          <div hidden={isFirstSearchRunning} className="bg-surface-card border border-border-subtle/70 rounded-radius-xl p-6 shadow-soft space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="min-w-0">
                {/* Breadcrumb */}
                <Breadcrumb>
                  <BreadcrumbList>
                    <BreadcrumbItem>
                      <BreadcrumbLink
                        href="#"
                        onClick={(e) => {
                          e.preventDefault();
                          setViewMode('list');
                          void queryClient.invalidateQueries({ queryKey: ['price-researches'] });
                        }}
                        className="font-ui text-xs text-text-secondary hover:text-primary transition-colors"
                      >
                        Pesquisas de Preços
                      </BreadcrumbLink>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator />
                    {selectedItemBreadcrumbLabel ? (
                      <>
                        <BreadcrumbItem>
                          <BreadcrumbLink
                            href="#"
                            onClick={(e) => {
                              e.preventDefault();
                              setSelectedItemId(undefined);
                              setActiveStep(1);
                            }}
                            className="font-ui text-xs font-semibold text-text-secondary hover:text-primary transition-colors"
                          >
                            {researchBreadcrumbLabel}
                          </BreadcrumbLink>
                        </BreadcrumbItem>
                        <BreadcrumbSeparator />
                        <BreadcrumbItem>
                          <BreadcrumbLink
                            href="#"
                            onClick={(e) => {
                              e.preventDefault();
                              setSelectedItemId(undefined);
                              setItemPanelMode('curation');
                              setActiveStep(2);
                            }}
                            className="font-ui text-xs font-semibold text-text-secondary hover:text-primary transition-colors"
                          >
                            Itens
                          </BreadcrumbLink>
                        </BreadcrumbItem>
                        <BreadcrumbSeparator />
                        <BreadcrumbItem>
                          <BreadcrumbPage
                            className="inline-block max-w-[420px] truncate align-bottom font-ui text-xs font-bold text-text-primary"
                            title={selectedItemBreadcrumbLabel}
                          >
                            {selectedItemBreadcrumbLabel}
                          </BreadcrumbPage>
                        </BreadcrumbItem>
                      </>
                    ) : (
                      <BreadcrumbItem>
                        <BreadcrumbPage className="font-ui text-xs font-bold text-text-primary">
                          {researchBreadcrumbLabel}
                        </BreadcrumbPage>
                      </BreadcrumbItem>
                    )}
                  </BreadcrumbList>
                </Breadcrumb>
              </div>

              <div className="text-right shrink-0 bg-surface-subtle/30 px-3 py-1.5 rounded-lg border border-border-default/40">
                <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block">Etapa Atual</span>
                <span className="text-sm font-black text-primary">{activeStep} de 3</span>
              </div>
            </div>

            {/* Visual Stepper Wizard (4 Etapas) - Timeline Progress Style */}
            <div className="w-full py-2 border-t border-border-default/40 pt-4">
              <div className="max-w-4xl mx-auto space-y-3">
                {/* Grid of Columns for Labels */}
                <div className="grid grid-cols-3 text-center text-xs md:text-sm font-ui">
                  {[
                    { wizardNumber: 1, label: '1. Identificação', targetSteps: [1] },
                    { wizardNumber: 2, label: '2. Itens', targetSteps: [2] },
                    { wizardNumber: 3, label: '3. Relatório', targetSteps: [3] },
                  ].map((step) => {
                    const isCompleted = Math.min(...step.targetSteps) < activeStep && !step.targetSteps.includes(activeStep);
                    const isActive = step.targetSteps.includes(activeStep);

                    // Determina se pode clicar diretamente no botão
                    let isSelectable = false;
                    if (step.wizardNumber === 1) {
                      isSelectable = true;
                    } else if (step.wizardNumber === 2) {
                      isSelectable = true;
                    } else if (step.wizardNumber === 3) {
                      isSelectable = items.length > 0 && items.every(i => i.catalogCode) && items.every(i => i.searchStatus !== 'idle');
                    }

                    const handleWizardClick = () => {
                      goToStep(step.wizardNumber);
                    };

                    return (
                      <button
                        key={step.wizardNumber}
                        type="button"
                        disabled={!isSelectable}
                        onClick={handleWizardClick}
                        className={`font-sans text-xs md:text-sm font-bold transition-all px-1 truncate ${
                          isActive
                            ? 'text-primary font-extrabold text-[13px] md:text-[14px]'
                            : isCompleted
                            ? 'text-primary/80 hover:text-foreground font-semibold'
                            : 'text-muted-foreground font-semibold'
                        } ${isSelectable ? 'cursor-pointer hover:opacity-90' : 'cursor-not-allowed'}`}
                      >
                        {step.label}
                      </button>
                    );
                  })}
                </div>

                {/* Continuous Progress Bar aligned with column centers */}
                <div className="relative w-full">
                  <div className="w-full h-[6px] bg-muted/70 rounded-full overflow-hidden relative">
                    <div
                      className="absolute top-0 left-0 h-full bg-primary rounded-full transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] shadow-sm"
                      style={{
                        width: activeStep === 1 ? '16.5%' :
                               activeStep === 2 ? '50%' :
                               '100%'
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>



      {/* Email Quotation Dialog */}
      <SupplierEmailDialog
        open={isEmailDialogOpen}
        onClose={() => setIsEmailDialogOpen(false)}
        researchId={researchId ?? ''}
        objectDescription={objectDescription}
        processNumber={processNumber}
        responsibleName={responsibleName}
        items={items}
        onSent={() => void queryClient.invalidateQueries({ queryKey: ['price-researches'] })}
      />

      {/* Dialog para configuração da atualização monetária */}
      <Dialog open={isGlobalAdjustmentModalOpen} onOpenChange={setIsGlobalAdjustmentModalOpen}>
        <DialogContent className="sm:max-w-[420px] bg-surface-card border border-border-default shadow-lg p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">Atualização Monetária Global</DialogTitle>
            <DialogDescription className="text-xs text-text-muted">
              Selecione o índice oficial de inflação ou defina uma taxa de reajuste manual (IN 65/2021).
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <label htmlFor="modal-monetary-adjust-index" className="text-xs font-bold text-text-secondary">
                Índice ou Método
              </label>
              <select
                id="modal-monetary-adjust-index"
                className="h-9 w-full rounded-md border border-border-default bg-surface-card px-3 text-xs text-text-primary shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                value={tempIndex}
                onChange={(e) => {
                  setTempIndex(e.target.value as InflationIndexType | 'manual');
                }}
              >
                <option value="IPCA">IPCA (IBGE)</option>
                <option value="IGP-M">IGP-M (FGV)</option>
                <option value="INPC">INPC (IBGE)</option>
                <option value="manual">Manual (%)</option>
              </select>
            </div>

            {tempIndex === 'manual' && (
              <div className="grid gap-2 animate-in fade-in duration-200">
                <label htmlFor="modal-monetary-adjust-rate" className="text-xs font-bold text-text-secondary">
                  Taxa de Reajuste (%)
                </label>
                <Input
                  id="modal-monetary-adjust-rate"
                  type="number"
                  step="0.01"
                  placeholder="Ex: 5.5"
                  className="h-9 text-xs font-mono"
                  value={tempManualRate}
                  onChange={(e) => setTempManualRate(e.target.value)}
                />
              </div>
            )}
          </div>

          <DialogFooter className="flex gap-2 sm:justify-end">
            <Button
              variant="outline"
              type="button"
              onClick={() => {
                setIsGlobalAdjustmentModalOpen(false);
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => {
                updateGlobalAdjustment(true, tempIndex, tempManualRate);
                if (tempIndex !== 'manual') {
                  showMonetaryAdjustmentReferenceToast(tempIndex);
                }
                setIsGlobalAdjustmentModalOpen(false);
              }}
            >
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv,.pdf,application/pdf"
        className="hidden"
        onChange={(event) => void handleFile(event.target.files?.[0])}
      />
      <input
        ref={logoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(event) => {
          handleInstitutionLogoFile(event.target.files?.[0]);
          event.currentTarget.value = '';
        }}
      />

      {/* STEP 1: IDENTIFICAÇÃO & PLANILHA */}
      {activeStep === 1 && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <SectionPanel
            title="Identificação da pesquisa"
            description="Campos obrigatórios para formalização do relatório conforme a IN SEGES/ME nº 65/2021."
          >
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <div className="space-y-2 xl:col-span-2">
                <Label htmlFor="research-process">Número do Processo</Label>
                <Input id="research-process" value={processNumber} onChange={(event) => setProcessNumber(event.target.value)} placeholder="23035.000000/2026-00" />
              </div>
              <div className="space-y-2 xl:col-span-2">
                <Label htmlFor="research-date">Data da Pesquisa</Label>
                <Input id="research-date" type="date" value={researchDate} onChange={(event) => {
                  const newDate = event.target.value;
                  setResearchDate(newDate);
                  if (globalAdjustmentEnabled) {
                    setItems((currentItems) => applyGlobalAdjustmentToItems(currentItems, globalAdjustmentEnabled, globalAdjustmentIndex, globalAdjustmentManualRate, monetaryAdjustmentReferenceDate));
                  }
                }} />
              </div>
              <div className="space-y-2 xl:col-span-4">
                <Label htmlFor="research-object">Objeto da Contratação</Label>
                <Textarea id="research-object" value={objectDescription} onChange={(event) => setObjectDescription(event.target.value)} rows={3} placeholder="Descrição sucinta do objeto..." />
              </div>
              <div className="space-y-2 xl:col-span-2">
                <Label htmlFor="research-responsible">Agente Responsável</Label>
                <Input id="research-responsible" value={responsibleName} onChange={(event) => setResponsibleName(event.target.value)} />
              </div>
              <div className="space-y-2 xl:col-span-2">
                <Label>Método Estatístico</Label>
                <Select value={method} onValueChange={(value) => setMethod(value as PriceResearchMethod)}>
                  <SelectTrigger aria-label="Método de cálculo"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {METHOD_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 md:col-span-2 xl:col-span-4">
                <Label htmlFor="methodology">Justificativa da Metodologia Adotada</Label>
                <Textarea id="methodology" value={methodologyJustification} onChange={(event) => setMethodologyJustification(event.target.value)} rows={2} />
              </div>
              <div className="space-y-2 md:col-span-2 xl:col-span-4">
                <Label htmlFor="research-notes">Observações</Label>
                <Textarea
                  id="research-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={4}
                  placeholder="Descreva prazos e locais de entrega, regras de frete, garantias técnicas, marcas ou outros fatores relevantes para o relatório..."
                />
              </div>
            </div>
          </SectionPanel>

          <SectionPanel
            title="Personalização do relatório"
            description="Logotipo, identificação institucional e servidores exibidos no cabeçalho e nas exportações."
            footer={renderWizardFooter()}
          >
            <div className="grid gap-5 lg:grid-cols-[1fr_240px]">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="institution-name">Instituição</Label>
                  <Input
                    id="institution-name"
                    value={institutionName}
                    onChange={(event) => setInstitutionName(event.target.value)}
                    placeholder="Nome da instituição"
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="institution-unit">Unidade/Setor</Label>
                  <Input
                    id="institution-unit"
                    value={institutionUnit}
                    onChange={(event) => setInstitutionUnit(event.target.value)}
                    placeholder="Campus, secretaria, departamento ou setor"
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="institution-details">Dados complementares</Label>
                  <Textarea
                    id="institution-details"
                    rows={3}
                    value={institutionDetails}
                    onChange={(event) => setInstitutionDetails(event.target.value)}
                    placeholder="Endereço, telefone, CNPJ, e-mail institucional..."
                  />
                </div>
              </div>

              <div className="rounded-radius-lg border border-border-default bg-surface-subtle/40 p-4">
                <div className="flex h-28 items-center justify-center rounded-radius-md border border-dashed border-border-default bg-white p-3">
                  {institutionLogo ? (
                    <img
                      src={institutionLogo}
                      alt="Logotipo da instituição"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="font-ui text-xs font-semibold text-text-muted">Sem logotipo</span>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-3 w-full gap-2"
                  onClick={() => logoInputRef.current?.click()}
                >
                  <Upload className="h-4 w-4" />
                  Enviar logotipo
                </Button>
                {institutionLogo ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="mt-2 w-full text-destructive hover:text-destructive"
                    onClick={() => setInstitutionLogo('')}
                  >
                    Remover logotipo
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="mt-6 space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h4 className="font-ui text-sm font-bold text-text-primary">Servidores</h4>
                  <p className="font-ui text-xs text-text-muted">
                    Nome, função no processo, matrícula/SIAPE e e-mail exibidos no relatório.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-2 self-start"
                  onClick={() => setReportServers((current) => [...current, createReportServer()])}
                >
                  <Plus className="h-4 w-4" />
                  Adicionar servidor
                </Button>
              </div>

              {reportServers.length === 0 ? (
                <div className="rounded-radius-lg border border-dashed border-border-default bg-white px-4 py-5 text-center font-ui text-xs text-text-muted">
                  Nenhum servidor adicional informado.
                </div>
              ) : (
                <div className="space-y-3">
                  {reportServers.map((server, index) => (
                    <div key={server.id} className="grid gap-3 rounded-radius-lg border border-border-default bg-white p-4 lg:grid-cols-[1.2fr_1fr_0.8fr_1fr_auto]">
                      <div className="space-y-2">
                        <Label htmlFor={`server-name-${server.id}`}>Nome</Label>
                        <Input
                          id={`server-name-${server.id}`}
                          value={server.name}
                          onChange={(event) => updateReportServer(server.id, { name: event.target.value })}
                          placeholder={`Servidor ${index + 1}`}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`server-role-${server.id}`}>Função</Label>
                        <Input
                          id={`server-role-${server.id}`}
                          value={server.role}
                          onChange={(event) => updateReportServer(server.id, { role: event.target.value })}
                          placeholder="Responsável, apoio, fiscal..."
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`server-registration-${server.id}`}>Matrícula/SIAPE</Label>
                        <Input
                          id={`server-registration-${server.id}`}
                          value={server.registration}
                          onChange={(event) => updateReportServer(server.id, { registration: event.target.value })}
                          placeholder="0000000"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`server-email-${server.id}`}>E-mail</Label>
                        <Input
                          id={`server-email-${server.id}`}
                          type="email"
                          value={server.email ?? ''}
                          onChange={(event) => updateReportServer(server.id, { email: event.target.value })}
                          placeholder="nome@instituicao.gov.br"
                        />
                      </div>
                      <div className="flex items-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-10 w-10 text-destructive hover:text-destructive"
                          onClick={() => setReportServers((current) => current.filter((entry) => entry.id !== server.id))}
                          aria-label={`Remover servidor ${index + 1}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </SectionPanel>

        </div>
      )}

      {/* STEP 2: CÓDIGOS DE CATÁLOGO */}
      {/* STEP 2: ITENS + COTAÇÕES */}
      {activeStep === 2 && (
        <div className="space-y-6 animate-in fade-in duration-200">


          {items.length === 0 ? (
            <SectionPanel
              title="Arquivo de custos"
              description="Forneça a lista de itens a serem orçados em formato Excel ou PDF legível."
              footer={renderWizardFooter()}
            >
              <div className="flex flex-col gap-4">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center rounded-radius-xl border-2 border-dashed border-primary/25 bg-primary/[0.02] px-6 py-16 text-center transition-colors hover:bg-primary/[0.05]"
                >
                  <FileSpreadsheet className="h-10 w-10 text-primary animate-pulse" />
                  <span className="mt-4 font-ui text-base font-semibold text-text-primary">Clique para importar planilha ou PDF de custos</span>
                  <span className="mt-1 max-w-xl font-ui text-sm text-text-secondary">
                    Formatos XLSX, XLS, CSV ou PDF pesquisável. O arquivo deve conter colunas de descrição, quantidade, unidade e idealmente código CATMAT ou CATSER.
                  </span>
                </button>
                <div className="flex items-center justify-center gap-3 py-1">
                  <span className="h-px flex-1 bg-border-default max-w-[120px]"></span>
                  <span className="font-ui text-xs font-semibold text-text-muted">OU</span>
                  <span className="h-px flex-1 bg-border-default max-w-[120px]"></span>
                </div>
                <div className="flex justify-center gap-3 pb-2 flex-wrap">
                  <Button
                    type="button"
                    variant="outline"
                    className="gap-2"
                    onClick={createPriceResearchTemplate}
                  >
                    <FileDown className="h-4 w-4" />
                    Baixar modelo
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="gap-2"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isParsing}
                  >
                    {isParsing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    Importar arquivo
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="gap-2"
                    onClick={handleStartManualItems}
                  >
                    <Plus className="h-4 w-4 text-primary" />
                    Adicionar item manualmente
                  </Button>
                </div>
              </div>
            </SectionPanel>
          ) : (
            <>
              {searchProgress && isItemListVisible && <SearchProgressCard progress={searchProgress} />}
              {isItemListVisible && (
                <SectionPanel
                  title={isFirstSearchRunning ? 'Itens da pesquisa' : 'Cesta de Preços por Item'}
                  description={isFirstSearchRunning ? undefined : 'Selecione no mínimo 3 referências compatíveis para homologar o preço estimado.'}
                  actions={isFirstSearchRunning ? undefined : (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center rounded-lg border border-border-default bg-surface-subtle/60 p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setPriceSourceMode('local')}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold transition-colors',
                            priceSourceMode === 'local'
                              ? 'bg-surface-card text-primary shadow-xs'
                              : 'text-text-muted hover:text-text-primary',
                          )}
                        >
                          <Database className="h-3.5 w-3.5" />
                          Base Local (RN)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPriceSourceMode('live')}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold transition-colors',
                            priceSourceMode === 'live'
                              ? 'bg-surface-card text-primary shadow-xs'
                              : 'text-text-muted hover:text-text-primary',
                          )}
                        >
                          <Globe className="h-3.5 w-3.5" />
                          Compras.gov (ao vivo)
                        </button>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                        disabled={isSearching || items.length === 0}
                        onClick={() => void searchPrices(undefined, priceSourceMode)}
                      >
                        {isSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5 text-primary" />}
                        Buscar preços
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-2"
                        onClick={handleAddNewItem}
                      >
                        <Plus className="h-4 w-4 text-primary" />
                        Adicionar item manualmente
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-2 border-primary/30 text-primary hover:bg-primary/5"
                        onClick={() => setIsBatchModalOpen(true)}
                      >
                        <FileSpreadsheet className="h-4 w-4" />
                        Adicionar em lote
                      </Button>
                    </div>
                  )}
                  footer={isFirstSearchRunning ? undefined : renderWizardFooter()}
                >
                  {localBaseStatus && !isFirstSearchRunning && (
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-radius-md border border-border-default/70 bg-surface-subtle/40 px-3 py-2 text-xs text-text-secondary">
                      <div className="flex flex-wrap items-center gap-2">
                        <Database className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span>
                          <strong className="text-text-primary">Base própria (sem IA):</strong>{' '}
                          {localBaseStatus.totalItens.toLocaleString('pt-BR')} preço(s) homologado(s)
                          {localBaseStatus.ufs.length > 0 ? ` · ${localBaseStatus.ufs.join(', ')}` : ' · RN'}
                          {localBaseStatus.dataMin && localBaseStatus.dataMax
                            ? ` · ${formatDate(localBaseStatus.dataMin)} a ${formatDate(localBaseStatus.dataMax)}`
                            : ''}
                        </span>
                      </div>
                      <span className="text-[11px] text-text-muted">
                        Fonte ativa: {priceSourceMode === 'local' ? 'Base Local (instantânea)' : 'Compras.gov.br (ao vivo)'}
                      </span>
                    </div>
                  )}
                  <div className="overflow-x-auto rounded-radius-xl border border-border-default bg-surface-card">
                    <table className="w-full border-collapse text-left font-ui text-xs">
                      <thead>
                        <tr className="border-b border-border-default bg-surface-subtle text-text-muted font-bold select-none">
                          <th className="py-3 px-2 md:px-4 text-center md:w-16">Item</th>
                          <th className="py-3 px-2 md:px-4">Descrição Técnico-Comercial</th>
                          <th className="hidden py-3 px-2 md:table-cell md:px-4 md:w-40">Mapeamento</th>
                          <th className="py-3 px-2 md:px-4 text-center md:w-36">Cotações<span className="hidden md:inline"> Selecionadas</span></th>
                          <th className="py-3 px-2 md:px-4 text-right md:w-36">Preço Estimado</th>
                          <th className="py-3 px-2 md:px-4 text-center md:w-28">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-default/60">
                        {items.map((item) => {
                          const candidates = item.candidates || [];
                          const selectedCount = candidates.filter((c) => c.selected).length;
                          const isSufficient = selectedCount >= 3;
                          const missing = [
                            needsProductDescription(item) && (item.catalogType === 'service' ? 'o serviço' : 'o produto'),
                            !item.catalogCode && (item.catalogType === 'service' ? 'o CATSER' : 'o CATMAT'),
                            item.catalogClass && item.quantity <= 0 && 'a quantidade',
                          ].filter(Boolean);
                          const estimatedPrice = getEstimatedUnitPrice(item, method);
                          const currentIndex = items.findIndex((i) => i.localId === item.localId);
                          const searchStage = searchProgress?.stages[item.localId];
                          const isItemLoading =
                            Boolean(searchStage) ||
                            item.searchStatus === 'searching' ||
                            item.catalogMatchStatus === 'searching' ||
                            (isSearching && item.catalogCode && item.searchStatus !== 'success' && item.searchStatus !== 'error');

                          return (
                            <tr key={item.localId} className="hover:bg-surface-subtle/50 transition-colors">
                              <td className="py-3.5 px-2 md:px-4 text-center font-bold text-text-primary">{item.itemNumber}</td>
                              <td className="py-3.5 px-2 md:px-4 font-medium text-text-secondary leading-normal">
                                {item.description}
                                {item.catalogType === 'service' && Boolean(item.referenceUnitCost) && (
                                  <span className="block text-[11px] text-text-muted">
                                    No PCA: {item.quantity.toLocaleString('pt-BR')} × {formatCurrency(item.referenceUnitCost ?? 0)}
                                  </span>
                                )}
                                {missing.length > 0 && (
                                  <button
                                    type="button"
                                    className="mt-0.5 block text-left text-[11px] font-semibold text-warning hover:underline"
                                    onClick={() => openItemConfig(item.localId)}
                                  >
                                    Informar {missing.join(', ')}
                                  </button>
                                )}
                              </td>
                              <td className="hidden md:table-cell py-3.5 px-2 md:px-4">
                                <span className="whitespace-nowrap font-mono text-[10px] bg-surface-subtle border border-border-default px-1.5 py-0.5 rounded text-text-secondary">
                                  {item.catalogType === 'material' ? 'CATMAT' : 'CATSER'} {item.catalogCode || 'Pendente'}
                                </span>
                              </td>
                              <td className="py-3.5 px-2 md:px-4 text-center">
                                {isItemLoading ? (
                                  <div className="flex items-center justify-center gap-1.5" title="Buscando cotações...">
                                    {searchStage !== 'queued' && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary/70 shrink-0" />}
                                    <span className="text-text-secondary" data-testid="item-search-stage">{searchStage ? SEARCH_STAGE_LABELS[searchStage] : 'Buscando'}</span>
                                  </div>
                                ) : !item.catalogCode && candidates.length === 0 && priceSourceMode === 'live' ? (
                                  <button type="button" className="font-semibold text-warning hover:underline" onClick={() => openItemConfig(item.localId)}>
                                    {item.catalogType === 'service' ? 'Falta o CATSER' : 'Falta o CATMAT'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className={`font-mono font-bold hover:underline md:whitespace-nowrap ${isSufficient ? 'text-primary' : 'text-warning'}`}
                                    onClick={() => openItemCuration(item.localId)}
                                  >
                                    {selectedCount} {selectedCount === 1 ? 'cotação' : 'cotações'}
                                  </button>
                                )}
                              </td>
                              <td className="py-3.5 px-2 md:px-4 text-right whitespace-nowrap font-mono font-bold text-text-primary">
                                {isItemLoading ? (
                                  <div className="flex items-center justify-end gap-1.5" title="Calculando preço estimado...">
                                    <Skeleton className="h-4 w-14 md:w-20 bg-muted/70" data-testid="item-price-skeleton" />
                                  </div>
                                ) : estimatedPrice > 0 ? (
                                  `R$ ${estimatedPrice.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                ) : (
                                  <span className="text-text-muted font-normal italic">Pendente</span>
                                )}
                              </td>
                              <td className="py-3.5 px-2 md:px-4 text-center">
                                <div className="flex gap-1 justify-center items-center">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => openItemConfig(item.localId)}
                                    title="Configurar item (descrição, CATMAT/CATSER, quantidade)"
                                    aria-label="Configurar item"
                                    className="h-8 w-8 text-primary hover:text-white hover:bg-primary rounded-full transition-all"
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => openItemCuration(item.localId)}
                                    title="Ver e curar cotações deste item"
                                    aria-label="Ver cotações"
                                    className="h-8 w-8 text-muted-foreground hover:text-white hover:bg-primary rounded-full transition-all"
                                  >
                                    <ShoppingBag className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    title="Remover Item"
                                    aria-label="Remover Item"
                                    onClick={() => deleteItem(item.localId)}
                                    className="h-8 w-8 text-destructive hover:text-white hover:bg-destructive rounded-full transition-all"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </SectionPanel>
              )}

              {/* Modal de Configuração do Item */}
              {selectedItemId && selectedItem && itemPanelMode === 'config' && (
                <ModalOverlay>
                  <div className="relative w-full max-w-4xl bg-surface-card border border-border-default rounded-radius-xl shadow-xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[90dvh]">
                    {/* Modal Header */}
                    <div className="px-6 py-4 border-b border-border-default flex items-center justify-between bg-surface-subtle/50">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-foreground">
                          Configuração do Item {selectedItem.itemNumber}
                        </h3>
                        <p className="text-[11px] text-text-muted mt-0.5 truncate max-w-[600px]">
                          {selectedItem.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Fechar"
                        className="h-10 w-10 shrink-0 rounded-full p-0 flex items-center justify-center text-text-secondary hover:bg-muted hover:text-text-primary"
                        onClick={() => setSelectedItemId(undefined)}
                      >
                        ✕
                      </button>
                    </div>

                    {/* Modal Body */}
                    <div className="flex-1 overflow-auto p-6 space-y-4">
                      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-2 md:col-span-2 lg:col-span-3">
                          <Label htmlFor="item-description-config">Descrição Técnico-Comercial do Item</Label>
                          <Textarea
                            id="item-description-config"
                            value={selectedItem.description}
                            onChange={(event) => updateItem(selectedItem.localId, {
                              description: event.target.value,
                              catalogMatchStatus: 'idle',
                              catalogSuggestions: [],
                              catalogMatchError: undefined,
                            })}
                            rows={3}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Tipo de Catálogo</Label>
                          <Select value={selectedItem.catalogType} onValueChange={(value) => updateItem(selectedItem.localId, {
                            catalogType: value as PriceResearchItem['catalogType'],
                            catalogCode: '',
                            catalogMatchStatus: 'idle',
                            catalogSuggestions: [],
                            catalogMatchError: undefined,
                            candidates: [],
                            searchStatus: 'idle',
                          })}>
                            <SelectTrigger aria-label="Tipo de catálogo"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="material">CATMAT (Materiais)</SelectItem>
                              <SelectItem value="service">CATSER (Serviços)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label>Código do Item</Label>
                          <div className="flex gap-2">
                            <Input
                              value={selectedItem.catalogCode}
                              onChange={(event) => updateItem(selectedItem.localId, {
                                catalogCode: event.target.value.replace(/\D/g, ''),
                                candidates: [],
                                searchStatus: 'idle',
                              })}
                              placeholder="Ex: 606523"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              aria-label="Sugerir código"
                              title="Sugerir códigos similares"
                              onClick={() => void suggestCatalogForItems([selectedItem])}
                              disabled={selectedItem.catalogMatchStatus === 'searching'}
                            >
                              {selectedItem.catalogMatchStatus === 'searching'
                                ? <Loader2 className="h-4 w-4 animate-spin text-primary" />
                                : <Sparkles className="h-4 w-4 text-primary" />}
                            </Button>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label>Quantidade</Label>
                          <Input type="number" min="0" step="any" value={selectedItem.quantity} onChange={(event) => updateItem(selectedItem.localId, { quantity: Number(event.target.value) })} />
                        </div>
                        <div className="space-y-2">
                          <Label>Unidade de Fornecimento</Label>
                          <Select
                            value={selectedItem.unit}
                            onValueChange={(value) => updateItem(selectedItem.localId, {
                              unit: value,
                              // O conteúdo achado valia para a embalagem anterior.
                              ...(selectedItem.packagingOptions && { targetCapacity: null, targetMeasureUnit: null, packagingOptions: undefined }),
                            })}
                          >
                            <SelectTrigger aria-label="Unidade de fornecimento">
                              <SelectValue placeholder="Selecione a unidade" />
                            </SelectTrigger>
                            <SelectContent>
                              {selectedItem.unit && !UNIT_OPTIONS.some((opt) => opt.value === selectedItem.unit) && (
                                <SelectItem value={selectedItem.unit}>
                                  {selectedItem.unit} (Personalizado)
                                </SelectItem>
                              )}
                              {UNIT_OPTIONS.map((opt) => (
                                <SelectItem key={opt.value} value={opt.value}>
                                  {opt.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label>Capacidade Comparável</Label>
                          <Input type="number" min="0" step="any" value={selectedItem.targetCapacity ?? ''} onChange={(event) => updateItem(selectedItem.localId, { targetCapacity: event.target.value ? Number(event.target.value) : null })} placeholder="Ex: 500" />
                        </div>
                        <div className="space-y-2">
                          <Label>Medida Comparável</Label>
                          <Input value={selectedItem.targetMeasureUnit ?? ''} onChange={(event) => updateItem(selectedItem.localId, { targetMeasureUnit: event.target.value.toUpperCase() || null })} placeholder="G, KG, ML, L, UN..." />
                        </div>
                      </div>

                      {selectedItem.catalogMatchStatus === 'searching' && (
                        <div className="mt-4 flex items-center gap-2 rounded-radius-md border border-primary/20 bg-primary/5 p-4 font-ui text-sm text-foreground">
                          <Loader2 className="h-4 w-4 animate-spin text-primary" />
                          Pesquisando correspondências no catálogo de referência de IA...
                        </div>
                      )}

                      {selectedItem.catalogSuggestions && selectedItem.catalogSuggestions.length > 0 && (
                        <div className="mt-4 space-y-3 rounded-radius-lg border border-primary/20 bg-primary/[0.04] p-4">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <h4 className="font-ui text-sm font-semibold text-foreground">Códigos Semelhantes Identificados no Catálogo</h4>
                              <p className="font-ui text-xs text-primary">Selecione uma das opções para usá-la como filtro da consulta.</p>
                            </div>
                            <span className="font-ui text-xs font-medium text-text-muted shrink-0">
                              {Math.min(visibleSuggestionsLimit, selectedItem.catalogSuggestions.length)} de {selectedItem.catalogSuggestions.length}
                            </span>
                          </div>
                          <div
                            className="max-h-[380px] overflow-y-auto rounded-md border border-border-default bg-surface-card divide-y divide-border-default shadow-sm"
                            onScroll={handleSuggestionsScroll}
                          >
                            {selectedItem.catalogSuggestions.slice(0, visibleSuggestionsLimit).map((suggestion) => {
                              const isActive = selectedItem.catalogCode === suggestion.code;
                              return (
                                <div
                                  key={suggestion.code}
                                  className={cn(
                                    "flex items-center justify-between p-3 gap-3 transition-colors hover:bg-muted",
                                    isActive && "bg-accent hover:bg-accent"
                                  )}
                                >
                                  <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-2.5">
                                    <Badge variant="outline" className="font-mono text-xs shrink-0">
                                      {suggestion.code}
                                    </Badge>
                                    <div className="w-full min-w-0 font-ui text-xs leading-relaxed [overflow-wrap:anywhere] sm:flex-1">
                                      <p className="font-semibold text-text-primary">{suggestion.description}</p>
                                      {suggestion.aiReason && (
                                        <p className="text-primary"><strong>Mais provável:</strong> {suggestion.aiReason}</p>
                                      )}
                                    </div>
                                  </div>

                                  {selectedItem.catalogClass && selectedItem.catalogCode && !items.some((item) => item.catalogCode === suggestion.code) && (
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="outline"
                                      className="h-8 w-8 shrink-0"
                                      aria-label="Adicionar como outro item"
                                      title="Adicionar como outro item"
                                      onClick={() => addSuggestionAsItem(selectedItem, suggestion)}
                                    >
                                      <Plus className="h-4 w-4" />
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant={isActive ? 'default' : 'outline'}
                                    className={cn(
                                      "h-8 w-8 shrink-0 rounded-md transition-all",
                                      isActive
                                        ? "bg-primary hover:bg-primary/90 text-primary-foreground border-primary shadow-sm"
                                        : "hover:bg-primary/10 hover:text-primary hover:border-primary/40"
                                    )}
                                    aria-label={isActive ? "Código ativo" : "Usar este código"}
                                    title={isActive ? "Código ativo" : "Usar este código"}
                                    onClick={() => applySuggestion(selectedItem, suggestion)}
                                  >
                                    {isActive ? <Check className="h-4 w-4 stroke-[2.5]" /> : <Check className="h-4 w-4" />}
                                  </Button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {selectedItem.catalogMatchError && (
                        <div className="mt-4 rounded-radius-md border border-warning/35 bg-warning/10 p-3.5 font-ui text-xs text-warning leading-normal">
                          {selectedItem.catalogMatchError}
                        </div>
                      )}

                      {selectedItem.searchError && (
                        <div className="mt-4 rounded-radius-md border border-destructive/20 bg-destructive/5 p-3.5 font-ui text-xs text-destructive">
                          {selectedItem.searchError}
                        </div>
                      )}
                    </div>

                    {/* Modal Footer */}
                    <div className="px-6 py-3.5 border-t border-border-default bg-surface-subtle/50 flex justify-between items-center gap-3">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-text-muted font-medium">Item {selectedItem.itemNumber} de {items.length}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          onClick={handlePrevItem}
                          disabled={currentIndex === 0}
                          title="Item anterior"
                          className="h-8 w-8 shrink-0"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          onClick={handleNextItem}
                          disabled={currentIndex === items.length - 1}
                          title="Próximo item"
                          className="h-8 w-8 shrink-0"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </div>

                      <Button
                        type="button"
                        className="bg-primary hover:bg-primary/90 text-white text-xs font-semibold h-9 px-4 rounded-lg shadow-sm"
                        onClick={() => {
                          if (validateCurrentItem()) setSelectedItemId(undefined);
                        }}
                      >
                        Confirmar
                      </Button>
                    </div>
                  </div>
                </ModalOverlay>
              )}
            </>
          )}

        </div>
      )}

      {/* Modal Adicionar em Lote */}
      {isBatchModalOpen && (
        <ModalOverlay>
          <div className="relative w-full max-w-lg bg-surface-card border border-border-default rounded-radius-xl shadow-xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-border-default flex items-center justify-between bg-surface-subtle/50">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-foreground">
                  Adicionar Itens em Lote
                </h3>
                <p className="text-[11px] text-text-muted mt-0.5">
                  Importe a planilha de custos ou atualize o lote de itens atual.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar"
                className="h-10 w-10 shrink-0 rounded-full p-0 flex items-center justify-center text-text-secondary hover:bg-muted hover:text-text-primary"
                onClick={() => setIsBatchModalOpen(false)}
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-6">
              <div className="rounded-radius-lg border border-primary/20 bg-primary/[0.02] p-6 flex flex-col items-center justify-center gap-4 text-center">
                <div className="p-3.5 bg-primary/10 rounded-full text-primary">
                  <FileSpreadsheet className="h-7 w-7 animate-pulse" />
                </div>
                <div>
                  <h4 className="font-ui text-sm font-bold text-text-primary">Planilha de Itens Carregada</h4>
                  <p className="font-ui text-xs text-text-secondary mt-1">
                    Arquivo: <span className="font-semibold">{sourceFile || 'Inserido manualmente'}</span>
                  </p>
                  <p className="font-ui text-xs text-text-secondary mt-0.5">
                    Total: <span className="font-semibold">{items.length} itens</span>
                  </p>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 border-t border-border-default bg-surface-subtle/50 flex justify-end items-center gap-3">
              <Button
                type="button"
                variant="outline"
                className="gap-2 text-xs h-9"
                onClick={createPriceResearchTemplate}
              >
                <FileDown className="h-4 w-4" />
                Baixar modelo
              </Button>
              <Button
                type="button"
                className="gap-2 bg-primary hover:bg-primary/90 text-white text-xs font-semibold h-9 px-4 rounded-lg shadow-sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={isParsing}
              >
                {isParsing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Substituir planilha
              </Button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* STEP 2 CURATION: curadoria panel (inline, shows when selectedItemId is set and mode is curation) */}
      {activeStep === 2 && selectedItemId && itemPanelMode === 'curation' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {!selectedItemId ? (
            <SectionPanel
              title="Cesta de Preços por Item"
              description="Selecione no mínimo 3 referências compatíveis para homologar o preço estimado."
            >
              <div className="overflow-x-auto rounded-radius-xl border border-border-default bg-surface-card">
                <table className="w-full border-collapse text-left font-ui text-xs">
                  <thead>
                    <tr className="border-b border-border-default bg-surface-subtle text-text-muted font-bold">
                      <th className="py-3 px-4 text-center w-16">Item</th>
                      <th className="py-3 px-4">Descrição Técnico-Comercial</th>
                      <th className="py-3 px-4 w-40">Código do Catálogo</th>
                      <th className="py-3 px-4 text-center w-36">Cotações Selecionadas</th>
                      <th className="py-3 px-4 text-right w-36">Preço Estimado</th>
                      <th className="py-3 px-4 text-center w-32">Status</th>
                      <th className="py-3 px-4 text-center w-36">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-default/60">
                    {items.map((item) => {
                      const selectedCandidates = item.candidates.filter(c => c.selected);
                      const selectedCount = selectedCandidates.length;
                      const isSufficient = selectedCount >= 3;

                      const estimatedPrice = getEstimatedUnitPrice(item, method);
                      const isItemLoading =
                        item.searchStatus === 'searching' ||
                        item.catalogMatchStatus === 'searching' ||
                        (isSearching && item.catalogCode && item.searchStatus !== 'success' && item.searchStatus !== 'error');

                      return (
                        <tr key={item.localId} className="hover:bg-surface-subtle/50 transition-colors">
                          <td className="py-3.5 px-4 text-center font-bold text-text-primary">{item.itemNumber}</td>
                          <td className="py-3.5 px-4 font-medium text-text-secondary leading-normal">{item.description}</td>
                          <td className="py-3.5 px-4">
                            <span className="font-mono text-[10px] bg-surface-subtle border border-border-default px-1.5 py-0.5 rounded text-text-secondary">
                              {item.catalogType === 'material' ? 'CATMAT' : 'CATSER'} {item.catalogCode}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            {isItemLoading ? (
                              <div className="flex items-center justify-center gap-1.5" title="Buscando cotações...">
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary/70 shrink-0" />
                                <Skeleton className="h-4 w-16 bg-muted/70" data-testid="item-quotes-skeleton" />
                              </div>
                            ) : (
                              <span className={`font-mono font-bold ${isSufficient ? 'text-primary' : 'text-warning'}`}>
                                {selectedCount} cotações
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-text-primary">
                            {isItemLoading ? (
                              <div className="flex items-center justify-end gap-1.5" title="Calculando preço estimado...">
                                <Skeleton className="h-4 w-20 bg-muted/70" data-testid="item-price-skeleton" />
                              </div>
                            ) : estimatedPrice > 0 ? (
                              `R$ ${estimatedPrice.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                            ) : (
                              <span className="text-text-muted font-normal italic">Pendente</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            {isItemLoading ? (
                              <Badge className="border-info/30 bg-info/10 text-info text-[10px] hover:bg-info/10 animate-pulse">
                                Carregando...
                              </Badge>
                            ) : isSufficient ? (
                              <Badge className="border-primary/25 bg-primary/5 text-primary text-[10px] hover:bg-primary/5">Pronto</Badge>
                            ) : (
                              <Badge className="border-warning/35 bg-warning/10 text-warning text-[10px] hover:bg-warning/15">Incompleto</Badge>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <div className="flex gap-1 justify-center items-center">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => openItemCuration(item.localId)}
                                title="Editar Cotações"
                                aria-label="Editar Cotações"
                                className="h-8 w-8 text-primary hover:text-white hover:bg-primary rounded-full transition-all"
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                title="Remover Item"
                                aria-label="Remover Item"
                                onClick={() => deleteItem(item.localId)}
                                className="h-8 w-8 text-destructive hover:text-white hover:bg-destructive rounded-full transition-all"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </SectionPanel>
          ) : (
            <div className="space-y-6">
              {selectedItem ? (
                <>
                  {isSearching && (
                    <div
                      role="status"
                      aria-live="polite"
                      aria-busy="true"
                      className="flex items-center gap-3 rounded-radius-lg border border-primary/20 bg-primary/[0.04] px-4 py-3 text-primary"
                    >
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      <p className="font-ui text-sm font-semibold">Buscando cotações oficiais...</p>
                    </div>
                  )}
                  <TooltipProvider delayDuration={120}>
                    <section
                      aria-busy={isSearching}
                      className="rounded-radius-xl border border-border-default bg-surface-card p-4 shadow-soft"
                    >
                      <div className="grid gap-5 xl:grid-cols-12 xl:items-stretch">
                        <div className="min-w-0 xl:col-span-9">
                          <div className="mb-4 flex items-center gap-2">
                            <h4 className="font-ui text-sm font-bold text-text-primary">Métodos de cálculo</h4>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  className="inline-flex h-5 w-5 items-center justify-center rounded-full text-primary transition-colors hover:bg-primary/[0.08]"
                                  aria-label="Informações sobre os métodos de cálculo"
                                >
                                  <Info className="h-4 w-4" />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-xs text-xs leading-relaxed">
                                Escolha o método que será usado como preço estimado do item. Os demais indicadores ficam disponíveis para conferência da amostra.
                              </TooltipContent>
                            </Tooltip>
                          </div>

                          <div role="radiogroup" aria-label="Métodos de cálculo" className="grid gap-4 md:grid-cols-3">
                            {METHOD_OPTIONS.map((option) => {
                              const value = option.value === 'minimum'
                                ? selectedStatistics?.minimum ?? 0
                                : option.value === 'mean'
                                  ? selectedStatistics?.mean ?? 0
                                  : selectedStatistics?.median ?? 0;
                              const isSelected = method === option.value;

                              return (
                                <label
                                  key={option.value}
                                  className={`group flex min-h-[82px] cursor-pointer flex-col justify-between rounded-radius-lg border p-3 transition-colors ${
                                    isSelected
                                      ? 'border-primary/30 bg-primary/[0.04]'
                                      : 'border-transparent hover:border-border-default hover:bg-surface-subtle/60'
                                  }`}
                                >
                                  <span className="flex items-center gap-2 font-ui text-sm text-text-secondary">
                                    <input
                                      type="radio"
                                      name={`price-method-${selectedItem.localId}`}
                                      value={option.value}
                                      checked={isSelected}
                                      disabled={isSearching}
                                      onChange={() => setMethod(option.value)}
                                      className="h-4 w-4 accent-primary"
                                    />
                                    <span className={isSelected ? 'font-bold text-primary' : 'font-medium'}>{option.label}</span>
                                  </span>
                                  <span className={`mt-2 block font-mono text-lg leading-none ${isSelected ? 'font-black text-primary' : 'font-bold text-text-primary'}`}>
                                    {isSearching ? <Skeleton className="h-5 w-24" data-testid="curation-metric-skeleton" /> : formatCurrency(value)}
                                  </span>
                                  {isSelected ? (
                                    <span className="mt-1 block font-ui text-[10px] font-semibold text-text-muted">preço estimado atual</span>
                                  ) : null}
                                </label>
                              );
                            })}
                          </div>
                        </div>

                        <div className="min-w-0 xl:col-span-3 flex flex-col">
                          <div className="mb-4 flex items-center gap-2">
                            <h4 className="font-ui text-sm font-bold text-text-primary">Dispersão da amostra</h4>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  className="inline-flex h-5 w-5 items-center justify-center rounded-full text-primary transition-colors hover:bg-primary/[0.08]"
                                  aria-label="Informações sobre dispersão da amostra"
                                >
                                  <Info className="h-4 w-4" />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-xs text-xs leading-relaxed">
                                Indicadores de dispersão ajudam a identificar valores extremos e necessidade de justificativa técnica.
                              </TooltipContent>
                            </Tooltip>
                          </div>

                          <aside
                            className={`flex flex-1 flex-col justify-between rounded-radius-lg border p-3 ${
                              selectedHasHighDispersion
                                ? 'border-destructive/30 bg-destructive/10 text-destructive'
                                : 'border-border-default bg-surface-subtle/40 text-text-secondary'
                            }`}
                          >
                            <dl className="space-y-1.5 font-ui text-xs my-auto">
                              <div className="flex items-center justify-between gap-3">
                                <dt>Coeficiente de variação</dt>
                                <dd className="font-mono font-bold">{isSearching ? <Skeleton className="h-4 w-14" /> : `${selectedCoefficientOfVariation.toFixed(2)}%`}</dd>
                              </div>
                              <div className="flex items-center justify-between gap-3">
                                <dt>Desvio padrão</dt>
                                <dd className="font-mono font-bold">{isSearching ? <Skeleton className="h-4 w-16" /> : formatCurrency(selectedStatistics?.standardDeviation ?? 0)}</dd>
                              </div>
                              <div className="flex items-center justify-between gap-3">
                                <dt>Maior preço</dt>
                                <dd className="font-mono font-bold">{isSearching ? <Skeleton className="h-4 w-16" /> : formatCurrency(selectedStatistics?.maximum ?? 0)}</dd>
                              </div>
                            </dl>
                          </aside>
                        </div>
                      </div>

                      <div className="mt-4 grid gap-2 border-t border-border-default/70 pt-3 sm:grid-cols-2 xl:grid-cols-4">
                        {[
                          ['Amostra', `${selectedStatistics?.count ?? 0} cotação(ões)`],
                          ['Média ponderada', formatCurrency(selectedStatistics?.weightedMean ?? 0)],
                          ['Média saneada', formatCurrency(selectedStatistics?.sanitizedMean ?? 0)],
                          ['Preços excluídos', String(selectedStatistics?.excludedCount ?? 0)],
                        ].map(([label, value]) => (
                          <div key={label} className="flex items-center justify-between gap-3 rounded-radius-sm bg-surface-subtle/50 px-3 py-2">
                            <span className="font-ui text-[10px] font-black uppercase tracking-wider text-text-muted">{label}</span>
                            <span className="min-w-0 truncate text-right font-mono text-xs font-bold text-text-primary">
                              {isSearching ? <Skeleton className="h-4 w-20" /> : value}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="mt-4 flex justify-end items-center gap-2">
                        <div className="flex items-center space-x-2">
                          <Checkbox
                            id="global-monetary-adjust-enable"
                            checked={globalAdjustmentEnabled}
                            disabled={isSearching}
                            onCheckedChange={(checked) => {
                              const enabled = checked === true;
                              if (enabled) {
                                setTempIndex(globalAdjustmentIndex);
                                setTempManualRate(globalAdjustmentManualRate);
                                setIsGlobalAdjustmentModalOpen(true);
                              } else {
                                updateGlobalAdjustment(false, globalAdjustmentIndex, globalAdjustmentManualRate);
                              }
                            }}
                          />
                          <label
                            htmlFor="global-monetary-adjust-enable"
                            className="text-xs font-semibold text-text-primary cursor-pointer select-none"
                          >
                            Ativar atualização monetária global (IN 65/2021)
                          </label>
                          {globalAdjustmentEnabled && (
                            <button
                              type="button"
                              disabled={isSearching}
                              className="text-xs text-primary hover:underline font-bold"
                              onClick={() => {
                                setTempIndex(globalAdjustmentIndex);
                                setTempManualRate(globalAdjustmentManualRate);
                                setIsGlobalAdjustmentModalOpen(true);
                              }}
                            >
                              (Configurar)
                            </button>
                          )}
                        </div>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-primary transition-colors hover:bg-primary/[0.08]"
                              aria-label="Informações sobre a atualização monetária"
                            >
                              <Info className="h-3.5 w-3.5" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-xs text-xs leading-relaxed">
                            Permite atualizar preços de contratações anteriores com base em índices oficiais de inflação ou reajuste manual, aplicando-se a todos os itens da pesquisa.
                          </TooltipContent>
                        </Tooltip>
                      </div>
                      </section>
                    </TooltipProvider>



                  {/* Container de Card Tab Integrado */}
                  <div className="relative">
                    {/* Tabs de Navegação - Layout Folder Tab */}
                    <div className="flex items-end justify-between px-0 relative -mb-[1px] z-10 w-full gap-4 flex-wrap sm:flex-nowrap">
                      <div className="flex space-x-1 overflow-x-auto">
                        <button
                          type="button"
                          className={`px-5 py-2.5 text-xs font-bold font-ui transition-all duration-200 border rounded-t-radius-lg whitespace-nowrap ${
                            curadoriaTab === 'basket'
                              ? 'bg-surface-card border-border-default/80 border-b-surface-card text-primary shadow-sm relative z-20 pb-[11px]'
                              : 'bg-surface-subtle/30 text-text-muted hover:text-text-primary hover:bg-surface-subtle/60 border-transparent border-b-border-default/80 cursor-pointer relative z-10 pb-2.5'
                          }`}
                          onClick={() => setCuradoriaTab('basket')}
                        >
                          PNCP ({selectedItem.candidates.filter(isOfficialCandidate).length})
                        </button>
                        <button
                          type="button"
                          className={`px-5 py-2.5 text-xs font-bold font-ui transition-all duration-200 border rounded-t-radius-lg whitespace-nowrap ${
                            curadoriaTab === 'market'
                              ? 'bg-surface-card border-border-default/80 border-b-surface-card text-primary shadow-sm relative z-20 pb-[11px]'
                              : 'bg-surface-subtle/30 text-text-muted hover:text-text-primary hover:bg-surface-subtle/60 border-transparent border-b-border-default/80 cursor-pointer relative z-10 pb-2.5'
                          }`}
                          onClick={() => setCuradoriaTab('market')}
                        >
                          Pesquisa de Mercado (Internet)
                        </button>
                        <button
                          type="button"
                          className={`px-5 py-2.5 text-xs font-bold font-ui transition-all duration-200 border rounded-t-radius-lg whitespace-nowrap ${
                            curadoriaTab === 'local'
                              ? 'bg-surface-card border-border-default/80 border-b-surface-card text-primary shadow-sm relative z-20 pb-[11px]'
                              : 'bg-surface-subtle/30 text-text-muted hover:text-text-primary hover:bg-surface-subtle/60 border-transparent border-b-border-default/80 cursor-pointer relative z-10 pb-2.5'
                          }`}
                          onClick={() => setCuradoriaTab('local')}
                        >
                          Fornecedores Locais
                        </button>
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-2 h-9 text-xs shrink-0 mb-1 border-primary/30 text-primary hover:bg-primary/5"
                        onClick={() => void exportPriceResearchWorkbook(reportData, reportAuthenticationOptions)}
                        disabled={isSearching}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Exportar XLSX
                      </Button>
                    </div>

                    {/* Card Principal de Conteúdo */}
                    <div className={`border border-border-default/80 bg-surface-card rounded-b-radius-xl rounded-tr-radius-xl shadow-soft p-6 relative z-0 ${
                      curadoriaTab === 'basket' ? 'rounded-tl-none' : 'rounded-tl-radius-xl'
                    }`}>
                      {/* Conteúdo da Aba PNCP */}
                      {curadoriaTab === 'basket' && (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-radius-md border border-border-default/70 bg-surface-subtle/40 px-3 py-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2 text-text-secondary">
                              <Database className="h-3.5 w-3.5 text-primary shrink-0" />
                              <span>
                                Fonte: <strong className="text-text-primary">{priceSourceMode === 'local' ? 'Base Local (RN · sem IA)' : 'Compras.gov.br (ao vivo)'}</strong>
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant={priceSourceMode === 'local' ? 'secondary' : 'outline'}
                                className="h-7 gap-1.5 text-[11px]"
                                disabled={isSearching}
                                onClick={() => {
                                  setPriceSourceMode('local');
                                  if (selectedItem) void searchPrices([selectedItem], 'local');
                                }}
                              >
                                <Database className="h-3 w-3" />
                                Consultar Base Local
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={priceSourceMode === 'live' ? 'secondary' : 'outline'}
                                className="h-7 gap-1.5 text-[11px]"
                                disabled={isSearching}
                                onClick={() => {
                                  setPriceSourceMode('live');
                                  if (selectedItem) void searchPrices([selectedItem], 'live');
                                }}
                              >
                                <Globe className="h-3 w-3" />
                                Complementar ao vivo
                              </Button>
                            </div>
                          </div>
                          <div className="rounded-radius-lg border border-border-default/80 bg-surface-card/70 px-3 py-2 shadow-subtle">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <Button
                                  type="button"
                                  variant={showOfficialFilters ? 'secondary' : 'outline'}
                                  size="sm"
                                  className="h-8 gap-1.5 text-xs"
                                  aria-expanded={showOfficialFilters}
                                  aria-controls="official-filters-panel"
                                  onClick={() => setShowOfficialFilters((current) => !current)}
                                >
                                  <Menu className="h-3.5 w-3.5" />
                                  Filtros
                                  {hasActiveSearchFilters && (
                                    <Badge variant="secondary" className="ml-0.5 h-5 px-1.5 text-[10px]">
                                      {activeSearchFilterEntries.length}
                                    </Badge>
                                  )}
                                </Button>
                                <span className="font-ui text-xs font-semibold text-text-muted">
                                  {officialPriceCount} {officialPriceCount === 1 ? 'preço do item' : 'preços do item'}
                                  {hasActiveSearchFilters ? ` · filtro mostra ${filteredOfficialCandidates.length} de ${selectedOfficialCandidates.length}` : ''}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                {activeSearchFilterEntries.slice(0, showOfficialFilters ? activeSearchFilterEntries.length : 4).map((entry) => (
                                  <Badge key={entry.key} variant="outline" className="gap-1 bg-white/80 text-[10px]">
                                    {entry.label}: {entry.display}
                                    <button type="button" className="ml-1 rounded-full hover:text-destructive" aria-label={`Remover filtro ${entry.label}`} onClick={() => updateSearchFilter(entry.key, EMPTY_SEARCH_FILTERS[entry.key] as never)}><X className="h-3 w-3" /></button>
                                  </Badge>
                                ))}
                                {!showOfficialFilters && activeSearchFilterEntries.length > 4 && (
                                  <Badge variant="outline" className="bg-white/80 text-[10px]">
                                    +{activeSearchFilterEntries.length - 4}
                                  </Badge>
                                )}
                                {hasActiveSearchFilters && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 gap-1.5 border-warning/35 bg-warning/10 text-xs text-warning hover:bg-warning/15"
                                    onClick={() => setFilterSelectionDraft({ reason: '' })}
                                    disabled={selectedOfficialCandidatesOutsideFilters.length === 0 || isSearching}
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    Aplicar filtros à seleção
                                  </Button>
                                )}
                                <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" onClick={clearSearchFilters} disabled={!hasActiveSearchFilters || isSearching}>
                                  <X className="h-3.5 w-3.5" />
                                  Limpar
                                </Button>
                              </div>
                            </div>
                            {selectedOfficialCandidatesOutsideFilters.length > 0 && (
                              <div className="mt-2 flex items-center gap-2 rounded-radius-md border border-warning/35 bg-warning/10 px-3 py-2 font-ui text-xs font-semibold text-warning">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                {selectedOfficialCandidatesOutsideFilters.length} referência(s) selecionada(s) fora do filtro ainda entram no relatório. Use “Aplicar filtros à seleção” para desmarcá-las com justificativa.
                              </div>
                            )}
                          </div>

                          {showOfficialFilters && (
                            <div id="official-filters-panel">
                              <FilterPanel
                                title="Filtros da cesta oficial"
                                contentClassName="space-y-4"
                                actions={(
                                  <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setShowOfficialFilters(false)}>
                                    <ChevronDown className="h-3.5 w-3.5 rotate-180" />
                                    Recolher
                                  </Button>
                                )}
                              >
                                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                                  <div className="space-y-1.5"><Label htmlFor="official-filter-description" className="text-xs">Descrição</Label><Input id="official-filter-description" value={searchFilters.description ?? ''} onChange={(event) => updateSearchFilter('description', event.target.value)} placeholder="Descrição, objeto ou fornecedor" className="h-9 text-xs" /></div>
                                  <div className="space-y-1.5"><Label htmlFor="official-filter-code" className="text-xs">CATMAT/CATSER</Label><Input id="official-filter-code" value={searchFilters.catalogCode ?? ''} onChange={(event) => updateSearchFilter('catalogCode', event.target.value)} placeholder="Código do catálogo" className="h-9 text-xs font-mono" inputMode="numeric" /></div>
                                  <div className="space-y-1.5"><Label htmlFor="official-filter-start" className="text-xs">Prazo inicial</Label><Input id="official-filter-start" type="date" value={searchFilters.startDate ?? ''} onChange={(event) => updateSearchFilter('startDate', event.target.value)} className="h-9 text-xs" /></div>
                                  <div className="space-y-1.5"><Label htmlFor="official-filter-end" className="text-xs">Prazo final</Label><Input id="official-filter-end" type="date" value={searchFilters.endDate ?? ''} onChange={(event) => updateSearchFilter('endDate', event.target.value)} className="h-9 text-xs" /></div>
                                  <div className="space-y-1.5"><Label htmlFor="official-filter-purchase" className="text-xs">Pregão/compra</Label><Input id="official-filter-purchase" value={searchFilters.purchaseNumber ?? ''} onChange={(event) => updateSearchFilter('purchaseNumber', event.target.value)} placeholder="Ex.: 12/2026" className="h-9 text-xs" /></div>
                                  <div className="space-y-1.5"><Label htmlFor="official-filter-uasg" className="text-xs">Órgão (UASG)</Label><Input id="official-filter-uasg" value={searchFilters.uasg ?? ''} onChange={(event) => updateSearchFilter('uasg', event.target.value)} placeholder="158366" className="h-9 text-xs font-mono" inputMode="numeric" maxLength={6} /></div>
                                  <div className="space-y-1.5"><Label htmlFor="official-filter-supplier" className="text-xs">CNPJ/CPF</Label><Input id="official-filter-supplier" value={searchFilters.supplierDocument ?? ''} onChange={(event) => updateSearchFilter('supplierDocument', event.target.value)} placeholder="Fornecedor" className="h-9 text-xs font-mono" inputMode="numeric" /></div>
                                  <div className="space-y-1.5"><Label htmlFor="official-filter-brand" className="text-xs">Marca</Label><Input id="official-filter-brand" value={searchFilters.brand ?? ''} onChange={(event) => updateSearchFilter('brand', event.target.value)} placeholder="Marca informada" className="h-9 text-xs" /></div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setShowAdvancedFilters((current) => !current)}><ChevronDown className={`h-3.5 w-3.5 transition-transform ${showAdvancedFilters ? 'rotate-180' : ''}`} />Avançados</Button>
                                </div>

                                {showAdvancedFilters && (
                                  <div className="grid gap-3 border-t border-border-default/70 pt-4 md:grid-cols-2 xl:grid-cols-4">
                                    <div className="space-y-1.5"><Label htmlFor="official-filter-agency" className="text-xs">Nome do órgão</Label><Input id="official-filter-agency" value={searchFilters.agencyName ?? ''} onChange={(event) => updateSearchFilter('agencyName', event.target.value)} placeholder="Nome da UASG/órgão" className="h-9 text-xs" /></div>
                                    <div className="grid grid-cols-2 gap-2"><div className="space-y-1.5"><Label htmlFor="official-filter-qtd-min" className="text-xs">Qtd. mínima</Label><Input id="official-filter-qtd-min" type="number" min="0" value={searchFilters.quantityMin ?? ''} onChange={(event) => updateSearchFilter('quantityMin', event.target.value === '' ? null : Number(event.target.value))} className="h-9 text-xs" /></div><div className="space-y-1.5"><Label htmlFor="official-filter-qtd-max" className="text-xs">Qtd. máxima</Label><Input id="official-filter-qtd-max" type="number" min="0" value={searchFilters.quantityMax ?? ''} onChange={(event) => updateSearchFilter('quantityMax', event.target.value === '' ? null : Number(event.target.value))} className="h-9 text-xs" /></div></div>
                                    <div className="space-y-1.5"><Label htmlFor="official-filter-unit" className="text-xs">Unidade</Label><Input id="official-filter-unit" value={searchFilters.unit ?? ''} onChange={(event) => updateSearchFilter('unit', event.target.value)} placeholder="UN, KG, H..." className="h-9 text-xs" /></div>
                                    <div className="space-y-1.5"><Label className="text-xs">UF</Label><Select value={searchFilters.state || '__all'} onValueChange={(value) => updateSearchFilter('state', value === '__all' ? '' : value)}><SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__all">Todas</SelectItem>{UF_OPTIONS.map((uf) => <SelectItem key={uf} value={uf}>{uf}</SelectItem>)}</SelectContent></Select></div>
                                    <div className="space-y-1.5"><Label className="text-xs">Região</Label><Select value={searchFilters.region || '__all'} onValueChange={(value) => updateSearchFilter('region', value === '__all' ? '' : value)}><SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__all">Todas</SelectItem>{REGION_OPTIONS.map((region) => <SelectItem key={region} value={region}>{region}</SelectItem>)}</SelectContent></Select></div>
                                    <div className="space-y-1.5"><Label htmlFor="official-filter-modality" className="text-xs">Modalidade</Label><Input id="official-filter-modality" value={searchFilters.modality ?? ''} onChange={(event) => updateSearchFilter('modality', event.target.value)} placeholder="Pregão, Dispensa..." className="h-9 text-xs" /></div>
                                    {([['srp', 'SRP'], ['meEpp', 'ME/EPP'], ['sustainable', 'Sustentável']] as const).map(([key, label]) => (
                                      <div key={key} className="space-y-1.5"><Label className="text-xs">{label}</Label><Select value={searchFilters[key] || '__all'} onValueChange={(value) => updateSearchFilter(key, value === '__all' ? '' : value as PriceResearchSearchFilters[typeof key])}><SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger><SelectContent>{BOOLEAN_FILTER_OPTIONS.map((option) => (<SelectItem key={option.value || '__all'} value={option.value || '__all'}>{option.label}</SelectItem>))}</SelectContent></Select></div>
                                    ))}
                                    <div className="space-y-1.5"><Label htmlFor="official-filter-adj-start" className="text-xs">Adjudicação inicial</Label><Input id="official-filter-adj-start" type="date" value={searchFilters.adjudicationStartDate ?? ''} onChange={(event) => updateSearchFilter('adjudicationStartDate', event.target.value)} className="h-9 text-xs" /></div>
                                    <div className="space-y-1.5"><Label htmlFor="official-filter-adj-end" className="text-xs">Adjudicação final</Label><Input id="official-filter-adj-end" type="date" value={searchFilters.adjudicationEndDate ?? ''} onChange={(event) => updateSearchFilter('adjudicationEndDate', event.target.value)} className="h-9 text-xs" /></div>
                                    <div className="space-y-1.5"><Label htmlFor="official-filter-hom-start" className="text-xs">Homologação inicial</Label><Input id="official-filter-hom-start" type="date" value={searchFilters.homologationStartDate ?? ''} onChange={(event) => updateSearchFilter('homologationStartDate', event.target.value)} className="h-9 text-xs" /></div>
                                    <div className="space-y-1.5"><Label htmlFor="official-filter-hom-end" className="text-xs">Homologação final</Label><Input id="official-filter-hom-end" type="date" value={searchFilters.homologationEndDate ?? ''} onChange={(event) => updateSearchFilter('homologationEndDate', event.target.value)} className="h-9 text-xs" /></div>
                                    <div className="space-y-1.5 xl:col-span-2"><Label htmlFor="official-filter-raw" className="text-xs">Demais critérios</Label><Input id="official-filter-raw" value={searchFilters.rawDataText ?? ''} onChange={(event) => updateSearchFilter('rawDataText', event.target.value)} placeholder="Busca nos metadados oficiais preservados" className="h-9 text-xs" /></div>
                                  </div>
                                )}
                              </FilterPanel>
                            </div>
                          )}
                          {selectedItem.catalogType === 'service' && (
                            <form
                              key={`${selectedItem.localId}-${selectedItem.description}`}
                              className="space-y-1.5"
                              onSubmit={(event) => {
                                event.preventDefault();
                                const description = String(new FormData(event.currentTarget).get('service') ?? '').trim();
                                if (description) void searchPrices([{ ...selectedItem, description }], 'live');
                              }}
                            >
                              <Label htmlFor="service-description" className="text-xs">O que será contratado</Label>
                              <div className="flex flex-col gap-2 sm:flex-row">
                                <Input
                                  id="service-description"
                                  name="service"
                                  defaultValue={selectedItem.description}
                                  className="h-9 text-sm sm:flex-1"
                                />
                                <Button type="submit" size="sm" variant="outline" className="h-9 text-xs" disabled={isSearching}>
                                  Buscar de novo
                                </Button>
                              </div>
                              <p className="text-xs text-text-muted">
                                Quanto mais específico, melhor a comparação. Ex.: "Arbitragem de futsal, por jogo".
                              </p>
                              {getServicePriceNote(selectedItem) && (
                                <p className="text-xs text-text-secondary">{getServicePriceNote(selectedItem)}</p>
                              )}
                            </form>
                          )}
                          {(selectedItem.packagingOptions?.length ?? 0) > 0 && (
                            <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
                              <span>{selectedItem.catalogType === 'service' ? 'Unidade comparada:' : 'Embalagem comparada:'}</span>
                              {selectedItem.packagingOptions?.map((option) => {
                                const isCurrent = option.capacity === selectedItem.targetCapacity && option.measureUnit === selectedItem.targetMeasureUnit;
                                return (
                                  <Button
                                    key={`${option.unit}-${option.capacity}-${option.measureUnit}`}
                                    type="button"
                                    size="sm"
                                    variant={isCurrent ? 'secondary' : 'outline'}
                                    className="h-8 text-xs"
                                    aria-pressed={isCurrent}
                                    disabled={isSearching}
                                    onClick={() => { if (!isCurrent) choosePackaging(selectedItem, option); }}
                                  >
                                    {formatPackaging(option)} ({option.count})
                                  </Button>
                                );
                              })}
                              {selectedItem.catalogType === 'service' && /(^M[EÊ]S|\/M(ÊS)?)$/i.test(selectedItem.unit) && (
                                <span className="w-full text-text-muted">Preço de um mês. Para o ano inteiro, multiplique a quantidade por 12.</span>
                              )}
                            </div>
                          )}
                          <div className="overflow-x-auto rounded-radius-xl border border-border-default bg-surface-card">
                            <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-12 px-2 text-center text-[12px]">Usar</TableHead>
                            <TableHead className="px-2 text-[12px]">Fonte / Aderência</TableHead>
                            <TableHead className="px-2 text-[12px]">Órgão e Fornecedor</TableHead>
                            <TableHead className="px-2 text-[12px]">Unidade</TableHead>
                            <TableHead className="text-right px-2 text-[12px]">Preço Original</TableHead>
                            {globalAdjustmentEnabled && (
                              <TableHead className="text-right w-44 px-2 text-[12px]">Índice de atualização monetária</TableHead>
                            )}
                            {!globalAdjustmentEnabled ? (
                              <TableHead className="text-right px-2 text-[12px]">Preço Base</TableHead>
                            ) : (
                              <TableHead className="text-right px-2 text-[12px]">Preço Ajustado</TableHead>
                            )}
                            <TableHead className="text-right px-2 text-[12px]">Variação (%)</TableHead>
                            <TableHead className="text-center w-20 px-2 text-[12px]">Excluir</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(() => {
                            const columnCount = globalAdjustmentEnabled ? 9 : 8;
                            const pncpCandidates = [
                              ...exactOfficialCandidates,
                              ...similarOfficialCandidates,
                              ...(showOtherUnits ? otherUnitCandidates : []),
                            ];
                            if (isSearching) {
                              return (
                                <TableSkeletonRows
                                  rows={5}
                                  columns={globalAdjustmentEnabled ? 9 : 8}
                                  widths={['w-5', 'w-48', 'w-36', 'w-20', 'w-20', 'w-20', 'w-16', 'w-8', 'w-8']}
                                  cellClassName="px-2 py-2.5"
                                />
                              );
                            }

                            if (selectedItem.searchStatus === 'error') {
                              return (
                                <TableRow>
                                  <TableCell colSpan={globalAdjustmentEnabled ? 9 : 8} className="py-10 text-center">
                                    <div role="alert" className="flex flex-col items-center gap-3 text-text-secondary">
                                      <AlertTriangle className="h-6 w-6 text-destructive" aria-hidden="true" />
                                      <div>
                                        <p className="font-ui text-sm font-bold text-text-primary">Não foi possível carregar as cotações oficiais.</p>
                                        <p className="mt-1 font-ui text-xs text-text-muted">{selectedItem.searchError || 'Tente realizar a busca novamente.'}</p>
                                      </div>
                                      <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => void searchPrices()}>
                                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                        Tentar novamente
                                      </Button>
                                    </div>
                                  </TableCell>
                                </TableRow>
                              );
                            }

                            return filteredOfficialCandidates.length === 0 ? (
                              <TableRow>
                                <TableCell colSpan={globalAdjustmentEnabled ? 9 : 8} className="text-center py-8 text-text-muted text-xs">
                                  {selectedOfficialCandidates.length === 0 ? 'Nenhuma cotação do PNCP localizada para este item.' : 'Nenhuma cotação do PNCP atende aos filtros atuais.'}
                                </TableCell>
                              </TableRow>
                            ) : (
                              <>
                              {pncpCandidates.map((candidate) => {
                              const isExcludedWithoutReason = !candidate.selected && !candidate.exclusionReason.trim();
                              const isSimilar = isSimilarCandidate(candidate);
                              return (
                                <Fragment key={candidate.id}>
                                <TableRow className={candidate.selected ? 'bg-primary/[0.01]' : 'opacity-85'}>
                                  <TableCell className="px-2 py-2.5 align-middle">
                                    <div className="flex justify-center">
                                      <Checkbox
                                      aria-label={`Usar preço ${candidate.purchaseItemId}`}
                                      checked={candidate.selected}
                                      onCheckedChange={(checked) => {
                                        if (checked === true) {
                                          updateCandidate(selectedItem.localId, candidate.id, {
                                            selected: true,
                                            exclusionReason: '',
                                          });
                                          return;
                                        }
                                        requestCandidateExclusion(selectedItem.localId, candidate);
                                      }}
                                      />
                                    </div>
                                  </TableCell>
                                  <TableCell className="min-w-[220px] px-2 py-2.5">
                                    <div className="flex gap-3 items-start">
                                      {candidate.thumbnailLink && (
                                        <img
                                          src={candidate.thumbnailLink}
                                          alt="Thumbnail"
                                          className="h-12 w-12 object-contain rounded-md border border-border-default bg-white p-0.5 shrink-0"
                                        />
                                      )}
                                      <div className="space-y-1.5 flex-1">
                                        {isSimilar && selectedItem.catalogType === 'material' && (
                                          <Badge variant="outline" className="text-[10px]">
                                            {candidate.matchType === 'equivalent' ? 'Equivalente' : 'Similar'}
                                          </Badge>
                                        )}
                                        {shouldShowCandidateAiReason(candidate.aiReason) && (
                                          <p className="font-ui text-sm text-text-primary leading-normal font-semibold">{candidate.aiReason}</p>
                                        )}
                                        <p className="line-clamp-3 font-ui text-sm text-text-secondary leading-relaxed font-bold" title={candidate.description}>{candidate.description}</p>
                                        <div className="flex gap-2">
                                          {isMarketCandidate(candidate) && (
                                            <a href={candidate.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-[11px] font-bold text-primary hover:underline">
                                              Acessar no {candidate.sourceLabel} <ExternalLink className="h-2.5 w-2.5" />
                                            </a>
                                          )}
                                          {candidate.pncpSearchUrl && (() => {
                                             let href = candidate.pncpSearchUrl;
                                             const purchaseId = candidate.purchaseId || '';
                                             const pncpMatch = purchaseId.match(/^(\d{14})-\d+-(\d+)\/(\d{4})/);
                                             if (pncpMatch) {
                                               const cnpj = pncpMatch[1];
                                               const num = parseInt(pncpMatch[2], 10);
                                               const year = pncpMatch[3];
                                               href = `https://pncp.gov.br/app/editais/${cnpj}/${year}/${num}`;
                                             } else {
                                               try {
                                                 const url = new URL(href);
                                                 const q = url.searchParams.get('q');
                                                 if (q) {
                                                   const qMatch = q.match(/^(\d{6})\s+0*(\d+)\/(\d{4})$/);
                                                   if (qMatch) {
                                                     url.searchParams.set('q', `${qMatch[1]} ${qMatch[2]}/${qMatch[3]}`);
                                                     url.searchParams.delete('pagina');
                                                     href = url.toString();
                                                   }
                                                 }
                                               } catch {
                                                 // Mantém o link original quando a URL complementar do PNCP não puder ser normalizada.
                                               }
                                             }
                                             return (
                                               <a
                                                 href={href}
                                                 target="_blank"
                                                 rel="noreferrer"
                                                 onClick={() => {
                                                   console.log('[PNCP Link Diagnostics]', {
                                                     candidateId: candidate.id,
                                                     purchaseId,
                                                     statePncpUrl: candidate.pncpSearchUrl,
                                                     renderedHref: href
                                                   });
                                                 }}
                                                 className="inline-flex items-center gap-0.5 text-[11px] font-bold text-primary hover:underline"
                                               >
                                                 PNCP <ExternalLink className="h-2.5 w-2.5" />
                                               </a>
                                             );
                                           })()}
                                        </div>
                                        {!candidate.selected && !(isSimilar && candidate.exclusionReason.trim()) && (
                                          <div className="mt-2.5 relative flex items-center max-w-[280px]">
                                            <Input
                                              aria-label={`Justificativa para desconsiderar ${candidate.purchaseItemId}`}
                                              value={candidate.exclusionReason}
                                              onChange={(event) => updateCandidate(selectedItem.localId, candidate.id, { exclusionReason: event.target.value })}
                                              placeholder="Justifique a exclusão..."
                                              className={`h-7 text-sm pr-8 ${isExcludedWithoutReason ? 'border-warning/35 focus:border-warning bg-warning/10' : ''}`}
                                            />
                                            {isExcludedWithoutReason && (
                                              <AlertTriangle className="absolute right-2.5 h-3 w-3 text-warning" title="Justificativa obrigatória" />
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </TableCell>
                                  <TableCell className="min-w-[180px] px-2 py-2.5">
                                    <p className="font-mono text-sm font-bold text-text-primary">{candidate.agencyCode || '-'}</p>
                                    <p className="font-ui text-sm text-text-secondary truncate max-w-[160px]" title={candidate.agencyName || ''}>{candidate.agencyName || '-'}</p>
                                    <p className="mt-1.5 font-ui text-sm font-bold text-text-primary truncate max-w-[160px]" title={candidate.supplierName || ''}>{candidate.supplierName || '-'}</p>
                                    <p className="font-mono text-xs text-text-secondary leading-none mt-0.5">{candidate.supplierDocument || '-'}</p>
                                    <p className="font-ui text-xs text-text-secondary mt-1 leading-none">{formatDate(candidate.resultDate || candidate.purchaseDate)}</p>
                                  </TableCell>
                                  <TableCell className="font-mono text-sm px-2 py-2.5">{candidate.originalUnitLabel}</TableCell>
                                  <TableCell className="text-right font-mono text-sm px-2 py-2.5">{formatCurrency(candidate.originalUnitPrice)}</TableCell>
                                  {globalAdjustmentEnabled && (
                                    <TableCell className="text-right font-mono text-xs text-text-secondary px-2 py-2.5">
                                      {formatMonetaryAdjustmentIndex(candidate)}
                                    </TableCell>
                                  )}
                                  {!globalAdjustmentEnabled ? (
                                    <TableCell className="text-right font-mono text-sm px-2 py-2.5">{formatCurrency(candidate.comparableUnitPrice)}</TableCell>
                                  ) : (
                                    <TableCell className="text-right font-mono text-sm font-bold px-2 py-2.5">
                                      {formatCurrency(candidate.monetaryAdjustedPrice ?? candidate.comparableUnitPrice)}
                                    </TableCell>
                                  )}
                                  <TableCell className="text-right font-mono text-sm font-bold px-2 py-2.5">
                                    {(() => {
                                      const itemEstimatedPrice = getEstimatedUnitPrice(selectedItem, method);
                                      const adjustedPrice = candidate.monetaryAdjustedPrice ?? candidate.comparableUnitPrice;
                                      const dev = itemEstimatedPrice > 0 ? ((adjustedPrice - itemEstimatedPrice) / itemEstimatedPrice) * 100 : 0;

                                      if (!candidate.selected) return <span className="text-text-muted">-</span>;

                                      if (dev > 0) {
                                        return (
                                          <span className={dev > 25 ? 'text-destructive font-bold' : 'text-warning'}>
                                            +{dev.toFixed(1)}%
                                          </span>
                                        );
                                      }
                                      if (dev < 0) {
                                        return <span className="text-primary">{dev.toFixed(1)}%</span>;
                                      }
                                      return <span className="text-text-muted">0.0%</span>;
                                    })()}
                                  </TableCell>
                                  <TableCell className="text-center px-2 py-2.5">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      title="Desconsiderar cotação"
                                      disabled={!candidate.selected}
                                      onClick={() => requestCandidateExclusion(selectedItem.localId, candidate)}
                                      className={`h-8 w-8 rounded-full transition-all ${
                                        candidate.selected
                                          ? 'text-destructive hover:bg-destructive hover:text-white'
                                          : 'text-text-muted cursor-not-allowed opacity-40'
                                      }`}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </TableCell>
                                </TableRow>
                                </Fragment>
                              );
                            })}
                              {otherUnitCandidates.length > 0 && (
                                <TableRow>
                                  <TableCell colSpan={columnCount} className="px-3 py-2 text-center">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="h-8 text-xs"
                                      aria-expanded={showOtherUnits}
                                      onClick={() => setOtherUnitsItemId(showOtherUnits ? null : selectedItem.localId)}
                                    >
                                      {showOtherUnits ? 'Ocultar' : 'Mostrar'} {otherUnitCandidates.length} {otherUnitCandidates.length === 1 ? 'preço' : 'preços'} em outra unidade
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              )}
                              </>
                          );
                        })()}
                              </TableBody>
                            </Table>
                          </div>
                        </div>
                      )}

                      {/* Conteúdo da Aba Market */}
                      {curadoriaTab === 'market' && (
                        <div className="space-y-6">
                          {/* Painel de busca e provedores */}
                          <div className="p-5 border border-border-default bg-surface-subtle/25 rounded-radius-lg space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
                          <div className="space-y-1">
                            <h4 className="font-ui text-sm font-bold text-text-primary">Buscador de Canais Privados</h4>
                            <p className="font-ui text-xs text-text-muted">Pesquise preços diretamente nos maiores e-commerces do país.</p>
                          </div>
                          {/* Seleção de Provedores */}
                          <div className="flex flex-wrap items-center gap-4">
                            {[
                              { id: 'amazon', label: 'Amazon' },
                            ].map((prov) => {
                              const isChecked = selectedMarketProviders.includes(prov.id);
                              return (
                                <label key={prov.id} className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-text-secondary select-none">
                                  <Checkbox
                                    checked={isChecked}
                                    onCheckedChange={(checked) => {
                                      if (checked) {
                                        setSelectedMarketProviders((prev) => [...prev, prov.id]);
                                      } else {
                                        setSelectedMarketProviders((prev) => prev.filter((p) => p !== prov.id));
                                      }
                                    }}
                                  />
                                  {prov.label}
                                </label>
                              );
                            })}
                          </div>
                        </div>

                        {/* CEP para cálculo de frete */}
                        <div className="flex items-center gap-2 mt-1">
                          <MapPin className="h-3.5 w-3.5 text-text-muted shrink-0" />
                          <span className="text-[11px] text-text-secondary font-semibold whitespace-nowrap">CEP (frete Amazon):</span>
                          <Input
                            type="text"
                            inputMode="numeric"
                            maxLength={9}
                            placeholder="00000-000"
                            value={freightCep}
                            onChange={(e) => {
                              const raw = e.target.value.replace(/\D/g, '').slice(0, 8);
                              const formatted = raw.length > 5 ? `${raw.slice(0, 5)}-${raw.slice(5)}` : raw;
                              setFreightCep(formatted);
                              localStorage.setItem('pp_freight_cep', raw);
                            }}
                            className="h-7 text-xs w-32 font-mono"
                            title="CEP para cálculo automático de frete na Amazon. Para outros marketplaces, informe manualmente na coluna Frete."
                          />
                          {freightCep.replace(/\D/g, '').length === 8 && (
                            <span className="text-[10px] text-primary font-semibold">✓ Configurado</span>
                          )}
                        </div>

                        {/* Input de busca */}
                        <div className="flex gap-2">
                          <div className="relative flex-1">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted" />
                            <Input
                              type="text"
                              value={marketSearchTerm}
                              onChange={(e) => setMarketSearchTerm(e.target.value)}
                              placeholder="Digite a palavra-chave para buscar no e-commerce..."
                              className="pl-10 h-10 text-sm focus-visible:ring-primary"
                            />
                          </div>
                          <Button
                            type="button"
                            className="bg-primary hover:bg-primary/90 text-white font-semibold text-sm h-10 px-6 gap-2"
                            onClick={() => void handleMarketSearch()}
                            disabled={isSearchingMarket}
                          >
                            {isSearchingMarket ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Search className="h-4 w-4" />
                            )}
                            Buscar
                          </Button>
                        </div>
                      </div>

                      {/* Resultados */}
                      {isSearchingMarket ? (
                        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                          {Array.from({ length: 3 }).map((_, idx) => (
                            <div key={idx} className="border border-border-default rounded-radius-lg bg-surface-card p-4 animate-pulse space-y-3">
                              <div className="h-36 bg-muted/70 rounded-md w-full" />
                              <div className="h-4 bg-muted/70 rounded w-1/4" />
                              <div className="h-6 bg-muted/70 rounded w-full" />
                              <div className="h-4 bg-muted/70 rounded w-1/2" />
                              <div className="flex justify-between items-center pt-3">
                                <div className="h-6 bg-muted/70 rounded w-20" />
                                <div className="h-8 bg-muted/70 rounded w-24" />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : marketResults.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-12 bg-surface-card border border-dashed border-border-default rounded-radius-lg text-center p-6">
                          <div className="p-3.5 bg-muted/70 rounded-full text-muted-foreground mb-3">
                            <ShoppingBag className="h-6 w-6" />
                          </div>
                          <h5 className="font-ui text-sm font-bold text-text-primary">Nenhum resultado para exibir</h5>
                          <p className="font-ui text-xs text-text-muted mt-1 max-w-sm">
                            Faça uma busca acima utilizando a descrição do produto para listar as ofertas das lojas.
                          </p>
                        </div>
                      ) : (
                        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                          {marketResults.map((result, idx) => {
                            const isAdded = selectedItem.candidates.some((c) => c.sourceUrl === result.link);
                            return (
                              <div
                                key={idx}
                                className="flex flex-col justify-between border border-border-default hover:border-primary/45 bg-surface-card rounded-radius-lg p-4 shadow-soft hover:shadow-md transition-all group"
                              >
                                <div className="space-y-3">
                                  {/* Imagem do produto */}
                                  <div className="h-36 bg-white rounded-md border border-border-default/50 p-2 flex items-center justify-center overflow-hidden relative">
                                    {result.thumbnailLink ? (
                                      <img
                                        src={result.thumbnailLink}
                                        alt={result.title}
                                        className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-300"
                                      />
                                    ) : (
                                      <ShoppingBag className="h-10 w-10 text-muted-foreground" />
                                    )}
                                    {/* Badge do Provedor */}
                                    <Badge variant="outline" className="absolute top-2 right-2 border-primary/20 bg-primary/5 text-primary text-[10px] font-semibold py-0.5 px-2 capitalize shadow-sm">
                                      {result.provider}
                                    </Badge>
                                  </div>

                                  {/* Títulos e snippets */}
                                  <div className="space-y-1">
                                    <a
                                      href={result.link}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="font-ui text-xs font-bold text-text-primary hover:text-primary hover:underline line-clamp-2 leading-snug flex items-start gap-1"
                                    >
                                      {result.title}
                                      <ExternalLink className="h-3 w-3 shrink-0 mt-0.5 text-text-muted" />
                                    </a>
                                    <p className="font-ui text-[10px] text-text-muted line-clamp-2 leading-relaxed">{result.snippet}</p>
                                    <p className="font-mono text-[9px] text-text-muted">{result.displayLink}</p>
                                  </div>
                                </div>

                                {/* Preço e ação */}
                                <div className="mt-4 pt-3 border-t border-border-default/50 flex items-center justify-between gap-2">
                                  <span className="font-mono text-base font-extrabold text-text-primary">{result.price}</span>
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={capturingUrls.has(result.link)}
                                    className={`gap-1 font-semibold text-xs h-8 px-3 transition-all ${
                                      capturingUrls.has(result.link)
                                        ? 'bg-warning/10 text-warning border border-warning/35 cursor-wait'
                                        : isAdded
                                        ? 'bg-accent text-primary border border-primary/30 hover:bg-accent cursor-default'
                                        : 'bg-primary hover:bg-primary-hover text-primary-foreground shadow-sm'
                                    }`}
                                    onClick={() => !isAdded && !capturingUrls.has(result.link) && void handleAddMarketCandidate(result)}
                                  >
                                    {capturingUrls.has(result.link) ? (
                                      <>
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        Capturando...
                                      </>
                                    ) : isAdded ? (
                                      <>
                                        <Check className="h-3.5 w-3.5" />
                                        Na Cesta
                                      </>
                                    ) : (
                                      <>
                                        <Plus className="h-3.5 w-3.5" />
                                        Incluir
                                      </>
                                    )}
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                          {/* Cotações de Internet Adicionadas */}
                          <div className="space-y-4 pt-2">
                            <div className="border-b border-border-default/40 pb-4">
                              <h3 className="text-sm font-bold text-foreground">Cotações de Internet Adicionadas</h3>
                              <p className="text-xs text-text-muted">Veja abaixo as cotações de canais privados de internet que foram incluídas para este item.</p>
                            </div>

                            {selectedItem.candidates.filter(isMarketCandidate).length === 0 ? (
                              <div className="text-center py-8 text-text-muted text-xs border border-dashed border-border-default rounded-radius-xl bg-surface-subtle/5">
                                Nenhuma cotação de internet adicionada para este item. Use o buscador acima para incluir preços.
                              </div>
                            ) : (
                              <div className="overflow-x-auto rounded-radius-xl border border-border-default bg-surface-card">
                                <table className="w-full border-collapse text-left font-ui text-sm">
                               <thead>
                                 <tr className="border-b border-border-default bg-surface-subtle text-text-muted font-bold">
                                   <th className="py-2.5 px-2 text-[12px]">Produto</th>
                                   <th className="py-2.5 px-2 w-40 text-[12px]">Provedor</th>
                                   <th className="py-2.5 px-2 w-32 text-right text-[12px]">Preço Unitário</th>
                                   <th className="py-2.5 px-2 w-32 text-right text-[12px]">Frete</th>
                                   {!globalAdjustmentEnabled ? (
                                     <th className="py-2.5 px-2 w-32 text-right text-[12px]">Preço Base</th>
                                   ) : (
                                     <th className="py-2.5 px-2 w-32 text-right text-[12px]">Preço Ajustado</th>
                                   )}
                                   <th className="py-2.5 px-2 w-32 text-right text-[12px]">Variação (%)</th>
                                   <th className="py-2.5 px-2 text-center w-24 text-[12px]">Excluir</th>
                                 </tr>
                               </thead>
                               <tbody className="divide-y divide-border-default/60">
                                 {selectedItem.candidates
                                   .filter(isMarketCandidate)
                                   .map((candidate) => {
                                     return (
                                       <tr key={candidate.id} className="hover:bg-surface-subtle/50 transition-colors">
                                         <td className="py-2.5 px-2 font-medium text-text-secondary text-sm">
                                           <div className="flex gap-3 items-center">
                                             {candidate.thumbnailLink && (
                                               <img
                                                 src={candidate.thumbnailLink}
                                                 alt="Thumbnail"
                                                 className="h-10 w-10 object-contain rounded border border-border-default bg-white p-0.5 shrink-0"
                                               />
                                             )}
                                             <div className="space-y-1">
                                               <a
                                                 href={candidate.sourceUrl}
                                                 target="_blank"
                                                 rel="noreferrer"
                                                 className="font-bold text-text-primary hover:text-primary hover:underline line-clamp-2 leading-tight flex items-center gap-1 text-sm"
                                               >
                                                 {candidate.description}
                                                 <ExternalLink className="h-3.5 w-3.5 text-text-muted shrink-0" />
                                               </a>
                                             </div>
                                           </div>
                                         </td>
                                         <td className="py-2.5 px-2 capitalize font-semibold text-text-secondary text-sm">{candidate.sourceLabel}</td>
                                         <td className="py-2.5 px-2 text-right font-mono text-sm">{formatCurrency(candidate.originalUnitPrice)}</td>
                                         <td className="py-2.5 px-2 text-right font-mono text-sm">{candidate.freightCost ? formatCurrency(candidate.freightCost) : '-'}</td>
                                         {!globalAdjustmentEnabled ? (
                                           <td className="py-2.5 px-2 text-right font-mono text-sm text-text-secondary">{formatCurrency(candidate.comparableUnitPrice)}</td>
                                         ) : (
                                           <td className="py-2.5 px-2 text-right font-mono text-sm font-bold text-text-primary">
                                             {formatCurrency(candidate.monetaryAdjustedPrice ?? candidate.comparableUnitPrice)}
                                           </td>
                                         )}
                                         <td className="py-2.5 px-2 text-right font-mono text-sm font-bold text-text-primary">
                                           {(() => {
                                             const itemEstimatedPrice = getEstimatedUnitPrice(selectedItem, method);
                                             const adjustedPrice = candidate.monetaryAdjustedPrice ?? candidate.comparableUnitPrice;
                                             const dev = itemEstimatedPrice > 0 ? ((adjustedPrice - itemEstimatedPrice) / itemEstimatedPrice) * 100 : 0;

                                             if (!candidate.selected) return <span className="text-text-muted">-</span>;

                                             if (dev > 0) {
                                               return (
                                                 <span className={dev > 25 ? 'text-destructive font-bold' : 'text-warning'}>
                                                   +{dev.toFixed(1)}%
                                                 </span>
                                               );
                                             }
                                             if (dev < 0) {
                                               return <span className="text-primary">{dev.toFixed(1)}%</span>;
                                             }
                                             return <span className="text-text-muted">0.0%</span>;
                                           })()}
                                         </td>
                                         <td className="py-2.5 px-2 text-center">
                                           <Button
                                             type="button"
                                             variant="ghost"
                                             size="icon"
                                             title="Excluir cotação de internet"
                                             onClick={() => {
                                               updateItem(selectedItem.localId, {
                                                 candidates: selectedItem.candidates.filter(c => c.id !== candidate.id),
                                               });
                                               toast.success('Cotação de internet removida.');
                                             }}
                                             className="h-8 w-8 text-destructive hover:text-white hover:bg-destructive rounded-full transition-all"
                                           >
                                             <Trash2 className="h-4 w-4" />
                                           </Button>
                                         </td>
                                       </tr>
                                     );
                                   })}
                               </tbody>
                               </table>
                             </div>
                          )}
                        </div>
                      </div>
                    )}

                      {/* Conteúdo da Aba Local */}
                      {curadoriaTab === 'local' && (
                        <div className="space-y-6">
                          {/* Cadastrar Cotação de Fornecedor Local */}
                          <div className="p-5 border border-border-default bg-surface-subtle/25 rounded-radius-lg space-y-4">
                        <div className="space-y-1">
                          <h4 className="font-ui text-sm font-bold text-text-primary">Cadastrar Cotação de Fornecedor Local</h4>
                          <p className="font-ui text-xs text-text-muted">Insira os dados da cotação recebida por e-mail, telefone ou visita presencial de fornecedores da sua região.</p>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="space-y-1.5">
                            <Label htmlFor="local-supplier-name">Fornecedor (Razão Social / Nome Fantasia) <span className="text-destructive">*</span></Label>
                            <Input
                              id="local-supplier-name"
                              type="text"
                              value={localSupplierName}
                              onChange={(e) => setLocalSupplierName(e.target.value)}
                              placeholder="Ex: Comercial de Alimentos S.A."
                              className="h-10 text-sm"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label htmlFor="local-supplier-doc">CNPJ / CPF</Label>
                            <Input
                              id="local-supplier-doc"
                              type="text"
                              value={localSupplierDoc}
                              onChange={(e) => setLocalSupplierDoc(e.target.value)}
                              placeholder="Ex: 00.000.000/0000-00"
                              className="h-10 text-sm"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label htmlFor="local-price">Preço Unitário (R$) <span className="text-destructive">*</span></Label>
                            <Input
                              id="local-price"
                              type="number"
                              step="0.01"
                              min="0"
                              value={localPrice}
                              onChange={(e) => setLocalPrice(e.target.value)}
                              placeholder="0,00"
                              className="h-10 text-sm font-mono"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label htmlFor="local-freight">Custo de Frete (R$) - Opcional</Label>
                            <Input
                              id="local-freight"
                              type="number"
                              step="0.01"
                              min="0"
                              value={localFreight}
                              onChange={(e) => setLocalFreight(e.target.value)}
                              placeholder="0,00"
                              className="h-10 text-sm font-mono"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label htmlFor="local-unit">Unidade de Medida</Label>
                            <Input
                              id="local-unit"
                              type="text"
                              value={localUnit}
                              onChange={(e) => setLocalUnit(e.target.value)}
                              placeholder="Ex: UN, CAIXA, KG, PAR..."
                              className="h-10 text-sm"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label htmlFor="local-date">Data da Cotação</Label>
                            <Input
                              id="local-date"
                              type="date"
                              value={localQuoteDate}
                              onChange={(e) => setLocalQuoteDate(e.target.value)}
                              className="h-10 text-sm font-mono"
                            />
                          </div>
                        </div>

                        <div className="pt-2 flex justify-end">
                          <Button
                            type="button"
                            onClick={handleAddLocalCandidate}
                            className="bg-primary hover:bg-primary/90 text-white font-semibold text-sm h-10 px-6 gap-2"
                          >
                            <Plus className="h-4 w-4" />
                            Adicionar à Cesta
                          </Button>
                        </div>
                      </div>

                          {/* Cotações Locais Cadastradas */}
                          <div className="space-y-4 pt-2">
                            <div className="border-b border-border-default/40 pb-4">
                              <h3 className="text-sm font-bold text-foreground">Cotações Locais Cadastradas</h3>
                              <p className="text-xs text-text-muted">Veja abaixo as cotações de fornecedores locais que você inseriu manualmente para este item.</p>
                            </div>

                            {selectedItem.candidates.filter(isLocalCandidate).length === 0 ? (
                              <div className="text-center py-8 text-text-muted text-xs border border-dashed border-border-default rounded-radius-xl bg-surface-subtle/5">
                                Nenhuma cotação de fornecedor local cadastrada para este item.
                              </div>
                            ) : (
                              <div className="overflow-x-auto rounded-radius-xl border border-border-default bg-surface-card">
                                <table className="w-full border-collapse text-left font-ui text-sm">
                               <thead>
                                 <tr className="border-b border-border-default bg-surface-subtle text-text-muted font-bold">
                                   <th className="py-2.5 px-2 text-[12px]">Fornecedor</th>
                                   <th className="py-2.5 px-2 w-40 text-[12px]">CNPJ / CPF</th>
                                   <th className="py-2.5 px-2 w-32 text-right text-[12px]">Preço Unitário</th>
                                   <th className="py-2.5 px-2 w-32 text-right text-[12px]">Frete</th>
                                   {!globalAdjustmentEnabled ? (
                                     <th className="py-2.5 px-2 w-32 text-right text-[12px]">Preço Base</th>
                                   ) : (
                                     <th className="py-2.5 px-2 w-32 text-right text-[12px]">Preço Ajustado</th>
                                   )}
                                   <th className="py-2.5 px-2 w-32 text-right text-[12px]">Variação (%)</th>
                                   <th className="py-2.5 px-2 w-32 text-[12px]">Data</th>
                                   <th className="py-2.5 px-2 text-center w-24 text-[12px]">Excluir</th>
                                 </tr>
                               </thead>
                               <tbody className="divide-y divide-border-default/60">
                                 {selectedItem.candidates
                                   .filter(isLocalCandidate)
                                   .map((candidate) => {
                                     return (
                                       <tr key={candidate.id} className="hover:bg-surface-subtle/50 transition-colors">
                                         <td className="py-2.5 px-2 font-bold text-text-primary text-sm">{candidate.supplierName}</td>
                                         <td className="py-2.5 px-2 font-mono text-xs text-text-secondary">{candidate.supplierDocument || '-'}</td>
                                         <td className="py-2.5 px-2 text-right font-mono text-sm">{formatCurrency(candidate.originalUnitPrice)}</td>
                                         <td className="py-2.5 px-2 text-right font-mono text-sm">{candidate.freightCost ? formatCurrency(candidate.freightCost) : '-'}</td>
                                         {!globalAdjustmentEnabled ? (
                                           <td className="py-2.5 px-2 text-right font-mono text-sm text-text-secondary">{formatCurrency(candidate.comparableUnitPrice)}</td>
                                         ) : (
                                           <td className="py-2.5 px-2 text-right font-mono text-sm font-bold text-text-primary">
                                             {formatCurrency(candidate.monetaryAdjustedPrice ?? candidate.comparableUnitPrice)}
                                           </td>
                                         )}
                                         <td className="py-2.5 px-2 text-right font-mono text-sm font-bold text-text-primary">
                                           {(() => {
                                             const itemEstimatedPrice = getEstimatedUnitPrice(selectedItem, method);
                                             const adjustedPrice = candidate.monetaryAdjustedPrice ?? candidate.comparableUnitPrice;
                                             const dev = itemEstimatedPrice > 0 ? ((adjustedPrice - itemEstimatedPrice) / itemEstimatedPrice) * 100 : 0;
 
                                             if (!candidate.selected) return <span className="text-text-muted">-</span>;
 
                                             if (dev > 0) {
                                               return (
                                                 <span className={dev > 25 ? 'text-destructive font-bold' : 'text-warning'}>
                                                   +{dev.toFixed(1)}%
                                                 </span>
                                               );
                                             }
                                             if (dev < 0) {
                                               return <span className="text-primary">{dev.toFixed(1)}%</span>;
                                             }
                                             return <span className="text-text-muted">0.0%</span>;
                                           })()}
                                         </td>
                                         <td className="py-2.5 px-2 font-mono text-sm">{formatDate(candidate.purchaseDate)}</td>
                                         <td className="py-2.5 px-2 text-center">
                                           <Button
                                             type="button"
                                             variant="ghost"
                                             size="icon"
                                             title="Excluir cotação local"
                                             onClick={() => {
                                               updateItem(selectedItem.localId, {
                                                 candidates: selectedItem.candidates.filter(c => c.id !== candidate.id),
                                               });
                                               toast.success('Cotação local removida.');
                                             }}
                                             className="h-8 w-8 text-destructive hover:text-white hover:bg-destructive rounded-full transition-all"
                                           >
                                             <Trash2 className="h-4 w-4" />
                                           </Button>
                                         </td>
                                       </tr>
                                     );
                                   })}
                               </tbody>
                               </table>
                             </div>
                          )}
                        </div>
                      </div>
                    )}
                    <div className="border-t border-border-default/60 pt-5 mt-5 flex justify-between items-center w-full">
                      {renderWizardFooter()}
                    </div>
                  </div>
                </div>
                </>
              ) : null}
            </div>
          )}
        </div>
      )}

      {/* STEP 3: VALIDAÇÃO & RELATÓRIO FINAL */}
      {activeStep === 3 && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <SectionPanel
            title="Alertas e conformidade"
            description="Verificação operacional baseada na IN SEGES/ME nº 65/2021. Esta seção não integra o relatório exportado."
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(['error', 'warning', 'info'] as const).map((severity) => (
                <div key={severity} className={`rounded-radius-lg border p-3 ${COMPLIANCE_SEVERITY_STYLES[severity]}`}>
                  <p className="font-ui text-[10px] font-bold uppercase tracking-wider leading-none">
                    {COMPLIANCE_SEVERITY_LABELS[severity]}
                  </p>
                  <p className="mt-2 font-mono text-xl font-bold leading-none">{complianceCounts[severity]}</p>
                </div>
              ))}
            </div>

            {complianceFindings.length > 0 && (
              <div className="mt-5 max-h-[280px] space-y-2 overflow-y-auto pr-1">
                {complianceFindings.map((finding) => (
                  <button
                    key={finding.id}
                    type="button"
                    className={`w-full rounded-radius-md border p-3 text-left transition-colors hover:bg-surface-subtle ${COMPLIANCE_SEVERITY_STYLES[finding.severity]}`}
                    onClick={() => handleComplianceFindingClick(finding)}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-ui text-xs font-bold leading-snug text-current">{finding.message}</p>
                        <p className="mt-1 font-ui text-[10px] font-semibold text-current/75">{finding.ruleLabel}</p>
                      </div>
                      {finding.itemNumber ? (
                        <Badge variant="outline" className="shrink-0 bg-white/60 text-[10px]">Item {finding.itemNumber}</Badge>
                      ) : null}
                    </div>
                    <p className="mt-2 font-ui text-[10px] leading-normal text-current/80">
                      <span className="font-bold">Evidência:</span> {finding.evidence}
                    </p>
                    <p className="mt-1 font-ui text-[10px] leading-normal text-current/80">
                      <span className="font-bold">Ação:</span> {finding.recommendedAction}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </SectionPanel>

          <SectionPanel
            title="Prévia do relatório"
            description="Conteúdo completo e somente leitura que será usado nas exportações PDF e HTML."
          >
            <div className="overflow-hidden rounded-radius-xl border border-border-default bg-surface-subtle p-2 shadow-inner sm:p-4">
              <iframe
                title="Prévia completa do relatório de pesquisa de preços"
                srcDoc={reportPreviewHtml}
                sandbox=""
                className="h-[78vh] min-h-[720px] w-full rounded-radius-lg border border-border-default bg-white shadow-soft"
              />
            </div>
          </SectionPanel>

          <div className="border-t border-border-default/60 pt-5">
            {renderWizardFooter()}
          </div>
        </div>
      )}


      </div>
      )}

      <Dialog open={Boolean(filterSelectionDraft)} onOpenChange={(open) => { if (!open) setFilterSelectionDraft(null); }}>
        <DialogContent className="sm:max-w-[560px] bg-surface-card border border-border-default shadow-lg p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">Aplicar filtros à seleção</DialogTitle>
            <DialogDescription className="text-xs text-text-muted">
              As referências oficiais selecionadas que ficaram fora dos filtros serão desmarcadas e deixarão de compor o relatório.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid gap-2 rounded-radius-md border border-border-default bg-surface-subtle/45 p-3 font-ui text-xs text-text-secondary sm:grid-cols-3">
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wide text-text-muted">Referências oficiais</span>
                <span className="text-sm font-black text-text-primary">{selectedOfficialCandidates.length}</span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wide text-text-muted">Dentro do filtro</span>
                <span className="text-sm font-black text-text-primary">{filteredOfficialCandidates.length}</span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wide text-text-muted">Serão desmarcadas</span>
                <span className="text-sm font-black text-warning">{selectedOfficialCandidatesOutsideFilters.length}</span>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="apply-filter-exclusion-reason">Justificativa obrigatória</Label>
              <Textarea
                id="apply-filter-exclusion-reason"
                value={filterSelectionDraft?.reason ?? ''}
                onChange={(event) => setFilterSelectionDraft((current) => (
                  current ? { ...current, reason: event.target.value } : current
                ))}
                rows={4}
                autoFocus
                placeholder="Ex.: registros desconsiderados por não atenderem aos filtros de UASG, CNPJ, marca, período e demais critérios definidos para a amostra comparável."
              />
              <p className="font-ui text-[10px] text-text-muted">
                A justificativa será aplicada a todas as referências oficiais selecionadas que ficaram fora do filtro. Mínimo operacional: 10 caracteres.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" className="text-xs" onClick={() => setFilterSelectionDraft(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              className="bg-warning text-primary-foreground hover:bg-warning/90 text-xs"
              onClick={confirmApplyFiltersToSelection}
              disabled={selectedOfficialCandidatesOutsideFilters.length === 0}
            >
              Desmarcar fora do filtro
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {candidateExclusionDraft && (
        <ModalOverlay>
          <div className="w-full max-w-lg rounded-radius-xl border border-border-default bg-surface-card shadow-xl animate-in zoom-in-95 duration-200">
            <div className="border-b border-border-default px-5 py-4">
              <h3 className="font-ui text-sm font-bold text-text-primary">Justificar desconsideração</h3>
              <p className="mt-1 font-ui text-xs text-text-secondary">
                A IN SEGES/ME nº 65/2021 exige critério fundamentado para desconsiderar valores da cesta.
              </p>
            </div>
            <div className="space-y-4 px-5 py-4">
              <div className="rounded-radius-md border border-border-default bg-surface-subtle/45 p-3">
                <p className="line-clamp-2 font-ui text-xs font-bold text-text-primary" title={candidateExclusionDraft.candidate.description}>
                  {candidateExclusionDraft.candidate.description}
                </p>
                <p className="mt-1 font-ui text-[10px] text-text-secondary">
                  {candidateExclusionDraft.candidate.sourceLabel} | {candidateExclusionDraft.candidate.supplierName || candidateExclusionDraft.candidate.agencyName || 'Fonte sem fornecedor'} | {formatCurrency(candidateExclusionDraft.candidate.comparableUnitPrice)}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="candidate-exclusion-reason">Justificativa obrigatória</Label>
                <Textarea
                  id="candidate-exclusion-reason"
                  value={candidateExclusionDraft.reason}
                  onChange={(event) => setCandidateExclusionDraft((current) => (
                    current ? { ...current, reason: event.target.value } : current
                  ))}
                  rows={4}
                  autoFocus
                  placeholder="Ex.: unidade de fornecimento incompatível; descrição divergente; preço excessivamente elevado frente à mediana; registro sem comparabilidade técnica..."
                />
                <p className="font-ui text-[10px] text-text-muted">
                  Use uma justificativa objetiva. Mínimo operacional: 10 caracteres.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border-default px-5 py-3">
              <Button
                type="button"
                variant="outline"
                className="text-xs"
                onClick={() => setCandidateExclusionDraft(null)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90 text-xs"
                onClick={confirmCandidateExclusion}
              >
                Desconsiderar cotação
              </Button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* Modal de Visualização de Evidência */}
      {previewCandidate && (
        <ModalOverlay>
          <div className="relative w-full max-w-4xl bg-surface-card border border-border-default rounded-radius-xl shadow-xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[90dvh]">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-border-default flex items-center justify-between bg-surface-subtle/50">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-foreground capitalize animate-none">
                  Evidência de Preço — {previewCandidate.sourceLabel}
                </h3>
                <p className="text-[11px] text-text-muted mt-0.5 truncate max-w-[500px]">
                  URL: <a href={previewCandidate.sourceUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline font-mono">{previewCandidate.sourceUrl}</a>
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar"
                className="h-10 w-10 shrink-0 rounded-full p-0 flex items-center justify-center text-text-secondary hover:bg-muted hover:text-text-primary"
                onClick={() => setPreviewCandidate(null)}
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-auto p-6 bg-muted/70 flex items-center justify-center min-h-[300px]">
              {previewCandidate.evidenceImage ? (
                <img
                  src={previewCandidate.evidenceImage}
                  alt={`Evidência ${previewCandidate.sourceLabel}`}
                  className="max-w-full max-h-[60vh] object-contain rounded-md border border-border-default bg-white shadow-sm"
                />
              ) : (
                <p className="text-sm text-text-muted">Nenhuma imagem capturada.</p>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 border-t border-border-default bg-surface-subtle/50 flex justify-between items-center gap-3">
              <span className="text-[10px] font-mono text-text-muted">
                Preço Comparável: <span className="font-bold text-text-primary">{formatCurrency(previewCandidate.comparableUnitPrice)}</span>
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs h-9 font-semibold"
                  onClick={() => {
                    if (!previewCandidate.evidenceImage) return;
                    const link = document.createElement('a');
                    link.href = previewCandidate.evidenceImage;
                    link.download = `evidencia-${previewCandidate.sourceLabel.toLowerCase()}-${previewCandidate.id}.png`;
                    link.click();
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  Baixar Imagem
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="bg-primary text-primary-foreground text-xs h-9 font-semibold"
                  onClick={() => setPreviewCandidate(null)}
                >
                  Fechar
                </Button>
              </div>
            </div>
          </div>
        </ModalOverlay>
      )}


    </div>
  );
}
