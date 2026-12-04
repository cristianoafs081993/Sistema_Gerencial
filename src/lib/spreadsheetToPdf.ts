import * as XLSX from 'xlsx';

export interface SpreadsheetPreviewSheet {
  name: string;
  headers: string[];
  rows: string[][];
  totalRows: number;
  truncated: boolean;
}

export interface SpreadsheetPreviewResult {
  sheets: SpreadsheetPreviewSheet[];
}

function normalizeCell(value: unknown): string {
  if (value == null) return '';
  if (value instanceof Date) {
    return value.toLocaleDateString('pt-BR');
  }
  return String(value).replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
}

export function parseSpreadsheetPreview(
  buffer: ArrayBuffer,
  options: { maxRowsPerSheet?: number; maxColsPerSheet?: number } = {},
): SpreadsheetPreviewResult {
  const maxRows = options.maxRowsPerSheet ?? 250;
  const maxCols = options.maxColsPerSheet ?? 16;

  const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: true });
  const sheets: SpreadsheetPreviewSheet[] = [];

  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    const nonEmptyRows = matrix
      .map((row) => (Array.isArray(row) ? row.map(normalizeCell) : []))
      .filter((row) => row.some((cell) => cell !== ''));

    if (nonEmptyRows.length === 0) continue;

    const colCount = Math.min(
      maxCols,
      Math.max(1, ...nonEmptyRows.map((row) => row.length)),
    );

    const normalizeLength = (row: string[]) =>
      Array.from({ length: colCount }, (_, idx) => row[idx] ?? '');

    const headers = normalizeLength(nonEmptyRows[0]);
    const body = nonEmptyRows.slice(1);
    const truncated = body.length > maxRows;

    sheets.push({
      name,
      headers,
      rows: body.slice(0, maxRows).map(normalizeLength),
      totalRows: body.length,
      truncated,
    });
  }

  return { sheets };
}

// WinAnsi / Latin-1 single-byte encoder for PDF 1.4 Type1 Helvetica text streams.
function toWinAnsiBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 32 && code <= 255) {
      out[i] = code;
    } else if (code === 8211 || code === 8212) {
      out[i] = 45; // '-'
    } else if (code === 8220 || code === 8221) {
      out[i] = 34; // '"'
    } else if (code === 8216 || code === 8217) {
      out[i] = 39; // '\''
    } else {
      out[i] = 63; // '?'
    }
  }
  return out;
}

function pdfEscapeString(text: string): Uint8Array {
  const bytes = toWinAnsiBytes(text);
  const chunks: number[] = [40]; // '('
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b === 40 || b === 41 || b === 92) {
      chunks.push(92, b);
    } else {
      chunks.push(b);
    }
  }
  chunks.push(41); // ')'
  return new Uint8Array(chunks);
}

function asciiBytes(value: string): Uint8Array {
  const out = new Uint8Array(value.length);
  for (let i = 0; i < value.length; i += 1) {
    out[i] = value.charCodeAt(i) & 0xff;
  }
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function truncateToFit(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  if (maxChars <= 3) return text.slice(0, maxChars);
  return `${text.slice(0, maxChars - 1)}...`;
}

export function convertSpreadsheetToPdfBytes(
  buffer: ArrayBuffer,
  meta: {
    title: string;
    competencia: string;
    contrato?: string;
    fileName?: string;
  },
): Uint8Array {
  const preview = parseSpreadsheetPreview(buffer, { maxRowsPerSheet: 600, maxColsPerSheet: 12 });

  // A4 Landscape: 841.89 x 595.28 pt
  const pageWidth = 841.89;
  const pageHeight = 595.28;
  const marginX = 28;
  const usableWidth = pageWidth - marginX * 2;
  const startY = pageHeight - 40;
  const minY = 34;
  const rowHeight = 15;

  const pageStreams: Uint8Array[] = [];
  const sheets = preview.sheets.length > 0
    ? preview.sheets
    : [{ name: 'Planilha', headers: ['Conteúdo'], rows: [['Sem dados tabulares encontrados.']], totalRows: 1, truncated: false }];

  const totalSheets = sheets.length;

  const createPageBuilder = (sheetName: string, sheetIdx: number, pageNumber: number) => {
    const ops: Uint8Array[] = [];
    const pushText = (x: number, y: number, fontRef: 'F1' | 'F2', size: number, text: string) => {
      ops.push(asciiBytes(`BT /${fontRef} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td `));
      ops.push(pdfEscapeString(text));
      ops.push(asciiBytes(' Tj ET\n'));
    };

    pushText(marginX, startY, 'F2', 11, truncateToFit(`${meta.title} (${meta.competencia})`, 110));
    const sub = [
      meta.contrato ? `Contrato ${meta.contrato}` : '',
      `Aba ${sheetIdx + 1}/${totalSheets}: ${sheetName}`,
      meta.fileName ? `Arquivo: ${meta.fileName}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    pushText(marginX, startY - 14, 'F1', 8, truncateToFit(sub, 140));
    ops.push(asciiBytes(`0.85 w ${marginX} ${(startY - 21).toFixed(2)} m ${(pageWidth - marginX).toFixed(2)} ${(startY - 21).toFixed(2)} l S\n`));
    pushText(pageWidth - marginX - 55, 18, 'F1', 8, `Pág. ${pageNumber}`);

    return {
      ops,
      pushText,
      y: startY - 36,
    };
  };

  let globalPage = 1;

  sheets.forEach((sheet, sheetIdx) => {
    const colCount = Math.max(1, sheet.headers.length);
    const colWidth = usableWidth / colCount;
    const maxCharsPerCol = Math.max(8, Math.floor((colWidth - 6) / 4.3));

    const drawRow = (
      builder: ReturnType<typeof createPageBuilder>,
      cells: string[],
      isHeader: boolean,
      isEven: boolean,
    ) => {
      if (isHeader) {
        builder.ops.push(asciiBytes(`0.91 0.94 0.98 rg ${marginX} ${(builder.y - 3).toFixed(2)} ${usableWidth.toFixed(2)} ${rowHeight} re f 0 0 0 rg\n`));
      } else if (isEven) {
        builder.ops.push(asciiBytes(`0.97 0.98 0.99 rg ${marginX} ${(builder.y - 3).toFixed(2)} ${usableWidth.toFixed(2)} ${rowHeight} re f 0 0 0 rg\n`));
      }

      cells.forEach((cell, colIdx) => {
        const x = marginX + colIdx * colWidth + 3;
        builder.pushText(x, builder.y + 1, isHeader ? 'F2' : 'F1', 7.5, truncateToFit(cell || '-', maxCharsPerCol));
      });
      builder.ops.push(asciiBytes(`0.88 0.91 0.94 RG 0.4 w ${marginX} ${(builder.y - 3).toFixed(2)} m ${(pageWidth - marginX).toFixed(2)} ${(builder.y - 3).toFixed(2)} l S 0 0 0 RG\n`));
      builder.y -= rowHeight;
    };

    let page = createPageBuilder(sheet.name, sheetIdx, globalPage);
    drawRow(page, sheet.headers, true, false);

    sheet.rows.forEach((row, rowIdx) => {
      if (page.y < minY) {
        pageStreams.push(concatBytes(page.ops));
        globalPage += 1;
        page = createPageBuilder(sheet.name, sheetIdx, globalPage);
        drawRow(page, sheet.headers, true, false);
      }
      drawRow(page, row, false, rowIdx % 2 === 1);
    });

    if (sheet.truncated) {
      if (page.y < minY) {
        pageStreams.push(concatBytes(page.ops));
        globalPage += 1;
        page = createPageBuilder(sheet.name, sheetIdx, globalPage);
      }
      page.pushText(
        marginX,
        page.y - 2,
        'F1',
        8,
        `Aviso: exibição truncada em ${sheet.rows.length} de ${sheet.totalRows} linhas. O arquivo original completo permanece salvo no SIAGES.`,
      );
    }

    pageStreams.push(concatBytes(page.ops));
    globalPage += 1;
  });

  // Assemble PDF 1.4 objects
  const objects: Uint8Array[] = [];
  const addObj = (body: Uint8Array) => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = addObj(asciiBytes('<< /Type /Catalog /Pages 2 0 R >>'));
  const pagesId = addObj(asciiBytes('')); // placeholder 2 0 obj
  const fontRegularId = addObj(asciiBytes('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'));
  const fontBoldId = addObj(asciiBytes('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'));

  const pageIds: number[] = [];
  for (const contentBytes of pageStreams) {
    const streamObj = concatBytes([
      asciiBytes(`<< /Length ${contentBytes.length} >>\nstream\n`),
      contentBytes,
      asciiBytes('\nendstream'),
    ]);
    const contentId = addObj(streamObj);
    const pageId = addObj(
      asciiBytes(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      ),
    );
    pageIds.push(pageId);
  }

  objects[pagesId - 1] = asciiBytes(
    `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`,
  );
  void catalogId;

  const chunks: Uint8Array[] = [asciiBytes('%PDF-1.4\n%SIAGES-IMR\n')];
  const offsets: number[] = [0];
  let position = chunks[0].length;

  objects.forEach((obj, idx) => {
    offsets.push(position);
    const entry = concatBytes([
      asciiBytes(`${idx + 1} 0 obj\n`),
      obj,
      asciiBytes('\nendobj\n'),
    ]);
    chunks.push(entry);
    position += entry.length;
  });

  const xrefOffset = position;
  const xrefRows = offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('');
  chunks.push(
    asciiBytes(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${xrefRows}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
    ),
  );

  return concatBytes(chunks);
}
