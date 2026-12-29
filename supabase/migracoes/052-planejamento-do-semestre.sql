-- ============================================================
-- MIGRAÇÃO 052 — Planejamento do semestre
--
-- O planejamento da organização (turmas, conteúdos, datas, escala,
-- nivelamento) sai da planilha e passa a morar no app.
--
-- `planejamentos` é um período ("2027.1", "Férias 2027") e
-- `planejamento_itens` guarda tudo o que foi decidido nele, uma linha por
-- item: `tipo` diz o que é e `dados` traz os campos. Uma tabela só porque
-- ninguém consulta isso por SQL: o app carrega o período inteiro e
-- calcula aulas, semanas e pendências (lib/planejamento.ts). Uma linha
-- por item, e não um documento só, para duas pessoas poderem editar
-- coisas diferentes ao mesmo tempo sem uma apagar a outra.
--
-- SÓ A ORGANIZAÇÃO lê e escreve: tem nome de quem vai dar aula e os
-- critérios de avaliação do nivelamento.
--
-- Rode no SQL Editor (ou `npm run migrar`). Pode rodar mais de uma vez.
-- ============================================================

create table if not exists public.planejamentos (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(trim(nome)) > 0),
  inicio date not null,
  fim date not null,
  criado_em timestamptz not null default now(),
  check (fim >= inicio)
);

create table if not exists public.planejamento_itens (
  id uuid primary key default gen_random_uuid(),
  planejamento_id uuid not null references public.planejamentos(id) on delete cascade,
  tipo text not null check (tipo in (
    'turma', 'conteudo', 'data', 'troca', 'escala',
    'conceito', 'horario', 'regra', 'corte', 'pendencia'
  )),
  ordem int not null default 0,
  dados jsonb not null check (jsonb_typeof(dados) = 'object'),
  criado_em timestamptz not null default now()
);
create index if not exists planejamento_itens_planejamento_idx
  on public.planejamento_itens (planejamento_id);

alter table public.planejamentos enable row level security;
alter table public.planejamento_itens enable row level security;

drop policy if exists "planejamentos_organizacao" on public.planejamentos;
create policy "planejamentos_organizacao" on public.planejamentos
  for all to authenticated using (is_organizador()) with check (is_organizador());

drop policy if exists "planejamento_itens_organizacao" on public.planejamento_itens;
create policy "planejamento_itens_organizacao" on public.planejamento_itens
  for all to authenticated using (is_organizador()) with check (is_organizador());
