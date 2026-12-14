import { assessPageText, layoutPageText, summarizePdfText } from "./pdf_text_quality.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}
const item = (str: string, x: number, y: number, width: number, size = 10) => ({ str, transform: [size, 0, 0, size, x, y], width });
const good = "Processo 23035.000123.2026-11 pagamento a EMPRESA LTDA CNPJ 12.345.678/0001-90 nota fiscal 123 valor R$ 1.234,56 empenho 2026NE000123";

Deno.test("texto montado por linha, com colunas separadas", () => {
  const lines = layoutPageText([
    item("Valor", 300, 700, 25), item("Item", 50, 700, 20),
    item("Servico de limpeza", 50, 688, 90), item("R$ 1.234,56", 300, 688, 55),
    item("NOTA", 50, 650, 22), item("FISCAL", 75, 650, 30),
  ]).split("\n");
  assert(lines[0] === "Item | Valor", `cabecalho: ${lines[0]}`);
  assert(lines[1] === "Servico de limpeza | R$ 1.234,56", `linha: ${lines[1]}`);
  assert(lines[2] === "NOTA FISCAL", `palavras proximas: ${lines[2]}`);
});

Deno.test("paginas escaneadas ou ilegiveis nao contam como texto", () => {
  assert(assessPageText("   ").reason === "sem_texto", "pagina vazia");
  assert(assessPageText(good).usable, "pagina com texto");
  assert(assessPageText("Pr0c€ss0 ¤¤ ⌐⌐ ▒▒▒ ░░ ╬╬╬ ¶¶ §§ ©© ®® ™™ ‰‰ ‡‡ ††".repeat(4)).reason === "texto_ilegivel", "ocr ruim");
});

Deno.test("so usa o texto quando todas as paginas tem texto e cabe no limite", () => {
  const withScan = summarizePdfText([good, "", good], 100000);
  assert(!withScan.summary.usable && withScan.summary.pages_without_text.join() === "2", "pagina 2 sem texto");
  const allText = summarizePdfText([good, good], 100000);
  assert(allText.summary.usable && allText.text.includes("=== Pagina 2 ==="), "todas com texto");
  assert(summarizePdfText([good], 50).summary.reason === "texto_grande_demais", "limite de tamanho");
});
