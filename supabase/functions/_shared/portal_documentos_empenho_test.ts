import {
  extrairProcesso,
  filtrarDocumentosRelacionados,
  montarLinhaCache,
  parseDataPortal,
  parseValorPortal,
  tipoDocumento,
  valorNoEmpenho,
} from './portal_documentos_empenho.ts';

function assertEquals(actual: unknown, expected: unknown, message = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${message} esperado ${e}, recebido ${a}`);
}

Deno.test('converte valores e datas do Portal', () => {
  assertEquals(parseValorPortal('1.234,56'), 1234.56);
  assertEquals(parseValorPortal('-'), null);
  assertEquals(parseValorPortal('- 227,15'), -227.15);
  assertEquals(parseDataPortal('15/12/2026'), '2026-12-15');
  assertEquals(tipoDocumento('2026NS001905'), 'NS');
  assertEquals(tipoDocumento('2026OB000601'), 'OB');
});

Deno.test('extrai o processo do campo ou da observação', () => {
  assertEquals(extrairProcesso('23035.002436.2026-89', ''), { processo: '23035.002436.2026-89', digitos: '23035002436202689' });
  assertEquals(
    extrairProcesso('', 'APROPRIACAO ... EVENTO CIENTIFICO, PROCESSO 23035.003536.2026-22'),
    { processo: '23035.003536.2026-22', digitos: '23035003536202622' },
  );
  assertEquals(extrairProcesso('', 'PROCESSO:23035.002711/2026-64.'), { processo: '23035.002711/2026-64', digitos: '23035002711202664' });
  assertEquals(extrairProcesso('', 'SEM PROCESSO'), { processo: null, digitos: null });
});

Deno.test('mantém só liquidação e pagamento a partir da data', () => {
  const rows = filtrarDocumentosRelacionados([
    { data: '15/12/2026', fase: 'Liquidação', documentoResumido: '2026NS001905' },
    { data: '08/09/2026', fase: 'Pagamento', documentoResumido: '2026OB000601' },
    { data: '10/01/2026', fase: 'Empenho', documentoResumido: '2026NE000058' },
    { data: '20/08/2025', fase: 'Pagamento', documentoResumido: '2025OB000100' },
  ], '2026-01-01');
  assertEquals(rows.map((row) => row.documentoResumido), ['2026NS001905', '2026OB000601']);
});

Deno.test('valor no empenho usa liquidado para NS e pago para OB', () => {
  const impactados = [
    { empenhoResumido: '2026NE000058', valorLiquidado: '400,00', valorPago: '0,00', valorRestoPago: '0,00' },
    { empenhoResumido: '2026NE000009', valorLiquidado: '0,00', valorPago: '150,00', valorRestoPago: '0,00' },
  ];
  assertEquals(valorNoEmpenho(impactados, '2026NE000058', 'Liquidação'), 400);
  assertEquals(valorNoEmpenho(impactados, '2026NE000009', 'Pagamento'), 150);
  assertEquals(valorNoEmpenho(impactados, '2026NE000001', 'Pagamento'), null);
});

Deno.test('monta a linha do cache com observação e processo', () => {
  const linha = montarLinhaCache({
    ug: '158366',
    empenhoNumero: '2026NE000058',
    relacionado: { data: '15/12/2026', fase: 'Liquidação', documento: '158366264352026NS001905', documentoResumido: '2026NS001905', favorecido: 'LAUANE' },
    detalhe: {
      observacao: 'APROPRIACAO DE DESPESA ..., PROCESSO 23035.003536.2026-22',
      numeroProcesso: '',
      codigoFavorecido: '***.249.244-**',
      nomeFavorecido: 'LAUANE ANIELI FERNANDES DA SILVA',
      valor: '-',
    },
    impactados: [{ empenhoResumido: '2026NE000058', valorLiquidado: '400,00' }],
    agora: '2026-12-18T12:00:00Z',
  });
  assertEquals(linha.doc_tipo, 'NS');
  assertEquals(linha.valor, 400);
  assertEquals(linha.valor_documento, null);
  assertEquals(linha.processo_digitos, '23035003536202622');
  assertEquals(linha.favorecido_codigo, '***.249.244-**');
  assertEquals(linha.data_emissao, '2026-12-15');
});
