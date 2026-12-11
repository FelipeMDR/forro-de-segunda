# Distintivo da diretoria Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ao encerrar o semestre, quem tem cargo (menos DJ) ganha um distintivo permanente 🏛️ "Diretoria 2026.2", com os cargos na descrição.

**Architecture:** migração 050 cria `equipe_semestres` e `guardar_equipe_do_semestre()` (copia `profile_cargos` inteiro). `encerrarSemestre` (real e demo) a chama ao lado da 049. `equipeDe(userId)` alimenta `computeBadges`, que agrupa por semestre e tira o DJ.

**Tech Stack:** React + TypeScript, Supabase (Postgres/RLS), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-11-distintivo-da-diretoria-design.md`

## Global Constraints

- Ganha quem tem qualquer cargo no encerramento, menos DJ (palavra `dj` no nome, mesma regra de `emojiCargo`). Um distintivo por pessoa por semestre.
- O banco guarda todos os cargos, inclusive DJ; o filtro é só na tela.
- O encerramento NÃO remove cargos (`profile_cargos` intacto).
- Sem a 050 o encerramento segue (erro que cite `guardar_equipe_do_semestre` é ignorado; outro interrompe antes de apagar).
- Distintivo: emoji `🏛️`; título `Diretoria <ano>.<n>` (de `semestreDe(referenciaDoPeriodo(inicio, fim))`); descrição = cargos sem DJ, ordenados por `pesoCargo`, unidos por ` · `; tipo `Diretoria · <rotuloDoPeriodo>`; `congelado: true`; id `diretoria-<inicio ?? 'inicio'>`.
- Migração idempotente, mesmo estilo da 049, acrescentada ao `schema.sql` e ao `conferir-migracoes.sql`.

## Review Focus

- Pessoa só com DJ: nenhum distintivo.
- Encerrar de novo no mesmo semestre: não duplica.
- Dois semestres: dois distintivos, ids diferentes.
- Banco sem a 050: perfil carrega e o encerramento fecha.
- Cargos continuam depois de encerrar (real e demo).

---

### Task 1: Migração 050

**Files:** Create `supabase/migracoes/050-equipe-do-semestre.sql`; Modify `supabase/schema.sql`, `supabase/conferir-migracoes.sql`

- [ ] Tabela `public.equipe_semestres (user_id uuid not null references profiles(id) on delete cascade, cargo text not null, inicio timestamptz, fim timestamptz not null default now())`, índice em `user_id`, RLS com só `equipe_semestres_select` para `authenticated`.
- [ ] `guardar_equipe_do_semestre() returns int`, igual à `guardar_formandos_do_semestre` trocando a origem por `profile_cargos (user_id, cargo)`; revoke de public/anon, grant a authenticated.
- [ ] Copiar ao fim do `schema.sql`; linha `'050 — equipe do semestre (distintivo da diretoria)'` no conferir com `to_regprocedure(...) is not null and to_regclass('public.equipe_semestres') is not null`.
- [ ] Commit `Diretoria: migracao 050 guarda os cargos ao encerrar`.

### Task 2: Tipo, API e demo

**Files:** `src/lib/types.ts`, `src/lib/api.ts`, `src/lib/demoApi.ts`; Test `tests/lib/demoDiretoria.test.ts`

**Interfaces:** Produces `interface CargoDoSemestre { cargo: string; inicio: string | null; fim: string }`; `ForroApi.equipeDe(userId: string): Promise<CargoDoSemestre[]>` (mais recente primeiro; `[]` sem a 050).

- [ ] Teste (preparo do `demoFormatura.test.ts`, Ana organizadora; zerar `cargos` de todos antes):
  - `encerrarSemestre guarda os cargos de cada um, inclusive DJ`: João `['Professor(a)', 'DJ']` → `equipeDe(joao)` tem 2 linhas com `inicio: null`.
  - `encerrarSemestre não remove os cargos`: depois de encerrar, `joao.cargos` continua `['Professor(a)', 'DJ']`.
  - `encerrar de novo no mesmo semestre não duplica`: `semestres = []`, encerra de novo → ainda 2 linhas.
- [ ] Rodar → FAIL; implementar (`db.equipeSemestres?`, gravar logo após as formaturas com a mesma trava de `inicio`); rodar → PASS; commit `Diretoria: demo guarda e le os cargos do semestre`.

### Task 3: Supabase

**Files:** `src/lib/supabaseApi.ts`; Test `tests/lib/supabaseDiretoria.test.ts` (cliente falso de `supabaseFormatura.test.ts`, erro configurável na rpc `guardar_equipe_do_semestre`)

- [ ] Testes: rpc antes do `profile_turmas.delete`; sem a 050 (`Could not find the function public.guardar_equipe_do_semestre without parameters in the schema cache`) resolve `1`; outro erro rejeita sem apagar; nenhuma chamada `profile_cargos` com `delete`; `equipeDe` ordena por `fim` desc e devolve `[]` com erro.
- [ ] Rodar → FAIL; implementar logo após a rpc das formaturas, mesmo tratamento; `equipeDe` com `select('cargo, inicio, fim').eq('user_id', id)`; rodar com `supabaseFormatura`/`supabaseCaca` → PASS; commit `Diretoria: Supabase guarda e le os cargos do semestre`.

### Task 4: Distintivo no perfil

**Files:** `src/lib/badges.ts`, `src/lib/perfilStats.ts`; Test `tests/lib/badges.test.ts`, `tests/lib/perfilStats.test.ts`

**Interfaces:** Consumes `CargoDoSemestre`, `api.equipeDe`. Produces `computeBadges({ ..., equipe?: CargoDoSemestre[] })`.

- [ ] Testes em `badges.test.ts` (`inicio: '2026-07-20T22:00:00Z'`, `fim: '2026-12-12T00:00:00Z'`):
  - `[{Membro de Recursos}, {Professor(a)}]` → um badge `{ id:'diretoria-2026-07-20T22:00:00Z', emoji:'🏛️', titulo:'Diretoria 2026.2', descricao:'Professor(a) · Membro de Recursos', tipo:'Diretoria · 2º semestre de 2026', congelado:true }`.
  - só `DJ` → nenhum `diretoria-*`; `Professor(a)` + `DJ` → descrição `Professor(a)`.
  - dois semestres → dois badges, o mais recente primeiro.
  - ordem: vem logo depois de `cargo-*` (antes de `turma-*`).
- [ ] Teste em `perfilStats.test.ts`: `equipeDe` com uma linha traz `diretoria-*`; `equipeDe` que lança não quebra o perfil. Acrescentar `equipeDe: async () => []` ao `apiVazia`.
- [ ] Rodar → FAIL; implementar (seção 0.1 após os cargos; agrupar por `inicio`+`fim`); `perfilStats` com `.catch(() => [])`; rodar → PASS; commit `Diretoria: distintivo da diretoria no perfil`.

### Task 5: Verificação

- [ ] `npm test` verde; `npm run build` ok; no demo, encerrar e ver 🏛️ no perfil de quem tem cargo; revisão final independente.
