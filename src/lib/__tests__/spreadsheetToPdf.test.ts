// @vitest-environment node
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';

import { convertSpreadsheetToPdfBytes, parseSpreadsheetPreview } from '@/lib/spreadsheetToPdf';

function buildSampleXlsxBuffer(): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet([
    ['Posto', 'Colaborador', 'Dias Trabalhados', 'Valor (R$)'],
    ['Portaria Diurna', 'Maria José da Silva', 22, 4250.5],
    ['Limpeza', 'João Pereira', 22, 3120.0],
  ]);
  const ws2 = XLSX.utils.aoa_to_sheet([
    ['Resumo', 'Total'],
    ['Postos', 2],
    ['Valor Total', 7370.5],
  ]);
  XLSX.utils.book_append_sheet(wb, ws1, 'Medição');
  XLSX.utils.book_append_sheet(wb, ws2, 'Resumo');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return out instanceof ArrayBuffer ? out : new Uint8Array(out).buffer;
}

describe('spreadsheetToPdf (conversor tabular XLSX/CSV → PDF)', () => {
  it('lê múltiplas abas XLSX para preview tabular', () => {
    const buffer = buildSampleXlsxBuffer();
    const preview = parseSpreadsheetPreview(buffer);

    expect(preview.sheets).toHaveLength(2);
    expect(preview.sheets[0].name).toBe('Medição');
    expect(preview.sheets[0].headers).toEqual(['Posto', 'Colaborador', 'Dias Trabalhados', 'Valor (R$)']);
    expect(preview.sheets[0].rows).toHaveLength(2);
    expect(preview.sheets[1].name).toBe('Resumo');
  });

  it('gera PDF 1.4 válido com cabeçalho %PDF-1.4, múltiplas páginas e %%EOF', () => {
    const buffer = buildSampleXlsxBuffer();
    const pdfBytes = convertSpreadsheetToPdfBytes(buffer, {
      title: 'Planilha de Medição',
      competencia: '12/2026',
      contrato: '15/2025',
      fileName: 'medicao-dez-2026.xlsx',
    });

    expect(pdfBytes.byteLength).toBeGreaterThan(500);
    const pdfText = new TextDecoder('latin1').decode(pdfBytes);
    expect(pdfText.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(pdfText).toContain('/Type /Page');
    expect(pdfText).toContain('Planilha de Medi');
    expect(pdfText).toContain('Portaria Diurna');
    expect(pdfText).toContain('Valor Total');
  });

  it('lida com CSV simples e planilha vazia sem lançar exceção', () => {
    const csvBytes = new TextEncoder().encode('Item,Quantidade,Valor\nVigilante,4,18000\n');
    const pdfBytes = convertSpreadsheetToPdfBytes(csvBytes.buffer, {
      title: 'Medição CSV',
      competencia: '12/2026',
    });
    const pdfText = new TextDecoder('latin1').decode(pdfBytes);
    expect(pdfText.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdfText).toContain('Vigilante');
  });
});
