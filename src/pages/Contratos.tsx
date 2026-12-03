import { formatContractDate, contractDaysRemaining, contractDeadlineLabel } from '@/utils/contractPresentation';
import { EmpenhoDialog } from '@/components/modals/EmpenhoDialog';
import type { Empenho } from '@/types';
import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Search, ArrowUpDown, ChevronUp, ChevronDown, Eye, Star } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

import { formatCurrency, formatarDocumento, cn } from '@/lib/utils';
import { format } from 'date-fns';
import { HeaderActions } from '@/components/HeaderParts';
import { PageHeader } from '@/components/design-system/PageHeader';
import { PageLoadingSkeleton } from '@/components/design-system/PageLoadingSkeleton';
import { SegmentedControl } from '@/components/design-system/SegmentedControl';
import { CampusDataUnavailable } from '@/components/CampusDataUnavailable';
import { FilterPanel } from '@/components/design-system/FilterPanel';
import { ActiveFilterChips, type ActiveFilterItem } from '@/components/design-system/ActiveFilterChips';
import { DataTablePanel } from '@/components/design-system/DataTablePanel';
import { MobileCardList, MobileDataCard, MobileSortControl, type MobileSortOption } from '@/components/design-system/ResponsiveDataView';

import { useAuth } from '@/contexts/AuthContext';
import { getAuthUserMatricula, permissionMatchesAuthUser } from '@/lib/terceirizadoIdentity';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { getRapBaseVigente, getRapLiquidadoNoAno, getRapReferenceYear, getRapSaldoAtual } from '@/utils/rapMetrics';
import { buildEmpenhoLookupKeys, normalizeContratoNumero, shouldIgnoreContratoNumero } from '@/utils/contratosSync';
import { getValorTotalFromHistorico } from '@/utils/contratosApiHistorico';
import { isContratoApiCampusEmpenho } from '@/utils/contratosApiStatus';
import { contratosApiService, type ContratoApiDetails, type ContratoApiEmpenhoRow, type ContratoApiHistoricoRow, type ContratoApiRow, type ContratoApiSyncRun, type ContratoApiFaturaRow } from '@/services/contratosApi';
import { ContratoApiDetailsSheet } from '@/components/contratos/ContratoApiDetailsSheet';
import { useUserFavorites } from '@/services/userFavorites';
import { requisicoesCompraService } from '@/services/requisicoesCompra';
import { DEFAULT_IFRN_CAMPUS_UASG } from '@/lib/ifrnCampuses';
import type { TerceirizadoPermission } from '@/types';

const REITORIA_UG = '158155';
const ANO_ATUAL = new Date().getFullYear();

const MOBILE_SORT_OPTIONS: MobileSortOption[] = [
  { value: 'data_inicio', label: 'Início da vigência' },
  { value: 'data_termino', label: 'Fim da vigência' },
  { value: 'saldo', label: 'Saldo a liquidar' },
  { value: 'numero', label: 'Número' },
];

// Fim da vigência começa pelo mais próximo; saldo e início, pelo maior/mais recente.
const defaultSortDirection = (key: string): 'asc' | 'desc' =>
  key === 'data_termino' || key === 'numero' ? 'asc' : 'desc';
const normalizeEmpenhoRef = (value: string) =>
  (value || '')
    .toString()
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

const buildEmpenhoRefKeys = (value: unknown) => {
  const keys = new Set(buildEmpenhoLookupKeys(value));
  const normalized = normalizeEmpenhoRef(String(value ?? ''));
  if (normalized) keys.add(normalized);
  if (normalized.length >= 12) keys.add(normalized.slice(-12));
  return keys;
};

const getEmpenhoSortParts = (value: unknown) => {
  const normalized = normalizeEmpenhoRef(String(value ?? ''));
  const match = normalized.match(/(\d{4})NE(\d+)/);
  return {
    year: match ? Number(match[1]) : Number.MAX_SAFE_INTEGER,
    sequence: match ? Number(match[2]) : Number.MAX_SAFE_INTEGER,
    normalized,
  };
};

const vigenciaVariant = (
  dataTermino: string | Date | null | undefined,
  apiContrato?: { situacao_derivada?: boolean | null } | null,
): 'success' | 'warning' | 'danger' | 'secondary' => {
  const days = contractDaysRemaining(dataTermino);
  if (days === null) return 'secondary';
  if (days < 0 || apiContrato?.situacao_derivada === false) return 'danger';
  return days <= 90 ? 'warning' : 'success';
};

type ViewFilter = 'all' | 'favorites' | 'expired120' | 'expiring90' | 'pending';

const compareEmpenhoRefs = (a: unknown, b: unknown) => {
  const left = getEmpenhoSortParts(a);
  const right = getEmpenhoSortParts(b);

  if (left.year !== right.year) return left.year - right.year;
  if (left.sequence !== right.sequence) return left.sequence - right.sequence;
  return left.normalized.localeCompare(right.normalized);
};

const toApiCurrencyNumber = (value: unknown) => {
  if (value == null || value === '') return undefined;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  const parsed = Number(
    String(value)
      .trim()
      .replace(/\./g, '')
      .replace(',', '.')
      .replace(/[^\d.-]/g, ''),
  );
  return Number.isFinite(parsed) ? parsed : undefined;
};

const getApiEmpenhoNumber = (
  empenho: ContratoApiEmpenhoRow,
  dbKey: keyof ContratoApiEmpenhoRow,
  rawKey: string,
) => {
  const fromDb = toApiCurrencyNumber(empenho[dbKey]);
  if (fromDb !== undefined) return Math.max(0, fromDb);

  const raw = empenho.raw_data && typeof empenho.raw_data === 'object' ? empenho.raw_data : {};
  const fromRaw = toApiCurrencyNumber((raw as Record<string, unknown>)[rawKey]);
  return fromRaw === undefined ? undefined : Math.max(0, fromRaw);
};

const getApiEmpenhoYear = (empenho: ContratoApiEmpenhoRow) => {
  const match = empenho.numero.match(/^(\d{4})NE/i);
  if (match) return Number(match[1]);
  if (!empenho.data_emissao) return new Date().getFullYear();
  const parsed = new Date(empenho.data_emissao);
  return Number.isNaN(parsed.getTime()) ? new Date().getFullYear() : parsed.getFullYear();
};

const getApiRapLiquidadoPago = (empenho: ContratoApiEmpenhoRow) => {
  const rpLiquidadoApi = getApiEmpenhoNumber(empenho, 'rp_liquidado', 'rpliquidado') ?? 0;
  const rpPagoApi = getApiEmpenhoNumber(empenho, 'rp_pago', 'rppago') ?? 0;
  return rpLiquidadoApi + rpPagoApi;
};

const getApiRapBase = (empenho: ContratoApiEmpenhoRow) => {
  const rpInscritoApi = getApiEmpenhoNumber(empenho, 'rp_inscrito', 'rpinscrito') ?? 0;
  const rpALiquidarApi = getApiEmpenhoNumber(empenho, 'rp_a_liquidar', 'rpaliquidar') ?? 0;
  const rpAPagarApi = getApiEmpenhoNumber(empenho, 'rp_a_pagar', 'rpapagar') ?? 0;
  const rpLiquidadoPagoApi = getApiRapLiquidadoPago(empenho);

  if (rpInscritoApi > 0) return rpInscritoApi;
  if (rpALiquidarApi > 0) return rpALiquidarApi;
  return rpLiquidadoPagoApi + rpAPagarApi;
};

const isApiRapEmpenho = (empenho: ContratoApiEmpenhoRow) =>
  getApiEmpenhoYear(empenho) < new Date().getFullYear() ||
  getApiRapBase(empenho) > 0 ||
  getApiRapLiquidadoPago(empenho) > 0;

const getApiRapSaldoAtual = (empenho: ContratoApiEmpenhoRow) => {
  const rpAPagarDbApi = getApiEmpenhoNumber(empenho, 'rp_a_pagar', 'rpapagar');
  if (rpAPagarDbApi !== undefined) return rpAPagarDbApi;
  return Math.max(0, getApiRapBase(empenho) - getApiRapLiquidadoPago(empenho));
};

// Pago no ano: no exercício é o valor pago da NE; no RAP, o que foi pago do RAP neste ano.
const getApiPagoNoAno = (empenho: ContratoApiEmpenhoRow) =>
  isApiRapEmpenho(empenho)
    ? getApiEmpenhoNumber(empenho, 'rp_pago', 'rppago') ?? 0
    : getApiEmpenhoNumber(empenho, 'valor_pago', 'valorpago') ?? 0;

const getSaldoEmpenhoApi = (empenho: ContratoApiEmpenhoRow) => {
  if (isApiRapEmpenho(empenho)) return getApiRapSaldoAtual(empenho);
  return getApiEmpenhoNumber(empenho, 'valor_a_liquidar', 'valoraliquidar') ?? 0;
};

const createEmptyContratoApiDetails = (): ContratoApiDetails => ({
  historico: [],
  empenhos: [],
  itens: [],
  faturas: [],
  faturaItens: [],
  faturaEmpenhos: [],
});

export default function Contratos() {
  const { isSuperAdmin, user = null, userGroups = [], userCampus } = useAuth();
  const campusUasg = userCampus?.codigo ?? DEFAULT_IFRN_CAMPUS_UASG;
  const { contratos, empenhos, atividades, contratosEmpenhos, isLoading, refreshData } = useData();
  const isTerceirizado = userGroups.some((group) => group.slug === 'terceirizado');
  const userMatricula = getAuthUserMatricula(user);
  const userIdentity = useMemo(
    () => ({
      id: user?.id,
      email: user?.email,
      user_metadata: { matricula: userMatricula },
    }),
    [user?.email, user?.id, userMatricula],
  );
  const [terceirizadoPermissions, setTerceirizadoPermissions] = useState<TerceirizadoPermission[]>([]);
  const [isPermissionsLoading, setIsPermissionsLoading] = useState(false);
  const [inspectedEmpenho, setInspectedEmpenho] = useState<Empenho | null>(null);
  // Empenho aberto direto da lista (sem passar pelo detalhe do contrato).
  const [inspectedFromList, setInspectedFromList] = useState(false);
  const detailRequest = useRef(0);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  // O dashboard inicial abre esta tela já filtrada (?visao=favorites|pending).
  const [viewFilter, setViewFilter] = useState<ViewFilter>(() => {
    if (typeof window === 'undefined') return 'all';
    const visao = new URLSearchParams(window.location.search).get('visao');
    return visao === 'favorites' || visao === 'pending' ? visao : 'all';
  });
  const { favoriteIdsByType, isFavorite, toggleFavorite, isPending: isFavoritePending } = useUserFavorites();
  const [sortConfig, setSortConfig] = useState<{
    key: string;
    direction: 'asc' | 'desc';
  } | null>({
    key: 'data_inicio',
    direction: 'desc',
  });
  const [isApiLoading, setIsApiLoading] = useState(true);
  const [apiContratos, setApiContratos] = useState<ContratoApiRow[]>([]);
  const [apiEmpenhos, setApiEmpenhos] = useState<ContratoApiEmpenhoRow[]>([]);
  const [apiHistoricos, setApiHistoricos] = useState<ContratoApiHistoricoRow[]>([]);
  const [apiFaturas, setApiFaturas] = useState<ContratoApiFaturaRow[]>([]);
  const [lastApiSyncRun, setLastApiSyncRun] = useState<ContratoApiSyncRun | null>(null);
  const [selectedApiContrato, setSelectedApiContrato] = useState<ContratoApiRow | null>(null);
  const [selectedApiDetails, setSelectedApiDetails] = useState<ContratoApiDetails | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [isDetailsLoading, setIsDetailsLoading] = useState(false);

  useEffect(() => {
    if (!isTerceirizado || isSuperAdmin) {
      setTerceirizadoPermissions([]);
      setIsPermissionsLoading(false);
      return;
    }

    let cancelled = false;
    setIsPermissionsLoading(true);
    requisicoesCompraService.listPermissions()
      .then((permissions) => {
        if (!cancelled) setTerceirizadoPermissions(permissions);
      })
      .catch((error) => {
        if (!cancelled) {
          console.warn('Contratos: nao foi possivel carregar os vinculos do terceirizado', error);
          setTerceirizadoPermissions([]);
        }
      })
      .finally(() => {
        if (!cancelled) setIsPermissionsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isSuperAdmin, isTerceirizado]);

  const allowedLocalContractIds = useMemo<Set<string> | null>(() => {
    if (!isTerceirizado || isSuperAdmin) return null;

    return new Set(
      terceirizadoPermissions
        .filter((permission) => permissionMatchesAuthUser(permission, userIdentity) && permission.contratoId)
        .map((permission) => permission.contratoId as string),
    );
  }, [isSuperAdmin, isTerceirizado, terceirizadoPermissions, userIdentity]);

  const loadApiContracts = useCallback(async (isCancelled: () => boolean = () => false) => {
    if (isTerceirizado && !isSuperAdmin) {
      setApiContratos([]);
      setApiEmpenhos([]);
      setApiHistoricos([]);
      setApiFaturas([]);
      setLastApiSyncRun(null);
      setIsApiLoading(false);
      return;
    }

    try {
      setIsApiLoading(true);
      const contratosApi = await contratosApiService.getContratosApi(true, campusUasg);
      const contratoApiIds = contratosApi.map((contrato) => contrato.id);
      const [empenhosApi, historicosApi, faturasApi, lastSync] = await Promise.all([
        contratosApiService.getEmpenhosApi(contratoApiIds, campusUasg),
        contratosApiService.getHistoricosApi(contratoApiIds),
        contratosApiService.getFaturasApi(contratoApiIds, undefined, campusUasg),
        contratosApiService.getLastSyncRun(campusUasg).catch(() => null),
      ]);
      if (isCancelled()) return;
      setApiContratos(contratosApi);
      setApiEmpenhos(empenhosApi.filter((empenho) => isContratoApiCampusEmpenho(empenho, campusUasg)));
      setApiHistoricos(historicosApi);
      setApiFaturas(faturasApi);
      setLastApiSyncRun(lastSync);
    } catch (error) {
      console.warn('Contratos: nao foi possivel carregar dados da API do Comprasnet', error);
    } finally {
      if (!isCancelled()) {
        setIsApiLoading(false);
      }
    }
  }, [isSuperAdmin, isTerceirizado, campusUasg]);

  useEffect(() => {
    let cancelled = false;

    loadApiContracts(() => cancelled);

    return () => {
      cancelled = true;
    };
  }, [loadApiContracts]);

  const normalizeString = useCallback(
    (str: string) =>
      str
        ? str
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
        : '',
    [],
  );

  type LocalContrato = (typeof contratos)[number];
  type ContratoDisplay = {
    id: string;
    localId: string | null;
    source: 'api' | 'local';
    numero: string;
    contratada: string;
    cnpj?: string | null;
    valor?: number | null;
    data_inicio?: Date | string | null;
    data_termino?: Date | string | null;
    apiContrato?: ContratoApiRow;
    localContrato?: LocalContrato;
  };

  const localContratoByNumero = useMemo(() => {
    const map = new Map<string, LocalContrato>();
    for (const contrato of contratos) {
      if (shouldIgnoreContratoNumero(contrato.numero)) continue;
      map.set(normalizeContratoNumero(contrato.numero), contrato);
    }
    return map;
  }, [contratos]);

  const apiContratoByNumero = useMemo(() => {
    const map = new Map<string, ContratoApiRow>();
    for (const contrato of apiContratos) {
      map.set(normalizeContratoNumero(contrato.numero), contrato);
    }
    return map;
  }, [apiContratos]);

  const visibleContratos = useMemo<ContratoDisplay[]>(() => {
    if (apiContratos.length === 0) {
      return contratos
        .filter((contrato) =>
          !shouldIgnoreContratoNumero(contrato.numero) &&
          (allowedLocalContractIds === null || allowedLocalContractIds.has(contrato.id)),
        )
        .map((contrato) => ({
          id: `local-${contrato.id}`,
          localId: contrato.id,
          source: 'local',
          numero: contrato.numero,
          contratada: contrato.contratada,
          cnpj: contrato.cnpj,
          valor: contrato.valor,
          data_inicio: contrato.data_inicio,
          data_termino: contrato.data_termino,
          localContrato: contrato,
        }));
    }

    return apiContratos
      .filter((contrato) => !shouldIgnoreContratoNumero(contrato.numero))
      .map((apiContrato) => {
        const localContrato = localContratoByNumero.get(normalizeContratoNumero(apiContrato.numero));
        return {
          id: localContrato ? `local-${localContrato.id}` : `api-${apiContrato.id}`,
          localId: localContrato?.id ?? null,
          source: 'api',
          numero: localContrato?.numero ?? apiContrato.numero,
          contratada: apiContrato.fornecedor_nome || localContrato?.contratada || 'Fornecedor nao informado',
          cnpj: localContrato?.cnpj,
          valor: Math.max(localContrato?.valor ?? 0, apiContrato.valor_acumulado ?? 0, apiContrato.valor_global ?? 0),
          data_inicio: apiContrato.vigencia_inicio_derivada ?? apiContrato.vigencia_inicio ?? localContrato?.data_inicio ?? null,
          data_termino: apiContrato.vigencia_fim_derivada ?? apiContrato.vigencia_fim ?? localContrato?.data_termino ?? null,
          apiContrato,
          localContrato,
        };
      })
      .filter((contrato) =>
        allowedLocalContractIds === null ||
        (contrato.localId !== null && allowedLocalContractIds.has(contrato.localId)),
      );
  }, [allowedLocalContractIds, apiContratos, contratos, localContratoByNumero]);

  const apiEmpenhosByContratoApiId = useMemo(() => {
    const map = new Map<string, ContratoApiEmpenhoRow[]>();
    for (const empenho of apiEmpenhos) {
      const current = map.get(empenho.contrato_api_id) ?? [];
      current.push(empenho);
      map.set(empenho.contrato_api_id, current);
    }
    return map;
  }, [apiEmpenhos]);

  const apiHistoricosByContratoApiId = useMemo(() => {
    const map = new Map<string, ContratoApiHistoricoRow[]>();
    for (const historico of apiHistoricos) {
      const current = map.get(historico.contrato_api_id) ?? [];
      current.push(historico);
      map.set(historico.contrato_api_id, current);
    }
    return map;
  }, [apiHistoricos]);

  const localEmpenhoByLookupKey = useMemo(() => {
    const map = new Map<string, (typeof empenhos)[number]>();
    for (const empenho of empenhos) {
      for (const key of buildEmpenhoRefKeys(empenho.numero)) {
        if (!map.has(key)) map.set(key, empenho);
      }
    }
    return map;
  }, [empenhos]);

  const openApiDetails = useCallback(async (contrato: ContratoApiRow) => {
    const requestId = ++detailRequest.current;
    setSelectedApiContrato(contrato);
    setSelectedApiDetails(null);
    setIsDetailsOpen(true);
    setIsDetailsLoading(true);
    setDetailsError(null);
    try {
      const details = await contratosApiService.getContratoApiDetails(contrato.id, campusUasg);
      if (requestId !== detailRequest.current) return;
      const campusEmpenhos = details.empenhos.filter((empenho) => isContratoApiCampusEmpenho(empenho, campusUasg));
      const campusEmpenhoIds = new Set(campusEmpenhos.map((empenho) => empenho.id));
      const campusApiEmpenhoIds = new Set(campusEmpenhos.map((empenho) => Number(empenho.api_empenho_id)));
      setSelectedApiDetails({
        ...details,
        empenhos: campusEmpenhos,
        faturaEmpenhos: details.faturaEmpenhos.filter((row) =>
          (row.contrato_api_empenho_id != null && campusEmpenhoIds.has(row.contrato_api_empenho_id)) ||
          (row.api_empenho_id != null && campusApiEmpenhoIds.has(Number(row.api_empenho_id))),
        ),
      });
    } catch (error) {
      if (requestId !== detailRequest.current) return;
      console.error('Contratos: erro ao carregar detalhes do contrato da API', error);
      setDetailsError('Não foi possível carregar os detalhes do contrato. Tente novamente.');
      setSelectedApiDetails({
        historico: [],
        empenhos: [],
        itens: [],
        faturas: [],
        faturaItens: [],
        faturaEmpenhos: [],
      });
    } finally {
      if (requestId === detailRequest.current) setIsDetailsLoading(false);
    }
  }, [campusUasg]);

  const openContractDetails = useCallback(async (contract: ContratoDisplay) => {
    setDetailsError(null);
    let apiContract = contract.apiContrato;

    // Terceirizados não carregam a listagem global da API. Quando solicitam
    // detalhes, resolvemos apenas o contrato local já autorizado, por número.
    if (!apiContract && typeof contratosApiService.getContratoApiByNumeroOrId === 'function') {
      try {
        apiContract = await contratosApiService.getContratoApiByNumeroOrId(contract.numero, campusUasg);
      } catch (error) {
        console.warn('Contratos: não foi possível localizar o contrato na API', error);
      }
    }

    if (apiContract) {
      await openApiDetails(apiContract);
      return;
    }

    // Contratos legados podem não ter correspondente no cache da API. Ainda
    // assim, o ícone deve abrir os dados locais autorizados, sem deixar a ação
    // indisponível para o usuário.
    const now = new Date().toISOString();
    setSelectedApiContrato({
      id: `local-${contract.localId ?? contract.id}`,
      api_contrato_id: 0,
      numero: contract.numero,
      fornecedor_nome: contract.contratada || null,
      fornecedor_documento: contract.cnpj || null,
      unidade_codigo: null,
      unidade_nome: null,
      unidade_origem_codigo: null,
      unidade_origem_nome: null,
      objeto: null,
      processo: null,
      vigencia_inicio: contract.data_inicio ? new Date(contract.data_inicio).toISOString() : null,
      vigencia_fim: contract.data_termino ? new Date(contract.data_termino).toISOString() : null,
      valor_global: contract.valor ?? null,
      valor_acumulado: contract.valor ?? null,
      situacao: true,
      situacao_derivada: true,
      updated_at: now,
      pncp_has_record: false,
      pncp_documentos_checked_at: now,
    });
    setSelectedApiDetails(createEmptyContratoApiDetails());
    setIsDetailsLoading(false);
    setIsDetailsOpen(true);
  }, [campusUasg, openApiDetails]);

  // Mesmas regras de cada visão, usadas no filtro da tabela e nas contagens dos botões.
  const matchesView = useCallback(
    (c: ContratoDisplay, view: ViewFilter) => {
      const apiSituacaoAtiva = !c.apiContrato || c.apiContrato.situacao_derivada === true;
      if (view === 'all') return apiSituacaoAtiva;
      if (view === 'favorites') {
        return Boolean(
          (c.localId && favoriteIdsByType.contrato.has(c.localId)) ||
            (c.apiContrato && favoriteIdsByType.contrato_api?.has(c.apiContrato.id)),
        );
      }
      if (view === 'expired120') {
        const days = contractDaysRemaining(c.data_termino);
        return days !== null && days < 0 && days >= -120;
      }
      if (view === 'expiring90') {
        const days = contractDaysRemaining(c.data_termino);
        return days !== null && days >= 0 && days <= 90 && apiSituacaoAtiva;
      }
      return apiFaturas.some(
        (f) => f.contrato_api_id === c.apiContrato?.id && !['pago', 'siafi apropriado'].includes((f.situacao || '').toLowerCase()),
      );
    },
    [favoriteIdsByType, apiFaturas],
  );

  const filteredContratos = useMemo(() => {
    const searchNormalized = normalizeString(searchTerm);
    const baseContratos = visibleContratos.filter((c) => matchesView(c, viewFilter));

    let result = baseContratos.filter((c) => {
      return normalizeString(c.numero).includes(searchNormalized) || normalizeString(c.contratada).includes(searchNormalized) || normalizeString(c.cnpj || '').includes(searchNormalized) || normalizeString(c.apiContrato?.objeto || '').includes(searchNormalized);
    });

    if (sortConfig) {
      result = [...result].sort((a, b) => {
        if (sortConfig.key === 'numero') {
          const res = a.numero.localeCompare(b.numero, undefined, { numeric: true, sensitivity: 'base' });
          return sortConfig.direction === 'asc' ? res : -res;
        }

        if (sortConfig.key === 'data_inicio') {
          const aTime = a.data_inicio ? new Date(a.data_inicio).getTime() : null;
          const bTime = b.data_inicio ? new Date(b.data_inicio).getTime() : null;
          const aValid = aTime !== null && !Number.isNaN(aTime);
          const bValid = bTime !== null && !Number.isNaN(bTime);

          if (!aValid && !bValid) return a.numero.localeCompare(b.numero, undefined, { numeric: true, sensitivity: 'base' });
          if (!aValid) return 1;
          if (!bValid) return -1;

          if (aTime !== bTime) {
            return sortConfig.direction === 'asc' ? aTime! - bTime! : bTime! - aTime!;
          }
          return a.numero.localeCompare(b.numero, undefined, { numeric: true, sensitivity: 'base' });
        }

        if (sortConfig.key === 'data_termino') {
          const aTime = a.data_termino ? new Date(a.data_termino).getTime() : null;
          const bTime = b.data_termino ? new Date(b.data_termino).getTime() : null;
          const aValid = aTime !== null && !Number.isNaN(aTime);
          const bValid = bTime !== null && !Number.isNaN(bTime);

          if (!aValid && !bValid) return a.numero.localeCompare(b.numero, undefined, { numeric: true, sensitivity: 'base' });
          if (!aValid) return 1;
          if (!bValid) return -1;

          if (aTime !== bTime) {
            return sortConfig.direction === 'asc' ? aTime! - bTime! : bTime! - aTime!;
          }
          return a.numero.localeCompare(b.numero, undefined, { numeric: true, sensitivity: 'base' });
        }

        return 0;
      });
    }

    return result;
  }, [matchesView, visibleContratos, viewFilter, favoriteIdsByType, searchTerm, normalizeString, sortConfig, apiFaturas]);

  const safeFormatDate = formatContractDate;

  const rapReferenceYear = useMemo(() => getRapReferenceYear(empenhos), [empenhos]);

  const getSaldoEmpenhoLocal = useCallback(
    (empenho: (typeof empenhos)[number]) => {
      if (empenho.tipo === 'rap') return getRapSaldoAtual(empenho, rapReferenceYear);
      const liquidado = (empenho.valorLiquidadoAPagar || 0) + (empenho.valorPagoOficial || 0);
      return Math.max(0, empenho.valor - liquidado);
    },
    [rapReferenceYear],
  );

  const getPagoEmpenhoLocal = useCallback(
    (empenho: (typeof empenhos)[number]) =>
      empenho.tipo === 'rap'
        ? getRapLiquidadoNoAno(empenho)
        : Math.max(0, empenho.valorPagoOficial ?? empenho.valorPago ?? 0),
    [],
  );

  const getLocalEmpenhoForApi = useCallback(
    (empenhoApi: ContratoApiEmpenhoRow) => {
      for (const key of buildEmpenhoRefKeys(empenhoApi.numero)) {
        const local = localEmpenhoByLookupKey.get(key);
        if (local) return local;
      }
      return undefined;
    },
    [localEmpenhoByLookupKey],
  );

  const getSaldoEmpenhoApiPreferLocal = useCallback(
    (empenhoApi: ContratoApiEmpenhoRow) => {
      const local = getLocalEmpenhoForApi(empenhoApi);
      return local ? getSaldoEmpenhoLocal(local) : getSaldoEmpenhoApi(empenhoApi);
    },
    [getLocalEmpenhoForApi, getSaldoEmpenhoLocal],
  );

  const getPagoEmpenhoApiPreferLocal = useCallback(
    (empenhoApi: ContratoApiEmpenhoRow) => {
      const local = getLocalEmpenhoForApi(empenhoApi);
      return local ? getPagoEmpenhoLocal(local) : getApiPagoNoAno(empenhoApi);
    },
    [getLocalEmpenhoForApi, getPagoEmpenhoLocal],
  );

  const getEmpenhosDoContrato = useCallback(
    (contratoId: string | null | undefined) => {
      if (!contratoId) return [];
      const linkIds = contratosEmpenhos.filter((l) => l.contrato_id === contratoId).map((l) => l.empenho_id);

      // Compatibilidade: dependendo do histórico/imports, `contratos_empenhos.empenho_id`
      // pode estar armazenando o UUID do empenho OU o número do empenho.
      // Para não "sumir" vínculos na UI, resolvemos por ambos.
      const byId = new Map(empenhos.map((e) => [e.id, e] as const));
      const byNumero = new Map(empenhos.map((e) => [e.numero, e] as const));
      const resolved: typeof empenhos = [];
      const seen = new Set<string>();
      for (const ref of linkIds) {
        const refStr = (ref || '').toString().trim();
        const emp =
          byId.get(refStr) ||
          byNumero.get(refStr) ||
          Array.from(buildEmpenhoRefKeys(refStr))
            .map((key) => localEmpenhoByLookupKey.get(key))
            .find(Boolean);
        if (!emp) continue;
        if (seen.has(emp.id)) continue;
        seen.add(emp.id);
        resolved.push(emp);
      }
      return resolved;
    },
    [empenhos, contratosEmpenhos, localEmpenhoByLookupKey],
  );

  const getValorEmpenhadoLocal = useCallback(
    (contratoId: string | null | undefined) => {
      const emps = getEmpenhosDoContrato(contratoId);
      return emps.reduce((sum, empenho) => sum + (empenho.valor || 0), 0);
    },
    [getEmpenhosDoContrato],
  );

  const getValorEmpenhadoApi = useCallback(
    (contratoApiId: string) => {
      return (apiEmpenhosByContratoApiId.get(contratoApiId) ?? []).reduce((sum, empenho) => sum + (Number(empenho.valor_empenhado) || 0), 0);
    },
    [apiEmpenhosByContratoApiId],
  );

  const getValorEmpenhadoContrato = useCallback(
    (contratoId: string | null | undefined, apiContrato?: ContratoApiRow) => {
      if (apiContrato) {
        const apiTotal = getValorEmpenhadoApi(apiContrato.id);
        if (apiTotal > 0) return apiTotal;
      }
      return getValorEmpenhadoLocal(contratoId);
    },
    [getValorEmpenhadoApi, getValorEmpenhadoLocal],
  );

  const getValorTotalContrato = useCallback((contrato: { valor?: number | null }, apiContrato?: ContratoApiRow, historico: ContratoApiHistoricoRow[] = []) => {
    const valorHistorico = getValorTotalFromHistorico(historico);
    if (valorHistorico > 0) return valorHistorico;

    return contrato.valor || 0;
  }, []);

  const getEmpenhosApiSomente = useCallback(
    (empenhosVinculados: Array<{ numero: string }>, apiContrato?: ContratoApiRow, detailEmpenhos?: ContratoApiEmpenhoRow[]) => {
      if (!apiContrato) return [];
      const localEmpenhosKeys = new Set(empenhosVinculados.flatMap((e) => Array.from(buildEmpenhoRefKeys(e.numero))));
      const empenhosApiVinculados = apiEmpenhosByContratoApiId.get(apiContrato.id) ?? detailEmpenhos ?? [];
      return empenhosApiVinculados.filter((empenhoApi) => {
        const apiKeys = Array.from(buildEmpenhoRefKeys(empenhoApi.numero));
        return apiKeys.length > 0 && !apiKeys.some((key) => localEmpenhosKeys.has(key));
      });
    },
    [apiEmpenhosByContratoApiId],
  );

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key) {
      direction = sortConfig.direction === 'asc' ? 'desc' : 'asc';
    } else {
      direction = defaultSortDirection(key);
    }
    setSortConfig({ key, direction });
  };

  const ariaSort = (key: string) =>
    sortConfig?.key === key ? (sortConfig.direction === 'asc' ? 'ascending' : 'descending') : undefined;

  const SortIcon = ({ columnKey }: { columnKey: string }) => {
    if (!sortConfig || sortConfig.key !== columnKey) return <ArrowUpDown className="ml-2 h-3 w-3 opacity-50" />;
    return sortConfig.direction === 'asc' ? <ChevronUp className="ml-2 h-3 w-3 text-primary" /> : <ChevronDown className="ml-2 h-3 w-3 text-primary" />;
  };

  const lastSyncLabel = useMemo(() => {
    if (!lastApiSyncRun) return 'Ainda não atualizado';
    const rawDate = lastApiSyncRun.finished_at ?? lastApiSyncRun.started_at;
    const parsed = rawDate ? new Date(rawDate) : null;
    const dateLabel = parsed && !Number.isNaN(parsed.getTime()) ? format(parsed, 'dd/MM/yyyy HH:mm') : '-';
    if (lastApiSyncRun.status === 'running') return 'Atualizando…';
    if (lastApiSyncRun.status === 'error') return `Falha na atualização em ${dateLabel}`;
    return `Atualizado em ${dateLabel}`;
  }, [lastApiSyncRun]);

  const handlePncpSynced = useCallback((contratoApiId: string, patch: Partial<ContratoApiRow>) => {
    setApiContratos((prev) =>
      prev.map((item) => (item.id === contratoApiId ? { ...item, ...patch } : item)),
    );
  }, []);

  const handleClearAllFilters = () => {
    setSearchTerm('');
    setViewFilter('all');
  };

  const selectedPageContrato = useMemo(() => selectedApiContrato ? {
    ...selectedApiContrato,
    vigencia_inicio: selectedApiContrato.vigencia_inicio_derivada ?? selectedApiContrato.vigencia_inicio,
    vigencia_fim: selectedApiContrato.vigencia_fim_derivada ?? selectedApiContrato.vigencia_fim,
  } : null, [selectedApiContrato]);

  const selectedDisplay = selectedApiContrato ? visibleContratos.find(c => normalizeContratoNumero(c.numero) === normalizeContratoNumero(selectedApiContrato.numero)) : undefined;
  const selectedLocalEmpenhos = getEmpenhosDoContrato(selectedDisplay?.localId);
  const selectedApiEmpenhos = getEmpenhosApiSomente(selectedLocalEmpenhos, selectedApiContrato ?? undefined, selectedApiDetails?.empenhos);
  const selectedExecution = {
    valorGlobal: getValorTotalContrato(selectedDisplay ?? {}, selectedApiContrato ?? undefined, selectedApiContrato ? apiHistoricosByContratoApiId.get(selectedApiContrato.id) ?? [] : []),
    empenhado: getValorEmpenhadoContrato(selectedDisplay?.localId, selectedApiContrato ?? undefined) || selectedApiEmpenhos.reduce((sum, e) => sum + (Number(e.valor_empenhado) || 0), 0),
    rows: [
      ...selectedLocalEmpenhos.map(e => ({ id: e.id, numero: e.numero, valor: e.tipo === 'rap' ? getRapBaseVigente(e, rapReferenceYear) : e.valor, saldo: getSaldoEmpenhoLocal(e), liquidado: e.tipo === 'rap' ? getRapLiquidadoNoAno(e) : e.valorLiquidado || 0, pago: getPagoEmpenhoLocal(e), fonte: 'SIAFI local', tipo: e.tipo === 'rap' ? 'RAP' : 'Exercício', local: e })),
      ...selectedApiEmpenhos.map(e => {
        const local = getLocalEmpenhoForApi(e);
        const rap = local ? local.tipo === 'rap' : isApiRapEmpenho(e);
        return {
          id: e.id, numero: e.numero,
          valor: rap ? (local ? getRapBaseVigente(local, rapReferenceYear) : getApiRapBase(e)) : Number(e.valor_empenhado) || 0,
          liquidado: rap ? (local ? getRapLiquidadoNoAno(local) : getApiRapLiquidadoPago(e)) : local?.valorLiquidado ?? (Number(e.valor_liquidado) || 0),
          saldo: getSaldoEmpenhoApiPreferLocal(e), pago: getPagoEmpenhoApiPreferLocal(e), tipo: rap ? 'RAP' : 'Exercício', local,
          fonte: local ? 'SIAFI local + vínculo API Comprasnet' : 'API Comprasnet',
        };
      }),
    ].sort((a, b) => compareEmpenhoRefs(a.numero, b.numero)),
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

    if (viewFilter === 'favorites') {
      list.push({
        id: 'view',
        label: 'Visualização',
        value: 'Apenas Favoritos',
        onRemove: () => setViewFilter('all'),
      });
    } else if (viewFilter === 'expired120') {
      list.push({
        id: 'view',
        label: 'Visualização',
        value: 'Vencidos em 120 dias',
        onRemove: () => setViewFilter('all'),
      });
    }

    if (viewFilter === 'expiring90' || viewFilter === 'pending') list.push({
      id: 'view', label: 'Visualização', value: viewFilter === 'expiring90' ? 'A vencer em 90 dias' : 'Com faturas pendentes', onRemove: () => setViewFilter('all'),
    });
    return list;
  }, [searchTerm, viewFilter]);

  // Contagens exibidas nos botões de visão.
  const resumo = useMemo(() => {
    const contagens: Record<ViewFilter, number> = { all: 0, favorites: 0, expired120: 0, expiring90: 0, pending: 0 };
    visibleContratos.forEach((c) => {
      (Object.keys(contagens) as ViewFilter[]).forEach((view) => {
        if (matchesView(c, view)) contagens[view] += 1;
      });
    });
    return { contagens };
  }, [visibleContratos, matchesView]);

  // Valores derivados de cada contrato, compartilhados pela tabela (desktop) e pelos cards (celular).
  const getContratoRowModel = (c: (typeof filteredContratos)[number]) => {
    const apiContrato = c.apiContrato ?? apiContratoByNumero.get(normalizeContratoNumero(c.numero));
    const hasReitoriaOrigin = apiContrato?.unidade_origem_codigo === REITORIA_UG || apiContrato?.unidade_codigo === REITORIA_UG;
    const empenhosVinculados = getEmpenhosDoContrato(c.localId);
    const empenhosApiSomente = getEmpenhosApiSomente(empenhosVinculados, apiContrato);
    const empenhoBadgeItems = [
      ...empenhosVinculados.map((empenho) => ({
        type: 'local' as const,
        numero: empenho.numero,
        empenho,
      })),
      ...empenhosApiSomente.map((empenho) => ({
        type: 'api' as const,
        numero: empenho.numero,
        empenho,
      })),
    ].sort((a, b) => compareEmpenhoRefs(a.numero, b.numero));
    const historicoApi = apiContrato ? (apiHistoricosByContratoApiId.get(apiContrato.id) ?? []) : [];
    const valorTotalContrato = getValorTotalContrato(c, apiContrato, historicoApi);
    const totalEmpenhado = getValorEmpenhadoContrato(c.localId, apiContrato);

    const totalALiquidar =
      empenhosVinculados.reduce((sum, e) => sum + getSaldoEmpenhoLocal(e), 0) +
      empenhosApiSomente.reduce((sum, e) => sum + getSaldoEmpenhoApiPreferLocal(e), 0);
    const totalPagoAno =
      empenhosVinculados.reduce((sum, e) => sum + getPagoEmpenhoLocal(e), 0) +
      empenhosApiSomente.reduce((sum, e) => sum + getPagoEmpenhoApiPreferLocal(e), 0);
    const diasParaFim = contractDaysRemaining(c.data_termino);
    const vigente = diasParaFim !== null && diasParaFim >= 0 && (!apiContrato || apiContrato.situacao_derivada !== false);
    const semEmpenhoNoAno =
      vigente && !empenhoBadgeItems.some((item) => getEmpenhoSortParts(item.numero).year === ANO_ATUAL);
    const favoriteEntity = c.localId
      ? { type: 'contrato' as const, id: c.localId }
      : apiContrato
        ? { type: 'contrato_api' as const, id: apiContrato.id }
        : null;
    const contratoFavorite = favoriteEntity ? isFavorite(favoriteEntity.type, favoriteEntity.id) : false;

    const contractFaturas = apiFaturas.filter((f) => f.contrato_api_id === apiContrato?.id);
    const openFaturas = contractFaturas.filter((f) => {
      const status = (f.situacao || '').toLowerCase();
      return status !== 'pago' && status !== 'siafi apropriado';
    });
    const hasOpenInvoice = openFaturas.length > 0;
    return {
      apiContrato,
      hasReitoriaOrigin,
      empenhosVinculados,
      empenhosApiSomente,
      empenhoBadgeItems,
      historicoApi,
      valorTotalContrato,
      totalEmpenhado,
      totalALiquidar,
      totalPagoAno,
      semEmpenhoNoAno,
      favoriteEntity,
      contratoFavorite,
      contractFaturas,
      openFaturas,
      hasOpenInvoice,
    };
  };

  const rowsWithModel = filteredContratos.map((c) => ({ c, model: getContratoRowModel(c) }));
  if (sortConfig?.key === 'saldo') {
    const factor = sortConfig.direction === 'asc' ? 1 : -1;
    rowsWithModel.sort((a, b) => factor * (a.model.totalALiquidar - b.model.totalALiquidar));
  }

  type EmpenhoChipItem = ReturnType<typeof getContratoRowModel>['empenhoBadgeItems'][number];
  const resolveLocalEmpenho = (item: EmpenhoChipItem) =>
    item.type === 'local' ? item.empenho : getLocalEmpenhoForApi(item.empenho);
  const openEmpenhoFromList = (empenho: Empenho) => {
    setInspectedFromList(true);
    setInspectedEmpenho(empenho);
  };
  const MAX_CHIPS = 4;
  // Mais recentes primeiro: as NEs do ano aparecem antes.
  const renderEmpenhoChips = (items: EmpenhoChipItem[], contratoNumero: string) => (
    <div className="flex flex-wrap items-center gap-1" aria-label={`Empenhos do contrato ${contratoNumero}`}>
      {[...items].reverse().slice(0, MAX_CHIPS).map((item) => {
        const local = resolveLocalEmpenho(item);
        const isAtual = getEmpenhoSortParts(item.numero).year === ANO_ATUAL;
        const chipClass = cn(
          'inline-flex h-6 items-center rounded-md border px-1.5 font-data text-[11px]',
          isAtual ? 'border-action-primary/30 bg-action-primary/5 text-action-primary' : 'border-border bg-muted/40 text-muted-foreground',
        );
        return local ? (
          <button
            key={`${item.type}-${item.numero}`}
            type="button"
            className={cn(chipClass, 'hover:underline')}
            aria-label={`Abrir empenho ${item.numero}`}
            onClick={(event) => {
              event.stopPropagation();
              openEmpenhoFromList(local);
            }}
          >
            {item.numero}
          </button>
        ) : (
          <span key={`${item.type}-${item.numero}`} className={chipClass}>{item.numero}</span>
        );
      })}
      {items.length > MAX_CHIPS ? (
        <span className="text-[11px] text-muted-foreground">+{items.length - MAX_CHIPS}</span>
      ) : null}
    </div>
  );

  if (isLoading || isApiLoading || isPermissionsLoading) {
    return (
      <>
        <PageHeader compact />
        <PageLoadingSkeleton label="Carregando contratos..." />
      </>
    );
  }
  return (
    <>
    <PageHeader compact />
    <div className="space-y-6 pb-10">
      <HeaderActions>
        {lastSyncLabel ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="text-xs text-text-secondary">{lastSyncLabel}</span>
          </div>
        ) : null}
      </HeaderActions>

      <div hidden={isDetailsOpen || !!inspectedEmpenho} className="space-y-6">
      {/* Standard Filter Card */}
      <FilterPanel className="shadow-sm">
        <div className="flex flex-col gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <Input aria-label="Buscar contratos" placeholder="Buscar por número, contratada ou objeto..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="input-system h-10 pl-9 text-sm" />
          </div>
          <div className="overflow-x-auto pb-1">
            <SegmentedControl
              aria-label="Visão dos contratos"
              value={viewFilter}
              onChange={setViewFilter}
              options={[
                { value: 'all', label: 'Vigentes', count: resumo.contagens.all },
                { value: 'expiring90', label: 'A vencer em 90 dias', count: resumo.contagens.expiring90 },
                { value: 'pending', label: 'Com faturas pendentes', count: resumo.contagens.pending },
                { value: 'expired120', label: 'Vencidos (120d)', count: resumo.contagens.expired120 },
                { value: 'favorites', label: 'Favoritos', count: resumo.contagens.favorites },
              ]}
            />
          </div>
        </div>

        {/* Chips de Filtros Ativos (Eixo 04) */}
        <ActiveFilterChips
          filters={activeFilterList}
          onClearAll={activeFilterList.length > 0 ? handleClearAllFilters : undefined}
          filteredCount={filteredContratos.length}
          totalCount={visibleContratos.length}
        />
      </FilterPanel>



      <DataTablePanel
        title="Contratos"
        className="mt-6"
        mobile={
          rowsWithModel.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
              {visibleContratos.length === 0 && contratos.length === 0 && apiContratos.length === 0 ? (
                <CampusDataUnavailable campusUasg={campusUasg} moduleName="Contratos" />
              ) : (
                'Nenhum contrato encontrado.'
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <MobileSortControl
                options={MOBILE_SORT_OPTIONS}
                value={sortConfig?.key}
                direction={sortConfig?.direction ?? 'desc'}
                onValueChange={(key) => setSortConfig({ key, direction: defaultSortDirection(key) })}
                onDirectionChange={(direction) => setSortConfig((current) => (current ? { ...current, direction } : current))}
              />
              <MobileCardList>
                {rowsWithModel.map(({ c, model }) => {
                  const {
                    apiContrato,
                    hasReitoriaOrigin,
                    empenhoBadgeItems,
                    valorTotalContrato,
                    totalALiquidar,
                    totalPagoAno,
                    semEmpenhoNoAno,
                    favoriteEntity,
                    contratoFavorite,
                    openFaturas,
                    hasOpenInvoice,
                  } = model;
                  return (
                    <MobileDataCard
                      key={c.id}
                      className={hasOpenInvoice ? 'border-l-4 border-l-warning' : undefined}
                      onClick={() => void openContractDetails(c)}
                      ariaLabel={`Ver detalhes do contrato ${c.numero}`}
                      badges={
                        <>
                          <Badge variant={vigenciaVariant(c.data_termino, apiContrato)} className="h-5 whitespace-nowrap px-1.5 text-[10px]">
                            {contractDeadlineLabel(c.data_termino)}
                          </Badge>
                          {hasOpenInvoice ? (
                            <Badge variant="outline" className="h-5 whitespace-nowrap border-status-warning/40 bg-status-warning/10 px-1.5 text-[10px] text-status-warning">
                              {openFaturas.length} {openFaturas.length === 1 ? 'fatura pendente' : 'faturas pendentes'}
                            </Badge>
                          ) : null}
                          {semEmpenhoNoAno ? (
                            <Badge variant="outline" className="h-5 whitespace-nowrap border-status-error/40 bg-status-error/10 px-1.5 text-[10px] text-status-error">
                              Sem empenho em {ANO_ATUAL}
                            </Badge>
                          ) : null}
                          {hasReitoriaOrigin ? (
                            <Badge variant="secondary" className="h-5 rounded-md px-1.5 text-[10px]">Origem Reitoria</Badge>
                          ) : null}
                        </>
                      }
                      actions={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={contratoFavorite ? `Remover contrato ${c.numero} dos favoritos` : `Favoritar contrato ${c.numero}`}
                          className={cn('h-9 w-9', contratoFavorite ? 'text-warning' : 'text-muted-foreground')}
                          disabled={isFavoritePending || !favoriteEntity}
                          onClick={() => {
                            if (favoriteEntity) void toggleFavorite(favoriteEntity.type, favoriteEntity.id);
                          }}
                        >
                          <Star className={cn('h-4 w-4', contratoFavorite ? 'fill-current' : '')} />
                        </Button>
                      }
                      title={<span className="font-data text-primary">{c.numero}</span>}
                      subtitle={c.contratada}
                      valueLabel="Valor global"
                      value={formatCurrency(valorTotalContrato)}
                      valueClassName="text-action-primary"
                      description={apiContrato?.objeto || 'Objeto não informado'}
                      fields={[
                        { label: `Pago em ${ANO_ATUAL}`, value: formatCurrency(totalPagoAno) },
                        {
                          label: 'Saldo a liquidar',
                          value: (
                            <span className={cn('font-semibold', totalALiquidar > 0 ? 'text-status-warning' : 'text-muted-foreground')}>
                              {formatCurrency(totalALiquidar)}
                            </span>
                          ),
                        },
                      ]}
                      footer={
                        empenhoBadgeItems.length > 0 ? (
                          <div onClick={(event) => event.stopPropagation()}>
                            {renderEmpenhoChips(empenhoBadgeItems, c.numero)}
                          </div>
                        ) : undefined
                      }
                    />
                  );
                })}
              </MobileCardList>
            </div>
          )
        }
      >
        <Table>
          <TableHeader className="bg-surface-subtle/70">
            <TableRow className="hover:bg-transparent border-b border-border-default/50">
              <TableHead className="h-11 cursor-pointer px-6 transition-colors hover:bg-surface-subtle" aria-sort={ariaSort('numero')} onClick={() => handleSort('numero')}>
                <div className="flex items-center">
                  Contrato
                  <SortIcon columnKey="numero" />
                </div>
              </TableHead>
              <TableHead className="h-11 px-4">Contratada</TableHead>
              <TableHead className="h-11 cursor-pointer px-4 text-right transition-colors hover:bg-surface-subtle" aria-sort={ariaSort('data_termino')} onClick={() => handleSort('data_termino')}>
                <div className="flex items-center justify-end">
                  Vigência
                  <SortIcon columnKey="data_termino" />
                </div>
              </TableHead>
              <TableHead className="h-11 px-4 text-right">Valor global</TableHead>
              <TableHead className="h-11 px-4">Empenhos do campus</TableHead>
              <TableHead className="h-11 px-4 text-right">Pago em {ANO_ATUAL}</TableHead>
              <TableHead className="h-11 cursor-pointer px-4 text-right transition-colors hover:bg-surface-subtle" aria-sort={ariaSort('saldo')} onClick={() => handleSort('saldo')}>
                <div className="flex items-center justify-end">
                  Saldo a liquidar
                  <SortIcon columnKey="saldo" />
                </div>
              </TableHead>
              <TableHead className="h-11 w-12 px-4 text-center">
                <span className="sr-only">Ações</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rowsWithModel.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="h-32 text-center text-muted-foreground italic">
                  {visibleContratos.length === 0 && contratos.length === 0 && apiContratos.length === 0 ? (
                    <CampusDataUnavailable campusUasg={campusUasg} moduleName="Contratos" />
                  ) : (
                    'Nenhum contrato encontrado.'
                  )}
                </TableCell>
              </TableRow>
            ) : (
              rowsWithModel.map(({ c, model }) => {
                const {
                  apiContrato,
                  hasReitoriaOrigin,
                  empenhoBadgeItems,
                  valorTotalContrato,
                  totalEmpenhado,
                  totalALiquidar,
                  totalPagoAno,
                  semEmpenhoNoAno,
                  favoriteEntity,
                  contratoFavorite,
                  openFaturas,
                  hasOpenInvoice,
                } = model;
                return (
                  <TableRow
                    key={c.id}
                    className={cn(
                      'border-b border-border-default/40 transition-all last:border-0',
                      hasOpenInvoice
                        ? 'bg-warning/[0.04] hover:bg-warning/[0.08] border-l-4 border-l-warning'
                        : 'hover:bg-surface-subtle/60'
                    )}
                  >
                    <TableCell className="py-3 px-6">
                      <div className="flex flex-wrap items-center gap-2">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={contratoFavorite ? `Remover contrato ${c.numero} dos favoritos` : `Favoritar contrato ${c.numero}`}
                              className={cn(
                                'h-8 w-8 hover:bg-warning/10',
                                contratoFavorite
                                  ? 'text-warning hover:text-warning/80'
                                  : 'text-muted-foreground hover:text-warning',
                              )}
                              disabled={isFavoritePending || !favoriteEntity}
                              onClick={() => {
                                if (favoriteEntity) void toggleFavorite(favoriteEntity.type, favoriteEntity.id);
                              }}
                            >
                              <Star className={cn('h-4 w-4', contratoFavorite ? 'fill-current' : '')} />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            {favoriteEntity ? (contratoFavorite ? 'Remover dos favoritos' : 'Favoritar contrato') : 'Favorito indisponivel para este contrato'}
                          </TooltipContent>
                        </Tooltip>
                        <button type="button" className="font-data text-sm font-semibold text-primary hover:underline underline-offset-4" onClick={() => void openContractDetails(c)}>{c.numero}</button>
                        {hasOpenInvoice ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Badge variant="outline" className="border-status-warning/40 bg-status-warning/10 text-status-warning text-xs whitespace-nowrap">
                                {openFaturas.length} {openFaturas.length === 1 ? 'fatura pendente' : 'faturas pendentes'}
                              </Badge>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-xs p-3 space-y-2 border-border-default/60 shadow-lifted">
                              <div className="space-y-1">
                                <span className="font-bold text-xs text-status-warning block">Faturas pendentes:</span>
                                <div className="text-[11px] space-y-1 font-mono">
                                  {openFaturas.map((f) => (
                                    <div key={f.id} className="flex justify-between gap-4 border-b border-border-default/40 pb-0.5 last:border-0 last:pb-0">
                                      <span>#{f.numero_instrumento_cobranca || f.api_fatura_id}</span>
                                      <span className="font-semibold text-status-warning">{f.situacao}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        ) : null}
                        {semEmpenhoNoAno ? (
                          <Badge variant="outline" className="whitespace-nowrap border-status-error/40 bg-status-error/10 text-xs text-status-error">
                            Sem empenho em {ANO_ATUAL}
                          </Badge>
                        ) : null}
                        {hasReitoriaOrigin ? (
                          <Badge variant="secondary" className="rounded-md text-[10px]" title="Contrato com unidade de origem 158155 (Reitoria).">
                            Origem Reitoria
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-2 max-w-sm line-clamp-2 text-xs text-muted-foreground" title={apiContrato?.objeto || ''}>{apiContrato?.objeto || 'Objeto não informado'}</p>
                    </TableCell>
                    <TableCell className="py-3 px-4">
                      <div className="flex flex-col gap-1">
                        <span className="text-sm font-medium text-text-primary">{c.contratada}</span>
                        {c.cnpj && <span className="font-data text-xs text-text-secondary">{formatarDocumento(c.cnpj)}</span>}
                      </div>
                    </TableCell>
                    <TableCell className="py-3 px-4 text-right">
                      <div className="flex flex-col items-end gap-1 text-xs">
                        <span className="whitespace-nowrap text-text-secondary">{safeFormatDate(c.data_inicio)} a {safeFormatDate(c.data_termino)}</span>
                        <Badge variant={vigenciaVariant(c.data_termino, apiContrato)} className="whitespace-nowrap">
                          {contractDeadlineLabel(c.data_termino)}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className="py-3 px-4 text-right">
                      <span className="whitespace-nowrap text-sm font-semibold text-action-primary">{formatCurrency(valorTotalContrato)}</span>
                    </TableCell>
                    <TableCell className="py-3 px-4">
                      {empenhoBadgeItems.length > 0 ? (
                        <div className="max-w-[16rem] space-y-1">
                          {renderEmpenhoChips(empenhoBadgeItems, c.numero)}
                          <p className="text-xs text-muted-foreground">Empenhado {formatCurrency(totalEmpenhado)}</p>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Nenhum empenho</span>
                      )}
                    </TableCell>
                    <TableCell className="py-3 px-4 text-right">
                      <span className="whitespace-nowrap font-data text-sm font-semibold">{formatCurrency(totalPagoAno)}</span>
                    </TableCell>
                    <TableCell className="py-3 px-4 text-right">
                      <span className={cn('whitespace-nowrap font-semibold text-sm', totalALiquidar > 0 ? 'text-status-warning' : 'text-muted-foreground')}>{formatCurrency(totalALiquidar)}</span>
                    </TableCell>
                    <TableCell className="py-3 px-4 text-center">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-text-secondary hover:text-action-primary hover:bg-surface-subtle"
                            aria-label={`Ver detalhes do contrato ${c.numero}`}
                            onClick={() => void openContractDetails(c)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          Ver detalhes
                        </TooltipContent>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </DataTablePanel>

      </div>
      <div hidden={!!inspectedEmpenho}>
      <ContratoApiDetailsSheet presentation="page" campusUasg={campusUasg} error={detailsError} onRetry={() => selectedApiContrato && void openApiDetails(selectedApiContrato)} onPncpSynced={handlePncpSynced} execution={selectedExecution} onOpenEmpenho={(empenho) => { setInspectedFromList(false); setInspectedEmpenho(empenho); }} open={isDetailsOpen} onOpenChange={open => { if (!open) detailRequest.current++; setIsDetailsOpen(open); }} contrato={selectedPageContrato} details={selectedApiDetails} lastSyncRun={lastApiSyncRun} loading={isDetailsLoading} />
      </div>
      {inspectedEmpenho && <EmpenhoDialog presentation="page" backLabel={inspectedFromList ? 'Voltar aos contratos' : 'Voltar ao contrato'} readOnly open={!!inspectedEmpenho} onOpenChange={open => { if (!open) { setInspectedEmpenho(null); setInspectedFromList(false); } }} empenho={inspectedEmpenho} atividades={atividades} onSave={() => {}} />}
    </div>
    </>
  );
}
