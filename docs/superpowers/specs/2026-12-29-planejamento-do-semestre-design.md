# Planejamento do semestre — design

## Por quê

O planejamento do semestre (turmas, conteúdo de cada aula, feriados,
trocas de data, nivelamento, pendências) vive numa planilha de 12 abas.
A mesma informação se repete em várias delas, e no celular quase não dá
para ler. O pedido: ter tudo no painel da organização, organizado e fácil
de usar.

## Decisões

- **O app passa a ser onde se edita.** Não há sincronização com a
  planilha: os dados entram uma vez, por SQL, e seguem no app.
- **Só a organização vê.** Tem nome de quem dá aula e critérios de
  avaliação. A regra está no banco (RLS), não só na tela.
- **Dado de verdade não entra neste repositório**, que é público. O
  exemplo do modo demonstração é inventado (`planejamentoDemo.ts`).
- **Não mexe na Agenda dos alunos.** Planejar é rascunho; publicar
  continua sendo um passo à parte.

## Guardar o que se decide, calcular o resto

Guardado: turmas (dia, início, número de aulas), temas, datas, trocas,
escala, conceitos, programação e regras do nivelamento, cortes e
pendências escritas à mão.

Calculado em `src/lib/planejamento.ts`, nunca gravado: a lista de aulas e
a numeração, as semanas, as etapas, a situação de hoje e as pendências
que o próprio planejamento mostra (aula sem tema, sem professor, local a
definir, duas coisas na mesma sala e hora).

As aulas de uma turma são todos os dias dela a partir do início, até
completar o número de aulas. Feriado e dia cedido não contam e empurram o
fim. A reposição marcada à mão vale em qualquer dia, até em feriado.

## Banco — migração 052

- `planejamentos`: nome único, início, fim.
- `planejamento_itens`: uma linha por item, `tipo` + `dados` (jsonb).

Alternativas descartadas: **uma tabela por tipo** (dez tabelas para algo
que nunca é consultado por SQL) e **um documento só por semestre** (duas
pessoas editando ao mesmo tempo apagariam o trabalho uma da outra).

## Telas (`/organizador/planejamento`)

| Tela | Responde |
|---|---|
| Visão geral | Onde estamos, o que vem nos próximos dias, o que falta |
| Semanas | O que acontece em cada semana; filtro por turma |
| Calendário | Feriados, reuniões, inscrições e eventos do mês |
| Turmas e aulas | A sequência de aulas de cada turma, com tema e equipe |
| Nivelamento | Programação do dia, ficha, conceitos e inscrições |
| Pendências | O que resolver: escritas à mão + as que o app encontra |

Tocar em qualquer coisa abre a folha para editar. No computador, só estas
telas ficam largas, para a semana caber em sete colunas.

## Próximo semestre

"Novo planejamento" pode aproveitar outro: copia turmas, temas, conceitos
e regras, com o início andando em semanas inteiras para cair no mesmo dia
da semana. Datas, trocas, escala e pendências começam vazias.

## Fora do escopo

Publicar as aulas na Agenda dos alunos, avisar professores escalados e
ligar os nomes da escala aos perfis do app.
