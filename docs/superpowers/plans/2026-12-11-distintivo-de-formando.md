# Distintivo de formando Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ao encerrar o semestre, cada matrícula vira um distintivo permanente 🎓 de formando, com turma e função.

**Architecture:** migração 049 cria `formaturas` e `guardar_formandos_do_semestre()` (copia `profile_turmas`). `encerrarSemestre` (real e demo) a chama antes de apagar as matrículas. `formaturasDe(userId)` alimenta `computeBadges`.

**Tech Stack:** React + TypeScript, Supabase (Postgres/RLS), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-11-distintivo-de-formando-design.md`

## Global Constraints

- Todo matriculado no encerramento ganha; um por turma; professores (`turma_professores`) não entram.
- Sem a migração 049 o encerramento segue normalmente (erro que cite `guardar_formandos_do_semestre` é ignorado; qualquer outro interrompe antes de apagar).
- `inicio` do semestre = último `semestres.encerrado_em` (nulo se nunca encerrou), o mesmo que `inicioSemestreAtual()`.
- Distintivo: emoji `🎓`; título `Formando(a) · <turma>`; descrição `<papel> na turma <turma>` ou `Turma <turma>` sem papel; tipo `Formatura · <rotuloDoPeriodo(inicio, fim)>`; `congelado: true`; id `formatura-<inicio ?? 'inicio'>-<turma>`.
- Migrações: idempotentes ("Pode rodar mais de uma vez"), comentário de cabeçalho no estilo das 040/041, e o mesmo bloco acrescentado ao fim de `supabase/schema.sql`.

## Review Focus

- Encerrar duas vezes no mesmo semestre (falha no meio, nova tentativa): não duplica e não substitui a primeira foto.
- Turma sem função (`papel_danca` nulo): descrição `Turma X`, sem "null".
- Pessoa em duas turmas: dois distintivos, ids diferentes.
- Banco sem a 049: perfil carrega sem formaturas e o encerramento fecha.
- Primeiro encerramento da história (`inicio` nulo): rótulo sai do `fim`.

---

### Task 1: Migração 049

**Files:**
- Create: `supabase/migracoes/049-formaturas.sql`
- Modify: `supabase/schema.sql` (acrescentar ao fim)

- [ ] **Step 1:** tabela `public.formaturas (user_id uuid not null references profiles(id) on delete cascade, turma text not null, papel_danca text null check in ('Condutor(a)','Conduzido(a)'), inicio timestamptz null, fim timestamptz not null default now())`, índice em `user_id`. RLS ligado; só policy `formaturas_select` `for select to authenticated using (true)`.
- [ ] **Step 2:** `guardar_formandos_do_semestre() returns int`, `security definer set search_path = public`: recusa não-organizador com `'Só a organização encerra o semestre'`; `v_inicio := (select max(encerrado_em) from semestres)`; se já existe linha com `inicio is not distinct from v_inicio`, `return 0`; senão `insert ... select user_id, turma, papel_danca, v_inicio from profile_turmas`; devolve `row_count`. `grant execute ... to authenticated`.
- [ ] **Step 3:** copiar o bloco para o fim de `supabase/schema.sql`.
- [ ] **Step 4:** Commit `Formaturas: migracao 049 guarda as matriculas ao encerrar`.

### Task 2: Tipo, API e demo

**Files:**
- Modify: `src/lib/types.ts`, `src/lib/api.ts`, `src/lib/demoApi.ts`
- Test: `tests/lib/demoFormatura.test.ts`

**Interfaces:**
- Produces: `interface Formatura { turma: string; papel_danca: PapelDanca | null; inicio: string | null; fim: string }`; `ForroApi.formaturasDe(userId: string): Promise<Formatura[]>` (mais recente primeiro; `[]` sem a 049).

- [ ] **Step 1: teste** (mesmo preparo de `demoCaca.test.ts`: localStorage falso, data fixa, Ana organizadora):
  - `encerrarSemestre guarda uma formatura por matrícula`: Maria em `Intermediário/Conduzido(a)` e `Avançado/null`; após encerrar, `formaturasDe(maria.id)` tem 2 itens com `{turma:'Intermediário', papel_danca:'Conduzido(a)', inicio:null}` e `{turma:'Avançado', papel_danca:null}`; `maria.turmas` vazio.
  - `quem só dá aula não vira formando`: João com `turmas_ensino` e sem `turmas` → `[]`.
  - `segundo semestre usa o encerramento anterior como início`: encerra, matricula de novo, avança a data, encerra; a nova linha tem `inicio` = primeiro encerramento e vem primeiro.
- [ ] **Step 2:** `npx vitest run tests/lib/demoFormatura.test.ts` → FAIL (`formaturasDe` não existe).
- [ ] **Step 3:** implementar: `db.formaturas?: (Formatura & { user_id: string })[]`; em `encerrarSemestre`, logo após `gravarCaca`, gravar uma linha por matrícula com `inicio = await this.inicioSemestreAtual()` e `fim = new Date().toISOString()`; `formaturasDe` filtra e ordena por `fim` desc.
- [ ] **Step 4:** rodar → PASS. Commit `Formaturas: demo guarda e le as formaturas`.

### Task 3: Supabase

**Files:**
- Modify: `src/lib/supabaseApi.ts`
- Test: `tests/lib/supabaseFormatura.test.ts` (copiar o cliente falso de `supabaseCaca.test.ts`, com erro configurável para a rpc `guardar_formandos_do_semestre`)

- [ ] **Step 1: teste:**
  - `guarda os formandos antes de apagar as matrículas`: índice da rpc < índice do `profile_turmas.delete`.
  - `sem a migração 049, o semestre fecha mesmo assim`: erro `Could not find the function public.guardar_formandos_do_semestre in the schema cache` → resolve `1`, apagou.
  - `outro erro interrompe antes de apagar`: erro `Só a organização encerra o semestre` → rejeita, nada apagado.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** chamar `this.sb.rpc('guardar_formandos_do_semestre')` logo após o bloco de `guardar_niveis_do_semestre`, mesmo tratamento de erro; `formaturasDe`: `select('turma, papel_danca, inicio, fim').eq('user_id', id).order('fim', {ascending:false})`, erro → `[]`.
- [ ] **Step 4:** rodar este teste e `supabaseCaca.test.ts` → PASS. Commit `Formaturas: Supabase guarda e le as formaturas`.

### Task 4: Distintivo no perfil

**Files:**
- Modify: `src/lib/badges.ts`, `src/lib/perfilStats.ts`
- Test: `tests/lib/badges.test.ts`

**Interfaces:**
- Consumes: `Formatura`, `api.formaturasDe`.
- Produces: `computeBadges({ ..., formaturas?: Formatura[] })`.

- [ ] **Step 1: teste** em `badges.test.ts`:
  - formatura `{turma:'Avançado', papel_danca:'Condutor(a)', inicio:'2026-07-01T00:00:00Z', fim:'2026-12-12T00:00:00Z'}` → badge `{ id:'formatura-2026-07-01T00:00:00Z-Avançado', emoji:'🎓', titulo:'Formando(a) · Avançado', descricao:'Condutor(a) na turma Avançado', tipo:'Formatura · 2º semestre de 2026', congelado:true }`.
  - `papel_danca: null` → descrição `Turma Avançado`.
  - aparece depois dos distintivos de turma e antes do de função/caça.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** em `computeBadges`, seção 1.2 após as turmas, uma por formatura na ordem recebida; `regra`: `'Dado a quem estava matriculado na turma quando o semestre foi encerrado. Fica para sempre.'`. Em `perfilStats.ts`, `api.formaturasDe(userId).catch(() => [] as Formatura[])` no `Promise.all` e repassar.
- [ ] **Step 4:** rodar → PASS. Commit `Formaturas: distintivo de formando no perfil`.

### Task 5: Verificação

- [ ] `npm test` → tudo verde; `npx tsc -b` (ou o `build` do package.json) sem erro.
- [ ] Abrir o demo, encerrar o semestre no painel e ver o 🎓 no perfil de um aluno que tinha turma.
