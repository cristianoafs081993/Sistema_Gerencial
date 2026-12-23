# Pagamento de bolsas

Módulo para acompanhar e pagar bolsas de ensino, pesquisa e extensão, no molde da Documentação Mensal IMR. A coordenação do tipo de bolsa cadastra o projeto, o orientador e os alunos; o orientador manda a documentação de cada parcela; a coordenação avalia, libera as bolsas e gera em lote os despachos e a lista Pix para a COFIN.

## Papéis

- **Coordenação do tipo de bolsa** (ensino, pesquisa ou extensão). Não há papel separado de "coordenador de curso": as funções dele são da coordenação. Grupos `coordenacao-bolsas` (todos os tipos) ou `coordenacao-bolsas-<tipo>`.
- **Orientador**: vinculado ao projeto pela matrícula SUAP ou pelo usuário. Não precisa de grupo.
- **COFIN**: grupo `cofinc`. Vê os lotes e registra a OB.
- **Aluno**: sem acesso nesta versão.

## Fluxo

1. Coordenação cria o projeto (orçamento, empenho, orientador) e os bolsistas (recebe bolsa, valor, quantidade de parcelas, parcela em que começa, Pix ou conta). Não há mês: tudo é contado em parcelas do projeto (1ª, 2ª...). As parcelas são geradas sozinhas e não podem passar do orçamento do projeto (o diálogo do bolsista e o banco barram). A edição do projeto fica na aba "Dados básicos", dentro do projeto, junto com o card dos documentos pedidos em cada parcela.
2. Coordenação abre a parcela N do projeto (por padrão a próxima): os documentos pedidos são copiados para ela, com prazo.
3. Orientador envia os PDFs, pode gerar o despacho à coordenação e envia a parcela.
4. Coordenação aprova ou devolve cada PDF, marca o que já anexou no SUAP, escolhe quem recebe e aprova a parcela: a parcela N desses bolsistas fica liberada.
5. Em Lotes, as liberadas são agrupadas por empenho (parcelas de números diferentes podem ir no mesmo lote; o lote é identificado pela data em que foi criado). Ao criar o lote, saem o despacho à Direção de Administração e a lista Pix em Excel/CSV. O despacho pode ser único (a coordenação escolhe quais projetos do lote entram, todos marcados de início, e sai um texto só para eles, com uma tabela por projeto e o total geral, assinado pela coordenação) ou um por projeto (assinado pelo orientador).
5a. Na aba Financeiro do projeto, cada parcela tem "Ver anexos" (lista os PDFs enviados, com Abrir) e uma caixa de marcar. No canto superior ficam "Gerar despacho" (despacho à Direção de Administração com as parcelas marcadas e seus bolsistas), "Anexar no processo" (fila da extensão, abaixo) e "Pedir documentos" (só as marcadas que ainda não tiveram pedido).
5b. "Anexar no processo" grava em `bolsa_suap_upload_batches` os PDFs aprovados e ainda não anexados das parcelas marcadas e chama a extensão (1.9.143+). O ID do processo no SUAP (o número do endereço da página do processo, não o número do processo) é pedido a cada clique; dá para colar o endereço. A extensão abre o upload desse processo no SUAP com cada PDF já anexado, um após o outro, como no IMR, e grava `anexado_suap_em` em cada documento ao concluir.
6. Coordenação informa o processo SUAP e marca como enviado à COFIN; a COFIN registra a OB e as bolsas ficam pagas.

## Decisões tomadas por padrão (fáceis de mudar)

| Decisão | Padrão adotado | Onde mudar |
| --- | --- | --- |
| Prazo de guarda dos PDFs do orientador | 30 dias depois de anexado no SUAP; 90 dias depois do envio se nunca for anexado. Despachos gerados não são guardados | `BOLSA_GUARDA_PDF` em `lib/bolsas.ts` e `bolsa_calcular_apagar_em` no banco |
| Formato da lista Pix da COFIN | Colunas Nº, Nome, CPF, Matrícula, Projeto, Chave Pix, Banco, Agência, Conta, Valor, com linha de total; Excel e CSV. Sem LC do SIAFI | `lib/bolsaListaPagamento.ts` |
| Agrupamento do lote | Um lote por empenho | `chaveDeLote` em `lib/bolsas.ts` e a checagem de `bolsa_criar_lote` |
| Acesso do aluno | Nenhum | — |
| Despachos | Orientador → coordenação do tipo (documentação da parcela), orientador → Direção de Administração (pedido de pagamento, um por projeto) e coordenação → Direção (despacho único do lote, vários projetos) | `lib/bolsaDespachos.ts` |

## Fora desta versão

- Importar bolsistas de PDF ou planilha.
- Gerar a LC do SIAFI.
