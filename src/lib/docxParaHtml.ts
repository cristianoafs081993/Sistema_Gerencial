/**
 * Texto de um .docx em HTML simples, para abrir no editor e colar no SUAP.
 *
 * O modelo de ata da AGU numera as cláusulas pelos estilos do Word ("Nivel 01", "Nivel 2"...), e essa
 * numeração não existe no texto. Aqui ela é calculada e escrita ("5.2.1."), porque o SUAP não tem os
 * estilos. Mantém negrito, itálico, sublinhado, alinhamento, quebras e tabelas; cabeçalho, rodapé e
 * imagens ficam de fora (o documento do SUAP já tem os dele).
 */
import * as CFB from 'cfb';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

type Estilo = { base: string | null; numId: string | null; nivel: number | null; alinhamento: string | null; b: boolean | null; i: boolean | null; u: boolean | null };
type Nivel = { inicio: number; formato: string; texto: string };

const escapar = (texto: string) => texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function filhos(node: Element | null | undefined, nome: string) {
  return Array.from(node?.childNodes ?? []).filter((n): n is Element => n.nodeType === 1 && (n as Element).localName === nome);
}
const filho = (node: Element | null | undefined, nome: string) => filhos(node, nome)[0] ?? null;
const valor = (node: Element | null) => node?.getAttributeNS(W_NS, 'val') ?? node?.getAttribute('w:val') ?? null;

/** Propriedade liga/desliga do Word: ausente = null (herda), `val="0"` = desligada. */
function ligado(rPr: Element | null, nome: string): boolean | null {
  const el = filho(rPr, nome);
  return el ? !['0', 'false', 'none', 'off'].includes(valor(el) ?? '1') : null;
}

function lerXml(cfb: CFB.CFB$Container, caminho: string): Document | null {
  const completo = cfb.FullPaths.find((p) => p.replace(/^Root Entry\//, '').toLowerCase() === caminho);
  const conteudo = completo ? CFB.find(cfb, completo)?.content : null;
  if (!conteudo) return null;
  const bytes = conteudo instanceof Uint8Array ? conteudo : Uint8Array.from(conteudo as number[]);
  return new DOMParser().parseFromString(new TextDecoder('utf-8').decode(bytes), 'application/xml');
}

function lerEstilos(doc: Document | null) {
  const estilos = new Map<string, Estilo>();
  for (const el of Array.from(doc?.getElementsByTagNameNS(W_NS, 'style') ?? [])) {
    const pPr = filho(el, 'pPr');
    const rPr = filho(el, 'rPr');
    const numPr = filho(pPr, 'numPr');
    const nivel = valor(filho(numPr, 'ilvl'));
    estilos.set(el.getAttributeNS(W_NS, 'styleId') ?? '', {
      base: valor(filho(el, 'basedOn')),
      numId: valor(filho(numPr, 'numId')),
      nivel: nivel === null ? null : Number(nivel),
      alinhamento: valor(filho(pPr, 'jc')),
      b: ligado(rPr, 'b'),
      i: ligado(rPr, 'i'),
      u: ligado(rPr, 'u'),
    });
  }
  return estilos;
}

/** Primeiro valor definido subindo pela herança do estilo. */
function herdar<K extends keyof Estilo>(estilos: Map<string, Estilo>, id: string | null, campo: K): Estilo[K] | null {
  let atual = id;
  for (let passos = 0; atual && passos < 20; passos += 1) {
    const estilo = estilos.get(atual);
    if (!estilo) return null;
    if (estilo[campo] !== null) return estilo[campo];
    atual = estilo.base;
  }
  return null;
}

function lerNumeracao(doc: Document | null) {
  const abstratas = new Map<string, Map<number, Nivel>>();
  for (const el of Array.from(doc?.getElementsByTagNameNS(W_NS, 'abstractNum') ?? [])) {
    const niveis = new Map<number, Nivel>();
    for (const lvl of filhos(el, 'lvl')) {
      niveis.set(Number(lvl.getAttributeNS(W_NS, 'ilvl')), {
        inicio: Number(valor(filho(lvl, 'start')) ?? 1),
        formato: valor(filho(lvl, 'numFmt')) ?? 'decimal',
        texto: valor(filho(lvl, 'lvlText')) ?? '',
      });
    }
    abstratas.set(el.getAttributeNS(W_NS, 'abstractNumId') ?? '', niveis);
  }
  const listas = new Map<string, Map<number, Nivel>>();
  for (const el of Array.from(doc?.getElementsByTagNameNS(W_NS, 'num') ?? [])) {
    const niveis = abstratas.get(valor(filho(el, 'abstractNumId')) ?? '');
    if (niveis) listas.set(el.getAttributeNS(W_NS, 'numId') ?? '', niveis);
  }
  return listas;
}

function romano(n: number) {
  const partes: Array<[number, string]> = [[100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let resto = n;
  let saida = '';
  for (const [peso, letra] of partes) while (resto >= peso) { saida += letra; resto -= peso; }
  return saida;
}

function formatarNumero(n: number, formato: string) {
  if (formato === 'lowerLetter') return String.fromCharCode(96 + (((n - 1) % 26) + 1));
  if (formato === 'upperLetter') return String.fromCharCode(64 + (((n - 1) % 26) + 1));
  if (formato === 'lowerRoman') return romano(n);
  if (formato === 'upperRoman') return romano(n).toUpperCase();
  return String(n);
}

export function docxParaHtml(bytes: Uint8Array): string {
  const cfb = CFB.read(bytes, { type: 'array' });
  const corpo = lerXml(cfb, 'word/document.xml')?.getElementsByTagNameNS(W_NS, 'body')[0];
  if (!corpo) throw new Error('O arquivo não possui word/document.xml válido.');
  const estilos = lerEstilos(lerXml(cfb, 'word/styles.xml'));
  const listas = lerNumeracao(lerXml(cfb, 'word/numbering.xml'));
  const contadores = new Map<string, number[]>();

  const numeroDo = (numId: string | null, nivel: number) => {
    const niveis = numId && numId !== '0' ? listas.get(numId) : null;
    const definicao = niveis?.get(nivel);
    if (!numId || !niveis || !definicao) return '';
    const contagem = contadores.get(numId) ?? [];
    contadores.set(numId, contagem);
    contagem[nivel] = (contagem[nivel] ?? definicao.inicio - 1) + 1;
    contagem.length = nivel + 1;
    if (definicao.formato === 'bullet') return '• ';
    if (definicao.formato === 'none') return '';
    const texto = definicao.texto.replace(/%(\d)/g, (_, d: string) => {
      const alvo = Number(d) - 1;
      const def = niveis.get(alvo);
      return formatarNumero(contagem[alvo] ?? def?.inicio ?? 1, def?.formato ?? 'decimal');
    });
    return texto ? `${texto} ` : '';
  };

  const conteudoDo = (p: Element, estilo: string | null) => {
    // Trechos vizinhos com a mesma formatação viram um só (o Word quebra o texto em muitos pedaços).
    const trechos: Array<{ marca: string; html: string }> = [];
    for (const run of Array.from(p.getElementsByTagNameNS(W_NS, 'r'))) {
      const rPr = filho(run, 'rPr');
      const marca = (['b', 'i', 'u'] as const).filter((nome) => ligado(rPr, nome) ?? herdar(estilos, estilo, nome)).join('');
      let html = '';
      for (const no of Array.from(run.childNodes) as Element[]) {
        if (no.localName === 't') html += escapar(no.textContent ?? '');
        else if (no.localName === 'br') html += '<br>';
        else if (no.localName === 'tab') html += ' ';
      }
      if (!html) continue;
      const anterior = trechos[trechos.length - 1];
      if (anterior?.marca === marca) anterior.html += html;
      else trechos.push({ marca, html });
    }
    return trechos;
  };

  const marcar = ({ marca, html }: { marca: string; html: string }) => {
    let saida = html;
    if (marca.includes('u')) saida = `<u>${saida}</u>`;
    if (marca.includes('i')) saida = `<em>${saida}</em>`;
    if (marca.includes('b')) saida = `<strong>${saida}</strong>`;
    return saida;
  };

  const lerParagrafo = (p: Element) => {
    const pPr = filho(p, 'pPr');
    const estilo = valor(filho(pPr, 'pStyle'));
    const numPr = filho(pPr, 'numPr');
    const nivel = valor(filho(numPr, 'ilvl'));
    const numero = numeroDo(
      valor(filho(numPr, 'numId')) ?? herdar(estilos, estilo, 'numId'),
      nivel === null ? herdar(estilos, estilo, 'nivel') ?? 0 : Number(nivel),
    );
    const trechos = conteudoDo(p, estilo);
    if (!trechos.some(({ html }) => html.replace(/<br>/g, '').trim())) return null;
    // As quebras das pontas só davam espaço no Word.
    trechos[0].html = trechos[0].html.replace(/^(?:\s|<br>)+/, '');
    trechos[trechos.length - 1].html = trechos[trechos.length - 1].html.replace(/(?:\s|<br>)+$/, '');
    if (numero) trechos[0].html = numero + trechos[0].html;
    const jc = valor(filho(pPr, 'jc')) ?? herdar(estilos, estilo, 'alinhamento');
    const alinhamento = jc === 'both' ? 'justify' : jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : 'left';
    return { html: trechos.filter((t) => t.html).map(marcar).join(''), alinhamento };
  };

  const lerTabela = (tbl: Element) => {
    const linhas = filhos(tbl, 'tr').map((tr) => {
      const celulas = filhos(tr, 'tc').map((tc) => {
        const colunas = Number(valor(filho(filho(tc, 'tcPr'), 'gridSpan')) ?? 1);
        const paragrafos = filhos(tc, 'p').map(lerParagrafo).filter((p) => p !== null);
        const alinhamento = paragrafos[0]?.alinhamento ?? 'left';
        return `<td${colunas > 1 ? ` colspan="${colunas}"` : ''} style="text-align: ${alinhamento}">${paragrafos.map((p) => p.html).join('<br>')}</td>`;
      });
      return `<tr>${celulas.join('')}</tr>`;
    });
    return `<table><tbody>${linhas.join('')}</tbody></table>`;
  };

  const saida: string[] = [];
  for (const bloco of Array.from(corpo.childNodes) as Element[]) {
    if (bloco.localName === 'tbl') saida.push(lerTabela(bloco));
    if (bloco.localName !== 'p') continue;
    const p = lerParagrafo(bloco);
    if (p) saida.push(`<p style="text-align: ${p.alinhamento}">${p.html}</p>`);
  }
  return saida.join('');
}
