import { agruparItensPorFornecedor, extrairCatmatPorItem, type MinutaAtaFornecedor, type MinutaAtaItemFonte } from '@/lib/ataRegistroPrecosMinuta';
import {
  MINUTA_CONTRATO_PADRAO,
  renderMinutaContrato,
  variaveisMinutaContrato,
  type MinutaContratoDados,
  type MinutaContratoModelo,
} from '@/lib/minutaContrato';
import { supabase } from '@/lib/supabase';
import type { LicitacaoPncpRow } from '@/services/licitacoesPncp';
import type { CampusCadastro } from '@/lib/campiCadastro';
import { cadastroDoCampus } from '@/services/campiCadastro';
import { campusDaUasg, consultarCadastroCnpj } from '@/services/minutasAtaRegistroPrecos';

const TABELA = 'extension_minuta_modelos';

/** Modelos do servidor (criados nas configurações da extensão) depois do padrão do SIAGES. */
export async function listarModelosMinutaContrato(): Promise<MinutaContratoModelo[]> {
  const { data, error } = await supabase
    .from(TABELA)
    .select('id, nome, texto, suap_modelo_id')
    .eq('tipo', 'contrato')
    .order('nome', { ascending: true });
  if (error) {
    console.warn('Não foi possível carregar os modelos de minuta do servidor; segue só o padrão.', error);
    return [MINUTA_CONTRATO_PADRAO];
  }
  const proprios = (data ?? [])
    .map((row) => row as { id: string; nome: string | null; texto: string | null; suap_modelo_id?: string | null })
    .filter((row) => row.texto?.trim())
    .map((row) => ({
      id: row.id,
      nome: row.nome?.trim() || 'Modelo sem nome',
      texto: row.texto as string,
      suapModeloId: row.suap_modelo_id?.trim() || null,
    }));
  return [...proprios, MINUTA_CONTRATO_PADRAO];
}

/** Fornecedores vencedores do pregão, cada um com seus itens homologados. */
export function fornecedoresDoPregao(pregao: LicitacaoPncpRow, itens: MinutaAtaItemFonte[]): MinutaAtaFornecedor[] {
  return agruparItensPorFornecedor(itens, extrairCatmatPorItem(pregao.rawData));
}

export function podeGerarMinutaContrato(itens: MinutaAtaItemFonte[]) {
  return itens.some((item) => item.resultados.length > 0);
}

export function dadosMinutaContrato(pregao: LicitacaoPncpRow, fornecedor: MinutaAtaFornecedor, cadastroCampus?: CampusCadastro | null): MinutaContratoDados {
  const campus = campusDaUasg(pregao, cadastroCampus);
  return {
    pregao: {
      numeroControlePncp: pregao.numeroControlePncp,
      numeroCompra: pregao.numeroCompra ?? String(pregao.sequencialCompra),
      anoCompra: pregao.anoCompra,
      processo: pregao.processo,
      objeto: pregao.objetoCompra,
      uasgCodigo: pregao.uasgCodigo ?? '',
      campusNome: campus.nome,
      cidade: campus.cidade,
      campusCnpj: campus.cnpj,
      campusEndereco: campus.endereco,
    },
    fornecedor,
  };
}

/**
 * HTML inicial da minuta para o editor: modelo escolhido + dados do pregão, do fornecedor e,
 * quando a BrasilAPI responde, endereço, contatos e representante da Receita.
 */
export async function gerarMinutaContratoHtml(pregao: LicitacaoPncpRow, fornecedor: MinutaAtaFornecedor, modelo: MinutaContratoModelo) {
  const [cadastro, cadastroCampus] = await Promise.all([
    fornecedor.cadastro !== undefined ? fornecedor.cadastro : consultarCadastroCnpj(fornecedor.ni),
    cadastroDoCampus(pregao.uasgCodigo),
  ]);
  const comCadastro = { ...fornecedor, cadastro };
  const dados = dadosMinutaContrato(pregao, comCadastro, cadastroCampus);
  return {
    html: renderMinutaContrato(modelo.texto, variaveisMinutaContrato(dados), comCadastro.itens),
    dados,
    comCadastro: Boolean(cadastro),
  };
}
