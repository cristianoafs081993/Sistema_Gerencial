# Diagnóstico da implantação

Questionário aplicado antes das capacitações do SIAGES nos campi. Mostra quais tarefas mais pesam para cada público, quais tarefas repetitivas no SUAP e no SIAFI viram comandos da paleta da extensão (Ctrl+K) e como cada servidor prefere aprender.

## Telas

| Rota | Quem acessa | O que faz |
| --- | --- | --- |
| `/diagnostico` | qualquer usuário logado (link no menu do usuário: "Questionário de diagnóstico") | Questionário em 5 blocos: perfil, peso de 16 tarefas, tarefas repetitivas (pergunta aberta com as 3 que mais consomem tempo e, para 12 tarefas cobertas pela paleta, vezes por dia e minutos por vez), prioridades e hábitos, preferências de capacitação. Reenviar atualiza a resposta. |
| `/diagnostico/resultados` | superadmin (Administração > Diagnóstico da implantação) | Dores em ordem de peso com a funcionalidade que resolve cada uma, horas por semana nas tarefas da paleta, mapa de calor por setor, perfil, tarefas repetitivas citadas, relatos livres, filtros por campus e setor, exportação CSV e modo "dados de exemplo". |

## Código

- Perguntas, ids gravados no banco e cálculos: `src/lib/diagnosticoImplantacao.ts` (testes em `src/lib/__tests__/diagnosticoImplantacao.test.ts`).
- Acesso ao banco: `src/services/diagnosticoImplantacao.ts`.
- Índice de dor (0 a 4): peso médio da tarefa entre todos os respondentes, com zero para quem não faz a tarefa.
- Paleta: horas por semana estimadas = vezes por dia × minutos por vez × 5 dias úteis, usando o meio de cada faixa (`VEZES_POR_DIA`, `MINUTOS_POR_VEZ`). Nos resultados, a média por pessoa ordena as tarefas e a soma de todos dá o tempo total em jogo.

## Banco (pendente)

A tabela `diagnostico_implantacao_respostas` (uma resposta por usuário, RLS: autor lê e corrige a sua, superadmin lê todas) ainda **não foi criada**. A migration está pronta, fora do repositório até ser aprovada. Até lá, o envio do questionário falha com erro de tabela inexistente e a tela de resultados funciona só com os dados de exemplo.
