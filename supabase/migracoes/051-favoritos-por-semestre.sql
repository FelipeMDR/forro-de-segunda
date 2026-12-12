-- ============================================================
-- MIGRAÇÃO 051 — 12 favoritos POR SEMESTRE
--
-- O PROBLEMA
-- O teto de 12 favoritos (migração 005) valia para a vida toda: quem
-- guardou 12 fotos no primeiro semestre não guardava mais nada nos
-- seguintes.
--
-- O QUE MUDA
-- O teto passa a ser 12 por período. Período = o que fica entre dois
-- "Encerrar semestre" (tabela `semestres`): o semestre normal, ou a
-- turma de férias, se a organização encerrar no app quando ela acaba.
-- Cada foto conta no período em que foi TIRADA (`criado_em`), não no
-- período em que foi favoritada — guardar uma foto antiga ocupa vaga
-- do semestre dela. Uma foto tirada no instante exato de um
-- encerramento conta no período que ele fechou.
--
-- A mesma regra está em `periodoDe` (src/lib/favoritos.ts) e o teto em
-- LIMITE_FAVORITOS (src/lib/types.ts). Mudou aqui? Mude lá também.
--
-- Rode no SQL Editor (ou `npm run migrar`). Pode rodar mais de uma vez.
-- ============================================================

create or replace function public.favoritar_checkin(
  p_checkin uuid,
  p_valor boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dono uuid;
  v_criado timestamptz;
  v_inicio timestamptz;
  v_fim timestamptz;
  v_total int;
begin
  select user_id, criado_em into v_dono, v_criado
  from public.checkins where id = p_checkin;
  if v_dono is null then
    raise exception 'Check-in não encontrado';
  end if;
  if v_dono <> auth.uid() then
    raise exception 'Você só pode favoritar os seus próprios check-ins';
  end if;

  if p_valor then
    -- Período da foto: do último encerramento ANTES dela ao primeiro
    -- encerramento a partir dela (nulos = sem limite daquele lado)
    select max(encerrado_em) into v_inicio
    from public.semestres where encerrado_em < v_criado;
    select min(encerrado_em) into v_fim
    from public.semestres where encerrado_em >= v_criado;

    select count(*) into v_total
    from public.checkins
    where user_id = auth.uid()
      and favorito
      and id <> p_checkin
      and (v_inicio is null or criado_em > v_inicio)
      and (v_fim is null or criado_em <= v_fim);
    if v_total >= 12 then
      raise exception 'Você já guardou 12 fotos deste semestre. Desmarque uma dele para guardar outra.';
    end if;
  end if;

  update public.checkins set favorito = p_valor where id = p_checkin;
end;
$$;

revoke all on function public.favoritar_checkin(uuid, boolean) from public;
grant execute on function public.favoritar_checkin(uuid, boolean) to authenticated;
