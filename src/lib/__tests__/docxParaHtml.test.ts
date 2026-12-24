import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { gerarMinutaAtaDocx, type MinutaAtaDados } from '@/lib/ataRegistroPrecosMinuta';
import { docxParaHtml } from '@/lib/docxParaHtml';

const MODELO = new Uint8Array(readFileSync(path.resolve(__dirname, '../../../public/modelos/modelo-ata-registro-precos-agu-nov25.docx')));

const DADOS: MinutaAtaDados = {
  numeroAta: '00003/2026',
  pregao: {
    numeroControlePncp: '10877412000168-1-000339/2026', numeroCompra: '29', anoCompra: 2026, processo: '23035.003373.2025-05',
    objeto: 'Aquisição de materiais esportivos', uasgCodigo: '158366', campusNome: 'Campus Currais Novos', cidade: 'Currais Novos/RN',
  },
  fornecedor: {
    ni: '45264257000270', nome: 'ATEC & CIA', porte: 'ME', total: 9078,
    itens: [{ numeroItem: 1, descricao: 'Banco <regulável>', catmat: '628720', unidade: 'Unidade', quantidade: 6, valorUnitario: 1513, valorTotal: 9078 }],
  },
};

describe('docxParaHtml com a ata da AGU', () => {
  const html = docxParaHtml(gerarMinutaAtaDocx(MODELO, DADOS));
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const paragrafos = Array.from(doc.querySelectorAll('p')).map((p) => p.textContent ?? '');

  it('escreve a numeração das cláusulas que no Word vem do estilo', () => {
    expect(paragrafos.some((t) => /^1\. DO OBJETO/i.test(t))).toBe(true);
    expect(paragrafos.some((t) => t.startsWith('1.1. A presente Ata tem por objeto'))).toBe(true);
    const clausulas = paragrafos.map((t) => t.match(/^(\d+)\. /)?.[1]).filter(Boolean).map(Number);
    expect(clausulas).toEqual(clausulas.map((_, i) => i + 1));
    expect(paragrafos.some((t) => /^\d+\.\d+\.\d+\. /.test(t))).toBe(true);
  });

  it('mantém a tabela de itens, os dados do pregão e os campos a preencher', () => {
    const celulas = Array.from(doc.querySelectorAll('table')[0].querySelectorAll('td')).map((td) => td.textContent);
    expect(celulas).toContain('Banco <regulável> (CATMAT/CATSER 628720)');
    expect(celulas.some((t) => t?.includes('ATEC & CIA'))).toBe(true);
    expect(html).toContain('00029/2026');
    expect(html).toContain('[marca]');
    expect(html).not.toMatch(/<regul/);
  });
});
