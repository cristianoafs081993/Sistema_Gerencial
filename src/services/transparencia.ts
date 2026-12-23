import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { DocumentoDespesa, DocumentoDespesaAPI, OperacaoEmpenho, DocumentoItem, Retencao, CreditoDisponivel } from '@/types';
import { formatarDocumento, parseCurrency } from '@/lib/utils';
import { calcularEmpenhoAnulado, type EmpenhoAnulado } from '@/utils/empenhoAnulado';
import { parseCondhConsulta } from '@/lib/paletteSearch';
import { addDays, format, isAfter, isBefore, parse } from 'date-fns';
import { dominioService } from './dominio';
import { creditosDisponiveisService } from './creditosDisponiveis';

const API_BASE = '/api-transparencia/api-de-dados/despesas/documentos';
const API_ITENS_EMPENHO = '/api-transparencia/api-de-dados/despesas/itens-de-empenho';
const API_HISTORICO = '/api-transparencia/api-de-dados/despesas/itens-de-empenho/historico';
const UNIDADE_GESTORA = '158366';
const GESTAO = '26435';
const API_KEY = '931d4d57337bef94e775337c318342e9';
const PORTAL_PAGE_LIMIT = 30;
const PORTAL_ITENS_CACHE_ROWS_SELECT = [
    'id',
    'empenho_lookup_key',
    'empenho_numero',
    'codigo_documento',
    'codigo_item_empenho',
    'sequencial',
    'descricao',
    'codigo_subelemento',
    'descricao_subelemento',
    'valor_atual',
    'historico',
    'raw_data',
    'fetched_at',
].join(',');
const DOCUMENTOS_HABEIS_SELECT = 'id,valor_original,valor_pago,estado,processo,favorecido_nome,favorecido_documento,data_emissao,fonte_sof,empenho_numero';
const DOCUMENTOS_HABEIS_ITENS_SELECT = 'id,documento_habil_id,doc_tipo,data_emissao,valor,observacao,empenho_numero,origem';
const DOCUMENTOS_HABEIS_SITUACOES_SELECT = 'id,documento_habil_id,situacao_codigo,valor,is_retencao,created_at';

export type LiquidacaoPorEmpenho = {
    documentoHabil: string;
    empenhoNumero: string;
    empenhoNumeroNormalizado: string;
    dataEmissao: string;
    valor: number;
};

export type PortalTransparenciaItemEmpenhoHistorico = {
    data: string;
    operacao: string;
    quantidade: number;
    valorUnitario: number;
    valorTotal: number;
};

export type PortalTransparenciaItemEmpenho = {
    codigoItemEmpenho: string;
    sequencial: number;
    descricao: string;
    codigoSubelemento: string;
    descricaoSubelemento: string;
    valorAtual: number;
    historico: PortalTransparenciaItemEmpenhoHistorico[];
};

// Delay para evitar Rate Limit (se necessário)
type PortalItensCacheStatus = {
    status: 'found' | 'not_found' | 'error';
    rows_count: number | null;
    expires_at: string;
};

type PortalItensCacheRow = {
    codigo_item_empenho: string | null;
    sequencial: number | null;
    descricao: string | null;
    codigo_subelemento: string | null;
    descricao_subelemento: string | null;
    valor_atual: number | string | null;
    historico: PortalTransparenciaItemEmpenhoHistorico[] | null;
};

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const normalizeDocId = (id: string | undefined): string => {
    if (!id) return '';
    const trimmed = id.trim();
    return trimmed.length > 12 ? trimmed.slice(-12) : trimmed;
};

const LIQUIDACOES_DH_BATCH_SIZE = 40;

export const normalizeEmpenhoNumero = (numero?: string | null): string => {
    const normalized = String(numero || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    const match = normalized.match(/(\d{4}NE\d{6})$/);
    return match?.[1] || normalized;
};

const buildPortalEmpenhoCodigoDocumento = (numeroEmpenho: string, ug = UNIDADE_GESTORA): string => {
    const numeroNormalizado = normalizeEmpenhoNumero(numeroEmpenho);
    return numeroNormalizado ? `${ug}${GESTAO}${numeroNormalizado}` : '';
};

const isMissingCacheTableError = (error: unknown): boolean => {
    if (!error || typeof error !== 'object') return false;
    const record = error as { code?: unknown; message?: unknown };
    const code = String(record.code ?? '');
    const message = String(record.message ?? '').toLowerCase();
    return (
        code === 'PGRST205' ||
        code === '42P01' ||
        message.includes('could not find the table') ||
        (message.includes('relation') && message.includes('does not exist'))
    );
};

const fetchPortalTransparenciaPage = async <T>(url: string): Promise<T[]> => {
    const response = await fetch(url, {
        headers: {
            accept: 'application/json',
            'chave-api-dados': API_KEY,
        },
    });

    if (!response.ok) {
        throw new Error(`Portal da Transparencia retornou HTTP ${response.status}`);
    }

    const data = await response.json();
    return Array.isArray(data) ? (data as T[]) : [];
};

const fetchPortalTransparenciaPaginated = async <T>(buildUrl: (page: number) => string): Promise<T[]> => {
    const rows: T[] = [];

    for (let page = 1; page <= PORTAL_PAGE_LIMIT; page += 1) {
        let pageRows: T[];
        try {
            pageRows = await fetchPortalTransparenciaPage<T>(buildUrl(page));
        } catch (error) {
            if (rows.length > 0) {
                console.warn('Portal da Transparencia: falha em pagina complementar, preservando dados ja recebidos.', error);
                break;
            }
            throw error;
        }
        rows.push(...pageRows);
        if (pageRows.length === 0) break;
    }

    return rows;
};

const mapPortalItemEmpenhoHistorico = (
    row: Record<string, unknown>,
): PortalTransparenciaItemEmpenhoHistorico => ({
    data: String(row.data || ''),
    operacao: String(row.operacao || ''),
    quantidade: parseCurrency(String(row.quantidade || '0')),
    valorUnitario: parseCurrency(String(row.valorUnitario || '0')),
    valorTotal: parseCurrency(String(row.valorTotal || '0')),
});

const mapPortalItemEmpenho = (
    row: Record<string, unknown>,
    historico: PortalTransparenciaItemEmpenhoHistorico[] = [],
): PortalTransparenciaItemEmpenho => ({
    codigoItemEmpenho: String(row.codigoItemEmpenho || ''),
    sequencial: Number(row.sequencial || 0),
    descricao: String(row.descricao || '').trim(),
    codigoSubelemento: String(row.codigoSubelemento || '').trim(),
    descricaoSubelemento: String(row.descricaoSubelemento || '').trim(),
    valorAtual: parseCurrency(String(row.valorAtual || '0')),
    historico,
});

const mapPortalCacheRowToItem = (row: PortalItensCacheRow): PortalTransparenciaItemEmpenho => ({
    codigoItemEmpenho: String(row.codigo_item_empenho || ''),
    sequencial: Number(row.sequencial || 0),
    descricao: String(row.descricao || '').trim(),
    codigoSubelemento: String(row.codigo_subelemento || '').trim(),
    descricaoSubelemento: String(row.descricao_subelemento || '').trim(),
    valorAtual: parseCurrency(String(row.valor_atual || '0')),
    historico: Array.isArray(row.historico) ? row.historico : [],
});

const getItensEmpenhoPortalDireto = async (
    numeroEmpenho: string,
    options: { includeHistorico?: boolean } = {},
): Promise<PortalTransparenciaItemEmpenho[]> => {
    const codigoDocumento = buildPortalEmpenhoCodigoDocumento(numeroEmpenho);
    if (!codigoDocumento) return [];

    const itens = await fetchPortalTransparenciaPaginated<Record<string, unknown>>(
        (page) => `${API_ITENS_EMPENHO}?codigoDocumento=${encodeURIComponent(codigoDocumento)}&pagina=${page}`,
    );

    const mappedItens = itens.map((item) => mapPortalItemEmpenho(item));
    if (!options.includeHistorico) return mappedItens;

    return Promise.all(
        mappedItens.map(async (item) => {
            if (!item.sequencial) return item;

            try {
                const historicoRows = await fetchPortalTransparenciaPaginated<Record<string, unknown>>(
                    (page) =>
                        `${API_HISTORICO}?codigoDocumento=${encodeURIComponent(codigoDocumento)}&sequencial=${item.sequencial}&pagina=${page}`,
                );

                return {
                    ...item,
                    historico: historicoRows.map(mapPortalItemEmpenhoHistorico),
                };
            } catch (error) {
                console.warn('Portal da Transparencia: falha no historico do subitem, preservando o item base.', error);
                return item;
            }
        }),
    );
};

const getCachedItensEmpenhoPortal = async (numeroEmpenho: string): Promise<{
    available: boolean;
    hasStatus?: boolean;
    status?: PortalItensCacheStatus['status'] | 'missing';
    isFresh?: boolean;
    rowsCount?: number;
    rows?: PortalTransparenciaItemEmpenho[];
}> => {
    const lookupKey = normalizeEmpenhoNumero(numeroEmpenho);
    if (!lookupKey) return { available: true, hasStatus: false, isFresh: true, rowsCount: 0, rows: [] };

    const { data: status, error: statusError } = await supabase
        .from('portal_transparencia_empenho_itens_cache_status')
        .select('status, rows_count, expires_at')
        .eq('empenho_lookup_key', lookupKey)
        .maybeSingle();

    if (statusError) {
        if (isMissingCacheTableError(statusError)) return { available: false };
        throw statusError;
    }

    if (!status) return { available: true, hasStatus: false, status: 'missing', isFresh: false, rowsCount: 0, rows: [] };

    const typedStatus = status as PortalItensCacheStatus;
    const isFresh = new Date(typedStatus.expires_at).getTime() > Date.now();
    if (typedStatus.status === 'not_found') {
        return {
            available: true,
            hasStatus: true,
            status: typedStatus.status,
            isFresh,
            rowsCount: Number(typedStatus.rows_count ?? 0),
            rows: [],
        };
    }


    const { data: rows, error: rowsError } = await supabase
        .from('portal_transparencia_empenho_itens_cache')
        .select(PORTAL_ITENS_CACHE_ROWS_SELECT)
        .eq('empenho_lookup_key', lookupKey)
        .order('sequencial', { ascending: true });

    if (rowsError) {
        if (isMissingCacheTableError(rowsError)) return { available: false };
        throw rowsError;
    }

    const mappedRows = ((rows ?? []) as PortalItensCacheRow[]).map(mapPortalCacheRowToItem);
    const expectsCachedRows = typedStatus.status === 'found' && Number(typedStatus.rows_count ?? 0) > 0;
    const hasInconsistentRows = expectsCachedRows && mappedRows.length === 0;
    return {
        available: true,
        hasStatus: true,
        status: typedStatus.status,
        isFresh: isFresh && !hasInconsistentRows,
        rowsCount: mappedRows.length > 0 ? mappedRows.length : Number(typedStatus.rows_count ?? 0),
        rows: mappedRows,
    };
};

type ItensCacheFunctionResult = {
    status?: 'found' | 'not_found' | 'error' | 'missing';
    rows: PortalTransparenciaItemEmpenho[];
};

const getItensCacheRowsViaFunction = async (
    numeroEmpenho: string,
    options: { readCacheOnly?: boolean; source: string },
): Promise<ItensCacheFunctionResult | null> => {
    const { data, error } = await supabase.functions.invoke('refresh-portal-transparencia-itens-cache', {
        body: {
            empenhoNumero: numeroEmpenho,
            returnRows: true,
            ...(options.readCacheOnly ? { readCacheOnly: true } : {}),
            source: options.source,
        },
    });

    if (error) {
        console.warn('Portal da Transparencia: falha ao atualizar cache de subitens pela Edge Function', error);
        return null;
    }

    const firstResult = (data as {
        results?: Array<{
            status?: ItensCacheFunctionResult['status'];
            rows?: PortalItensCacheRow[];
        }>;
    } | null)?.results?.[0];
    if (!firstResult) return null;

    return {
        status: firstResult.status,
        rows: (firstResult.rows ?? []).map(mapPortalCacheRowToItem),
    };
};

const triggerItensCacheRefresh = (numeroEmpenho: string, source: string) => {
    void Promise.resolve(
        supabase.functions.invoke('refresh-portal-transparencia-itens-cache', {
            body: {
                empenhoNumero: numeroEmpenho,
                source,
            },
        }),
    )
        .then((result) => {
            const error = result?.error;
            if (error) {
                console.warn('Portal da Transparencia: falha ao acionar refresh do cache de subitens', error);
            }
        })
        .catch((error) => {
            console.warn('Portal da Transparencia: falha ao acionar refresh do cache de subitens', error);
        });
};

type DocumentoImportState = {
    doc: {
        id: string;
        valor_original: number;
        processo: string;
        estado: string;
        favorecido_documento: string;
        favorecido_nome: string;
        data_emissao: string;
        updated_at: string;
    };
    situacoes: Map<string, {
        documento_habil_id: string;
        situacao_codigo: string;
        valor: number;
        is_retencao: boolean;
    }>;
    itens: Map<string, {
        id: string;
        documento_habil_id: string;
        doc_tipo: string;
        valor: number;
        data_emissao: string;
        observacao: string;
    }>;
};

export type PortalDocumentoEmpenho = {
    documento: string;
    docTipo: string;
    dataEmissao: string | null;
    favorecidoNome: string | null;
    valor: number | null;
    valorDocumento: number | null;
    observacao: string | null;
    processo: string | null;
    documentoHabilId: string | null;
    vinculoMetodo: string | null;
};

export type PortalDocumentosEmpenhoResultado = {
    documentos: PortalDocumentoEmpenho[];
    sincronizadoEm: string | null;
};

const toNumberOrNull = (value: unknown) => (value === null || value === undefined || value === '' ? null : Number(value));

export const transparenciaService = {
    /**
     * NS e OB do empenho no Portal da Transparência, com observação e a NP/RP do
     * SIAFI a que foram ligadas (cache gravado por sync-portal-documentos-empenho).
     */
    async getDocumentosPortalPorEmpenho(numeroEmpenho: string, ug?: string): Promise<PortalDocumentosEmpenhoResultado> {
        const numero = normalizeEmpenhoNumero(numeroEmpenho) || numeroEmpenho.trim().toUpperCase();
        let query = supabase
            .from('portal_documentos_empenho')
            .select('documento,doc_tipo,data_emissao,favorecido_nome,valor,valor_documento,observacao,processo,documento_habil_id,vinculo_metodo')
            .eq('empenho_numero', numero)
            .order('data_emissao', { ascending: false })
            .order('documento', { ascending: false });
        let statusQuery = supabase
            .from('portal_documentos_empenho_status')
            .select('sincronizado_em')
            .eq('empenho_numero', numero)
            .order('sincronizado_em', { ascending: false })
            .limit(1);
        if (ug) {
            query = query.eq('ug', ug);
            statusQuery = statusQuery.eq('ug', ug);
        }
        const [{ data, error }, { data: status }] = await Promise.all([query, statusQuery]);
        if (error) throw error;
        return {
            sincronizadoEm: (status?.[0]?.sincronizado_em as string | null | undefined) ?? null,
            documentos: ((data || []) as Array<Record<string, unknown>>).map((row) => ({
                documento: String(row.documento || ''),
                docTipo: String(row.doc_tipo || ''),
                dataEmissao: row.data_emissao ? String(row.data_emissao) : null,
                favorecidoNome: row.favorecido_nome ? String(row.favorecido_nome) : null,
                valor: toNumberOrNull(row.valor),
                valorDocumento: toNumberOrNull(row.valor_documento),
                observacao: row.observacao ? String(row.observacao) : null,
                processo: row.processo ? String(row.processo) : null,
                documentoHabilId: row.documento_habil_id ? String(row.documento_habil_id) : null,
                vinculoMetodo: row.vinculo_metodo ? String(row.vinculo_metodo) : null,
            })),
        };
    },

    /**
     * Valor que uma NE zerada teve antes da anulação. Consulta o Portal direto pela
     * UG emitente: o cache de itens é por número resumido, que se repete entre UGs.
     */
    async getEmpenhoAnulado(numeroEmpenho: string, ug: string): Promise<EmpenhoAnulado | null> {
        const codigoDocumento = encodeURIComponent(buildPortalEmpenhoCodigoDocumento(numeroEmpenho, ug));
        const itens = await fetchPortalTransparenciaPaginated<Record<string, unknown>>(
            (page) => `${API_ITENS_EMPENHO}?codigoDocumento=${codigoDocumento}&pagina=${page}`,
        );
        const historicos = await Promise.all(
            itens.map((item) => fetchPortalTransparenciaPaginated<Record<string, unknown>>(
                (page) => `${API_HISTORICO}?codigoDocumento=${codigoDocumento}&sequencial=${Number(item.sequencial)}&pagina=${page}`,
            )),
        );
        return calcularEmpenhoAnulado(historicos.flat().map(mapPortalItemEmpenhoHistorico));
    },

    async getItensEmpenhoPortal(
        numeroEmpenho: string,
        options: { includeHistorico?: boolean } = {},
    ): Promise<PortalTransparenciaItemEmpenho[]> {
        if (options.includeHistorico) {
            return getItensEmpenhoPortalDireto(numeroEmpenho, options);
        }

        try {
            const cached = await getCachedItensEmpenhoPortal(numeroEmpenho);
            if (cached.available) {
                const cachedRows = cached.rows ?? [];
                // not_found pode ter sido gravado durante uma falha transitória do Portal.
                // Revalide no primeiro acesso antes de declarar que a NE não possui subitens.
                if (cached.isFresh && cached.status !== 'error' && cachedRows.length > 0) return cachedRows;

                if (cachedRows.length > 0) {
                    triggerItensCacheRefresh(numeroEmpenho, 'frontend-cache-stale');
                    return cachedRows;
                }

                const refreshed = await getItensCacheRowsViaFunction(numeroEmpenho, {
                    source: cached.hasStatus
                        ? cached.status === 'not_found' ? 'frontend-cache-recheck' : 'frontend-cache-repair'
                        : 'frontend-cache-miss',
                });
                if (refreshed?.status === 'found' && refreshed.rows.length > 0) return refreshed.rows;
                if (refreshed?.status === 'not_found') {
                    // A consulta direta confirma o vazio e cobre respostas transitórias da Edge Function.
                    return getItensEmpenhoPortalDireto(numeroEmpenho, options);
                }
            }
        } catch (error) {
            console.warn('Portal da Transparencia: falha ao consultar cache de subitens, tentando consulta direta.', error);
        }

        return getItensEmpenhoPortalDireto(numeroEmpenho, options);
    },

    async getLiquidacoesPorEmpenhos(empenhoNumeros: string[]): Promise<LiquidacaoPorEmpenho[]> {
        const uniqueNumeros = Array.from(new Set(empenhoNumeros.map(normalizeEmpenhoNumero).filter(Boolean)));
        if (uniqueNumeros.length === 0) return [];

        const numerosSet = new Set(uniqueNumeros);
        const rows: LiquidacaoPorEmpenho[] = [];
        const seen = new Set<string>();

        // Uma consulta por lote de NEs (antes era uma por NE, refeita a cada
        // atualização do Dashboard).
        for (let index = 0; index < uniqueNumeros.length; index += LIQUIDACOES_DH_BATCH_SIZE) {
            const lote = uniqueNumeros.slice(index, index + LIQUIDACOES_DH_BATCH_SIZE);
            const { data, error } = await supabase
                .from('documentos_habeis')
                .select('id, empenho_numero, data_emissao, valor_original')
                .or(lote.map((numero) => `empenho_numero.ilike.*${numero}*`).join(','))
                .order('data_emissao', { ascending: true });

            if (error) throw error;

            for (const row of (data || []) as Array<Record<string, unknown>>) {
                const mapped = {
                    documentoHabil: String(row.id || ''),
                    empenhoNumero: String(row.empenho_numero || ''),
                    empenhoNumeroNormalizado: normalizeEmpenhoNumero(String(row.empenho_numero || '')),
                    dataEmissao: String(row.data_emissao || ''),
                    valor: Number(row.valor_original || 0),
                };
                if (!mapped.documentoHabil || !numerosSet.has(mapped.empenhoNumeroNormalizado)) continue;
                if (!mapped.dataEmissao || mapped.valor <= 0) continue;
                const dedupeKey = `${mapped.documentoHabil}:${mapped.empenhoNumeroNormalizado}`;
                if (seen.has(dedupeKey)) continue;
                seen.add(dedupeKey);
                rows.push(mapped);
            }
        }

        return rows.sort((a, b) => a.dataEmissao.localeCompare(b.dataEmissao));
    },

    async getDocumentos(filters?: {
        startDate?: Date;
        endDate?: Date;
        search?: string;
        page?: number;
        perPage?: number;
        orderBy?: string;
        orderDirection?: 'asc' | 'desc';
    }): Promise<{ data: DocumentoDespesa[]; total: number }> {
        const page = filters?.page || 1;
        const perPage = filters?.perPage || 10;
        const from = (page - 1) * perPage;
        const to = from + perPage - 1;

        let query = supabase
            .from('documentos_habeis')
            .select('*, itens:documentos_habeis_itens(*), situacoes:documentos_habeis_situacoes(*)', { count: 'exact' });

        if (filters?.orderBy) {
            let orderCol = filters.orderBy;
            if (orderCol === 'dataEmissao') orderCol = 'data_emissao';
            if (orderCol === 'documento') orderCol = 'id';
            query = query.order(orderCol, { ascending: filters.orderDirection === 'asc' });
        } else {
            query = query.order('data_emissao', { ascending: false });
        }

        query = query.range(from, to);

        if (filters?.startDate) {
            query = query.gte('data_emissao', format(filters.startDate, 'yyyy-MM-dd'));
        }
        if (filters?.endDate) {
            query = query.lte('data_emissao', format(filters.endDate, 'yyyy-MM-dd'));
        }
        if (filters?.search) {
            query = query.or(`id.ilike.%${filters.search}%,observacao.ilike.%${filters.search}%,favorecido_nome.ilike.%${filters.search}%,favorecido_documento.ilike.%${filters.search}%`);
        }

        const { data, error, count } = await query;
        if (error) throw error;

        const mappedData: DocumentoDespesa[] = (data as Array<Record<string, unknown>>).map((doc) => ({
            id: String(doc.id || ''),
            valor_original: Number(doc.valor_original || 0),
            valor_pago: Number(doc.valor_pago || 0),
            estado: String(doc.estado || 'PENDENTE DE REALIZAÇÃO'),
            processo: String(doc.processo || ''),
            favorecido_nome: String(doc.favorecido_nome || ''),
            favorecido_documento: String(doc.favorecido_documento || ''),
            data_emissao: String(doc.data_emissao || ''),
            fonte_sof: doc.fonte_sof ? String(doc.fonte_sof) : undefined,
            empenho_numero: doc.empenho_numero ? String(doc.empenho_numero) : undefined,
            empenho_id: doc.empenho_id ? String(doc.empenho_id) : undefined,
            itens: ((doc.itens || []) as Array<Record<string, unknown>>).map((item) => ({
                id: String(item.id || ''),
                documento_habil_id: String(item.documento_habil_id || ''),
                doc_tipo: String(item.doc_tipo || ''),
                data_emissao: item.data_emissao ? String(item.data_emissao) : undefined,
                valor: Number(item.valor || 0),
                observacao: item.observacao ? String(item.observacao) : undefined
            })),
            situacoes: ((doc.situacoes || []) as Array<Record<string, unknown>>).map((sit) => ({
                id: sit.id ? String(sit.id) : undefined,
                documento_habil_id: String(sit.documento_habil_id || ''),
                situacao_codigo: String(sit.situacao_codigo || ''),
                valor: Number(sit.valor || 0),
                is_retencao: Boolean(sit.is_retencao)
            }))
        }));

        return { data: mappedData, total: count || 0 };
    },

    async getDocumentosPorFavorecido(
        favorecidoDocumentoOuNumero: string,
        options?: { page?: number; perPage?: number; client?: SupabaseClient },
    ): Promise<{ data: DocumentoDespesa[]; total: number }> {
        const consulta = parseCondhConsulta(favorecidoDocumentoOuNumero);
        if (!consulta) {
            return { data: [], total: 0 };
        }

        const page = Math.max(1, Math.floor(options?.page || 1));
        const perPage = Math.max(1, Math.floor(options?.perPage || 20));
        const from = (page - 1) * perPage;
        const to = from + perPage - 1;
        const db = options?.client ?? supabase;
        let query = db
            .from('documentos_habeis')
            .select(DOCUMENTOS_HABEIS_SELECT, { count: 'exact' });

        // Só documentos de origem RP ou NP. Os valores abaixo têm apenas letras e dígitos (ver parseCondhConsulta).
        const somenteRpNp = 'id.ilike.%NP%,id.ilike.%RP%';
        if (consulta.kind === 'favorecido') {
            const documentoFormatado = formatarDocumento(consulta.value);
            query = query
                .in('favorecido_documento', Array.from(new Set([consulta.value, documentoFormatado])))
                .or(somenteRpNp);
        } else if (consulta.kind === 'numero' || consulta.kind === 'numero-parcial') {
            query = query
                .ilike('id', `%${consulta.value}`)
                .or(somenteRpNp);
        } else if (consulta.kind === 'numero-ou-documento') {
            query = query.or(`and(or(${somenteRpNp}),or(id.ilike.%${consulta.value},favorecido_documento.ilike.%${consulta.value}%))`);
        } else if (consulta.kind === 'documento-parcial') {
            query = query
                .ilike('favorecido_documento', `%${consulta.value}%`)
                .or(somenteRpNp);
        } else {
            for (const palavra of consulta.words) {
                query = query.ilike('favorecido_nome', `%${palavra}%`);
            }
            query = query.or(somenteRpNp);
        }

        const { data, error, count } = await query
            .order('data_emissao', { ascending: false, nullsFirst: false })
            .order('id', { ascending: false })
            .range(from, to);

        if (error) throw error;

        const mappedData: DocumentoDespesa[] = ((data || []) as Array<Record<string, unknown>>).map((doc) => ({
            id: String(doc.id || ''),
            valor_original: Number(doc.valor_original || 0),
            valor_pago: Number(doc.valor_pago || 0),
            estado: String(doc.estado || 'PENDENTE DE REALIZAÇÃO'),
            processo: String(doc.processo || ''),
            favorecido_nome: String(doc.favorecido_nome || ''),
            favorecido_documento: String(doc.favorecido_documento || ''),
            data_emissao: String(doc.data_emissao || ''),
            fonte_sof: doc.fonte_sof ? String(doc.fonte_sof) : undefined,
            empenho_numero: doc.empenho_numero ? String(doc.empenho_numero) : undefined,
            itens: [],
            situacoes: [],
        }));

        return { data: mappedData, total: count || 0 };
    },

    async getEmpenhoImpactado(codigoDocumento: string, fase: number): Promise<{ empenho: string; empenhoResumido: string; valorLiquidado: number; valorRestoPago: number } | null> {
        try {
            const response = await fetch(
                `/api-transparencia/api-de-dados/despesas/empenhos-impactados?codigoDocumento=${codigoDocumento}&fase=${fase}&pagina=1`,
                {
                    headers: {
                        'accept': '*/*',
                        'chave-api-dados': API_KEY,
                    },
                }
            );

            if (!response.ok) return null;

            const data = await response.json();
            if (Array.isArray(data) && data.length > 0) {
                return {
                    empenho: data[0].empenho,
                    empenhoResumido: data[0].empenhoResumido,
                    valorLiquidado: parseCurrency(data[0].valorLiquidado),
                    valorRestoPago: parseCurrency(data[0].valorRestoPago)
                };
            }
            return null;
        } catch (error) {
            console.error('Erro ao buscar impacto:', error);
            return null;
        }
    },

    async getDocumentoCompleto(id: string): Promise<DocumentoDespesa> {
        const { data: doc, error: docError } = await supabase
            .from('documentos_habeis')
            .select(DOCUMENTOS_HABEIS_SELECT)
            .eq('id', id)
            .single();

        if (docError) throw docError;

        const { data: itens, error: itensError } = await supabase
            .from('documentos_habeis_itens')
            .select(DOCUMENTOS_HABEIS_ITENS_SELECT)
            .eq('documento_habil_id', id)
            .order('data_emissao', { ascending: false });

        if (itensError) throw itensError;

        const { data: situacoes, error: sitError } = await supabase
            .from('documentos_habeis_situacoes')
            .select(DOCUMENTOS_HABEIS_SITUACOES_SELECT)
            .eq('documento_habil_id', id);

        if (sitError) throw sitError;

        return {
            id: doc.id,
            valor_original: Number(doc.valor_original || 0),
            valor_pago: Number(doc.valor_pago || 0),
            estado: String(doc.estado || 'PENDENTE DE REALIZAÇÃO'),
            processo: doc.processo || '',
            favorecido_nome: doc.favorecido_nome || '',
            favorecido_documento: doc.favorecido_documento || '',
            data_emissao: doc.data_emissao,
            fonte_sof: doc.fonte_sof,
            empenho_numero: doc.empenho_numero,
            itens: (itens as Array<Record<string, unknown>>).map((item) => ({
                id: String(item.id || ''),
                documento_habil_id: String(item.documento_habil_id || ''),
                doc_tipo: String(item.doc_tipo || ''),
                data_emissao: item.data_emissao ? String(item.data_emissao) : undefined,
                valor: Number(item.valor || 0),
                observacao: item.observacao ? String(item.observacao) : undefined,
                empenho_numero: item.empenho_numero ? String(item.empenho_numero) : undefined,
                origem: item.origem ? String(item.origem) : undefined,
            })),
            situacoes: (situacoes as Array<Record<string, unknown>>).map((sit) => ({
                id: sit.id ? String(sit.id) : undefined,
                documento_habil_id: String(sit.documento_habil_id || ''),
                situacao_codigo: String(sit.situacao_codigo || ''),
                valor: Number(sit.valor || 0),
                is_retencao: Boolean(sit.is_retencao),
                created_at: sit.created_at ? String(sit.created_at) : undefined
            }))
        };
    },

    async getDocumentosPorEmpenho(numeroEmpenho: string): Promise<DocumentoDespesa[]> {
        const { data, error } = await supabase
            .from('documentos_habeis')
            .select(DOCUMENTOS_HABEIS_SELECT)
            // Um DH pode liquidar mais de um empenho ("2026NE000009, 2026NE000058").
            .ilike('empenho_numero', `%${normalizeEmpenhoNumero(numeroEmpenho) || numeroEmpenho}%`)
            .order('data_emissao', { ascending: false });

        if (error) throw error;

        return ((data || []) as Array<Record<string, unknown>>).map((doc) => ({
            id: String(doc.id || ''),
            valor_original: Number(doc.valor_original || 0),
            valor_pago: Number(doc.valor_pago || 0),
            estado: String(doc.estado || 'PENDENTE'),
            processo: String(doc.processo || ''),
            favorecido_nome: String(doc.favorecido_nome || ''),
            favorecido_documento: String(doc.favorecido_documento || ''),
            data_emissao: String(doc.data_emissao || ''),
            fonte_sof: doc.fonte_sof ? String(doc.fonte_sof) : undefined,
            empenho_numero: doc.empenho_numero ? String(doc.empenho_numero) : undefined,
        }));
    },

    async getLastDocumentoDate(): Promise<Date | null> {
        const { data, error } = await supabase
            .from('documentos_habeis')
            .select('data_emissao')
            .order('data_emissao', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (error) return null;
        return data ? new Date(`${data.data_emissao}T12:00:00`) : null;
    },

    async importDocumentosHabeis(data: Record<string, string>[]): Promise<number> {
        const docsMap = new Map<string, DocumentoImportState>();
        
        for (const row of data) {
            const rawId = row['documentohabil'] || row['dhdocumentohabil'] || row['documento_habil'] || '';
            const id = normalizeDocId(rawId);
            if (!id) continue;

            if (!docsMap.has(id)) {
                const dataEmissao = row['dhdataemissaodocorigem'] || row['data_emissao_doc_origem'] || row['dataemissao'] || '';
                let formattedDate = new Date().toISOString().split('T')[0];
                if (dataEmissao.includes('/')) {
                    const [d, m, y] = dataEmissao.split('/');
                    formattedDate = `${y}-${m}-${d}`;
                }

                let favorecidoNome = row['favorecidonome'] || '';
                if (!favorecidoNome) {
                    const keys = Object.keys(row);
                    const credorIdx = keys.findIndex(k => k === 'dhcredor' || k === 'credor');
                    if (credorIdx !== -1 && keys[credorIdx + 1] && keys[credorIdx + 1].startsWith('empty_')) {
                        favorecidoNome = row[keys[credorIdx + 1]];
                    }
                }

                docsMap.set(id, {
                    doc: {
                        id,
                        valor_original: parseCurrency(row['dhvalordocorigem'] || row['valor'] || '0'),
                        processo: row['dhprocesso'] || row['processo'] || '',
                        estado: row['dhestado'] || row['estado'] || 'PENDENTE',
                        favorecido_documento: row['dhcredor'] || row['credor'] || '',
                        favorecido_nome: favorecidoNome,
                        data_emissao: formattedDate,
                        updated_at: new Date().toISOString()
                    },
                    situacoes: new Map<string, DocumentoImportState['situacoes'] extends Map<string, infer V> ? V : never>(),
                    itens: new Map<string, DocumentoImportState['itens'] extends Map<string, infer V> ? V : never>()
                });
            }

            const docData = docsMap.get(id);
            if (!docData) continue;

            const situacaoCodigo = row['dhsituacao'] || '';
            const rowKeys = Object.keys(row);
            const metricIndex = rowKeys.indexOf('metrica');
            const unnamedMetricValueKey = metricIndex >= 0 ? rowKeys[metricIndex + 1] : undefined;
            const metricValue = row['metricavalor'] || (unnamedMetricValueKey?.startsWith('empty_') ? row[unnamedMetricValueKey] : '');
            const valueSituacao = parseCurrency(metricValue || row['dhvalordocorigem'] || row['valor'] || '0');
            
            if (situacaoCodigo && !['OB', 'NS', 'NC', 'DR', 'GR'].includes(situacaoCodigo)) {
                const sitKey = `${situacaoCodigo}-${valueSituacao}`;
                docData.situacoes.set(sitKey, {
                    documento_habil_id: id,
                    situacao_codigo: situacaoCodigo,
                    valor: valueSituacao,
                    is_retencao: situacaoCodigo.startsWith('DDF') || 
                                situacaoCodigo.startsWith('DDU') || 
                                situacaoCodigo === 'DOB001' || 
                                situacaoCodigo === 'DOB035'
                });
            }

            const itemTipo = row['dhitem'] || situacaoCodigo;
            const itemIdRaw = row['dhdocorigem'] || '';
            const itemId = normalizeDocId(itemIdRaw);

            if (['OB', 'NS', 'NC', 'DR', 'GR'].includes(itemTipo)) {
                const itemValor = parseCurrency(metricValue || row['dhvalordocorigem'] || row['valor'] || '0');
                const finalItemId = itemId || `${id}-${itemTipo}-${itemValor}`;
                
                docData.itens.set(finalItemId, {
                    id: finalItemId,
                    documento_habil_id: id,
                    doc_tipo: itemTipo,
                    valor: itemValor,
                    data_emissao: docData.doc.data_emissao, 
                    observacao: row['observacao'] || row['docobservacao'] || ''
                });
            }
        }

        const allDocs = Array.from(docsMap.values()).map(d => d.doc);
        const { error: docError } = await supabase.from('documentos_habeis').upsert(allDocs, { onConflict: 'id' });
        if (docError) throw docError;

        const docIds = allDocs.map(d => d.id);

        await supabase.from('documentos_habeis_situacoes').delete().in('documento_habil_id', docIds);
        const allSituacoes = Array.from(docsMap.values()).flatMap(d => Array.from(d.situacoes.values()));
        if (allSituacoes.length > 0) {
            const { error: sitError } = await supabase.from('documentos_habeis_situacoes').insert(allSituacoes);
            if (sitError) throw sitError;
        }

        // Mantém as NS/OB ligadas pelo Portal da Transparência (não vêm no CSV do SIAFI).
        await supabase.from('documentos_habeis_itens').delete().in('documento_habil_id', docIds).neq('origem', 'portal_transparencia');
        const allItens = Array.from(docsMap.values()).flatMap(d => Array.from(d.itens.values()));
        if (allItens.length > 0) {
            const { error: itemError } = await supabase.from('documentos_habeis_itens').insert(allItens);
            if (itemError) throw itemError;
        }
        return allDocs.length;
    },

    async importLiquidacoes(data: Record<string, string>[]): Promise<number> {
        const dhUpdates: Map<string, { empenho_numero?: string, fonte_sof?: string }> = new Map();
        const empenhoNumbers = new Set<string>();

        for (const row of data) {
            const rawId = row['documentoorigem'] || row['documento origem'] || row['ne ccor'] || row['neccor'] || row['documento'] || '';
            const id = normalizeDocId(rawId);
            if (!id) continue;

            const neccor = row['ne ccor'] || row['neccor'] || row['empenho'] || '';
            const fonte = row['fontesof'] || row['fonte'] || row['fontedo_recurso'] || '';
            
            const updateData: { empenho_numero?: string; fonte_sof?: string } = {};
            if (neccor) {
                updateData.empenho_numero = neccor;
                empenhoNumbers.add(neccor);
            }
            if (fonte && !['158366', '26435'].includes(fonte)) {
                updateData.fonte_sof = fonte;
            }
            if (Object.keys(updateData).length > 0) {
                dhUpdates.set(id, { ...dhUpdates.get(id), ...updateData });
            }
        }

        if (empenhoNumbers.size > 0) {
            const { data: empenhos } = await supabase
                .from('empenhos')
                .select('numero, origem_recurso')
                .in('numero', Array.from(empenhoNumbers));
            const empenhoFonteMap = new Map(empenhos?.map(e => [e.numero, e.origem_recurso]) || []);
            for (const [id, update] of dhUpdates.entries()) {
                if (!update.fonte_sof && update.empenho_numero) {
                    const fetchedFonte = empenhoFonteMap.get(update.empenho_numero);
                    if (fetchedFonte) update.fonte_sof = fetchedFonte;
                }
            }
        }

        for (const [id, update] of dhUpdates.entries()) {
            await supabase.from('documentos_habeis').update(update).eq('id', id);
        }
        return dhUpdates.size;
    },

    async importOrdensBancarias(data: Record<string, string>[]): Promise<number> {
        const itemsMap: Map<string, { id: string; documento_habil_id: string; doc_tipo: string; valor: number; data_emissao: string; observacao: string }> = new Map();
        const parentUpdates: Map<string, { empenho_numero?: string, fonte_sof?: string }> = new Map();
        const empenhoNumbers = new Set<string>();
        let importedItemsCount = 0;

        for (const row of data) {
            const rawId = row['documento'] || '';
            const rawDhId = row['documentoorigem'] || row['documento origem'] || '';
            const id = normalizeDocId(rawId);
            const dhId = normalizeDocId(rawDhId);
            if (!id || !dhId) continue;

            const neccor = row['ne ccor'] || row['neccor'] || row['empenho'] || '';
            if (neccor) {
                parentUpdates.set(dhId, { ...parentUpdates.get(dhId), empenho_numero: neccor });
                empenhoNumbers.add(neccor);
            }

            const valorStr = row['despesaspagas'] || row['restosapagarpagosprocenproc'] || row['valor'] || '0';
            let valor = 0;
            if (valorStr) {
                const cleaned = valorStr.replace(/\s/g, '');
                if (cleaned.includes(',') && cleaned.includes('.')) {
                    valor = Number(cleaned.replace(/\./g, '').replace(',', '.'));
                } else if (cleaned.includes(',')) {
                    valor = Number(cleaned.replace(',', '.'));
                } else {
                    valor = Number(cleaned);
                }
            }
            
            const dataLancamento = row['dialancamento'] || '';
            let formattedDate = new Date().toISOString().split('T')[0];
            if (dataLancamento.includes('/')) {
                const [d, m, y] = dataLancamento.split('/');
                formattedDate = `${y}-${m}-${d}`;
            }

            if (itemsMap.has(id)) {
                itemsMap.get(id).valor += valor;
            } else {
                itemsMap.set(id, {
                    id,
                    documento_habil_id: dhId,
                    doc_tipo: row['doctipo'] || 'OB',
                    valor,
                    data_emissao: formattedDate,
                    observacao: row['docobservacao'] || ''
                });
            }
        }

        const items = Array.from(itemsMap.values());
        if (items.length > 0) {
            const uniqueDhIds = Array.from(new Set(items.map(i => i.documento_habil_id)));
            const { data: validIds } = await supabase.from('documentos_habeis').select('id').in('id', uniqueDhIds);
            const existingIds = new Set(validIds?.map(v => v.id) || []);
            const filteredItems = items.filter(i => existingIds.has(i.documento_habil_id));
            importedItemsCount = filteredItems.length;

            if (filteredItems.length > 0) {
                const { error } = await supabase.from('documentos_habeis_itens').upsert(filteredItems, { onConflict: 'id' });
                if (error) throw error;
            }
        }

        if (empenhoNumbers.size > 0) {
            const { data: empenhos } = await supabase
                .from('empenhos')
                .select('numero, origem_recurso')
                .in('numero', Array.from(empenhoNumbers));
            const empenhoFonteMap = new Map(empenhos?.map(e => [e.numero, e.origem_recurso]) || []);
            for (const [dhId, update] of parentUpdates.entries()) {
                if (update.empenho_numero) {
                    const fetchedFonte = empenhoFonteMap.get(update.empenho_numero);
                    if (fetchedFonte) update.fonte_sof = fetchedFonte;
                    await supabase.from('documentos_habeis').update(update).eq('id', dhId);
                }
            }
        }
        return importedItemsCount;
    },

    async getCreditosDisponiveis(): Promise<CreditoDisponivel[]> {
        return creditosDisponiveisService.getAll();
    },

    async importCreditosDisponiveis(data: Record<string, string>[]): Promise<void> {
        const updatesMap = new Map<string, { ptres: string; metrica: string; valor: number; updated_at: string }>();
        data.forEach(row => {
            const ptres = (row['ptres'] || row['PTRES'] || '').toString().trim();
            const metrica = (row['metrica'] || row['métrica'] || row['Métrica'] || '').toString().trim();
            const valorStr = (row['valor_disponivel'] || row['valor_diponivel'] || row['valor'] || row['Valor'] || '').toString();

            if (!ptres) return;

            let valor = 0;
            if (valorStr) {
                const cleaned = valorStr.trim().replace(/\s/g, '');
                if (cleaned.includes(',') && cleaned.includes('.')) {
                    valor = Number(cleaned.replace(/\./g, '').replace(',', '.'));
                } else if (cleaned.includes(',')) {
                    valor = Number(cleaned.replace(',', '.'));
                } else {
                    valor = Number(cleaned);
                }
            }

            if (updatesMap.has(ptres)) {
                const existing = updatesMap.get(ptres);
                existing.valor += valor;
                existing.updated_at = new Date().toISOString();
            } else {
                updatesMap.set(ptres, {
                    ptres,
                    metrica,
                    valor,
                    updated_at: new Date().toISOString()
                });
            }
        });

        const updates = Array.from(updatesMap.values());
        if (updates.length > 0) {
            const { error } = await supabase.from('creditos_disponiveis').upsert(updates, { onConflict: 'ptres' });
            if (error) throw error;
        }
    }
};

