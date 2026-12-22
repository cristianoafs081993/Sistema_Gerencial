import {
  cadastroCampusDaBrasilApi,
  campusDaFilial,
  cnpjsFiliaisIfrn,
  cpfDescaracterizado,
  mapCampusCadastroRow,
  type CampusCadastro,
  type CampusCadastroRow,
} from '@/lib/campiCadastro';
import { supabase } from '@/lib/supabase';

const TABELA = 'campi_cadastro';

export async function listarCampiCadastro(): Promise<CampusCadastro[]> {
  const { data, error } = await supabase.from(TABELA).select('*').order('nome', { ascending: true });
  if (error) throw error;
  return ((data ?? []) as CampusCadastroRow[]).map(mapCampusCadastroRow);
}

/** Cadastro do campus da UASG; sem tabela ou sem linha, null (o documento sai com o campo para preencher). */
export async function cadastroDoCampus(uasg: string | null | undefined): Promise<CampusCadastro | null> {
  if (!uasg) return null;
  const { data, error } = await supabase.from(TABELA).select('*').eq('codigo_uasg', uasg).maybeSingle();
  if (error) {
    console.warn('Cadastro do campus indisponível; o documento segue sem CNPJ e endereço do campus.', error);
    return null;
  }
  return data ? mapCampusCadastroRow(data as CampusCadastroRow) : null;
}

type ConsultaCnpj = (cnpj: string) => Promise<Record<string, unknown> | null>;

async function consultarBrasilApi(cnpj: string): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const resposta = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, { signal: controller.signal });
    if (!resposta.ok) return null;
    return (await resposta.json()) as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export type ResultadoAtualizacaoCampi = {
  atualizados: Array<{ codigoUasg: string; nome: string; cnpj: string }>;
  semFilial: string[];
  filiaisSemCampus: Array<{ cnpj: string; nomeFantasia: string | null; municipio: string | null }>;
  consultadas: number;
};

/**
 * Consulta na Receita (BrasilAPI, pelo navegador) as filiais 0001 a 0030 do IFRN, descobre o campus
 * de cada uma pelo nome fantasia e grava CNPJ e endereço em `campi_cadastro`. Só superadmin grava (RLS).
 */
export async function atualizarCampiPelaReceita(consultar: ConsultaCnpj = consultarBrasilApi): Promise<ResultadoAtualizacaoCampi> {
  const campi = await listarCampiCadastro();
  const resultado: ResultadoAtualizacaoCampi = { atualizados: [], semFilial: [], filiaisSemCampus: [], consultadas: 0 };
  const agora = new Date().toISOString();
  const usados = new Set<string>();

  for (const cnpj of cnpjsFiliaisIfrn()) {
    const dados = await consultar(cnpj);
    resultado.consultadas += 1;
    if (!dados) continue;
    const campos = cadastroCampusDaBrasilApi(dados);
    const filial = { cnpj, nomeFantasia: campos.nome_receita, municipio: campos.municipio };
    const uasg = campusDaFilial(filial, campi);
    if (!uasg || usados.has(uasg)) {
      resultado.filiaisSemCampus.push(filial);
      continue;
    }
    usados.add(uasg);
    // Libera o CNPJ se estava (por engano) em outro campus, por causa do índice único.
    await supabase.from(TABELA).update({ cnpj: null }).eq('cnpj', cnpj).neq('codigo_uasg', uasg);
    const { error } = await supabase
      .from(TABELA)
      .update({ cnpj, ...campos, fonte: 'Receita Federal via BrasilAPI', atualizado_receita_em: agora })
      .eq('codigo_uasg', uasg);
    if (error) throw new Error(error.message || 'O SIAGES recusou a gravação do cadastro dos campi.');
    const campus = campi.find((c) => c.codigoUasg === uasg);
    resultado.atualizados.push({ codigoUasg: uasg, nome: campus?.nome ?? uasg, cnpj });
  }
  resultado.semFilial = campi.filter((c) => !usados.has(c.codigoUasg)).map((c) => c.nome);
  return resultado;
}

export type DadosSignatarioCampus = {
  signatarioNome: string;
  signatarioCargo: string;
  signatarioPortaria: string;
  signatarioPortariaData: string;
  signatarioDouData: string;
  /** CPF completo ou já descaracterizado: só a forma XXX.456.789-XX é gravada. */
  signatarioCpf: string;
  foroJusticaFederal: string;
};

const vazioParaNull = (valor: string) => valor.replace(/\s+/g, ' ').trim() || null;

/**
 * Grava quem assina os contratos pelo campus e a vara do foro (`campi_cadastro`). Só superadmin grava (RLS).
 * O CPF sai do navegador já descaracterizado; CPF incompleto é recusado aqui, antes de chegar ao banco.
 */
export async function salvarSignatarioCampus(uasg: string, dados: DadosSignatarioCampus): Promise<CampusCadastro> {
  const cpfDigitado = dados.signatarioCpf.trim();
  const cpf = cpfDescaracterizado(cpfDigitado);
  if (cpfDigitado && !cpf) throw new Error('Informe o CPF com 11 dígitos (ou já na forma XXX.456.789-XX).');
  const { data, error } = await supabase
    .from(TABELA)
    .update({
      signatario_nome: vazioParaNull(dados.signatarioNome),
      signatario_cargo: vazioParaNull(dados.signatarioCargo),
      signatario_portaria: vazioParaNull(dados.signatarioPortaria),
      signatario_portaria_data: dados.signatarioPortariaData || null,
      signatario_dou_data: dados.signatarioDouData || null,
      signatario_cpf: cpf,
      foro_justica_federal: vazioParaNull(dados.foroJusticaFederal),
    })
    .eq('codigo_uasg', uasg)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message || 'O SIAGES recusou a gravação de quem assina pelo campus.');
  if (!data) throw new Error('Este campus não está no cadastro, ou você não tem permissão para alterá-lo.');
  return mapCampusCadastroRow(data as CampusCadastroRow);
}
