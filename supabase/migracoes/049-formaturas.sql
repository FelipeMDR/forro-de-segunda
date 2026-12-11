-- ============================================================
-- MIGRAÇÃO 049 — Formaturas (distintivo de formando)
--
-- O PROBLEMA
-- O distintivo de turma ("Condutor(a) Avançado") é calculado das
-- matrículas. O "Encerrar semestre" apaga as matrículas, e quem cursou
-- a turma fica sem registro nenhum de que cursou.
--
-- O QUE MUDA
-- `formaturas`: uma linha por matrícula de cada semestre encerrado —
-- turma, função e o período (`inicio` = encerramento anterior, nulo no
-- primeiro; `fim` = quando encerrou). O perfil mostra cada linha como o
-- distintivo 🎓 de formando, para sempre.
--
-- O "Encerrar semestre" chama guardar_formandos_do_semestre() ANTES de
-- apagar as matrículas. Todo matriculado vira formando, sem critério de
-- presença; quem só dá aula (turma_professores) não entra.
--
-- Só a organização escreve (a função); todo mundo logado lê, porque o
-- distintivo aparece no perfil dos outros.
--
-- Rode no SQL Editor (ou `npm run migrar`). Pode rodar mais de uma vez.
-- ============================================================

create table if not exists public.formaturas (
  user_id uuid not null references public.profiles(id) on delete cascade,
  turma text not null,
  papel_danca text check (papel_danca in ('Condutor(a)', 'Conduzido(a)')),
  inicio timestamptz,
  fim timestamptz not null default now()
);

create index if not exists formaturas_user_id_idx on public.formaturas (user_id);

alter table public.formaturas enable row level security;

-- Só leitura: a escrita passa pela função (security definer)
drop policy if exists "formaturas_select" on public.formaturas;
create policy "formaturas_select" on public.formaturas
  for select to authenticated using (true);

/**
 * Chamada pelo "Encerrar semestre" ANTES de apagar as matrículas: copia
 * cada matrícula para `formaturas`. Devolve quantas linhas gravou.
 *
 * Idempotente: se o encerramento falhar depois daqui e a organização
 * tentar de novo, as matrículas já podem ter sido apagadas em parte; a
 * nova tentativa não duplica nem substitui a primeira foto do semestre.
 */
create or replace function public.guardar_formandos_do_semestre()
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_inicio timestamptz;
  n int;
begin
  if not is_organizador() then
    raise exception 'Só a organização encerra o semestre';
  end if;

  select max(encerrado_em) into v_inicio from semestres;

  if exists (select 1 from formaturas where inicio is not distinct from v_inicio) then
    return 0;
  end if;

  insert into formaturas (user_id, turma, papel_danca, inicio)
  select pt.user_id, pt.turma, pt.papel_danca, v_inicio
  from profile_turmas pt;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.guardar_formandos_do_semestre() from public, anon;
grant execute on function public.guardar_formandos_do_semestre() to authenticated;
