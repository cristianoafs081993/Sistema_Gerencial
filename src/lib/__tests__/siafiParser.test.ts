import { parseSiafiCsv, syncSiafiDataToDb, type SiafiEmpenhoData } from '@/lib/siafi-parser';
import { supabase } from '@/lib/supabase';
import { createEmpenhosTableMock } from './helpers/empenhosTableMock';

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
}));

const siafiCsvVigente = [
  '"NE CCor","NE CCor - Num. Processo","NE CCor - Data Emissao","UG Responsavel","Fonte Recursos Detalhada","PTRES","PI Codigo PI","PI Nome","Natureza Despesa","NE CCor - Favorecido Numero","NE CCor - Favorecido Nome","NE CCor - Descricao","DESPESAS EMPENHADAS (CONTROLE EMPENHO)","DESPESAS EMPENHADAS A LIQUIDAR (CONTROLE EMP)","DESPESAS LIQUIDADAS (CONTROLE EMPENHO)","DESPESAS LIQUIDADAS A PAGAR(CONTROLE EMPENHO)","DESPESAS PAGAS (CONTROLE EMPENHO)","RESTOS A PAGAR NAO PROCESSADOS REINSCRITOS","RESTOS A PAGAR INSCRITOS (PROC E N PROC)","RESTOS A PAGAR PAGOS (PROC E N PROC)","RESTOS A PAGAR A PAGAR (PROC E N PROC)"',
  '"158366264352024NE000010","23035.000105.2024-42","10/01/2024","151606","1000000000","231796","L20RLP99CIN","DICI-COMUNIC E EVENTOS OUTRAS DESPESAS","339039","33083309000141","VITA SERVICOS DE CERIMONIAL E EVENTOS LTDA","RAP antigo","","","","","","3.570,00","3.570,00","","3.570,00"',
  '"158366264352026NE000003","23035.000003.2026-11","12/01/2026","151606","1000000000","231796","L20RLP99ADN","PROAD-GESTAO ADMINISTRATIVA","339039","11111111000111","Fornecedor A","Empenho existente","6.095,00","4.345,41","1.749,59","0,00","1.749,59","","","",""',
  '"158366264352026NE000017","23035.000017.2026-11","03/02/2026","151606","1000000000","231796","L20RLP99IEN","DIENG-CONTRATOS CONTINUADOS-INFRAESTRUTURA","339039","22222222000122","Fornecedor B","Empenho pago","105.812,82","88.177,35","17.635,47","3.606,45","14.029,02","","","",""',
  '"158366264352026NE000024","23035.000024.2026-11","2026-03-15","151606","1000000000","231796","L20RLP99ADN","PROAD-GESTAO ADMINISTRATIVA","339039","33333333000133","Fornecedor C","Empenho novo","3.217,50","3.217,50","0,00","0,00","0,00","","","",""',
].join('\n');

describe('siafi-parser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('parseia o layout vigente do CSV SIAFI usado no upload manual', async () => {
    const file = new File([siafiCsvVigente], 'Empenhos (3).csv', { type: 'text/csv' });

    const parsed = await parseSiafiCsv(file);
    const exercicioRows = parsed.filter((row) => !row.isRap);

    expect(exercicioRows).toHaveLength(3);
    expect(exercicioRows.reduce((total, row) => total + row.valorLiquidadoOficial, 0)).toBeCloseTo(19385.06);
    expect(exercicioRows.reduce((total, row) => total + row.valorPagoOficial, 0)).toBeCloseTo(15778.61);
    expect(parsed.find((row) => row.numeroResumido === '2026NE000017')).toMatchObject({
      dataEmpenho: '2026-02-03',
      valorPagoOficial: 14029.02,
    });
    expect(parsed.find((row) => row.numeroResumido === '2024NE000010')).toMatchObject({
      isRap: true,
      dataEmpenho: '2024-01-10',
      rapInscrito: 3570,
      rapPago: 0,
      rapAPagar: 3570,
    });
  });

  it('atualiza empenhos existentes e cria empenho corrente ausente no reprocessamento SIAFI', async () => {
    const { from, updates, inserts } = createEmpenhosTableMock([
      { id: 'existing-current', campus_uasg: '158366', numero: '2026NE000003', tipo: 'exercicio' },
    ]);
    vi.mocked(supabase.from).mockImplementation(from as never);

    const data: SiafiEmpenhoData[] = [
      {
        numeroCompleto: '158366264352026NE000003',
        numeroResumido: '2026NE000003',
        processo: '23035.000003.2026-11',
        favorecidoNome: 'Fornecedor A',
        favorecidoDocumento: '11.111.111/0001-11',
        descricao: 'Empenho existente',
        naturezaDespesa: '339039',
        planoInterno: 'L20RLP99ADN',
        ptres: '231796',
        isRap: false,
        dataEmpenho: '2026-01-12',
        valorEmpenhado: 6095,
        valorLiquidadoOficial: 1749.59,
        valorPagoOficial: 1749.59,
        valorLiquidadoAPagar: 0,
        rapInscrito: 0,
        rapALiquidar: 0,
        rapLiquidado: 0,
        rapPago: 0,
        rapAPagar: 0,
      },
      {
        numeroCompleto: '158366264352026NE000024',
        numeroResumido: '2026NE000024',
        processo: '23035.000024.2026-11',
        favorecidoNome: 'Fornecedor C',
        favorecidoDocumento: '33.333.333/0001-33',
        descricao: 'Empenho novo',
        naturezaDespesa: '339039',
        planoInterno: 'L20RLP99ADN',
        ptres: '231796',
        isRap: false,
        dataEmpenho: '2026-03-15',
        valorEmpenhado: 3217.5,
        valorLiquidadoOficial: 0,
        valorPagoOficial: 0,
        valorLiquidadoAPagar: 0,
        rapInscrito: 0,
        rapALiquidar: 0,
        rapLiquidado: 0,
        rapPago: 0,
        rapAPagar: 0,
      },
    ];

    const result = await syncSiafiDataToDb(data);

    expect(result).toMatchObject({ atualizados: 1, criados: 1, erros: 0 });
    expect(result.ignoradas.total).toBe(0);
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({
      id: 'existing-current',
      payload: {
        valor: 6095,
        data_empenho: '2026-01-12',
        valor_liquidado: 1749.59,
        valor_liquidado_oficial: 1749.59,
        valor_pago_oficial: 1749.59,
      },
    });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({
      campus_uasg: '158366',
      numero: '2026NE000024',
      tipo: 'exercicio',
      valor: 3217.5,
      data_empenho: '2026-03-15',
      valor_liquidado: 0,
      valor_liquidado_oficial: 0,
      valor_pago_oficial: 0,
    });
  });

  describe('roteamento por UG (CSV com NEs de varias UGs)', () => {
    const buildRow = (numeroCompleto: string, valorEmpenhado: number): SiafiEmpenhoData => ({
      numeroCompleto,
      numeroResumido: numeroCompleto.match(/(\d{4}NE\d+)/)![1],
      processo: '',
      favorecidoNome: '',
      favorecidoDocumento: '',
      descricao: 'NE',
      naturezaDespesa: '339039',
      planoInterno: 'PI',
      ptres: '229513',
      isRap: false,
      valorEmpenhado,
      valorLiquidadoOficial: 0,
      valorPagoOficial: 0,
      valorLiquidadoAPagar: 0,
      rapInscrito: 0,
      rapALiquidar: 0,
      rapLiquidado: 0,
      rapPago: 0,
      rapAPagar: 0,
    });

    // Mesmo numero resumido (2026NE000126) em duas UGs: uma é do campus, a outra é de outro campus.
    const csv = [
      buildRow('158366264352026NE000126', 100),
      buildRow('158365264352026NE000126', 2511903.04),
      buildRow('152711264352026NE000001', 50),
    ];

    it('superadmin grava cada NE no campus da sua UG e nunca altera a NE homonima de outro campus', async () => {
      const { from, updates, inserts } = createEmpenhosTableMock([
        { id: 'campus-ne126', campus_uasg: '158366', numero: '2026NE000126', tipo: 'exercicio' },
      ]);
      vi.mocked(supabase.from).mockImplementation(from as never);

      const result = await syncSiafiDataToDb(csv, undefined, { campusUasg: '158366', todasAsUgs: true });

      expect(result).toMatchObject({ atualizados: 1, criados: 2, erros: 0 });
      expect(updates).toHaveLength(1);
      expect(updates[0]).toMatchObject({ id: 'campus-ne126', campus_uasg: '158366', payload: { valor: 100 } });
      expect(inserts.map((row) => [row.campus_uasg, row.numero, row.valor]).sort()).toEqual([
        ['152711', '2026NE000001', 50],
        ['158365', '2026NE000126', 2511903.04],
      ]);
    });

    it('sem superadmin importa so a UG do campus e informa as linhas ignoradas', async () => {
      const { from, updates, inserts } = createEmpenhosTableMock([
        { id: 'campus-ne126', campus_uasg: '158366', numero: '2026NE000126', tipo: 'exercicio' },
      ]);
      vi.mocked(supabase.from).mockImplementation(from as never);

      const result = await syncSiafiDataToDb(csv, undefined, { campusUasg: '158366' });

      expect(result).toMatchObject({ atualizados: 1, criados: 0, erros: 0 });
      expect(result.ignoradas).toMatchObject({ total: 2, semPermissao: 2, porUg: { '158365': 1, '152711': 1 } });
      expect(updates).toHaveLength(1);
      expect(updates[0].payload).toMatchObject({ valor: 100 });
      expect(inserts).toHaveLength(0);
    });
  });
  describe('gravacao em lote', () => {
    const ne = (numeroCompleto: string, extra: Partial<SiafiEmpenhoData> = {}): SiafiEmpenhoData => ({
      numeroCompleto,
      numeroResumido: numeroCompleto.match(/(\d{4}NE\d+)/)![1],
      processo: '',
      favorecidoNome: '',
      favorecidoDocumento: '',
      descricao: 'NE',
      naturezaDespesa: '339039',
      planoInterno: 'PI',
      ptres: '229513',
      isRap: false,
      valorEmpenhado: 100,
      valorLiquidadoOficial: 0,
      valorPagoOficial: 0,
      valorLiquidadoAPagar: 0,
      rapInscrito: 0,
      rapALiquidar: 0,
      rapLiquidado: 0,
      rapPago: 0,
      rapAPagar: 0,
      ...extra,
    });

    const existente = (id: string, numero: string, extra: Record<string, unknown> = {}) => ({
      id,
      campus_uasg: '158366',
      numero,
      tipo: 'exercicio',
      status: 'pendente',
      descricao: 'antiga',
      data_empenho: '2026-01-01',
      dimensao: 'DIM',
      componente_funcional: 'CF',
      origem_recurso: 'OR',
      natureza_despesa: 'ND',
      processo: 'P',
      favorecido_nome: 'F',
      favorecido_documento: 'D',
      plano_interno: 'PI0',
      ...extra,
    });

    const numeroNe = (i: number) => `2026NE${String(i).padStart(6, '0')}`;

    it('grava 700 NEs em 3 upserts e 2 inserts, sem um PATCH por NE, preservando colunas que o CSV nao traz', async () => {
      const tabela = createEmpenhosTableMock(Array.from({ length: 450 }, (_, i) => existente(`e${i}`, numeroNe(i))));
      vi.mocked(supabase.from).mockImplementation(tabela.from as never);
      const progresso: number[] = [];

      const data = Array.from({ length: 700 }, (_, i) =>
        ne(`15836626435${numeroNe(i)}`, { valorEmpenhado: i, descricao: i % 2 ? 'nova desc' : '' }),
      );
      const result = await syncSiafiDataToDb(data, (feitos) => progresso.push(feitos), { campusUasg: '158366' });

      expect(result).toMatchObject({ atualizados: 450, criados: 250, erros: 0 });
      expect(tabela.chamadas).toEqual({ select: 4, upsert: 3, insert: 2, update: 0 });
      expect(progresso[progresso.length - 1]).toBe(700);
      expect(tabela.rows.find((row) => row.id === 'e0')).toMatchObject({
        descricao: 'antiga',
        dimensao: 'DIM',
        componente_funcional: 'CF',
        processo: 'P',
        origem_recurso: '229513',
        valor: 0,
      });
      expect(tabela.rows.find((row) => row.id === 'e1')).toMatchObject({ descricao: 'nova desc', valor: 1 });
    });

    it('quando o lote falha, refaz uma a uma e conta como erro so a NE com problema', async () => {
      const tabela = createEmpenhosTableMock(
        [existente('a', numeroNe(1)), existente('b', numeroNe(2))],
        { falharUpsert: true, falharInsertEmLote: true, numerosComErro: [numeroNe(2), numeroNe(4)] },
      );
      vi.mocked(supabase.from).mockImplementation(tabela.from as never);

      const result = await syncSiafiDataToDb(
        [1, 2, 3, 4].map((i) => ne(`15836626435${numeroNe(i)}`)),
        undefined,
        { campusUasg: '158366' },
      );

      expect(result).toMatchObject({ atualizados: 1, criados: 1, erros: 2 });
      expect(tabela.chamadas).toMatchObject({ upsert: 1, update: 2, insert: 3 });
    });

    it('NE repetida (numero resumido e numero com UG) e gravada depois do lote, sem conflito no upsert', async () => {
      const tabela = createEmpenhosTableMock([]);
      vi.mocked(supabase.from).mockImplementation(tabela.from as never);

      const result = await syncSiafiDataToDb(
        [ne('2026NE000009', { valorEmpenhado: 5 }), ne('158366264352026NE000009', { valorEmpenhado: 7 })],
        undefined,
        { campusUasg: '158366' },
      );

      expect(result).toMatchObject({ atualizados: 1, criados: 1, erros: 0 });
      expect(tabela.rows).toHaveLength(1);
      expect(tabela.rows[0].valor).toBe(7);
    });
  });
});
