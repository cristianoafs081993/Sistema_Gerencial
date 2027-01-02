import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpDown,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  FileDown,
  FileText,
  Filter,
  FolderOpen,
  Globe,
  Info,
  Loader2,
  Package,
  Plus,
  Puzzle,
  Save,
  Search,
  Sparkles,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { HeaderActions } from '@/components/HeaderParts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  buildPriceResearchReportHtml,
  createPriceResearchTemplate,
  exportPriceResearchCsvBundle,
  exportPriceResearchHtml,
  exportPriceResearchWorkbook,
  parsePriceResearchFile,
  type PriceResearchAuthenticationOptions,
  type PriceResearchCandidate,
  type PriceResearchCatalogType,
  type PriceResearchItem,
  type PriceResearchMethod,
  type PriceResearchReportData,
  type PriceResearchReportServer,
  type PriceResearchSearchFilters,
} from '@/lib/priceResearch';
import { findCatalogSuggestions } from '@/lib/priceCatalogClient';
import type { PriceCatalogSuggestion } from '@/lib/priceCatalog';
import {
  getServicePriceNote,
  needsProductDescription,
  readPcaPriceResearchDraft,
} from '@/lib/pcaPriceResearch';
import {
  buildSimilarCandidates,
  formatPackaging,
  isServiceUnrecognized,
  type PackagingOption,
  type SimilarSearch,
} from '@/lib/similarPrices';
import type { InflationIndexType } from '@/lib/monetaryAdjustment';
import { useAuth } from '@/contexts/AuthContext';
import { priceResearchService, type PriceResearchSourceMode } from '@/services/priceResearch';
import {
  marketSearchService,
  type ExtensionBridgeStatus,
  type ExtensionCapturedQuotePayload,
} from '@/services/marketSearch';
import { atasRegistroPrecosService, type AtaVigenteMatch } from '@/services/atasRegistroPrecos';
import { SupplierEmailDialog } from '@/components/price-research/SupplierEmailDialog';
import { PriceBasketSidebar } from '@/components/price-research/PriceBasketSidebar';
import { MarketSearchDrawer } from '@/components/price-research/MarketSearchDrawer';
import { LocalSupplierDrawer } from '@/components/price-research/LocalSupplierDrawer';
import { ReportExportDrawer } from '@/components/price-research/ReportExportDrawer';
import { SavedResearchesDrawer } from '@/components/price-research/SavedResearchesDrawer';
import {
  applyMonetaryAdjustmentToItem,
  buildAtaVigenteCandidate,
  createBlankResearchItem,
  detectQueryKind,
  EMPTY_INLINE_FILTERS,
  extractUniqueUfs,
  extractUniqueUnits,
  filterWorkbenchResults,
  formatCurrencyBrl,
  formatShortDate,
  inferCatalogTypeFromText,
  resolveDirectPncpUrl,
  type WorkbenchInlineFilters,
} from '@/components/price-research/priceResearchWorkbench';

const todayIso = () => new Date().toISOString().slice(0, 10);

const DEFAULT_METHODOLOGY_JUSTIFICATION =
  'A mediana foi adotada por reduzir o efeito de valores extremos, após análise crítica da comparabilidade das especificações, unidades e quantidades (IN SEGES/ME nº 65/2021).';

type ResultSortMode = 'relevance' | 'price_asc' | 'price_desc' | 'date_desc';
type ItemSearchStage = 'queued' | 'searching' | 'reviewing';
/** `stages` só guarda os itens que ainda não ficaram prontos. */
type SearchProgress = { total: number; isFirstSearch: boolean; stages: Record<string, ItemSearchStage> };

const SEARCH_STAGE_LABELS: Record<ItemSearchStage, string> = {
  queued: 'Na fila',
  searching: 'Buscando',
  reviewing: 'Gemini conferindo',
};

function SearchProgressCard({ progress }: { progress: SearchProgress }) {
  const stages = Object.values(progress.stages);
  const reviewing = stages.filter((stage) => stage === 'reviewing').length;
  const searched = progress.total - (stages.length - reviewing);
  const isReviewing = searched === progress.total && reviewing > 0;
  const labelItems = (count: number) => (count === 1 ? 'item' : 'itens');
  return (
    <div role="status" className="rounded-xl border border-primary/30 bg-primary/5 p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-foreground">
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
        {isReviewing
          ? `Gemini conferindo os preços de ${reviewing} ${labelItems(reviewing)}`
          : `Buscando preços: ${searched} de ${progress.total} ${labelItems(progress.total)}`}
      </p>
      <Progress
        className="mt-2.5 h-2"
        value={Math.max(4, (searched / Math.max(1, progress.total)) * 85)}
        aria-label="Andamento da busca"
      />
    </div>
  );
}

type ItemWorkbenchSession = {
  query: string;
  vitrine: PriceResearchCandidate[];
  sourceUsed: PriceResearchSourceMode;
  atasMatches: AtaVigenteMatch[];
  catalogSuggestions: PriceCatalogSuggestion[];
  inlineFilters: WorkbenchInlineFilters;
  advancedFilters: PriceResearchSearchFilters;
};

function createEmptySession(initialQuery = '', sourceUsed: PriceResearchSourceMode = 'local'): ItemWorkbenchSession {
  return {
    query: initialQuery,
    vitrine: [],
    sourceUsed,
    atasMatches: [],
    catalogSuggestions: [],
    inlineFilters: { ...EMPTY_INLINE_FILTERS },
    advancedFilters: {},
  };
}

export default function PesquisaPrecos() {
  const { user, userOrg, userCampus } = useAuth();
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const consumedPcaDraft = useRef(false);

  // Metadados da pesquisa (pré-preenchidos automaticamente; editáveis sob demanda no Drawer de Relatório)
  const defaultResponsible = useMemo(() => {
    const metaName = (user?.user_metadata as { full_name?: string; name?: string } | undefined)?.full_name
      || (user?.user_metadata as { name?: string } | undefined)?.name
      || '';
    return metaName || user?.email || '';
  }, [user]);

  const defaultCampusLabel = useMemo(
    () => (userCampus?.nome ? `Campus ${userCampus.nome}` : 'Campus Currais Novos'),
    [userCampus?.nome],
  );

  const [researchId, setResearchId] = useState<string | undefined>();
  const [title, setTitle] = useState('');
  const [processNumber, setProcessNumber] = useState('');
  const [objectDescription, setObjectDescription] = useState('');
  const [responsibleName, setResponsibleName] = useState('');
  const [institutionName, setInstitutionName] = useState('Instituto Federal do Rio Grande do Norte');
  const [institutionUnit, setInstitutionUnit] = useState('Campus Currais Novos');
  const [institutionDetails, setInstitutionDetails] = useState('');
  const [institutionLogo, setInstitutionLogo] = useState('');
  const [reportServers, setReportServers] = useState<PriceResearchReportServer[]>([]);
  const [researchDate, setResearchDate] = useState(todayIso);
  const [method, setMethod] = useState<PriceResearchMethod>('median');
  const [methodologyJustification, setMethodologyJustification] = useState(DEFAULT_METHODOLOGY_JUSTIFICATION);
  const [notes, setNotes] = useState('');
  const [sourceFile, setSourceFile] = useState('');

  // Sincroniza defaults de usuário e campus assim que o AuthContext carrega (sem sobrescrever edição manual)
  useEffect(() => {
    if (!responsibleName && defaultResponsible) {
      setResponsibleName(defaultResponsible);
    }
  }, [defaultResponsible, responsibleName]);

  useEffect(() => {
    if (defaultCampusLabel && institutionUnit === 'Campus Currais Novos' && defaultCampusLabel !== 'Campus Currais Novos') {
      setInstitutionUnit(defaultCampusLabel);
    }
  }, [defaultCampusLabel, institutionUnit]);

  // Itens da pesquisa (começa pronto com 1 item para busca imediata)
  const [items, setItems] = useState<PriceResearchItem[]>(() => [createBlankResearchItem('1')]);
  const [activeItemId, setActiveItemId] = useState<string>(() => '');
  const [sessionsByItem, setSessionsByItem] = useState<Record<string, ItemWorkbenchSession>>({});

  // Garante que activeItemId sempre aponte para um item válido
  const resolvedActiveItemId = useMemo(() => {
    if (activeItemId && items.some((i) => i.localId === activeItemId)) return activeItemId;
    return items[0]?.localId ?? '';
  }, [activeItemId, items]);

  const activeItem = useMemo(
    () => items.find((i) => i.localId === resolvedActiveItemId) ?? items[0],
    [items, resolvedActiveItemId],
  );

  const activeSession = useMemo(
    () => (activeItem ? sessionsByItem[activeItem.localId] ?? createEmptySession(activeItem.description || activeItem.catalogCode) : createEmptySession()),
    [activeItem, sessionsByItem],
  );

  // Estados de interface
  const [sortMode, setSortMode] = useState<ResultSortMode>('relevance');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isSearchingLive, setIsSearchingLive] = useState(false);
  const [searchProgress, setSearchProgress] = useState<SearchProgress | null>(null);
  const [isSuggestingCatalog, setIsSuggestingCatalog] = useState(false);
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [loadingResearchId, setLoadingResearchId] = useState<string>();
  const [deletingResearchId, setDeletingResearchId] = useState<string | null>(null);

  // Atualização monetária
  const [globalAdjustmentEnabled, setGlobalAdjustmentEnabled] = useState(false);
  const [globalAdjustmentIndex, setGlobalAdjustmentIndex] = useState<InflationIndexType | 'manual'>('IPCA');
  const [globalAdjustmentManualRate, setGlobalAdjustmentManualRate] = useState('0');

  // Drawers e modais
  const [isSavedDrawerOpen, setIsSavedDrawerOpen] = useState(false);
  const [isMarketDrawerOpen, setIsMarketDrawerOpen] = useState(false);
  const [isLocalSupplierDrawerOpen, setIsLocalSupplierDrawerOpen] = useState(false);
  const [isReportDrawerOpen, setIsReportDrawerOpen] = useState(false);
  const [isEmailDialogOpen, setIsEmailDialogOpen] = useState(false);
  const [previewEvidenceCandidate, setPreviewEvidenceCandidate] = useState<PriceResearchCandidate | null>(null);

  // Status da Extensão SIAGES
  const [extensionStatus, setExtensionStatus] = useState<ExtensionBridgeStatus>({ available: false, capabilities: [] });

  useEffect(() => {
    let active = true;
    void marketSearchService.detectExtension(800).then((status) => {
      if (active) setExtensionStatus(status);
    });
    return () => {
      active = false;
    };
  }, []);

  // Consultas de apoio (Base Local RN e Pesquisas Salvas)
  const localBaseStatusQuery = useQuery({
    queryKey: ['price-research-local-base-status'],
    queryFn: () => priceResearchService.getLocalBaseStatus(),
    staleTime: 60_000,
  });

  const savedResearchesQuery = useQuery({
    queryKey: ['price-researches'],
    queryFn: () => priceResearchService.listRecent(),
    staleTime: 30_000,
  });

  const updateActiveSession = useCallback(
    (itemId: string, updater: (prev: ItemWorkbenchSession) => ItemWorkbenchSession) => {
      setSessionsByItem((current) => {
        const base = current[itemId] ?? createEmptySession();
        return { ...current, [itemId]: updater(base) };
      });
    },
    [],
  );

  const updateItem = useCallback((itemId: string, patch: Partial<PriceResearchItem>) => {
    setItems((current) =>
      current.map((item) => (item.localId === itemId ? { ...item, ...patch } : item)),
    );
  }, []);

  const applyAdjustmentIfEnabled = useCallback(
    (item: PriceResearchItem): PriceResearchItem =>
      globalAdjustmentEnabled
        ? applyMonetaryAdjustmentToItem(
            item,
            true,
            globalAdjustmentIndex,
            globalAdjustmentManualRate,
            todayIso(),
          )
        : item,
    [globalAdjustmentEnabled, globalAdjustmentIndex, globalAdjustmentManualRate],
  );

  const addCandidateToItem = useCallback(
    (itemId: string, candidate: PriceResearchCandidate) => {
      setItems((current) =>
        current.map((item) => {
          if (item.localId !== itemId) return item;
          if (item.candidates.some((c) => c.id === candidate.id)) return item;
          return applyAdjustmentIfEnabled({
            ...item,
            candidates: [...item.candidates, { ...candidate, selected: true, exclusionReason: '' }],
          });
        }),
      );
    },
    [applyAdjustmentIfEnabled],
  );

  const updateCandidateInItem = useCallback(
    (itemId: string, candidateId: string, patch: Partial<PriceResearchCandidate>) => {
      setItems((current) =>
        current.map((item) => {
          if (item.localId !== itemId) return item;
          return {
            ...item,
            candidates: item.candidates.map((c) => (c.id === candidateId ? { ...c, ...patch } : c)),
          };
        }),
      );
    },
    [],
  );

  const removeCandidateFromItem = useCallback((itemId: string, candidateId: string) => {
    setItems((current) =>
      current.map((item) => {
        if (item.localId !== itemId) return item;
        return {
          ...item,
          candidates: item.candidates.filter((c) => c.id !== candidateId),
        };
      }),
    );
  }, []);

  // Sugestão inteligente de CATMAT/CATSER (catálogo local + classe do PCA + ordenação pelo Gemini)
  const suggestCatalogForItems = useCallback(
    async (targetItems: PriceResearchItem[]) => {
      if (targetItems.length === 0) return;
      setIsSuggestingCatalog(true);
      const groups: Parameters<typeof priceResearchService.suggestCatalogCodes>[0] = [];
      try {
        for (const item of targetItems) {
          if (needsProductDescription(item)) {
            updateItem(item.localId, {
              catalogMatchStatus: 'idle',
              catalogMatchError: `O PCA só informa a classe "${item.catalogClass}". Escreva qual é o ${item.catalogType === 'service' ? 'serviço' : 'produto'} e clique em Sugerir códigos.`,
            });
            continue;
          }
          if (item.description.trim().length < 2) continue;

          updateItem(item.localId, { catalogMatchStatus: 'searching', catalogMatchError: undefined });
          const suggestions = item.catalogClass
            ? await findCatalogSuggestions(item.description, item.catalogType, 50, item.catalogClass).catch(() => [])
            : await findCatalogSuggestions(item.description, item.catalogType, 30).catch(() => []);

          updateItem(item.localId, {
            catalogMatchStatus: 'success',
            catalogSuggestions: suggestions,
            catalogMatchError: suggestions.length === 0
              ? 'Nenhum código semelhante foi localizado. Revise a descrição ou troque o catálogo.'
              : undefined,
          });
          updateActiveSession(item.localId, (prev) => ({
            ...prev,
            catalogSuggestions: suggestions,
          }));

          if (suggestions.length > 1) {
            groups.push({
              localId: item.localId,
              target: item.description,
              materials: suggestions
                .slice(0, item.catalogType === 'service' ? 60 : 30)
                .map(({ code, description }) => ({ catalogCode: code, description })),
            });
          }
        }

        if (groups.length === 0) return;

        const picksByItem = await priceResearchService.suggestCatalogCodes(groups).catch(() => null);
        if (!picksByItem) return;

        for (const group of groups) {
          const picks = picksByItem.get(group.localId);
          if (!picks?.length) continue;

          setItems((current) =>
            current.map((item) => {
              if (item.localId !== group.localId || !item.catalogSuggestions?.length || group.target !== item.description) {
                return item;
              }
              const byCode = new Map(item.catalogSuggestions.map((s) => [s.code, s]));
              const preferred = picks.flatMap(({ catalogCode, reason }) => {
                const match = byCode.get(catalogCode);
                byCode.delete(catalogCode);
                return match ? [{ ...match, aiReason: reason || 'Corresponde à descrição.' }] : [];
              });
              const reordered = [...preferred, ...byCode.values()];
              updateActiveSession(item.localId, (prev) => ({
                ...prev,
                catalogSuggestions: reordered,
              }));
              return { ...item, catalogSuggestions: reordered };
            }),
          );
        }
      } finally {
        setIsSuggestingCatalog(false);
      }
    },
    [updateActiveSession, updateItem],
  );

  /** Uma linha do PCA sem código pode representar mais de um produto/serviço da mesma classe. */
  const addSuggestionAsItem = useCallback(
    (sourceItem: PriceResearchItem, suggestion: PriceCatalogSuggestion) => {
      const nextId = `${sourceItem.localId}-${suggestion.code}-${Date.now().toString(36)}`;
      setItems((current) => [
        ...current,
        {
          ...sourceItem,
          localId: nextId,
          itemNumber: String(current.length + 1),
          description: suggestion.description,
          catalogType: suggestion.catalogType,
          catalogCode: suggestion.code,
          quantity: sourceItem.quantity > 0 ? sourceItem.quantity : 1,
          targetCapacity: null,
          targetMeasureUnit: null,
          packagingOptions: undefined,
          referenceUnitCost: null,
          candidates: [],
          searchStatus: 'idle',
          searchError: undefined,
          catalogSuggestions: [],
        },
      ]);
      setSessionsByItem((prev) => ({
        ...prev,
        [nextId]: createEmptySession(suggestion.description, 'live'),
      }));
      toast.success(`Item ${suggestion.code} adicionado à pesquisa.`);
    },
    [],
  );

  // Busca em lote com andamento progressivo no topo + revisão do Gemini em materiais/serviços parecidos (PRs #222–#229)
  const runBatchSearch = useCallback(
    async (
      targetItems: PriceResearchItem[],
      sourceMode: PriceResearchSourceMode = 'live',
      options: { autoPopulateBasket?: boolean; filters?: PriceResearchSearchFilters } = {},
    ) => {
      const autoPopulateBasket = options.autoPopulateBasket ?? true;
      const toSearch = targetItems.filter((item) =>
        sourceMode === 'local'
          ? /^\d{4,9}$/.test(item.catalogCode) || item.description.trim().length >= 2
          : /^\d{4,9}$/.test(item.catalogCode),
      );
      if (toSearch.length === 0) return;

      if (sourceMode === 'live') setIsSearchingLive(true);
      else setIsSearching(true);

      const isFirstSearch = targetItems.every((item) => item.candidates.length === 0);
      setSearchProgress({
        total: toSearch.length,
        isFirstSearch,
        stages: Object.fromEntries(toSearch.map(({ localId }) => [localId, 'queued' as const])),
      });

      const setStage = (localId: string, stage: ItemSearchStage | null) =>
        setSearchProgress((current) => {
          if (!current) return current;
          const { [localId]: _prev, ...others } = current.stages;
          return { ...current, stages: stage ? { ...others, [localId]: stage } : others };
        });

      setItems((current) =>
        current.map((item) =>
          toSearch.some((t) => t.localId === item.localId)
            ? { ...item, searchStatus: 'searching', searchError: undefined }
            : item,
        ),
      );

      const pendingSimilar: Array<{ item: PriceResearchItem; exactCandidates: PriceResearchCandidate[] } & SimilarSearch> = [];
      let totalFound = 0;
      let anySuccess = false;
      const queue = [...toSearch];
      const concurrency = 3;

      const worker = async () => {
        while (queue.length > 0) {
          const item = queue.shift();
          if (!item) break;
          setStage(item.localId, 'searching');
          try {
            const [results, atasMatches] = await Promise.all([
              priceResearchService.search([item], options.filters ?? {}, { sourceMode }),
              atasRegistroPrecosService
                .findVigentesParaPesquisa({
                  query: item.description,
                  catalogCode: item.catalogCode,
                  limit: 6,
                })
                .catch(() => [] as AtaVigenteMatch[]),
            ]);
            const result = results[0];
            const exactCandidates = result?.candidates ?? [];
            const packagingPatch = result?.packaging
              ? {
                  unit: result.packaging.unit ?? (item.unit || result.packaging.options[0]?.unit || item.unit),
                  targetCapacity: result.packaging.capacity,
                  targetMeasureUnit: result.packaging.measureUnit,
                  packagingOptions: result.packaging.options,
                }
              : {};

            const updatedItem: PriceResearchItem = applyAdjustmentIfEnabled({
              ...item,
              ...packagingPatch,
              candidates: autoPopulateBasket ? exactCandidates : item.candidates,
              searchStatus: result?.error ? 'error' : 'success',
              searchError: result?.error,
            });

            if (updatedItem.searchStatus === 'success') {
              anySuccess = true;
              totalFound += exactCandidates.length;
            }

            if (result?.similar) {
              pendingSimilar.push({ item: updatedItem, exactCandidates, ...result.similar });
              setStage(item.localId, 'reviewing');
            } else {
              setStage(item.localId, null);
            }

            setItems((current) => current.map((x) => (x.localId === item.localId ? updatedItem : x)));
            updateActiveSession(item.localId, (prev) => ({
              ...prev,
              query: prev.query || item.description || item.catalogCode,
              vitrine: exactCandidates,
              sourceUsed: sourceMode,
              atasMatches,
            }));
          } catch (error) {
            setStage(item.localId, null);
            const errMsg = error instanceof Error ? error.message : 'Falha na pesquisa.';
            toast.error(errMsg);
            updateItem(item.localId, { searchStatus: 'error', searchError: errMsg });
          }
        }
      };

      try {
        await Promise.all(
          Array.from({ length: Math.min(concurrency, toSearch.length) }, () => worker()),
        );

        if (pendingSimilar.length > 0) {
          const reviews = await priceResearchService
            .reviewSimilar(
              pendingSimilar.map(({ item, kind, target, materials }) => ({
                localId: item.localId,
                kind,
                target,
                materials,
              })),
            )
            .catch(() => new Map<string, never>());

          for (const entry of pendingSimilar) {
            const { item, exactCandidates, kind, target, materials } = entry;
            const similar = buildSimilarCandidates({ kind, target, materials }, reviews.get(item.localId) ?? null);
            const combined = [...exactCandidates, ...similar];
            totalFound += similar.length;
            if (combined.length > 0) anySuccess = true;

            const finalItem: PriceResearchItem = applyAdjustmentIfEnabled(
              combined.length > 0
                ? {
                    ...item,
                    candidates: autoPopulateBasket ? combined : item.candidates,
                    searchStatus: 'success',
                    searchError: undefined,
                  }
                : {
                    ...item,
                    searchStatus: 'error',
                    searchError: 'Nenhum preço nos últimos 12 meses para este CATMAT. Os materiais parecidos não servem para este item.',
                  },
            );

            setStage(item.localId, null);
            setItems((current) => current.map((x) => (x.localId === item.localId ? finalItem : x)));
            updateActiveSession(item.localId, (prev) => ({
              ...prev,
              vitrine: combined,
              sourceUsed: sourceMode,
            }));
          }

          const unrecognized = pendingSimilar.filter(({ item, kind }) =>
            isServiceUnrecognized({ kind }, reviews.get(item.localId)),
          );
          if (unrecognized.length > 0) {
            toast.warning(
              `O Gemini não reconheceu o serviço nas compras encontradas (item ${unrecognized.map(({ item }) => item.itemNumber).join(', ')}). Descreva melhor o serviço e busque de novo.`,
            );
          }
          if (reviews.size < pendingSimilar.length) {
            toast.info('O Gemini não avaliou todos os itens. Nesses, entraram os preços de descrição mais próxima.');
          }
        }

        if (anySuccess) {
          toast.success(`${totalFound} referência(s) oficial(is) encontrada(s).`);
        }
      } finally {
        setIsSearching(false);
        setIsSearchingLive(false);
        setSearchProgress(null);
      }
    },
    [applyAdjustmentIfEnabled, updateActiveSession, updateItem],
  );

  // Itens marcados no PCA chegam pelo estado da navegação: abre a bancada preenchida e busca ao vivo (PRs #222–#229)
  useEffect(() => {
    const draft = readPcaPriceResearchDraft(location.state);
    if (!draft || consumedPcaDraft.current) return;
    consumedPcaDraft.current = true;

    setResearchId(undefined);
    setTitle(draft.objectDescription);
    setProcessNumber('');
    setObjectDescription(draft.objectDescription);
    setInstitutionUnit(draft.institutionUnit);
    setSourceFile(draft.sourceFile);
    setNotes('');
    setMethod('median');
    setMethodologyJustification(DEFAULT_METHODOLOGY_JUSTIFICATION);
    setResearchDate(todayIso());
    setItems(draft.items);
    setActiveItemId(draft.items[0].localId);

    const nextSessions: Record<string, ItemWorkbenchSession> = {};
    for (const item of draft.items) {
      nextSessions[item.localId] = createEmptySession(item.description || item.catalogCode, 'live');
    }
    setSessionsByItem(nextSessions);

    toast.success(`${draft.items.length} item(ns) do PCA na pesquisa.`);
    const withoutCode = draft.items.filter((item) => !item.catalogCode);
    if (withoutCode.length > 0) {
      toast.info(`${withoutCode.length} item(ns) sem código no PCA. Diga o que é cada um para ver os códigos sugeridos.`);
      void suggestCatalogForItems(withoutCode);
    }

    const withoutUnit = draft.items.filter((item) => item.catalogType === 'material' && item.catalogCode && !item.unit).length;
    if (withoutUnit > 0) {
      toast.info(`${withoutUnit} item(ns) sem unidade no PCA. Usei a unidade mais comum nas compras; confira em cada item.`);
    }

    const withCode = draft.items.filter((item) => /^\d{4,9}$/.test(item.catalogCode));
    if (withCode.length > 0) {
      void runBatchSearch(withCode, 'live', { autoPopulateBasket: true });
    }

    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location.pathname, location.search, location.state, navigate, runBatchSearch, suggestCatalogForItems]);

  // Recebe capturas enviadas pela Extensão SIAGES a partir de qualquer aba de loja
  useEffect(() => {
    if (!activeItem) return;
    const unsubscribe = marketSearchService.subscribeCapturedQuotes(
      async (payload: ExtensionCapturedQuotePayload) => {
        try {
          const imageUrl = payload.dataUrl
            ? await marketSearchService.uploadEvidenceDataUrl(payload.dataUrl)
            : undefined;
          const freightTotal = payload.freight?.status !== 'pending' && payload.freight?.total != null
            ? payload.freight.total
            : undefined;
          const unitPrice = payload.price && payload.price > 0 ? payload.price : 0;
          const candidate: PriceResearchCandidate = {
            id: `ext-capture-${crypto.randomUUID()}`,
            sourceType: (['amazon', 'mercadolivre', 'magalu', 'kalunga', 'kabum', 'americanas', 'casasbahia', 'dell', 'lenovo'].includes(payload.provider)
              ? payload.provider
              : 'web') as PriceResearchCandidate['sourceType'],
            sourceLabel: payload.displayLink || payload.provider || 'Internet',
            sourceUrl: payload.url,
            displayLink: payload.displayLink,
            evidenceImage: imageUrl,
            evidenceCapturedAt: payload.capturedAt || new Date().toISOString(),
            freightCost: freightTotal,
            purchaseId: 'E-COMMERCE',
            purchaseItemId: 'EXTENSAO',
            purchaseDate: todayIso(),
            resultDate: todayIso(),
            supplierDocument: null,
            supplierName: payload.displayLink || payload.provider || 'Loja Online',
            agencyCode: 'INTERNET',
            agencyName: payload.displayLink || payload.provider || 'Internet',
            state: null,
            municipality: null,
            description: payload.title || activeItem.description || 'Oferta capturada pela Extensão SIAGES',
            detailedDescription: null,
            brand: null,
            quantity: 1,
            originalUnitPrice: unitPrice,
            comparableUnitPrice: unitPrice + (freightTotal ?? 0),
            originalUnitLabel: 'UN',
            unitCompatible: true,
            aiScore: 100,
            aiReason: 'Capturado em 1 clique pela Extensão SIAGES (IN 65/2021, art. 5º, III)',
            selected: true,
            exclusionReason: '',
            rawData: { viaExtension: true, url: payload.url },
          };
          addCandidateToItem(activeItem.localId, candidate);
          toast.success(`Cotação capturada pela Extensão SIAGES (${candidate.sourceLabel}) adicionada à cesta.`);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : 'Falha ao importar captura da extensão.');
        }
      },
    );
    return unsubscribe;
  }, [activeItem, addCandidateToItem]);

  // Busca principal do item ativo (Base Local RN por padrão, ou Compras.gov.br ao vivo sob demanda)
  const executeSearch = useCallback(
    async (
      sourceMode: PriceResearchSourceMode,
      overrides?: {
        query?: string;
        catalogCode?: string;
        catalogType?: PriceResearchCatalogType;
        unit?: string;
        targetCapacity?: number | null;
        targetMeasureUnit?: string | null;
      },
    ) => {
      if (!activeItem) return;
      const rawQuery = (overrides?.query ?? activeSession.query ?? activeItem.description).trim();
      const detected = detectQueryKind(rawQuery);
      const effectiveCode = overrides?.catalogCode ?? (detected.isCatalogCode ? detected.cleanCode : activeItem.catalogCode);
      const effectiveDescription = detected.isCatalogCode
        ? (activeItem.description || `Item ${effectiveCode}`)
        : (rawQuery || activeItem.description);
      const effectiveType = overrides?.catalogType ?? (activeItem.catalogType || (rawQuery ? inferCatalogTypeFromText(rawQuery) : 'material'));

      if (sourceMode === 'local' && !effectiveCode && effectiveDescription.trim().length < 2) {
        toast.error('Digite o que deseja pesquisar (ex.: cadeira, papel A4) ou informe um código CATMAT/CATSER.');
        return;
      }

      // Para ampliar no Compras.gov.br ao vivo, tenta resolver automaticamente o melhor CATMAT/CATSER se ainda não houver um
      let codeForLive = effectiveCode;
      let resolvedSuggestions = activeSession.catalogSuggestions;
      if (sourceMode === 'live' && !/^\d{4,9}$/.test(codeForLive)) {
        const suggestions = activeItem.catalogClass
          ? await findCatalogSuggestions(effectiveDescription, effectiveType, 30, activeItem.catalogClass).catch(() => [])
          : await findCatalogSuggestions(effectiveDescription, effectiveType, 8).catch(() => []);
        resolvedSuggestions = suggestions;
        if (suggestions.length > 0) {
          codeForLive = suggestions[0].code;
        } else {
          toast.error('Para ampliar no Compras.gov.br ao vivo, selecione uma sugestão de CATMAT/CATSER abaixo da busca.');
          return;
        }
      }

      const itemId = activeItem.localId;
      if (sourceMode === 'live') setIsSearchingLive(true);
      else setIsSearching(true);

      const searchPayloadItem: PriceResearchItem = {
        ...activeItem,
        description: effectiveDescription,
        catalogCode: sourceMode === 'live' ? codeForLive : effectiveCode,
        catalogType: effectiveType,
        ...(overrides?.unit !== undefined ? { unit: overrides.unit } : {}),
        ...(overrides?.targetCapacity !== undefined ? { targetCapacity: overrides.targetCapacity } : {}),
        ...(overrides?.targetMeasureUnit !== undefined ? { targetMeasureUnit: overrides.targetMeasureUnit } : {}),
      };

      updateItem(itemId, {
        description: searchPayloadItem.description,
        catalogCode: searchPayloadItem.catalogCode,
        catalogType: searchPayloadItem.catalogType,
        unit: searchPayloadItem.unit,
        targetCapacity: searchPayloadItem.targetCapacity,
        targetMeasureUnit: searchPayloadItem.targetMeasureUnit,
        searchStatus: 'searching',
        searchError: undefined,
      });

      try {
        const searchOptions = sourceMode === 'local'
          ? { sourceMode, useAi: false }
          : { sourceMode };
        const [priceResults, catalogMatches, atasMatches] = await Promise.all([
          priceResearchService.search([searchPayloadItem], {}, searchOptions),
          !detected.isCatalogCode && effectiveDescription.trim().length >= 3
            ? findCatalogSuggestions(
                effectiveDescription,
                effectiveType,
                activeItem.catalogClass ? 30 : 6,
                activeItem.catalogClass,
              ).catch(() => resolvedSuggestions)
            : Promise.resolve(resolvedSuggestions),
          atasRegistroPrecosService
            .findVigentesParaPesquisa({
              query: detected.isCatalogCode ? undefined : effectiveDescription,
              catalogCode: searchPayloadItem.catalogCode,
              limit: 6,
            })
            .catch(() => [] as AtaVigenteMatch[]),
        ]);

        const first = priceResults[0];
        let vitrineCandidates = (first?.candidates ?? []).map((c) => ({ ...c, selected: false }));

        if (sourceMode === 'live' && first?.similar) {
          const reviews = await priceResearchService
            .reviewSimilar([{ localId: itemId, ...first.similar }])
            .catch(() => new Map<string, never>());
          const similarCandidates = buildSimilarCandidates(first.similar, reviews.get(itemId) ?? null);
          vitrineCandidates = [...vitrineCandidates, ...similarCandidates.map((c) => ({ ...c, selected: false }))];

          if (isServiceUnrecognized({ kind: first.similar.kind }, reviews.get(itemId))) {
            toast.warning('O Gemini não reconheceu o serviço nas compras encontradas. Descreva melhor o serviço e busque de novo.');
          }
        }

        const packagingPatch = first?.packaging
          ? {
              unit: first.packaging.unit ?? (searchPayloadItem.unit || first.packaging.options[0]?.unit || searchPayloadItem.unit),
              targetCapacity: first.packaging.capacity,
              targetMeasureUnit: first.packaging.measureUnit,
              packagingOptions: first.packaging.options,
            }
          : {};

        updateItem(itemId, {
          ...packagingPatch,
          searchStatus: first?.error ? 'error' : 'success',
          searchError: first?.error,
        });

        updateActiveSession(itemId, (prev) => ({
          ...prev,
          query: rawQuery || effectiveDescription,
          vitrine: vitrineCandidates,
          sourceUsed: sourceMode,
          atasMatches,
          catalogSuggestions: catalogMatches,
        }));

        if (!objectDescription.trim() && effectiveDescription.trim()) {
          setObjectDescription(effectiveDescription.trim());
          setTitle(effectiveDescription.trim());
        }

        if (first?.error) {
          toast.error(first.error);
        } else if (vitrineCandidates.length === 0) {
          toast.info(
            sourceMode === 'local'
              ? 'Nenhuma referência na Base Local RN para este termo. Experimente "Ampliar no Compras.gov.br" ou pesquisar em Lojas.'
              : 'Nenhuma referência retornada pelo Compras.gov.br para este código.',
          );
        } else {
          toast.success(
            `${vitrineCandidates.length} referência(s) encontrada(s) ${sourceMode === 'local' ? 'na Base Local RN' : 'no Compras.gov.br'}. Clique em "+ Usar preço" nas comparáveis.`,
          );
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Erro ao consultar preços.';
        updateItem(itemId, { searchStatus: 'error', searchError: message });
        toast.error(message);
      } finally {
        setIsSearching(false);
        setIsSearchingLive(false);
      }
    },
    [activeItem, activeSession.catalogSuggestions, activeSession.query, objectDescription, updateActiveSession, updateItem],
  );

  // Troca de unidade/embalagem comparada (PR #224 / #226)
  const handleSelectPackaging = (option: PackagingOption) => {
    if (!activeItem) return;
    void executeSearch('live', {
      unit: option.unit,
      targetCapacity: option.capacity || null,
      targetMeasureUnit: option.measureUnit || null,
    });
  };

  // Importação opcional de planilha XLSX/CSV/PDF
  const handleImportSpreadsheet = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setIsParsingFile(true);
    try {
      const parsed = await parsePriceResearchFile(file);
      setItems(parsed);
      setActiveItemId(parsed[0].localId);
      setSourceFile(file.name);
      const nextSessions: Record<string, ItemWorkbenchSession> = {};
      for (const item of parsed) {
        nextSessions[item.localId] = createEmptySession(item.description || item.catalogCode);
      }
      setSessionsByItem(nextSessions);
      if (!objectDescription.trim()) {
        const cleanFileTitle = file.name.replace(/\.[^.]+$/, '');
        setObjectDescription(cleanFileTitle);
        setTitle(cleanFileTitle);
      }
      toast.success(`${parsed.length} item(ns) importado(s). Selecione um item e clique em Buscar.`);
      const missingCodes = parsed.filter((item) => !item.catalogCode);
      if (missingCodes.length > 0) {
        void suggestCatalogForItems(missingCodes);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível ler o arquivo.');
    } finally {
      setIsParsingFile(false);
      event.target.value = '';
    }
  };

  // Gerenciamento de múltiplos itens
  const handleAddItem = () => {
    const nextNumber = String(items.length + 1);
    const created = createBlankResearchItem(nextNumber);
    setItems((prev) => [...prev, created]);
    setActiveItemId(created.localId);
    setSessionsByItem((prev) => ({ ...prev, [created.localId]: createEmptySession() }));
  };

  const handleRemoveItem = (itemId: string) => {
    if (items.length <= 1) {
      const reset = createBlankResearchItem('1');
      setItems([reset]);
      setActiveItemId(reset.localId);
      setSessionsByItem({ [reset.localId]: createEmptySession() });
      return;
    }
    const remaining = items
      .filter((i) => i.localId !== itemId)
      .map((item, idx) => ({ ...item, itemNumber: String(idx + 1) }));
    setItems(remaining);
    if (resolvedActiveItemId === itemId) {
      setActiveItemId(remaining[0].localId);
    }
  };

  const handleStartNewResearch = () => {
    const fresh = createBlankResearchItem('1');
    setResearchId(undefined);
    setTitle('');
    setProcessNumber('');
    setObjectDescription('');
    setResponsibleName(defaultResponsible);
    setInstitutionUnit(defaultCampusLabel);
    setNotes('');
    setSourceFile('');
    setMethod('median');
    setMethodologyJustification(DEFAULT_METHODOLOGY_JUSTIFICATION);
    setResearchDate(todayIso());
    setItems([fresh]);
    setActiveItemId(fresh.localId);
    setSessionsByItem({ [fresh.localId]: createEmptySession() });
    toast.info('Nova bancada de pesquisa iniciada.');
  };

  const handleLoadResearch = async (id: string) => {
    setLoadingResearchId(id);
    try {
      const record = await priceResearchService.getById(id);
      if (!record) {
        toast.error('Pesquisa não encontrada.');
        return;
      }
      const loadedItems = record.items.length > 0 ? record.items : [createBlankResearchItem('1')];
      setResearchId(record.id);
      setTitle(record.title);
      setProcessNumber(record.processNumber);
      setObjectDescription(record.objectDescription);
      setResponsibleName(record.responsibleName || defaultResponsible);
      setInstitutionName(record.institutionName || 'Instituto Federal do Rio Grande do Norte');
      setInstitutionUnit(record.institutionUnit || defaultCampusLabel);
      setInstitutionDetails(record.institutionDetails || '');
      setInstitutionLogo(record.institutionLogo || '');
      setReportServers(record.reportServers ?? []);
      setResearchDate(record.researchDate || todayIso());
      setMethod(record.method || 'median');
      setMethodologyJustification(record.methodologyJustification || DEFAULT_METHODOLOGY_JUSTIFICATION);
      setNotes(record.notes || '');
      setSourceFile(record.sourceFile || '');
      setItems(loadedItems);
      setActiveItemId(loadedItems[0].localId);
      const restoredSessions: Record<string, ItemWorkbenchSession> = {};
      for (const item of loadedItems) {
        restoredSessions[item.localId] = createEmptySession(item.description || item.catalogCode);
      }
      setSessionsByItem(restoredSessions);
      setIsSavedDrawerOpen(false);
      toast.success(`Pesquisa "${record.objectDescription || record.title}" carregada.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Falha ao carregar pesquisa.');
    } finally {
      setLoadingResearchId(undefined);
    }
  };

  const handleDeleteResearch = async (id: string) => {
    setDeletingResearchId(id);
    try {
      await priceResearchService.delete(id);
      await queryClient.invalidateQueries({ queryKey: ['price-researches'] });
      if (researchId === id) {
        handleStartNewResearch();
      }
      toast.success('Pesquisa removida.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível excluir.');
    } finally {
      setDeletingResearchId(null);
    }
  };

  // Dados consolidados do relatório
  const reportData = useMemo<PriceResearchReportData>(() => {
    const derivedObject = objectDescription.trim()
      || items.map((i) => i.description).filter(Boolean).slice(0, 2).join('; ')
      || 'Pesquisa de preços';
    return {
      title: title.trim() || derivedObject,
      processNumber,
      objectDescription: derivedObject,
      responsibleName: responsibleName.trim() || defaultResponsible || 'Servidor responsável',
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
      searchFilters: activeSession.advancedFilters,
      items,
    };
  }, [
    activeSession.advancedFilters,
    defaultResponsible,
    institutionDetails,
    institutionLogo,
    institutionName,
    institutionUnit,
    items,
    method,
    methodologyJustification,
    notes,
    objectDescription,
    processNumber,
    reportServers,
    researchDate,
    responsibleName,
    sourceFile,
    title,
  ]);

  const saveResearch = async (
    status: 'review' | 'completed' = 'review',
    silent = false,
  ): Promise<string | null> => {
    setIsSaving(true);
    try {
      const savedId = await priceResearchService.save(reportData, {
        id: researchId,
        status,
        orgId: userOrg?.id,
      });
      setResearchId(savedId);
      await queryClient.invalidateQueries({ queryKey: ['price-researches'] });
      if (!silent) {
        toast.success(status === 'completed' ? 'Pesquisa concluída e salva.' : 'Pesquisa salva.');
      }
      return savedId;
    } catch (error) {
      if (!silent) {
        toast.error(error instanceof Error ? error.message : 'Falha ao salvar pesquisa.');
      }
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  const buildAuthOptions = async (): Promise<PriceResearchAuthenticationOptions> => {
    const savedId = researchId ?? (await saveResearch('review', true)) ?? undefined;
    return {
      researchId: savedId,
      origin: typeof window !== 'undefined' ? window.location.origin : '',
      generatedAt: new Date().toISOString(),
      authenticationData: reportData,
    };
  };

  const handlePrintPdf = async () => {
    const authOptions = await buildAuthOptions();
    const html = buildPriceResearchReportHtml(reportData, authOptions);
    const popup = window.open('', '_blank', 'width=1100,height=800');
    if (!popup) {
      toast.error('Permita popups no navegador para abrir a visualização de impressão/PDF.');
      return;
    }
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    setTimeout(() => popup.print(), 350);
  };

  const handleExportHtml = async () => {
    const authOptions = await buildAuthOptions();
    exportPriceResearchHtml(reportData, authOptions);
    toast.success('Relatório HTML baixado.');
  };

  const handleExportWorkbook = async () => {
    const authOptions = await buildAuthOptions();
    await exportPriceResearchWorkbook(reportData, authOptions);
    toast.success('Planilha XLSX exportada.');
  };

  const handleExportCsv = async () => {
    const authOptions = await buildAuthOptions();
    exportPriceResearchCsvBundle(reportData, authOptions);
    toast.success('Pacote CSV exportado.');
  };

  const handleOpenEmailDialog = async () => {
    if (!researchId) {
      const savedId = await saveResearch('review', true);
      if (!savedId) {
        toast.error('Salve a pesquisa antes de disparar e-mails de cotação.');
        return;
      }
    }
    setIsEmailDialogOpen(true);
  };

  const handleUpdateMonetaryAdjustment = (
    enabled: boolean,
    index: InflationIndexType | 'manual',
    manualRate: string,
  ) => {
    setGlobalAdjustmentEnabled(enabled);
    setGlobalAdjustmentIndex(index);
    setGlobalAdjustmentManualRate(manualRate);
    const refDate = todayIso();
    setItems((current) =>
      current.map((item) => applyMonetaryAdjustmentToItem(item, enabled, index, manualRate, refDate)),
    );
  };

  // Vitrine filtrada e ordenada do item ativo
  const availableUnits = useMemo(() => extractUniqueUnits(activeSession.vitrine), [activeSession.vitrine]);
  const availableUfs = useMemo(() => extractUniqueUfs(activeSession.vitrine), [activeSession.vitrine]);

  const filteredVitrine = useMemo(() => {
    const list = filterWorkbenchResults(
      activeSession.vitrine,
      activeSession.inlineFilters,
      activeSession.advancedFilters,
    );
    if (sortMode === 'price_asc') {
      return [...list].sort((a, b) => a.comparableUnitPrice - b.comparableUnitPrice);
    }
    if (sortMode === 'price_desc') {
      return [...list].sort((a, b) => b.comparableUnitPrice - a.comparableUnitPrice);
    }
    if (sortMode === 'date_desc') {
      return [...list].sort((a, b) => (b.resultDate || b.purchaseDate || '').localeCompare(a.resultDate || a.purchaseDate || ''));
    }
    return list;
  }, [activeSession.advancedFilters, activeSession.inlineFilters, activeSession.vitrine, sortMode]);

  const basketCandidateIds = useMemo(
    () => new Set((activeItem?.candidates ?? []).map((c) => c.id)),
    [activeItem?.candidates],
  );

  const basketMarketUrls = useMemo(
    () => new Set((activeItem?.candidates ?? []).map((c) => c.sourceUrl).filter(Boolean)),
    [activeItem?.candidates],
  );

  const hasInlineFiltersActive = Boolean(
    activeSession.inlineFilters.uf
    || activeSession.inlineFilters.periodMonths !== 'all'
    || activeSession.inlineFilters.unit
    || activeSession.inlineFilters.priceMin
    || activeSession.inlineFilters.priceMax
    || activeSession.inlineFilters.agencyQuery
    || activeSession.inlineFilters.onlyUnitCompatible,
  );

  const activeCatalogSuggestions = activeItem?.catalogSuggestions?.length
    ? activeItem.catalogSuggestions
    : activeSession.catalogSuggestions;
  const servicePriceNote = activeItem ? getServicePriceNote(activeItem) : null;
  const activeNeedsDescription = activeItem ? needsProductDescription(activeItem) : false;
  const activeSearchStage = activeItem && searchProgress ? searchProgress.stages[activeItem.localId] : undefined;
  const localStatus = localBaseStatusQuery.data;

  return (
    <div className="space-y-4">
      <HeaderActions>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() => setIsSavedDrawerOpen(true)}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Minhas Pesquisas
            {(savedResearchesQuery.data?.length ?? 0) > 0 && (
              <Badge variant="secondary" className="ml-0.5 h-4 px-1.5 text-[10px]">
                {savedResearchesQuery.data?.length}
              </Badge>
            )}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.pdf"
            className="hidden"
            onChange={(e) => void handleImportSpreadsheet(e)}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={isParsingFile}
            onClick={() => fileInputRef.current?.click()}
          >
            {isParsingFile ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            Importar Planilha
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1 text-xs hidden sm:inline-flex"
            onClick={() => createPriceResearchTemplate()}
            title="Baixar planilha modelo XLSX"
          >
            <FileDown className="h-3.5 w-3.5" /> Modelo
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={isSaving}
            onClick={() => void saveResearch('review')}
          >
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Salvar
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 text-xs font-bold"
            onClick={() => setIsReportDrawerOpen(true)}
          >
            <FileText className="h-3.5 w-3.5" /> Gerar Relatório
          </Button>
        </div>
      </HeaderActions>

      {/* Andamento progressivo no topo durante busca em lote (PCA ou vários itens — PR #229) */}
      {searchProgress && <SearchProgressCard progress={searchProgress} />}

      {/* Trilho compacto de múltiplos itens (aparece quando há >1 item ou pesquisa vinda do PCA) */}
      {(items.length > 1 || sourceFile.startsWith('PCA ')) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {sourceFile && (
              <Badge variant="outline" className="border-primary/30 bg-primary/5 text-primary text-[10px] font-semibold">
                {sourceFile}
              </Badge>
            )}
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mr-1">
              Itens ({items.length}):
            </span>
            {items.map((item) => {
              const isCurrent = item.localId === activeItem?.localId;
              const selectedCount = item.candidates.filter((c) => c.selected).length;
              const stage = searchProgress?.stages[item.localId];
              return (
                <div
                  key={item.localId}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                    isCurrent
                      ? 'border-primary bg-primary/10 font-bold text-primary'
                      : 'border-border bg-muted/40 text-foreground hover:bg-muted'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveItemId(item.localId)}
                    className="inline-flex max-w-[220px] items-center gap-1.5 truncate"
                  >
                    <span className="truncate">
                      {item.itemNumber}. {item.description || 'Novo item'}
                    </span>
                    {stage ? (
                      <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                        {SEARCH_STAGE_LABELS[stage]}
                      </span>
                    ) : selectedCount > 0 ? (
                      <span className="shrink-0 font-mono text-[11px] opacity-80">({selectedCount})</span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(item.localId)}
                    className="ml-0.5 rounded-full p-0.5 opacity-60 hover:opacity-100 hover:text-destructive"
                    aria-label={`Remover item ${item.itemNumber}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs text-primary"
              onClick={handleAddItem}
            >
              <Plus className="h-3.5 w-3.5" /> Novo item
            </Button>
          </div>

          {items.some((item) => /^\d{4,9}$/.test(item.catalogCode)) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 text-xs"
              disabled={isSearching || isSearchingLive}
              onClick={() => void runBatchSearch(items, 'live', { autoPopulateBasket: true })}
            >
              {isSearchingLive ? <Loader2 className="h-3 w-3 animate-spin" /> : <Globe className="h-3 w-3" />}
              Buscar todos (Compras.gov.br)
            </Button>
          )}
        </div>
      )}

      {/* Barra principal de busca (Pesquisar agora, formalizar depois) */}
      <section
        aria-label="Pesquisa instantânea de preços"
        className="rounded-xl border border-border bg-card p-4 shadow-sm space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="border-primary/25 bg-primary/10 text-primary text-[11px] font-semibold">
              <Database className="mr-1 h-3 w-3" />
              Base Local RN · {localStatus ? `${localStatus.totalItens.toLocaleString('pt-BR')} itens` : 'carregando...'}
            </Badge>
            {localStatus?.dataMin && localStatus?.dataMax && (
              <span className="text-[11px] text-muted-foreground">
                Homologações de {formatShortDate(localStatus.dataMin)} a {formatShortDate(localStatus.dataMax)}
              </span>
            )}
            {extensionStatus.available && (
              <Badge variant="outline" className="border-success/30 bg-success/10 text-success text-[10px]">
                <Puzzle className="mr-1 h-3 w-3" /> Extensão SIAGES pronta para captura
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            {items.length === 1 && !sourceFile.startsWith('PCA ') && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 text-xs text-muted-foreground hover:text-primary"
                onClick={handleAddItem}
              >
                <Plus className="h-3.5 w-3.5" /> Adicionar outro item
              </Button>
            )}
          </div>
        </div>

        {/* Input principal + Tipo + Botão Buscar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeSearch(activeSession.sourceUsed);
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Pesquisar item por descrição ou código CATMAT/CATSER"
              value={activeSession.query}
              onChange={(e) => {
                const nextValue = e.target.value;
                if (!activeItem) return;
                updateActiveSession(activeItem.localId, (prev) => ({ ...prev, query: nextValue }));
                if (!detectQueryKind(nextValue).isCatalogCode) {
                  updateItem(activeItem.localId, { description: nextValue });
                }
              }}
              placeholder={
                activeItem?.catalogType === 'service'
                  ? 'Descreva o que será contratado (ex.: manutenção preventiva de ar-condicionado) ou código CATSER...'
                  : 'Digite o que quer pesquisar (ex.: cadeira giratória, papel A4, ar condicionado) ou código CATMAT/CATSER...'
              }
              className="h-11 pl-10 pr-9 text-sm"
            />
            {activeSession.query && (
              <button
                type="button"
                onClick={() => {
                  if (!activeItem) return;
                  updateActiveSession(activeItem.localId, (prev) => ({ ...prev, query: '' }));
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                aria-label="Limpar busca"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <Select
            value={activeItem?.catalogType ?? 'material'}
            onValueChange={(val) => {
              if (activeItem) updateItem(activeItem.localId, { catalogType: val as PriceResearchCatalogType });
            }}
          >
            <SelectTrigger className="h-11 w-full sm:w-32 text-xs font-semibold">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="material">Material</SelectItem>
              <SelectItem value="service">Serviço</SelectItem>
            </SelectContent>
          </Select>

          <Button
            type="submit"
            className="h-11 gap-2 px-6 font-bold"
            disabled={isSearching || isSearchingLive}
          >
            {isSearching || isSearchingLive ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            Buscar
          </Button>
        </form>

        {/* Aviso de classe do PCA sem CATMAT/CATSER (PR #225 / #226) */}
        {activeItem && !activeItem.catalogCode && activeItem.catalogClass && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/35 bg-warning/5 px-3 py-2 text-xs">
            <p className="text-foreground">
              {activeNeedsDescription
                ? `O PCA só informa a classe "${activeItem.catalogClass}". Escreva acima qual é o ${activeItem.catalogType === 'service' ? 'serviço' : 'produto'} e clique em Sugerir códigos.`
                : `Item da classe "${activeItem.catalogClass}" sem código no PCA.`}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 text-xs"
              disabled={isSuggestingCatalog || activeNeedsDescription}
              onClick={() => void suggestCatalogForItems([activeItem])}
            >
              {isSuggestingCatalog ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              Sugerir códigos
            </Button>
          </div>
        )}

        {/* Nota normativa para serviços especiais (obras, concessionária, mão de obra exclusiva — PR #226) */}
        {servicePriceNote && (
          <div className="flex items-start gap-2 rounded-lg border border-info/30 bg-info/5 px-3 py-2 text-xs text-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-info" />
            <span>{servicePriceNote}</span>
          </div>
        )}

        {/* Seleção de unidade/embalagem comparada quando o Compras.gov.br retorna opções (PR #224 / #226) */}
        {activeItem?.packagingOptions && activeItem.packagingOptions.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
              <Package className="h-3 w-3" /> Unidade comparada:
            </span>
            {activeItem.packagingOptions.slice(0, 6).map((opt) => {
              const label = formatPackaging(opt);
              const isCurrent =
                activeItem.unit.toUpperCase() === opt.unit.toUpperCase()
                && (activeItem.targetCapacity ?? null) === (opt.capacity || null);
              return (
                <button
                  key={`${opt.unit}-${opt.capacity}-${opt.measureUnit}`}
                  type="button"
                  disabled={isSearching || isSearchingLive}
                  onClick={() => handleSelectPackaging(opt)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                    isCurrent
                      ? 'border-primary bg-primary/10 font-bold text-primary'
                      : 'border-border bg-muted/40 text-foreground hover:border-primary/40 hover:bg-accent'
                  }`}
                >
                  {label} ({opt.count})
                </button>
              );
            })}
          </div>
        )}

        {/* Sugestões opcionais de CATMAT/CATSER (com destaque do Gemini quando disponível) */}
        {activeCatalogSuggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
              <Tag className="h-3 w-3" /> CATMAT/CATSER sugeridos{activeItem?.catalogClass ? '' : ' (opcional)'}:
            </span>
            {activeCatalogSuggestions.slice(0, 6).map((sug) => {
              const isLinked = activeItem?.catalogCode === sug.code;
              return (
                <div
                  key={`${sug.catalogType}-${sug.code}`}
                  className={`inline-flex max-w-[300px] items-center gap-1 rounded-full border pl-2.5 pr-1 py-0.5 text-[11px] transition-colors ${
                    isLinked
                      ? 'border-primary bg-primary text-primary-foreground font-semibold'
                      : sug.aiReason
                        ? 'border-primary/40 bg-primary/5 text-foreground hover:bg-accent'
                        : 'border-border bg-muted/50 text-foreground hover:border-primary/50 hover:bg-accent'
                  }`}
                  title={sug.aiReason ? `${sug.description} — Gemini: ${sug.aiReason}` : sug.description}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!activeItem) return;
                      const nextCode = isLinked ? '' : sug.code;
                      updateItem(activeItem.localId, {
                        catalogCode: nextCode,
                        catalogType: sug.catalogType,
                      });
                      if (nextCode) {
                        void executeSearch(activeSession.sourceUsed, {
                          catalogCode: nextCode,
                          catalogType: sug.catalogType,
                        });
                      }
                    }}
                    className="inline-flex min-w-0 items-center gap-1"
                  >
                    {sug.aiReason && !isLinked && <Sparkles className="h-3 w-3 shrink-0 text-primary" />}
                    <span className="font-mono font-bold">{sug.code}</span>
                    <span className="truncate">{sug.description}</span>
                  </button>
                  {activeItem?.catalogClass && !isLinked && (
                    <button
                      type="button"
                      onClick={() => addSuggestionAsItem(activeItem, sug)}
                      className="rounded-full p-0.5 opacity-70 hover:bg-primary/15 hover:opacity-100"
                      title="Adicionar como outro item da pesquisa"
                      aria-label={`Adicionar ${sug.code} como novo item`}
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 6 Filtros essenciais inline */}
        {activeSession.vitrine.length > 0 && (
          <div className="border-t border-border/70 pt-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={activeSession.inlineFilters.uf || '__all'}
                onValueChange={(val) => {
                  if (!activeItem) return;
                  updateActiveSession(activeItem.localId, (prev) => ({
                    ...prev,
                    inlineFilters: { ...prev.inlineFilters, uf: val === '__all' ? '' : val },
                  }));
                }}
              >
                <SelectTrigger className="h-8 w-24 text-xs">
                  <SelectValue placeholder="UF" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all">Todas UFs</SelectItem>
                  {availableUfs.map((uf) => (
                    <SelectItem key={uf} value={uf}>{uf}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={activeSession.inlineFilters.periodMonths}
                onValueChange={(val) => {
                  if (!activeItem) return;
                  updateActiveSession(activeItem.localId, (prev) => ({
                    ...prev,
                    inlineFilters: {
                      ...prev.inlineFilters,
                      periodMonths: val as WorkbenchInlineFilters['periodMonths'],
                    },
                  }));
                }}
              >
                <SelectTrigger className="h-8 w-32 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Qualquer data</SelectItem>
                  <SelectItem value="6">Últimos 6 meses</SelectItem>
                  <SelectItem value="12">Últimos 12 meses</SelectItem>
                  <SelectItem value="18">Últimos 18 meses</SelectItem>
                </SelectContent>
              </Select>

              <Input
                value={activeSession.inlineFilters.agencyQuery}
                onChange={(e) => {
                  if (!activeItem) return;
                  const value = e.target.value;
                  updateActiveSession(activeItem.localId, (prev) => ({
                    ...prev,
                    inlineFilters: { ...prev.inlineFilters, agencyQuery: value },
                  }));
                }}
                placeholder="Filtrar órgão, cidade ou marca..."
                className="h-8 w-52 text-xs"
              />

              <div className="flex items-center gap-1">
                <Input
                  value={activeSession.inlineFilters.priceMin}
                  onChange={(e) => {
                    if (!activeItem) return;
                    const value = e.target.value;
                    updateActiveSession(activeItem.localId, (prev) => ({
                      ...prev,
                      inlineFilters: { ...prev.inlineFilters, priceMin: value },
                    }));
                  }}
                  placeholder="R$ mín."
                  className="h-8 w-20 font-mono text-xs"
                />
                <span className="text-xs text-muted-foreground">–</span>
                <Input
                  value={activeSession.inlineFilters.priceMax}
                  onChange={(e) => {
                    if (!activeItem) return;
                    const value = e.target.value;
                    updateActiveSession(activeItem.localId, (prev) => ({
                      ...prev,
                      inlineFilters: { ...prev.inlineFilters, priceMax: value },
                    }));
                  }}
                  placeholder="R$ máx."
                  className="h-8 w-20 font-mono text-xs"
                />
              </div>

              <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground cursor-pointer">
                <Checkbox
                  checked={activeSession.inlineFilters.onlyUnitCompatible}
                  onCheckedChange={(checked) => {
                    if (!activeItem) return;
                    updateActiveSession(activeItem.localId, (prev) => ({
                      ...prev,
                      inlineFilters: { ...prev.inlineFilters, onlyUnitCompatible: Boolean(checked) },
                    }));
                  }}
                />
                Unidade compatível
              </label>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 gap-1 text-xs text-muted-foreground"
                onClick={() => setShowAdvancedFilters((prev) => !prev)}
              >
                <Filter className="h-3.5 w-3.5" />
                Mais
                {showAdvancedFilters ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </Button>

              {hasInlineFiltersActive && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1 text-xs text-destructive"
                  onClick={() => {
                    if (!activeItem) return;
                    updateActiveSession(activeItem.localId, (prev) => ({
                      ...prev,
                      inlineFilters: { ...EMPTY_INLINE_FILTERS },
                      advancedFilters: {},
                    }));
                  }}
                >
                  <X className="h-3 w-3" /> Limpar filtros
                </Button>
              )}
            </div>

            {/* Chips dinâmicos de Unidade de Fornecimento encontrados nos resultados */}
            {availableUnits.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-muted-foreground">Unidades encontradas:</span>
                <button
                  type="button"
                  onClick={() => {
                    if (!activeItem) return;
                    updateActiveSession(activeItem.localId, (prev) => ({
                      ...prev,
                      inlineFilters: { ...prev.inlineFilters, unit: '' },
                    }));
                  }}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-mono ${
                    !activeSession.inlineFilters.unit
                      ? 'border-primary bg-primary/10 font-bold text-primary'
                      : 'border-border bg-card text-muted-foreground hover:bg-muted'
                  }`}
                >
                  Todas ({activeSession.vitrine.length})
                </button>
                {availableUnits.slice(0, 8).map((entry) => {
                  const active = activeSession.inlineFilters.unit === entry.unit;
                  return (
                    <button
                      key={entry.unit}
                      type="button"
                      onClick={() => {
                        if (!activeItem) return;
                        updateActiveSession(activeItem.localId, (prev) => ({
                          ...prev,
                          inlineFilters: { ...prev.inlineFilters, unit: active ? '' : entry.unit },
                        }));
                      }}
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-mono ${
                        active
                          ? 'border-primary bg-primary/10 font-bold text-primary'
                          : 'border-border bg-card text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      {entry.unit} ({entry.count})
                    </button>
                  );
                })}
              </div>
            )}

            {/* Filtros avançados opcionais */}
            {showAdvancedFilters && (
              <div className="grid gap-2.5 border-t border-border/60 pt-2.5 sm:grid-cols-4">
                <Input
                  value={activeSession.advancedFilters.brand ?? ''}
                  onChange={(e) => {
                    if (!activeItem) return;
                    const value = e.target.value;
                    updateActiveSession(activeItem.localId, (prev) => ({
                      ...prev,
                      advancedFilters: { ...prev.advancedFilters, brand: value },
                    }));
                  }}
                  placeholder="Marca específica"
                  className="h-8 text-xs"
                />
                <Input
                  value={activeSession.advancedFilters.uasg ?? ''}
                  onChange={(e) => {
                    if (!activeItem) return;
                    const value = e.target.value;
                    updateActiveSession(activeItem.localId, (prev) => ({
                      ...prev,
                      advancedFilters: { ...prev.advancedFilters, uasg: value },
                    }));
                  }}
                  placeholder="UASG (6 dígitos)"
                  className="h-8 font-mono text-xs"
                />
                <Input
                  value={activeSession.advancedFilters.supplierDocument ?? ''}
                  onChange={(e) => {
                    if (!activeItem) return;
                    const value = e.target.value;
                    updateActiveSession(activeItem.localId, (prev) => ({
                      ...prev,
                      advancedFilters: { ...prev.advancedFilters, supplierDocument: value },
                    }));
                  }}
                  placeholder="CNPJ do fornecedor"
                  className="h-8 font-mono text-xs"
                />
                <Select
                  value={activeSession.advancedFilters.srp || '__all'}
                  onValueChange={(val) => {
                    if (!activeItem) return;
                    updateActiveSession(activeItem.localId, (prev) => ({
                      ...prev,
                      advancedFilters: {
                        ...prev.advancedFilters,
                        srp: val === '__all' ? '' : (val as 'yes' | 'no'),
                      },
                    }));
                  }}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="SRP" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all">SRP: Todos</SelectItem>
                    <SelectItem value="yes">Somente SRP</SelectItem>
                    <SelectItem value="no">Sem SRP</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Diferencial SIAGES: Banner "Já existe Ata vigente no IFRN para este item?" */}
      {activeSession.atasMatches.length > 0 && activeItem && (
        <section
          aria-label="Atas de Registro de Preços vigentes no IFRN"
          className="rounded-xl border border-info/35 bg-info/5 p-3.5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-info" />
              <p className="text-xs font-bold text-foreground">
                Encontramos {activeSession.atasMatches.length} item(ns) em Atas vigentes no IFRN para esta busca
              </p>
            </div>
            <Link
              to="/atas-registro-precos"
              className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
            >
              Ver Atas e Caronas <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
          <div className="grid gap-2 md:grid-cols-3">
            {activeSession.atasMatches.slice(0, 3).map((ata) => {
              const candidate = buildAtaVigenteCandidate(ata);
              const inBasket = basketCandidateIds.has(candidate.id);
              return (
                <div
                  key={`${ata.ataKey}-${ata.numeroItem}`}
                  className="flex flex-col justify-between rounded-lg border border-border bg-card p-2.5 space-y-2"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="font-mono font-bold text-info">Ata {ata.numeroAta}</span>
                      <span className="text-muted-foreground">
                        Vig. {formatShortDate(ata.dataVigenciaFinal)}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-xs font-semibold text-foreground" title={ata.descricaoItem}>
                      {ata.descricaoItem}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {ata.unidadeGerenciadoraNome || `UASG ${ata.unidadeGerenciadoraCodigo}`}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-1.5">
                    <span className="font-mono text-xs font-extrabold text-foreground">
                      {formatCurrencyBrl(ata.valorUnitario ?? 0)}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant={inBasket ? 'outline' : 'default'}
                      className="h-7 gap-1 px-2 text-[11px]"
                      onClick={() => {
                        if (inBasket) removeCandidateFromItem(activeItem.localId, candidate.id);
                        else addCandidateToItem(activeItem.localId, candidate);
                      }}
                    >
                      {inBasket ? (
                        <>
                          <Check className="h-3 w-3" /> Na cesta
                        </>
                      ) : (
                        <>
                          <Plus className="h-3 w-3" /> Usar preço
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Bancada principal em 2 colunas: Vitrine de Resultados + Cesta ao vivo */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_390px]">
        {/* Coluna esquerda: Resultados pesquisados (vitrine opt-in) */}
        <section aria-label="Resultados de preços encontrados" className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-foreground">
                Resultados da pesquisa
                {activeSession.vitrine.length > 0 && (
                  <span className="ml-1.5 font-mono text-xs font-normal text-muted-foreground">
                    ({filteredVitrine.length} de {activeSession.vitrine.length} ·{' '}
                    {activeSession.sourceUsed === 'local' ? 'Base Local RN' : 'Compras.gov.br ao vivo'})
                  </span>
                )}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeSession.vitrine.length > 0 && (
                <Select value={sortMode} onValueChange={(v) => setSortMode(v as ResultSortMode)}>
                  <SelectTrigger className="h-8 w-40 text-xs">
                    <ArrowUpDown className="mr-1.5 h-3 w-3 text-muted-foreground" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="relevance">Mais relevantes</SelectItem>
                    <SelectItem value="price_asc">Menor preço</SelectItem>
                    <SelectItem value="price_desc">Maior preço</SelectItem>
                    <SelectItem value="date_desc">Mais recentes</SelectItem>
                  </SelectContent>
                </Select>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                disabled={isSearching || isSearchingLive}
                onClick={() => void executeSearch('live')}
                title="Consultar em tempo real nos últimos 12 meses de todo o Brasil pelo Compras.gov.br"
              >
                {isSearchingLive ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
                Ampliar no Compras.gov.br
              </Button>
            </div>
          </div>

          {isSearching || isSearchingLive || activeSearchStage ? (
            <div className="rounded-xl border border-border bg-card p-10 text-center space-y-2">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" />
              <p className="text-sm font-semibold text-foreground">
                {activeSearchStage === 'reviewing'
                  ? 'Gemini conferindo a comparabilidade dos preços encontrados...'
                  : isSearchingLive || activeSession.sourceUsed === 'live'
                    ? 'Consultando Compras.gov.br (Brasil)...'
                    : 'Consultando Base Local RN...'}
              </p>
              <p className="text-xs text-muted-foreground">
                Buscando preços homologados comparáveis para "{activeSession.query || activeItem?.description}".
              </p>
            </div>
          ) : activeItem?.searchStatus === 'error' ? (
            <div role="alert" className="rounded-xl border border-destructive/35 bg-destructive/5 p-6 text-center space-y-2">
              <AlertTriangle className="mx-auto h-6 w-6 text-destructive" />
              <p className="text-sm font-bold text-foreground">Falha ao consultar preços</p>
              <p className="text-xs text-muted-foreground">{activeItem.searchError}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void executeSearch(activeSession.sourceUsed)}>
                Tentar novamente
              </Button>
            </div>
          ) : activeSession.vitrine.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center space-y-3">
              <Search className="mx-auto h-8 w-8 text-muted-foreground/45" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-foreground">
                  {activeItem?.searchStatus === 'success'
                    ? `Nenhum preço encontrado ${activeSession.sourceUsed === 'local' ? 'na Base Local RN' : 'no Compras.gov.br'} para esta busca`
                    : 'Digite o item acima e pressione Enter para pesquisar'}
                </p>
                <p className="mx-auto max-w-md text-xs text-muted-foreground">
                  {activeItem?.searchStatus === 'success'
                    ? 'Você pode ampliar a consulta no Compras.gov.br (Brasil), pesquisar em lojas online ou incluir uma cotação de fornecedor local.'
                    : 'Não precisa saber o CATMAT: pesquise por texto livre na base homologada do RN em milissegundos e escolha apenas as cotações comparáveis.'}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {activeItem?.searchStatus === 'success' ? (
                  <>
                    <Button type="button" size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => void executeSearch('live')}>
                      <Globe className="h-3.5 w-3.5" /> Ampliar no Compras.gov.br
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => setIsMarketDrawerOpen(true)}>
                      <Globe className="h-3.5 w-3.5" /> Buscar em Lojas / Internet
                    </Button>
                  </>
                ) : (
                  ['cadeira giratória', 'papel A4', 'ar condicionado', 'computador'].map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => {
                        if (!activeItem) return;
                        updateActiveSession(activeItem.localId, (prev) => ({ ...prev, query: example }));
                        void executeSearch('local', { query: example });
                      }}
                      className="rounded-full border border-border bg-muted/40 px-3 py-1 text-xs text-foreground hover:border-primary/40 hover:bg-accent"
                    >
                      {example}
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : filteredVitrine.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-foreground">Nenhum resultado com os filtros atuais</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (!activeItem) return;
                  updateActiveSession(activeItem.localId, (prev) => ({
                    ...prev,
                    inlineFilters: { ...EMPTY_INLINE_FILTERS },
                    advancedFilters: {},
                  }));
                }}
              >
                Limpar filtros
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredVitrine.map((candidate) => {
                const inBasket = basketCandidateIds.has(candidate.id);
                const directUrl = resolveDirectPncpUrl(candidate);
                return (
                  <article
                    key={candidate.id}
                    className={`rounded-xl border bg-card p-3.5 transition-colors ${
                      inBasket
                        ? 'border-primary/60 bg-accent/25'
                        : 'border-border hover:border-primary/35'
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-sm font-bold text-foreground leading-snug">
                          {candidate.description}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1 font-medium text-foreground/85">
                            <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                            {candidate.agencyName || candidate.agencyCode || 'Órgão público'}
                          </span>
                          {candidate.state && (
                            <Badge variant="outline" className="px-1.5 py-0 font-mono text-[10px]">
                              {candidate.municipality ? `${candidate.municipality}/${candidate.state}` : candidate.state}
                            </Badge>
                          )}
                          <span>{formatShortDate(candidate.resultDate || candidate.purchaseDate)}</span>
                          {candidate.supplierName && (
                            <span className="truncate max-w-[220px]" title={candidate.supplierName}>
                              · {candidate.supplierName}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <Badge
                            variant="outline"
                            className={
                              candidate.unitCompatible
                                ? 'border-success/30 bg-success/10 text-success font-mono text-[10px]'
                                : 'border-warning/40 bg-warning/10 text-warning font-mono text-[10px]'
                            }
                          >
                            {candidate.originalUnitLabel || 'UN'}
                            {candidate.quantity ? ` · Qtd ${candidate.quantity.toLocaleString('pt-BR')}` : ''}
                          </Badge>
                          {candidate.aiReason && (
                            <Badge variant="secondary" className="text-[10px] font-normal">
                              {candidate.aiReason}
                            </Badge>
                          )}
                          {candidate.brand && (
                            <span className="text-muted-foreground">Marca: {candidate.brand}</span>
                          )}
                          {directUrl && (
                            <a
                              href={directUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 font-semibold text-primary hover:underline"
                            >
                              Ver no PNCP <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end">
                        <div className="text-left sm:text-right">
                          <p className="font-mono text-lg font-extrabold text-foreground tabular-nums">
                            {formatCurrencyBrl(candidate.comparableUnitPrice)}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            por {candidate.originalUnitLabel || 'UN'}
                          </p>
                        </div>

                        <Button
                          type="button"
                          size="sm"
                          variant={inBasket ? 'outline' : 'default'}
                          className={`h-8 gap-1.5 text-xs font-bold ${
                            inBasket ? 'border-primary text-primary hover:bg-primary/10' : ''
                          }`}
                          onClick={() => {
                            if (!activeItem) return;
                            if (inBasket) removeCandidateFromItem(activeItem.localId, candidate.id);
                            else addCandidateToItem(activeItem.localId, candidate);
                          }}
                        >
                          {inBasket ? (
                            <>
                              <Check className="h-3.5 w-3.5" /> Na cesta
                            </>
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5" /> Usar preço
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Coluna direita: Cesta ao vivo */}
        {activeItem && (
          <PriceBasketSidebar
            item={activeItem}
            method={method}
            onChangeMethod={setMethod}
            onUpdateItem={(patch) => updateItem(activeItem.localId, patch)}
            onRemoveCandidate={(candidateId) => removeCandidateFromItem(activeItem.localId, candidateId)}
            onExcludeCandidate={(candidateId, reason) =>
              updateCandidateInItem(activeItem.localId, candidateId, {
                selected: false,
                exclusionReason: reason,
              })
            }
            onRestoreCandidate={(candidateId) =>
              updateCandidateInItem(activeItem.localId, candidateId, {
                selected: true,
                exclusionReason: '',
              })
            }
            onPreviewEvidence={setPreviewEvidenceCandidate}
            onOpenMarketDrawer={() => setIsMarketDrawerOpen(true)}
            onOpenLocalSupplierDrawer={() => setIsLocalSupplierDrawerOpen(true)}
            onOpenEmailDialog={() => void handleOpenEmailDialog()}
            onOpenReportDrawer={() => setIsReportDrawerOpen(true)}
          />
        )}
      </div>

      {/* Drawers e Dialogs */}
      {activeItem && (
        <>
          <MarketSearchDrawer
            open={isMarketDrawerOpen}
            onOpenChange={setIsMarketDrawerOpen}
            defaultQuery={activeSession.query || activeItem.description}
            existingUrls={basketMarketUrls}
            extensionStatus={extensionStatus}
            onAddCandidate={(candidate) => addCandidateToItem(activeItem.localId, candidate)}
            onUpdateCandidate={(candidateId, patch) => updateCandidateInItem(activeItem.localId, candidateId, patch)}
          />

          <LocalSupplierDrawer
            open={isLocalSupplierDrawerOpen}
            onOpenChange={setIsLocalSupplierDrawerOpen}
            itemDescription={activeItem.description || activeSession.query}
            defaultUnit={activeItem.unit}
            onAddCandidate={(candidate) => addCandidateToItem(activeItem.localId, candidate)}
            onOpenEmailDialog={() => void handleOpenEmailDialog()}
          />
        </>
      )}

      <ReportExportDrawer
        open={isReportDrawerOpen}
        onOpenChange={setIsReportDrawerOpen}
        reportData={reportData}
        isSaving={isSaving}
        globalAdjustmentEnabled={globalAdjustmentEnabled}
        globalAdjustmentIndex={globalAdjustmentIndex}
        globalAdjustmentManualRate={globalAdjustmentManualRate}
        onUpdateMeta={(patch) => {
          if (patch.title !== undefined) setTitle(patch.title);
          if (patch.objectDescription !== undefined) setObjectDescription(patch.objectDescription);
          if (patch.processNumber !== undefined) setProcessNumber(patch.processNumber);
          if (patch.responsibleName !== undefined) setResponsibleName(patch.responsibleName);
          if (patch.institutionName !== undefined) setInstitutionName(patch.institutionName);
          if (patch.institutionUnit !== undefined) setInstitutionUnit(patch.institutionUnit);
          if (patch.institutionDetails !== undefined) setInstitutionDetails(patch.institutionDetails);
          if (patch.institutionLogo !== undefined) setInstitutionLogo(patch.institutionLogo);
          if (patch.reportServers !== undefined) setReportServers(patch.reportServers);
          if (patch.researchDate !== undefined) setResearchDate(patch.researchDate);
          if (patch.method !== undefined) setMethod(patch.method);
          if (patch.methodologyJustification !== undefined) setMethodologyJustification(patch.methodologyJustification);
          if (patch.notes !== undefined) setNotes(patch.notes);
        }}
        onUpdateMonetaryAdjustment={handleUpdateMonetaryAdjustment}
        onSave={async (status) => {
          await saveResearch(status);
        }}
        onPrintPdf={handlePrintPdf}
        onExportHtml={handleExportHtml}
        onExportWorkbook={handleExportWorkbook}
        onExportCsv={handleExportCsv}
      />

      <SavedResearchesDrawer
        open={isSavedDrawerOpen}
        onOpenChange={setIsSavedDrawerOpen}
        researches={savedResearchesQuery.data ?? []}
        isLoading={savedResearchesQuery.isLoading}
        loadingId={loadingResearchId}
        deletingId={deletingResearchId}
        currentResearchId={researchId}
        onStartNew={handleStartNewResearch}
        onOpenResearch={(id) => void handleLoadResearch(id)}
        onDeleteResearch={(id) => void handleDeleteResearch(id)}
      />

      {researchId && (
        <SupplierEmailDialog
          open={isEmailDialogOpen}
          onClose={() => setIsEmailDialogOpen(false)}
          researchId={researchId}
          objectDescription={reportData.objectDescription}
          processNumber={reportData.processNumber}
          responsibleName={reportData.responsibleName}
          items={items}
        />
      )}

      <Dialog
        open={Boolean(previewEvidenceCandidate)}
        onOpenChange={(open) => {
          if (!open) setPreviewEvidenceCandidate(null);
        }}
      >
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="text-base">Evidência de Cotação</DialogTitle>
            <DialogDescription className="text-xs">
              {previewEvidenceCandidate?.description}
              {previewEvidenceCandidate?.evidenceCapturedAt
                ? ` · Capturada em ${formatShortDate(previewEvidenceCandidate.evidenceCapturedAt)}`
                : ''}
            </DialogDescription>
          </DialogHeader>
          {previewEvidenceCandidate?.evidenceImage && (
            <div className="max-h-[70vh] overflow-auto rounded-lg border border-border bg-white p-2">
              <img
                src={previewEvidenceCandidate.evidenceImage}
                alt="Print de evidência da cotação"
                className="mx-auto max-w-full rounded"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
