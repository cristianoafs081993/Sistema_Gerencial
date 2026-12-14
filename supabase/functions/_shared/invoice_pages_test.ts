import { isInvoicePage, selectInvoiceText } from "./invoice_pages.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

const filler = "Lorem ipsum texto corrido do processo administrativo com informacoes gerais sobre a contratacao e o andamento.";
const capa = `Processo 23035.000123.2026-11\nAssunto: Pagamento de servico de manutencao predial\nInteressado: EMPRESA LTDA\n${filler}`;
const nfse = `PREFEITURA MUNICIPAL DE NATAL\nNOTA FISCAL DE SERVICOS ELETRONICA - NFS-e\nNumero da Nota 1234 | Data de Emissao 05/12/2026 | Codigo de Verificacao ABCD-1234\nPRESTADOR DE SERVICOS\nEMPRESA LTDA CNPJ 12.345.678/0001-90\nTOMADOR DE SERVICOS\nINSTITUTO FEDERAL\nDISCRIMINACAO DOS SERVICOS\nManutencao predial\nVALOR TOTAL DA NOTA R$ 10.000,00\nRetencoes federais | PIS 65,00 | COFINS 300,00 | IR 150,00 | CSLL 100,00 | INSS 1.100,00`;
const despacho = `DESPACHO\nAtesto a execucao dos servicos constantes da nota fiscal de servicos 1234 da EMPRESA LTDA e encaminho para pagamento.\n${filler}`;
const banco = `Dados para pagamento\nBanco do Brasil | Agencia 1234-5 | Conta corrente 98765-4\nFavorecido EMPRESA LTDA\n${filler}`;
const empenho = `Nota de Empenho 2026NE000123\nContrato n. 12/2026\n${filler}`;
const escaneada = "   ";

Deno.test("nota de servico conta como nota; despacho que so cita a nota nao conta", () => {
  assert(isInvoicePage(nfse), "NFS-e deveria contar");
  assert(!isInvoicePage(despacho), "despacho nao deveria contar");
  assert(!isInvoicePage(capa), "capa nao deveria contar");
});

Deno.test("manda so a nota, a capa, os dados bancarios e as linhas de empenho", () => {
  const selection = selectInvoiceText([capa, despacho, escaneada, nfse, banco, empenho]);
  assert(selection.confident, `deveria achar a nota: ${selection.reason}`);
  assert(JSON.stringify(selection.invoice_pages) === "[4]", `paginas da nota: ${selection.invoice_pages}`);
  assert(JSON.stringify(selection.extra_pages) === "[1,5]", `paginas extras: ${selection.extra_pages}`);
  assert(!selection.text.includes("Atesto"), "o despacho nao deveria ir");
  assert(selection.text.includes("2026NE000123"), "a linha do empenho deveria ir");
  assert(selection.text.includes("=== Pagina 4 ==="), "a nota deveria ir marcada pela pagina");
});

Deno.test("processo de bolsa vai inteiro", () => {
  const bolsa = `Processo 23035.000999.2026-11\nAssunto: Pagamento de bolsa de pesquisa aos bolsistas do projeto\n${filler}`;
  const selection = selectInvoiceText([bolsa, nfse]);
  assert(!selection.confident && selection.reason === "processo_de_bolsa", `bolsa: ${selection.reason}`);
});

Deno.test("sem nota achada ou com a nota escaneada, vai o processo inteiro", () => {
  const semNota = selectInvoiceText([capa, despacho, banco]);
  assert(!semNota.confident && semNota.reason === "nota_nao_encontrada", `sem nota: ${semNota.reason}`);
  const curta = "NFS-e | Prestador de servicos | Tomador de servicos";
  const ilegivel = selectInvoiceText([capa, curta]);
  assert(!ilegivel.confident && ilegivel.reason === "nota_sem_texto", `nota sem texto: ${ilegivel.reason}`);
});

Deno.test("nota que ja traz banco e retencoes nao puxa outras paginas alem da capa", () => {
  const notaCompleta = `${nfse}\nDados bancarios: Banco 001 | Agencia 1234 | Conta 98765-4`;
  const selection = selectInvoiceText([capa, notaCompleta, banco]);
  assert(JSON.stringify(selection.extra_pages) === "[1]", `extras: ${selection.extra_pages}`);
});

Deno.test("nota escaneada: manda so as paginas sem texto e o texto de apoio", async () => {
  const { selectScannedInvoicePages } = await import("./invoice_pages.ts");
  const capaPagamento = `Processo 23035.000555.2026-11\nAssunto: Pagamento de nota fiscal eletronica n 7.635\nInteressado: EMPRESA LTDA\n${filler}`;
  const selection = selectScannedInvoicePages([capaPagamento, despacho, escaneada, escaneada, banco, empenho]);
  assert(selection.ok, `deveria mandar as escaneadas: ${selection.reason}`);
  assert(JSON.stringify(selection.scan_pages) === "[3,4]", `paginas escaneadas: ${selection.scan_pages}`);
  assert(JSON.stringify(selection.context_pages) === "[1,5]", `paginas de apoio: ${selection.context_pages}`);
  assert(selection.context.includes("2026NE000123"), "a linha do empenho deveria ir");
  assert(!selection.context.includes("Atesto"), "o despacho nao deveria ir");
});

Deno.test("nota escaneada: sem sinal de pagamento, bolsa ou escaneadas demais vai o processo inteiro", async () => {
  const { selectScannedInvoicePages } = await import("./invoice_pages.ts");
  const chefia = `Processo 23035.003611.2026-55\nAssunto: Substituicao de chefia\nSolicito o pagamento da substituicao de chefia.\n${filler}`;
  assert(selectScannedInvoicePages([chefia, escaneada]).reason === "sem_sinal_de_nota", "chefia nao e nota");
  const bolsa = `Processo 23035.000999.2026-11\nAssunto: Pagamento de bolsa aos bolsistas\n${filler}`;
  assert(selectScannedInvoicePages([bolsa, escaneada]).reason === "processo_de_bolsa", "bolsa vai inteiro");
  const capaNf = `Assunto: Pagamento da fatura 8599\n${filler}`;
  assert(selectScannedInvoicePages([capaNf, banco]).reason === "sem_paginas_escaneadas", "sem escaneadas");
  const muitas = [capaNf, ...Array.from({ length: 11 }, () => escaneada)];
  assert(selectScannedInvoicePages(muitas).reason === "escaneadas_demais", "escaneadas demais");
});
