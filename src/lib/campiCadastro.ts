/**
 * Cadastro dos campi do IFRN (tabela `campi_cadastro`): CNPJ da filial e endereço na Receita,
 * usados nas minutas de contrato e de ata. O endereço é atualizado pela BrasilAPI no navegador.
 */
export const IFRN_CNPJ_BASE = '10877412';
/** Faixa de filiais consultada na atualização (a 0001 é a matriz, sede da Reitoria). */
export const IFRN_FILIAIS_MAX = 30;

export type CampusCadastro = {
  codigoUasg: string;
  nome: string;
  cnpj: string | null;
  nomeReceita: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  municipio: string | null;
  uf: string | null;
  cep: string | null;
  telefone: string | null;
  email: string | null;
  situacaoCadastral: string | null;
  atualizadoReceitaEm: string | null;
};

export type CampusCadastroRow = {
  codigo_uasg: string;
  nome: string;
  cnpj: string | null;
  nome_receita: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  municipio: string | null;
  uf: string | null;
  cep: string | null;
  telefone: string | null;
  email: string | null;
  situacao_cadastral: string | null;
  atualizado_receita_em: string | null;
};

export function mapCampusCadastroRow(row: CampusCadastroRow): CampusCadastro {
  return {
    codigoUasg: row.codigo_uasg,
    nome: row.nome,
    cnpj: row.cnpj,
    nomeReceita: row.nome_receita,
    logradouro: row.logradouro,
    numero: row.numero,
    complemento: row.complemento,
    bairro: row.bairro,
    municipio: row.municipio,
    uf: row.uf,
    cep: row.cep,
    telefone: row.telefone,
    email: row.email,
    situacaoCadastral: row.situacao_cadastral,
    atualizadoReceitaEm: row.atualizado_receita_em,
  };
}

/** CNPJ com dígitos verificadores a partir da raiz (8) e do número da filial. */
export function cnpjDaFilial(raiz: string, filial: number) {
  const base = `${raiz}${String(filial).padStart(4, '0')}`;
  const digito = (numeros: string, pesos: number[]) => {
    const soma = pesos.reduce((total, peso, i) => total + Number(numeros[i]) * peso, 0);
    const resto = soma % 11;
    return resto < 2 ? '0' : String(11 - resto);
  };
  const pesos1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const d1 = digito(base, pesos1);
  const d2 = digito(base + d1, [6, ...pesos1]);
  return `${base}${d1}${d2}`;
}

export function cnpjsFiliaisIfrn(max = IFRN_FILIAIS_MAX) {
  return Array.from({ length: max }, (_, i) => cnpjDaFilial(IFRN_CNPJ_BASE, i + 1));
}

function normalizar(texto: string | null | undefined) {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

const PALAVRAS_GENERICAS = new Set(['CAMPUS', 'AVANCADO', 'IFRN', 'NATAL', 'DO', 'DA', 'DE', 'DOS', 'DAS']);

/** Palavras que distinguem o campus ("Campus Natal-Zona Norte" → ZONA NORTE). */
function chaveCampus(nome: string) {
  return normalizar(nome)
    .split(' ')
    .filter((palavra) => palavra && !PALAVRAS_GENERICAS.has(palavra))
    .join(' ');
}

/**
 * Descobre a que campus pertence uma filial do IFRN pelo nome fantasia da Receita
 * ("CAMPUS CURRAIS NOVOS/IFRN"); sem nome que case, pelo município quando só um campus fica nele.
 * A matriz (0001) é a Reitoria.
 */
export function campusDaFilial(
  filial: { cnpj: string; nomeFantasia: string | null; municipio: string | null },
  campi: Array<Pick<CampusCadastro, 'codigoUasg' | 'nome' | 'municipio'>>,
): string | null {
  if (filial.cnpj.slice(8, 12) === '0001') return campi.find((c) => normalizar(c.nome) === 'REITORIA')?.codigoUasg ?? null;
  const fantasia = ` ${chaveCampus(filial.nomeFantasia ?? '')} `;
  const candidatos = campi
    .filter((c) => normalizar(c.nome) !== 'REITORIA')
    .map((c) => ({ c, chave: chaveCampus(c.nome) }))
    .filter(({ chave }) => chave && fantasia.includes(` ${chave} `))
    .sort((a, b) => b.chave.length - a.chave.length);
  if (candidatos.length) return candidatos[0].c.codigoUasg;
  const municipio = normalizar(filial.municipio);
  const noMunicipio = campi.filter((c) => normalizar(c.municipio) === municipio && normalizar(c.nome) !== 'REITORIA');
  return noMunicipio.length === 1 ? noMunicipio[0].codigoUasg : null;
}

function texto(value: unknown) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() || null : typeof value === 'number' ? String(value) : null;
}

/** Campos do cadastro a partir da resposta de `brasilapi.com.br/api/cnpj/v1/{cnpj}`. */
export function cadastroCampusDaBrasilApi(data: Record<string, unknown>) {
  const logradouro = [texto(data.descricao_tipo_de_logradouro), texto(data.logradouro)].filter(Boolean).join(' ') || null;
  const cep = (texto(data.cep) ?? '').replace(/\D/g, '');
  const tel = (texto(data.ddd_telefone_1) ?? '').replace(/\D/g, '');
  const uf = texto(data.uf)?.toUpperCase() ?? null;
  return {
    nome_receita: texto(data.nome_fantasia),
    logradouro,
    numero: texto(data.numero),
    complemento: texto(data.complemento),
    bairro: texto(data.bairro),
    municipio: texto(data.municipio),
    uf: uf && /^[A-Z]{2}$/.test(uf) ? uf : null,
    cep: cep.length === 8 ? cep : null,
    telefone: tel.length >= 10 ? (tel.length === 10 ? `(${tel.slice(0, 2)}) ${tel.slice(2, 6)}-${tel.slice(6)}` : `(${tel.slice(0, 2)}) ${tel.slice(2, 7)}-${tel.slice(7)}`) : null,
    email: texto(data.email)?.toLowerCase() ?? null,
    situacao_cadastral: texto(data.descricao_situacao_cadastral),
  };
}

function tituloMunicipio(municipio: string) {
  const minusculas = new Set(['de', 'do', 'da', 'dos', 'das']);
  return municipio
    .toLowerCase()
    .split(' ')
    .map((p, i) => (i > 0 && minusculas.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' ');
}

/** Endereço por extenso para os documentos ("Rua X, nº 1, Centro, Currais Novos/RN, CEP 59380-000"). */
export function enderecoCampus(c: Pick<CampusCadastro, 'logradouro' | 'numero' | 'complemento' | 'bairro' | 'municipio' | 'uf' | 'cep'> | null | undefined) {
  if (!c?.logradouro) return null;
  const partes = [
    [c.logradouro, c.numero ? (/^s\/?n$/i.test(c.numero.trim()) ? 's/n' : `nº ${c.numero}`) : ''].filter(Boolean).join(', '),
    c.complemento,
    c.bairro,
    c.municipio ? [tituloMunicipio(c.municipio), c.uf].filter(Boolean).join('/') : null,
    c.cep ? `CEP ${c.cep.slice(0, 5)}-${c.cep.slice(5)}` : null,
  ].filter(Boolean);
  return partes.join(', ');
}

export function cidadeCampus(c: Pick<CampusCadastro, 'municipio' | 'uf'> | null | undefined) {
  if (!c?.municipio) return null;
  return [tituloMunicipio(c.municipio), c.uf].filter(Boolean).join('/');
}
