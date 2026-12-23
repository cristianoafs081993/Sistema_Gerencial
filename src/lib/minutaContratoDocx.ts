/**
 * Minuta de contrato em .docx de verdade (Office Open XML), a partir do HTML do editor.
 * Antes o SIAGES baixava um HTML com extensão .doc, que o Word abre com aviso de formato.
 * Entende o que a minuta e o editor produzem: parágrafos (alinhamento por `text-align`), títulos,
 * negrito, itálico, sublinhado, quebras de linha, listas e tabelas. Trechos entre colchetes (`[...]`,
 * campos a preencher) saem marcados em amarelo, como no editor.
 */
import * as CFB from 'cfb';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

type Estilo = { negrito: boolean; italico: boolean; sublinhado: boolean };
type Alinhamento = 'left' | 'center' | 'right' | 'both';

const xml = (texto: string) =>
  texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function run(texto: string, estilo: Estilo, destaque = false) {
  const props = [
    estilo.negrito ? '<w:b/><w:bCs/>' : '',
    estilo.italico ? '<w:i/><w:iCs/>' : '',
    estilo.sublinhado ? '<w:u w:val="single"/>' : '',
    destaque ? '<w:highlight w:val="yellow"/>' : '',
  ].join('');
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(texto)}</w:t></w:r>`;
}

/** Texto com os campos `[...]` destacados. */
function runsDeTexto(texto: string, estilo: Estilo) {
  const partes: string[] = [];
  let resto = texto.replace(/\u00a0/g, ' ');
  const campo = /\[[^\]\n]{1,200}\]/;
  for (let m = campo.exec(resto); m; m = campo.exec(resto)) {
    if (m.index > 0) partes.push(run(resto.slice(0, m.index), estilo));
    partes.push(run(m[0], estilo, true));
    resto = resto.slice(m.index + m[0].length);
  }
  if (resto) partes.push(run(resto, estilo));
  return partes.join('');
}

function estiloDe(el: Element, herdado: Estilo): Estilo {
  const tag = el.tagName.toLowerCase();
  const css = (el.getAttribute('style') ?? '').toLowerCase();
  return {
    negrito: herdado.negrito || tag === 'b' || tag === 'strong' || /^h[1-6]$/.test(tag) || tag === 'th' || /font-weight:\s*(bold|[6-9]00)/.test(css),
    italico: herdado.italico || tag === 'i' || tag === 'em' || /font-style:\s*italic/.test(css),
    sublinhado: herdado.sublinhado || tag === 'u' || /text-decoration[^;]*underline/.test(css),
  };
}

function runsDe(no: Node, estilo: Estilo): string {
  if (no.nodeType === 3) return runsDeTexto(no.textContent ?? '', estilo);
  if (no.nodeType !== 1) return '';
  const el = no as Element;
  if (el.tagName.toLowerCase() === 'br') return '<w:r><w:br/></w:r>';
  const proprio = estiloDe(el, estilo);
  return Array.from(el.childNodes).map((filho) => runsDe(filho, proprio)).join('');
}

function alinhamentoDe(el: Element | null, padrao: Alinhamento): Alinhamento {
  const css = (el?.getAttribute('style') ?? '').toLowerCase();
  const m = /text-align:\s*(left|center|right|justify)/.exec(css) ?? (el?.getAttribute('align') ? [null, el.getAttribute('align')!.toLowerCase()] : null);
  if (!m) return padrao;
  return m[1] === 'justify' ? 'both' : (m[1] as Alinhamento);
}

function paragrafo(conteudo: string, alinhamento: Alinhamento, prefixo = '') {
  const runs = (prefixo ? run(prefixo, { negrito: false, italico: false, sublinhado: false }) : '') + conteudo;
  return `<w:p><w:pPr><w:jc w:val="${alinhamento}"/></w:pPr>${runs}</w:p>`;
}

const BLOCOS = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'ul', 'ol', 'blockquote', 'section', 'article']);

function tabela(el: Element) {
  const linhas = Array.from(el.querySelectorAll('tr')).filter((tr) => tr.closest('table') === el);
  const colunas = Math.max(1, ...linhas.map((tr) => Array.from(tr.children).reduce((n, td) => n + Math.max(1, Number(td.getAttribute('colspan')) || 1), 0)));
  const borda = (lado: string) => `<w:${lado} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`;
  const bordas = `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(borda).join('')}</w:tblBorders>`;
  // Largura de cada coluna pelo tamanho do texto que ela leva (a especificação do item fica mais larga).
  const pesos = Array.from({ length: colunas }, () => 9);
  for (const tr of linhas) {
    const celulas = Array.from(tr.children).filter((td) => /^t[dh]$/i.test(td.tagName));
    if (celulas.length !== colunas) continue;
    celulas.forEach((td, i) => {
      pesos[i] = Math.max(pesos[i], Math.min(30, (td.textContent ?? '').trim().length));
    });
  }
  const soma = pesos.reduce((a, b) => a + b, 0);
  const grade = `<w:tblGrid>${pesos.map((peso) => `<w:gridCol w:w="${Math.round((9000 * peso) / soma)}"/>`).join('')}</w:tblGrid>`;
  const corpo = linhas
    .map((tr) => {
      const celulas = Array.from(tr.children).filter((td) => /^t[dh]$/i.test(td.tagName));
      return `<w:tr>${celulas
        .map((td) => {
          const span = Math.max(1, Number(td.getAttribute('colspan')) || 1);
          const estilo = estiloDe(td, { negrito: false, italico: false, sublinhado: false });
          const alinhamento = alinhamentoDe(td, td.tagName.toLowerCase() === 'th' ? 'center' : 'left');
          const temBloco = Array.from(td.children).some((filho) => BLOCOS.has(filho.tagName.toLowerCase()));
          const paragrafos = temBloco
            ? blocos(td, estilo, alinhamento)
            : paragrafo(Array.from(td.childNodes).map((no) => runsDe(no, estilo)).join(''), alinhamento);
          return `<w:tc><w:tcPr>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}</w:tcPr>${paragrafos || '<w:p/>'}</w:tc>`;
        })
        .join('')}</w:tr>`;
    })
    .join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>${bordas}<w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>${grade}${corpo}</w:tbl><w:p/>`;
}

function blocos(raiz: Element, estilo: Estilo, alinhamentoPadrao: Alinhamento): string {
  const saida: string[] = [];
  let soltos: string[] = [];
  const fecharSoltos = () => {
    const conteudo = soltos.join('');
    if (conteudo.replace(/<[^>]+>/g, '').trim() || conteudo.includes('<w:br/>')) saida.push(paragrafo(conteudo, alinhamentoPadrao));
    soltos = [];
  };
  for (const no of Array.from(raiz.childNodes)) {
    const el = no.nodeType === 1 ? (no as Element) : null;
    const tag = el?.tagName.toLowerCase() ?? '';
    if (!el || !BLOCOS.has(tag)) {
      soltos.push(runsDe(no, estilo));
      continue;
    }
    fecharSoltos();
    if (tag === 'table') {
      saida.push(tabela(el));
    } else if (tag === 'ul' || tag === 'ol') {
      Array.from(el.children)
        .filter((li) => li.tagName.toLowerCase() === 'li')
        .forEach((li, i) => {
          const conteudo = Array.from(li.childNodes).map((filho) => runsDe(filho, estiloDe(li, estilo))).join('');
          saida.push(paragrafo(conteudo, alinhamentoDe(li, 'left'), tag === 'ol' ? `${i + 1}. ` : '• '));
        });
    } else if (Array.from(el.children).some((filho) => BLOCOS.has(filho.tagName.toLowerCase()))) {
      saida.push(blocos(el, estiloDe(el, estilo), alinhamentoDe(el, alinhamentoPadrao)));
    } else {
      saida.push(paragrafo(Array.from(el.childNodes).map((filho) => runsDe(filho, estiloDe(el, estilo))).join(''), alinhamentoDe(el, /^h[1-6]$/.test(tag) ? 'center' : alinhamentoPadrao)));
    }
  }
  fecharSoltos();
  return saida.join('');
}

/** `word/document.xml` a partir do HTML da minuta. */
export function documentoXmlDaMinuta(html: string) {
  const doc = new DOMParser().parseFromString(`<!DOCTYPE html><html><body>${html}</body></html>`, 'text/html');
  const corpo = blocos(doc.body, { negrito: false, italico: false, sublinhado: false }, 'both') || '<w:p/>';
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    `<w:document xmlns:w="${W}"><w:body>${corpo}`,
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1134" w:bottom="1134" w:left="1701" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr>',
    '</w:body></w:document>',
  ].join('');
}

const CONTENT_TYPES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
  '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
  '</Types>';

const RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
  '</Relationships>';

const DOC_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '</Relationships>';

const STYLES =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="${W}">` +
  '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault>' +
  '<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
  '</w:styles>';

function core(titulo: string) {
  const agora = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${xml(titulo)}</dc:title><dc:creator>SIAGES</dc:creator>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${agora}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${agora}</dcterms:modified>` +
    '</cp:coreProperties>'
  );
}

/** Bytes do .docx da minuta. */
export function minutaContratoDocx(titulo: string, html: string): Uint8Array {
  const container = CFB.utils.cfb_new();
  const texto = new TextEncoder();
  const adicionar = (caminho: string, conteudo: string) => CFB.utils.cfb_add(container, caminho, texto.encode(conteudo));
  adicionar('[Content_Types].xml', CONTENT_TYPES);
  adicionar('_rels/.rels', RELS);
  adicionar('word/document.xml', documentoXmlDaMinuta(html));
  adicionar('word/_rels/document.xml.rels', DOC_RELS);
  adicionar('word/styles.xml', STYLES);
  adicionar('docProps/core.xml', core(titulo));
  const bytes = CFB.write(container, { type: 'array', fileType: 'zip', compression: true }) as number[] | Uint8Array;
  return bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
}

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
