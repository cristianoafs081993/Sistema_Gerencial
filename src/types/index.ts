import { normalizeFunctionalComponentName } from '@/utils/functionalComponentLabels';

export type TipoAtividade = 'campus' | 'sistemico' | 'emendas-parlamentares';

export interface Atividade {
  id: string;
  campusUasg?: string;
  suapUnitCode?: string;
  suapPlanId?: number;
  suapActivityId?: string;
  dimensao: string;
  dimensaoId?: string;
  componenteFuncional: string;
  componenteFuncionalId?: string;
  processo?: string;
  tipoAtividade: TipoAtividade;
  atividade: string;
  descricao: string;
  valorTotal: number;
  /** Saldo oficial do Plano 8 do SUAP, quando a atividade veio da sincronização. */
  saldoDisponivel?: number;
  origemRecurso: string;
  origemRecursoId?: string;
  naturezaDespesa: string;
  naturezaDespesaId?: string;
  planoInterno: string;
  syncActive?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface OperacaoEmpenho {
  data: string;
  operacao: 'INCLUSAO' | 'REFORCO' | 'ANULACAO' | string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
}

export interface Empenho {
  id: string;
  campusUasg?: string;
  numero: string;
  descricao: string;
  valor: number;
  dimensao: string;
  dimensaoId?: string;
  componenteFuncional: string;
  componenteFuncionalId?: string;
  origemRecurso: string;
  origemRecursoId?: string;
  naturezaDespesa: string;
  naturezaDespesaId?: string;
  planoInterno?: string;
  favorecidoNome?: string;
  favorecidoDocumento?: string;
  valorLiquidado?: number;
  valorPago?: number;
  valorLiquidadoOficial?: number;
  valorPagoOficial?: number;
  valorLiquidadoAPagar?: number;
  saldoRapOficial?: number;
  ultimaAtualizacaoSiafi?: Date;
  tipo: 'exercicio' | 'rap';
  rapInscrito?: number;
  rapALiquidar?: number;
  rapLiquidado?: number;
  rapPago?: number;
  dataEmpenho: Date;
  status: 'pendente' | 'liquidado' | 'pago' | 'cancelado';
  atividadeId?: string;
  processo?: string;
  historicoOperacoes?: OperacaoEmpenho[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ResumoOrcamentario {
  dimensao: string;
  origemRecurso: string;
  valorPlanejado: number;
  valorEmpenhado: number;
  saldoDisponivel: number;
  percentualExecutado: number;
}

export interface Descentralizacao {
  id: string;
  dimensao: string;
  dimensaoId?: string;
  notaCredito?: string;
  operacaoTipo?: string;
  origemRecurso: string;
  origemRecursoId?: string;
  naturezaDespesa?: string;
  naturezaDespesaId?: string;
  planoInterno?: string;
  planoInternoId?: string;
  dataEmissao?: Date;
  descricao?: string;
  valor: number;
  createdAt: Date;
  updatedAt: Date;
}

// Interfaces de Domínio (tabelas de lookup)
export interface DimensaoDB {
  id: string;
  codigo: string;
  nome: string;
}

export interface NaturezaDespesaDB {
  id: string;
  codigo: string;
  nome: string;
}

export interface OrigemRecursoDB {
  id: string;
  codigo: string;
  descricao?: string;
}

export interface ComponenteFuncionalDB {
  id: string;
  dimensaoId: string;
  nome: string;
}

export type Dimensao = {
  codigo: string;
  nome: string;
};

export const DIMENSOES: Dimensao[] = [
  { codigo: 'AD', nome: 'AD - Administração' },
  { codigo: 'AE', nome: 'AE - Atividades Estudantis' },
  { codigo: 'CI', nome: 'CI - Comunicação Institucional' },
  { codigo: 'EN', nome: 'EN - Ensino' },
  { codigo: 'EX', nome: 'EX - Extensão' },
  { codigo: 'GE', nome: 'GE - Gestão Estratégica e Desenvolvimento Institucional' },
  { codigo: 'GO', nome: 'GO - Governança' },
  { codigo: 'GP', nome: 'GP - Gestão de Pessoas' },
  { codigo: 'IE', nome: 'IE - Infraestrutura' },
  { codigo: 'IN', nome: 'IN - Internacionalização' },
  { codigo: 'PI', nome: 'PI - Pesquisa, Pós-Graduação e Inovação' },
  { codigo: 'TI', nome: 'TI - Tecnologia da Informação e Comunicação' },
];

const COMPONENTES_POR_DIMENSAO_BRUTOS: Record<string, string[]> = {
  'AD': [
    '8 - Orçamento',
    '9 - Contabilidade e Finanças',
    '10 - Compras e Licitações',
    '11 - Contratos',
    '12 - Material',
    '13 - Patrimônio'
  ],
  'AE': [
    '1 - Política de Atividades Estudantis',
    '2 - Serviço Social',
    '3 - Saúde Estudantil',
    '4 - Psicologia Escolar',
    '5 - Alimentação e Nutrição',
    'Programas e Projetos de Protagonismo Estudantil'
  ],
  'CI': [
    '13 - Apoio a Eventos Institucionais'
  ],
  'EN': [
    'Política de Ensino - Política de Ensino',
    'Política de Ensino - Planejamento do Ensino',
    'Política de Ensino - Corpo Docente e Técnico do Ensino',
    'Política de Ensino - Representação e Divulgação Institucional',
    'Supervisão Técnica do Ensino - Supervisão Técnica do Ensino',
    'Supervisão Técnica do Ensino - Monitoramento do Ensino',
    'Supervisão Técnica do Ensino - Informações Institucionais do Ensino',
    'Supervisão Técnica do Ensino - Legislação Educacional',
    'Gestão Pedagógica e Desenvolvimento Curricular - Gestão Pedagógica e Desenvolvimento Curricular',
    'Gestão Pedagógica e Desenvolvimento Curricular - Criação e Adequação de Cursos',
    'Gestão Pedagógica e Desenvolvimento Curricular - Acompanhamento do Trabalho Pedagógico',
    'Gestão Pedagógica e Desenvolvimento Curricular - EJA integrada à EPT',
    'Gestão Pedagógica e Desenvolvimento Curricular - Permanência na Graduação',
    'Gestão Pedagógica e Desenvolvimento Curricular - Atividades Acadêmico-Pedagógicas',
    'Avaliação e Regulação do Ensino - Avaliação e Regulação do Ensino',
    'Avaliação e Regulação do Ensino - Procuração e Interlocução Institucional',
    'Avaliação e Regulação do Ensino - Monitoramento institucional e de cursos',
    'Avaliação e Regulação do Ensino - Autorização de Funcionamento de Cursos',
    'Avaliação e Regulação do Ensino - Avaliações e Exames Educacionais Externos',
    'Avaliação e Regulação do Ensino - Revalidação de Diplomas',
    'Educação e Interseccionalidades em Direitos Humanos - Educação e Interseccionalidades em Direitos Humanos',
    'Educação e Interseccionalidades em Direitos Humanos - Educação Especial Inclusiva',
    'Educação e Interseccionalidades em Direitos Humanos - Educação para as Relações Étnico-Raciais',
    'Educação e Interseccionalidades em Direitos Humanos - Educação em Gênero e Diversidades',
    'Tecnologias Educacionais e Educação a Distância - Tecnologias Educacionais e Educação a Distância',
    'Tecnologias Educacionais e Educação a Distância - Programas de Educação a Distância e Ensino Híbrido',
    'Tecnologias Educacionais e Educação a Distância - Recursos e Tecnologias Educacionais',
    'Administração Acadêmica - Administração Acadêmica',
    'Administração Acadêmica - Sistemas de Administração Acadêmica',
    'Administração Acadêmica - Rotinas e Processos Acadêmicos',
    'Administração Acadêmica - Auditorias e Censos Educacionais',
    'Acesso Discente - Acesso Discente',
    'Recursos de Informação e Bibliotecas - Recursos de Informação e Bibliotecas',
    'Recursos de Informação e Bibliotecas - Sistema Integrado de Bibliotecas',
    'Recursos de Informação e Bibliotecas - Repositórios Digitais',
    'Recursos de Informação e Bibliotecas - Arquivos Institucionais',
    'Programas e Projetos de Ensino',
    'Apoio ao Ensino - Apoio ao Ensino',
    'Apoio ao Ensino - Administração Escolar',
    'Apoio ao Ensino - Laboratórios Acadêmicos',
    'Gestão de Esportes Estudantis'
  ],
  'EX': [
    '1 - Política de Extensão',
    '2 - Interação com a Sociedade',
    '3 - Relações com o Mundo do Trabalho',
    '4 - Difusão e Cultura',
    '5 - Gestão da Formação Inicial e Continuada'
  ],
  'GE': [
    '7 - Gestão da Unidade Agrícola/ Industrial-Escola'
  ],
  'GO': [
    '19 - Suporte aos Colegiados de Apoio à Governança do IFRN'
  ],
  'GP': [
    '25 - Cadastro e pagamento de Pessoal',
    '27 - Desenvolvimento de Pessoal',
    '28 - Atenção à Saúde do Servidor'
  ],
  'IE': [
    '14 - Gestão de Manutenção e Engenharia',
    '15 - Gestão de Serviços de Infraestrutura, Logística e Sustentabilidade'
  ],
  'IN': [
    '5 - Relações Internacionais'
  ],
  'PI': [
    '2 - Inovação Tecnológica'
  ],
  'TI': [
    '1 - Política de Tecnologia da Informação e Comunicação',
    '2 - Governança de TIC',
    '4 - Infraestrutura e Operações de TIC'
  ]
};

export const COMPONENTES_POR_DIMENSAO: Record<string, string[]> = Object.fromEntries(
  Object.entries(COMPONENTES_POR_DIMENSAO_BRUTOS).map(([dimensao, componentes]) => [
    dimensao,
    componentes.map(normalizeFunctionalComponentName),
  ]),
) as Record<string, string[]>;

export interface DocumentoDespesaAPI {
  data: string;
  documento: string;
  documentoResumido: string;
  observacao: string;
  fase: string;
  favorecido: string;
  nomeFavorecido: string;
  codigoFavorecido: string;
  valor: string;
  elemento: string;
  categoria: string;
  grupo: string;
  modalidade: string;
}

export interface DocumentoItem {
  id: string;
  documento_habil_id: string;
  doc_tipo: string;
  data_emissao?: string;
  valor: number;
  observacao?: string;
  /** Empenho(s) que o documento movimentou, pelo Portal da Transparência. */
  empenho_numero?: string;
  /** 'siafi' (CSV do SIAFI) ou 'portal_transparencia' (sync-portal-documentos-empenho). */
  origem?: string;
}

export interface DocumentoSituacao {
  id?: string;
  documento_habil_id: string;
  situacao_codigo: string;
  valor: number;
  is_retencao: boolean;
  created_at?: string;
}

export interface DocumentoDespesa {
  id: string;
  valor_original: number;
  valor_pago: number;
  estado: string;
  processo: string;
  favorecido_nome: string;
  favorecido_documento: string;
  data_emissao: string;
  fonte_sof?: string;
  empenho_numero?: string;
  empenho_id?: string;
  itens?: DocumentoItem[];
  situacoes?: DocumentoSituacao[];
}

export interface SuapNotaFiscal {
  numero?: string;
  data_emissao?: string;
  valor?: string;
}

export interface SuapDadosBancarios {
  banco?: string;
  agencia?: string;
  conta?: string;
}

export interface SuapRetencoesTributarias {
  optante_simples_nacional?: boolean;
  iss?: string;
  inss?: string;
  ir?: string;
  csll?: string;
  cofins?: string;
  pis_pasep?: string;
}

export interface SuapLiquidacaoAnaliseItem {
  campo: string;
  status: 'ok' | 'warning' | 'error';
  esperado?: string;
  encontrado?: string;
  observacao: string;
}

export interface SuapLiquidacaoAnalise {
  statusGeral: 'ok' | 'warning' | 'error';
  resumo: string;
  recomendacao?: string;
  itens: SuapLiquidacaoAnaliseItem[];
  analisadoEm?: string;
  modelo?: string;
  quantidadePrints?: number;
}

export interface SuapWorkflowConclusao {
  concluido?: boolean;
  concluidoEm?: string;
  concluidoPor?: string;
  nsNumero?: string;
  solicitarAnaliseLiquidacao?: boolean;
  arquivosSiafi?: string[];
  analiseLiquidacao?: SuapLiquidacaoAnalise;
  reabertoEm?: string;
}

export interface SuapDadosCompletos {
  valor_liquido?: string;
  extraction_job?: {
    provider?: string;
    input_strategy?: 'full' | 'eligible_documents';
    run_id?: string;
    used_async_worker?: boolean;
    last_error_code?: string;
    last_error_message?: string;
    next_retry_at?: string | null;
    updated_at?: string;
  };
  val_nf?: string;
  contrato_numero?: string;
  ns_numero?: string;
  status_processo?: string;
  empenhos?: string[];
  notas_fiscais?: SuapNotaFiscal[];
  dados_bancarios?: SuapDadosBancarios;
  retencoes_tributarias?: SuapRetencoesTributarias;
  workflow?: SuapWorkflowConclusao;
}

export interface SuapProcessDocument {
  id: string;
  processoId: string;
  tenantId?: string;
  suapDocumentId: string;
  order: number;
  title: string;
  documentType?: string;
  originalUrl: string;
  classification: 'included' | 'excluded';
  classificationReason?: string;
  downloadStatus: 'pending' | 'downloading' | 'downloaded' | 'failed';
  storagePath?: string;
  byteSize?: number;
  pageCount?: number;
  downloadError?: string;
  downloadedAt?: Date;
}

export interface SuapProcesso {
  id: string;
  tenantId?: string;
  suapId: string;
  url: string;
  status: string;
  numProcesso?: string;
  beneficiario?: string;
  cpfCnpj?: string;
  assunto?: string;
  contrato?: string;
  pdfUrl?: string;
  dadosCompletos?: SuapDadosCompletos;
  caixa?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface SuapCaixa {
  id: string;
  tenantId?: string;
  nome: string;
  url: string;
  createdAt?: Date;
  updatedAt?: Date;
}

// Nota: A interface Retencao antiga foi descontinuada em favor de DocumentoSituacao
export interface Retencao {
  id: string;
  documento_habil_id: string;
  situacao_codigo: string;
  valor: number;
  is_retencao: boolean;
}

export interface Contrato {
  id: string;
  numero: string;
  contratada: string;
  cnpj?: string;
  valor?: number;
  data_inicio?: Date;
  data_termino?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface ContratoEmpenho {
  id: string;
  contrato_id: string;
  empenho_id: string;
  created_at: Date;
}

export interface CreditoDisponivel {
  id: string;
  ptres: string;
  metrica?: string;
  valor: number;
  updated_at: string;
}

export interface ContaDescentralizacaoSaldo {
  id: string;
  ptres: string;
  metrica?: string;
  valor: number;
  updatedAt: string;
}

export interface TerceirizadoPermission {
  id: string;
  userId?: string;
  userEmail: string;
  userMatricula?: string;
  contratoId?: string;
  empenhoId?: string;
  createdBy: string;
  createdAt: Date;
}

export interface Terceirizado {
  id: string;
  userId?: string;
  name: string;
  matricula: string;
  email?: string;
  tipo: 'limpeza_manutencao' | 'refeitorio';
  createdAt: Date;
  updatedAt: Date;
}

export interface RequisicaoCompraItem {
  id: string;
  requisicaoCompraId: string;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  empenhoId?: string;
  empenhoNumero?: string;
  sourceType?: 'manual' | 'portal_transparencia_empenho_item' | 'contrato_api_item';
  sourceItemKey?: string;
  sourceReference?: string;
  sourceSnapshot?: Record<string, unknown>;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface RequisicaoCompraEmpenho {
  id?: string;
  requisicaoCompraId?: string;
  empenhoId: string;
  empenhoNumero: string;
  sortOrder: number;
}

export interface RequisicaoCompra {
  id: string;
  campusUasg?: string;
  title: string;
  number: string;
  processNumber?: string;
  contratoId?: string;
  contratoNumero?: string;
  empenhoId?: string;
  empenhoNumero?: string;
  empenhos?: RequisicaoCompraEmpenho[];
  items?: RequisicaoCompraItem[];
  totalValue?: number;
  notes?: string;
  status: 'draft' | 'enviada_fornecedor' | 'liquidada' | 'review' | 'approved' | 'rejected';
  createdBy: string;
  createdByEmail: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface RequisicaoCompraRecord extends RequisicaoCompra {
  items: RequisicaoCompraItem[];
}
