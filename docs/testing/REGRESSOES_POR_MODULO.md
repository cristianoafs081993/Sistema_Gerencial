# Regressoes por modulo

Regras de cobertura e registros de validacao especificos de cada modulo, extraidos de [TESTING.md](../TESTING.md) sem alteracao de conteudo. A politica geral (prioridade, cobertura minima, como rodar e criterio de conclusao) continua em TESTING.md.

Use busca pelo nome do modulo, da tela, da versao da extensao ou do arquivo de teste em vez de ler o documento inteiro. Novos registros entram no topo ou na secao do modulo correspondente.

## Registros recentes e coberturas sem secao propria

Telas que so carregavam com refresh apos deploy (07/12/2026):
- `RouteErrorBoundary.test.tsx` e `chunkReload.test.ts`: falha de versao antiga mostra carregamento e recarrega uma unica vez por pagina, sem piscar "Nao foi possivel abrir esta tela"; `vite:preloadError` nao e cancelado; se ja recarregou ha menos de 30 s, aparece "O SIAGES foi atualizado" com botao.
- `chunkReload.test.ts`: reconhece as mensagens de arquivo de tela ausente (Chrome, Firefox, Safari, CSS) sem confundir com outros erros e recarrega uma unica vez dentro da janela de 30 s.
- `Layout.test.tsx`: o Assistente Gerencial nao e montado (nem baixado) ate ser aberto pelo menu do usuario.
- Build: `dist/index.html` nao pode pre-carregar `xlsx-vendor` nem `pdfjs-dist-vendor` (JS inicial caiu de ~3,0 MB para ~2,1 MB).

Servidor MCP somente leitura (Edge Function `mcp`, fase 1):
- `mcpProtocol.test.ts`: `initialize` com negociação de versão, notificações sem resposta, `tools/list` somente leitura, `tools/call` com auditoria, erro de uso como `isError`, erro interno sem vazar detalhes, auditoria que falha sem derrubar a resposta, formato do token `siages_mcp_`, token revogado/expirado, renovação da sessão em cache e validação/escape de argumentos.
- `mcpSiages.test.ts`: resumo orçamentário (exercício sem cancelados, RAP separado, liquidado oficial, agrupamento), link PNCP, itens e vigência de atas.
- `mcpTokens.test.ts` e `McpTokensPanel.test.tsx`: URL do servidor, comando do Claude Code, status do token, exibição única do token e revogação.
- PGlite: `SIAFI_SQL_RUNTIME=<pasta com @electric-sql/pglite> node scripts/test-mcp-tokens-db.mjs` valida a migration `20261205200000_mcp_access_tokens.sql` (criação só por superadmin, hash igual ao da função, hash invisível ao navegador, revogação e cache protegido).

Documentação Mensal IMR (extensão `1.9.117`, 04/12/2026):
- `imrDocumentacao.test.ts`: normalização/máscara de CNPJ e número de processo SUAP, resolução de placeholders de assunto com limite de 200 caracteres, validação de extensão/MIME/tamanho por formato aceito (`pdf`, `planilha`, `ambos`), respeito a `planilha_acao_suap = 'somente_conferencia'` na fila SUAP, derivação de status da competência e geração de token 256-bit + SHA-256.
- `spreadsheetToPdf.test.ts`: leitura tabular de múltiplas abas XLSX/CSV e geração de PDF 1.4 válido (`%PDF-1.4` ... `%%EOF`) sem dependências externas.
- `suapImrUploadBridge.test.ts`: montagem da URL `#siagesUpload=` com metadados IMR, claim condicional (`opened_at=is.null`), prioridade para `suap_pdf_storage_path` em planilhas convertidas e avanço da fila até conclusão (`anexado_suap`).
- `suapUploadAutomation.test.ts`: parse do payload IMR, injeção do arquivo via `DataTransfer`, renderização de `#siages-imr-queue-bar`, garantia de que a Etapa 2 (`Assinar Documento`) foca o campo de senha sem jamais preenchê-lo e preservação integral dos fluxos `up`/`printup`.
- `suapExtensionPackage.test.ts`: versão `1.9.126` (11/12/2026: endurecimento do retorno OAuth SUAP na extensão com fila dos últimos estados pendentes, retentativa no fechamento da aba, deduplicação por `state`, fallback via `siages-session-bridge.js` e timeout/fallback na tela `/suap-callback`; 1.9.125 adicionou bloco exclusivo do superadministrador em Painel do processo para definir quais blocos do Resumo os outros usuários enxergam, persistido em `system_settings`/`extension_summary_blocks_policy`; 1.9.124 removeu o botão `Fechar` do cabeçalho e o rótulo `Sessão conectada` no menu do usuário; 1.9.123 trouxe cabeçalho alinhado ao SIAGES web sem filtro/busca, marca clicável com selo `Extensão` levando ao SIAGES, remoção do rodapé da sidebar, menu da conta no cabeçalho e remoção do item `Conta` da sidebar; 1.9.122 trouxe a tela de login igual à do SIAGES web; 1.9.121 trouxe a logo do IFRN no rodapé das configurações; 1.9.120 trouxe variáveis `{cnpj_campus}` e `{endereco_campus}` nas minutas de contrato; 1.9.119 trouxe os modelos de minuta de contrato no popup; 1.9.118 retirou o badge `Origem Reitoria` da paleta de contratos), `importScripts('imr-upload-bridge.js')` e existência de `imr-upload-bridge.js`.
- `ImrDocumentacao.test.tsx`, `PortalFornecedorImr.test.tsx` e `PortalFornecedorSuap.test.tsx`: listagem de competências, alternância para contratos configurados, verificação de CNPJ no portal público, login via SUAP por CPF/matrícula (`/portal-fornecedor`), exibição de motivo de rejeição e tratamento de link revogado/expirado.
- PGlite: `node scripts/test-imr-documentacao-db.mjs` valida a migration `20261204120000_create_imr_documentacao.sql` (bucket privado `imr-fornecedor-docs`, RLS por órgão/campus/grupo, bloqueio a `anon`, `imr_documento_eventos` append-only, claim condicional em `imr_suap_upload_batches` e registro em `app_screens`).
- Validação em 04/12/2026: 49/49 testes focados + `encoding.test.ts` aprovados; ESLint com 0 erros/avisos nos arquivos do módulo; `tsc --noEmit` aprovado; build Vite + `generate-spa-fallbacks.mjs` gerando 61 rotas (incluindo `/imr-documentacao`); suíte completa com 2.121 aprovados e 5 falhas preexistentes fora do módulo (`siafiDeducoesAssistidas.test.ts`, `ManutencaoAdmin.test.tsx:353`, `Descentralizacoes.test.tsx`, `usageObservabilityMigration.test.ts`); migration `20261204120000` aplicada e validada com `supabase migration list`; Edge Functions `fornecedor-imr-portal` e `imr-notificar-fornecedor` publicadas e testadas; ZIP `outputs/SIAGES-1.9.117.zip` com 51 arquivos verificados por SHA-256.

Encadeamento automático da próxima ação do fluxo nos atalhos da extensão (`1.9.113`):
- `suapUserPreferences.test.ts`: cobre omissão de `nextAction` quando desabilitado, validação e escopos de `COMMAND_CHAIN_RULES`, rejeição de autoencadeamento/incompatibilidade/ciclos, passagem dupla em `normalize()`, `listChainTargetGroups()`, `remapNextActionRefs()` e `findDependentNextActions()`.
- `suapPopupTemplates.test.ts`: cobre caixa **Habilitar executar automaticamente a próxima ação do fluxo** e seletor **Próxima automação encadeada** nas 4 categorias (oculto em buscas como `condh`), prevenção de ciclos na UI, remapeamento ao renomear atalhos, aviso/desfazer ao excluir dependentes e limpeza no botão **Restaurar**.
- `suapForwardProcessAutomation.test.ts`, `suapUploadAutomation.test.ts` e `suapCloneAutomation.test.ts`: garantem preservação do parâmetro `siagesFlow` no hash e sinalização de uploads do `printup`.
- `suapCommandPaletteGlobal.test.ts`: cobre propagação de `siagesFlow` e fallback `stage: 'launching'` na mesma aba (`up`, `upload <id>` e `Alt+Clique` herdando o encadeamento padrão), banner acessível **Cancelar próxima** seguro sob Trusted Types, detecção no documento para envio normal ou programático (`pagehide`) ignorando formulários auxiliares (logout/busca), continuação em formulários wizard de 2 etapas na mesma URL (`Upload de Documento Externo`: `Passos 1 de 2` → `Passos 2 de 2` / `Assinar Documento`), aborto apenas em erros visíveis (sem falso positivo em `.alert-danger` na tela do processo), limpeza antes de navegar, espera em 2 etapas no editor de texto, abertura da paleta pré-preenchida sem `processId`, ponte entre perfis no `printup`, limite de 5 etapas e fluxos SIAFI (`print -> solrecfin`, `deducao -> ddf055`).

Copiar subtotais e desconsiderar capturas no `solrecfin`:
- `siafiSolrecfin.test.ts`: cobre botão de cópia de subtotais (linha resumida e rodapé `Subtotal`, copiando valor numérico sem `R$`, sem alternar expansão), caixas para desconsiderar/reconsiderar capturas individuais (recalculando subtotal, contagem ativa e persistência no armazenamento local, mantendo grupo em `R$ 0,00` quando todas estão desmarcadas), ação **Considerar todas** e ausência do texto informativo removido (`O acumulado reinicia`).

Comandos da paleta separados por sistema (SUAP, SIAFI e SIAGES) e encaminhamento sem despacho configurável (`encs`):
- `suapUserPreferences.test.ts`: garante que `PALETTE_COMMAND_SYSTEMS` expõe `suap`, `siafi` e `siages` nessa ordem, que `capa`, `desp`, `acao` e `encs` deixaram os comandos fixos (liberando esses atalhos), e cobre validação de `semDespacho`, `encs` padrão e migração v1→v2.
- `suapPopupTemplates.test.ts`: garante que **Comandos da paleta** renderiza os painéis agrupados por sistema (`SUAP` com 8 comandos, `SIAFI` com 6 comandos e `SIAGES` com 8 comandos) e cobre a edição de `encs` com a opção **Encaminhar sem despacho** em **Encaminhamentos**.
- `suapCommandPaletteGlobal.test.ts`: confirma remoção de `capa`, `desp` e `acao` da paleta `Ctrl+K` (inclusive no destaque de palavra de comando), o destaque dinâmico de `encs` e o envio de `semDespacho: true` no hash para `/processo_eletronico/processo/encaminhar_sem_despacho/*`.
- `suapForwardProcessAutomation.test.ts`: cobre preenchimento de campus, setor e perfil na rota `encaminhar_sem_despacho` mesmo sem campos de despacho e senha.

Observabilidade de uso (site, extensão 1.9.107 e relatório):
- `usageTelemetry.test.ts`: sessão compartilhada entre abas e renovada após 30 min parado, tempo ativo só com aba visível e interação recente, sem sinal vazio em aba parada, agregação de funções/exportações, teto e deduplicação de erros, fim da sessão no logout e falha de envio silenciosa.
- `supabaseFetchObserver.test.ts`: classificação de funções/RPCs/tabelas, exclusão da própria telemetria, resposta intacta, cancelamento e ouvinte quebrado isolado.
- `auditLogLogin.test.ts`: login auditado uma vez por `session_id` do JWT (não a cada recarga/aba) e fallback que prefere auditar.
- `suapUsageTelemetry.test.ts`: contexto por sistema, nome do comando sem dados da página, fila agregada, envio, fila mantida sem login ou com falha, descarte após 7 dias e avisos da paleta e do expansor.
- `usageReportService.test.ts` e `usageObservabilityMigration.test.ts`: planilha do relatório final e contrato da migration.
- PGlite: `node scripts/test-usage-observability-db.mjs` (com `SIAFI_SQL_RUNTIME`) executa a migration e valida gravação, tetos, isolamento entre usuários, IP da auditoria, relatório do superadmin e manutenção.

Tela de configurações da extensão em aba cheia e popup condicional no SIAFI:
- `suapExtensionSettingsTab.test.ts`: cobre abertura em aba cheia (`popup.html?mode=full&sourceTabId=...`) ao clicar no ícone fora do SIAFI, reaproveitamento da aba já aberta via `update-context` sem recarregar nem sobrescrever rascunhos, proteção contra auto-referência quando a própria aba de configurações está ativa, alternância de `chrome.action.setPopup` para `popup.html?mode=popup` em abas do SIAFI (`tabs.onUpdated`/`tabs.onActivated`/`openPopup` com fallback), e expansão `open-full-tab` com validação de origem.
- `suapPopupNavigation.test.ts`: cobre cabeçalho alinhado ao SIAGES web (sem filtro/busca, sem botão **Fechar**, sem `Sessão conectada`, selo `Extensão`, marca clicável levando ao SIAGES, remoção do rodapé e do item `Conta` da sidebar, início em `Atalhos de texto` e migração da chave `account`), abertura via `options_ui` em aba, botão **Abrir em tela cheia** no modo `?mode=popup` preservando a seção ativa, atualização de contexto via `update-context` preservando o formulário digitado e atualizando `sourceTabId` em *Usar documento aberto*, e ausência de `.view-header` (eyebrow, título, descrição e selos) antes dos cards em todas as seções, mantendo títulos acessíveis em `sr-only`.
- `suapPopupAccount.test.ts`: cobre menu do usuário no cabeçalho (`#btn-header-user-menu`, `#header-user-dropdown`, ausência de `Sessão conectada`, abertura/fechamento por clique, clique fora e `Escape`), seletor de campus UASG e saída pelo menu, além de login, erros e visibilidade de sincronização exclusiva do superadmin.
- `suapRdBackground.test.ts`: cobre aceitação de `siages-extension-rd-sync` para `popup.html?mode=full` e `popup.html?mode=popup`, mantendo recusa para origens externas e outros caminhos.
- `suapExtensionPackage.test.ts`: protege ausência de `action.default_popup`, `options_ui.open_in_tab: true`, `chrome?.action?.onClicked`, `setPopup`, `#workspace-header`, ausência de `#btn-close-settings` e `.header-user-session-pill`, `#btn-expand-fullscreen`, `#btn-header-user-menu`, `#header-user-dropdown` e o selo `Extensão`.

Perfil de quem encaminha nos atalhos de encaminhamento (extensão):
- `suapUserPreferences.test.ts`: garante que `encdg` padrão não tem perfil fixo (`papel: ''`) e cobre `parsePapelOrder`, `formatPapelOrder` e `describePapel` para perfil em branco, nomeado e por ordem (`#1`..`#10`).
- `suapPopupTemplates.test.ts`: garante que novos atalhos começam com o perfil em branco, que os perfis carregados do SUAP preservam a ordem original (`1º — ...`) sem valores fixos, que na ausência dos perfis do SUAP o seletor oferece a ordem numérica (`1º perfil no SUAP` .. `10º perfil no SUAP`) e a opção em branco, e que um perfil salvo por ordem continua legível depois que os perfis do SUAP são carregados.
- `suapForwardProcessAutomation.test.ts`: cobre seleção por ordem numérica (`#2`) ignorando o placeholder `---------`, continuidade sem erro nem interrupção quando o perfil não existe, a posição está fora da faixa (`#3`) ou o campo está ausente (deixando a escolha manual), e preservação do campo quando deixado em branco.
- `suapCommandPaletteGlobal.test.ts`: garante que o `encdg` padrão não envia perfil fixo no payload `#siagesEncaminhar=`.

Acionamento global de `Ctrl+K` no Google (Trusted Types CSP) e em páginas com PDF embutido no SUAP:
- `suapCommandPaletteGlobal.test.ts`: cobre abertura e busca no Google mesmo com `Element.prototype.innerHTML` bloqueado por `TrustedHTML`, `trustedTypes.createPolicy` restrito e listener de página na `document`; cobre recuperação automática de foco preso em `<embed>`, `<object>` e `<iframe>` de PDF em `/documento_eletronico/visualizar_documento_digitalizado/*` sem exigir clique fora e sem devolver o foco ao fechar com `Esc`; cobre encaminhamento de `Ctrl+K`/`Esc` em `window !== window.top`, deduplicação entre `keydown` e mensagens `postMessage`/`chrome.runtime.onMessage`, abertura via `#siagesOpenPalette=1` e roteamento de `open-command-palette` no `background.js`;
- `suapExtensionPackage.test.ts`: protege o comando `open-command-palette` (`Ctrl+K` / `Command+K`) e `all_frames: true` nas injeções de `command-palette.js` no SUAP e em `<all_urls>`.

Vínculo de usuário à UASG na extensão e saldo de empenhos por campus (`158366` — Currais Novos):
- `suapCommandPaletteGlobal.test.ts`: verifica que a paleta `Ctrl+K` filtra `empenhos` e `contratos` por `campus_uasg=eq.158366` (ou pela UASG vinculada ao usuário), exibe o saldo disponível das NEs do Campus Currais Novos sem truncamento por outras UASGs e encontra a NE ao digitar número resumido, sequencial com zeros à esquerda (`000110`) ou código completo do SIAFI (`158366264352026NE000110`);
- `suapPopupAccount.test.ts`: cobre a exibição e alteração do seletor **Campus vinculado (UASG)** na conta autenticada do popup;
- `suapExtensionSuapLogin.test.ts`: login pelo SUAP na extensão (authorize com retorno do site e `state` `ext:`, troca do código, múltiplos cliques sem orfanar o primeiro `state`, retentativa quando `chrome.tabs.remove` falha transitoriamente, fallback via `siages-session-bridge.js` inclusive para `state` já consumido ou expirado, recusa de `state` forjado, erro do SUAP) e aproveitamento da sessão do site (`extension-session-handoff`, respeito ao Sair, recusa de outra origem); `SuapCallback.test.tsx` garante que o site não troca o código da extensão, encerra o spinner após timeout com ações de fechar/navegar e responde à confirmação ou erro da extensão na mesma origem;
- `suapExtensionAuth.test.ts`: cobre `get-campus` (`user_campus_preferences`) e `set-campus` (`rpc/set_user_campus_uasg`) no service worker;
- `suapProcessFinanceClient.test.ts`: cobre a propagação de `campusUasg` para `empenhosService.getAll`, `contratosService.getContratos`, `contratosService.getContratosEmpenhos` e `contratosApiService.getContratosApi`.

Lista de credores automática 1.9.92: as regressões ficam em:
- `bolsistasPdfService.test.ts`: ofício eletrônico fictício com nome em linha própria, banco pelo nome, conta `12.345-X` e total declarado;
- `bancoCodigo.test.ts`;
- `lcWorkListBuilder.test.ts`: status, macro, inclusão manual (`buildManualLcGridRow`) e clonagem de lista (`cloneLcGridRowsForCopy`);
- `suapLcAutoBuildService.test.ts`:
  - processo que não é de bolsa;
  - script sem IA;
  - IA por contagem menor e por zero alunos;
  - lista existente preservada;
  - remontar;
  - corrida no índice único;
  - erro da extensão;
  - texto antes de PDF, com PDF irrelevante nunca aberto (regressão do travamento no 505643);
  - PDF que nunca termina, coberto pelo prazo, e PDF escaneado enviado à IA;
  - auxílios estudantis reconhecidos (507441 transporte, 507841 moradia) e a planilha "Folha de pagamento" enviada à IA no lugar do despacho;
- `SuapExtensionProcessInfo.test.tsx`: pedido de documentos, validação de origem, status e remontar;
- `suapProcessDocumentExtension.test.ts`: `dt`/`dd`, `htmlToBlockText`, coleta priorizada, resposta com PDF transferido e card com link e remontar;
- `LC.test.tsx`: `?lista=`, lista inexistente, origem, montagem manual (busca na LC e inclusão direta) e cópia de listas anteriores;
- Deno `_shared/bolsistas_extraction_test.ts`.

Matrícula no lugar do CPF 1.9.94 (processo 507612), regressões em:
- `bolsistasPdfService.test.ts`: matrícula no rótulo `CPF`, rótulo `Matrícula` com nome em `Nome:` e documento com CPF sem usar a busca por matrícula;
- `bolsistas_extraction_test.ts`: matrícula no campo `cpf`, no nome e em campo próprio, sem contar como CPF inválido;
- `suapLcAutoBuildService.test.ts`: CPF e nome resolvidos no SUAP, matrícula não encontrada (linha sem CPF, aviso e pendência) e `beneficiario` só com um aluno;
- `SuapExtensionProcessInfo.test.tsx`: pedido `siages:suap-aluno-request` e resposta inválida ignorada;
- `suapProcessDocumentExtension.test.ts`: `parseAlunoPage` (sem confundir com o CPF do responsável), resposta da ponte com erro 403 e card Beneficiário (lista pendente, um aluno, vários alunos);
- `suapProcessPdfAiConfig.test.ts`: regra de bolsa no `EXTRACTION_PROMPT`.
A estrutura real da página `/edu/aluno/<matrícula>/` ainda não foi conferida com uma sessão logada: o parser cobre `td`/`td`, `dt`/`dd` e `CPF:` no texto.

O parser foi validado no ofício real do processo 505643 (10/10 alunos). O caminho de IA tem só testes com mocks e o smoke test 401 da função publicada; ainda não houve chamada real com documento.

Dedução assistida 1.9.91: regressões focadas verificam extração do valor rotulado de conta vinculada, recusa de valores conflitantes, comparação do processo e da UG, datas inválidas, preservação de campos existentes, situação de item distinta, substituição de elemento durante eventos e ausência de clique em confirmar. O teste do prompt garante Simples desconhecido como null e distinção de alíquota e valor. O preenchimento em SIAFI real e o fluxo das outras situações ainda exigem validação específica.

Catálogo histórico de naturezas de rendimento: `node scripts/test-naturezas-rendimento-db.mjs` executa a migration em PGlite e verifica 47 naturezas, nove conjuntos de alíquotas, 12 páginas, exemplos de conteúdo, leitura autenticada e restrição de escrita e acesso anônimo. A implantação da migration é verificada também com `supabase migration list`.

SIAFI blocos, reconhecimento do progresso: `suapSiafiPopup.test.ts` reabre o popup após preencher o bloco 1 e cobre quatro casos:
- lista regravada com as mesmas linhas e `updated_at` novo mantém `Bloco 2/3 (próximo)`;
- outra aba ou URL do SIAFI mantém o próximo bloco, com aviso de origem;
- linhas alteradas voltam ao Bloco 1;
- progresso no formato antigo continua aceito.
Os dois primeiros falhavam na versão anterior do popup.

SIAFI blocos (1.9.90): 63 testes focados aprovados (popup, favorecidos, pacote e pré-doc); sintaxe e lint aprovados. Novas regressões do popup: lista de blocos e escolha do bloco inicial; aviso ao repetir bloco anterior ao progresso; `Fim da lista alcançado` desabilita o envio até nova escolha; três blocos encadeados em um clique, com progresso salvo em 10, 20 e 21; parada no bloco com pendência; erro no segundo bloco informando o bloco concluído e oferecendo `Retomar da posição 14`. O teste manual de blocos agora desmarca a continuação automática. Suíte completa: 1.639 aprovados e somente as falhas já conhecidas `ManutencaoAdmin.test.tsx:353` e `suapProcessDocumentExtension.test.ts:294`; log em `outputs/siafi-blocos-1.9.90-full-suite.log`. Pacote `outputs/SIAGES-1.9.90.zip`: 43 arquivos idênticos à pasta por SHA-256. Sem operação na aba autenticada, migrations ou Edge Functions. Documentação de fluxo atualizada.

SIAFI Pix carregando (1.9.89): 59 testes focados aprovados (favorecidos, popup, pacote e pré-doc); sintaxe e lint aprovados. Novas regressões: o lote continua quando o SIAFI mantém o menu em Carregando por 9 s e é interrompido sem avançar, com mensagem de 20 segundos, quando o carregamento não termina. As duas falharam com a espera fixa de 4 s da 1.9.88. Suíte completa: 1.631 aprovados e 6 falhas fora do fluxo alterado; repetidos isoladamente, DataContext, EditorDocumentos e ContratosRegression passaram, e restaram as falhas já conhecidas `ManutencaoAdmin.test.tsx:353` e `suapProcessDocumentExtension.test.ts:294`. Logs em `outputs/siafi-pix-loading-1.9.89-full-suite.log` e `outputs/siafi-pix-loading-1.9.89-recheck.log`. Pacote `outputs/SIAGES-1.9.89.zip`: 43 arquivos idênticos à pasta por SHA-256. Sem operação na aba autenticada, migrations ou Edge Functions. Documentação de fluxo atualizada.

SIAFI Pix (1.9.88): 55 testes focados aprovados (favorecidos, popup, pacote e pré-doc). Novas regressões cobrem consulta acionada pelo foco, painel substituído após resposta, interrupção no primeiro menu vazio sem avançar o cursor e resposta explícita sem chaves. A suíte completa não foi repetida nesta correção pontual; a execução anterior está registrada abaixo. Sem operação na aba autenticada, migrations ou Edge Functions. Documentação de fluxo atualizada.

SIAFI moeda (1.9.87): 52 testes focados aprovados, incluindo regressão em que input/change/blur deixam o modelo monetário nulo no desktop e paste o atualiza antes de Confirmar. O motor real extraído do bundle público do SIAFI reproduziu a falha da 1.9.86 e validou a nova sequência em cinco valores, de R$ 0,01 a R$ 1.234,56. A execução local está em `outputs/verify-siafi-currency-engine.cjs`; não envolve autenticação nem confirmação real no SIAFI. Mensagem v3 ignora listeners antigos e permite reinjeção sem recarga.

Validação 1.9.87: sintaxe e lint aprovados. Suíte completa: 1.627 aprovados e as mesmas três falhas da execução anterior (iframe em `suapProcessDocumentExtension`, timeout em `ContratosRegression` e item ausente em `ManutencaoAdmin`); log em `outputs/siafi-currency-1.9.87-full-suite.log`. Pacote `outputs/SIAGES-1.9.87.zip` validado com 43 arquivos idênticos à pasta por SHA-256. Sem migrations ou Edge Functions alteradas.

SIAFI Pix (extensão 1.9.86): 48 testes focados aprovados (favorecidos, popup, pacote e proteção de pré-doc), sintaxe dos scripts e lint dos testes alterados aprovados. A fixture `siafi-favorecido-pix.html` reproduz a estrutura fornecida pelo usuário sem dados pessoais. Suíte geral: 1.623 aprovados, três falhas fora do fluxo alterado: `suapProcessDocumentExtension.test.ts:294` (iframe ausente) e `ManutencaoAdmin.test.tsx:353` (item Refeitório ausente), já registradas anteriormente, e timeout de 5 s em `ContratosRegression.test.tsx:511`. A repetição isolada de Contratos passou nos 12 testes; o timeout não se reproduziu. Logs em `outputs/siafi-pix-full-suite.log` e `outputs/siafi-pix-contracts-recheck.log`. Pacote `outputs/SIAGES-1.9.86.zip`: 43 arquivos idênticos à pasta corrente por SHA-256. Sem migrations/Edge Functions. Não foi possível executar na aba autenticada; a validação do servidor SIAFI permanece manual.

Prioridade das RDs novas (extensão 1.9.80): `suapRdReuse.test.ts` garante a ordem inventário → plano → detalhe da RD nova → relação da atividade com o mesmo nome. O snapshot é publicado ainda na fase de relações, com a fonte oficial, e relido na fase de detalhes. Também garante que as RDs novas são anunciadas como próximas páginas e que `forceFull` não prioriza. `suapRdPopup.test.ts` cobre o texto `RDs novas (prioridade)`. 154 testes de RDs/SUAP passaram; `sync-suap-rds` republicada (401 sem JWT); sem migrations.

Coleta de RDs paralela e sem travamento (extensão 1.9.79): `suapRdExtension.test.ts` cobre leitura paralela de páginas anunciadas (no máximo 4 simultâneas), lotes de até 6 páginas na ordem do servidor, sem leitura duplicada, releitura de página antecipada que falhou, `upcomingRdCaptureUrls` ignorando atividades reaproveitadas e lote interrompido na primeira página fora da ordem. `suapRdBackground.test.ts` cobre o motivo real de falha na aba (`{ error }` devolvido por `capturePage`) e o limite de 90 s do worker para aba que não responde. 79 testes de RDs, pacote, reaproveitamento e sincronização passaram. `sync-suap-rds` publicada e respondendo 401 sem JWT; sem migrations.
Enter no Alt+V (extensão 1.9.93): `suapProcessPastePicker.test.ts` garante que o valor só é colado no `keyup` do Enter, que nenhum evento do Enter chega ao campo de destino, o fallback de 500 ms sem `keyup` (ignorando auto-repeat) e que o comando `open-process-paste` não abre o menu em frame cujo foco está num iframe filho.

Ordem do Alt+V (extensão 1.9.85): `suapProcessRegistrySync.test.ts` cobre a mistura de processos locais e de outros perfis por `openedAt` (e não por `updatedAt`), a publicação de `openedAt` no registro e o valor enviado pela página; `suapProcessPastePicker.test.ts` cobre a ordenação após a chegada dos processos de outros perfis.

Alt+V entre perfis (extensão 1.9.84): `suapProcessRegistrySync.test.ts` cobre estado da consulta (`ok`, `sem-sessao`, `erro` com cópia local), token dentro do prazo da consulta, diagnóstico da última publicação, `get-remote-processes`, `includeRemote: false` e a republicação de abas abertas só com snapshot carregado; `suapProcessPastePicker.test.ts` cobre a abertura com processos locais, a inclusão posterior dos de outros perfis, a faixa de explicação e a ausência de duplicados.

Atalhos no popup (extensão 1.9.83): `suapPopupSnippets.test.ts` cobre listagem e busca sem login, atalhos padrão em perfil vazio, criação com gatilho normalizado, recusa de vazio/sem texto/duplicado, edição com troca de gatilho, remoção e atualização quando os atalhos chegam de outro perfil. `suapExtensionAuth.test.ts` voltou a carregar o `background.js` com `chrome.storage.onChanged` ausente.

Atalhos de texto entre perfis (extensão 1.9.82): `suapSnippetsSync.test.ts` cobre perfil novo recebendo os atalhos personalizados do SIAGES, atalhos locais não sobrescritos pelo conjunto padrão remoto, união na primeira sincronização, envio/recebimento quando só um lado mudou, ausência de sessão, intervalo mínimo de consulta e falha de rede; `suapExtensionPackage.test.ts` protege a importação de `snippets-sync.js` e a versão do manifesto.

Atalhos de texto no editor do SUAP (extensão 1.9.112): `suapExtensionPackage.test.ts` exige `match_about_blank` e `match_origin_as_fallback` na entrada do `text-expander.js` (o TinyMCE 6 do SUAP edita dentro de um iframe `about:srcdoc`); `suapTextExpander.test.ts` cobre a expansão quando o editor insere espaço não-quebrável após o gatilho.

Linhas expansíveis `solrecfin` (extensão 1.9.78): regressão em `siafiSolrecfin.test.ts` garante resumo com três colunas, expansão pela fonte, recolhimento pelo valor e clique na seta sem alternância duplicada. Mantém composição, totais, histórico e estados acessíveis. Os 35 testes de acumulador, paleta global, pacote e encoding passaram; sintaxe e lint dos testes alterados aprovados. No navegador, a prévia com dados fictícios confirmou clique na fonte, Enter para recolher e Espaço para expandir. ZIP 1.9.78: 41 arquivos idênticos à pasta por SHA-256. Sem migrations ou Edge Functions nesta alteração.

Detalhamento `solrecfin` (extensão 1.9.77): `siafiSolrecfin.test.ts` cobre expansão/recolhimento acessível, composição por dia/código/fonte, subtotal, empenho/PTRES/horário de Brasília, exclusão de pendências, histórico, reabertura de dados persistidos, capturas repetidas, registros legados sem identificação e escape de HTML. Os 35 testes de acumulador, paleta global, pacote e encoding passaram; os 19 testes da paleta React também passaram (com avisos de React/fixtures já presentes). Sintaxe do script e lint dos testes alterados aprovados. Prévia conferida no navegador com dados fictícios. ZIP 1.9.77 validado: 41 arquivos idênticos à pasta corrente por SHA-256. Sem migrations ou Edge Functions nesta alteração.

Ingestão dos saldos orçamentários por e-mail: `node scripts/test-email-budget-balances-db.mjs` executa o parser e o dispatcher reais com PostgreSQL/WASM descartável e os índices de campus/PTRES extraídos da migration. Reproduz `42P10` com a chave antiga e valida inserção, atualização, reprocessamento idempotente e preservação de outro campus para conta de descentralizações e crédito disponível. Reutiliza o runtime PGlite em `.codex-temp/rd-sql` (ou `EMAIL_SQL_RUNTIME`).

Dashboard — PTRES `230446`: `Dashboard.test.tsx` verifica que Empenhado, Liquidado e Pago excluem essa origem na visão geral e ao filtrá-la explicitamente, preservando seus empenhos no detalhamento por origem e restaurando os totais ao limpar filtros. O liquidado cobre documentos hábeis, saldo oficial, API de contratos e campo legado. Os mesmos totais alimentam os percentuais, o funil e os velocímetros de execução.

Sessão da extensão 1.9.76 (16/10/2026): `suapExtensionAuth.test.ts` reproduz o payload REST real do Auth (`code:400`, `error_code:refresh_token_not_found`), inclusive quando `error` genérico mascara o motivo. Cobre token reutilizado, sessão ausente/expirada, descarte definitivo sem novas tentativas, novo login, HTTP 429/503 sem logout, recuperação de rede e acesso ainda válido durante indisponibilidade. Os 46 testes focados de autenticação, popup, conferência SIAFI, pacote e encoding passaram. Sintaxe do worker e lint dos testes alterados aprovados. ZIP 1.9.76: 41 arquivos idênticos à pasta por SHA-256. Não há mudança em migrations ou Edge Functions. [Recuperação](../frontend/EXTENSION_POPUP.md#recuperação-de-sessão-1976).

Validação geral 1.9.76: `npm test` terminou com 1540 testes aprovados e três falhas fora da autenticação alterada: retry manual/cache em `DataContext.test.tsx:191`, iframe do teste de cópia CPF/CNPJ em `suapProcessDocumentExtension.test.ts:294` e item de Refeitório em `ManutencaoAdmin.test.tsx:353`. `npm run check` parou no lint por `no-useless-escape` preexistente em `src/utils/nfeChave.ts:57`. O atalho Bun usado por `npm run build` falhou por metadados locais; `node node_modules/vite/bin/vite.js build` e `node scripts/generate-spa-fallbacks.mjs` concluíram com 54 rotas. Esses problemas externos ao fluxo de sessão permanecem registrados, sem correção neste trabalho.

`solrecfin` global (extensão 1.9.75): `suapCommandPaletteGlobal.test.ts` verifica SIAFI sem DH, SUAP, Comprasnet e outro domínio com dados compartilhados, inclusive enquanto a busca remota não responde. `CommandPalette.test.tsx` usa a paleta React real do SIAGES para conferir Ctrl+K nativo, encaminhamento do comando local, fechamento do diálogo original e resumo persistido. `siafiSolrecfin.test.ts` mantém virada diária/histórico, e `suapExtensionPackage.test.ts` cobre manifesto/ponte e exclusões do login.

Validação em 14/10/2026: 65 testes específicos de paleta, acumulador, pacote, captura e encoding passaram; a integração da paleta nativa SIAGES passou isoladamente, sem erros assíncronos após desmontagem. Build concluído com 54 fallbacks. A suíte geral apresentou seis falhas fora dos arquivos alterados nesta correção; `npm run check` apontou `no-useless-escape` em `src/utils/nfeChave.ts:57`. Essas pendências não foram corrigidas neste trabalho. Sem alteração de migrations ou Edge Functions.

printup 1.9.81 (23/10/2026): `siafiUploadBridge.test.ts` cobre normalização de NUP/DH/nome e envio ao caminho `<usuário>/<NUP>/<DH>.pdf` com upsert. Também cobre recusa sem processo, PDF inválido ou sessão, busca por processo com recusa de candidatos ambíguos, reivindicação única, URL do upload (ou pesquisa sem SUAP ID), download e exclusão de linha + objeto ao salvar. No `background.js`, cobre origem SIAFI obrigatória, abertura na mesma janela com SUAP, abertura no foco de janela SUAP em outro perfil, reconferência quando o foco chega antes do PDF (e parada ao sair do Chrome), ausência de consulta fora do SUAP e restrição da página de upload ao próprio processo. `siafiEvidenceCapture.test.ts` verifica nomes iniciados pelo processo, `print`/`printup` na paleta, cópia local, mensagem ao worker, botão **Abrir upload nesta janela**, repetição do modo em Nova captura, falha sem sessão, DH sem processo e `print` sem envio. `suapUploadAutomation.test.ts` anexa o PDF sem seletor, apaga ao salvar, recusa processo diferente no cabeçalho, mantém o seletor no `up` sem captura e não sobrescreve arquivo escolhido. `siafiCapturasCleanup.test.ts` cobre o corte do dia em Brasília, lotes, ordem Storage → linhas, falha parcial e limite de lotes. `node scripts/test-extension-siafi-uploads-db.mjs` valida as duas migrations em PGlite com stubs de storage/vault/cron/net: bucket, policies de caminho, RLS, upsert por DH, limites, reivindicação, candidatos da limpeza restritos a `service_role` e job diário reaplicável sem segredo no texto.

Validação 1.9.81: `npm test` com 1582 aprovados e as três falhas já conhecidas (`DataContext.test.tsx`, `suapProcessDocumentExtension.test.ts`, `ManutencaoAdmin.test.tsx`), fora dos arquivos alterados. Migrations `20261023120000`/`20261023121000` aplicadas no remoto sem as pendentes `20261019*`; `cleanup-siafi-capturas` publicada. A função recusa chamada sem segredo (401); tabela e RPC recusam `anon` (42501). O ZIP 1.9.81 coincide com a pasta por SHA-256 (42 arquivos). Falta validar no navegador real com os dois perfis e a primeira execução do cron.

Alt+V entre perfis 1.9.74: `suapProcessRegistrySync.test.ts` cobre upsert por perfil, identificador de perfil estável, ausência de publicação sem sessão, deduplicação de envios, corte de `dadosCompletos` acima do limite, leitura restrita a outros perfis e à janela de 12 h, cache em falha de rede, prazo da consulta, mesclagem sem duplicatas e, no `background.js`, exibição de processo de outro perfil, publicação no `register-process` e remoção ao fechar a aba. `suapProcessPastePicker.test.ts` verifica o selo "outro perfil". `node scripts/test-extension-process-registry-db.mjs` valida a migration em PGlite: RLS entre usuários, upsert por perfil, carimbo do servidor, limites do payload e bloqueio de `anon`.

Cobertura dos alunos na conferência SIAFI, catálogo `2026-10-14.2`: `siafiChecklist.test.ts` protege processos com dois alunos e apenas um liquidado, o caso inverso, troca de CPF com quantidade/total iguais, ocorrências repetidas, alunos fora da lista de trabalho, evidência fabricada e captura/escopo incompletos. Compara solicitação, autorização do gestor e DH; cobre autorização errada, quantidade solicitada sem CPFs, pedido ausente e quantidade literal ignorada pela IA. Valida alias de captura, índice de citações e resolução do CPF pelo pré-doc da linha RB. Conferência B03/B05 abrange também CPFs solicitados/documentados, mesmo omitidos pela IA. Integração remota optativa: `SIAFI_REMOTE_TEST=1`, `SIAFI_ROSTER_TEST=1`, `scripts/test-siafi-checklist-remote.ts`.

Checklist SIAFI 1.9.73: `siafiChecklist.test.ts` cobre 32 regras, centavos, percentual/arredondamento, parcelas repetidas, omissão por estudante, seleção de notas, citações/host inválidos, fontes históricas, captura parcial e comparação por identidade. `siafiSolrecfin.test.ts` cobre moeda brasileira, classificação EXE/RAP, fonte especial por PTRES, agregação por código/fonte, meia-noite de Brasília, retenção de sete dias, migração de registros existentes e limpeza exclusiva do dia atual. `SiafiChecklist.test.tsx` cobre filtro, conferido sem mudar parecer e feedback. `siafiAnalysisExtension.test.ts` cobre autenticação sob clique e rejeição de frame/origem. Deno valida JWT, processo/lista autorizados, seleção e texto/paginação PDF. `node scripts/test-siafi-checklist-db.mjs` valida migration em PGlite, RLS, claim exclusivo e snapshots/revisões imutáveis. [Operação e homologação](../integrations/SIAFI_CHECKLIST.md).

Comprovantes SIAFI 1.9.70: `siafiEvidence.test.ts` valida plano de abas, extração de inputs/spans/tabelas, formatos, exclusão de segredos, pré-docs, origem/frame/aba ativa do worker e PDF sem cabeçalho/rodapé. `siafiEvidenceCapture.test.ts` cobre comando Ctrl+K → print → Enter sem login/consulta SIAGES, ausência de card automático, janela ocultada nos screenshots, fechamento/foco, restrição a DH HTTPS, prevenção de captura duplicada, cancelamento por Esc, percurso/restauração AJAX, situações múltiplas, pré-docs, janela fixa com body bloqueado, limite inferior de rolagem e PDF sem capa com referências de páginas corretas. `suapCommandPaletteGlobal.test.ts` preserva as demais buscas da paleta; `suapSiafiPredocAlert.test.ts` verifica navegação sem liberar Registrar; `suapExtensionPackage.test.ts` protege carregamento/versão e a exclusão do login gov.br. Operação e validação real: [SIAFI_EVIDENCE](../integrations/SIAFI_EVIDENCE.md).

Retenção de PDFs SUAP (`cleanup-suap-pdfs`): `src/lib/__tests__/suapPdfRetention.test.ts` cobre a reconciliação antes da limpeza, a remoção pelo Storage antes de limpar a referência, o objeto que deixou de ser elegível ou foi regravado, a falha do Storage sem limpar a referência e a falha da reconciliação sem remover nada. `scripts/test-suap-pdf-retention-db.mjs` ainda testa o desenho anterior (`touch_suap_process_pdf`, migration `20261019110000`), removido do banco remoto; o SQL atual (prazo de 72 horas, PDFs em uso e trabalhos interrompidos) deve ser conferido no ambiente remoto. Contrato: [SUPABASE_FUNCTIONS](../ops/SUPABASE_FUNCTIONS.md#cleanup-suap-pdfs).

Indisponibilidade do Supabase e concorrência do inventário SUAP:

- `suapProcessInventoryConcurrency.test.ts`: duas sincronizações do mesmo processo convergem para uma linha, preservam extração/PDF, deduplicam entrada e isolam tenants.
- `dataReadAvailability.test.ts`: as sete leituras centrais não repetem REST após timeout nem depois de um resultado vazio válido.
- `supabaseRest.test.ts`: fallback mantém JWT/campus e interrompe leitura se a sessão falhar; fetch tem prazo máximo.
- `DataContext.test.tsx` e `DataAvailabilityBoundary.test.tsx`: falha inicial não é apresentada como orçamento zerado; erro de atualização mantém cache, recuperação manual limpa o aviso e páginas de importação permanecem acessíveis.
- `CommandPalette.test.tsx` e `suapCommandPaletteGlobal.test.ts`: busca nativa não consulta contratos enquanto fechada e consulta local da extensão só seleciona colunas existentes.

Central de notificações (web e mobile): `NotificationCenter.test.tsx` e `mobile-notifications.test.ts` protegem ordenação cronológica entre categorias, prioridade de emissão sobre importação/número, limite aplicado após a ordenação, desempates estáveis e fallback de datas. A suíte web também verifica novos eventos após marcar todos como lidos e mantém as regressões de navegação; a suíte mobile usa Supabase simulado para preservar filtros, 20 registros por categoria e limite total de 60. A integração opcional `mobile-api-services.integration.test.ts` verifica ordem decrescente e limite com dados reais.

A regressão de 13/10 cobre emissão provisória SIAFI (`YYYY-01-01` + ano da NE + marca de sincronização): ordenar/exibir pela criação sem renovar a leitura em sincronizações de saldo. Datas manuais de 1º de janeiro e outras emissões reais permanecem prioritárias. O mock mobile respeita ordenação e limite do servidor, garantindo que uma entrada recente fora dos 20 candidatos por emissão seja recuperada pela consulta por criação, deduplicada e incluída entre os 20 empenhos finais.

Design system Céu (base Paretto):

- `src/__tests__/designSystemTokens.test.ts` garante tema único (sem `data-suap-theme` nem `SuapThemeSwitcher`), a paleta clara azul-céu no `:root` (navy restrito ao painel do login), Manrope + IBM Plex Mono em `index.css`, `tailwind.config.ts` e `index.html`, botões com `rounded-lg` e ação principal em `primary`, e a ausência do mascote do Paretto.
- `src/__tests__/indexHtmlLanguage.test.ts` garante `lang="pt-BR"`, `translate="no"` e `<meta name="google" content="notranslate">` no `index.html`, evitando que a tradução automática do Chrome troque rótulos da interface (ex.: "Dashboard" virando "Painel" e "Planejamento" virando "Ó" na sidebar).
- `src/components/__tests__/Layout.test.tsx` confirma que o menu do usuário não oferece mais seletor de temas.
- `src/components/design-system/__tests__/RouteLoadingFallback.test.tsx` cobre `AppSplash` (tela de abertura, mensagem só em `sr-only`), `PageLoadingSkeleton` (esqueleto com rótulo `sr-only` e blocos `aria-hidden`) e `LoadingState`, todos com `role="status"` e `aria-busy`.
- `src/components/__tests__/Layout.test.tsx` também cobre o cabeçalho automático (`AutoPageHeader`: módulo + título da rota), a supressão dele quando a página declara `PageHeader` e a ausência de título visível nas telas do módulo Orçamentário; `DashboardCurrentTab.test.tsx` cobre a linha única de indicadores e o card Liquidado / Pago; `Dashboard.test.tsx` garante que as visões Orçamento, RAP e Contratos aparecem uma única vez.

Requisições de Compra:

- A RLS e os vínculos `requisicao_compra_itens`/`requisicao_compra_empenhos` devem permitir que usuários do grupo `fiscais-de-contratos` visualizem as requisições e seus detalhes; o slug legado `fiscal-contratos` também deve continuar funcionando.
- Isolamento por campus em requisições de compra (`requisicaoCampusScopeMigration.test.ts`, `requisicoesCompra.test.ts`, `NotificationCenter.test.tsx`, `mobile-notifications.test.ts`): `requisicoes_compra.campus_uasg` isola leitura/escrita na RLS e em `save_requisicao_compra` (removendo `requisicoes_compra_rls_org` legada); `requisicoesCompraService`, `/requisicao-compra`, `NotificationCenter` (web, com `queryKey` por `campusUasg`) e `mobile/src/services/api.ts` filtram explicitamente por `campus_uasg` sem vazamento ao trocar de campus.
- Usuários que visualizam o menu `refeitorio` devem visualizar a lista completa de requisições do próprio órgão e seus itens/empenhos vinculados, sem ganhar permissão de escrita.
- Validar que a correção de autorização não altera nem remove as requisições existentes, incluindo seus itens, empenhos vinculados e status.

Contratos via Comprasnet:

- regras puras de vigencia derivada devem cobrir maior `vigencia_fim` do historico, aditivo vencido sem renovacao, rescisao/cancelamento e fallback sem historico
- a sincronizacao deve ter regressao garantindo que contratos retornados pelo endpoint de "ativos" nao aparecem como ativos quando o historico esta vencido
- contratos da UG `158155` devem ter teste de escopo: entram somente com evidencia operacional estruturada do campus `158366`
- a UI de contratos deve testar que o upload manual XLSX nao aparece, que o status da ultima sincronizacao e exibido ao superadmin como `Atualizado em ...` (sem exibir `Falha na atualização` mesmo quando o registro retornado tem `status: 'error'`) e que a lista usa `situacao_derivada`
- `contratosApiSyncRun.test.ts` deve cobrir que `contratosApiService.getLastSyncRun` prefere a ultima execucao `success`/`partial_success` quando a mais recente falhou, mantendo `running` em andamento e fallback para a execucao mais recente quando nao houver sucesso anterior
- `contratosApiMappers.test.ts` deve cobrir numeros brasileiros e decimais com ponto retornados pela API, incluindo `quantidade` e `quantidade_faturado`, para impedir que a normalizacao infle valores e interrompa a sincronizacao

Pregoes via PNCP:

- helpers devem cobrir normalizacao de `numeroControlePNCP`, UASG, datas e valores do payload PNCP
- helpers devem cobrir o catalogo interno de UASGs IFRN com CNPJ e aliases compartilhados por uma mesma UASG
- a divisao de periodos deve garantir janelas de ate 365 dias
- a montagem da consulta institucional deve manter o CNPJ IFRN sem restringir UASG e sem enviar `tamanhoPagina`, rejeitado pelo PNCP
- helpers devem cobrir a URL de itens PNCP e a correspondencia textual normalizada em `raw_data.itens`
- helpers devem cobrir item e resultado no formato real do PNCP (`mapPncpItem`, `mapPncpResultado`), a regra de quando reler itens (`compraPrecisaSincronizarItens`), a fase do pregao (`getFasePregao`), a economia so nos itens com resultado (`calcularEconomia`) e o horario da sessao formatado como no edital
- o service deve cobrir a juncao de itens com resultados (`mergePregaoItens`)
- a UI deve testar: abertura no campus do usuario com indicadores, agenda dos proximos 15 dias e hora da ultima sincronizacao; ausencia de botoes manuais de atualizar/sincronizar; indicadores como atalho de fase; opcao `Todo o IFRN`; painel lateral com resultado por item, ata gerada e link `Ver saldo` para `/atas-registro-precos?ata=...`
- a tela de Atas deve abrir direto o detalhe quando recebe `?ata=`
- fase 3: helpers devem cobrir o numero NNNNNAAAA do Portal (`buildPortalLicitacaoNumero`), valores em formato brasileiro (`parsePortalValor`), o `EmpenhoComprasDTO` com UG emitente (`mapPortalEmpenhoLicitacao`), o empenhado das atas (`valorEmpenhadoDe`) e o a empenhar do pregao (`mapPregaoExecucao`); a UI deve mostrar empenhado, a empenhar e a origem do vinculo no painel do pregao homologado
- a navegacao deve manter `/licitacoes-pregoes` como tela de producao acessivel ao grupo `Diretores`
- minutas de ARP (`ataRegistroPrecosMinuta.test.ts`): agrupar itens pelo vencedor ignorando item sem resultado, CATMAT do `raw_data.itens`, proximo numero de ata da UASG no ano, preenchimento do modelo AGU real em `public/modelos` (redacao preservada, alternativas `OU` resolvidas, sem comentarios/partes de comentario, sem texto vermelho, rodape do modelo retirado) zip com uma minuta por fornecedor e qualificacao do fornecedor pela BrasilAPI (`mapCadastroBrasilApi`: endereco, contatos, representante pelo QSA, campos amarelos quando a consulta falha); a UI deve testar o botao `Gerar minutas de ata` no painel do pregao SRP e o download do arquivo
- cadastro dos campi (`campiCadastro.test.ts`): CNPJ das filiais com digito verificador, sementes da migration (24 campi, 19 CNPJs), associacao filial→campus pelo nome fantasia (Zona Norte, Central, Cidade Alta, Sao Goncalo, matriz = Reitoria) e pelo municipio, endereco por extenso e `atualizarCampiPelaReceita` gravando so no campus certo; a minuta de ata deve sair com CNPJ e endereco do campus quando cadastrados
- minuta de contrato por modelo (`minutaContrato.test.ts`): valor por extenso, variaveis do pregao/fornecedor/BrasilAPI, `renderMinutaContrato` (negrito, `[[ ]]` opcional, `#`/`##`, `{itens}` em tabela com HTML escapado, variavel vazia como `[rotulo]`, padrao sem `{variavel}` sobrando) e espelho `minuta-modelos.js` (mesmas variaveis e texto padrao, validacao e REST de `extension_minuta_modelos`); a UI deve testar `Gerar minuta de contrato` (botao junto dos links do pregao, sem texto explicativo; fornecedores em lista com checkbox, uma minuta por marcado, abas no editor e Baixar todas; modelo e CNPJ do campus so na janela seguinte, sem endereco na tela) com o modelo do usuario, o editor, o download `.doc` e `Criar no SUAP` (URL de clone com o `suap_modelo_id`, assunto e HTML; `suapCloneAutomation.test.ts` cobre `buildSuapContratoCloneUrl` e o `clone-document.js` aceitando `contrato`)

Atas e ARP:

- helpers devem cobrir normalizacao de ata, item, unidade participante e adesao
- a UI deve testar lista, drawer de detalhes, UASG digitada, botao `Buscar ARP`, recarregamento do cache local mesmo quando a API externa falhar, busca de vinculo `Participante` via cache IFRN, busca de vinculo `Aderente` com UASG alvo separada, botao `Sincronizar UASGs IFRN` e continuidade do lote quando uma UASG falhar
- a busca local deve cobrir descricao/codigo do item e fornecedor materializados, exibindo a correspondencia e indicando atas ainda sem itens carregados
- a contagem de participantes deve usar texto claro (`participante(s)`) e manter hover com as UASGs participantes materializadas
- a navegacao deve manter `/atas-registro-precos` como tela de producao acessivel ao grupo `Diretores`

Almoxarifado:

- regras puras devem cobrir situação do saldo e requisitos de origem/destino;
- integração deve cobrir idempotência, concorrência, saldo negativo, bloqueio e isolamento RLS;
- o fluxo deve proteger entrada, saída, transferência e custo médio da origem;
- a UI deve cobrir estado vazio, filtros, cadastro de item e lançamento de movimento.

## Piloto SUAP por PDFs individuais

Cobertura mínima obrigatória do piloto manual:

- parser do HTML e classificação em português com variações de acento; documentos desconhecidos devem permanecer incluídos;
- associacao estrutural de tabelas a dimensoes (fixture com AD e TI), incluindo execucao no parser linkedom da Edge Function;
- limite de quatro downloads concorrentes, falha de download registrada por título/erro e prioridade da primeira extração com os PDFs úteis já disponíveis; o PDF completo só pode ser enfileirado depois como complementação de resultado incompleto ou sem nota fiscal utilizável;
- bloqueio de URLs externas, caminhos de documento sem `?original=sim` e par?metros arbitr?rios no `suap-proxy`;
- migration com inventário e histórico isolados por `tenant_id` e RLS; endpoint deve validar os IDs contra o processo/tenant antes de enfileirar;
- regressão do PDF completo, extensão SUAP, Editor de Documentos, PDFs pesados por blocos e múltiplas notas fiscais.

Rollout: executar A/B manual em 10 processos de pagamento representativos. Promover a estratégia apenas se a mediana até `success` ou `incomplete_extraction` reduzir pelo menos 40% e os campos relevantes permanecerem iguais ou mais completos após revisão humana.

## Revisão inteligente de TR e ETP

- `suapDocumentReview.test.ts` cobre classificação por acento/caixa/sigla, rejeição de aprovação/anexo, normalização de resposta e allowlist de fontes.
- `suapExtensionDispatch.test.ts` cobre origem, janela, processo, documento, caminho `?original=sim` e correspondência do PDF ao documento selecionado.
- `suapProcessDocumentExtension.test.ts` cobre ícone dentro do card, ausência de falso positivo e idempotência após nova varredura.
- `SuapExtensionDocumentAnalysis.test.tsx` cobre contexto, sessão, solicitação do PDF, chamada da função, achado com fonte, acordeão inicialmente fechado, ações de baixar/imprimir, alternância claro/escuro e ausência de edição automática.
- `suapDocumentReviewExport.test.ts` cobre a geração do HTML independente da análise e o escape do conteúdo textual.
- O mesmo teste simula o worker do pdf.js desanexando o `ArrayBuffer`; o fluxo deve preservar uma cópia para a contagem de páginas e outra para a codificação do PDF.
- Antes do deploy, validar manualmente um TR, um ETP, um termo de aprovação, um PDF inválido, sessão ausente, documento acima de 20 MB e PDF acima de 200 páginas.

## Regressao da extensao Comprasnet ETP

- `comprasnetEtpQuestionnaire.test.ts` protege o questionário geral e a exclusão de campos estruturados.
- `comprasnetEtpPreferences.test.ts` verifica normalização, limites e que processo, anexos e rascunhos não integram a preferência persistida.
- `comprasnetEtpContentScript.test.ts` verifica injeção única, preservação do `body`, leitura do CKEditor, aplicação exclusiva da seção aberta e ausência de acionamento de `Concluir ETP`.
- `comprasnetPredocAlert.test.ts` verifica a diferença entre pré-doc vazio e preenchido no formulário de apropriação, incluindo favorecidos e deduções, bloqueio de abas, confirmação, apropriação e saída do navegador somente quando a aba de pagamento está ativa.
- `suapExtensionPackage.test.ts` verifica o manifesto, a rota oficial do Comprasnet, o CSS isolado e os scripts da extensão.
- A validação manual deve cobrir seção atual, prévia completa como referência, aplicação de uma única seção, campo preenchido, campo vazio, sessão expirada, autosave ausente, persistência apenas das preferências, anexos e viewport estreito.

## Regressao da extensao Suape

A pasta corrente e centralizada por `src/test/extensionFixtures.ts`. As suites `suapExtensionPackage`, `suapCommandPaletteGlobal`, `suapProcessDocumentExtension`, `suapTextExpander`, `suapExtensionDispatch`, `SuapExtensionProcessInfo`, `suapPlanContentScript` , `suapCloneAutomation` e `suapUploadAutomation` protegem manifesto e rotas, painel de processo, bridge segura, sincronizacao, Financeiro, atalhos, popup, Plano de Atividades , clonagem e upload de documentos externos. `suapScheduledProcessSync` cobre os horarios de dias uteis, as duas caixas padrao, extracao de processos do HTML, deduplicacao e deteccao de sessao SUAP expirada; `suapCommandPaletteGlobal` protege as consultas SUAP e a navegacao da paleta fora do SUAP, mantendo o comando de sincronizacao imediata oculto em paginas externas.

- `suapUploadAutomation.test.ts` valida o preenchimento automático de upload de documento externo no SUAP (`/processo_eletronico/documento_upload/*`), cobrindo leitura de payload via hash `#siagesUpload=` e storage, seleção por texto normalizado de Tipo de Conferência (`#id_tipo_conferencia`), sincronização nativa e de Select2 v3/v4 em Tipo de Documento (`#id_tipo`), seleção do Tipo como Select2 AJAX via `select2-bridge-main.js` (busca na fonte AJAX do widget e uso do ID real), ausência de opções inventadas com o texto como valor e aviso quando o tipo não é encontrado; após o preenchimento, abertura do seletor de arquivo direto quando há gesto do usuário ou, sem ele, foco no campo de arquivo com botão "Escolher documento (Enter)" e Enter interceptado, removidos ao escolher o arquivo, preenchimento de Assunto (`#id_assunto`), disparo de eventos DOM e remoção do hash da URL.
- `suapProcessFinanceClient.test.ts` confirma que o cliente efemero da extensao percorre toda a cadeia financeira, sem retorno acidental ao cliente Supabase global.
- `SuapExtensionProcessInfo.test.tsx` confirma que o mesmo cliente chega ao resumo financeiro, o snapshot inicial reflete dados da página, customMappings sincronizados do portal são mesclados com prioridade e o fluxo de mapeamento (ex.: Bolsas) é selecionado e mantido com fidelidade; `suapProcessDocumentExtension.test.ts` garante a captura de dados do DOM no contexto, delegação de abertura de abas ao background imune a popup blocker e que falhas e timeouts substituem o carregamento por mensagem acionavel.

- `suapExtensionPackage.test.ts` protege a configuracao da paleta global: ela cobre `<all_urls>` exceto SIAGES, SUAP e `acesso.gov.br`, incluindo Comprasnet; a paleta nativa do SIAGES e a paleta especializada do SUAP continuam sem duplicacao, e telas/acoes da extensão apontam para a origem publica do SIAGES. `suapCommandPaletteGlobal.test.ts` valida as consultas e URLs oficiais do SUAP fora do SUAP; a busca global `condh` por CPF/CNPJ ou número RP/NP, resumo e paginação na paleta, detalhamento financeiro, aplicação da permissão de tela e bloqueio sem acesso; e a navegação SUAP com Enter/Ctrl+Enter, mantendo a sincronizacao imediata restrita. `LiquidacoesPagamentos.test.tsx` cobre o preenchimento via fragmento legado e a abertura dos detalhes; `CommandPalette.test.tsx` cobre a consulta na paleta nativa.

- `suapExtensionAuth.test.ts` cobre a sessão persistente da extensão: renovação concorrente serializada, recriação idempotente do alarme, preservação em falha transitória, revogação definitiva e logout durante uma renovação. As respostas públicas do worker não podem conter `refreshToken`; `suapExtensionPackage.test.ts` garante esse contrato nos scripts distribuídos.

- No Plano de Atividades concluído 8, cobrir a ordenação nos cabeçalhos das tabelas originais e o checkbox `Exibir somente atividades com saldo` inserido no card nativo de filtros, sem esconder linhas com saldo positivo.

- `suapProcessDocumentExtension.test.ts` cobre a restauração do snapshot e do resumo financeiro ao navegar de um processo para o documento SUAP relacionado, o alinhamento dos controles de minimizar/maximizar na mesma linha do título "SIAGES", a inicialização da extensão minimizada por padrão em páginas de visualização de PDFs digitalizados (`/documento_eletronico/visualizar_documento_digitalizado/<id>/`) sem sobrescrever a preferência global persistida do usuário, a exibição simplificada da aba de IA contendo apenas o botão de ação direta ("Gerar documento"), a funcionalidade de colapsar e expandir seções, a remoção do item Caixa na seção Processo e posicionamento da seção Caminho do Processo como última seção do painel de resumo, o ajuste manual interativo da etapa atual do processo, bem como a exibição e o acionamento do botão de check discreto na etapa atual para disparar automações configuradas com avanço de etapa e notificação toast.
- `suapProcessFlow.test.ts` cobre o fluxo BPMN, propagação das definições de automação das etapas do mapeamento e preservação de metadados operacionais.
- `suapSiafiFavorecidos.test.ts` cobre o HTML real sanitizado do SIAFI, valores vivos dos inputs, moeda com vírgula/máscara, Pix selecionado/único/ausente/ambíguo, painel local ou no body, consulta assíncrona do CPF, confirmação por linha, falha parcial, concorrência, retomada por CPF, prevenção de duplicatas visíveis, limite de dez e reinjeção v3 sem recarga.
- `suapSiafiPopup.test.ts` cobre listas autenticadas, identificação e reinjeção no frame correto, mensagem v3, blocos de dez, persistência somente do progresso processado e conclusão das linhas abertas após o fim dos blocos, sem avançar o cursor.
- `suapSiafiPredocAlert.test.ts` cobre a detecção de pré-doc ausente em qualquer linha de favorecido ou dedução, o bloqueio das abas internas e de `Registrar Alterações`, a exceção de `Verificar Consistência`, a decisão de permanecer/continuar e o alerta nativo de saída do navegador.
- A validação manual do Comprasnet deve usar uma fatura com pré-doc vazio e depois preenchido: na rota de alteração da apropriação, a célula passa a exibir o controle de remoção após o preenchimento. O alerta deve proteger a troca de abas, `Confirmar Dados de Pagamento`, `Apropriar SIAFI`, links e saída do navegador, sem bloquear o próprio fluxo de edição do pré-doc.
- `suapClickHints.test.ts` cobre a ativação por `Ctrl+;`, filtragem dos códigos (inclusive mantendo `Ctrl` pressionado para compor o atalho de saída), execução com `Enter`, foco de campos, clique com modifier em botões e abertura de links em nova aba com `Ctrl+Enter` (resolvendo elementos filhos e URLs relativas); `suapExtensionPackage.test.ts` protege a ponte com o service worker.
- A validação manual da extensão 1.9.87 deve usar a lista salva correspondente à página SIAFI: testar Pix único, sem Pix, chave já selecionada, valor com vírgula, falha da confirmação e “Concluir linhas abertas” em formulário semi-preenchido. Conferir os totais e o retorno do servidor após cada linha. Não recarregar a página; atualizar somente a extensão e abrir seu popup na aba SIAFI. O teste local usa DOM/servidor simulados e não comprova a execução autenticada.
- A validação manual da extensão 1.9.46 deve usar uma edição de DH com pré-doc vazio e outra com pré-doc preenchido, incluindo ao menos uma dedução: o aviso de pendência deve aparecer somente quando a aba ativa for `Dados de Pagamento`; em `Dados Básicos`, `Detacustos` e demais abas, `Registrar`, `Registrar Alterações`, `Salvar Rascunho`, cancelar, links e a saída do navegador devem permanecer livres. Na aba `Dados de Pagamento`, `Confirmar` e `Descartar` das listas de favorecidos e deduções devem funcionar para liberar seus botões `Pré-Doc`; `Registrar`, `Registrar Alterações`, `Salvar Rascunho`, cancelar ou usar um link deve oferecer permanecer na página ou continuar; `Verificar Consistência` deve continuar disponível; voltar, recarregar e fechar a guia devem usar o alerta nativo do navegador. Com múltiplos favorecidos ou deduções, basta uma linha sem pré-doc para bloquear a saída. No SUAP, abrir o detalhe de um empenho pela paleta `Ctrl+K` deve manter os quatro cards de valores em uma linha no desktop, em duas colunas em janela estreita e em uma coluna no celular.
- `suapForwardProcessAutomation.test.ts` valida o atalho `encdg`: leitura restrita do payload `#siagesEncaminhar=`, preenchimento de despacho (com parágrafos preservados), autocompletar, Campus/Setor Select2 (opção criada quando ausente), Perfil por texto, foco na senha sem preenchê-la, aviso com o setor escolhido e aviso quando o perfil não existe. `suapCommandPaletteGlobal.test.ts` cobre `encdg <id>` gerando a URL com o payload e os atalhos de encaminhamento/upload configurados no popup, inclusive alterados com a página aberta, além dos atalhos de upload (cada um com os próprios valores; `upload <id>` usa o primeiro) e do atalho de documento que abre `clonar_documento/{modelo}/#siagesClone=` com assunto e texto.
- `suapCommandPaletteGlobal.test.ts` também cobre comandos visíveis enquanto os dados do SIAGES carregam, atalho exato primeiro (`deducao`, `dob035`, `ddf055` e atalho personalizado do DDF055 abrindo `SiagesDeducoesAssistidas.open`) e aviso de comando de outro site (`sincronizar` fora do SUAP); `siafiEvidenceCapture.test.ts` confere que `print` fora de um DH só mostra o aviso e não captura. `suapUserPreferences.test.ts` valida `user-preferences.js` (atalhos personalizados dos comandos fixos da paleta, padrões, normalização, atalhos reservados ou repetidos entre as três listas, migração do upload único para `up`, atalhos de documento, limite de 15 atalhos e de 8 KB). `suapPopupTemplates.test.ts` valida a seção **Modelos e preenchimentos** do popup: uma linha por atalho com Editar e Excluir, criação, edição do atalho e do nome, exclusão e desfazer em Encaminhamentos, Uploads e Modelos de documentos. Também cobre o `encdg` de fábrica apontando para a DG do campus vinculado (IDs buscados nas listas do SUAP), o `encdg` editado que não muda, a restauração com o campus configurado e a Reitoria sem destino automático.
- `suapCommandPaletteGlobal.test.ts` (extensão 1.9.53) cobre o acionamento de atalhos de processo com ID explícito (`up <id>`, `enc <id>`, `<id> <cmd>`, `<id>`), a normalização para URLs absolutas do SUAP fora do domínio, a ativação da automação de upload de documentos (preenchimento dos campos tipo de conferência, tipo e assunto via `#siagesUpload=` e persistência em `sessionStorage`), e a injeção dos badges `.suape-process-id-badge` na Caixa de Processos do SUAP com clique para cópia para o clipboard e `Alt+Clique` para navegação direta com automação.

Antes de publicar uma nova versao, execute as suites focadas, `src/__tests__/encoding.test.ts`, `npm test`, `npm run build` e `npm run check`; em seguida compare os arquivos do diretorio da extensao com o ZIP gerado.

### Validacao da versao 1.9 em 2026-08-02

A correcao de compatibilidade do login foi publicada no pacote como `1.9.2`, permitindo confirmar no cabecalho da extensao que o Chrome descartou a versao anterior mantida em memoria. O fluxo tambem trata `401` do Supabase como credencial SIAGES recusada, sem confundir falha de rede com erro de botao.

- 43 testes focados da extensao, bridge, pagina SIAGES, Plano de Atividades, popup, atalhos e clonagem: aprovados; as regressões incluem a blindagem de layout dos formularios, cards de atalhos e titulos das abas contra CSS global do SUAP, alem da persistencia da sessao autenticada, consistencia da chave anonima entre os scripts e mensagem explicita para respostas `401` ou matricula usada no lugar do e-mail do SIAGES;
- teste de encoding: aprovado;
- `npx tsc --noEmit`: aprovado;
- `npm test`: aprovado;
- `npm run build`: aprovado;
- ESLint dos arquivos alterados: aprovado;
- pasta 1.9 e ZIP: nove arquivos comparados por SHA-256, sem divergencias;
- `supabase migration list`: historico local e remoto alinhado;
- `supabase functions deploy process-pdf`: deploy de validacao concluido no projeto vinculado;
- `npm run check`: bloqueado no lint global por cinco erros preexistentes fora do escopo, em `AuditLog.tsx`, `ControleOrgaos.tsx` e `supabase/functions/pesquisar-precos/index.ts`; as etapas de testes e build foram executadas separadamente e aprovadas.
Tambem validar o quadro Resumo financeiro por dimensao abaixo da Legenda, com uma linha por dimensao e os quatro totais financeiros.

## Sincronizacao SUAP -> Campus

Os testes do parser cobrem acentos, moeda brasileira, IDs de atividades e linhas ocultas. A suite de unidades cobre as 44 opções do seletor, round-trip das URLs, a URL legada sem query de Currais Novos, UASG-pai, unidades sistêmicas e rejeição de parâmetros inválidos. A suite de serviço cobre sincronização individual com UASG, lote completo, retomada por `batchId`, prévia de lote, aplicação individual e `apply-batch`. A suite de isolamento verifica chave composta, snapshots e diffs delimitados por `suap_unit_code` + `campus_uasg`, blocos de lote limitados para evitar timeout e lock global. A suite de segurança cobre a permissão exclusiva do caminho canônico do Plano 8 no proxy. O fluxo remoto deve ser validado com HTML fixture para prévia, aplicação idempotente, alteração de valor, nova atividade, arquivamento e falha sem commit parcial.

A leitura do planejamento tem regressão específica para Currais Novos: unidades SUAP `19`, `36`, `25` e `29` compartilham o UASG `158366`, mas somente a unidade ativa pode compor seus indicadores; linhas `sync_active = false` também não podem ser somadas. O teste cobre o caminho principal do Supabase e o fallback REST, preserva atividades manuais e mantém registros legados sem `suap_unit_code` como unidade `19`.

- O popup na aba SUAP deve usar `chrome.scripting.executeScript`, enviar `action: "sync-html"` com HTML e `sourceUrl`, e nunca inserir linhas diretamente.
- O popup, ao solicitar o lote sem conexão backend, deve reutilizar o `sessionid` da aba autenticada via `chrome.cookies.get`, chamar `connect-cookie` e repetir `sync-all`, sem escrever o cookie no log.
- Apos uma previa, o popup deve exibir `Aplicar atividades desta unidade` (ou `Aplicar atividades das unidades conferidas` para o lote), enviar `action: "apply"` com o `runId` persistido (ou `apply-batch` com `batchId`) e ocultar o botao somente apos sucesso.
- Na aba Campus, o popup pode reenviar `siages:suap-plan-sync-request`; a sincronizacao automatica deve continuar funcionando sem extensao.
- Testar HTML ausente, URL externa, HTML acima de 15 MB e resposta 401/500 com mensagem segura.
- Verificar que a Edge Function consegue interpretar o HTML no runtime Deno sem depender de DOMParser global.

- A revisão de documentos SUAP também testa persistência em suap_document_reviews, carregamento pelo modo latest e presença dos dois ícones no card: gerar e consultar a última análise salva.

## Sincronização de contratos PNCP

As regressões `pncpSync`, `pncpContratos`, `pncpInstrumentosCobranca`,
`ContratoApiDetailsSheet` e `Contratos` cobrem paginação, renovação, identidade,
erro HTTP/banco, timeout legível em português em `requestPncpJson` (preservando
`AbortSignal` externo), normalização de erros legados via `formatPncpSyncError`,
sucesso parcial, persistência no servidor, respostas atrasadas na UI, distinção
explícita entre sincronização Comprasnet e consulta PNCP e o fluxo do botão
**Tentar novamente no PNCP** no detalhe do contrato.
Ver [cenários e validação remota](../ops/PNCP_CONTRACT_SYNC.md).

## Escopo IFRN por campus

- o catálogo mantém 19 UASGs e o padrão `158366`
- a preferência do usuário persiste via RPC e rejeita UASG fora do catálogo
- chaves de query e serviços carregam a UASG ativa, sem fallback silencioso para Currais Novos
- contratos da Reitoria entram somente por empenho/fatura do campus selecionado; os detalhes filtram itens financeiros relacionados
- a migration `20260907150000_add_user_campus_scope.sql` deve ser validada com métricas pré/pós de Currais Novos, ausência de nulos e teste RLS entre dois campi
- importacao de descentralizacoes por favorecido: cada linha vai para o campus da coluna `NC Item - Favorecido`, `DETALHAMENTO DE CREDITO` nunca entra, favorecido `-8`/fora do IFRN e ignorado, usuario comum so grava o proprio campus e reimportar nao duplica Currais Novos (`descentralizacoesImport.test.ts`, `emailCsvIngestion.test.ts`, `ImportacaoDados.test.tsx`)
- NCs distintas com mesma data/PI/PTRES/natureza/valor no mesmo campus nao podem ser descartadas como duplicatas (a primeira importacao real perdeu 72 linhas assim; `ImportacaoDados.test.tsx`)
- na mesma importacao a gravacao e em lote (200 linhas por requisicao, por campus, `descentralizacoesService.createMany`); lote barrado por duplicata (`23505`) e refeito linha a linha e so as duplicadas ficam de fora; qualquer outro erro do Supabase aborta mostrando o motivo real (antes aparecia so "Falha ao processar descentralizacoes") (`ImportacaoDados.test.tsx`)
- no painel da PROAD, cada campus do mapa "Execução por campus" abre `/painel-campus/:uasg` só para o escopo PROAD ou superadministrador (a PROAD não é clicável e a rota segue a permissão do Dashboard), e o cabeçalho da tabela permite ordenar crescente/decrescente por **Campus**, **Empenhado / Descentralizado** e **Liquidado / Descentralizado** mantendo campi sem dados ao fim nas colunas percentuais (`DashboardCampiHeatmap.test.tsx`, `PainelCampus.test.tsx`)
- na consulta de um campus pela PROAD, empenhos, descentralizações e as demais telas orçamentárias mostram os dados do campus consultado; ir ao painel da PROAD ou a telas fora dessa lista encerra a consulta, a consulta sobrevive à recarga, a Reitoria não é consultável e quem está fora do escopo PROAD não consulta nem pelo endereço; não há faixa "Consultando o painel do campus", só a trilha PROAD › campus › tela (`CampusConsultaContext.test.tsx`)
- a matriz "A descentralizar por campus e PTRES" subtrai o descentralizado do planejado por campus e PTRES, separa custeio e capital pelo GND da origem do SUAP e pela natureza da nota, usa o saldo da conta quando importado e exclui Reitoria, folha da DIGPE e PTRES 230446 (`saldoADescentralizar.test.ts`, `DashboardSaldoADescentralizar.test.tsx`)
- a matriz "A descentralizar por campus e PTRES" usa só três cores (verde recebeu tudo, amarelo falta receber, vermelho recebeu a mais, com "+valor"); o excesso tem precedência nos totais e PTRES descentralizado sem planejamento aparece em vermelho (`DashboardSaldoADescentralizar.test.tsx`)
- "Execução por campus" e "A descentralizar por campus e PTRES" leem as funções `execucao_por_campus()` e `saldo_a_descentralizar_por_pi()` (cálculo no banco, uma chamada cada) e não baixam mais atividades, empenhos, descentralizações nem documentos hábeis; erro do banco é propagado, não vira mapa vazio (`saldoEExecucaoRpc.test.ts`)
- o mapa de unidades SUAP da função SQL `suap_unidade_consolidada_do_campus` tem de ser igual ao de `getConsolidatedSuapPlanUnitsForCampus`; mudou a unidade ou a UG no TypeScript, falta migration nova (`suapUnidadeConsolidadaSql.test.ts`)
- a matriz detalha o PTRES por plano interno ao clicar no código (só PTRES com mais de um PI), a célula do PTRES continua sendo a soma dos PIs e cada PI usa as três cores (`DashboardSaldoADescentralizar.test.tsx`)
- validação de paridade da migration `20261209145135` (2026-12-09): com os dados reais, as funções SQL deram os mesmos totais por campus e PTRES e os mesmos descentralizado, empenhado e liquidado por campus que `buildSaldoADescentralizar` e `buildExecucaoPorCampus`; única diferença, R$ 1 de arredondamento em custeio/capital de um PTRES
- as funções SQL também recortam o descentralizado pelos PTRES do plano do campus (#136, migration `20261209194500`); se forem recriadas sem o filtro, `saldoEExecucaoPtresDoPlanoSql.test.ts` falha. Validação com dados reais (2026-12-09, funções temporárias): descentralizado da matriz de R$ 168,2 mi para R$ 73,3 mi e do mapa para R$ 77,5 mi; planejado e empenhado inalterados

## Geração de Despacho de Liquidação (SUAP)

- A pontuação, acentuação gráfica e crases dos templates de despacho manual em `suapDispatchGeneration.ts` e do diálogo `SuapDocumentGeneratorDialog.tsx` devem permanecer corretas em português culto (`Despacho de Liquidação`, `À Coordenação de Finanças e Contratos`, `Autorização para Liquidação da Despesa`, `prestação de serviços`, `recebimento do objeto adquirido`, `Direção-Geral`, etc.).
- Os marcadores de pendência nos modelos manuais devem utilizar acentuação (`[valor da liquidação]`, `[objeto do serviço]`, `[objeto da aquisição]`, `[número do processo]`, `[número do edital]`).
- A suite `src/lib/__tests__/suapDispatchGeneration.test.ts` e o teste estrutural em `src/services/__tests__/suapProcessPdfAiConfig.test.ts` validam essas strings e títulos.
- Validação de encoding contra mojibake via `src/__tests__/encoding.test.ts`.

## Extensão SUAP - Painel do Processo e Configurações

- Popup SIAGES 1.9.63: `suapPopupAccount.test.ts` cobre login por formulário, sessão ativa sem campos de credenciais, logout, limpeza de senha, erros e atualização reativa da sessão, além da separação de autenticação/sincronização e remoção do segredo de automação. Contrato visual e operacional: [EXTENSION_POPUP](../frontend/EXTENSION_POPUP.md).
- Popup 1.9.63: a mesma suíte garante que agenda, atividades e RDs só aparecem e são consultadas para superadmin, sem exposição durante carregamento ou erro de sessão; testa os critérios de `authz.ts`, nega `user_metadata`/admin comum e impede que respostas atrasadas restaurem acesso após logout/troca de conta. A suíte de RDs usa sessão superadmin e aguarda a liberação da seção antes de acionar controles.

- Os títulos de seções estáticas do painel de configurações (`Aparência`, `Acesso ao SIAGES`) e mensagens de estado mantêm espaçamento (`padding: 10px 12px 9px !important`), borda divisória inferior e display em bloco, impedindo que encostem nas bordas do card.
- A tela de autenticação da extensão na aba de configurações alterna de forma reativa:
  - Quando autenticado (`session?.accessToken`), exibe o card de usuário conectado com e-mail, status de sessão ativa e botão de largura total `Sair`, ocultando os campos de login e o botão `Entrar`.
  - Ao clicar em `Sair`, encerra a sessão via `SiagesExtensionAuth.signOut()`, oculta os dados do usuário e reexibe os campos de e-mail e senha com o botão `Entrar`.
  - O isolamento contra estilos hostis do SUAP cobre formulário, campos, caixas de usuário e botões de ação.
- A suite `src/lib/__tests__/suapProcessDocumentExtension.test.ts` valida o isolamento de layout, a alternância de estado de login/logout e as regras de estilo de títulos de seção.

## Regressões de RDs SUAP

O parser cobre a RD cancelada 2025RD004586 sem linhas de empenho quando o aviso de ausência de natureza está presente, a RD 2025RD000480 com o campo “Valor provisório”, e ainda rejeita página concluída ou aviso ausente sem a tabela.

Associações e coleta interrompida (06/10): regressões de `suapRdSync.test.ts` cobrem pendente concluindo durante o detalhe, retomada legada com hashes novos, mudanças posteriores com reconferência seletiva, limite de três rodadas e bloqueio de identidade/tipo/situação alterados de concluídas. `suapRdService.test.ts` e `SuapRd.test.tsx` distinguem captura incompleta, prévia sem aplicação, aplicação anterior preservada e falhas de leitura, mantendo o escopo autenticado. O SQL descartável inclui `2026RD000016` / `2026NE000001` / atividade oficial `35206`, validando as duas FKs e as views após aplicação.

Reaproveitamento na 1.9.57: `suapRdReuse.test.ts` valida segunda coleta de concluídas (23→3 páginas no fixture de 10 RDs), ausência de expiração/auditoria de concluídas, preservação de payload/data, pendentes em cada execução e transição para conclusão, novas RDs, relações oficiais alteradas, nomes renomeados sem trocar IDs, canceladas com auditoria/prazo, bases legadas, snapshots ausentes, JSONB reordenado, falha/retomada e isolamento por usuário/órgão/campus/unidade. Popup/background cobrem `forceFull` nos dois escopos e contadores sem bloquear atividades. O teste SQL descartável também aplica/reverte snapshots copiados, preserva `captured_at` e verifica idempotência e líquidos.

`suapRdParser.test.ts` cobre a estrutura real (TH de situação, cancelada sem coluna situação, lista vazia oficial), variantes de cabeçalho e formato para a data de cadastro do inventário, valores negativos, total e escopo. `suapRdSync.test.ts` cobre persistência da data, retomada, inventário final e redirecionamentos; `suapRdReuse.test.ts` garante que snapshots antigos reaproveitados recebam a data atual do inventário. `suapRdService.test.ts` cobre paginação e filtros autenticados. `suapRdMatching.test.ts` cobre IDs oficiais, ausência de inferência, vínculos manuais e NE compartilhada. `SuapRd.test.tsx` cobre a tabela `HISTÓRICO DE OPERAÇÕES`, data de cadastro, cabeçalho Atividade, cores dos valores, movimentos, exclusão de canceladas dos totais, falha explícita de consulta, publicação automática durante coleta e recuperação/reversão de snapshots parciais. `EmpenhoDialog.test.tsx` verifica a ordem Liquidações antes de Subitens do Empenho e a remoção da tabela histórica anterior. `scripts/test-suap-rd-db.mjs` valida o SQL em PostgreSQL/WASM descartável, inclusive RLS, isolamento, data da RD na view, idempotência e reversão parcial/completa. Instruções: [SUAP_RD_SYNC](../ops/SUAP_RD_SYNC.md).

O resumo do processo da extensão é coberto em `suapProcessDocumentExtension.test.ts`; a ação secundária de CPF/CNPJ deve copiar apenas dígitos e coexistir com a cópia do valor original.

Extensão 1.9.56: `suapRdExtension.test.ts` integra o coletor da extensão com o parser/backend por etapa, cobre as 44 unidades, isolamento de unidades irmãs, falha parcial, retomada, pausa e URLs recusadas. `suapRdBackground.test.ts` cobre execução independente do popup, acesso ao HTML via aba, ausência de cookies/refresh token no payload, origem das mensagens, aba encerrada, aplicação explícita do lote por unidade e resposta perdida após aplicação. `suapRdPopup.test.ts` cobre sincronização/aplicação exclusiva de atividades por unidade e em lote, coleta exclusiva de RDs nos dois escopos, preservação das mensagens de atividades, atividades durante coleta de RDs, início de RDs sem aguardar a resposta do plano e estados de lote parcial. O progresso de vínculos deve identificar relações oficiais, sem sugerir sincronização de atividades. `suapRdSync.test.ts` também cobre HTML vazio/excessivo, campus divergente e página fora da ordem. `SuapRd.test.tsx` garante que o cartão atualiza a conferência da extensão sem iniciar coleta backend. Validar manualmente sessão expirada, worker reiniciado, fechar/reabrir popup, lote com unidade sem permissão e revisão das prévias antes de aplicar.

Extensão 1.9.59: `suapRdExtension.test.ts` confirma que o worker reconhece a unidade automaticamente aplicada como sucesso. `suapRdBackground.test.ts` mantém retomada, lote, sessão e aplicação legada; `suapRdPopup.test.ts` cobre o fallback manual das prévias antigas. A regressão SQL aplica snapshots durante coleta parcial, confere idempotência, preservação/restauração dos registros anteriores e reconciliação completa; `SuapRd.test.tsx` verifica a contagem de publicações automáticas e o botão de recuperação apenas para itens pendentes. O pacote `1.9.59.zip` deve ser comparado por SHA-256 com os 30 arquivos da pasta antes da distribuição.

## Projetos (ProTAD)

- `src/lib/__tests__/projetos.test.ts`: situação da meta (prevista, em andamento, atrasada só depois do último dia, concluída, suspensa), % de tempo, regras do semáforo, resumo por eixo só com as entregas do eixo, execução por natureza com linha "Sem rubrica", 25 meses no cronograma do ProTAD, `parseValorBR` (inclui "2.000" como milhar) e resumo das unidades.
- `src/__tests__/projetosProtadMigration.test.ts`: tela e RLS por `projetos_pode_acessar()`, 16 metas somando R$ 821.789,47, parcelas, 30 indicadores e ausência de CPF/telefone na carga inicial.
- Validação manual (07/12/2026): migration aplicada duas vezes em Postgres 16 local (idempotente), somas por eixo iguais à Tabela 13 do documento e RLS testada (usuário sem a tela não lê nada). Prévia em 390px e 1440px com dados de exemplo.

## Login e identidade institucional IFRN

- `src/pages/__tests__/Auth.test.tsx`: o login não usa mais imagem de fundo (`auth-visual-background` ausente); o rodapé (`auth-brand-footer`) mostra a assinatura do IFRN **antes** da marca SIAGES, com o nome por extenso.
- `src/components/auth/__tests__/AuthPanel.test.tsx`: sem título no cartão, o login por e-mail e senha vem primeiro, seguido do divisor `ou` e do botão `Entrar com SUAP`; a alternância de visibilidade da senha continua coberta.
- `src/components/__tests__/Layout.test.tsx` segue cobrindo a sidebar, agora com o filete IF no topo da marca e a assinatura do IFRN no rodapé.
- `Layout.test.tsx` cobre o Assistente Gerencial IA aberto pelo menu do usuário, sem botão flutuante (`hideLauncher`), e a versão abaixo do nome do sistema; `AIAssistantWidget.test.tsx` cobre o modo controlado sem lançador.
- `Layout.test.tsx` cobre o rodapé institucional da página (`app-institutional-footer`, logo oficial do IFRN) e a busca do cabeçalho reduzida a uma lupa (`Abrir busca e comandos`) que abre a central de comandos; o campus fica só no menu do usuário.
- `Dashboard.test.tsx`: o painel principal (`/`) não tem mais o seletor Orçamento/RAP/Contratos e o botão de filtros vai para o cabeçalho (`HeaderActions`, só ícone); as visões de RAP e Contratos abrem em `/paineis-reservados/rap` e `/paineis-reservados/contratos` (`Dashboard view=...`), tela `paineis-reservados` só do superadministrador em Administração.
- Validar manualmente o login em 360px (rodapé com as duas marcas numa linha) e em desktop.

## Documentação Mensal IMR

- `src/components/imr/__tests__/ImrContratoConfigDialog.test.tsx`: garante que o editor de checklist de documentos renderiza linhas em tabela (`Table`, sem cards "Linha #N"), esconde os metadados SUAP de cada linha atrás da engrenagem (`Configurar SUAP da linha N`), desabilita esses campos ao desmarcar o checkbox da linha e mantém adição, reordenação e remoção de linhas.
- `src/pages/__tests__/ImrDocumentacao.test.tsx`: lista só contratos (sem seletor Contratos/Medições, sem título/descrição no painel da tabela e sem seletor de mês/ano na tela principal), abre `ImrAbrirMesDialog` ao clicar em **Abrir mês** exibindo o seletor de mês/ano dentro do diálogo antes da seleção de contratos (inclusive quando o mês atual já está aberto) e navega para `/imr-documentacao/contrato/:id` ao clicar.
- `src/components/imr/__tests__/ImrChecklistModelosDialog.test.tsx`: janela de modelos abre na lista (selo Padrão e quantidade de documentos), tocar no modelo mostra os documentos, salva itens na ordem após remover linha e volta para a lista; sem modelos, `Criar o primeiro modelo` começa um modelo padrão a partir do checklist pronto; e o editor de contrato novo já vem com o modelo padrão.
- `scripts/test-imr-documentacao-db.mjs` (PGlite): também aplica `20261209193000_create_imr_checklist_modelos.sql` e valida um padrão por campus, isolamento por campus/grupo e bloqueio a `anon`.
- `src/pages/__tests__/ImrContratoDetalhe.test.tsx`: tela do contrato mostra dados só para leitura (sem preposto, dia limite, subtítulo da API, acesso pelo SUAP nem ID de processo do contrato; cada medição mostra o próprio processo SUAP ou `Sem processo SUAP`), o checklist (sem contagem no título nem subtítulo) acima da lista de medições (clique abre a conferência; sem seletor de mês/ano nem botão `Ver/Abrir medição`); `Editar checklist` abre o editor sem os campos que vêm da API, sem preposto e sem dia limite.
