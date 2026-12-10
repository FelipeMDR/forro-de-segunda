# Ranking oculto até a cerimônia

**Por quê:** o Espaço Livre 2026.2 está acabando e a premiação é numa
cerimônia no dia seguinte. A organização quer esconder o ranking para o
aluno só descobrir o vencedor na hora.

**Objetivos**
- A organização liga/desliga "ranking oculto" por desafio, com um toque na
  página do desafio (seção Organização), e revela ao vivo na cerimônia.
- Aluno não descobre posição de ninguém: nem a lista, nem "faltam X para
  alcançar Fulano", nem o "Nº" do card do desafio na Hoje.
- Se ninguém desligar, o ranking volta sozinho no "Encerrar semestre".

**Não-objetivos:** esconder de fato os dados (o ranking é calculado no
navegador a partir dos check-ins: é cortina, não cofre); revelação por
data/hora agendada.

**Abordagens consideradas**
- Toggle na página do desafio + coluna no banco, zerada pelo
  `encerrarSemestre` (escolhida): revelação com um toque, sem depender de
  lembrar.
- Opção dentro do formulário Editar: mais passos na hora da cerimônia.
- Checar `semestreEncerrado()` no cliente: mais uma consulta em toda tela,
  e o estado no banco continuaria "oculto" para sempre.

**Desenho**
- Migração 048: `challenges.ranking_oculto boolean not null default false`.
- `Challenge.ranking_oculto`; `api.setRankingOculto(id, oculto)`; o
  `encerrarSemestre` faz `update challenges set ranking_oculto = false`
  (sem a migração, segue como antes).
- Aluno: cartão "🤫 Ranking em segredo" no lugar da lista; vê só os próprios
  pontos. Card da Hoje mostra o troféu em vez da posição.
- Organização: ranking completo com aviso "Escondido para os alunos"; CSV e
  distintivos funcionam normalmente.
