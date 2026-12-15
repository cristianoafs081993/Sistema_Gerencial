# Consultas SUAP pela paleta de comandos

A extensão permite abrir consultas oficiais do SUAP pela paleta `Ctrl+K` sem exigir que a aba atual esteja no SUAP. No SIAGES, essas consultas aparecem na paleta nativa; nas demais páginas compatíveis, inclusive no Comprasnet, a extensão fornece a paleta. O SIAGES conserva sua paleta normal; ao digitar exatamente `solrecfin`, a extensão fecha o diálogo nativo e mostra a ação local, sem duas paletas abertas simultaneamente.

## Consultas

Digite um termo para ver as consultas disponíveis ou use um prefixo para direcionar a pesquisa:

| Tipo | Prefixos aceitos |
| --- | --- |
| Processos | `processo`, `processos`, `proc`, `p` |
| Alunos | `aluno`, `alunos`, `matricula`, `alu`, `mat`, `a` |
| Documentos | `documento`, `documentos`, `docto`, `doc`, `d` |
| Contratos | `contrato`, `contratos`, `con`, `c` |

Exemplos: `proc 23000.000123/2026-01`, `aluno 20201234567890`, `doc minuta`, `contrato 12/2024`. Uma matrícula numérica abre o registro do aluno; outros termos abrem a pesquisa do SUAP.

Enter abre a consulta na aba atual. `Ctrl+Enter` abre em uma nova aba. A consulta é apenas uma navegação para o domínio oficial `suap.ifrn.edu.br`; é necessário estar autenticado no SUAP para acessar o resultado.

## Captura SIAFI com print

Na extensão 1.9.75, estando em um DH de `https://siafi.tesouro.gov.br`, use **Ctrl+K → print → Enter** para executar **Capturar liquidação (PDF e JSON)**. O comando inicia a coleta local das abas e pré-docs preenchidos, sem exigir login SIAGES. A paleta fecha antes da coleta; ao final, o PDF é baixado automaticamente e o JSON fica disponível em uma janela temporária com **Fechar**. Não há card permanente sobre o formulário.

Depois de cada captura concluída, o JSON é resumido no acumulador local. Use **Ctrl+K → solrecfin → Enter** para exibir a soma por código e fonte: empenho do exercício em `EXE001`, restos a pagar em `RAP001`, fonte padrão `1000000000` e fonte `1333000000` quando o PTRES for `230446`. O acumulado fica somente no armazenamento local da extensão. Reinicia à meia-noite no fuso `America/Sao_Paulo` (Brasília), inclusive com a janela aberta. O seletor Dia consulta os últimos sete dias corridos, incluindo hoje; dias sem capturas aparecem zerados. A versão anterior migra os registros pela data de captura. Desde a 1.9.129, os registros ficam guardados por 13 meses (mês atual e os 12 anteriores) para o relatório mensal; os mais antigos são removidos ao consultar ou incluir uma captura. **Limpar acumulado de hoje** tira as capturas do dia do resumo diário (marca `cleared`), mas elas continuam no relatório mensal; os dias anteriores ficam como estão. Capturas sem valor ou sem empenho identificável permanecem como pendência e não entram silenciosamente nos totais. Desde a 1.9.132, NPs emitidas pela UG da Reitoria (`158155`, lida em `ugEmitente` do DH) não são registradas: não exigem solicitação de recursos, então ficam fora do resumo diário e do relatório mensal, e a captura mostra o aviso **NP da Reitoria (UG 158155): não entra no solrecfin.**

Na 1.9.81, os arquivos começam pelo número do processo (ex.: `23035.002988.2026-97 - 2026NP000123 - EMPRESA LTDA.pdf`). O comando **Ctrl+K → printup → Enter** (**Capturar e anexar no SUAP**) faz a captura e salva uma cópia em Downloads. Também envia o PDF ao Supabase e abre o upload do mesmo processo no SUAP com o documento já no campo Arquivo, inclusive quando o SUAP está em outro perfil do Chrome logado na mesma conta SIAGES. Você só confere e clica em Salvar. Digitar `print` mostra os dois comandos, com `print` primeiro; `printup` mostra só o novo. Detalhes, limpeza diária e restrições: [SIAFI_EVIDENCE](SIAFI_EVIDENCE.md#printup-captura-e-upload-no-suap).

Abrir a paleta no SIAFI e digitar `print` ou `printup` não dispara consultas de empenhos/contratos; essas consultas continuam disponíveis ao solicitar outras buscas. Durante a captura, Ctrl+K mantém a paleta fechada para preservar as imagens. O comando fica oculto fora de um DH SIAFI HTTPS reconhecido. Operação, saídas e restrições: [SIAFI_EVIDENCE](SIAFI_EVIDENCE.md).

## Relatório mensal de liquidações (solrecfin)

Desde a 1.9.129, o diálogo do `solrecfin` tem o botão **Relatório mensal**, que abre uma tela própria no mesmo diálogo (título **Liquidações por mês (solrecfin)**) com **‹ Voltar ao resumo do dia**. A tela lista as liquidações capturadas no mês escolhido (seletor com o mês atual e os 12 anteriores, pelo horário de Brasília):

- totais do mês: quantidade de liquidações, valor total e soma por código e fonte (`EXE001`/`RAP001`, fonte `1000000000`/`1333000000`);
- uma linha por NP/RP com data e hora, processo, credor (nome e CPF/CNPJ), empenho, código e fonte e valor;
- capturas repetidas do mesmo NP/RP contam uma vez, pela mais recente (a linha mostra "capturada N vezes"); documento sem número (DH em preenchimento) conta por captura;
- capturas desmarcadas no resumo diário aparecem riscadas e ficam fora dos totais; capturas sem valor ou empenho identificado aparecem, mas ficam fora da soma por código e fonte;
- **Baixar planilha (CSV)** gera `liquidacoes-AAAA-MM.csv` (separador `;`, UTF-8 com BOM, valores no formato brasileiro, células começando com `=`, `+`, `-` ou `@` prefixadas com `'`).

Os dados são os mesmos de `siages_solrecfin_entries` em `chrome.storage.local`: valem para o perfil do Chrome onde as capturas foram feitas, sem envio ao SIAGES. Processo e credor são lidos dos Dados Básicos do DH (`processo`/`observação`, `nome do credor`, `código do credor`) e só existem nas capturas feitas a partir da 1.9.129; capturas anteriores aparecem como "Não informado". Antes da 1.9.129 a extensão apagava registros com mais de sete dias, então o relatório começa com o que ainda estava guardado.

## Consulta global solrecfin

Na extensão **1.9.78**, cada linha de código/fonte funciona como uma seção expansível, com uma seta e a quantidade de capturas ao lado do código. Clique em qualquer ponto da linha para expandir/recolher; pelo teclado, use Tab até o código e Enter ou Espaço. A tabela resumida mantém somente Código, Fonte e Valor. A expansão mostra documento, empenho, PTRES, horário da captura em Brasília e valor, além do subtotal do grupo. O detalhamento usa exatamente as capturas que alimentam o total do dia selecionado, inclusive no histórico. Pendências sem código/valor ficam fora dessa composição. Capturas repetidas do mesmo documento aparecem em linhas separadas, como no cálculo existente. Registros antigos sem identificação mostram **NP/RP não identificada**, preservando o valor disponível. Os dados continuam locais, sem consulta adicional ao SIAFI ou ao backend.

Cada linha resumida e o rodapé **Subtotal** oferecem um botão **Copiar** que copia o valor formatado em padrão brasileiro sem `R$` (ex.: `67.681,62`). Na tabela detalhada, a coluna **Somar** traz uma caixa de seleção por captura para desconsiderar ou voltar a incluir seu valor no subtotal (estado `ignored` salvo no `chrome.storage.local`), mantendo o grupo visível em `R$ 0,00` quando todas as capturas estiverem desmarcadas e exibindo o botão **Considerar todas** para reativar as capturas do dia.

Desde 1.9.75, **Ctrl+K → solrecfin → Enter** funciona fora do DH: telas do SIAFI, SUAP, Comprasnet, SIAGES e demais páginas compatíveis com content scripts. O resumo lê o mesmo `chrome.storage.local` da extensão em qualquer domínio, com acumulado diário e histórico dos sete dias. Não exige sessão SIAGES nem fica esperando consultas remotas de empenhos/contratos. Capturas continuam sendo registradas apenas no SIAFI; abrir a consulta em outro site não acrescenta liquidações.

No SIAGES, digitar `solrecfin` na paleta nativa encaminha somente esse comando ao diálogo local da extensão; Ctrl+K e as demais buscas nativas seguem seu fluxo habitual. A ponte usa o campo da paleta (`cmdk-input`) e fecha o diálogo original antes da consulta local. Não há alteração de backend. As exclusões do login gov.br permanecem, assim como as restrições de páginas internas/protegidas do navegador.

## Escopo e segurança

A paleta global consulta empenhos (`empenhos`) e contratos locais (`contratos` pelas colunas existentes `id`, `numero`, `contratada`, `valor`, `data_inicio`, `data_termino`) filtrando explicitamente pelo `campus_uasg` vinculado ao usuário na extensão (`user_campus_preferences`, padrão `158366` — Campus Currais Novos). Isso evita que o limite de linhas do PostgREST omita os empenhos do campus quando há várias UASGs importadas na base ou quando o usuário possui perfil superadministrador. A busca de empenhos também aceita o número sequencial com zeros à esquerda (ex.: `000110`) ou o código completo do SIAFI com prefixo de UG/Gestão (ex.: `158366264352026NE000110`) sem ser desviada para a busca de processos. A busca de contratos pontua número, fornecedor, CNPJ (`fornecedor_documento`), objeto e processo, exibe vigência e badge de prazo (sem o badge `Origem Reitoria`, retirado na versão `1.9.118` da extensão), e abre o dossiê com KPIs do campus e 4 abas (`Empenhos`, `Faturas`, `Itens` ordenados por `numero_item_compra.asc` e `Termos` de `contratos_api_historico`), permitindo clicar em uma NE vinculada para abrir os detalhes do empenho. Objeto, processo e situação derivados continuam vindo de `contratos_api`; a tabela local não fornece esses campos. A paleta nativa do SIAGES carrega a busca de contratos e seus resumos (`contratos_api`, `contratos_api_empenhos`, `contratos_api_historico`, `contratos_api_faturas` e última sincronização) apenas ao abrir, reduzindo consultas no carregamento inicial.

- A consulta não lê nem armazena dados do SUAP na página de origem.
- A paleta global pode coexistir com o content script de redação de ETP no Comprasnet.
- Ações contextuais de processos e comandos de sincronização não são liberados globalmente por esta funcionalidade.
- A paleta global inicia por padrão no **tema claro (`data-theme="light"`)**, podendo ser alternada manualmente para o tema escuro/claro pelo botão de tema na própria paleta (`localStorage` `'siages-palette-theme'`).
- As quatro injeções globais da extensão são excluídas de `acesso.gov.br` e de seus subdomínios. Isso mantém o fluxo de autenticação gov.br livre dos atalhos e listeners da extensão; as páginas do SIAFI, SUAP e Comprasnet continuam usando suas próprias regras de rota.
- Páginas com política rígida de **Trusted Types** (como buscas e aplicativos do Google) montam a paleta sem atribuição direta de strings a `innerHTML` quando bloqueada pela CSP, usando política disponível, documento HTML auxiliar ou construção direta de nós DOM/SVG (`setElementHtml`).
- O content script atua com `all_frames: true` no SUAP e em `<all_urls>`: frames filhos encaminham `Ctrl+K`/`Esc` ao frame principal (`postMessage` + fallback via worker) com deduplicação entre evento e mensagem; páginas com PDF embutido (`<embed>`, `<object>` ou `<iframe>` de visualização de PDF, como `/documento_eletronico/visualizar_documento_digitalizado/*` e `/processo_eletronico/visualizar_processo/*`) devolvem automaticamente o foco do plugin para o documento HTML após carregamento ou clique no PDF, evitando que `Ctrl+K` fique preso no visualizador até o usuário clicar fora.
- O manifesto declara o comando `open-command-palette` (`Ctrl+K` / `Command+K`) tratado pelo `background.js`, que também realiza injeção sob demanda em abas HTTP compatíveis sem script carregado e redireciona a Nova Guia (`chrome://newtab`) para `https://www.google.com/#siagesOpenPalette=1` quando acionado por atalho da extensão.
- Páginas internas ou superfícies nas quais o navegador bloqueia content scripts não são compatíveis.
- Atalhos de texto (`/cn`, `/ifrn`...) são compartilhados entre perfis do Chrome pelo SIAGES (`snippets-sync.js` + tabela `extension_snippets`), pois `chrome.storage.sync` não alcança perfis sem sincronização do Google, como o usado para o SIAFI. É preciso estar logado no SIAGES pelo popup da extensão em cada perfil; sem sessão, o perfil usa apenas a cópia local.
- Os atalhos de texto também precisam funcionar dentro de editores rich text em iframe. O editor de documentos do SUAP (`/documento_eletronico/editar_documento/*`) usa TinyMCE 6, cujo corpo editável fica num iframe `about:srcdoc`. Por isso a entrada do `text-expander.js` no manifesto declara `match_about_blank` e `match_origin_as_fallback` (além de `all_frames`); sem elas o Chrome não injeta o script nesse iframe e `/cn `, `/ifrn `... não expandem (regressão corrigida na 1.9.112). Dentro do iframe o Chrome insere um espaço não-quebrável após o gatilho, que o regex do expansor já aceita (`\s` casa `U+00A0`).

Essa exclusão reduz interferência possível no login, mas não prova a origem de um `403 Forbidden`: a resposta pode ser produzida pelo próprio serviço gov.br antes de qualquer content script. Para separar as hipóteses, teste a versão 1.9.69 em uma janela normal, após recarregar a extensão. Cookies primários do site continuam sendo diferentes de cookies de terceiros; a configuração de terceiros não informa se há uma sessão gov.br antiga salva.

## Comprar por ata (`comprar`)

Desde 1.9.110, **Ctrl+K → comprar <item>** (ex.: `comprar cadeira`, `comprar papel a4` ou o código CATMAT/CATSER) mostra as opções de compra por ata de registro de preços, em ordem de prioridade:

1. **Atas do campus**: itens de atas vigentes em que a UASG do usuário é gerenciadora ou participante, com saldo para empenho, fornecedor, valor unitário e vigência.
2. **Outras unidades do IFRN**: o mesmo item em atas vigentes de outras UASGs do IFRN, com a gerenciadora, o saldo somado das unidades e se a ata aceita adesão.
3. **Carona em atas de outros órgãos**: recolhido por padrão. Ao abrir (Enter ou clique), consulta o Compras.gov pela função `sync-atas-registro-precos` em modo `carona`, com até 3 códigos CATMAT/CATSER mais frequentes nos itens encontrados, e lista as atas vigentes de outros órgãos do menor preço para o maior (as do IFRN ficam de fora, pois já aparecem nos blocos acima).

Os blocos 1 e 2 consultam a view `atas_registro_precos_itens_saldo` (`vigente = true`; todas as palavras digitadas precisam estar na descrição do item), com espera de 350 ms depois da digitação. Cada bloco mostra os 3 primeiros itens (mais baratos) e uma linha "Ver mais N" que abre o restante daquele bloco (até 100), para que os três blocos fiquem visíveis mesmo com muitos resultados; o cabeçalho mostra o total encontrado. Enter ou clique num item abre o detalhe na própria paleta. Nos blocos 1 e 2, o detalhe consulta a mesma view por `item_key` e mostra valor unitário, saldo do campus (ou "Não participa"), saldo para adesões, fornecedor, vigência, CATMAT/CATSER e o saldo de cada unidade (seu campus primeiro, depois a gerenciadora), com botões para abrir a ata no SIAGES (`/atas-registro-precos?ata=<ata_key>`) ou no PNCP. No bloco 3, o detalhe mostra valor unitário, máximo por adesão e os dados da ata, com lembrete de que a carona depende da anuência da gerenciadora e do fornecedor, e um botão para o PNCP. Atas de outros órgãos em que o campus é só participante não aparecem no bloco 1, porque a sincronização traz apenas atas gerenciadas por UASGs do IFRN.

## Crédito, descentralizações e atividades (`credito`, `desc`, `atividade`)

Mostram na própria paleta os dados das telas Crédito disponível, Descentralizações e Planejamento do SIAGES, sem abrir o sistema. Todos filtram pelo campus da extensão e aceitam termos depois do comando (todas as palavras precisam aparecer, sem diferença de acento ou maiúsculas). O primeiro item de cada lista abre a tela correspondente no SIAGES; os demais abrem o detalhe na paleta, com botão para a tela.

- `credito` (também `crédito` e `crédito disponível`): último relatório importado em `creditos_disponiveis_detalhes` (mesmo lote da tela), ordenado pelo saldo. Sem termo, mostra só as linhas com saldo, com o total e a data do relatório; com termo, procura em PTRES, PI e descrição, inclusive linhas zeradas. O detalhe lista as descentralizações recebidas pelo mesmo PTRES (`descentralizacoes.origem_recurso`).
- `desc` (também `descentralizações`): `descentralizacoes` do campus, da mais recente para a mais antiga, com total líquido. Procura em NC, operação, dimensão, PTRES, natureza, PI e descrição; anulações ganham o selo "Anulação".
- `atividade` (também `ativ` e `atividades`): `atividades` do plano do campus, do maior valor planejado para o menor, sem as que saíram do plano (`sync_active = false`, como a tela). Procura em atividade, descrição, dimensão, componente, processo, PI, PTRES e natureza.

Cada conjunto é consultado uma vez e fica na memória da página por 5 minutos; filtrar e reabrir a paleta nesse intervalo não consulta o Supabase de novo. As listas mostram 30 itens e uma linha "Ver mais N" com o restante.

## Destaque de comandos

Desde 1.9.109, a palavra de comando digitada no início do campo aparece em verde, com um fundo suave (ex.: `condh`, `ne 2026NE…`, `enc 498930`, `print`). Termos de busca comuns ficam sem destaque. Prefixos como `ne`, `con`, `c`, `proc` e `alu` só destacam depois do espaço ou dos dois-pontos; comandos que rodam sozinhos (`condh`, `print`, `printup`, `solrecfin`, `dedcod`, `deducao`, `ddf055`, `sincronizar`) destacam assim que a palavra está completa. Atalhos personalizados em "Sua conta" (comandos, uploads, encaminhamentos e documentos) também contam. O destaque é desenhado por baixo do campo, que fica com o texto transparente; cursor, seleção e rolagem continuam os do campo.

## Cache e consumo

Desde 1.9.108, empenhos e contratos da paleta vêm de um cache único no service worker (`palette-data-cache.js`), guardado em `chrome.storage.session` por conta e campus. Antes, cada página do SUAP refazia as três consultas, porque o cache vivia só na memória da página. Agora:

- o cache vale 15 minutos para todas as abas; vencido, a paleta mostra o dado guardado na hora e o service worker atualiza em segundo plano (pedidos simultâneos de várias abas viram uma consulta só);
- o pré-carregamento ao abrir páginas do SUAP continua, mas lê o cache e só vai à rede quando ele venceu;
- `contratos_api` é filtrado no servidor pelas unidades que a paleta já aceitava (campus, Reitoria `158155` ou sem unidade) e não pede mais `api_contrato_id`, `situacao` e `updated_at`, que a paleta não usava;
- o dossiê de contrato (faturas, itens, empenhos e termos) fica em cache por 10 minutos, até 30 contratos;
- trocar de campus ou de sessão força nova consulta, e sair da conta apaga o cache. `chrome.storage.session` não fica acessível aos content scripts nem é gravado em disco.

Se o service worker não responder, a paleta consulta o Supabase direto, como antes.

## Encadeamento automático da próxima ação (1.9.113)

Quando um atalho (encaminhamento, upload, modelo de documento ou comando operacional elegível) tem **Habilitar executar automaticamente a próxima ação do fluxo** configurado nas preferências do servidor, `command-palette.js` propaga o fluxo e abre/preenche a etapa seguinte após a conclusão humana da etapa atual — **sem nunca clicar em Salvar no SUAP nem em Confirmar/Registrar no SIAFI**:

- **No SUAP**: o estado viaja pelo parâmetro de hash `siagesFlow` (preservado por `forward-process-main.js`, `upload-document.js` e `clone-document.js` ao limpar seus próprios hashes) com fallback `stage: 'launching'` em `sessionStorage` para navegações na mesma aba (incluindo `upload <id>` e `Alt+Clique`, que herdam o fluxo do atalho padrão `up`), e fica armado (`stage: 'armed'`) com banner flutuante seguro contra Trusted Types (`#siages-flow-chain-banner`, botão **Cancelar próxima**). A partir da `1.9.114`, a detecção de envio usa ouvintes em captura no documento para ignorar formulários auxiliares (como logout/busca) e promover envios programáticos via `pagehide`/`beforeunload` após clique em salvar; a partir da `1.9.115`, formulários do SUAP em múltiplas etapas na mesma URL (como *Upload de Documento Externo* — `Passos 1 de 2` → `Passos 2 de 2` / *Assinar Documento*) detectam a troca de etapa (`stepKey` / `submittedStepKey` via `*-current_step`, texto `Passos X de Y` ou campos do passo) e rearmam automaticamente a nova etapa sem abortar o encadeamento. Em modelos de documento com texto (`expectEditor`), o fluxo aguarda o redirecionamento do `clone-document.js` para `editar_documento/*` antes de disparar após o salvamento final. No upload originado de `printup` (identificado por `siafiUploadId` mesmo entre perfis distintos do Chrome sincronizados), o `upload-document.js` e o `command-palette.js` detectam a origem e armam automaticamente o encadeamento configurado para `command:printup`.
- **Segurança no retorno e limites**: erros visíveis de formulário no SUAP (`.errorlist`, `.errornote`, `.alert-error`, `.messagelist .error`, e `.alert-danger` apenas quando o retorno permanece na mesma rota) ou permanência na mesma rota sem transição de etapa wizard (ignorando barras finais) abortam o fluxo; em desvios com sucesso, o `sessionStorage` é limpo **antes** de navegar para impedir reexecução por Voltar/F5; alvos de processo sem `processId` conhecido abrem a paleta `Ctrl+K` já pré-preenchida com o atalho destino; há limite rígido de 5 etapas consecutivas (`MAX_FLOW_CHAIN_STEPS`).
- **No SIAFI**: `print` aguarda `siages-siafi-capture-complete`; `deducao` (DOB035) e `ddf055` aguardam `siages-siafi-deduction-filled` seguido de confirmação humana no SIAFI (cancelando automaticamente se o SIAFI reportar erro).

## Validação manual

1. Recarregue a extensão em `chrome://extensions` e abra uma página comum, o SIAGES e uma tela do Comprasnet.
2. Abra a paleta com `Ctrl+K` e teste as quatro consultas, incluindo uma matrícula numérica.
3. Confirme que Enter usa a aba atual e `Ctrl+Enter` abre uma nova aba no SUAP.
4. No SIAGES, confirme que somente a paleta nativa aparece; no Comprasnet, confirme que o assistente de ETP continua disponível.
5. Confirme que o comando de sincronização imediata e as ações contextuais de processo permanecem restritos.
6. No SIAFI, faça um novo login em uma janela normal e confirme se o 403 desapareceu. Se ainda ocorrer somente no perfil normal, remova apenas os dados de `acesso.gov.br` nas configurações de cookies do Chrome e repita o teste.
7. Em um DH SIAFI, confirme a ausência do card ao entrar e após atualizar uma aba. Use Ctrl+K → print → Enter, aguarde a coleta e baixe PDF/JSON. Confira que as imagens não contêm a paleta nem a janela de progresso e que a aba original foi restaurada. Feche a janela e confirme que ela permanece fechada após AJAX. Fora do DH e em outros sites, o comando de captura não deve aparecer.
8. Com login SIAGES na extensão dos dois perfis, use Ctrl+K → printup → Enter em um DH com processo em Dados Básicos. Confira a cópia em Downloads, iniciada pelo NUP. Volte à janela do SUAP e confirme que o upload do processo abre com Tipo/Assunto preenchidos e o PDF no campo Arquivo. Clique em Salvar e confirme no Supabase que linha e objeto sumiram. Repita sem login para ver a mensagem de falha e o seletor no `up` manual.
9. Após uma captura, use Ctrl+K → solrecfin → Enter no menu do SIAFI, no SUAP, no Comprasnet e no SIAGES. Confirme os mesmos totais e histórico de sete dias. No SIAGES, o comando deve fechar a paleta nativa antes de mostrar a consulta local; as demais buscas continuam na paleta nativa.
10. Clique na linha de código/fonte para expandir/recolher e confira documentos, valores e subtotal. Confirme que clicar na fonte, no valor ou na seta alterna uma única vez. Troque o dia e confira que a composição acompanha o histórico. Teste Tab + Enter/Espaço, capturas repetidas e registros antigos sem número; em telas estreitas, a tabela permite rolagem horizontal.
