// Regras puras da sincronização de NS/OB por empenho (Portal da Transparência).
// Ficam separadas da Edge Function para serem testadas sem rede.

export type PortalDocumentoRelacionado = {
  data?: string;
  fase?: string;
  documento?: string;
  documentoResumido?: string;
  favorecido?: string;
};

export type PortalDocumentoDetalhe = {
  observacao?: string;
  numeroProcesso?: string;
  codigoFavorecido?: string;
  nomeFavorecido?: string;
  valor?: string;
};

export type PortalEmpenhoImpactado = {
  empenhoResumido?: string;
  valorLiquidado?: string;
  valorPago?: string;
  valorRestoPago?: string;
};

const FASES_ACEITAS = new Set(['LIQUIDACAO', 'PAGAMENTO']);

export function normalizarTexto(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

/** "1.234,56" -> 1234.56; "- 227,15" -> -227.15; "-" ou vazio -> null. */
export function parseValorPortal(value: unknown): number | null {
  // O Portal escreve estornos como "- 227,15".
  const raw = String(value ?? '').replace(/\s+/g, '');
  if (!raw || raw === '-') return null;
  const parsed = Number(raw.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

/** "15/12/2026" -> "2026-12-15". */
export function parseDataPortal(value: unknown): string | null {
  const match = String(value ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
}

/** Tipo do documento pelo número resumido: 2026NS001905 -> NS. */
export function tipoDocumento(documentoResumido: string) {
  return documentoResumido.match(/^\d{4}([A-Z]{2})\d+$/)?.[1] ?? '';
}

/**
 * Número do processo SUAP/SIPAC: usa o campo do Portal e, se vazio, procura na
 * observação ("PROCESSO 23035.003536.2026-22", "PROCESSO:23035.002436/2026-89").
 */
export function extrairProcesso(numeroProcesso: unknown, observacao: unknown): { processo: string | null; digitos: string | null } {
  const campo = String(numeroProcesso ?? '').trim();
  const campoDigitos = campo.replace(/\D/g, '');
  if (campoDigitos.length >= 15) return { processo: campo, digitos: campoDigitos };

  const match = String(observacao ?? '').match(/(\d{5})\s*[./]?\s*(\d{6})\s*[./]?\s*(\d{4})\s*[-./]?\s*(\d{2})/);
  if (!match) return { processo: null, digitos: null };
  return { processo: match[0], digitos: match.slice(1).join('') };
}

export function codigoDocumentoEmpenho(ug: string, gestao: string, empenhoNumero: string) {
  return `${ug}${gestao}${empenhoNumero}`;
}

/** Só NS/OB/DARF etc. das fases de liquidação e pagamento, a partir de uma data. */
export function filtrarDocumentosRelacionados(rows: PortalDocumentoRelacionado[], desde: string) {
  return rows.filter((row) => {
    const fase = normalizarTexto(row.fase);
    const data = parseDataPortal(row.data);
    const resumido = String(row.documentoResumido ?? '');
    return FASES_ACEITAS.has(fase) && Boolean(data) && data! >= desde && Boolean(tipoDocumento(resumido));
  });
}

/** Valor do documento neste empenho, pelos "empenhos impactados". */
export function valorNoEmpenho(impactados: PortalEmpenhoImpactado[], empenhoNumero: string, fase: string): number | null {
  const row = impactados.find((item) => String(item.empenhoResumido ?? '').toUpperCase() === empenhoNumero.toUpperCase());
  if (!row) return null;
  if (normalizarTexto(fase) === 'LIQUIDACAO') return parseValorPortal(row.valorLiquidado);
  const pago = (parseValorPortal(row.valorPago) ?? 0) + (parseValorPortal(row.valorRestoPago) ?? 0);
  return pago;
}

export function montarLinhaCache(params: {
  ug: string;
  empenhoNumero: string;
  relacionado: PortalDocumentoRelacionado;
  detalhe: PortalDocumentoDetalhe | null;
  impactados: PortalEmpenhoImpactado[] | null;
  agora: string;
}) {
  const { ug, empenhoNumero, relacionado, detalhe, impactados, agora } = params;
  const documento = String(relacionado.documentoResumido ?? '');
  const { processo, digitos } = extrairProcesso(detalhe?.numeroProcesso, detalhe?.observacao);
  return {
    ug,
    empenho_numero: empenhoNumero,
    codigo_documento: String(relacionado.documento ?? ''),
    documento,
    doc_tipo: tipoDocumento(documento),
    fase: relacionado.fase ?? null,
    data_emissao: parseDataPortal(relacionado.data),
    favorecido_nome: detalhe?.nomeFavorecido || relacionado.favorecido || null,
    favorecido_codigo: detalhe?.codigoFavorecido || null,
    valor: impactados ? valorNoEmpenho(impactados, empenhoNumero, String(relacionado.fase ?? '')) : null,
    valor_documento: parseValorPortal(detalhe?.valor),
    observacao: detalhe?.observacao?.trim() || null,
    processo,
    processo_digitos: digitos,
    detalhe_em: detalhe ? agora : null,
    updated_at: agora,
  };
}
