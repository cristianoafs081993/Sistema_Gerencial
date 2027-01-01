export type RawRow = Record<string, unknown>;

export type UasgMeta = {
  codigoUasg: string;
  nomeUasg: string;
  siglaUf: string;
  nomeMunicipio: string | null;
  esfera: string;
};

export type MapReferenceOptions = {
  compactRawData?: boolean;
  uasgLookup?: Map<string, UasgMeta>;
};

const text = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
const positive = (v: unknown) => Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null;

export function normalizeUasg6(v: unknown): string {
  const digits = String(v ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length <= 6 ? digits.padStart(6, '0') : digits.slice(-6);
}

export function inferUasgEsfera(raw: RawRow): string {
  if (raw.usoSisg === true) return 'Federal';
  const nome = text(raw.nomeUasg).toUpperCase();
  if (/^MRN\b|PREFEITURA|CAMARA MUNICIPAL|FUNDO MUNICIPAL|MUNICIPIO DE/.test(nome)) return 'Municipal';
  if (/^ERN\b|SECRETARIA DE ESTADO|GOVERNO DO ESTADO|ESTADO DO RIO GRANDE|FUNDACAO UNI\. DO EST/.test(nome)) return 'Estadual';
  return 'Não informada';
}

export function syncWindow(body: RawRow, now = new Date()) {
  if (body.mode !== 'backfill_mensal') {
    const lookbackDays = Number.isInteger(Number(body.lookbackDays)) && Number(body.lookbackDays) >= 1 && Number(body.lookbackDays) <= 90
      ? Number(body.lookbackDays)
      : 2;
    return {
      start: new Date(now.getTime() - lookbackDays * 86400000).toISOString().slice(0, 10),
      end: now.toISOString().slice(0, 10),
    };
  }
  const year = Number(body.ano ?? now.getUTCFullYear()), month = Number(body.mes ?? 1);
  if (!Number.isInteger(year) || year < 2021 || year > now.getUTCFullYear() || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('Ano/mês inválido.');
  }
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startDay = Number(body.startDay ?? 1), endDay = Number(body.endDay ?? last);
  if (!Number.isInteger(startDay) || !Number.isInteger(endDay) || startDay < 1 || endDay > last || startDay > endDay) {
    throw new Error('Intervalo de dias inválido.');
  }
  return {
    start: new Date(Date.UTC(year, month - 1, startDay)).toISOString().slice(0, 10),
    end: new Date(Date.UTC(year, month - 1, endDay)).toISOString().slice(0, 10),
  };
}

function buildCompactRawData(it: RawRow): RawRow {
  const out: RawRow = {};
  const copyIfDefined = (key: string, value: unknown) => {
    if (value !== undefined && value !== null && value !== '') out[key] = value;
  };
  copyIfDefined('codigoPdm', text(it.codigoPdm || it.codigoPdmMaterial) || null);
  copyIfDefined('nomePdm', text(it.nomePdm || it.nomePdmMaterial) || null);
  copyIfDefined('siglaUnidadeFornecimento', text(it.siglaUnidadeFornecimento || it.unidadeMedida) || null);
  copyIfDefined('capacidadeUnidadeFornecimento', positive(it.capacidadeUnidadeFornecimento));
  copyIfDefined('srp', it.srp ?? it.sistemaRegistroPrecos ?? it.compraSrp);
  copyIfDefined('porteFornecedor', text(it.porteFornecedorNome || it.porteFornecedor) || null);
  copyIfDefined('tipoBeneficio', text(it.tipoBeneficioNome) || null);
  copyIfDefined('sustentavel', it.criterioSustentabilidade ?? it.itemSustentavel);
  return out;
}

export function mapReference(it: RawRow, scope: string, options: MapReferenceOptions = {}): RawRow | null {
  const control = text(it.numeroControlePNCPCompra || it.idContratacaoPNCP || it.numeroControlePNCP);
  const key = control.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
  const item = Number(it.numeroItemPncp || it.numeroItemCompra || it.numeroItem);
  const price = positive(it.valorUnitarioResultado);
  const publication = text(it.dataInclusaoPncp), resultDate = text(it.dataResultado);
  const description = text(it.descricaoResumida || it.descricaodetalhada);
  // Never fabricate identifiers, dates, quantities or prices for incomplete rows.
  if (!key || !Number.isInteger(item) || item < 1 || !price || !description || !Number.isFinite(Date.parse(publication)) || !Number.isFinite(Date.parse(resultDate))) return null;

  const uasgCode = normalizeUasg6(it.unidadeOrgaoCodigoUnidade);
  const uasgMeta = uasgCode && options.uasgLookup ? options.uasgLookup.get(uasgCode) : undefined;

  const uf = text(it.unidadeOrgaoUfSigla).toUpperCase() || uasgMeta?.siglaUf || '';
  const sphere = text(it.orgaoEntidadeEsferaId || it.esferaId);
  const northeast = ['RN', 'PB', 'CE', 'PE', 'AL', 'SE', 'BA', 'PI', 'MA'].includes(uf);

  if (scope === 'rn' && uf !== 'RN') return null;
  // Missing sphere is kept as unknown, never inferred from UASG prefixes.
  if (scope === 'federal_rn_nordeste' && uf && sphere && sphere !== 'F' && !northeast) return null;

  const quantity = positive(it.quantidadeResultado || it.quantidade);
  if (!quantity) return null;

  const resolvedEsfera =
    ({ F: 'Federal', E: 'Estadual', M: 'Municipal', D: 'Distrital' } as Record<string, string>)[sphere]
    || uasgMeta?.esfera
    || 'Não informada';

  return {
    source_id: `pncp:${control}:${item}`,
    numero_controle_pncp: control,
    numero_item: item,
    codigo_item_catalogo: text(it.codItemCatalogo || it.codigoItemCatalogo) || null,
    tipo_catalogo: it.materialOuServico === 'S' || /servi[çc]o/i.test(text(it.materialOuServicoNome)) ? 'servico' : 'material',
    codigo_pdm: text(it.codigoPdm || it.codigoPdmMaterial) || null,
    nome_pdm: text(it.nomePdm || it.nomePdmMaterial) || null,
    descricao_item: description,
    descricao_detalhada: text(it.descricaodetalhada || it.descricaoDetalhada) || null,
    unidade_medida: text(it.unidadeMedida).toUpperCase(),
    quantidade: quantity,
    valor_unitario: price,
    valor_total: positive(it.valorTotalResultado) || price * quantity,
    marca: text(it.marca) || null,
    fornecedor_nome: text(it.nomeFornecedor || it.nomeRazaoSocialFornecedor) || null,
    fornecedor_cnpj: text(it.codFornecedor || it.niFornecedor).replace(/\D/g, '') || null,
    orgao_nome: text(it.orgaoEntidadeRazaoSocial || it.orgaoNome) || uasgMeta?.nomeUasg || `Órgão CNPJ ${key[1]}`,
    orgao_cnpj: key[1],
    orgao_esfera: resolvedEsfera,
    orgao_uf: uf || null,
    orgao_municipio: text(it.unidadeOrgaoMunicipioNome || it.municipioNome) || uasgMeta?.nomeMunicipio || null,
    uasg_codigo: uasgCode || null,
    modalidade_nome: text(it.modalidadeNome) || null,
    ano_compra: Number(key[3]),
    numero_compra: text(it.idCompra) || null,
    data_publicacao_pncp: new Date(publication).toISOString(),
    data_resultado: new Date(resultDate).toISOString(),
    link_pncp: `https://pncp.gov.br/app/editais/${key[1]}/${key[3]}/${Number(key[2])}`,
    amostra_valida: true,
    price_kind: 'homologado',
    raw_data: options.compactRawData ? buildCompactRawData(it) : it,
  };
}

export function validatePage(payload: unknown, page: number) {
  const p = payload as { resultado?: unknown; totalPaginas?: unknown; totalRegistros?: unknown };
  if (!p || !Array.isArray(p.resultado) || !Number.isInteger(Number(p.totalPaginas)) || Number(p.totalPaginas) < 0) {
    throw new Error('Resposta de paginação inválida.');
  }
  const totalPages = Number(p.totalPaginas);
  if (p.resultado.length === 0 && page <= totalPages && Number(p.totalRegistros) !== 0) {
    throw new Error('Página vazia antes do término da fonte.');
  }
  return { items: p.resultado as RawRow[], totalPages };
}
