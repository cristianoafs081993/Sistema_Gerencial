import {
  buildContratosBlock,
  evaluateFaturaCandidates,
  type FaturaCandidate,
  findCnpjsInText,
  findContratosMatch,
  findNfeKeys,
  mergeWithContratos,
  numberTokens,
  textHasAmount,
  textHasDate,
} from "./contratos_invoice_match.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

function assertEquals(actual: unknown, expected: unknown, message: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${message}: esperado ${e}, veio ${a}`);
}

const CNPJ = "11.222.333/0001-81";
const OUTRO_CNPJ = "45.997.418/0001-53";

function fatura(overrides: Partial<FaturaCandidate>): FaturaCandidate {
  return {
    id: "f1",
    api_fatura_id: 1001,
    api_contrato_id: 684807,
    contrato_api_id: "c1",
    numero_instrumento_cobranca: "4987",
    tipo_instrumento_cobranca: "Nota Fiscal",
    processo: "23035.000999.2025-10",
    chave_nfe: null,
    valor_bruto: 10000,
    valor_liquido: 8935,
    data_emissao: "2026-12-05",
    data_vencimento: "2026-12-20",
    data_ateste: "2026-12-08",
    situacao: "Pendente",
    optante_simples: "Não",
    valor_inss: "1100.00",
    nota_cancelada: "Não",
    dados_empenho: [{ numero_empenho: "2026NE000123", valor_empenho: "50000.00", subelemento: "37" }],
    dados_referencia: [{ mesref: "11", anoref: "2026", valorref: "10000.00" }],
    contrato_numero: "00012/2026",
    fornecedor_documento: CNPJ,
    fornecedor_nome: "EMPRESA LTDA",
    ...overrides,
  };
}

const nota = `PROCESSO 23035.000123.2026-11
NOTA FISCAL DE SERVICOS ELETRONICA - NFS-e
Numero da Nota 000.004.987 | Data de Emissao 05/12/2026
PRESTADOR EMPRESA LTDA CNPJ 11.222.333/0001-81
VALOR TOTAL DA NOTA R$ 10.000,00
Banco do Brasil Agencia 1234-5 Conta 98765-4`;

Deno.test("acha CNPJ valido, chave de NF-e, numeros, valor e data no texto", () => {
  assertEquals(findCnpjsInText(`${nota}\nCNPJ invalido 11.222.333/0001-80 e 11222333000181 de novo`), [CNPJ], "cnpj");
  const chave = "2426 1211 2223 3300 0181 5500 1000 0049 8710 0000 4987";
  assert(findNfeKeys(`Chave de acesso ${chave}`).has(chave.replace(/\s/g, "")), "chave com espacos");
  const tokens = numberTokens("Nota 000.004.987/1 e NFS-e 7637-A");
  assert(tokens.has("4987") && tokens.has("7637"), `tokens: ${[...tokens]}`);
  assert(textHasAmount(nota, "10000.00"), "valor 10.000,00");
  assert(textHasAmount("total 10000,00", 10000), "valor sem ponto de milhar");
  assert(!textHasAmount("total 110.000,00", 10000), "nao confunde 110.000,00 com 10.000,00");
  assert(textHasDate(nota, "2026-12-05"), "data dd/mm/aaaa");
  assert(!textHasDate(nota, "2026-12-06"), "data diferente");
});

Deno.test("casa pelo numero da nota com o valor, mesmo com outro processo informado pelo fiscal", () => {
  const match = evaluateFaturaCandidates([fatura({}), fatura({ id: "f2", numero_instrumento_cobranca: "4950", data_emissao: "2026-11-05" })], nota, "23035.000123.2026-11");
  assertEquals(match.status, "matched", "status");
  assertEquals(match.rule, "numero_e_valor", "regra");
  assertEquals(match.faturas.map((f) => f.id), ["f1"], "nota escolhida");
});

Deno.test("numero e data so valem com o mesmo processo; numero dentro de um valor nao puxa outra nota do mesmo dia", () => {
  const semValor = fatura({ valor_bruto: 9999 });
  assertEquals(evaluateFaturaCandidates([semValor], nota, null).status, "none", "numero e data sem processo");
  const comProcesso = evaluateFaturaCandidates([fatura({ valor_bruto: 9999, processo: "23035.000123/2026-11" })], nota, "23035.000123.2026-11");
  assertEquals([comProcesso.status, comProcesso.rule], ["matched", "numero_data_e_processo"], "numero, data e processo");

  // A nota 2243 do mesmo dia nao esta no processo; "2.243,00" aparece so como valor de retencao.
  const texto = `${nota}\nRetencao INSS 2.243,00`;
  const match = evaluateFaturaCandidates([fatura({}), fatura({ id: "f2", numero_instrumento_cobranca: "2243", valor_bruto: 7000 })], texto, null);
  assertEquals(match.faturas.map((f) => f.id), ["f1"], "so a nota do processo");
});

Deno.test("numero digitado errado no Contratos: vale o da chave de acesso", () => {
  // Chave de acesso da nota 6396; o fiscal lancou 3.396.
  const chave = "24261111205406000127550010000063961016664014";
  const texto = `DANFE Numero 000.006.396 Chave ${chave} CNPJ 11.205.406/0001-27 valor 4.100,00`;
  const match = evaluateFaturaCandidates([fatura({ numero_instrumento_cobranca: "3.396", chave_nfe: chave, valor_bruto: 4100, fornecedor_documento: "11.205.406/0001-27" })], texto, null);
  assertEquals([match.status, match.rule], ["matched", "chave_nfe"], "casou pela chave");
  const block = buildContratosBlock(match);
  assertEquals(block.notas_fiscais[0].numero, "6396", "numero da chave");
  assertEquals(block.numeros_corrigidos_pela_chave, [{ lancado: "3.396", chave: "6396" }], "correcao anotada");
});

Deno.test("chave da NF-e basta sozinha", () => {
  const chave = "24261211222333000181550010000049871000004987";
  const texto = `DANFE chave ${chave} valor 3.200,00 CNPJ ${CNPJ}`;
  const match = evaluateFaturaCandidates([fatura({ chave_nfe: chave, numero_instrumento_cobranca: "1", data_emissao: "2026-01-01" })], texto, null);
  assertEquals([match.status, match.rule], ["matched", "chave_nfe"], "chave");
});

Deno.test("sem numero no texto, valor e data so valem com um candidato", () => {
  const texto = `NFS-e nacional numero 158366264352026000068 emitida em 05/12/2026 valor 10.000,00 CNPJ ${CNPJ}`;
  const um = evaluateFaturaCandidates([fatura({ numero_instrumento_cobranca: "68" })], texto, null);
  // "68" e o fim do numero longo, mas nao aparece sozinho: vale valor e data.
  assertEquals([um.status, um.rule], ["matched", "valor_e_data"], "um candidato");

  const dois = [fatura({ numero_instrumento_cobranca: "68" }), fatura({ id: "f2", numero_instrumento_cobranca: "69" })];
  assertEquals(evaluateFaturaCandidates(dois, texto, null).status, "ambiguous", "dois candidatos iguais");

  const desempate = [fatura({ numero_instrumento_cobranca: "68", processo: "23035.000123.2026-11" }), fatura({ id: "f2", numero_instrumento_cobranca: "69" })];
  const porProcesso = evaluateFaturaCandidates(desempate, texto, "23035.000123/2026-11");
  assertEquals([porProcesso.status, porProcesso.faturas[0]?.id], ["matched", "f1"], "processo desempata");
});

Deno.test("na duvida nao usa nada", () => {
  const repetida = [fatura({}), fatura({ id: "f2" })];
  assertEquals(evaluateFaturaCandidates(repetida, nota, null).rule, "nota_repetida", "mesmo numero duas vezes");

  const doisFornecedores = [fatura({}), fatura({ id: "f2", fornecedor_documento: OUTRO_CNPJ })];
  assertEquals(evaluateFaturaCandidates(doisFornecedores, nota, null).rule, "fornecedores_diferentes", "dois fornecedores");

  const soProcesso = evaluateFaturaCandidates([fatura({ numero_instrumento_cobranca: "777", processo: "23035.000123.2026-11", valor_bruto: 5 })], nota, "23035.000123.2026-11");
  assertEquals(soProcesso.status, "none", "so o processo nao confirma");

  const cancelada = evaluateFaturaCandidates([fatura({ nota_cancelada: "Sim" }), fatura({ id: "f2", situacao: "Siafi Cancelado" })], nota, null);
  assertEquals(cancelada.rule, "sem_candidatos", "canceladas ficam de fora");

  const umDigito = evaluateFaturaCandidates([fatura({ numero_instrumento_cobranca: "5", valor_bruto: 1, data_emissao: "2025-01-01" })], nota, null);
  assertEquals(umDigito.status, "none", "numero de um digito nao vale");
});

Deno.test("duas notas no mesmo processo somam o valor e juntam os empenhos", () => {
  const texto = `${nota}\nNota 4988 emitida em 05/12/2026 valor 2.500,50`;
  const match = evaluateFaturaCandidates([
    fatura({}),
    fatura({ id: "f2", numero_instrumento_cobranca: "4988", valor_bruto: "2500.50", valor_inss: null, dados_empenho: [{ numero_empenho: "2026NE000200" }] }),
  ], texto, null);
  assertEquals(match.faturas.length, 2, "duas notas");
  const block = buildContratosBlock(match, new Date("2026-12-16T12:00:00Z"));
  assertEquals(block.api_contrato_ids, [684807, 684807], "api_contrato_ids");
  assertEquals(block.val_nf, "12.500,50", "valor somado");
  assertEquals(block.empenhos, ["2026NE000123", "2026NE000200"], "empenhos");
  assertEquals(block.notas_fiscais[0], { numero: "4987", data_emissao: "05/12/2026", valor: "10.000,00" }, "nota no formato do painel");
  assertEquals(block.competencias, ["11/2026"], "competencia");
  assertEquals(block.inss, "1.100,00", "inss");
});

Deno.test("Contratos manda em fornecedor, nota, valor e empenho; IA manda em banco e retencoes; diferencas ficam anotadas", () => {
  const match = evaluateFaturaCandidates([fatura({})], nota, null);
  const block = buildContratosBlock(match);
  const ai = {
    num_processo: "23035.000123.2026-11",
    beneficiario: "EMPRESA",
    cpf_cnpj: "11.222.333/0001-81",
    val_nf: "1.000,00",
    contrato_numero: null,
    assunto: "Pagamento",
    dados_bancarios: { banco: "001", agencia: "1234-5", conta: "98765-4" },
    notas_fiscais: [{ numero: "4987", data_emissao: "05/12/2026", valor: "1.000,00" }],
    retencoes_tributarias: { optante_simples_nacional: true, iss: "500,00", inss: null, ir: "150,00", csll: null, cofins: null, pis_pasep: null },
    empenhos: [],
  };
  const { payload, block: merged } = mergeWithContratos(ai, block);
  assertEquals(payload.val_nf, "10.000,00", "valor do Contratos");
  assertEquals(payload.beneficiario, "EMPRESA LTDA", "fornecedor do Contratos");
  assertEquals(payload.empenhos, ["2026NE000123"], "empenho do Contratos");
  assertEquals(payload.contrato_numero, "00012/2026", "contrato");
  assertEquals(payload.dados_bancarios, ai.dados_bancarios, "banco da IA");
  assertEquals(payload.retencoes_tributarias?.iss, "500,00", "ISS da IA");
  assertEquals(payload.retencoes_tributarias?.inss, "1.100,00", "INSS vazio na IA vem do Contratos");
  assertEquals(payload.retencoes_tributarias?.optante_simples_nacional, true, "Simples da IA fica");
  assertEquals(merged.divergencias.map((d) => d.campo), ["valor", "optante_simples"], "divergencias");
});

Deno.test("numero longo da NFS-e nacional nao conta como divergencia do numero curto do Contratos", () => {
  const block = buildContratosBlock({ status: "matched", rule: "valor_e_data", faturas: [fatura({ numero_instrumento_cobranca: "68" })], candidates: 1 });
  const { block: merged } = mergeWithContratos({
    beneficiario: null,
    cpf_cnpj: null,
    val_nf: "10.000,00",
    contrato_numero: null,
    notas_fiscais: [{ numero: "158366264352026000068", data_emissao: null, valor: null }],
    empenhos: [],
    retencoes_tributarias: null,
  }, block);
  assertEquals(merged.divergencias, [], "sem divergencia");
});

Deno.test("busca so os contratos dos CNPJs do texto e nao consulta o banco sem CNPJ", async () => {
  const calls: string[] = [];
  const query = (rows: unknown[]) => {
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "in", "gte", "order", "limit"]) {
      builder[method] = (...args: unknown[]) => {
        calls.push(`${method}:${JSON.stringify(args[0])}${args[1] ? `=${JSON.stringify(args[1])}` : ""}`);
        return builder;
      };
    }
    builder.then = (resolve: (value: unknown) => void) => resolve({ data: rows, error: null });
    return builder;
  };
  const client = {
    from: (table: string) => {
      calls.push(`from:${table}`);
      if (table === "contratos_api") return query([{ id: "c1", api_contrato_id: 684807, numero: "00012/2026", fornecedor_documento: CNPJ, fornecedor_nome: "EMPRESA LTDA" }]);
      const { api_contrato_id: _ac, contrato_numero: _c, fornecedor_documento: _d, fornecedor_nome: _n, ...row } = fatura({});
      return query([row]);
    },
  };
  const semCnpj = await findContratosMatch(client, "texto sem cnpj", null);
  assertEquals([semCnpj.rule, calls.length], ["sem_cnpj_no_texto", 0], "sem consulta");

  const match = await findContratosMatch(client, nota, "23035.000123.2026-11");
  assertEquals([match.status, match.faturas[0]?.fornecedor_nome, match.faturas[0]?.api_contrato_id], ["matched", "EMPRESA LTDA", 684807], "casou com o contrato");
  assert(calls.includes(`in:"fornecedor_documento"=${JSON.stringify([CNPJ])}`), `filtro por CNPJ: ${calls.join(" ")}`);
});
