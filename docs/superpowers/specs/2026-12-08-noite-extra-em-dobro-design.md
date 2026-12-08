# Noite extra vale em dobro no ranking — design curto (2026-12-08)

## Por quê
Premiar quem foi ao Forró na Rep (05/12/2026): a noite da festa vale
em dobro no desafio do Espaço Livre.

## Regra (decidida pelo usuário)
- **Presença:** check-in válido numa noite extra rende 2 pontos.
- **Parcerias:** a noite extra conta como 2 noites juntos com cada
  parceiro daquela noite; a carta sobe de nível por essa contagem.
- Retroativo por natureza: o ranking é recalculado na hora.

## Escolhas do Claude (apresentadas ao usuário, que aprovou)
- Vale para toda `noites_extras` do desafio, não só 05/12 (hoje a única
  noite extra é o Forró na Rep; o workshop não gera noite extra).
- Só o ranking (`getRanking`: abas Presença e Parcerias, tela Hoje,
  campeão do desafio) muda. A Forródex continua mostrando noites reais;
  chaves da trilha (`pontosNoDesafioDe`, teto no banco) e marcos de
  presença ficam como estão.
- Sem migração.

## Abordagens
1. Contar a noite extra como 2 noites (escolhida pelo usuário).
2. Somar de novo o que a noite extra acrescentou às Parcerias (proposta
   do Claude, recusada: o usuário prefere a regra simples).

## Como
- `pontosDePresenca(noites, emDobro)` em `dates.ts`.
- `pontosDeParcerias(rows, noitesValidas, emDobro?)` em `forrodex.ts`:
  noite em dobro pesa 2 na contagem de noites juntos.
- `getRanking` real e demo passam as datas de `challenge.noites_extras`.
