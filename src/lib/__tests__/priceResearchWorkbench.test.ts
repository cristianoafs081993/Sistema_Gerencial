import fs from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

import {
  analyzePriceResearchCompliance,
  type PriceResearchCandidate,
  type PriceResearchItem,
  type PriceResearchReportData,
} from '@/lib/priceResearch';
import {
  buildAtaVigenteCandidate,
  classifySourceInciso,
  detectOutlierLevel,
  detectQueryKind,
  EMPTY_INLINE_FILTERS,
  extractUniqueUnits,
  filterWorkbenchResults,
} from '@/components/price-research/priceResearchWorkbench';
import { extensionFixturePath } from '@/test/extensionFixtures';

function loadExtensionParser() {
  const code = fs.readFileSync(extensionFixturePath('price-research-parser.js'), 'utf8');
  const sandbox: Record<string, unknown> = { URL };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox);
  return sandbox.SiagesPriceResearchParser as {
    parseBrazilianPrice: (raw: unknown) => number | null;
    inferProviderFromUrl: (url: string) => { provider: string; displayLink: string };
    parseAmazonSearchHtml: (html: string, limit?: number) => Array<{
      provider: string;
      title: string;
      link: string;
      price: string;
      numericPrice: number;
    }>;
    parseMercadoLivreApiJson: (json: unknown, limit?: number) => Array<{
      provider: string;
      title: string;
      link: string;
      price: string;
      numericPrice: number;
    }>;
    parseGenericJsonLdOffers: (html: string, baseUrl: string, provider: string, limit?: number) => Array<{
      provider: string;
      title: string;
      link: string;
      price: string;
      numericPrice: number;
    }>;
    detectFreightFromText: (text: string, cep?: string) => {
      status: 'free' | 'captured' | 'pending';
      total: number | null;
      cep: string;
    };
  };
}

function makeCandidate(overrides: Partial<PriceResearchCandidate> = {}): PriceResearchCandidate {
  return {
    id: 'cand-1',
    sourceType: 'compras_gov_precos',
    sourceLabel: 'Base Local (RN)',
    sourceUrl: 'https://pncp.gov.br',
    purchaseId: '10877412000168-1-000012/2026',
    purchaseItemId: '1',
    purchaseDate: '2026-12-10',
    resultDate: '2026-12-12',
    supplierDocument: '11222333000181',
    supplierName: 'Fornecedor Exemplo',
    agencyCode: '158366',
    agencyName: 'IFRN - Currais Novos',
    state: 'RN',
    municipality: 'Currais Novos',
    description: 'Cadeira giratória ergonômica NR-17',
    detailedDescription: null,
    brand: 'Flexform',
    quantity: 20,
    originalUnitPrice: 500,
    comparableUnitPrice: 500,
    originalUnitLabel: 'UN',
    unitCompatible: true,
    aiScore: 95,
    aiReason: 'Busca determinística na base local',
    selected: true,
    exclusionReason: '',
    rawData: {},
    ...overrides,
  };
}

describe('priceResearchWorkbench helpers e conformidade sem CATMAT obrigatório', () => {
  it('identifica automaticamente busca textual versus código CATMAT/CATSER', () => {
    expect(detectQueryKind('456789')).toEqual({
      isCatalogCode: true,
      cleanCode: '456789',
      cleanText: '',
    });
    expect(detectQueryKind('cadeira giratória NR-17')).toEqual({
      isCatalogCode: false,
      cleanCode: '',
      cleanText: 'cadeira giratória NR-17',
    });
  });

  it('não gera erro bloqueante quando item foi pesquisado por texto sem CATMAT', () => {
    const item: PriceResearchItem = {
      localId: 'item-1',
      itemNumber: '1',
      description: 'Cadeira giratória escritório',
      catalogType: 'material',
      catalogCode: '',
      quantity: 10,
      unit: 'UN',
      targetCapacity: null,
      targetMeasureUnit: null,
      referenceUnitCost: null,
      searchStatus: 'success',
      candidates: [
        makeCandidate({ id: 'c1', comparableUnitPrice: 480, originalUnitPrice: 480 }),
        makeCandidate({ id: 'c2', comparableUnitPrice: 500, originalUnitPrice: 500 }),
        makeCandidate({ id: 'c3', comparableUnitPrice: 520, originalUnitPrice: 520 }),
      ],
    };

    const report: PriceResearchReportData = {
      title: 'Cadeira giratória',
      processNumber: '23035.000123.2026-11',
      objectDescription: 'Aquisição de cadeiras giratórias',
      responsibleName: 'Servidor Teste',
      researchDate: '2027-01-01',
      method: 'median',
      methodologyJustification: 'Mediana adotada conforme IN SEGES 65/2021.',
      notes: '',
      sourceFile: '',
      items: [item],
    };

    const findings = analyzePriceResearchCompliance(report);
    expect(findings.filter((f) => f.severity === 'error')).toHaveLength(0);
    expect(findings.some((f) => f.severity === 'info' && f.message.includes('CATMAT/CATSER não informado'))).toBe(true);
  });

  it('filtra vitrine por UF, unidade, faixa de preço e classifica incisos + Ata IFRN', () => {
    const c1 = makeCandidate({ id: '1', state: 'RN', originalUnitLabel: 'UN', comparableUnitPrice: 450 });
    const c2 = makeCandidate({ id: '2', state: 'PB', originalUnitLabel: 'CX', comparableUnitPrice: 900 });
    const ataCand = buildAtaVigenteCandidate({
      ataKey: '158366-0001/2026',
      numeroAta: '0001/2026',
      numeroCompra: '90001',
      anoCompra: 2026,
      unidadeGerenciadoraCodigo: '158366',
      unidadeGerenciadoraNome: 'IFRN Currais Novos',
      dataVigenciaInicial: '2026-11-01',
      dataVigenciaFinal: '2027-11-01',
      objeto: 'Aquisição de mobiliário',
      numeroItem: '4',
      codigoItem: '456789',
      descricaoItem: 'Cadeira giratória',
      fornecedorNome: 'Mobiliário Potiguar',
      fornecedorNi: '12345678000199',
      quantidadeHomologada: 50,
      valorUnitario: 470,
    });

    expect(classifySourceInciso(c1).inciso).toBe('I');
    expect(classifySourceInciso(ataCand).inciso).toBe('II');
    expect(classifySourceInciso(makeCandidate({ sourceType: 'amazon', sourceLabel: 'Amazon' })).inciso).toBe('III');
    expect(classifySourceInciso(makeCandidate({ sourceType: 'custom' })).inciso).toBe('IV');

    expect(extractUniqueUnits([c1, c2]).map((u) => u.unit)).toEqual(['UN', 'CX']);
    expect(
      filterWorkbenchResults([c1, c2], {
        ...EMPTY_INLINE_FILTERS,
        uf: 'RN',
        unit: 'UN',
        priceMax: '500',
      }).map((c) => c.id),
    ).toEqual(['1']);

    expect(detectOutlierLevel(700, 500)).toBe('high');
    expect(detectOutlierLevel(300, 500)).toBe('low');
    expect(detectOutlierLevel(520, 500)).toBe('normal');
  });
});

describe('extensão SIAGES: price-research-parser.js', () => {
  it('extrai ofertas de Amazon, Mercado Livre, JSON-LD e detecta frete', () => {
    const parser = loadExtensionParser();

    expect(parser.parseBrazilianPrice('R$ 1.299,90')).toBe(1299.9);
    expect(parser.inferProviderFromUrl('https://www.kalunga.com.br/prod/papel-a4')).toEqual({
      provider: 'kalunga',
      displayLink: 'kalunga.com.br',
    });

    const amazonHtml = `
      <div data-component-type="s-search-result" data-asin="B0TEST1234">
        <h2><a href="/Cadeira-Ergonomica/dp/B0TEST1234?ref=sr"><span>Cadeira Giratória Escritório NR-17</span></a></h2>
        <span class="a-price-whole">589</span><span class="a-price-fraction">90</span>
        <img class="s-image" src="https://m.media-amazon.com/images/I/test.jpg" />
      </div>
    `;
    const amazonOffers = parser.parseAmazonSearchHtml(amazonHtml, 5);
    expect(amazonOffers).toHaveLength(1);
    expect(amazonOffers[0]).toMatchObject({
      provider: 'amazon',
      title: 'Cadeira Giratória Escritório NR-17',
      numericPrice: 589.9,
      link: 'https://www.amazon.com.br/Cadeira-Ergonomica/dp/B0TEST1234',
    });

    const mlOffers = parser.parseMercadoLivreApiJson({
      results: [
        {
          title: 'Papel Sulfite A4 Report 500 Folhas',
          price: 27.5,
          permalink: 'https://produto.mercadolivre.com.br/MLB-123456',
          shipping: { free_shipping: true },
        },
      ],
    });
    expect(mlOffers).toHaveLength(1);
    expect(mlOffers[0].numericPrice).toBe(27.5);

    const jsonLdHtml = `
      <script type="application/ld+json">
        {"@type":"Product","name":"Resma Papel A4 Chamex","offers":{"price":"29.90","url":"/prod/chamex-a4"}}
      </script>
    `;
    const kalungaOffers = parser.parseGenericJsonLdOffers(jsonLdHtml, 'https://www.kalunga.com.br/busca', 'kalunga', 5);
    expect(kalungaOffers).toHaveLength(1);
    expect(kalungaOffers[0]).toMatchObject({
      provider: 'kalunga',
      title: 'Resma Papel A4 Chamex',
      numericPrice: 29.9,
      link: 'https://www.kalunga.com.br/prod/chamex-a4',
    });

    expect(parser.detectFreightFromText('Entrega grátis para 59380-000', '59380-000').status).toBe('free');
    expect(parser.detectFreightFromText('Frete expresso: R$ 42,50', '59380-000')).toMatchObject({
      status: 'captured',
      total: 42.5,
    });
  });
});
