import { parseCurrency, formatarDocumento } from '@/lib/utils';
import { supabase } from '@/lib/supabase';
import { isIfrnCampusUasg, DEFAULT_IFRN_CAMPUS_UASG } from '@/lib/ifrnCampuses';
import { agruparNesPorCampus, mesclarNesDuplicadas, type NesIgnoradas } from '@/lib/siafiNe';

export interface SiafiEmpenhoData {
    numeroCompleto: string;
    numeroResumido: string;
    processo: string;
    favorecidoNome: string;
    favorecidoDocumento: string;
    descricao: string;
    naturezaDespesa: string;
    planoInterno: string;
    ptres: string;
    isRap: boolean;
    valorLiquidadoOficial: number;
    valorPagoOficial: number;
    valorEmpenhado: number;
    rapInscrito: number;
    rapALiquidar: number;
    rapLiquidado: number;
    rapPago: number;
    rapAPagar: number;
    valorLiquidadoAPagar: number;
    dataEmpenho?: string | null;
    saldoRapOficial?: number;
    rapSaldoOnly?: boolean;
}

type EmpenhoStatus = 'pendente' | 'liquidado' | 'pago' | 'cancelado';

const normalizeSiafiHeader = (value: string) =>
    value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const findSiafiColumn = (headers: string[], ...keywords: string[]) => {
    for (const keyword of keywords) {
        const normalizedKeyword = normalizeSiafiHeader(keyword);
        const index = headers.findIndex(header => normalizeSiafiHeader(header).includes(normalizedKeyword));
        if (index !== -1) return index;
    }

    return -1;
};

const getRapSaldoAjustado = (rapAPagar: number, valorLiquidadoAPagar: number) =>
    Math.max(0, rapAPagar - valorLiquidadoAPagar);

const getImportedRapSaldo = (item: Pick<SiafiEmpenhoData, 'saldoRapOficial' | 'rapAPagar' | 'valorLiquidadoAPagar'>) =>
    item.saldoRapOficial != null
        ? Math.max(0, item.saldoRapOficial)
        : getRapSaldoAjustado(item.rapAPagar, item.valorLiquidadoAPagar);

const getRapStatus = (
    item: Pick<SiafiEmpenhoData, 'rapSaldoOnly' | 'saldoRapOficial' | 'rapAPagar' | 'rapPago' | 'valorLiquidadoAPagar'>,
    existingStatus?: string | null,
): 'pendente' | 'liquidado' | 'pago' => {
    if (item.rapSaldoOnly) {
        const saldoAtual = getImportedRapSaldo(item);
        if (saldoAtual <= 0) return 'pago';
        if (existingStatus === 'liquidado') return 'liquidado';
        return 'pendente';
    }

    const saldoAjustado = getImportedRapSaldo(item);
    const houvePagamento = item.rapPago > 0;
    const houveLiquidacao = houvePagamento || item.valorLiquidadoAPagar > 0;

    if (saldoAjustado <= 0 && houvePagamento) return 'pago';
    if (houveLiquidacao) return 'liquidado';
    return 'pendente';
};

const detectDelimiter = (line: string) => (line.includes(';') ? ';' : (line.includes('\t') ? '\t' : ','));

const isRapSaldoHeader = (line: string) => {
    const normalized = normalizeSiafiHeader(line);
    return normalized.includes('NECCOR') && normalized.includes('METRICA') && !normalized.includes('DESPESASEMPENHADASCONTROLEEMPENHO');
};

function parseCsvLine(line: string, delimiter: string): string[] {
    const cleanLine = line.replace(/\0/g, '');
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < cleanLine.length; i++) {
        const char = cleanLine[i];
        if (char === '"') {
            inQuotes = !inQuotes;
        } else if (char === delimiter && !inQuotes) {
            result.push(current);
            current = '';
        } else {
            current += char;
        }
    }

    result.push(current);

    return result.map(segment => {
        let value = segment.trim();
        if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
            value = value.substring(1, value.length - 1);
        }
        return value.replace(/""/g, '"').trim();
    });
}

function decodeCsvBytes(bytes: Uint8Array): string {
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
        return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    }

    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    }

    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
        return new TextDecoder('utf-8').decode(bytes.subarray(3));
    }

    // Detecta UTF-16 sem BOM via alternância de bytes nulos no range ASCII
    if (bytes.length >= 4) {
        if (bytes[0] === 0x00 && bytes[2] === 0x00) {
            return new TextDecoder('utf-16be').decode(bytes);
        }
        if (bytes[1] === 0x00 && bytes[3] === 0x00) {
            return new TextDecoder('utf-16le').decode(bytes);
        }
    }

    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        return new TextDecoder('windows-1252').decode(bytes);
    }
}

const padDatePart = (value: string) => value.padStart(2, '0');

const parseSiafiDate = (value: string): string | null => {
    const cleanValue = String(value || '').replace(/\0/g, '').trim();
    if (!cleanValue) return null;

    const brDate = cleanValue.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})/);
    if (brDate) {
        const year = brDate[3].length === 2 ? `20${brDate[3]}` : brDate[3];
        const month = padDatePart(brDate[2]);
        const day = padDatePart(brDate[1]);
        const parsed = new Date(`${year}-${month}-${day}T00:00:00Z`);
        if (
            Number.isNaN(parsed.getTime()) ||
            parsed.getUTCFullYear() !== Number(year) ||
            parsed.getUTCMonth() + 1 !== Number(month) ||
            parsed.getUTCDate() !== Number(day)
        ) {
            return null;
        }
        return `${year}-${month}-${day}`;
    }

    const isoDate = cleanValue.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoDate) {
        const year = isoDate[1];
        const month = padDatePart(isoDate[2]);
        const day = padDatePart(isoDate[3]);
        const parsed = new Date(`${year}-${month}-${day}T00:00:00Z`);
        if (
            Number.isNaN(parsed.getTime()) ||
            parsed.getUTCFullYear() !== Number(year) ||
            parsed.getUTCMonth() + 1 !== Number(month) ||
            parsed.getUTCDate() !== Number(day)
        ) {
            return null;
        }
        return `${year}-${month}-${day}`;
    }

    return null;
};

const defaultEmpenhoDate = (numeroResumido: string) => `${numeroResumido.substring(0, 4)}-01-01`;

const parseRapSaldoCsvText = (text: string): SiafiEmpenhoData[] => {
    const cleanText = text.replace(/\0/g, '');
    const lines = cleanText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    let headerIndex = -1;
    let delimiter = ';';

    for (let i = 0; i < Math.min(15, lines.length); i++) {
        if (isRapSaldoHeader(lines[i])) {
            headerIndex = i;
            delimiter = detectDelimiter(lines[i]);
            break;
        }
    }

    if (headerIndex === -1) {
        throw new Error('Colunas do CSV de saldo de RAP não encontradas. Verifique o cabeçalho com "NE CCor" e "Métrica".');
    }

    const headers = parseCsvLine(lines[headerIndex], delimiter);
    const colNE = headers.findIndex(header => normalizeSiafiHeader(header) === 'NECCOR');
    const colMetrica = findSiafiColumn(headers, 'Metrica');
    const colValor = findSiafiColumn(headers, 'Valor', 'Saldo', 'Saldo - Moeda Origem');

    if (colNE === -1) {
        throw new Error('Coluna "NE CCor" é obrigatória no CSV de saldo de RAP.');
    }

    const data: SiafiEmpenhoData[] = [];

    for (let i = headerIndex + 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        const cols = parseCsvLine(line, delimiter);
        const numeroCompleto = String(cols[colNE] || '').trim();
        if (!numeroCompleto || !numeroCompleto.includes('NE')) continue;

        const metrica = colMetrica >= 0 ? String(cols[colMetrica] || '').trim() : '';
        if (metrica && !normalizeSiafiHeader(metrica).includes('SALDO')) continue;

        const fallbackValue = cols.find((value, index) => index !== colNE && index !== colMetrica && String(value || '').trim());
        const saldoRapOficial = parseCurrency(colValor >= 0 ? cols[colValor] : fallbackValue || '');
        // Linhas de cabeçalho repetidas no meio do CSV ("NE CCor") não têm número de NE: ignorar.
        const numeroResumido = numeroCompleto.match(/(\d{4}NE\d+)/)?.[1];
        if (!numeroResumido) continue;

        data.push({
            numeroCompleto,
            numeroResumido,
            processo: '',
            favorecidoNome: '',
            favorecidoDocumento: '',
            descricao: '',
            naturezaDespesa: '',
            planoInterno: '',
            ptres: '',
            isRap: true,
            valorLiquidadoOficial: 0,
            valorPagoOficial: 0,
            valorEmpenhado: 0,
            rapInscrito: 0,
            rapALiquidar: 0,
            rapLiquidado: 0,
            rapPago: 0,
            rapAPagar: saldoRapOficial,
            valorLiquidadoAPagar: 0,
            saldoRapOficial,
            rapSaldoOnly: true,
        });
    }

    return data;
};

export function parseSiafiCsvText(text: string): SiafiEmpenhoData[] {
    const cleanText = text.replace(/\0/g, '');
    const lines = cleanText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

    if (lines.length < 2) {
        throw new Error('Arquivo vazio ou com formato invalido.');
    }

    if (lines.slice(0, 15).some(isRapSaldoHeader)) {
        return parseRapSaldoCsvText(cleanText);
    }

    let headerIndex = -1;
    let delimiter = ';';

    for (let i = 0; i < Math.min(15, lines.length); i++) {
        if (normalizeSiafiHeader(lines[i]).includes('NECCOR')) {
            headerIndex = i;
            delimiter = detectDelimiter(lines[i]);
            break;
        }
    }

    if (headerIndex === -1) {
        throw new Error('Coluna "NE CCor" nao encontrada nas primeiras linhas do arquivo. Verifique o padrao do CSV.');
    }

    const headers = parseCsvLine(lines[headerIndex], delimiter);
    console.log('[SIAFI Parser] Headers encontrados:', headers.join(' | '));

    const colNE = headers.findIndex(header => normalizeSiafiHeader(header) === 'NECCOR');
    const colProcesso = findSiafiColumn(headers, 'Num. Processo');
    const colFavorecidoNome = findSiafiColumn(headers, 'Favorecido Nome');
    const colFavorecidoNumero = findSiafiColumn(headers, 'Favorecido Numero');
    const colDescricao = findSiafiColumn(headers, 'Descricao', 'Observacao', 'Historico');
    const colNatureza = findSiafiColumn(headers, 'Natureza Despesa');
    const colPlanoInterno = findSiafiColumn(headers, 'PI Codigo', 'Plano Interno');
    const colPtres = findSiafiColumn(headers, 'PTRES');
    const colDataEmpenho = findSiafiColumn(
        headers,
        'NE CCor - Data Emissao',
        'NE CCor - Data de Emissao',
        'NE CCor - Dia Emissao',
        'NE CCor - Dia de Emissao',
        'Data Emissao',
        'Data de Emissao',
        'Dia Emissao',
        'Dia de Emissao',
    );
    const colEmpenhadas = findSiafiColumn(headers, 'DESPESAS EMPENHADAS (CONTROLE EMPENHO)');
    const colLiquidadas = findSiafiColumn(headers, 'DESPESAS LIQUIDADAS (CONTROLE EMPENHO)');
    const colPagas = findSiafiColumn(headers, 'DESPESAS PAGAS (CONTROLE EMPENHO)');
    const colLiquidadasAPagar = findSiafiColumn(headers, 'DESPESAS LIQUIDADAS A PAGAR (CONTROLE EMPENHO)');
    const colRapInscritos = findSiafiColumn(headers, 'RESTOS A PAGAR INSCRITOS');
    const colRapALiquidar = findSiafiColumn(
        headers,
        'RESTOS A PAGAR NAO PROCESSADOS A LIQUIDAR',
        'RESTOS A PAGAR NAO PROCESSADOS REINSCRITOS',
    );
    const colRapLiquidadoAPagar = findSiafiColumn(
        headers,
        'RESTOS A PAGAR NAO PROCES. LIQUIDADOS A PAGAR',
        'RESTOS A PAGAR NAO PROCESSADOS LIQUIDADOS A PAGAR',
    );
    const colRapPagos = findSiafiColumn(headers, 'RESTOS A PAGAR PAGOS');
    const colRapAPagar = findSiafiColumn(headers, 'RESTOS A PAGAR A PAGAR');

    if (colNE === -1) {
        throw new Error('Coluna "NE CCor" nao encontrada. Verifique o padrao do CSV.');
    }

    console.log('[SIAFI Parser] Column indices:', {
        colNE,
        colProcesso,
        colFavorecidoNome,
        colFavorecidoNumero,
        colDescricao,
        colNatureza,
        colPlanoInterno,
        colPtres,
    });

    let maxAnoEmpenho = 0;
    for (let i = headerIndex + 1; i < lines.length; i++) {
        const matchAno = lines[i].match(/(\d{4})NE\d+/);
        if (!matchAno) continue;

        const ano = parseInt(matchAno[1], 10);
        if (ano > maxAnoEmpenho) maxAnoEmpenho = ano;
    }

    const currentYear = maxAnoEmpenho > 0 ? maxAnoEmpenho : new Date().getFullYear();
    const data: SiafiEmpenhoData[] = [];

    for (let i = headerIndex + 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        const cols = parseCsvLine(line, delimiter);
        if (cols.length < 3) continue;

        const numeroCompleto = String(cols[colNE] || '').trim();
        if (!numeroCompleto || !numeroCompleto.includes('NE')) continue;

        // Linhas de cabeçalho repetidas no meio do CSV ("NE CCor") não têm número de NE: ignorar.
        const numeroResumido = numeroCompleto.match(/(\d{4}NE\d+)/)?.[1];
        if (!numeroResumido) continue;
        const anoEmpenho = parseInt(numeroResumido.substring(0, 4), 10);
        const isRap = anoEmpenho < currentYear;
        const safeCol = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx] : '');

        let favorecidoDocumento = safeCol(colFavorecidoNumero);
        if (favorecidoDocumento) {
            favorecidoDocumento = formatarDocumento(favorecidoDocumento);
        }

        const valorEmpenhado = parseCurrency(safeCol(colEmpenhadas));
        const valorLiquidadoOficial = parseCurrency(safeCol(colLiquidadas));
        const valorPagoOficial = parseCurrency(safeCol(colPagas));

        let valorLiquidadoAPagar = 0;
        if (isRap) {
            valorLiquidadoAPagar = parseCurrency(safeCol(colRapLiquidadoAPagar));
        } else {
            valorLiquidadoAPagar = parseCurrency(safeCol(colLiquidadasAPagar));
            if (colLiquidadasAPagar === -1) {
                valorLiquidadoAPagar = valorLiquidadoOficial - valorPagoOficial;
            }
        }

        const rapInscrito = parseCurrency(safeCol(colRapInscritos));
        const rapALiquidar = parseCurrency(safeCol(colRapALiquidar));
        const rapPago = parseCurrency(safeCol(colRapPagos));
        const rapAPagar = parseCurrency(safeCol(colRapAPagar));
        const rapLiquidado = Math.max(0, rapInscrito - rapALiquidar);

        data.push({
            numeroCompleto,
            numeroResumido,
            processo: safeCol(colProcesso),
            favorecidoNome: safeCol(colFavorecidoNome),
            favorecidoDocumento,
            descricao: safeCol(colDescricao),
            naturezaDespesa: safeCol(colNatureza),
            planoInterno: safeCol(colPlanoInterno),
            ptres: colPtres !== -1 ? safeCol(colPtres) : '',
            isRap,
            dataEmpenho: parseSiafiDate(safeCol(colDataEmpenho)),
            valorLiquidadoOficial,
            valorPagoOficial,
            valorLiquidadoAPagar,
            valorEmpenhado,
            rapInscrito,
            rapALiquidar,
            rapLiquidado,
            rapPago,
            rapAPagar,
        });
    }

    return data;
}

export async function parseSiafiCsv(file: File): Promise<SiafiEmpenhoData[]> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = (event) => {
            try {
                const bytes = new Uint8Array(event.target?.result as ArrayBuffer);
                const text = decodeCsvBytes(bytes);
                resolve(parseSiafiCsvText(text));
            } catch (error) {
                reject(error);
            }
        };

        reader.onerror = () => reject(new Error('Falha ao ler o arquivo.'));
        reader.readAsArrayBuffer(file);
    });
}

export type SyncSiafiOptions = {
    /** Campus da sessão: destino das NEs sem UG no número e único destino permitido sem superadmin. */
    campusUasg?: string;
    /** Superadmin grava cada NE no campus da sua UG emitente; os demais só gravam no próprio campus. */
    todasAsUgs?: boolean;
};

type EmpenhoExistente = {
    id: string;
    tipo?: string | null;
    status?: string | null;
} & Partial<Record<(typeof COLUNAS_PRESERVADAS)[number], unknown>>;

type Linha = Record<string, unknown>;

const SIAFI_LOOKUP_CHUNK = 200;
const SIAFI_WRITE_CHUNK = 200;

/**
 * Colunas lidas na consulta prévia e reenviadas com o valor atual no upsert em lote. As NOT NULL sem default
 * (descricao, data_empenho, dimensao, componente_funcional, origem_recurso, natureza_despesa) precisam ir na
 * linha porque o Postgres valida a linha proposta antes de cair no ON CONFLICT; as opcionais vão junto para
 * que as linhas tenham o mesmo formato e caibam na mesma chamada.
 */
const COLUNAS_PRESERVADAS = [
    'descricao',
    'data_empenho',
    'dimensao',
    'componente_funcional',
    'origem_recurso',
    'natureza_despesa',
    'processo',
    'favorecido_nome',
    'favorecido_documento',
    'plano_interno',
] as const;

const SIAFI_LOOKUP_COLUMNS = ['id', 'numero', 'tipo', 'status', ...COLUNAS_PRESERVADAS].join(', ');

const chaveExistente = (campus: string, numero: string) => `${campus}|${numero}`;

const calcularStatusExercicio = (item: SiafiEmpenhoData): EmpenhoStatus => {
    if (item.valorPagoOficial > 0 && item.valorPagoOficial >= item.valorEmpenhado) return 'pago';
    if (item.valorLiquidadoOficial > 0 && item.valorLiquidadoOficial >= item.valorEmpenhado) return 'liquidado';
    return 'pendente';
};

/** Campos que a importação altera num empenho que já existe (mesma regra de antes do lote). */
function montarAtualizacao(item: SiafiEmpenhoData, existente: EmpenhoExistente, ultimaAtualizacaoSiafi: string): Linha {
    const updatePayload: Linha = {
        ultima_atualizacao_siafi: ultimaAtualizacaoSiafi,
    };

    if (!item.rapSaldoOnly) {
        updatePayload.valor_liquidado_oficial = item.valorLiquidadoOficial;
        updatePayload.valor_pago_oficial = item.valorPagoOficial;
        updatePayload.valor_liquidado_a_pagar = item.valorLiquidadoAPagar;
    }

    if (item.isRap) {
        updatePayload.tipo = 'rap';
        updatePayload.saldo_rap_oficial = getImportedRapSaldo(item);
        updatePayload.status = getRapStatus(item, existente.status);

        if (!item.rapSaldoOnly) {
            updatePayload.rap_inscrito = item.rapInscrito;
            updatePayload.rap_a_liquidar = item.rapALiquidar;
            updatePayload.rap_liquidado = item.rapLiquidado;
            updatePayload.rap_pago = item.rapPago;
            updatePayload.valor = item.rapInscrito;
        }
    } else {
        updatePayload.valor = item.valorEmpenhado;
        updatePayload.valor_liquidado = item.valorLiquidadoOficial;
        updatePayload.status = calcularStatusExercicio(item);
    }

    if (item.descricao) updatePayload.descricao = item.descricao;
    if (item.dataEmpenho) updatePayload.data_empenho = item.dataEmpenho;
    if (item.processo) updatePayload.processo = item.processo;
    if (item.favorecidoNome) updatePayload.favorecido_nome = item.favorecidoNome;
    if (item.favorecidoDocumento) updatePayload.favorecido_documento = item.favorecidoDocumento;
    if (item.naturezaDespesa) updatePayload.natureza_despesa = item.naturezaDespesa;
    if (item.planoInterno) updatePayload.plano_interno = item.planoInterno;
    if (item.ptres) updatePayload.origem_recurso = item.ptres;

    return updatePayload;
}

/** Linha completa para o upsert: valores atuais das colunas preservadas + campos alterados pela importação. */
function montarLinhaUpsert(campus: string, numero: string, existente: EmpenhoExistente, payload: Linha): Linha {
    const preservadas: Linha = {};
    COLUNAS_PRESERVADAS.forEach((coluna) => {
        if (existente[coluna] !== undefined) preservadas[coluna] = existente[coluna];
    });
    return { campus_uasg: campus, numero, ...preservadas, ...payload };
}

function montarInsercao(campus: string, item: SiafiEmpenhoData, ultimaAtualizacaoSiafi: string): Linha {
    if (item.isRap) {
        const saldoRapOficial = getImportedRapSaldo(item);
        return {
            campus_uasg: campus,
            numero: item.numeroResumido,
            descricao: item.descricao || `Empenho RAP ${item.numeroResumido}`,
            valor: item.rapSaldoOnly ? saldoRapOficial : item.rapInscrito,
            dimensao: '',
            componente_funcional: '',
            origem_recurso: item.ptres || '',
            natureza_despesa: item.naturezaDespesa || '',
            plano_interno: item.planoInterno || null,
            favorecido_nome: item.favorecidoNome || null,
            favorecido_documento: item.favorecidoDocumento || null,
            processo: item.processo || null,
            data_empenho: item.dataEmpenho || defaultEmpenhoDate(item.numeroResumido),
            status: getRapStatus(item),
            tipo: 'rap',
            rap_inscrito: item.rapSaldoOnly ? saldoRapOficial : item.rapInscrito,
            rap_a_liquidar: item.rapSaldoOnly ? null : item.rapALiquidar,
            rap_liquidado: item.rapSaldoOnly ? null : item.rapLiquidado,
            rap_pago: item.rapSaldoOnly ? null : item.rapPago,
            valor_liquidado_a_pagar: item.rapSaldoOnly ? null : item.valorLiquidadoAPagar,
            valor_liquidado_oficial: item.rapSaldoOnly ? null : item.valorLiquidadoOficial,
            valor_pago_oficial: item.rapSaldoOnly ? null : item.valorPagoOficial,
            saldo_rap_oficial: saldoRapOficial,
            ultima_atualizacao_siafi: ultimaAtualizacaoSiafi,
        };
    }

    return {
        campus_uasg: campus,
        numero: item.numeroResumido,
        descricao: item.descricao || `Empenho ${item.numeroResumido}`,
        valor: item.valorEmpenhado,
        dimensao: '',
        componente_funcional: '',
        origem_recurso: item.ptres || '',
        natureza_despesa: item.naturezaDespesa || '',
        plano_interno: item.planoInterno || null,
        favorecido_nome: item.favorecidoNome || null,
        favorecido_documento: item.favorecidoDocumento || null,
        processo: item.processo || null,
        data_empenho: item.dataEmpenho || defaultEmpenhoDate(item.numeroResumido),
        status: calcularStatusExercicio(item),
        tipo: 'exercicio',
        valor_liquidado: item.valorLiquidadoOficial,
        valor_liquidado_a_pagar: item.valorLiquidadoAPagar,
        valor_liquidado_oficial: item.valorLiquidadoOficial,
        valor_pago_oficial: item.valorPagoOficial,
        ultima_atualizacao_siafi: ultimaAtualizacaoSiafi,
    };
}

/** Agrupa por conjunto de colunas (o PostgREST usa a união das chaves do lote) e fatia em lotes. */
function lotesPorFormato<T>(itens: T[], linha: (item: T) => Linha): T[][] {
    const grupos = new Map<string, T[]>();
    itens.forEach((item) => {
        const formato = Object.keys(linha(item)).sort().join(',');
        const grupo = grupos.get(formato);
        if (grupo) grupo.push(item);
        else grupos.set(formato, [item]);
    });

    const lotes: T[][] = [];
    grupos.forEach((grupo) => {
        for (let start = 0; start < grupo.length; start += SIAFI_WRITE_CHUNK) {
            lotes.push(grupo.slice(start, start + SIAFI_WRITE_CHUNK));
        }
    });
    return lotes;
}

async function buscarExistentes(porCampus: Map<string, string[]>, existentes: Map<string, EmpenhoExistente>) {
    for (const [campus, todos] of porCampus) {
        const numeros = Array.from(new Set(todos));
        for (let start = 0; start < numeros.length; start += SIAFI_LOOKUP_CHUNK) {
            const { data: encontrados, error } = await supabase
                .from('empenhos')
                .select(SIAFI_LOOKUP_COLUMNS)
                .eq('campus_uasg', campus)
                .in('numero', numeros.slice(start, start + SIAFI_LOOKUP_CHUNK));
            if (error) throw error;
            ((encontrados ?? []) as unknown as Array<EmpenhoExistente & { numero: string }>).forEach((row) => {
                existentes.set(chaveExistente(campus, row.numero), row);
            });
        }
    }
}

type Atualizacao = { campus: string; item: SiafiEmpenhoData; existente: EmpenhoExistente; payload: Linha };
type Insercao = { campus: string; item: SiafiEmpenhoData; linha: Linha };

/**
 * Grava a importação em lotes: um upsert por (campus_uasg, numero) para as NEs que já existem e um insert
 * em lote para as novas, em vez de um PATCH/POST por NE (cada um com seu preflight CORS). Se um lote falhar,
 * as linhas dele são refeitas uma a uma, como antes, para que só a NE com problema conte como erro.
 */
export async function syncSiafiDataToDb(
    data: SiafiEmpenhoData[],
    onProgress?: (processed: number, total: number) => void,
    options: SyncSiafiOptions = {},
): Promise<{ atualizados: number; criados: number; erros: number; ignoradas: NesIgnoradas }> {
    let atualizados = 0;
    let criados = 0;
    let erros = 0;
    let processados = 0;

    const campusPadrao = options.campusUasg ?? DEFAULT_IFRN_CAMPUS_UASG;
    const { porCampus, ignoradas } = agruparNesPorCampus(mesclarNesDuplicadas(data), {
        campusPadrao,
        isCampusValido: isIfrnCampusUasg,
        apenasCampusPadrao: !options.todasAsUgs,
    });
    const entries = Array.from(porCampus.entries()).flatMap(([campus, rows]) =>
        rows.map((item) => ({ campus, item })),
    );
    const total = entries.length;
    const avancar = (quantidade: number) => {
        processados += quantidade;
        if (onProgress) onProgress(processados, total);
    };

    const existentes = new Map<string, EmpenhoExistente>();
    await buscarExistentes(
        new Map(Array.from(porCampus.entries()).map(([campus, rows]) => [campus, rows.map((row) => row.numeroResumido)])),
        existentes,
    );

    const uploadDate = new Date();
    uploadDate.setHours(3, 0, 0, 0);
    const ultimaAtualizacaoSiafiStr = uploadDate.toISOString();

    // A mesma NE (campus + número resumido) não pode aparecer duas vezes no mesmo upsert. Repetições
    // (ex.: número resumido sem UG e o mesmo número com a UG do campus padrão) ficam para depois dos lotes.
    const atualizacoes: Atualizacao[] = [];
    const insercoes: Insercao[] = [];
    const repetidas: Array<{ campus: string; item: SiafiEmpenhoData }> = [];
    const vistas = new Set<string>();

    entries.forEach(({ campus, item }) => {
        const chave = chaveExistente(campus, item.numeroResumido);
        if (vistas.has(chave)) {
            repetidas.push({ campus, item });
            return;
        }
        vistas.add(chave);

        const existente = existentes.get(chave);
        if (existente) {
            atualizacoes.push({ campus, item, existente, payload: montarAtualizacao(item, existente, ultimaAtualizacaoSiafiStr) });
        } else {
            insercoes.push({ campus, item, linha: montarInsercao(campus, item, ultimaAtualizacaoSiafiStr) });
        }
    });

    const atualizarUma = async ({ campus, item, existente, payload }: Atualizacao) => {
        try {
            const { error } = await supabase
                .from('empenhos')
                .update(payload)
                .eq('id', existente.id)
                .eq('campus_uasg', campus);
            if (error) {
                console.error(`Erro update ${item.numeroResumido}:`, error);
                erros++;
            } else {
                atualizados++;
            }
        } catch (error) {
            console.error(`Excecao ${item.numeroResumido}:`, error);
            erros++;
        }
    };

    const inserirUma = async ({ item, linha }: Insercao) => {
        try {
            const { error } = await supabase.from('empenhos').insert(linha);
            if (error) {
                console.error(`Erro criando ${item.isRap ? 'RAP' : 'Empenho corrente'} ${item.numeroResumido}:`, error);
                erros++;
            } else {
                criados++;
            }
        } catch (error) {
            console.error(`Excecao ${item.numeroResumido}:`, error);
            erros++;
        }
    };

    const linhaUpsert = (atualizacao: Atualizacao) =>
        montarLinhaUpsert(atualizacao.campus, atualizacao.item.numeroResumido, atualizacao.existente, atualizacao.payload);

    for (const lote of lotesPorFormato(atualizacoes, linhaUpsert)) {
        let error: unknown = null;
        try {
            ({ error } = await supabase
                .from('empenhos')
                .upsert(lote.map(linhaUpsert), { onConflict: 'campus_uasg,numero' }));
        } catch (excecao) {
            error = excecao;
        }

        if (error) {
            console.error('Erro no lote de atualização SIAFI; refazendo uma a uma:', error);
            for (const atualizacao of lote) await atualizarUma(atualizacao);
        } else {
            atualizados += lote.length;
        }
        avancar(lote.length);
    }

    for (const lote of lotesPorFormato(insercoes, (insercao) => insercao.linha)) {
        let error: unknown = null;
        try {
            ({ error } = await supabase.from('empenhos').insert(lote.map((insercao) => insercao.linha)));
        } catch (excecao) {
            error = excecao;
        }

        if (error) {
            console.error('Erro no lote de criação SIAFI; refazendo uma a uma:', error);
            for (const insercao of lote) await inserirUma(insercao);
        } else {
            criados += lote.length;
        }
        avancar(lote.length);
    }

    if (repetidas.length > 0) {
        const porCampusRepetidas = new Map<string, string[]>();
        repetidas.forEach(({ campus, item }) => {
            porCampusRepetidas.set(campus, [...(porCampusRepetidas.get(campus) ?? []), item.numeroResumido]);
        });
        try {
            await buscarExistentes(porCampusRepetidas, existentes);
        } catch (error) {
            console.error('Erro consultando NEs repetidas:', error);
        }

        for (const { campus, item } of repetidas) {
            const existente = existentes.get(chaveExistente(campus, item.numeroResumido));
            if (existente) {
                await atualizarUma({ campus, item, existente, payload: montarAtualizacao(item, existente, ultimaAtualizacaoSiafiStr) });
            } else {
                await inserirUma({ campus, item, linha: montarInsercao(campus, item, ultimaAtualizacaoSiafiStr) });
            }
            avancar(1);
        }
    }

    return { atualizados, criados, erros, ignoradas };
}
