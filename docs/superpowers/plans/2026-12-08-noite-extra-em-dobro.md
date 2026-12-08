# Noite extra em dobro no ranking — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** a noite extra (Forró na Rep) vale 2 noites no ranking do desafio: 2 pontos de Presença e 2 noites juntos na carta de Parcerias.

**Architecture:** duas funções puras recebem o conjunto de datas em dobro; `getRanking` (real e demo) passa as datas de `challenge.noites_extras`. `pontosNoDesafioDe` (chaves da trilha) não muda.

**Tech Stack:** TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-08-noite-extra-em-dobro-design.md`

## Global Constraints
- Sem migração; chaves da trilha, Forródex e marcos de presença inalterados.

## Review Focus
- Duas fotos na noite extra continuam valendo uma noite (2 pontos, não 4).
- Check-in fora da janela da noite extra não ganha dobro.
- Desafio sem `noites_extras` pontua igual a antes.
- Noite extra que é também dia de janela semanal conta 2, não 3.

---

### Task 1: regras puras

**Files:** `src/lib/dates.ts`, `src/lib/forrodex.ts`, `tests/lib/noiteEmDobro.test.ts`

**Produces:**
- `datasEmDobro(c: Pick<Challenge,'noites_extras'>): Set<string>`
- `pontosDePresenca(noites: ReadonlySet<string>, emDobro: ReadonlySet<string>): number` = tamanho + noites que estão em `emDobro`
- `pontosDeParcerias(rows, noitesValidas, emDobro: ReadonlySet<string> = new Set())`: a noite em dobro pesa 2 na contagem de noites juntos

- [ ] Testes: presença {a, rep} com rep em dobro → 3; parceiro só na rep → carta 1 (2 noites); rep + 1 noite → 2 (3 noites = Parceria); sem `emDobro` igual ao de hoje; dupla na rep sem check-in válido → 0.
- [ ] Rodar → falha; implementar; rodar → passa.

### Task 2: ranking real e demo

**Files:** `src/lib/supabaseApi.ts` (`getRanking`), `src/lib/demoApi.ts` (`getRanking`/`pontosDe`), `tests/lib/noiteEmDobro.test.ts`

- [ ] Teste no demo: membro com check-in na noite extra e outro numa noite comum → 2 × 1 na Presença; `pontosNoDesafioDe` continua 1.
- [ ] Implementar; `npm test`, `npm run build` verdes; commit; push na main.
