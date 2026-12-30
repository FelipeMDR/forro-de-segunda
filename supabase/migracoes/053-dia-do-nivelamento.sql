-- ============================================================
-- MIGRAÇÃO 053 — Dia do nivelamento
--
-- Inscrição, fila, sorteio dos examinadores, ficha e resultado do
-- nivelamento, do app do aluno ao painel da organização.
--
-- QUEM VÊ O QUÊ (o ponto sensível desta migração)
-- `nivelamento_inscricoes` e `nivelamento_fichas` não têm política
-- nenhuma: ninguém lê nem escreve direto, nem a organização. Tudo passa
-- pelas funções daqui, que filtram por quem pergunta. O aluno só recebe
-- veredito e estrelas depois de `resultado_em`; a mesa nunca recebe
-- veredito; o perfil dos outros só mostra que a pessoa foi avaliada.
--
-- CHECK-IN: um gatilho em `checkins` põe na fila quem está inscrito num
-- nivelamento daquele dia. É a mesma foto que vai para o feed.
--
-- UM EXAME POR VEZ: o próximo só começa quando a mesa encerra o anterior.
--
-- EXAME FINAL (nível 'av'): não tem inscrição. A organização convida
-- ('convidado'), e a pessoa aceita ('inscrito') ou não ('recusou').
--
-- `ficha` é uma CÓPIA dos conceitos do planejamento (migração 052): o
-- examinador precisa ler, e ele não enxerga o planejamento.
--
-- Rode no SQL Editor (ou `npm run migrar`). Pode rodar mais de uma vez.
-- ============================================================

-- ---------------------------------------------------------------- Tabelas

create table if not exists public.nivelamentos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  data date not null,
  inscricoes_de date not null,
  inscricoes_ate date not null,
  /** Quem opera a fila sem ser da organização. */
  mesa uuid[] not null default '{}',
  /** Quando a organização liberou o resultado; null = ainda não. */
  resultado_em timestamptz,
  criado_em timestamptz not null default now(),
  check (inscricoes_de <= inscricoes_ate and inscricoes_ate <= data)
);

create table if not exists public.nivelamento_exames (
  id uuid primary key default gen_random_uuid(),
  nivelamento_id uuid not null references public.nivelamentos(id) on delete cascade,
  nivel text not null check (nivel in ('ini1', 'ini2', 'inter', 'av')),
  hora text not null default '',
  /** um = só quem dança; dupla = fixa, dança + de fora, ficha única; todos = cada um a sua. */
  banca text not null default 'dupla' check (banca in ('um', 'dupla', 'todos')),
  /** { conceitos: [{id, grupo, nome, descricao}], corte: {...} | null, estrelas: [{titulo, texto}] } */
  ficha jsonb not null check (jsonb_array_length(ficha -> 'conceitos') > 0),
  /** Quando a mesa encerrou; só então o próximo exame começa. */
  encerrado_em timestamptz,
  unique (nivelamento_id, nivel)
);

create table if not exists public.nivelamento_examinadores (
  exame_id uuid not null references public.nivelamento_exames(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  /** Funções em que a pessoa dança: decide se ela dança com o aluno ou fica de fora. */
  papeis text[] not null check (
    cardinality(papeis) > 0 and papeis <@ array['Condutor(a)', 'Conduzido(a)']
  ),
  disponivel boolean not null default true,
  /** O número da dupla fixa no exame; null = sem dupla. Nela, cada um tem uma função só. */
  dupla int check (dupla is null or cardinality(papeis) = 1),
  primary key (exame_id, user_id),
  unique (exame_id, dupla, papeis)
);

create table if not exists public.nivelamento_inscricoes (
  id uuid primary key default gen_random_uuid(),
  exame_id uuid not null references public.nivelamento_exames(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  papel_danca text not null check (papel_danca in ('Condutor(a)', 'Conduzido(a)')),
  situacao text not null default 'inscrito'
    check (situacao in ('convidado', 'recusou', 'inscrito', 'na_fila', 'chamado', 'avaliado', 'ausente')),
  /** Quem da organização convidou para o exame final. */
  convidado_por uuid references public.profiles(id) on delete set null,
  chegou_em timestamptz,
  chamado_em timestamptz,
  veredito text check (veredito in ('aprovado', 'reprovado', 'conversa')),
  decidido_por uuid references public.profiles(id) on delete set null,
  decidido_em timestamptz,
  criado_em timestamptz not null default now(),
  unique (exame_id, user_id)
);
create index if not exists nivelamento_inscricoes_user_idx
  on public.nivelamento_inscricoes (user_id);

create table if not exists public.nivelamento_fichas (
  inscricao_id uuid not null references public.nivelamento_inscricoes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  funcao text not null check (funcao in ('dancando', 'de_fora')),
  /** { "<id do conceito>": 1 | 2 | 3 } */
  notas jsonb not null default '{}',
  observacao text not null default '',
  enviada_em timestamptz,
  primary key (inscricao_id, user_id)
);
create index if not exists nivelamento_fichas_user_idx on public.nivelamento_fichas (user_id);

alter table public.nivelamentos enable row level security;
alter table public.nivelamento_exames enable row level security;
alter table public.nivelamento_examinadores enable row level security;
-- Sem política: só as funções abaixo entram
alter table public.nivelamento_inscricoes enable row level security;
alter table public.nivelamento_fichas enable row level security;

drop policy if exists "nivelamentos_organizacao" on public.nivelamentos;
create policy "nivelamentos_organizacao" on public.nivelamentos
  for all to authenticated using (is_organizador()) with check (is_organizador());

drop policy if exists "nivelamento_exames_organizacao" on public.nivelamento_exames;
create policy "nivelamento_exames_organizacao" on public.nivelamento_exames
  for all to authenticated using (is_organizador()) with check (is_organizador());

drop policy if exists "nivelamento_examinadores_organizacao" on public.nivelamento_examinadores;
create policy "nivelamento_examinadores_organizacao" on public.nivelamento_examinadores
  for all to authenticated using (is_organizador()) with check (is_organizador());

insert into public.cargos (nome, ordem) values ('Examinador(a)', 13)
on conflict (nome) do nothing;

-- ---------------------------------------------------------------- Apoio

create or replace function public.nivelamento_hoje()
returns date language sql stable as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

create or replace function public.nivelamento_ordem(p_nivel text)
returns int language sql immutable as $$
  select array_position(array['ini1', 'ini2', 'inter', 'av'], p_nivel)
$$;

/** O nivelamento é hoje e a pessoa já tirou a foto do dia. */
create or replace function public.nivelamento_ja_chegou(p_user uuid, p_data date)
returns boolean language sql stable security definer set search_path = public as $$
  select p_data = nivelamento_hoje() and exists (
    select 1 from checkins
    where user_id = p_user and (criado_em at time zone 'America/Sao_Paulo')::date = p_data
  )
$$;

/** Pode operar a fila: a organização e quem foi escolhido para a mesa. */
create or replace function public.nivelamento_e_mesa(p_nivelamento uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select is_organizador() or exists (
    select 1 from nivelamentos where id = p_nivelamento and auth.uid() = any (mesa)
  )
$$;

/**
 * Os exames na ordem do dia (pela hora, se todos têm; senão, pelo nível) e
 * em que pé estão: só o primeiro não encerrado está valendo.
 */
create or replace function public.nivelamento_etapas(p_nivelamento uuid)
returns table (exame_id uuid, ordem bigint, etapa text)
language sql stable security definer set search_path = public as $$
  select o.id, o.ordem, case
    when o.encerrado_em is not null then 'acabou'
    when o.ordem = min(o.ordem) filter (where o.encerrado_em is null) over () then 'agora'
    else 'depois'
  end
  from (
    select e.id, e.encerrado_em, row_number() over (
      order by case when h.todas then e.hora end, nivelamento_ordem(e.nivel)
    ) as ordem
    from nivelamento_exames e
    cross join (
      select bool_and(z.hora <> '') as todas from nivelamento_exames z where z.nivelamento_id = p_nivelamento
    ) h
    where e.nivelamento_id = p_nivelamento
  ) o
$$;

/** Está numa avaliação agora, como examinador ou como aluno. */
create or replace function public.nivelamento_ocupado(p_user uuid, p_nivelamento uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from nivelamento_inscricoes i
    join nivelamento_exames e on e.id = i.exame_id
    where e.nivelamento_id = p_nivelamento
      and i.situacao = 'chamado'
      and (
        i.user_id = p_user
        or exists (select 1 from nivelamento_fichas f where f.inscricao_id = i.id and f.user_id = p_user)
      )
  )
$$;

/** Quem avalia (ou avaliou) uma inscrição. */
create or replace function public.nivelamento_banca(p_inscricao uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', p.id, 'nome', p.nome, 'avatar_url', p.avatar_url,
    'funcao', f.funcao, 'enviada', f.enviada_em is not null
  ) order by f.funcao, p.nome), '[]'::jsonb)
  from nivelamento_fichas f join profiles p on p.id = f.user_id
  where f.inscricao_id = p_inscricao
$$;

-- ---------------------------------------------------------------- Aluno

/** O que cada pessoa vê do nivelamento: datas, exames e a própria situação. */
create or replace function public.nivelamentos_ver()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id,
    'nome', n.nome,
    'data', n.data,
    'inscricoes_de', n.inscricoes_de,
    'inscricoes_ate', n.inscricoes_ate,
    'resultado_em', n.resultado_em,
    'sou_mesa', nivelamento_e_mesa(n.id),
    'examino', exists (
      select 1 from nivelamento_examinadores x
      join nivelamento_exames e on e.id = x.exame_id
      where e.nivelamento_id = n.id and x.user_id = auth.uid()
    ),
    'exames', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'nivel', e.nivel, 'hora', e.hora, 'banca', e.banca, 'etapa', t.etapa
      ) order by t.ordem), '[]'::jsonb)
      from nivelamento_etapas(n.id) t join nivelamento_exames e on e.id = t.exame_id
    ),
    'inscricoes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id,
        'exame_id', i.exame_id,
        'papel_danca', i.papel_danca,
        'situacao', i.situacao,
        'na_frente', case when i.situacao = 'na_fila' then (
          select count(*) from nivelamento_inscricoes o
          where o.exame_id = i.exame_id and o.situacao = 'na_fila'
            and (o.chegou_em, o.id) < (i.chegou_em, i.id)
        ) end,
        'banca', case when i.situacao = 'chamado' then nivelamento_banca(i.id) else '[]'::jsonb end,
        'veredito', case when n.resultado_em is not null then i.veredito end,
        'convite', case when p.id is not null then jsonb_build_object(
          'em', i.criado_em,
          'por', jsonb_build_object('user_id', p.id, 'nome', p.nome, 'avatar_url', p.avatar_url)
        ) end
      ) order by nivelamento_ordem(e.nivel)), '[]'::jsonb)
      from nivelamento_inscricoes i
      join nivelamento_exames e on e.id = i.exame_id
      left join profiles p on p.id = i.convidado_por
      where e.nivelamento_id = n.id and i.user_id = auth.uid()
    )
  ) order by n.data desc), '[]'::jsonb)
  from nivelamentos n
  where n.data >= nivelamento_hoje() - 30
     or is_organizador()
     or exists (
       select 1 from nivelamento_inscricoes i
       join nivelamento_exames e on e.id = i.exame_id
       where e.nivelamento_id = n.id and i.user_id = auth.uid()
     )
$$;

create or replace function public.nivelamento_inscrever(p_exame uuid, p_papel text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_hoje date := nivelamento_hoje();
  v_nivel text;
  n nivelamentos;
begin
  if v_uid is null then
    raise exception 'Entre no app para se inscrever';
  end if;
  select nivel into v_nivel from nivelamento_exames where id = p_exame;
  select x.* into n from nivelamentos x
    join nivelamento_exames e on e.nivelamento_id = x.id where e.id = p_exame;
  if n.id is null then
    raise exception 'Esse nivelamento não existe mais';
  elsif v_nivel = 'av' then
    raise exception 'O exame final é por convite da organização';
  elsif exists (select 1 from nivelamento_exames where id = p_exame and encerrado_em is not null) then
    raise exception 'Esse exame já acabou. Fale com a mesa.';
  elsif v_hoje < n.inscricoes_de then
    raise exception 'As inscrições ainda não abriram';
  elsif v_hoje > n.inscricoes_ate then
    raise exception 'As inscrições já fecharam. Fale com a organização.';
  end if;

  -- Já inscrito: só troca a função
  update nivelamento_inscricoes set papel_danca = p_papel
  where exame_id = p_exame and user_id = v_uid and situacao = 'inscrito';
  if found then return; end if;

  if exists (
    select 1 from nivelamento_inscricoes where exame_id = p_exame and user_id = v_uid
  ) then
    raise exception 'Você já fez o check-in nesse exame';
  end if;
  -- Quem está em dúvida tenta também o nível logo abaixo: dois, e vizinhos
  if (
    select count(*) > 1 or coalesce(bool_or(abs(nivelamento_ordem(e.nivel) - nivelamento_ordem(v_nivel)) > 1), false)
    from nivelamento_inscricoes i join nivelamento_exames e on e.id = i.exame_id
    where e.nivelamento_id = n.id and i.user_id = v_uid and e.nivel <> 'av'
  ) then
    raise exception 'Dá para se inscrever em até dois níveis seguidos';
  end if;

  insert into nivelamento_inscricoes (exame_id, user_id, papel_danca) values (p_exame, v_uid, p_papel);
  -- Inscrição no próprio dia, com a foto já tirada: entra direto na fila
  if nivelamento_ja_chegou(v_uid, n.data) then
    update nivelamento_inscricoes set situacao = 'na_fila', chegou_em = clock_timestamp()
    where exame_id = p_exame and user_id = v_uid;
  end if;
end;
$$;

create or replace function public.nivelamento_desistir(p_inscricao uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from nivelamento_inscricoes
  where id = p_inscricao and user_id = auth.uid() and situacao in ('inscrito', 'na_fila')
    -- Do exame final a pessoa não some: a organização precisa saber que ela não vai
    and exame_id in (select id from nivelamento_exames where nivel <> 'av');
  if not found then
    raise exception 'Essa inscrição não pode mais ser cancelada pelo app';
  end if;
end;
$$;

/** Resposta ao convite do exame final. Dá para mudar de ideia até ser chamado. */
create or replace function public.nivelamento_responder(p_inscricao uuid, p_sim boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  n nivelamentos;
  v_encerrado timestamptz;
begin
  select x.* into n from nivelamentos x
    join nivelamento_exames e on e.nivelamento_id = x.id
    join nivelamento_inscricoes i on i.exame_id = e.id
    where i.id = p_inscricao and i.user_id = auth.uid() and e.nivel = 'av';
  if n.id is null then
    raise exception 'Esse convite não existe mais';
  end if;
  perform pg_advisory_xact_lock(hashtext('nivelamento'), hashtext(n.id::text));
  select e.encerrado_em into v_encerrado from nivelamento_exames e
    join nivelamento_inscricoes i on i.exame_id = e.id where i.id = p_inscricao;
  if n.resultado_em is not null or v_encerrado is not null or n.data < nivelamento_hoje() then
    raise exception 'O exame final já acabou';
  end if;
  if p_sim then
    update nivelamento_inscricoes set
      situacao = case when nivelamento_ja_chegou(user_id, n.data) then 'na_fila' else 'inscrito' end,
      chegou_em = case when nivelamento_ja_chegou(user_id, n.data) then clock_timestamp() end
    where id = p_inscricao and situacao in ('convidado', 'recusou');
  else
    update nivelamento_inscricoes set situacao = 'recusou', chegou_em = null
    where id = p_inscricao and situacao in ('convidado', 'inscrito', 'na_fila');
  end if;
  if not found then
    raise exception 'Esse convite já foi respondido. Fale com a organização.';
  end if;
end;
$$;

/** A foto do dia põe na fila. Não mexe em quem já foi chamado ou marcado como ausente. */
create or replace function public.nivelamento_checkin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update nivelamento_inscricoes i
  set situacao = 'na_fila', chegou_em = clock_timestamp()
  from nivelamento_exames e
  join nivelamentos n on n.id = e.nivelamento_id
  where e.id = i.exame_id
    and i.user_id = new.user_id
    -- Convidado que não respondeu e apareceu: aceitou
    and i.situacao in ('inscrito', 'convidado')
    and n.resultado_em is null
    and n.data = (new.criado_em at time zone 'America/Sao_Paulo')::date;
  return new;
end;
$$;

drop trigger if exists checkins_nivelamento on public.checkins;
create trigger checkins_nivelamento
  after insert on public.checkins
  for each row execute function public.nivelamento_checkin();

-- ---------------------------------------------------------------- Mesa

create or replace function public.nivelamento_fila(p_nivelamento uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_org boolean := is_organizador();
begin
  if not nivelamento_e_mesa(p_nivelamento) then
    raise exception 'Só a mesa do nivelamento vê a fila';
  end if;
  return (
    select jsonb_build_object(
      'id', n.id, 'nome', n.nome, 'data', n.data,
      'inscricoes_de', n.inscricoes_de, 'inscricoes_ate', n.inscricoes_ate,
      'resultado_em', n.resultado_em,
      'mesa', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'user_id', p.id, 'nome', p.nome, 'avatar_url', p.avatar_url
        ) order by p.nome), '[]'::jsonb)
        from profiles p where p.id = any (n.mesa)
      ),
      'exames', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', e.id, 'nivel', e.nivel, 'hora', e.hora, 'banca', e.banca, 'etapa', t.etapa,
          'conceitos', jsonb_array_length(e.ficha -> 'conceitos'),
          'examinadores', (
            select coalesce(jsonb_agg(jsonb_build_object(
              'user_id', p.id, 'nome', p.nome, 'avatar_url', p.avatar_url,
              'papeis', to_jsonb(x.papeis), 'disponivel', x.disponivel, 'dupla', x.dupla,
              'ocupado', nivelamento_ocupado(p.id, n.id)
            ) order by p.nome), '[]'::jsonb)
            from nivelamento_examinadores x join profiles p on p.id = x.user_id
            where x.exame_id = e.id
          ),
          'inscricoes', (
            select coalesce(jsonb_agg(jsonb_build_object(
              'id', i.id, 'user_id', p.id, 'nome', p.nome, 'avatar_url', p.avatar_url,
              'papel_danca', i.papel_danca, 'situacao', i.situacao,
              'chegou_em', i.chegou_em, 'chamado_em', i.chamado_em,
              'banca', nivelamento_banca(i.id),
              -- A mesa não é a organização: ela não fica sabendo o resultado
              'veredito', case when v_org then i.veredito end
            ) order by i.chegou_em nulls last, p.nome, i.id), '[]'::jsonb)
            from nivelamento_inscricoes i join profiles p on p.id = i.user_id
            where i.exame_id = e.id
          )
        ) order by t.ordem), '[]'::jsonb)
        from nivelamento_etapas(n.id) t join nivelamento_exames e on e.id = t.exame_id
      )
    )
    from nivelamentos n where n.id = p_nivelamento
  );
end;
$$;

/**
 * Sorteia a banca entre quem está livre; quem avaliou menos vem antes e o
 * acaso desempata. Dança quem faz a função oposta à do aluno; o de fora da
 * dupla faz a mesma. As duplas são fixas, montadas pela organização: o
 * sorteio é entre elas, e só entra a que está com os dois livres.
 * Sem banca possível, não devolve nada.
 */
create or replace function public.nivelamento_sortear(p_exame uuid, p_aluno uuid, p_papel text)
returns table (examinador uuid, papel_na_banca text)
language plpgsql security definer set search_path = public as $$
declare
  v_nivelamento uuid;
  v_banca text;
  v_oposto text := case p_papel when 'Condutor(a)' then 'Conduzido(a)' else 'Condutor(a)' end;
  v_danca uuid;
  v_fora uuid;
begin
  select e.nivelamento_id, e.banca into v_nivelamento, v_banca
  from nivelamento_exames e where e.id = p_exame;

  with livres as (
    select x.user_id, x.papeis, x.dupla, (
      select count(*) from nivelamento_fichas f
      join nivelamento_inscricoes i on i.id = f.inscricao_id
      join nivelamento_exames e on e.id = i.exame_id
      where f.user_id = x.user_id and e.nivelamento_id = v_nivelamento
    ) as carga
    from nivelamento_examinadores x
    where x.exame_id = p_exame and x.disponivel and x.user_id <> p_aluno
      and not nivelamento_ocupado(x.user_id, v_nivelamento)
  )
  select d.user_id, f.user_id into v_danca, v_fora
  from livres d
  left join livres f
    on v_banca = 'dupla' and f.dupla = d.dupla and p_papel = any (f.papeis)
  where v_oposto = any (d.papeis) and (v_banca <> 'dupla' or f.user_id is not null)
  order by d.carga + coalesce(f.carga, 0), random()
  limit 1;

  if v_danca is null then return; end if;
  return query select v_danca, 'dancando'::text;
  if v_banca = 'dupla' then
    return query select v_fora, 'de_fora'::text;
  elsif v_banca = 'todos' then
    return query
      select x.user_id, 'de_fora'::text from nivelamento_examinadores x
      where x.exame_id = p_exame and x.disponivel and x.user_id not in (p_aluno, v_danca)
        and not nivelamento_ocupado(x.user_id, v_nivelamento);
  end if;
end;
$$;

/**
 * Chama o primeiro da fila que pode ser atendido agora (ou a pessoa
 * indicada) e devolve a inscrição chamada.
 */
create or replace function public.nivelamento_chamar(p_exame uuid, p_inscricao uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  n nivelamentos;
  i record;
  v_alguem boolean := false;
  v_etapa text;
begin
  select x.* into n from nivelamentos x
    join nivelamento_exames e on e.nivelamento_id = x.id where e.id = p_exame;
  if n.id is null or not nivelamento_e_mesa(n.id) then
    raise exception 'Só a mesa do nivelamento chama a fila';
  elsif n.resultado_em is not null then
    raise exception 'O resultado já foi liberado';
  end if;
  -- Duas pessoas na mesa tocando juntas não podem sortear o mesmo examinador
  perform pg_advisory_xact_lock(hashtext('nivelamento'), hashtext(n.id::text));
  select etapa into v_etapa from nivelamento_etapas(n.id) where exame_id = p_exame;
  if v_etapa = 'depois' then
    raise exception 'O exame anterior ainda não acabou';
  elsif v_etapa = 'acabou' then
    raise exception 'Esse exame já acabou. Reabra para chamar mais alguém.';
  end if;

  for i in
    select q.id, q.user_id, q.papel_danca from nivelamento_inscricoes q
    where q.exame_id = p_exame and q.situacao = 'na_fila'
      and (p_inscricao is null or q.id = p_inscricao)
      -- Inscrito em dois níveis não pode ser chamado nos dois ao mesmo tempo
      and not nivelamento_ocupado(q.user_id, n.id)
    order by q.chegou_em, q.id
  loop
    v_alguem := true;
    insert into nivelamento_fichas (inscricao_id, user_id, funcao)
      select i.id, s.examinador, s.papel_na_banca
      from nivelamento_sortear(p_exame, i.user_id, i.papel_danca) s;
    if found then
      update nivelamento_inscricoes set situacao = 'chamado', chamado_em = now() where id = i.id;
      return i.id;
    end if;
  end loop;

  if v_alguem then
    raise exception 'Nenhuma banca livre agora para quem está esperando';
  end if;
  raise exception 'Não tem ninguém para chamar nessa fila';
end;
$$;

/** 'chegou' (vai para o fim da fila), 'voltar' (desfaz a chamada, no mesmo lugar) ou 'ausente'. */
create or replace function public.nivelamento_mover(p_inscricao uuid, p_acao text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_nivelamento uuid;
  v_situacao text;
begin
  select e.nivelamento_id into v_nivelamento from nivelamento_inscricoes i
    join nivelamento_exames e on e.id = i.exame_id where i.id = p_inscricao;
  if v_nivelamento is null or not nivelamento_e_mesa(v_nivelamento) then
    raise exception 'Só a mesa do nivelamento mexe na fila';
  end if;
  perform pg_advisory_xact_lock(hashtext('nivelamento'), hashtext(v_nivelamento::text));
  if exists (select 1 from nivelamentos where id = v_nivelamento and resultado_em is not null) then
    raise exception 'O resultado já foi liberado';
  end if;
  if exists (
    select 1 from nivelamento_fichas where inscricao_id = p_inscricao and enviada_em is not null
  ) then
    raise exception 'A avaliação dessa pessoa já foi enviada';
  end if;
  select situacao into v_situacao from nivelamento_inscricoes where id = p_inscricao;

  if p_acao = 'chegou' and v_situacao in ('inscrito', 'convidado', 'recusou', 'ausente') then
    update nivelamento_inscricoes
    set situacao = 'na_fila', chegou_em = clock_timestamp(), chamado_em = null where id = p_inscricao;
  elsif p_acao = 'voltar' and v_situacao = 'chamado' then
    delete from nivelamento_fichas where inscricao_id = p_inscricao;
    update nivelamento_inscricoes set situacao = 'na_fila', chamado_em = null where id = p_inscricao;
  elsif p_acao = 'ausente' and v_situacao in ('na_fila', 'chamado') then
    delete from nivelamento_fichas where inscricao_id = p_inscricao;
    update nivelamento_inscricoes set situacao = 'ausente' where id = p_inscricao;
  else
    raise exception 'Essa pessoa já mudou de situação. Confira a fila de novo.';
  end if;
end;
$$;

/**
 * Convida para o exame final, onde ninguém se inscreve; com `p_papel` nulo,
 * cancela o convite. Quem recusou pode ser convidado de novo.
 */
create or replace function public.nivelamento_convidar(p_exame uuid, p_user uuid, p_papel text)
returns void language plpgsql security definer set search_path = public as $$
declare
  e record;
begin
  if not is_organizador() then
    raise exception 'Só a organização convida para o exame final';
  end if;
  select x.nivel, x.encerrado_em, n.id as nivelamento_id, n.resultado_em into e
  from nivelamento_exames x join nivelamentos n on n.id = x.nivelamento_id where x.id = p_exame;
  if e.nivel is distinct from 'av' then
    raise exception 'Só o exame final é por convite';
  elsif e.resultado_em is not null or e.encerrado_em is not null then
    raise exception 'O exame final já acabou';
  end if;
  perform pg_advisory_xact_lock(hashtext('nivelamento'), hashtext(e.nivelamento_id::text));
  if p_papel is null then
    delete from nivelamento_inscricoes
    where exame_id = p_exame and user_id = p_user and situacao not in ('chamado', 'avaliado');
    if not found then
      raise exception 'Essa pessoa já foi chamada para o exame';
    end if;
    return;
  end if;
  insert into nivelamento_inscricoes as i (exame_id, user_id, papel_danca, situacao, convidado_por)
  values (p_exame, p_user, p_papel, 'convidado', auth.uid())
  on conflict (exame_id, user_id) do update set
    papel_danca = excluded.papel_danca, situacao = 'convidado',
    convidado_por = excluded.convidado_por, criado_em = now()
  where i.situacao = 'recusou';
  if not found then
    raise exception 'Essa pessoa já foi convidada';
  end if;
end;
$$;

/**
 * Inscreve alguém na mão, fora do prazo ou sem celular. No dia, já entra na
 * fila. No exame final, só a organização; antes do dia, é um convite.
 */
create or replace function public.nivelamento_adicionar(p_exame uuid, p_user uuid, p_papel text)
returns void language plpgsql security definer set search_path = public as $$
declare
  n nivelamentos;
  v_no_dia boolean;
  v_final boolean := exists (select 1 from nivelamento_exames where id = p_exame and nivel = 'av');
begin
  select x.* into n from nivelamentos x
    join nivelamento_exames e on e.nivelamento_id = x.id where e.id = p_exame;
  if n.id is null or not nivelamento_e_mesa(n.id) then
    raise exception 'Só a mesa do nivelamento inscreve outra pessoa';
  elsif v_final and not is_organizador() then
    raise exception 'Só a organização convida para o exame final';
  elsif n.resultado_em is not null then
    raise exception 'O resultado já foi liberado';
  elsif exists (select 1 from nivelamento_exames where id = p_exame and encerrado_em is not null) then
    raise exception 'Esse exame já acabou. Reabra para inscrever mais alguém.';
  end if;
  v_no_dia := n.data = nivelamento_hoje();
  if v_final and not v_no_dia then
    perform nivelamento_convidar(p_exame, p_user, p_papel);
    return;
  end if;
  insert into nivelamento_inscricoes (exame_id, user_id, papel_danca, situacao, chegou_em, convidado_por)
  values (
    p_exame, p_user, p_papel,
    case when v_no_dia then 'na_fila' else 'inscrito' end,
    case when v_no_dia then clock_timestamp() end,
    case when v_final then auth.uid() end
  )
  on conflict (exame_id, user_id) do nothing;
  if not found then
    raise exception 'Essa pessoa já está nesse exame';
  end if;
end;
$$;

/** Encerra o exame, e o próximo começa; com `p_sim` falso, reabre (alguém chegou atrasado). */
create or replace function public.nivelamento_encerrar(p_exame uuid, p_sim boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  n nivelamentos;
begin
  select x.* into n from nivelamentos x
    join nivelamento_exames e on e.nivelamento_id = x.id where e.id = p_exame;
  if n.id is null or not nivelamento_e_mesa(n.id) then
    raise exception 'Só a mesa do nivelamento encerra um exame';
  elsif n.resultado_em is not null then
    raise exception 'O resultado já foi liberado';
  end if;
  perform pg_advisory_xact_lock(hashtext('nivelamento'), hashtext(n.id::text));
  -- Só um exame vale por vez, então quem está sendo avaliado está no de agora
  if exists (
    select 1 from nivelamento_inscricoes i join nivelamento_exames e on e.id = i.exame_id
    where e.nivelamento_id = n.id and i.situacao = 'chamado'
  ) then
    raise exception 'Ainda tem gente sendo avaliada. Espere terminar.';
  elsif p_sim and exists (
    select 1 from nivelamento_etapas(n.id) where exame_id = p_exame and etapa = 'depois'
  ) then
    raise exception 'Esse exame ainda não começou';
  end if;
  update nivelamento_exames
  set encerrado_em = case when p_sim then coalesce(encerrado_em, now()) end where id = p_exame;
end;
$$;

-- ---------------------------------------------------------------- Examinador

/** As avaliações de quem pergunta, com a ficha do exame. */
create or replace function public.nivelamento_minhas_fichas(p_nivelamento uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (
    select 1 from nivelamento_examinadores x join nivelamento_exames e on e.id = x.exame_id
    where e.nivelamento_id = p_nivelamento and x.user_id = auth.uid()
  ) and not exists (
    select 1 from nivelamento_fichas f
    join nivelamento_inscricoes i on i.id = f.inscricao_id
    join nivelamento_exames e on e.id = i.exame_id
    where e.nivelamento_id = p_nivelamento and f.user_id = auth.uid()
  ) then
    raise exception 'Você não está entre os examinadores desse nivelamento';
  end if;
  return (
    select jsonb_build_object(
      'nome', n.nome, 'data', n.data, 'resultado_em', n.resultado_em,
      'disponivel', coalesce((
        select bool_or(x.disponivel) from nivelamento_examinadores x
        join nivelamento_exames e on e.id = x.exame_id
        where e.nivelamento_id = n.id and x.user_id = auth.uid()
      ), false),
      'agora', (
        select e.nivel from nivelamento_etapas(n.id) t join nivelamento_exames e on e.id = t.exame_id
        where t.etapa = 'agora'
      ),
      'exames', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', e.id, 'nivel', e.nivel, 'hora', e.hora, 'banca', e.banca, 'etapa', t.etapa, 'ficha', e.ficha,
          'parceiro', par.quem,
          'sem_dupla', e.banca = 'dupla' and eu.user_id is not null and par.quem is null
        ) order by t.ordem), '[]'::jsonb)
        from nivelamento_etapas(n.id) t
        join nivelamento_exames e on e.id = t.exame_id
        left join nivelamento_examinadores eu on eu.exame_id = e.id and eu.user_id = auth.uid()
        left join lateral (
          select jsonb_build_object(
            'user_id', p.id, 'nome', p.nome, 'avatar_url', p.avatar_url, 'disponivel', x.disponivel
          ) as quem
          from nivelamento_examinadores x join profiles p on p.id = x.user_id
          where e.banca = 'dupla' and x.exame_id = e.id and x.dupla = eu.dupla and x.user_id <> eu.user_id
        ) par on true
        where eu.user_id is not null or exists (
          select 1 from nivelamento_fichas f join nivelamento_inscricoes i on i.id = f.inscricao_id
          where i.exame_id = e.id and f.user_id = auth.uid()
        )
      ),
      'avaliacoes', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'inscricao_id', i.id, 'exame_id', i.exame_id,
          'aluno', jsonb_build_object('user_id', p.id, 'nome', p.nome, 'avatar_url', p.avatar_url),
          'papel_danca', i.papel_danca, 'situacao', i.situacao, 'chamado_em', i.chamado_em,
          'veredito', i.veredito,
          'fichas', (
            select jsonb_agg(jsonb_build_object(
              'user_id', fp.id, 'nome', fp.nome, 'avatar_url', fp.avatar_url,
              'funcao', f.funcao, 'enviada', f.enviada_em is not null,
              -- Cada um dá a sua nota sem ver a dos outros: só abre com todas enviadas
              'notas', case when ver.pode or f.user_id = auth.uid() then f.notas end,
              'observacao', case when ver.pode or f.user_id = auth.uid() then f.observacao end
            ) order by f.funcao, fp.nome)
            from nivelamento_fichas f
            join profiles fp on fp.id = f.user_id
            cross join (
              select e.banca <> 'todos' or not exists (
                select 1 from nivelamento_fichas z where z.inscricao_id = i.id and z.enviada_em is null
              ) as pode
            ) ver
            where f.inscricao_id = i.id
          )
        ) order by i.chamado_em desc), '[]'::jsonb)
        from nivelamento_inscricoes i
        join nivelamento_exames e on e.id = i.exame_id
        join profiles p on p.id = i.user_id
        where e.nivelamento_id = n.id
          and exists (select 1 from nivelamento_fichas m where m.inscricao_id = i.id and m.user_id = auth.uid())
      )
    )
    from nivelamentos n where n.id = p_nivelamento
  );
end;
$$;

/**
 * Guarda as notas que vieram, somando às que já existem: na dupla os dois
 * podem marcar ao mesmo tempo, cada um um conceito, sem um apagar o outro.
 * `p_observacao` nula = não mexe. Vale até o resultado ser liberado.
 */
create or replace function public.nivelamento_salvar_ficha(
  p_inscricao uuid, p_notas jsonb, p_observacao text, p_enviar boolean
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_banca text;
  v_ids text[];
  v_faltam int;
begin
  select e.banca, array(select c ->> 'id' from jsonb_array_elements(e.ficha -> 'conceitos') c)
  into v_banca, v_ids
  from nivelamento_fichas f
  join nivelamento_inscricoes i on i.id = f.inscricao_id
  join nivelamento_exames e on e.id = i.exame_id
  join nivelamentos n on n.id = e.nivelamento_id
  where f.inscricao_id = p_inscricao and f.user_id = auth.uid()
    and i.situacao in ('chamado', 'avaliado') and n.resultado_em is null;
  if v_banca is null then
    raise exception 'Essa avaliação não está mais com você';
  end if;
  if exists (
    select 1 from jsonb_each(coalesce(p_notas, '{}')) k
    where k.key <> all (v_ids) or k.value not in ('1'::jsonb, '2'::jsonb, '3'::jsonb)
  ) then
    raise exception 'Nota inválida para essa ficha';
  end if;

  update nivelamento_fichas
  set notas = notas || coalesce(p_notas, '{}'), observacao = coalesce(p_observacao, observacao)
  where inscricao_id = p_inscricao and (v_banca = 'dupla' or user_id = auth.uid());

  if p_enviar then
    select count(*) into v_faltam from unnest(v_ids) id
    where not (select notas from nivelamento_fichas
               where inscricao_id = p_inscricao and user_id = auth.uid()) ? id;
    if v_faltam > 0 then
      raise exception 'Falta dar nota em % conceito(s)', v_faltam;
    end if;
    update nivelamento_fichas set enviada_em = coalesce(enviada_em, now())
    where inscricao_id = p_inscricao and (v_banca = 'dupla' or user_id = auth.uid());
  end if;
end;
$$;

/**
 * Aprovado, não aprovado ou em conversa. Com todas as fichas enviadas; a
 * organização pode fechar mesmo se alguém da banca foi embora sem enviar.
 */
create or replace function public.nivelamento_decidir(p_inscricao uuid, p_veredito text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_org boolean := is_organizador();
  v_enviadas int;
  v_total int;
begin
  if not v_org and not exists (
    select 1 from nivelamento_fichas where inscricao_id = p_inscricao and user_id = auth.uid()
  ) then
    raise exception 'Só quem avaliou decide';
  end if;
  if exists (
    select 1 from nivelamento_inscricoes i
    join nivelamento_exames e on e.id = i.exame_id
    join nivelamentos n on n.id = e.nivelamento_id
    where i.id = p_inscricao and n.resultado_em is not null
  ) then
    raise exception 'O resultado já foi liberado';
  end if;
  select count(enviada_em), count(*) into v_enviadas, v_total
  from nivelamento_fichas where inscricao_id = p_inscricao;
  if v_enviadas = 0 or (v_enviadas < v_total and not v_org) then
    raise exception 'Ainda falta ficha para fechar essa avaliação';
  end if;
  update nivelamento_inscricoes
  set situacao = 'avaliado', veredito = p_veredito, decidido_por = auth.uid(), decidido_em = now()
  where id = p_inscricao and situacao in ('chamado', 'avaliado');
end;
$$;

/** Pausa: sai do sorteio (água, banheiro) sem sair do grupo. A dupla espera junto. */
create or replace function public.nivelamento_disponivel(p_nivelamento uuid, p_sim boolean)
returns void language sql security definer set search_path = public as $$
  update nivelamento_examinadores x set disponivel = p_sim
  from nivelamento_exames e
  where e.id = x.exame_id and e.nivelamento_id = p_nivelamento and x.user_id = auth.uid()
$$;

-- ---------------------------------------------------------------- Organização

/** Cria (sem id) ou atualiza o nivelamento e os exames dele, tudo junto. */
create or replace function public.nivelamento_salvar(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
begin
  if not is_organizador() then
    raise exception 'Só a organização cuida do nivelamento';
  end if;
  if v_id is null then
    insert into nivelamentos (nome, data, inscricoes_de, inscricoes_ate)
    values (trim(p ->> 'nome'), (p ->> 'data')::date, (p ->> 'inscricoes_de')::date, (p ->> 'inscricoes_ate')::date)
    returning id into v_id;
  else
    update nivelamentos set
      nome = trim(p ->> 'nome'), data = (p ->> 'data')::date,
      inscricoes_de = (p ->> 'inscricoes_de')::date, inscricoes_ate = (p ->> 'inscricoes_ate')::date
    where id = v_id;
    if not found then
      raise exception 'Esse nivelamento não existe mais';
    end if;
  end if;

  if exists (
    select 1 from nivelamento_exames e join nivelamento_inscricoes i on i.exame_id = e.id
    where e.nivelamento_id = v_id
      and e.nivel not in (select x ->> 'nivel' from jsonb_array_elements(p -> 'exames') x)
  ) then
    raise exception 'Não dá para tirar um exame que já tem gente inscrita';
  end if;
  delete from nivelamento_exames e
  where e.nivelamento_id = v_id
    and e.nivel not in (select x ->> 'nivel' from jsonb_array_elements(p -> 'exames') x);

  update nivelamento_exames e set
    hora = x.v ->> 'hora',
    banca = x.v ->> 'banca',
    -- Com avaliação em andamento a ficha não muda: as notas apontam para ela
    ficha = case
      when jsonb_typeof(x.v -> 'ficha') = 'object' and not exists (
        select 1 from nivelamento_fichas f join nivelamento_inscricoes i on i.id = f.inscricao_id
        where i.exame_id = e.id
      ) then x.v -> 'ficha'
      else e.ficha
    end
  from jsonb_array_elements(p -> 'exames') as x(v)
  where e.nivelamento_id = v_id and e.nivel = x.v ->> 'nivel';

  insert into nivelamento_exames (nivelamento_id, nivel, hora, banca, ficha)
  select v_id, v ->> 'nivel', v ->> 'hora', v ->> 'banca', v -> 'ficha'
  from jsonb_array_elements(p -> 'exames') as x(v)
  on conflict (nivelamento_id, nivel) do nothing;
  return v_id;
end;
$$;

/** Põe no grupo de um nível (e dá o cargo) ou, com `p_papeis` vazio, tira do grupo. */
create or replace function public.nivelamento_examinador(p_exame uuid, p_user uuid, p_papeis text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_organizador() then
    raise exception 'Só a organização escolhe os examinadores';
  end if;
  if coalesce(cardinality(p_papeis), 0) = 0 then
    delete from nivelamento_examinadores where exame_id = p_exame and user_id = p_user;
    return;
  end if;
  insert into nivelamento_examinadores (exame_id, user_id, papeis) values (p_exame, p_user, p_papeis)
  on conflict (exame_id, user_id) do update set papeis = excluded.papeis, dupla = null;
  insert into profile_cargos (user_id, cargo) values (p_user, 'Examinador(a)') on conflict do nothing;
end;
$$;

/**
 * Monta uma dupla fixa ou, com `p_numero`, troca alguém de uma que existe.
 * Quem fica sem par continua no exame, fora do sorteio, até ganhar outro.
 */
create or replace function public.nivelamento_dupla(
  p_exame uuid, p_condutor uuid, p_conduzido uuid, p_numero int default null
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_numero int := p_numero;
begin
  if not is_organizador() then
    raise exception 'Só a organização escolhe os examinadores';
  elsif p_condutor = p_conduzido then
    raise exception 'A dupla precisa de duas pessoas';
  end if;
  -- Duas pessoas da organização montando ao mesmo tempo pegariam o mesmo número
  perform 1 from nivelamento_exames where id = p_exame for update;
  if v_numero is null then
    select n into v_numero from generate_series(1, 1000) n
    where (
      select count(*) from nivelamento_examinadores x
      where x.exame_id = p_exame and x.dupla = n and x.user_id not in (p_condutor, p_conduzido)
    ) < 2
    order by n limit 1;
  end if;
  update nivelamento_examinadores set dupla = null where exame_id = p_exame and dupla = v_numero;
  insert into nivelamento_examinadores (exame_id, user_id, papeis, dupla) values
    (p_exame, p_condutor, array['Condutor(a)'], v_numero),
    (p_exame, p_conduzido, array['Conduzido(a)'], v_numero)
  on conflict (exame_id, user_id) do update set papeis = excluded.papeis, dupla = excluded.dupla;
  insert into profile_cargos (user_id, cargo)
    select u, 'Examinador(a)' from unnest(array[p_condutor, p_conduzido]) u
  on conflict do nothing;
end;
$$;

/** Depois do anúncio ao vivo. Dá para recolher se alguém tocou sem querer. */
create or replace function public.nivelamento_liberar(p_nivelamento uuid, p_sim boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_abertas int;
begin
  if not is_organizador() then
    raise exception 'Só a organização libera o resultado';
  end if;
  perform pg_advisory_xact_lock(hashtext('nivelamento'), hashtext(p_nivelamento::text));
  if p_sim then
    select count(*) into v_abertas
    from nivelamento_inscricoes i join nivelamento_exames e on e.id = i.exame_id
    where e.nivelamento_id = p_nivelamento
      and (i.situacao = 'chamado' or i.veredito = 'conversa');
    if v_abertas > 0 then
      raise exception 'Ainda falta decidir % avaliação(ões)', v_abertas;
    end if;
  end if;
  update nivelamentos set resultado_em = case when p_sim then now() end where id = p_nivelamento;
end;
$$;

-- ---------------------------------------------------------------- Resultado

/** A ficha avaliada. O dono só depois da liberação; banca e organização, sempre. */
create or replace function public.nivelamento_resultado(p_inscricao uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb;
begin
  select jsonb_build_object(
    'inscricao_id', i.id, 'nome', n.nome, 'data', n.data, 'nivel', e.nivel, 'banca', e.banca,
    'papel_danca', i.papel_danca, 'veredito', i.veredito,
    'aluno', jsonb_build_object('user_id', p.id, 'nome', p.nome, 'avatar_url', p.avatar_url),
    -- Os cortes são assunto da equipe: não vão para o aluno
    'ficha', e.ficha - 'corte',
    'fichas', (
      select jsonb_agg(jsonb_build_object(
        'user_id', fp.id, 'nome', fp.nome, 'avatar_url', fp.avatar_url,
        'funcao', f.funcao, 'enviada', f.enviada_em is not null,
        'notas', f.notas, 'observacao', f.observacao
      ) order by f.funcao, fp.nome)
      from nivelamento_fichas f join profiles fp on fp.id = f.user_id
      where f.inscricao_id = i.id and f.enviada_em is not null
    )
  ) into r
  from nivelamento_inscricoes i
  join nivelamento_exames e on e.id = i.exame_id
  join nivelamentos n on n.id = e.nivelamento_id
  join profiles p on p.id = i.user_id
  where i.id = p_inscricao and i.situacao = 'avaliado' and (
    (i.user_id = auth.uid() and n.resultado_em is not null)
    or (i.user_id <> auth.uid() and (
      is_organizador()
      or exists (select 1 from nivelamento_fichas f where f.inscricao_id = i.id and f.user_id = auth.uid())
    ))
  );
  if r is null then
    raise exception 'Esse resultado ainda não está disponível';
  end if;
  return r;
end;
$$;

/** Para o distintivo: em que exames a pessoa foi avaliada. Nunca diz se passou. */
create or replace function public.nivelamentos_do_perfil(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'inscricao_id', i.id, 'nome', n.nome, 'data', n.data, 'nivel', e.nivel,
    'com_resultado', i.user_id = auth.uid() and n.resultado_em is not null
  ) order by n.data desc, nivelamento_ordem(e.nivel) desc), '[]'::jsonb)
  from nivelamento_inscricoes i
  join nivelamento_exames e on e.id = i.exame_id
  join nivelamentos n on n.id = e.nivelamento_id
  where i.user_id = p_user and i.situacao = 'avaliado'
$$;

-- ---------------------------------------------------------------- Permissões

revoke all on function
  public.nivelamento_etapas(uuid),
  public.nivelamento_ja_chegou(uuid, date),
  public.nivelamento_ocupado(uuid, uuid),
  public.nivelamento_banca(uuid),
  public.nivelamento_sortear(uuid, uuid, text),
  public.nivelamento_checkin()
from public, anon, authenticated;

revoke all on function
  public.nivelamento_e_mesa(uuid),
  public.nivelamentos_ver(),
  public.nivelamento_inscrever(uuid, text),
  public.nivelamento_desistir(uuid),
  public.nivelamento_responder(uuid, boolean),
  public.nivelamento_convidar(uuid, uuid, text),
  public.nivelamento_fila(uuid),
  public.nivelamento_chamar(uuid, uuid),
  public.nivelamento_mover(uuid, text),
  public.nivelamento_encerrar(uuid, boolean),
  public.nivelamento_adicionar(uuid, uuid, text),
  public.nivelamento_minhas_fichas(uuid),
  public.nivelamento_salvar_ficha(uuid, jsonb, text, boolean),
  public.nivelamento_decidir(uuid, text),
  public.nivelamento_disponivel(uuid, boolean),
  public.nivelamento_salvar(jsonb),
  public.nivelamento_examinador(uuid, uuid, text[]),
  public.nivelamento_dupla(uuid, uuid, uuid, int),
  public.nivelamento_liberar(uuid, boolean),
  public.nivelamento_resultado(uuid),
  public.nivelamentos_do_perfil(uuid)
from public, anon;

grant execute on function
  public.nivelamento_e_mesa(uuid),
  public.nivelamentos_ver(),
  public.nivelamento_inscrever(uuid, text),
  public.nivelamento_desistir(uuid),
  public.nivelamento_responder(uuid, boolean),
  public.nivelamento_convidar(uuid, uuid, text),
  public.nivelamento_fila(uuid),
  public.nivelamento_chamar(uuid, uuid),
  public.nivelamento_mover(uuid, text),
  public.nivelamento_encerrar(uuid, boolean),
  public.nivelamento_adicionar(uuid, uuid, text),
  public.nivelamento_minhas_fichas(uuid),
  public.nivelamento_salvar_ficha(uuid, jsonb, text, boolean),
  public.nivelamento_decidir(uuid, text),
  public.nivelamento_disponivel(uuid, boolean),
  public.nivelamento_salvar(jsonb),
  public.nivelamento_examinador(uuid, uuid, text[]),
  public.nivelamento_dupla(uuid, uuid, uuid, int),
  public.nivelamento_liberar(uuid, boolean),
  public.nivelamento_resultado(uuid),
  public.nivelamentos_do_perfil(uuid)
to authenticated;
