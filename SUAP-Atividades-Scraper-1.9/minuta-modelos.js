/**
 * Modelos de minuta de contrato do servidor (configurações da extensão > Modelos de documentos).
 * Ficam em extension_minuta_modelos no SIAGES, e não no chrome.storage.sync, porque um contrato
 * passa do limite de 8 KB do Chrome. A tela do pregão no SIAGES lê os mesmos modelos.
 * As variáveis e o texto padrão espelham src/lib/minutaContrato.ts (um teste compara).
 */
(function (scope) {
  const TABLE = 'extension_minuta_modelos';
  const MAX_TEXT_BYTES = 262144;
  const MAX_NAME_LENGTH = 120;

  const VARIABLES = Object.freeze([
    Object.freeze({ name: 'numero_contrato', description: 'Número do contrato' }),
    Object.freeze({ name: 'campus', description: 'Campus contratante' }),
    Object.freeze({ name: 'cidade', description: 'Cidade do campus' }),
    Object.freeze({ name: 'cnpj_campus', description: 'CNPJ do campus' }),
    Object.freeze({ name: 'endereco_campus', description: 'Endereço do campus' }),
    Object.freeze({ name: 'uasg', description: 'UASG' }),
    Object.freeze({ name: 'signatario_nome', description: 'Nome de quem assina pelo campus' }),
    Object.freeze({ name: 'signatario_cargo', description: 'Cargo de quem assina pelo campus' }),
    Object.freeze({ name: 'signatario_portaria', description: 'Portaria de nomeação de quem assina' }),
    Object.freeze({ name: 'signatario_cpf', description: 'CPF de quem assina, com dígitos ocultos' }),
    Object.freeze({ name: 'foro', description: 'Cidade da Justiça Federal do foro' }),
    Object.freeze({ name: 'processo', description: 'Número do processo' }),
    Object.freeze({ name: 'pregao', description: 'Número do pregão' }),
    Object.freeze({ name: 'objeto', description: 'Objeto do pregão' }),
    Object.freeze({ name: 'contratada', description: 'Razão social do fornecedor' }),
    Object.freeze({ name: 'cnpj', description: 'CNPJ do fornecedor' }),
    Object.freeze({ name: 'endereco', description: 'Endereço do fornecedor' }),
    Object.freeze({ name: 'telefone', description: 'Telefone do fornecedor' }),
    Object.freeze({ name: 'email', description: 'E-mail do fornecedor' }),
    Object.freeze({ name: 'representante', description: 'Representante do fornecedor' }),
    Object.freeze({ name: 'porte', description: 'Porte do fornecedor' }),
    Object.freeze({ name: 'valor_total', description: 'Valor total dos itens' }),
    Object.freeze({ name: 'valor_extenso', description: 'Valor total por extenso' }),
    Object.freeze({ name: 'itens', description: 'Tabela de itens do fornecedor' }),
    Object.freeze({ name: 'controle_pncp', description: 'Número de controle no PNCP' }),
    Object.freeze({ name: 'data', description: 'Data de hoje por extenso' }),
    Object.freeze({ name: 'ano', description: 'Ano corrente' }),
  ]);

  const PADRAO_NOME = 'Contrato de fornecimento (padrão do SIAGES)';
  const PADRAO_TEXTO = "# TERMO DE CONTRATO Nº {numero_contrato}\n\n# CONTRATO ADMINISTRATIVO DE FORNECIMENTO QUE CELEBRAM ENTRE SI O INSTITUTO FEDERAL DE EDUCAÇÃO, CIÊNCIA E TECNOLOGIA DO RIO GRANDE DO NORTE – {campus} E A EMPRESA {contratada}\n\nO **INSTITUTO FEDERAL DE EDUCAÇÃO, CIÊNCIA E TECNOLOGIA DO RIO GRANDE DO NORTE – {campus}**, UASG {uasg}, com sede em {endereco_campus}, inscrito no CNPJ sob o nº {cnpj_campus}, neste ato representado por [nome e cargo da autoridade], nomeado(a) pela Portaria nº [número/ano], doravante denominado CONTRATANTE, e a empresa **{contratada}**, inscrita no CNPJ sob o nº {cnpj}, com sede em {endereco}[[, telefone {telefone}]][[, e-mail {email}]], neste ato representada por {representante}, doravante denominada CONTRATADA, tendo em vista o que consta no Processo nº {processo} e em observância às disposições da Lei nº 14.133, de 1º de abril de 2021, e demais legislação aplicável, resolvem celebrar o presente Termo de Contrato, decorrente do Pregão Eletrônico nº {pregao}, mediante as cláusulas e condições a seguir enunciadas.\n\n## CLÁUSULA PRIMEIRA – OBJETO\n\n1.1. O objeto do presente instrumento é a aquisição de {objeto}, nas condições estabelecidas no Termo de Referência.\n\n1.2. Objeto da contratação:\n\n{itens}\n\n1.3. Vinculam esta contratação, independentemente de transcrição: o Termo de Referência; o Edital da licitação; a proposta da CONTRATADA; e eventuais anexos dos documentos supracitados.\n\n## CLÁUSULA SEGUNDA – VIGÊNCIA E PRORROGAÇÃO\n\n2.1. O prazo de vigência da contratação é de [prazo de vigência], contados da [assinatura do contrato / data de publicação no PNCP], na forma do artigo 105 da Lei nº 14.133, de 2021.\n\n## CLÁUSULA TERCEIRA – MODELOS DE EXECUÇÃO E GESTÃO CONTRATUAIS\n\n3.1. O regime de execução contratual, os modelos de gestão e de execução, assim como os prazos e condições de conclusão, entrega, observação e recebimento do objeto constam no Termo de Referência, anexo a este Contrato.\n\n## CLÁUSULA QUARTA – SUBCONTRATAÇÃO\n\n4.1. Não será admitida a subcontratação do objeto contratual.\n\n## CLÁUSULA QUINTA – PREÇO\n\n5.1. O valor total da contratação é de {valor_total} ({valor_extenso}).\n\n5.2. No valor acima estão incluídas todas as despesas ordinárias diretas e indiretas decorrentes da execução do objeto, inclusive tributos e/ou impostos, encargos sociais, trabalhistas, previdenciários, fiscais e comerciais incidentes, taxa de administração, frete, seguro e outros necessários ao cumprimento integral do objeto da contratação.\n\n## CLÁUSULA SEXTA – PAGAMENTO\n\n6.1. O prazo para pagamento à CONTRATADA e demais condições a ele referentes encontram-se definidos no Termo de Referência, anexo a este Contrato.\n\n## CLÁUSULA SÉTIMA – REAJUSTE\n\n7.1. Os preços inicialmente contratados são fixos e irreajustáveis no prazo de um ano contado da data do orçamento estimado.\n\n7.2. Após o interregno de um ano, e independentemente de pedido da CONTRATADA, os preços iniciais serão reajustados, mediante a aplicação, pelo CONTRATANTE, do índice [IPCA/IBGE], exclusivamente para as obrigações iniciadas e concluídas após a ocorrência da anualidade.\n\n## CLÁUSULA OITAVA – OBRIGAÇÕES DO CONTRATANTE\n\n8.1. São obrigações do CONTRATANTE exigir o cumprimento de todas as obrigações assumidas pela CONTRATADA, receber o objeto no prazo e condições estabelecidas no Termo de Referência, notificar a CONTRATADA por escrito sobre vícios, defeitos ou incorreções verificadas no objeto, acompanhar e fiscalizar a execução do contrato e efetuar o pagamento no prazo e forma previstos.\n\n## CLÁUSULA NONA – OBRIGAÇÕES DA CONTRATADA\n\n9.1. A CONTRATADA deve cumprir todas as obrigações constantes deste Contrato, do Termo de Referência e de sua proposta, assumindo exclusivamente seus riscos e as despesas decorrentes da boa e perfeita execução do objeto, e manter, durante toda a vigência do contrato, as condições de habilitação e qualificação exigidas na licitação.\n\n## CLÁUSULA DÉCIMA – GARANTIA DE EXECUÇÃO\n\n10.1. [Não haverá exigência de garantia contratual da execução. / A garantia de execução será de [percentual]% do valor do contrato, nos termos do Termo de Referência.]\n\n## CLÁUSULA DÉCIMA PRIMEIRA – INFRAÇÕES E SANÇÕES ADMINISTRATIVAS\n\n11.1. Comete infração administrativa, nos termos da Lei nº 14.133, de 2021, a CONTRATADA que incorrer nas condutas previstas no artigo 155 da referida Lei, sujeitando-se às sanções do artigo 156, conforme detalhado no Termo de Referência.\n\n## CLÁUSULA DÉCIMA SEGUNDA – EXTINÇÃO CONTRATUAL\n\n12.1. O contrato poderá ser extinto antes do prazo nele fixado, sem ônus para o CONTRATANTE, nas hipóteses previstas nos artigos 137 a 139 da Lei nº 14.133, de 2021, assegurados o contraditório e a ampla defesa.\n\n## CLÁUSULA DÉCIMA TERCEIRA – DOTAÇÃO ORÇAMENTÁRIA\n\n13.1. As despesas decorrentes da presente contratação correrão à conta de recursos específicos consignados no Orçamento Geral da União deste exercício, na dotação abaixo discriminada: Gestão/Unidade: {uasg}; Fonte de Recursos: [fonte]; Programa de Trabalho: [PTRES]; Elemento de Despesa: [natureza da despesa]; Nota de Empenho: [número].\n\n## CLÁUSULA DÉCIMA QUARTA – CASOS OMISSOS\n\n14.1. Os casos omissos serão decididos pelo CONTRATANTE, segundo as disposições contidas na Lei nº 14.133, de 2021, e demais normas federais aplicáveis e, subsidiariamente, segundo as disposições contidas na Lei nº 8.078, de 1990 – Código de Defesa do Consumidor – e normas e princípios gerais dos contratos.\n\n## CLÁUSULA DÉCIMA QUINTA – ALTERAÇÕES\n\n15.1. Eventuais alterações contratuais reger-se-ão pela disciplina dos artigos 124 e seguintes da Lei nº 14.133, de 2021.\n\n## CLÁUSULA DÉCIMA SEXTA – PUBLICAÇÃO\n\n16.1. Incumbirá ao CONTRATANTE divulgar o presente instrumento no Portal Nacional de Contratações Públicas (PNCP), na forma prevista no artigo 94 da Lei nº 14.133, de 2021.\n\n## CLÁUSULA DÉCIMA SÉTIMA – FORO\n\n17.1. Fica eleito o Foro da Justiça Federal na Seção Judiciária do Rio Grande do Norte para dirimir os litígios que decorrerem da execução deste Termo de Contrato que não puderem ser compostos pela conciliação, conforme artigo 92, § 1º, da Lei nº 14.133, de 2021.\n\n{cidade}, {data}.\n\n[Nome da autoridade]\nRepresentante legal do CONTRATANTE\n\n{representante}\nRepresentante legal da CONTRATADA";

  function textBytes(value) {
    return typeof TextEncoder === 'function' ? new TextEncoder().encode(value).length : value.length * 2;
  }

  /** Valida e limpa nome e texto antes de gravar; lança erro com a mensagem para o formulário. */
  function normalizeModelo({ nome, texto, suapModeloId }) {
    const cleanName = String(nome || '').replace(/\s+/g, ' ').trim();
    const cleanSuapId = String(suapModeloId || '').trim();
    const cleanText = String(texto || '').replace(/\r\n?/g, '\n');
    if (!cleanName) throw new Error('Dê um nome ao modelo.');
    if (cleanName.length > MAX_NAME_LENGTH) throw new Error(`O nome passa de ${MAX_NAME_LENGTH} caracteres.`);
    if (!cleanText.trim()) throw new Error('Escreva o texto do modelo.');
    if (textBytes(cleanText) > MAX_TEXT_BYTES) throw new Error('O texto passa do limite de 256 KB.');
    if (cleanSuapId && !/^\d{1,12}$/.test(cleanSuapId)) throw new Error('O ID do documento modelo no SUAP deve ter só números.');
    return { nome: cleanName, texto: cleanText, suap_modelo_id: cleanSuapId || null };
  }

  /** Variáveis {nome} do texto que o SIAGES não conhece (provável erro de digitação). */
  function unknownVariables(texto) {
    const known = new Set(VARIABLES.map((variable) => variable.name));
    const found = Array.from(String(texto || '').matchAll(/\{(\w+)\}/g), (match) => match[1]);
    return Array.from(new Set(found.filter((name) => !known.has(name))));
  }

  /** Acesso à tabela pelo REST do Supabase com a sessão da extensão. */
  function createClient({ fetchRest }) {
    return {
      async list() {
        const rows = await fetchRest(`${TABLE}?select=id,nome,texto,suap_modelo_id,updated_at&tipo=eq.contrato&order=nome.asc`);
        return Array.isArray(rows) ? rows : [];
      },
      async create(modelo) {
        const rows = await fetchRest(TABLE, {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ tipo: 'contrato', ...normalizeModelo(modelo) }),
        });
        return Array.isArray(rows) ? rows[0] : rows;
      },
      async update(id, modelo) {
        const rows = await fetchRest(`${TABLE}?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(normalizeModelo(modelo)),
        });
        return Array.isArray(rows) ? rows[0] : rows;
      },
      async remove(id) {
        await fetchRest(`${TABLE}?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      },
    };
  }

  scope.SiagesMinutaModelos = Object.freeze({
    TABLE,
    MAX_TEXT_BYTES,
    VARIABLES,
    PADRAO_NOME,
    PADRAO_TEXTO,
    normalizeModelo,
    unknownVariables,
    createClient,
  });
})(globalThis);
