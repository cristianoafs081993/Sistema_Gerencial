import { readFileSync } from 'node:fs';
import path from 'node:path';

import * as CFB from 'cfb';
import { describe, expect, it } from 'vitest';

import {
  agruparItensPorFornecedor,
  empacotarMinutasZip,
  extrairCatmatPorItem,
  formatProcessoSei,
  gerarMinutaAtaDocx,
  mapCadastroBrasilApi,
  nomeArquivoMinuta,
  sugerirNumerosAta,
  type MinutaAtaItemFonte,
} from '@/lib/ataRegistroPrecosMinuta';

const MODELO = new Uint8Array(readFileSync(path.resolve(__dirname, '../../../public/modelos/modelo-ata-registro-precos-agu-nov25.docx')));

function lerEntrada(bytes: Uint8Array, caminho: string) {
  const cfb = CFB.read(bytes, { type: 'array' });
  const completo = cfb.FullPaths.find((p) => p.replace(/^Root Entry\//, '') === caminho);
  if (!completo) return null;
  const c = CFB.find(cfb, completo)?.content;
  return new TextDecoder('utf-8').decode(c instanceof Uint8Array ? c : Uint8Array.from(c ?? []));
}

function textoDocumento(bytes: Uint8Array) {
  const xml = lerEntrada(bytes, 'word/document.xml') ?? '';
  return Array.from(xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)).map((m) => m[1]).join('');
}

function resultado(ni: string, nome: string, q: number, vu: number) {
  return { fornecedorNi: ni, fornecedorNome: nome, porteFornecedor: 'ME', quantidadeHomologada: q, valorUnitarioHomologado: vu, valorTotalHomologado: Math.round(q * vu * 100) / 100 };
}

// Pregão SRP 29/2026 do Campus Currais Novos (dados reais, resumidos)
const ITENS: MinutaAtaItemFonte[] = [
  { numeroItem: 1, descricao: 'Banco regulável', unidadeMedida: 'Unidade', quantidade: 6, resultados: [resultado('45264257000270', 'ATEC - ASSISTENCIA TECNICA', 6, 1513)] },
  { numeroItem: 2, descricao: 'Barra H', unidadeMedida: 'Unidade', quantidade: 6, resultados: [resultado('45264257000270', 'ATEC - ASSISTENCIA TECNICA', 6, 394.19)] },
  { numeroItem: 3, descricao: 'Power bag', unidadeMedida: 'Unidade', quantidade: 9, resultados: [resultado('52369074000101', 'ANTONIA DINAIR LIMA E SILVA', 9, 245)] },
  { numeroItem: 6, descricao: 'Bola handebol feminina', unidadeMedida: 'Unidade', quantidade: 130, resultados: [resultado('65781697000120', '65.781.697 TALES ANTONIO TROMBETTA', 130, 301.4)] },
  { numeroItem: 8, descricao: 'Item fracassado', unidadeMedida: 'Unidade', quantidade: 1, resultados: [] },
];

const PREGAO = {
  numeroControlePncp: '10877412000168-1-000339/2026',
  numeroCompra: '29',
  anoCompra: 2026,
  processo: '23035.003373.2025-05',
  objeto: 'Aquisição de materiais permanentes e consumo para uso em atividades e práticas esportivas, conforme condições e exigências estabelecidas no termo de referência',
  uasgCodigo: '158366',
  campusNome: 'Campus Currais Novos',
  cidade: 'Currais Novos/RN',
};

describe('ataRegistroPrecosMinuta', () => {
  it('agrupa os itens pelo vencedor e ignora itens sem resultado', () => {
    const grupos = agruparItensPorFornecedor(ITENS, { 1: '628720' });
    expect(grupos.map((g) => [g.ni, g.itens.map((i) => i.numeroItem), g.total])).toEqual([
      ['45264257000270', [1, 2], 11443.14],
      ['52369074000101', [3], 2205],
      ['65781697000120', [6], 39182],
    ]);
    expect(grupos[0].itens[0].catmat).toBe('628720');
  });

  it('sugere o próximo número de ata da UASG no ano', () => {
    expect(sugerirNumerosAta(['00001/2026', '00002/2026', '00009/2025'], 2026, 3)).toEqual(['00003/2026', '00004/2026', '00005/2026']);
    expect(sugerirNumerosAta([], 2027, 1)).toEqual(['00001/2027']);
  });

  it('lê o CATMAT do payload PNCP e formata o processo SEI', () => {
    expect(extrairCatmatPorItem({ itens: [{ numeroItem: 1, catalogoCodigoItem: '628720' }, { numeroItem: 2, catalogoCodigoItem: null }] })).toEqual({ 1: '628720', 2: null });
    expect(formatProcessoSei('23035003031202404')).toBe('23035.003031/2024-04');
  });

  it('preenche o modelo AGU sem perder a redação e retira comentários e alternativas', () => {
    const [fornecedor] = agruparItensPorFornecedor(ITENS);
    const dados = { pregao: PREGAO, fornecedor, numeroAta: '00003/2026' };
    const bytes = gerarMinutaAtaDocx(MODELO, dados);
    const texto = textoDocumento(bytes);

    expect(texto).toContain('Ata de Registro de Preços nº 00003/2026');
    expect(texto).toContain('CAMPUS CURRAIS NOVOS');
    expect(texto).toContain('registro de preços para a eventual aquisição de materiais permanentes e consumo para uso em atividades e práticas esportivas, especificado(s) no(s) item(ns) 1, 2 do Termo');
    expect(texto).toContain('CNPJ 45.264.257/0002-70');
    expect(texto).toContain('R$ 11.443,14');
    // redação AGU preservada
    expect(texto).toContain('É vedado efetuar acréscimos nos quantitativos fixados na ata de registro de preços.');
    expect(texto).toContain('CANCELAMENTO DO REGISTRO DO LICITANTE VENCEDOR');
    // alternativas e marcas do modelo resolvidas
    expect(texto).not.toContain('MODELO DE ATA');
    expect(texto).not.toContain('Não será admitida a adesão');
    expect(texto).not.toContain('[edital] OU [aviso de contratação direta]');
    expect(texto).not.toContain('ÓRGÃO OU ENTIDADE PÚBLICA');

    const xml = lerEntrada(bytes, 'word/document.xml') ?? '';
    expect(xml).not.toContain('commentReference');
    expect(xml).not.toContain('w:val="FF0000"');
    expect(lerEntrada(bytes, 'word/comments.xml')).toBeNull();
    expect(lerEntrada(bytes, '[Content_Types].xml')).not.toContain('comments');
    expect(lerEntrada(bytes, 'word/_rels/document.xml.rels')).not.toContain('comments');
    expect(lerEntrada(bytes, 'word/footer1.xml')).not.toContain('Câmara Nacional');

    expect(nomeArquivoMinuta(dados)).toBe('Minuta_ARP_00003-2026_Pregao_00029-2026_ATEC.docx');
  });

  it('qualifica o campus com CNPJ e endereço do cadastro dos campi', () => {
    const [fornecedor] = agruparItensPorFornecedor(ITENS);
    const sem = textoDocumento(gerarMinutaAtaDocx(MODELO, { pregao: PREGAO, fornecedor, numeroAta: '00003/2026' }));
    expect(sem).toContain('[CNPJ da filial do campus]');
    const com = textoDocumento(gerarMinutaAtaDocx(MODELO, {
      pregao: { ...PREGAO, campusCnpj: '10877412001130', campusEndereco: 'RUA MANOEL LOPES FILHO, nº 773, Currais Novos/RN, CEP 59380-000' },
      fornecedor,
      numeroAta: '00003/2026',
    }));
    expect(com).toContain('com sede no(a) RUA MANOEL LOPES FILHO, nº 773, Currais Novos/RN, CEP 59380-000');
    expect(com).toContain('inscrito(a) no CNPJ sob o nº 10.877.412/0011-30');
    expect(com).not.toContain('[CNPJ da filial do campus]');
  });

  it('usa quem assina pelo campus e a redação nov/2026 (CPF descaracterizado e vigência)', () => {
    const [fornecedor] = agruparItensPorFornecedor(ITENS);
    const sem = textoDocumento(gerarMinutaAtaDocx(MODELO, { pregao: PREGAO, fornecedor, numeroAta: '00003/2026' }));
    expect(sem).toContain('neste ato representado(a) pelo(a) [cargo e nome, ex.: Diretor(a)-Geral], nomeado(a) pela Portaria nº [nº], de [data], publicada no DOU de [data], inscrito no CPF sob o n.º [CPF com dígitos ocultos, ex.: XXX.456.789-XX]');
    expect(sem).not.toContain('Matrícula');
    expect(sem).toContain('A vigência da Ata de Registro de Preços será de 1 (um) ano');
    expect(sem).toContain('desde que formalizada na vigência inicial da ata, por meio de termo aditivo, e comprovada a vantajosidade do preço registrado.');
    expect(sem).not.toContain('A validade da Ata de Registro de Preços');
    expect(sem).toContain('[nome do(a) Diretor(a)-Geral] — representante legal do órgão gerenciador');

    const com = textoDocumento(gerarMinutaAtaDocx(MODELO, {
      pregao: {
        ...PREGAO,
        signatario: {
          nome: 'Maria da Silva',
          cargo: 'Diretora-Geral do Campus Currais Novos',
          portaria: 'Portaria nº 1.234/2024-RE/IFRN, de 1º de março de 2024, publicada no DOU de 5 de março de 2024',
          cpf: 'XXX.456.789-XX',
        },
      },
      fornecedor,
      numeroAta: '00003/2026',
    }));
    expect(com).toContain('neste ato representado(a) pelo(a) Diretora-Geral do Campus Currais Novos, Maria da Silva, nomeado(a) pela Portaria nº 1.234/2024-RE/IFRN, de 1º de março de 2024, publicada no DOU de 5 de março de 2024, inscrito no CPF sob o n.º XXX.456.789-XX');
    expect(com).toContain('Maria da Silva — representante legal do órgão gerenciador');
    expect(com).not.toContain('[cargo e nome');
  });

  it('qualifica o fornecedor com os dados da Receita (BrasilAPI) e sugere o representante pelo QSA', () => {
    const cadastro = mapCadastroBrasilApi({
      descricao_tipo_de_logradouro: 'RUA',
      logradouro: 'DAS FLORES',
      numero: '120',
      complemento: 'SALA 2',
      bairro: 'CENTRO',
      municipio: 'NATAL',
      uf: 'RN',
      cep: '59010000',
      ddd_telefone_1: '8432221111',
      ddd_telefone_2: '',
      email: 'Contato@Empresa.com.br',
      descricao_situacao_cadastral: 'ATIVA',
      qsa: [
        { nome_socio: 'JOAO SOCIO', qualificacao_socio: 'Sócio' },
        { nome_socio: 'MARIA GESTORA', qualificacao_socio: 'Sócio-Administrador' },
      ],
    });
    expect(cadastro).toEqual({
      endereco: 'RUA DAS FLORES, nº 120, SALA 2, CENTRO, NATAL/RN, CEP 59010-000',
      telefone: '(84) 3222-1111',
      email: 'contato@empresa.com.br',
      representante: 'MARIA GESTORA — Sócio-Administrador',
      situacaoCadastral: 'ATIVA',
    });
    expect(mapCadastroBrasilApi({ qsa: [] })?.representante).toBeNull();

    const [fornecedor] = agruparItensPorFornecedor(ITENS);
    fornecedor.cadastro = cadastro;
    const texto = textoDocumento(gerarMinutaAtaDocx(MODELO, { pregao: PREGAO, fornecedor, numeroAta: '00003/2026' }));
    expect(texto).toContain('Endereço: RUA DAS FLORES, nº 120');
    expect(texto).toContain('Contatos: contato@empresa.com.br / (84) 3222-1111');
    expect(texto).toContain('Representante: MARIA GESTORA — Sócio-Administrador [conferir no SICAF/procuração e informar CPF com dígitos ocultos]');
    expect(texto).toContain('MARIA GESTORA [confirmar quem assina] — ATEC');
    expect(texto).not.toContain('[SICAF]');
  });

  it('empacota várias minutas num zip', () => {
    const zip = empacotarMinutasZip([{ nome: 'a.docx', bytes: new Uint8Array([1, 2]) }, { nome: 'b.docx', bytes: new Uint8Array([3]) }]);
    const nomes = CFB.read(zip, { type: 'array' }).FullPaths.map((p) => p.replace(/^Root Entry\//, '')).filter((p) => p.endsWith('.docx'));
    expect(nomes.sort()).toEqual(['a.docx', 'b.docx']);
  });
});
