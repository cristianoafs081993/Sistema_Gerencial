import * as CFB from 'cfb';
import { describe, expect, it } from 'vitest';

import { renderMinutaContrato } from '@/lib/minutaContrato';
import { documentoXmlDaMinuta, minutaContratoDocx } from '@/lib/minutaContratoDocx';
import { MINUTA_CONTRATO_AGU_TEXTOS } from '@/lib/minutaContratoModelosAgu';

const ler = (bytes: Uint8Array, caminho: string) => {
  const zip = CFB.read(bytes, { type: 'array' });
  const i = zip.FullPaths.findIndex((p) => p.endsWith(`/${caminho}`));
  const conteudo = i >= 0 ? zip.FileIndex[i].content : null;
  return conteudo ? new TextDecoder().decode(conteudo as Uint8Array) : null;
};

describe('minuta de contrato em .docx', () => {
  it('monta um pacote Word com documento, estilos e tipos', () => {
    const bytes = minutaContratoDocx('Minuta', '<p>Oi</p>');
    expect(bytes[0]).toBe(0x50); // "PK": arquivo zip
    expect(bytes[1]).toBe(0x4b);
    for (const parte of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/_rels/document.xml.rels', 'docProps/core.xml']) {
      expect(ler(bytes, parte)).not.toBeNull();
    }
    expect(ler(bytes, '[Content_Types].xml')).toContain('wordprocessingml.document.main+xml');
  });

  it('converte alinhamento, negrito, itálico, quebras e campos a preencher', () => {
    const xml = documentoXmlDaMinuta(
      '<p style="text-align:center"><b>TÍTULO &amp; CIA</b></p><p style="text-align:justify">1.1. Texto <i>opcional</i> com [CNPJ do campus].<br>Linha 2</p>',
    );
    expect(xml).toContain('<w:jc w:val="center"/>');
    expect(xml).toContain('<w:b/><w:bCs/></w:rPr><w:t xml:space="preserve">TÍTULO &amp; CIA</w:t>');
    expect(xml).toContain('<w:jc w:val="both"/>');
    expect(xml).toContain('<w:i/><w:iCs/></w:rPr><w:t xml:space="preserve">opcional</w:t>');
    expect(xml).toContain('<w:highlight w:val="yellow"/></w:rPr><w:t xml:space="preserve">[CNPJ do campus]</w:t>');
    expect(xml).toContain('<w:r><w:br/></w:r>');
    // XML bem formado.
    expect(new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('parsererror')).toHaveLength(0);
  });

  it('leva a tabela de itens com bordas e a minuta da AGU inteira sem quebrar o XML', () => {
    const html = renderMinutaContrato(MINUTA_CONTRATO_AGU_TEXTOS['agu-compras'], { contratada: 'EMPRESA <TESTE> LTDA' }, [
      { numeroItem: 1, descricao: 'Papel A4', catmat: '461777', unidade: 'Resma', quantidade: 10, valorUnitario: 25.5, valorTotal: 255 },
    ] as never, { natureza: 'escopo', preco: 'total', garantia: 'sem', sob_demanda: 'nao' });
    const xml = documentoXmlDaMinuta(html);
    expect(xml).toContain('<w:tbl>');
    expect(xml).toContain('<w:gridSpan w:val="6"/>');
    expect(xml).toContain('Papel A4');
    expect(xml).toContain('EMPRESA &lt;TESTE&gt; LTDA');
    expect(new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('parsererror')).toHaveLength(0);
  });
});
