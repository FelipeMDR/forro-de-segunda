-- ============================================================
-- MIGRAÇÃO 050 — Equipe do semestre (distintivo da diretoria)
--
-- O PROBLEMA
-- O distintivo de cargo é calculado dos cargos atuais. Quando a
-- organização troca a equipe, ele some e nada guarda que a pessoa
-- serviu naquele semestre.
--
-- O QUE MUDA
-- `equipe_semestres`: uma linha por cargo de cada pessoa no momento do
-- "Encerrar semestre" — `inicio` = encerramento anterior (nulo no
-- primeiro), `fim` = quando encerrou. O app mostra um distintivo 🏛️
-- "Diretoria <ano>.<n>" por pessoa e semestre, com os cargos na
-- descrição, TIRANDO O DJ. Aqui o DJ é guardado também: se a regra
-- mudar, o semestre já está registrado.
--
-- O encerramento só PREMIA: não remove cargo de ninguém
-- (`profile_cargos` fica intacto). A troca de equipe segue à mão.
--
-- Só a organização escreve (a função); todo mundo logado lê, porque o
-- distintivo aparece no perfil dos outros.
--
-- Rode no SQL Editor (ou `npm run migrar`). Pode rodar mais de uma vez.
-- ============================================================

create table if not exists public.equipe_semestres (
  user_id uuid not null references public.profiles(id) on delete cascade,
  cargo text not null,
  inicio timestamptz,
  fim timestamptz not null default now()
);

create index if not exists equipe_semestres_user_id_idx on public.equipe_semestres (user_id);

alter table public.equipe_semestres enable row level security;

-- Só leitura: a escrita passa pela função (security definer)
drop policy if exists "equipe_semestres_select" on public.equipe_semestres;
create policy "equipe_semestres_select" on public.equipe_semestres
  for select to authenticated using (true);

/**
 * Chamada pelo "Encerrar semestre" ANTES do carimbo do semestre: copia
 * os cargos de todo mundo para `equipe_semestres`. Devolve quantas
 * linhas gravou.
 *
 * Idempotente: numa nova tentativa do mesmo semestre (mesmo último
 * encerramento), não duplica nem substitui a primeira foto. E com o
 * semestre já encerrado (sem matrículas), não grava nada.
 */
create or replace function public.guardar_equipe_do_semestre()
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

  -- Sem matrícula nenhuma o semestre já foi encerrado. Os cargos
  -- sobrevivem ao encerramento: um segundo clique copiaria a equipe com o
  -- encerramento de agora como início, premiando um semestre que ela
  -- ainda não serviu. O mesmo critério do app (semestreEncerrado).
  if not exists (select 1 from profile_turmas) then
    return 0;
  end if;

  if exists (select 1 from equipe_semestres where inicio is not distinct from v_inicio) then
    return 0;
  end if;

  insert into equipe_semestres (user_id, cargo, inicio)
  select pc.user_id, pc.cargo, v_inicio
  from profile_cargos pc;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.guardar_equipe_do_semestre() from public, anon;
grant execute on function public.guardar_equipe_do_semestre() to authenticated;
