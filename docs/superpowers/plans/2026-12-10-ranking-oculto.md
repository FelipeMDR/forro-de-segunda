# Ranking oculto até a cerimônia — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** a organização esconde o ranking de um desafio dos alunos até a cerimônia; o "Encerrar semestre" revela sozinho.

**Architecture:** coluna `challenges.ranking_oculto` (migração 048) → `Challenge.ranking_oculto`. Uma função pura decide quem enxerga; página do desafio e card da Hoje a consultam. `encerrarSemestre` (real e demo) zera a coluna.

**Tech Stack:** TypeScript, React, Supabase, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-ranking-oculto-design.md`

## Global Constraints
- Sem a migração 048 tudo continua como antes (coluna ausente = visível; encerrar semestre não falha).
- Organização sempre vê o ranking completo; "Ver como aluno" vê como aluno.

## Review Focus
- Aluno com ranking oculto não vê nome de quem lidera (nem no "faltam X para Fulano").
- Card da Hoje não mostra "Nº" com ranking oculto: mostra o troféu.
- Desafio de ingresso (clube) não ganha o botão: não tem ranking.
- Encerrar semestre sem a migração 048 não quebra.
- Revelar (desligar) recarrega o desafio e a lista aparece na hora.

---

### Task 1: dados e regra

**Files:** `supabase/migracoes/048-ranking-oculto.sql`, `supabase/schema.sql` (anexa a 048), `src/lib/types.ts`, `src/lib/ranking.ts`, `src/lib/api.ts`, `src/lib/supabaseApi.ts`, `src/lib/demoApi.ts`, `tests/lib/rankingOculto.test.ts`

**Produces:**
- `Challenge.ranking_oculto: boolean`
- `rankingEscondido(c: Pick<Challenge, 'ranking_oculto'>, papel: Papel | null): boolean` = `ranking_oculto && papel !== 'organizador'`
- `api.definirRankingOculto(challengeId: string, oculto: boolean): Promise<void>`

- [ ] Teste: `rankingEscondido` (oculto+aluno → true; oculto+organizador → false; visível → false); demo: `definirRankingOculto(id, true)` reflete em `getChallenge`; `encerrarSemestre` deixa todos com `ranking_oculto: false`.
- [ ] Rodar `npx vitest run tests/lib/rankingOculto.test.ts` → FAIL
- [ ] Implementar; `encerrarSemestre` real faz `update({ranking_oculto:false}).eq('ranking_oculto', true)` e ignora erro de coluna ausente.
- [ ] Rodar o teste → PASS; commit.

### Task 2: telas

**Files:** `src/pages/ChallengeDetailPage.tsx`, `src/pages/HojePage.tsx`

- [ ] Detalhe: com `rankingEscondido`, no lugar da lista e da frase de situação, cartão "🤫 Ranking em segredo" + "O resultado sai na cerimônia de premiação." + "Você tem N …" se pontua. Organizador com `ranking_oculto`: aviso "Escondido para os alunos" acima da lista. Botão "Esconder ranking"/"Mostrar ranking" na seção Organização (fora de desafio de ingresso).
- [ ] Hoje: `pos` vira null quando `rankingEscondido(meuDesafio, papel)`.
- [ ] `npm run build` e `npm test` passam; conferir no modo demo; commit.
