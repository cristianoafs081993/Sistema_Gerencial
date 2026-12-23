/**
 * Guia de uso da extensão: seção Início de popup.html.
 * Cada aula tem uma demonstração animada em que cada passo do texto corresponde a uma cena.
 * As cenas são desenhadas aqui, sem rede e sem vídeo; todos os dados mostrados são fictícios.
 *
 * Cenas: keys (teclas), palette (paleta com digitação e resultados), page (tela de um sistema),
 * nav (menu lateral da extensão), menu (lista flutuante), expand (atalho de texto) e result (arquivo ou aviso de conclusão).
 */
(() => {
  const root = document.getElementById('guide-root');
  if (!root) return;

  const DONE_KEY = 'siages-guide-done';
  // Mesmos nomes do menu lateral de popup.html.
  const NAV_ITEMS = ['Início', 'Atalhos de texto', 'Automações', 'Painel do processo'];
  const NAV_CHILDREN = ['Encaminhamentos', 'Modelos de documentos', 'Uploads', 'Comandos da paleta', 'Fluxos'];
  const keys = (...list) => ({ type: 'keys', keys: list });
  const palette = (query, rows, note = '') => ({ type: 'palette', query, rows, note });
  const page = (site, title, fields, button = '') => ({ type: 'page', site, title, fields, button });
  const menu = (title, rows, selected = 0) => ({ type: 'menu', title, rows, selected });
  const nav = (parent, child = '') => ({ type: 'nav', parent, child });
  const expand = (before, after = '') => ({ type: 'expand', before, after });
  const result = (title, detail) => ({ type: 'result', title, detail });

  const GROUPS = [
    {
      title: 'Para começar',
      lessons: [
        {
          id: 'paleta', title: 'Abrir a paleta', hint: 'Buscar e executar tudo pelo teclado', shortcut: 'Ctrl K', section: 'templates-commands', sectionLabel: 'Ver todos os comandos',
          where: 'Em qualquer site',
          steps: [
            ['Aperte Ctrl K. No SIAGES abre a paleta do próprio site; nos demais, a da extensão.', keys('Ctrl', 'K')],
            ['Digite um comando e o que procura. O comando diz onde buscar: ne é empenho, con é contrato, proc é processo.', palette('ne 2026NE000123', [['2026NE000123', 'Energia elétrica · saldo R$ 62.000,00']])],
            ['Use as setas para escolher e Enter para abrir. Nas consultas do SUAP, Ctrl Enter abre em outra aba.', keys('↓', 'Enter')],
            ['Aperte Shift Enter para ampliar: a lista fica à esquerda e o detalhe à direita.', page('Paleta', 'Modo ampliado', [['Lista', '2026NE000123'], ['Detalhe', 'Empenhado R$ 180.000,00'], ['Saldo', 'R$ 62.000,00']])],
          ],
          tip: 'Logo depois de atualizar a extensão, recarregue com F5 as abas que já estavam abertas.',
        },
        {
          id: 'conta', title: 'Usar a IA', hint: 'Ativar com a sua chave do Gemini e saber onde usar', section: 'gemini-key', sectionLabel: 'Abrir chave do Gemini',
          where: 'No SUAP, no SIAFI e no Comprasnet',
          steps: [
            ['Entre no Google AI Studio com a sua conta Google e crie uma chave gratuita. O link está na tela Chave do Gemini.', page('Google AI Studio', 'Chaves de API', [['Chave', '••••••••••••']], 'Copiar')],
            ['Clique no seu nome, no alto desta tela, e em Chave do Gemini (IA). Cole a chave e salve. Isso é feito uma vez só.', page('Extensão', 'Chave do Gemini (IA)', [['Chave', '••••••••••••']], 'Salvar chave')],
            ['No SUAP, clique no botão de IA ao lado do Termo de Referência ou do ETP para revisar o documento.', page('SUAP', 'Documentos do processo', [['Termo de Referência', 'Analisar com IA']])],
            ['No SIAFI, depois de capturar com print, use Conferir com IA para comparar a liquidação com o processo.', page('SIAFI', 'Captura concluída', [['Documento', '2026NP000123']], 'Conferir com IA')],
            ['No Comprasnet, use Escrever ETP com IA na seção que está editando.', page('Comprasnet', 'Estudo Técnico Preliminar', [['Seção', 'Descrição da necessidade']], 'Escrever ETP com IA')],
          ],
          tip: 'A IA pode errar. Confira o resultado antes de usar.',
        },
        {
          id: 'textos', title: 'Escrever com atalhos de texto', hint: 'Trocar /cn por um texto inteiro', shortcut: '/atalho', section: 'snippets', sectionLabel: 'Abrir Atalhos de texto',
          where: 'Em campos de texto de qualquer site, inclusive o editor do SUAP',
          steps: [
            ['No menu lateral da extensão, clique em Atalhos de texto.', nav('Atalhos de texto')],
            ['Crie o atalho: um nome curto com barra e o texto completo.', page('Extensão', 'Novo atalho', [['Atalho', '/cn'], ['Texto', 'Currais Novos']], 'Salvar atalho')],
            ['No campo em que está escrevendo, digite o atalho e aperte espaço.', expand('/cn')],
            ['O texto completo entra no lugar do atalho.', expand('/cn', 'Currais Novos')],
          ],
        },
        {
          id: 'cliques', title: 'Clicar sem usar o mouse', hint: 'Mostrar um código em cada botão e link', shortcut: 'Ctrl ;',
          where: 'Em qualquer site',
          steps: [
            ['Aperte Ctrl ; para mostrar um código sobre cada botão, link e campo.', keys('Ctrl', ';')],
            ['Digite o código do ponto em que quer clicar.', menu('Códigos na tela', [['SA', 'Salvar'], ['EN', 'Encaminhar'], ['VO', 'Voltar']], 1)],
            ['Confirme com Enter. Ctrl Enter abre links em outra aba e Esc cancela.', keys('E', 'N', 'Enter')],
          ],
        },
      ],
    },
    {
      title: 'No processo do SUAP',
      lessons: [
        {
          id: 'painel', title: 'Ler o painel do processo', hint: 'Favorecido, notas, banco e empenhos sem abrir cada PDF', section: 'process-panel', sectionLabel: 'Escolher os blocos',
          where: 'Na página de um processo do SUAP',
          steps: [
            ['Abra um processo. O painel do SIAGES aparece na página e lê os documentos.', page('SUAP', 'Processo 23035.000123.2026-11', [['Painel SIAGES', 'Lendo documentos...']])],
            ['Em Resumo ficam beneficiário, documento e pagamento, dados bancários, retenções e empenhos.', page('Painel SIAGES', 'Resumo', [['Beneficiário', 'Empresa Exemplo Ltda.'], ['Valor da nota', 'R$ 12.500,00'], ['Banco', '001 · Ag. 1234-5']])],
            ['Clique no ícone ao lado de um dado para copiar.', result('Copiado', 'R$ 12.500,00')],
            ['Em Orçamentário, veja os dados de empenhos e contratos ligados ao processo.', page('Painel SIAGES', 'Orçamentário', [['Empenho', '2026NE000123'], ['Saldo', 'R$ 62.000,00']])],
          ],
          tip: 'Em Painel do processo você escolhe quais blocos do Resumo quer ver.',
        },
        {
          id: 'colar', title: 'Colar dados do processo', hint: 'Levar CNPJ, valor e banco para outro sistema', shortcut: 'Alt V',
          where: 'Em qualquer campo de texto',
          steps: [
            ['Abra no SUAP o processo que tem os dados. Pode ser mais de um.', page('SUAP', 'Processo 23035.000123.2026-11', [['Beneficiário', 'Empresa Exemplo Ltda.'], ['CNPJ', '12.345.678/0001-90']])],
            ['No outro sistema, clique no campo que vai preencher e aperte Alt V.', keys('Alt', 'V')],
            ['Escolha o dado na lista. Digite para filtrar, por exemplo cnpj ou banco.', menu('Colar dados do processo', [['CNPJ', '12.345.678/0001-90'], ['Valor', '12.500,00'], ['Empenho', '2026NE000123']], 1)],
            ['Aperte Enter. O dado entra no campo e também fica copiado.', page('SIAFI', 'Dados Básicos', [['Valor do documento', '12.500,00']])],
          ],
        },
        {
          id: 'encaminhar', title: 'Encaminhar com destino pronto', hint: 'Setor e despacho já preenchidos', shortcut: 'encdg', section: 'templates-forwards', sectionLabel: 'Abrir Encaminhamentos',
          where: 'Na paleta',
          steps: [
            ['No menu lateral da extensão, clique em Automações e depois em Encaminhamentos.', nav('Automações', 'Encaminhamentos')],
            ['Clique em + e crie um atalho com o setor de destino e o texto do despacho.', page('Extensão', 'Novo atalho de encaminhamento', [['Atalho', 'encdg'], ['Setor', 'DG'], ['Despacho', 'Ao Diretor-Geral para autorização']], 'Salvar atalho')],
            ['No SUAP, copie o número curto que a extensão mostra ao lado do processo.', page('SUAP', 'Caixa de processos', [['23035.000123.2026-11', '#498930']])],
            ['Abra a paleta e digite o atalho seguido desse número.', palette('encdg 498930', [['Encaminhar à DG', 'Processo #498930 · com despacho']])],
            ['O formulário do SUAP abre preenchido. Confira e conclua o encaminhamento.', page('SUAP', 'Encaminhar processo', [['Setor', 'DG'], ['Despacho', 'Ao Diretor-Geral para autorização']], 'Salvar')],
          ],
          tip: 'encs encaminha sem despacho e enc abre o formulário em branco.',
        },
        {
          id: 'upload', title: 'Anexar documentos', hint: 'Tipo, conferência e assunto já preenchidos', shortcut: 'up', section: 'templates-uploads', sectionLabel: 'Abrir Uploads',
          where: 'Na paleta ou no número do processo',
          steps: [
            ['No menu lateral da extensão, clique em Automações e depois em Uploads.', nav('Automações', 'Uploads')],
            ['Clique em + e defina o tipo de documento, a conferência e o assunto de cada atalho.', page('Extensão', 'Novo atalho de upload', [['Atalho', 'up'], ['Tipo', 'Liquidação'], ['Conferência', 'Cópia Simples']], 'Salvar atalho')],
            ['Na paleta, digite o atalho e o número curto do processo.', palette('up 498930', [['Upload de liquidação', 'Anexar ao processo #498930']])],
            ['Se preferir o mouse, segure Alt e clique no número curto do processo. Vale o primeiro atalho da lista.', keys('Alt', 'clique')],
            ['Escolha o arquivo, confira os campos e salve.', page('SUAP', 'Upload de documento', [['Tipo', 'Liquidação'], ['Assunto', 'Liquidação'], ['Arquivo', 'nota-fiscal.pdf']], 'Salvar')],
          ],
        },
        {
          id: 'documentos', title: 'Criar documentos por modelo', hint: 'Despachos e documentos com os dados do processo', section: 'templates-documents', sectionLabel: 'Abrir Modelos de documentos',
          where: 'Na paleta ou no painel do processo',
          steps: [
            ['No SUAP, abra um documento que sirva de modelo.', page('SUAP', 'Documento eletrônico', [['Tipo', 'Despacho'], ['Assunto', 'Liquidação']])],
            ['No menu lateral da extensão, clique em Automações e depois em Modelos de documentos.', nav('Automações', 'Modelos de documentos')],
            ['Clique em + e depois em Usar documento aberto.', page('Extensão', 'Novo atalho de documento', [['Atalho', 'despliq'], ['Documento modelo', '1026154']], 'Usar documento aberto')],
            ['Escreva o assunto e o texto. Variáveis como {favorecido} e {valor} trazem os dados do processo.', page('Extensão', 'Texto do documento', [['Assunto', 'Liquidação de {favorecido}'], ['Texto', 'Encaminho a nota de {valor}...']], 'Salvar atalho')],
            ['Abra o processo e digite o atalho na paleta.', palette('despliq', [['Despacho de liquidação', 'Criar no SUAP a partir do modelo']])],
            ['O SUAP abre a cópia com o assunto preenchido. Revise e salve: em seguida a extensão coloca o texto no editor.', page('SUAP', 'Clonar documento', [['Assunto', 'Liquidação de Empresa Exemplo Ltda.']], 'Salvar')],
          ],
          tip: 'Na mesma tela você reúne documentos em grupos e edita os despachos de liquidação e as minutas de contrato.',
        },
        {
          id: 'fluxos', title: 'Encadear ações em um fluxo', hint: 'Uma etapa abre a seguinte', section: 'templates-flows', sectionLabel: 'Abrir Fluxos',
          where: 'Na paleta, pelo atalho do fluxo',
          steps: [
            ['No menu lateral da extensão, clique em Automações e depois em Fluxos.', nav('Automações', 'Fluxos')],
            ['Crie um fluxo e dê a ele um nome e um atalho.', page('Extensão', 'Novo fluxo', [['Nome', 'Anexar e enviar à DG'], ['Atalho', 'updg']])],
            ['Arraste as ações da biblioteca na ordem em que devem acontecer.', menu('Etapas do fluxo', [['1', 'Anexar documento'], ['2', 'Encaminhar à DG']], 1)],
            ['Se o caminho mudar conforme o caso, acrescente uma decisão. O fluxo pergunta e segue a opção escolhida.', menu('Tem retenção?', [['Sim', 'Gerar despacho'], ['Não', 'Encaminhar à DG']], 0)],
            ['Na paleta, digite o atalho do fluxo e o número curto do processo.', palette('updg 498930', [['Fluxo: Anexar e enviar à DG', 'Processo #498930']])],
          ],
          tip: 'O fluxo só roda pelo atalho dele. O atalho de cada ação continua fazendo apenas aquela ação.',
        },
        {
          id: 'revisao', title: 'Revisar TR e ETP com IA', hint: 'Achados e sugestões sem baixar o documento',
          where: 'Na lista de documentos de um processo do SUAP',
          steps: [
            ['No processo, encontre o Termo de Referência ou o Estudo Técnico Preliminar. Há um botão de IA ao lado.', page('SUAP', 'Documentos do processo', [['Termo de Referência', 'Analisar com IA']])],
            ['Clique nele e aguarde a leitura do documento.', result('Analisando', 'Termo de Referência')],
            ['Abra cada achado para ver o trecho, a sugestão e a fonte. A análise não altera o documento.', menu('Achados', [['Prazo', 'Prazo de entrega sem data inicial'], ['Quantidade', 'Falta a memória de cálculo']], 0)],
            ['O segundo botão reabre a última análise salva.', page('SUAP', 'Documentos do processo', [['Termo de Referência', 'Ver última análise']])],
          ],
          tip: 'Precisa da chave do Gemini cadastrada.',
        },
      ],
    },
    {
      title: 'Consultas pela paleta',
      lessons: [
        {
          id: 'empenhos', title: 'Achar empenho, contrato e RP/NP', hint: 'Por número, nome ou CNPJ', shortcut: 'ne · con · condh', section: 'templates-commands', sectionLabel: 'Ver todos os comandos',
          where: 'Na paleta',
          steps: [
            ['Digite ne e o número, o nome do fornecedor ou o CNPJ para achar um empenho.', palette('ne energia', [['2026NE000123', 'Companhia Exemplo · saldo R$ 62.000,00']])],
            ['Digite con para contratos.', palette('con 12/2026', [['Contrato 12/2026', 'Empresa Exemplo Ltda.']])],
            ['Digite condh para RP e NP: pelo final do número, pelo CPF ou CNPJ ou por parte do nome.', palette('condh 82', [['2026NP000082', 'Realizado · R$ 12.500,00'], ['2026RP000082', 'Pendente · R$ 3.200,00']])],
            ['Aperte Enter para ver os detalhes sem sair da página.', page('Paleta', '2026NP000082', [['Favorecido', 'Empresa Exemplo Ltda.'], ['Empenho', '2026NE000123'], ['Valor', 'R$ 12.500,00']])],
          ],
        },
        {
          id: 'saldos', title: 'Ver crédito e planejamento', hint: 'Saldo por PTRES, notas de crédito e atividades', shortcut: 'credito · desc · atividade',
          where: 'Na paleta',
          steps: [
            ['Digite credito para ver o saldo por PTRES e PI do último relatório.', palette('credito 231796', [['PTRES 231796', 'Disponível R$ 48.300,00']])],
            ['Digite desc para ver as descentralizações recebidas pelo campus.', palette('desc 2026NC001226', [['2026NC001226', 'R$ 25.000,00']])],
            ['Digite atividade para ver o valor planejado e o saldo de cada atividade.', palette('atividade manutenção', [['Manutenção predial', 'Saldo R$ 41.200,00']])],
          ],
        },
        {
          id: 'comprar', title: 'Comprar por ata', hint: 'Comparar atas do campus, do IFRN e caronas', shortcut: 'comprar',
          where: 'Na paleta',
          steps: [
            ['Digite comprar e o item, ou o código CATMAT ou CATSER.', palette('comprar cadeira', [['Atas do campus', 'Cadeira giratória · R$ 410,00'], ['Outras unidades do IFRN', 'Cadeira fixa · R$ 295,00'], ['Carona em outros órgãos', 'Abrir consulta']])],
            ['Veja primeiro as atas do campus com saldo, depois pregões sem ata e outras unidades do IFRN.', menu('Ordem dos resultados', [['1', 'Atas do campus'], ['2', 'Pregões do campus sem ata'], ['3', 'Outras unidades do IFRN']], 0)],
            ['Abra a carona só se precisar. Ela consulta atas de outros órgãos no Compras.gov.', palette('comprar cadeira', [['Carona em outros órgãos', 'Do menor para o maior preço']])],
            ['Abra um item para ver fornecedor, valor unitário, saldo e vigência.', page('Paleta', 'Cadeira giratória', [['Fornecedor', 'Móveis Exemplo'], ['Valor unitário', 'R$ 410,00'], ['Saldo', '35 unidades']])],
          ],
        },
        {
          id: 'salvas', title: 'Salvar buscas', hint: 'Retomar uma pesquisa com um Enter', shortcut: 'Ctrl S',
          where: 'Na paleta da extensão',
          steps: [
            ['Com a busca na tela, aperte Ctrl S.', keys('Ctrl', 'S')],
            ['Abra a paleta com o campo vazio: as buscas salvas aparecem no topo, junto com a última que você fez.', palette('', [['comprar cadeira', 'Busca salva'], ['ne energia', 'Última busca']])],
            ['Enter retoma a busca. Delete tira da lista.', keys('Enter')],
          ],
        },
      ],
    },
    {
      title: 'No SIAFI',
      lessons: [
        {
          id: 'print', title: 'Capturar a liquidação', hint: 'PDF de todas as abas e pré-docs', shortcut: 'print',
          where: 'Com um documento hábil aberto no SIAFI',
          steps: [
            ['Termine o preenchimento, volte de qualquer pré-doc aberto e abra a paleta.', page('SIAFI', '2026NP000123', [['Dados Básicos', 'Preenchido'], ['Pagamento', 'Preenchido']])],
            ['Digite print e aperte Enter.', palette('print', [['Capturar liquidação', 'PDF e JSON']])],
            ['Deixe a aba do SIAFI à frente enquanto a extensão percorre as telas. Esc cancela.', menu('Capturando', [['✓', 'Dados Básicos'], ['✓', 'Principal Com Orçamento'], ['…', 'Dados de Pagamento']], 2)],
            ['O PDF é baixado com o número do processo no nome. Nada é registrado no SIAFI.', result('PDF baixado', '23035.000123.2026-11 - 2026NP000123.pdf')],
            ['Se quiser, clique em Conferir com IA para comparar a liquidação com os documentos do processo.', menu('Conferência', [['Divergência', 'Valor da retenção'], ['Conforme', 'Dados bancários']], 0)],
          ],
          tip: 'Conferir com IA exige estar conectado ao SIAGES na extensão.',
        },
        {
          id: 'printup', title: 'Capturar e anexar no SUAP', hint: 'Do SIAFI ao processo sem procurar o arquivo', shortcut: 'printup',
          where: 'Com um documento hábil aberto no SIAFI',
          steps: [
            ['Confira se o número do processo está em Dados Básicos.', page('SIAFI', 'Dados Básicos', [['Processo', '23035.000123.2026-11']])],
            ['Na paleta, digite printup e aperte Enter.', palette('printup', [['Capturar e anexar no SUAP', 'Gera o PDF e abre o upload']])],
            ['O upload do mesmo processo abre no SUAP com o PDF anexado. Se o SUAP estiver em outro perfil, vá até a janela dele.', page('SUAP', 'Upload de documento', [['Tipo', 'Liquidação'], ['Arquivo', '2026NP000123.pdf']])],
            ['Confira e clique em Salvar. A extensão não envia o formulário por você.', page('SUAP', 'Upload de documento', [['Arquivo', '2026NP000123.pdf']], 'Salvar')],
          ],
          tip: 'Exige estar conectado ao SIAGES. Com SUAP e SIAFI em perfis diferentes, use a mesma conta nos dois.',
        },
        {
          id: 'prints', title: 'Capturar várias liquidações', hint: 'Do primeiro ao último documento da lista', shortcut: 'prints',
          where: 'Na lista Documentos Hábeis encontrados do SIAFI',
          steps: [
            ['Consulte os documentos hábeis até aparecer a lista.', page('SIAFI', 'Documentos Hábeis encontrados', [['2026RP000261', 'Empresa A'], ['2026RP000262', 'Empresa B'], ['2026RP000263', 'Empresa C']])],
            ['Na paleta, digite prints com o primeiro e o último número.', palette('prints 2026RP000261 2026RP000263', [['Capturar liquidações em lote', 'Do 261 ao 263']])],
            ['Mantenha a aba à frente. O painel mostra o andamento de cada documento.', menu('Captura em lote', [['✓', '2026RP000261'], ['✓', '2026RP000262'], ['…', '2026RP000263']], 2)],
            ['Os PDFs ficam em Downloads. Parar lote encerra antes do fim.', result('Lote concluído', '3 PDFs em Downloads')],
          ],
        },
        {
          id: 'solrecfin', title: 'Somar para solicitar financeiro', hint: 'Capturas do dia por código e fonte', shortcut: 'solrecfin',
          where: 'Em qualquer site, pela paleta',
          steps: [
            ['Capture cada liquidação com print, printup ou prints. A soma é feita automaticamente.', result('Captura registrada', '2026NP000123 · R$ 12.500,00')],
            ['Digite solrecfin na paleta.', palette('solrecfin', [['Solicitar financeiro', 'Soma por código e fonte']])],
            ['Copie o valor de cada código e fonte. Abra a linha para ver as capturas que entraram.', page('SIAGES', 'Solicitar financeiro', [['EXE001 · 1000000000', '67.681,62'], ['RAP001 · 1000000000', '9.320,00']], 'Copiar')],
            ['Em Relatório mensal, veja o mês inteiro e baixe a planilha.', page('SIAGES', 'Liquidações por mês', [['Mês', 'Dezembro de 2026'], ['Liquidações', '42']], 'Baixar planilha (CSV)')],
          ],
          tip: 'As capturas ficam no perfil do Chrome em que foram feitas.',
        },
        {
          id: 'deducoes', title: 'Preencher deduções', hint: 'DDF055, DOB035 e códigos já usados', shortcut: 'ddf055 · deducao · dedcod',
          where: 'Na aba Dedução do SIAFI',
          steps: [
            ['Não sabe o código? Digite dedcod para buscar as situações já usadas para o CNPJ.', palette('dedcod', [['Códigos históricos de dedução', 'Situação, DARF e natureza por CNPJ']])],
            ['Deixe aberto no SIAFI o item da dedução que vai preencher.', page('SIAFI', 'Dedução', [['Situação', 'DDF055'], ['Valor', '']])],
            ['Digite ddf055, ou deducao para a DOB035, e informe os dados pedidos.', page('Extensão', 'Preencher DDF055', [['Código DARF', '6147'], ['Natureza', '17003'], ['Vencimento', '18/12/2026']], 'Preencher campos')],
            ['Confira tudo no SIAFI antes de confirmar. A extensão preenche, mas não registra.', page('SIAFI', 'Dedução', [['Código DARF', '6147'], ['Natureza', '17003'], ['Valor', '731,25']])],
          ],
        },
        {
          id: 'favorecidos', title: 'Preencher favorecidos de bolsas', hint: 'Lista de Credores direto no SIAFI, em blocos de 10',
          where: 'Com o SIAFI aberto, no ícone da extensão',
          steps: [
            ['No SIAGES, salve a lista de trabalho em Lista de Credores.', page('SIAGES', 'Lista de Credores', [['Lista', 'Bolsas de dezembro'], ['Favorecidos', '24']], 'Salvar lista')],
            ['No SIAFI, abra a tela de favorecidos e clique no ícone da extensão.', page('SIAFI', 'Dados de Pagamento', [['Favorecidos', '0']], 'Extensão SIAGES')],
            ['Escolha a lista e o bloco inicial e clique em Preencher SIAFI.', page('Extensão', 'Favorecidos SIAFI', [['Lista', 'Bolsas de dezembro'], ['Bloco inicial', '1 a 10']], 'Preencher SIAFI')],
            ['Confira os nomes e valores. Se alguma linha ficar aberta, use Concluir linhas abertas.', menu('Favorecidos', [['✓', 'Ana Exemplo · 300,00'], ['✓', 'Bruno Exemplo · 300,00'], ['✓', 'Carla Exemplo · 300,00']], 0)],
          ],
        },
        {
          id: 'predoc', title: 'Evitar pré-doc esquecido', hint: 'Aviso automático antes de sair da tela',
          where: 'Na aba Dados de Pagamento do SIAFI',
          steps: [
            ['Não é preciso ligar nada: a extensão verifica cada favorecido e cada dedução.', menu('Pré-docs', [['✓', 'Favorecido 1'], ['!', 'Dedução DDF055 sem pré-doc']], 1)],
            ['Ao tentar sair com algo pendente, aparece um aviso.', page('SIAFI', 'Pré-doc pendente', [['Falta', 'Dedução DDF055']], 'Ficar e preencher')],
            ['Escolha Ficar e preencher ou Continuar mesmo assim.', menu('Pré-doc pendente', [['1', 'Ficar e preencher'], ['2', 'Continuar mesmo assim']], 0)],
          ],
        },
      ],
    },
    {
      title: 'No Comprasnet',
      lessons: [
        {
          id: 'etp', title: 'Escrever o ETP com IA', hint: 'Texto de cada seção a partir do processo',
          where: 'Na edição de um ETP no Comprasnet',
          steps: [
            ['Abra a seção do ETP que vai escrever e clique em Escrever ETP com IA.', page('Comprasnet', 'Estudo Técnico Preliminar', [['Seção', 'Descrição da necessidade']], 'Escrever ETP com IA')],
            ['Informe o processo e clique em Buscar processo. Você também pode juntar outros arquivos.', page('SIAGES', 'Fontes', [['Processo', '23035.000123.2026-11']], 'Buscar processo')],
            ['Revise a prévia. O ícone de engrenagem ajusta tamanho, formato e ênfases.', page('SIAGES', 'Prévia da seção', [['Texto', 'A contratação atende à necessidade...']])],
            ['Aplique na seção aberta e repita para as outras. A extensão nunca clica em Concluir ETP.', page('Comprasnet', 'Descrição da necessidade', [['Texto', 'A contratação atende à necessidade...']])],
          ],
          tip: 'Precisa da chave do Gemini cadastrada.',
        },
      ],
    },
  ];

  const LESSONS = GROUPS.flatMap((group) => group.lessons);
  const reducedMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([name, value]) => {
      if (value === false || value == null) return;
      if (name === 'text') node.textContent = value;
      else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
      else node.setAttribute(name, value === true ? '' : String(value));
    });
    node.append(...[].concat(children).filter(Boolean));
    return node;
  }

  function readDone() {
    try {
      const saved = JSON.parse(localStorage.getItem(DONE_KEY) || '[]');
      return new Set(Array.isArray(saved) ? saved.filter((id) => LESSONS.some((lesson) => lesson.id === id)) : []);
    } catch { return new Set(); }
  }
  function saveDone() {
    try { localStorage.setItem(DONE_KEY, JSON.stringify([...done])); } catch { /* progresso é opcional */ }
  }

  let done = readDone();
  let query = '';
  let timers = [];
  const later = (callback, delay) => { timers.push(setTimeout(callback, delay)); };
  const stopTimers = () => { timers.forEach(clearTimeout); timers = []; };
  const normalize = (value) => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  // ===== Cenas =====
  function typeInto(node, text, animate, start = 250) {
    if (!animate) { node.textContent = text; return 0; }
    const pace = Math.min(75, 1300 / Math.max(1, text.length));
    [...text].forEach((_, index) => later(() => { node.textContent = text.slice(0, index + 1); }, start + index * pace));
    return start + text.length * pace;
  }
  function reveal(nodes, animate, start, gap = 260) {
    nodes.forEach((node, index) => {
      if (!animate) { node.classList.add('is-in'); return; }
      later(() => node.classList.add('is-in'), start + index * gap);
    });
    return start + nodes.length * gap;
  }

  /** Desenha a cena e devolve quanto ela leva para terminar de aparecer (ms). */
  function drawScene(stage, scene, animate) {
    if (scene.type === 'keys') {
      const caps = scene.keys.map((key) => el('kbd', { class: 'guide-key', text: key }));
      stage.replaceChildren(el('div', { class: 'guide-keys' }, caps));
      caps.forEach((cap, index) => {
        if (!animate) return;
        later(() => cap.classList.add('is-down'), 500 + index * 260);
        later(() => cap.classList.remove('is-down'), 1250 + index * 120);
      });
      return 1700;
    }
    if (scene.type === 'palette') {
      const typed = el('span');
      const rows = scene.rows.map(([title, detail], index) => el('div', { class: `guide-option guide-reveal${index === 0 ? ' is-selected' : ''}` }, [el('b', { text: title }), el('span', { text: detail })]));
      stage.replaceChildren(el('div', { class: 'guide-palette' }, [
        el('div', { class: 'guide-palette-input' }, [typed, el('i', { class: 'guide-caret' })]), ...rows,
      ]));
      return reveal(rows, animate, typeInto(typed, scene.query, animate) + 250);
    }
    if (scene.type === 'nav') {
      const item = (label, extra = '') => el('div', { class: `guide-nav-item${extra}`, text: label });
      const subitems = scene.child ? NAV_CHILDREN.map((label) => item(label, ' guide-nav-sub guide-reveal')) : [];
      const items = NAV_ITEMS.flatMap((label) => (label === scene.parent ? [item(label), ...subitems] : [item(label)]));
      const find = (label) => items.find((node) => node.textContent === label);
      stage.replaceChildren(el('div', { class: 'guide-window guide-nav' }, [el('div', { class: 'guide-window-bar', text: 'Extensão SIAGES' }), ...items]));
      const click = (label) => {
        items.forEach((node) => node.classList.remove('is-clicked'));
        find(label)?.classList.add('is-clicked');
      };
      if (!animate) { reveal(subitems, false, 0); click(scene.child || scene.parent); return 0; }
      later(() => click(scene.parent), 700);
      if (!scene.child) return 1400;
      const end = reveal(subitems, true, 1100, 90);
      later(() => click(scene.child), end + 500);
      return end + 1200;
    }
    if (scene.type === 'expand') {
      const text = el('span');
      stage.replaceChildren(el('div', { class: 'guide-window' }, [
        el('div', { class: 'guide-window-bar', text: 'Campo de texto' }),
        el('div', { class: 'guide-editor' }, [text, el('i', { class: 'guide-caret' })]),
      ]));
      if (!animate) { text.textContent = scene.after || scene.before; return 0; }
      const end = typeInto(text, scene.before, true, 400) + 600;
      if (!scene.after) return end;
      later(() => { text.textContent = scene.after; text.classList.add('is-expanded'); }, end);
      return end + 700;
    }
    if (scene.type === 'result') {
      const card = el('div', { class: 'guide-result guide-reveal' }, [el('i', { class: 'guide-check', text: '✓' }), el('div', {}, [el('b', { text: scene.title }), el('span', { text: scene.detail })])]);
      stage.replaceChildren(card);
      return reveal([card], animate, 250);
    }
    if (scene.type === 'menu') {
      const rows = scene.rows.map(([title, detail]) => el('div', { class: 'guide-option guide-reveal' }, [el('b', { text: title }), el('span', { text: detail })]));
      stage.replaceChildren(el('div', { class: 'guide-palette guide-menu' }, [el('div', { class: 'guide-menu-title', text: scene.title }), ...rows]));
      const end = reveal(rows, animate, 300);
      const select = () => rows[scene.selected]?.classList.add('is-selected');
      if (animate) later(select, end + 200); else select();
      return end + 400;
    }
    const values = [];
    const fields = scene.fields.map(([label, value]) => {
      const output = el('span', { class: 'guide-field-value' });
      values.push([output, value]);
      return el('div', { class: 'guide-field' }, [el('span', { class: 'guide-field-label', text: label }), output]);
    });
    const button = scene.button ? el('span', { class: 'guide-button', text: scene.button }) : null;
    stage.replaceChildren(el('div', { class: 'guide-window' }, [
      el('div', { class: 'guide-window-bar', text: scene.site }),
      el('div', { class: 'guide-window-body' }, [el('b', { class: 'guide-window-title', text: scene.title }), ...fields, button]),
    ]));
    let end = 200;
    values.forEach(([output, value]) => { end = Math.max(end, typeInto(output, value, animate, end)); });
    if (button && animate) later(() => button.classList.add('is-pressed'), end + 350);
    return end + (button ? 700 : 200);
  }

  // ===== Aula =====
  function openSection(section) {
    if (section === 'gemini-key') document.getElementById('btn-open-gemini-key')?.click();
    else document.querySelector(`.nav-item[data-section="${section}"]`)?.click();
  }

  function renderLesson(id) {
    stopTimers();
    const lesson = LESSONS.find((item) => item.id === id);
    if (!lesson) { renderList(); return; }
    const group = GROUPS.find((item) => item.lessons.includes(lesson));
    const next = LESSONS[LESSONS.indexOf(lesson) + 1];
    let current = 0;
    let playing = !reducedMotion();

    const stage = el('div', { class: 'guide-stage', 'aria-hidden': 'true' });
    const stepButtons = lesson.steps.map(([text], index) => el('button', { type: 'button', class: 'guide-step', onclick: () => { playing = false; show(index, true); stage.scrollIntoView?.({ block: 'nearest' }); } }, [
      el('span', { class: 'guide-step-number', text: String(index + 1) }), el('span', { text }),
    ]));
    const playButton = el('button', { type: 'button', class: 'secondary guide-play', onclick: () => {
      playing = !playing;
      if (playing) show(current === lesson.steps.length - 1 ? 0 : current, true);
      else { stopTimers(); show(current, false); }
    } });

    function show(index, animate) {
      stopTimers();
      current = index;
      stepButtons.forEach((button, position) => {
        button.classList.toggle('is-active', position === index);
        if (position === index) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
      });
      const [text, scene] = lesson.steps[index];
      const drawTime = drawScene(stage, scene, animate && !reducedMotion());
      if (playing) {
        // Tempo para ler o passo, contado junto com a animação.
        later(() => {
          if (index + 1 < lesson.steps.length) show(index + 1, true);
          else { playing = false; updatePlay(); }
        }, Math.max(drawTime + 1200, 1800 + text.length * 45));
      }
      updatePlay();
    }
    function updatePlay() {
      playButton.textContent = playing ? 'Pausar' : current === lesson.steps.length - 1 ? 'Ver de novo' : 'Reproduzir';
    }

    const finish = () => { done.add(lesson.id); saveDone(); if (next) renderLesson(next.id); else renderList(); };
    const heading = el('h3', { class: 'guide-title', tabindex: '-1', text: lesson.title });
    root.replaceChildren(el('div', { class: 'panel guide-lesson', 'data-lesson': lesson.id }, [
      el('button', { type: 'button', class: 'link-button guide-back', text: '← Todas as aulas', onclick: () => renderList(lesson.id) }),
      el('div', { class: 'guide-lesson-heading' }, [
        el('div', {}, [heading, el('p', { class: 'guide-where', text: `${group.title} · ${lesson.where}` })]),
        lesson.shortcut && el('kbd', { class: 'guide-shortcut', text: lesson.shortcut }),
      ]),
      el('div', { class: 'guide-player' }, [
        el('div', { class: 'guide-screen' }, [stage, playButton]),
        el('div', { class: 'guide-steps', role: 'group', 'aria-label': 'Passos da aula' }, stepButtons),
      ]),
      lesson.tip && el('p', { class: 'guide-tip', text: lesson.tip }),
      el('div', { class: 'actions guide-actions' }, [
        lesson.section && el('button', { type: 'button', class: 'secondary', text: lesson.sectionLabel, onclick: () => { stopTimers(); openSection(lesson.section); } }),
        el('button', { type: 'button', class: 'guide-next', text: next ? `Concluir e ver: ${next.title}` : 'Concluir', onclick: finish }),
      ]),
    ]));
    show(0, true);
    const scroller = document.getElementById('popup-content');
    if (scroller) scroller.scrollTop = 0;
    heading.focus({ preventScroll: true });
  }

  // ===== Lista =====
  function renderList(focusId = '') {
    stopTimers();
    const search = el('input', { type: 'search', class: 'guide-search', placeholder: 'Buscar no guia', 'aria-label': 'Buscar no guia', oninput: (event) => { query = event.target.value; fillGroups(); } });
    search.value = query;
    const next = LESSONS.find((lesson) => !done.has(lesson.id));
    const groups = el('div', { class: 'guide-groups' });

    function fillGroups() {
      const words = normalize(query).split(/\s+/).filter(Boolean);
      const matches = (lesson, group) => {
        const text = normalize([group.title, lesson.title, lesson.hint, lesson.shortcut || '', lesson.where, ...lesson.steps.map(([step]) => step)].join(' '));
        return words.every((word) => text.includes(word));
      };
      const panels = GROUPS.map((group) => {
        const lessons = group.lessons.filter((lesson) => matches(lesson, group));
        if (!lessons.length) return null;
        return el('section', { class: 'panel guide-group', 'aria-label': group.title }, [
          el('h3', { text: group.title }),
          el('div', { class: 'guide-rows' }, lessons.map((lesson) => el('button', { type: 'button', class: 'guide-row', 'data-lesson': lesson.id, onclick: () => renderLesson(lesson.id) }, [
            el('span', { class: `guide-status${done.has(lesson.id) ? ' is-done' : ''}`, 'aria-hidden': 'true', text: done.has(lesson.id) ? '✓' : '' }),
            el('span', { class: 'guide-row-text' }, [el('b', { text: lesson.title }), el('span', { text: lesson.hint })]),
            done.has(lesson.id) && el('span', { class: 'sr-only', text: 'Concluída' }),
            lesson.shortcut && el('kbd', { class: 'guide-shortcut', text: lesson.shortcut }),
          ]))),
        ]);
      }).filter(Boolean);
      groups.replaceChildren(...(panels.length ? panels : [el('p', { class: 'helper', role: 'status', text: 'Nenhuma aula encontrada. Tente o nome do sistema ou do comando.' })]));
    }

    root.replaceChildren(
      el('div', { class: 'panel guide-hero' }, [
        el('div', {}, [
          el('h3', { class: 'guide-title', text: done.size ? 'Continue de onde parou' : 'Aprenda a usar a extensão' }),
          el('p', { class: 'guide-where', text: `${done.size} de ${LESSONS.length} aulas concluídas` }),
        ]),
        el('div', { class: 'guide-hero-actions' }, [
          search,
          next && el('button', { type: 'button', class: 'guide-continue', text: done.size ? `Próxima: ${next.title}` : `Começar: ${next.title}`, onclick: () => renderLesson(next.id) }),
        ]),
      ]),
      groups,
    );
    fillGroups();
    if (focusId) groups.querySelector(`[data-lesson="${focusId}"]`)?.focus();
  }

  // Ao sair da seção, a animação para; ao voltar, a lista aparece de novo pelo menu.
  document.querySelectorAll('.nav-item[data-section]').forEach((item) => item.addEventListener('click', () => {
    if (item.dataset.section === 'inicio') renderList();
    else stopTimers();
  }));

  renderList();
  globalThis.SiagesGuide = { GROUPS, renderLesson, renderList };
})();
