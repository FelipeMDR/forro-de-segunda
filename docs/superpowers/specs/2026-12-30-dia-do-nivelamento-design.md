# Dia do nivelamento — design

## Por quê

No dia do nivelamento a organização inscreve, chama, avalia e anuncia no
papel. O app passa a cuidar da inscrição, da fila, do sorteio dos
examinadores, da ficha e do resultado, que cada um confere depois do
anúncio ao vivo.

## Os quatro exames

Iniciante 1 → Iniciante 2, Iniciante 2 → Intermediário, Intermediário →
Avançado e Avançado → Exame final. A ficha é a da turma **atual** da
pessoa, copiada do planejamento (conceitos, estrelas e cortes) quando o
nivelamento é criado. É cópia, e não ligação: mudar o planejamento depois
não mexe numa avaliação já feita. Salvar o nivelamento de novo recopia a
ficha enquanto ninguém foi chamado.

## O dia, passo a passo

1. **Inscrição.** Qualquer pessoa com conta escolhe o nível e a função.
   Até dois níveis seguidos (quem está em dúvida tenta também o de baixo).
   **O exame final não tem inscrição**: a organização convida cada pessoa, já
   com a função, quando quiser (não depende do prazo dos outros exames). O
   convite aparece nos Avisos e na tela Hoje, e a pessoa responde "Vou
   participar" ou "Não posso"; dá para mudar de ideia até ser chamada. Quem
   recusa continua na lista da organização, para ela saber e chamar outro.
   Quem não respondeu e tirou a foto do dia entra na fila: aparecer é aceitar.
2. **Check-in.** É a mesma foto do feed. Tirou a foto no dia, entrou na
   fila; não há prova de local, porque a chamada é no microfone.
3. **Chamada.** A mesa toca em "Chamar próximo": o app pega o primeiro da
   fila que pode ser atendido e sorteia a banca entre quem está livre, com
   preferência para quem avaliou menos. Quem não aparece vira "Não
   apareceu", os examinadores ficam livres e a mesa chama outra pessoa.
   É **um exame por vez**, na ordem dos horários (ou dos níveis, se faltar
   horário): o Iniciante 2 só começa quando a mesa encerra o Iniciante 1.
   Encerrar é um toque da mesa, e não automático com a fila vazia, porque
   sempre pode chegar alguém atrasado; por isso também dá para reabrir. Quem
   espera um exame que não começou vê isso, e já guarda lugar na fila dele.
4. **Avaliação.** De 1 a 3 estrelas por conceito. O app mostra o que a
   regra de corte sugere, mas quem decide é o examinador: aprovado, não
   aprovado ou "em conversa" (decide depois).
5. **Resultado.** A organização anuncia ao vivo e só então toca em
   "Liberar". Com gente em conversa, o app não libera.

## A banca

| Tipo | Quem avalia | Notas |
|---|---|---|
| Só quem dança | 1, na função oposta à do aluno | uma ficha |
| Dupla (padrão) | 1 dançando na função oposta + 1 de fora na mesma função | uma ficha só, dos dois |
| Todos (exame final) | todos os livres do nível, um deles dançando | cada um a sua; vale a nota do meio |

**As duplas são fixas.** A organização monta cada uma com um condutor e um
conduzido, e o sorteio é entre duplas, nunca entre pessoas: trocar de par a
cada aluno atrapalhava quem avalia. Com as duas funções dentro dela, a dupla
atende qualquer aluno; só muda quem dança e quem fica de fora. Se um dos dois
entra em pausa ou está ocupado, a dupla inteira espera. Quem perde o par
continua no exame, fora do sorteio, até a organização juntar com outro.

Com número par de notas e o meio empatado, vale a menor das duas. É uma
sugestão na tela; o veredito continua sendo da banca.

## Quem pode o quê

- **Examinador(a)**: cargo novo, ganho ao entrar no grupo de um nível.
  Só avalia quem foi sorteado para ele. Como o DJ, não conta para o
  distintivo da diretoria.
- **Mesa**: pessoas escolhidas para operar a fila naquele nivelamento,
  sem virar organizadoras. Não veem vereditos.
- **Aluno**: antes da liberação vê só a própria situação na fila. Depois,
  as estrelas, as observações e os nomes de quem avaliou.
- **Todo mundo**: no perfil dos outros aparece "Marcou presença", nunca se
  a pessoa passou.

Isso é garantido no banco: inscrições e fichas não têm política de
leitura nenhuma, e tudo passa por funções que filtram por quem pergunta.

## Banco — migração 053

`nivelamentos`, `nivelamento_exames`, `nivelamento_examinadores`,
`nivelamento_inscricoes`, `nivelamento_fichas` (uma linha por examinador;
na dupla as duas linhas andam juntas). A dupla fixa é o número em
`nivelamento_examinadores.dupla`. Um gatilho em `checkins` põe na
fila.

## Atualização das telas

Consulta periódica só com a tela aberta (mesa e examinador a cada 5 s,
aluno a cada 15 s). Sem tempo real e sem push: hoje ninguém tem push
ativo, e a chamada é no microfone.

## Fora do escopo

- Matricular os aprovados: a lista sai em CSV e as turmas seguem pela
  importação.
- Trocar alguém no meio de uma avaliação: a troca na equipe vale da próxima
  chamada em diante. "Voltar para a fila" sorteia outra dupla.
