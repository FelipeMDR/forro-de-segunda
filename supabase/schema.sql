-- ============================================================
-- Forró de Segunda — esquema completo do Supabase
-- Cole este arquivo inteiro no SQL Editor do Supabase e execute.
-- ============================================================

-- ---------- Tabelas ----------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  avatar_url text,
  telefone text,
  -- Cópia do e-mail de auth.users (só o real, nunca o sintético): o app
  -- não lê auth.users, e o painel precisa saber quem já pode recuperar
  -- a senha. Ver migração 013.
  email text,
  -- Até onde a pessoa já viu as notificações. Não há tabela de
  -- notificações: a lista é montada das reações, comentários e duplas
  -- que são meus, e este carimbo separa o novo do já visto (mig. 016).
  notificacoes_vistas_em timestamptz default now(),
  criado_em timestamptz not null default now()
);

-- Turmas do aluno. Um aluno pode estar em VÁRIAS turmas, com papéis
-- diferentes na dança (ex.: Condutor no Avançado, Conduzido no Inter).
-- Só a organização escreve aqui (ver RLS).
create table if not exists public.profile_turmas (
  user_id uuid not null references public.profiles(id) on delete cascade,
  turma text not null,
  papel_danca text check (papel_danca in ('Condutor(a)', 'Conduzido(a)')),
  primary key (user_id, turma)
);

-- Turmas em que a pessoa DÁ AULA — não em que estuda (isso é
-- profile_turmas). Tabela separada porque os dois vínculos significam
-- coisas diferentes: profile_turmas alimenta o rótulo do feed, o
-- distintivo de turma, o ranking e a chamada, e um professor lá dentro
-- passaria a contar como aluno matriculado em todos eles. Ver migração 023.
create table if not exists public.turma_professores (
  user_id uuid not null references public.profiles(id) on delete cascade,
  turma text not null,
  criado_em timestamptz not null default now(),
  primary key (user_id, turma)
);
create index if not exists turma_professores_turma_idx
  on public.turma_professores (turma);

create table if not exists public.roles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  papel text not null default 'aluno' check (papel in ('aluno', 'organizador'))
);

-- Desafio = competição: cada check-in dentro da janela vale 1 ponto.
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  descricao text,
  data_inicio date not null,
  data_fim date not null,
  -- Disputas que rodam neste desafio ao mesmo tempo: presença e/ou
  -- rodízio. As duas saem dos dados que já existem — ver migração 024.
  modalidades text[] not null default array['checkin']::text[],
  -- A Forródex de todo mundo segue este desafio (participantes e
  -- período). No máximo um — ver migração 035.
  forrodex boolean not null default false,
  criado_por uuid references public.profiles(id) on delete set null,
  criado_em timestamptz not null default now(),
  check (data_fim >= data_inicio),
  constraint challenges_modalidades_validas check (
    array_length(modalidades, 1) >= 1
    and modalidades <@ array['checkin', 'duplas']::text[]
  )
);

create unique index if not exists challenges_um_forrodex
  on public.challenges (forrodex)
  where forrodex;

-- Janela de check-in por dia da semana: cada espaço tem seu próprio
-- horário de aula, então cada dia do desafio pode ter uma janela
-- diferente (ex.: segunda 18h–23h, quarta 20h–22h). No máximo uma
-- janela por dia em cada desafio.
create table if not exists public.challenge_janelas (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  dia_semana int not null check (dia_semana between 0 and 6), -- 0=domingo … 6=sábado
  hora_inicio time not null,
  hora_fim time not null,
  primary key (challenge_id, dia_semana)
);

create table if not exists public.challenge_members (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  entrou_em timestamptz not null default now(),
  primary key (challenge_id, user_id)
);

-- Um check-in vale para todos os desafios cuja janela ele cai
-- (o ranking avalia dia/horário/período), por isso não há challenge_id.
create table if not exists public.checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  foto_url text not null,
  legenda text,
  -- Favorito do dono: ganha galeria no perfil e escapa da retenção de
  -- fotos (retencao.sql). Só muda via favoritar_checkin().
  favorito boolean not null default false,
  criado_em timestamptz not null default now()
);
create index if not exists checkins_criado_em_idx on public.checkins (criado_em desc);
create index if not exists checkins_user_idx on public.checkins (user_id);
create index if not exists checkins_favoritos_idx
  on public.checkins (user_id, criado_em desc)
  where favorito;

create table if not exists public.reactions (
  checkin_id uuid not null references public.checkins(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  tipo text not null,
  criado_em timestamptz not null default now(),
  primary key (checkin_id, user_id)
);

-- Marcação de dupla: de_user diz que dançou com para_user naquele dia.
-- Duas linhas opostas = confirmada dos dois lados. Só a função
-- marcar_dupla escreve (ver migração 016), porque é ela que exige que
-- os dois tenham check-in no dia.
create table if not exists public.duplas (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  de_user uuid not null references public.profiles(id) on delete cascade,
  para_user uuid not null references public.profiles(id) on delete cascade,
  confirmada boolean not null default false,
  criado_em timestamptz not null default now(),
  unique (data, de_user, para_user),
  constraint duplas_pessoas_diferentes check (de_user <> para_user)
);
create index if not exists duplas_para_idx on public.duplas (para_user, data);
create index if not exists duplas_de_idx on public.duplas (de_user, data);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  checkin_id uuid not null references public.checkins(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  texto text not null check (char_length(texto) <= 300),
  criado_em timestamptz not null default now()
);
create index if not exists comments_checkin_idx on public.comments (checkin_id);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  checkin_id uuid not null references public.checkins(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  motivo text,
  criado_em timestamptz not null default now(),
  resolvido boolean not null default false
);

-- Agenda: eventos de data única (Forró na Rep) ou semanais (aula da turma).
-- turma = null → aparece para todo mundo.
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  descricao text,
  turma text,
  dia_semana int check (dia_semana between 0 and 6),
  data date,
  hora time,
  criado_em timestamptz not null default now(),
  check (dia_semana is not null or data is not null)
);

-- Feriados/cancelamentos: suspendem a(s) aula(s) recorrente(s) numa
-- data específica (ex.: feriado nacional, professor ausente).
-- turma = null → cancela a aula de TODAS as turmas nesse dia;
-- com turma definida, cancela só a aula daquela turma.
-- suspende_desafios = true → não teve forró: os desafios também não
-- contam ponto nessa data. É escolha do cancelamento, porque nem todo
-- feriado fecha o espaço (pode ser justo a noite do Forró na Rep).
create table if not exists public.feriados (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  motivo text,
  turma text,
  suspende_desafios boolean not null default true,
  cancela_aulas boolean not null default true,
  criado_em timestamptz not null default now()
);

-- O oposto do feriado: o espaço abriu mais cedo que o normal naquele
-- dia (ex.: uma aula anterior foi cancelada e o salão liberou antes da
-- hora). Adianta o início da janela dos desafios nesse dia — nunca
-- atrasa, nunca cria janela onde não havia uma. Sem turma: o desafio
-- não pertence a turma nenhuma, então a abertura também não.
create table if not exists public.aberturas_antecipadas (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  hora_abertura time not null,
  motivo text,
  criado_em timestamptz not null default now()
);

-- Histórico de "Encerrar semestre" — é daqui que a retrospectiva sabe
-- quando o semestre atual começou, em vez de chutar pelo calendário.
create table if not exists public.semestres (
  id uuid primary key default gen_random_uuid(),
  encerrado_em timestamptz not null default now(),
  encerrado_por uuid references public.profiles(id) on delete set null
);

-- "Eu vou hoje": confirmação de presença numa OCORRÊNCIA da agenda.
-- A aula de segunda é um evento recorrente só, então a chave inclui a
-- data — confirmar esta segunda não confirma a próxima. Ver migração 015.
create table if not exists public.confirmacoes_presenca (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  evento_id uuid not null references public.events(id) on delete cascade,
  data date not null,
  criado_em timestamptz not null default now(),
  unique (user_id, evento_id, data)
);
create index if not exists confirmacoes_data_idx
  on public.confirmacoes_presenca (data);

-- Lista de chamada: telefone → turma. É ela que LIBERA o cadastro:
-- o aluno só cria conta se o telefone estiver aqui, e já entra com
-- nome e turma preenchidos.
-- Uma linha por (aluno, turma): o mesmo telefone se repete quando o
-- aluno faz mais de uma turma.
create table if not exists public.alunos_cadastrados (
  id uuid primary key default gen_random_uuid(),
  nome text,
  telefone text not null,
  turma text not null,
  papel_danca text check (papel_danca in ('Condutor(a)', 'Conduzido(a)')),
  criado_em timestamptz not null default now()
);

-- Turmas do semestre, definidas pela organização
-- (ex.: Iniciante 01, Iniciante 02, Inter, AV)
create table if not exists public.turmas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  criado_em timestamptz not null default now()
);
insert into public.turmas (nome) values
  ('Iniciante 01'), ('Intermediário'), ('Avançado')
on conflict (nome) do nothing;

-- Cargos do projeto (Presidência, Diretorias, Professor(a)…), editáveis
-- pela organização. `ordem` controla a exibição (hierarquia).
create table if not exists public.cargos (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  ordem int not null default 99,
  criado_em timestamptz not null default now()
);
insert into public.cargos (nome, ordem) values
  ('Presidência', 1),
  ('Vice-Presidência', 2),
  ('Diretor(a) de Ensino', 3),
  ('Diretor(a) de RH', 4),
  ('Diretor(a) de Comunicação', 5),
  ('Diretor(a) de Recursos', 6),
  ('Professor(a)', 7),
  ('Monitor(a)', 8),
  ('Membro de RH', 9),
  ('Membro de Comunicação', 10),
  ('Membro de Recursos', 11)
on conflict (nome) do nothing;

-- Cargos de cada pessoa (uma pessoa pode acumular mais de um)
create table if not exists public.profile_cargos (
  user_id uuid not null references public.profiles(id) on delete cascade,
  cargo text not null,
  primary key (user_id, cargo)
);

-- Catálogo de distintivos personalizados: a organização cria (emoji +
-- título + descrição) e concede manualmente a quem quiser — não só a
-- quem venceu um desafio. Dá pra entregar a um aluno específico ou ao
-- topo do ranking de um desafio (top 1, top 3, top 5…), calculado no
-- app a partir de getRanking() e concedido em lote.
create table if not exists public.distintivos (
  id uuid primary key default gen_random_uuid(),
  emoji text not null,
  titulo text not null,
  descricao text not null default '',
  criado_por uuid references public.profiles(id) on delete set null,
  criado_em timestamptz not null default now()
);

-- Quem recebeu cada distintivo (uma pessoa não recebe o mesmo duas vezes)
create table if not exists public.distintivos_concedidos (
  distintivo_id uuid not null references public.distintivos(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  concedido_em timestamptz not null default now(),
  primary key (distintivo_id, user_id)
);

-- Assinaturas de push (Fase 4)
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  subscription jsonb not null,
  criado_em timestamptz not null default now()
);

-- ---------- Funções e triggers ----------

-- Papel de organizador (usada nas policies)
create or replace function public.is_organizador()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from roles
    where user_id = auth.uid() and papel = 'organizador'
  );
$$;

-- Normaliza telefone: só dígitos, últimos 10 (cobre +55, DDD, traços…).
-- Serve para CALCULAR valores (e-mail sintético, chave de senha do
-- demo) — não para decidir se dois números são o mesmo telefone, que é
-- o que `telefones_batem` faz. Mesma regra do lib/phone.ts no app.
create or replace function public.normalizar_telefone(t text)
returns text
language sql immutable
as $$
  select case
    when t is null then ''
    when length(regexp_replace(t, '\D', '', 'g')) > 10
      then right(regexp_replace(t, '\D', '', 'g'), 10)
    else regexp_replace(t, '\D', '', 'g')
  end;
$$;

-- DDD (2 dígitos) do telefone, ou null se o número não tem DDD (formato
-- antigo, hoje não mais aceito no cadastro — ver telefoneValido).
create or replace function public.telefone_ddd(t text)
returns text
language sql immutable
as $$
  select case length(regexp_replace(coalesce(t, ''), '\D', '', 'g'))
    when 11 then left(regexp_replace(coalesce(t, ''), '\D', '', 'g'), 2)
    when 10 then left(regexp_replace(coalesce(t, ''), '\D', '', 'g'), 2)
    else null
  end;
$$;

-- Os 8 dígitos da linha, sem DDD e sem o 9º dígito do celular.
create or replace function public.telefone_linha(t text)
returns text
language sql immutable
as $$
  select case length(regexp_replace(coalesce(t, ''), '\D', '', 'g'))
    when 11 then substring(regexp_replace(coalesce(t, ''), '\D', '', 'g') from 4 for 8)
    when 10 then right(regexp_replace(coalesce(t, ''), '\D', '', 'g'), 8)
    when 9 then right(regexp_replace(coalesce(t, ''), '\D', '', 'g'), 8)
    when 8 then regexp_replace(coalesce(t, ''), '\D', '', 'g')
    else ''
  end;
$$;

-- Dois números são o mesmo telefone? A linha (8 dígitos, sem o 9º
-- dígito do celular) tem que bater sempre. O DDD também tem que bater
-- QUANDO os dois números o informam — o projeto recebe gente de fora de
-- Itajubá, então dois alunos com a mesma linha em cidades diferentes
-- não podem ser tratados como a mesma pessoa. Número antigo sem DDD
-- (antes de ele virar obrigatório) casa só pela linha. Ver migração 022
-- para o histórico completo.
create or replace function public.telefones_batem(a text, b text)
returns boolean
language sql immutable
as $$
  select
    public.telefone_linha(a) <> ''
    and public.telefone_linha(a) = public.telefone_linha(b)
    and (
      public.telefone_ddd(a) is null
      or public.telefone_ddd(b) is null
      or public.telefone_ddd(a) = public.telefone_ddd(b)
    );
$$;

-- A que noite de forró um instante pertence: das 05:00 às 04:59 do dia
-- seguinte, no fuso local. Converter ANTES de tirar a data é o que
-- impede o check-in das 21h locais virar "amanhã" em UTC; descontar as
-- 5h é o que mantém a madrugada na noite que começou ontem (mig. 018).
create or replace function public.noite_do_checkin(quando timestamptz)
returns date
language sql immutable
as $$
  select ((quando at time zone 'America/Sao_Paulo') - interval '5 hours')::date;
$$;

-- Marca que dancei com alguém numa noite. Exige que OS DOIS tenham
-- check-in nela, e confirma a dupla sozinha quando o outro lado já
-- tinha marcado. Security definer porque duplas não tem policy de
-- insert — é isso que impede forjar a marcação sem co-presença.
create or replace function public.marcar_dupla(p_parceiro uuid, p_data date)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Você precisa entrar primeiro';
  end if;
  if p_parceiro = v_uid then
    raise exception 'Não dá para marcar você mesmo';
  end if;
  if not exists (select 1 from checkins
                 where user_id = v_uid
                   and noite_do_checkin(criado_em) = p_data) then
    raise exception 'Você não fez check-in nessa noite';
  end if;
  if not exists (select 1 from checkins
                 where user_id = p_parceiro
                   and noite_do_checkin(criado_em) = p_data) then
    raise exception 'Essa pessoa não fez check-in nessa noite';
  end if;

  insert into public.duplas (data, de_user, para_user)
  values (p_data, v_uid, p_parceiro)
  on conflict (data, de_user, para_user) do nothing;

  if exists (select 1 from public.duplas
             where data = p_data and de_user = p_parceiro and para_user = v_uid) then
    update public.duplas set confirmada = true
    where data = p_data
      and ((de_user = v_uid and para_user = p_parceiro)
        or (de_user = p_parceiro and para_user = v_uid));
  end if;
end;
$$;
revoke all on function public.marcar_dupla(uuid, date) from public, anon;
grant execute on function public.marcar_dupla(uuid, date) to authenticated;

-- Consulta pré-cadastro (chamada ANTES do login, pelo papel anon):
-- o telefone está na lista de chamada? Já tem conta no app?
create or replace function public.telefone_na_lista(tel text)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  a record;
  tem_na_lista boolean;
  conta boolean;
begin
  if public.telefone_ddd(tel) is null then
    return jsonb_build_object('existe', false, 'nome', null, 'ja_tem_conta', false);
  end if;
  select nome into a from alunos_cadastrados
  where public.telefones_batem(telefone, tel)
  limit 1;
  tem_na_lista := found;
  select exists (
    select 1 from profiles
    where telefone is not null
      and public.telefones_batem(telefone, tel)
  ) into conta;
  return jsonb_build_object(
    'existe', tem_na_lista,
    'nome', a.nome,
    'ja_tem_conta', conta
  );
end;
$$;
grant execute on function public.telefone_na_lista(text) to anon, authenticated;

-- Cria perfil + papel no cadastro; nome e turma vêm da lista de chamada
-- (o e-mail é sintético, derivado do telefone — ver lib/phone.ts)
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  tel text;
  nome_lista text;
begin
  tel := new.raw_user_meta_data ->> 'telefone';
  select nome into nome_lista from alunos_cadastrados
  where public.telefone_ddd(tel) is not null
    and public.telefones_batem(telefone, tel)
  limit 1;

  insert into profiles (id, nome, avatar_url, telefone)
  values (
    new.id,
    coalesce(
      nome_lista,
      new.raw_user_meta_data ->> 'nome',
      'Dançarino(a)'
    ),
    new.raw_user_meta_data ->> 'avatar_url',
    nullif(trim(coalesce(tel, '')), '')
  )
  on conflict (id) do nothing;

  -- Copia TODAS as turmas da lista de chamada para o novo perfil
  insert into profile_turmas (user_id, turma, papel_danca)
  select new.id, a.turma, a.papel_danca
  from alunos_cadastrados a
  where public.telefone_ddd(tel) is not null
    and public.telefones_batem(a.telefone, tel)
  on conflict (user_id, turma) do nothing;

  insert into roles (user_id, papel) values (new.id, 'aluno')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Aluno não muda o próprio telefone (é o login). As turmas ficam em
-- profile_turmas, protegidas pela RLS daquela tabela.
create or replace function public.protege_telefone()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.telefone is distinct from old.telefone
     and not public.is_organizador() then
    raise exception 'Somente a organização pode alterar o telefone';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protege_turma on public.profiles;
drop trigger if exists profiles_protege_telefone on public.profiles;
create trigger profiles_protege_telefone
  before update on public.profiles
  for each row execute function public.protege_telefone();

-- Check-in não tem policy de update: favoritar e editar a legenda são as
-- ÚNICAS alterações permitidas, cada uma pela sua função (uma policy
-- deixaria o dono trocar também a foto e a data depois de publicadas). O teto de 12 POR SEMESTRE
-- (período entre dois encerramentos, migração 051) existe porque favorito
-- significa foto guardada pra sempre (ver LIMITE_FAVORITOS e periodoDe no app).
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

-- Editar a legenda: mesma ideia — uma função que mexe SÓ na legenda,
-- e só do próprio dono. A foto e a data seguem intocáveis.
create or replace function public.editar_legenda(
  p_checkin uuid,
  p_legenda text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dono uuid;
  v_legenda text := nullif(btrim(coalesce(p_legenda, '')), '');
begin
  select user_id into v_dono from public.checkins where id = p_checkin;
  if v_dono is null then
    raise exception 'Check-in não encontrado';
  end if;
  if v_dono <> auth.uid() then
    raise exception 'Você só pode editar os seus próprios check-ins';
  end if;
  -- Mesmo teto do campo na tela de check-in
  if char_length(v_legenda) > 200 then
    raise exception 'A legenda pode ter no máximo 200 caracteres';
  end if;

  update public.checkins set legenda = v_legenda where id = p_checkin;
end;
$$;

revoke all on function public.editar_legenda(uuid, text) from public;
grant execute on function public.editar_legenda(uuid, text) to authenticated;

-- Keep-alive: chamada semanal via GitHub Actions evita a pausa por inatividade
create or replace function public.ping()
returns timestamptz
language sql security definer
as $$ select now(); $$;
grant execute on function public.ping() to anon;

-- ---------- Row Level Security ----------

alter table public.profiles enable row level security;
alter table public.profile_turmas enable row level security;
alter table public.turma_professores enable row level security;
alter table public.roles enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_janelas enable row level security;
alter table public.challenge_members enable row level security;
alter table public.checkins enable row level security;
alter table public.reactions enable row level security;
alter table public.comments enable row level security;
alter table public.reports enable row level security;
alter table public.events enable row level security;
alter table public.feriados enable row level security;
alter table public.aberturas_antecipadas enable row level security;
alter table public.confirmacoes_presenca enable row level security;
alter table public.duplas enable row level security;
alter table public.semestres enable row level security;
alter table public.alunos_cadastrados enable row level security;
alter table public.turmas enable row level security;
alter table public.cargos enable row level security;
alter table public.profile_cargos enable row level security;
alter table public.distintivos enable row level security;
alter table public.distintivos_concedidos enable row level security;
alter table public.push_subscriptions enable row level security;

-- profiles: todos os logados leem; dono ou organizador editam
-- (o trigger protege_telefone impede o dono de trocar o próprio login)
create policy "profiles_select" on public.profiles
  for select to authenticated using (true);
create policy "profiles_insert" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "profiles_update" on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_organizador())
  with check (id = auth.uid() or public.is_organizador());

-- profile_turmas: todos leem (o feed mostra a turma); só organizador
-- escreve — é isso que impede o aluno de se colocar no Avançado
create policy "profile_turmas_select" on public.profile_turmas
  for select to authenticated using (true);
create policy "profile_turmas_write" on public.profile_turmas
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- turma_professores: mesma regra — todos leem (não há nada sensível: o
-- feed já é visível para qualquer pessoa logada), só organizador
-- escreve, o que impede alguém de se declarar professor do Avançado
create policy "turma_professores_select" on public.turma_professores
  for select to authenticated using (true);
create policy "turma_professores_write" on public.turma_professores
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- roles: todos leem (para saber quem organiza); só organizador altera
create policy "roles_select" on public.roles
  for select to authenticated using (true);
create policy "roles_write" on public.roles
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- challenges: todos leem; organizador gerencia
create policy "challenges_select" on public.challenges
  for select to authenticated using (true);
create policy "challenges_write" on public.challenges
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- challenge_janelas: todos leem; organizador gerencia
create policy "challenge_janelas_select" on public.challenge_janelas
  for select to authenticated using (true);
create policy "challenge_janelas_write" on public.challenge_janelas
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- challenge_members: todos leem; cada um entra/sai por si
create policy "members_select" on public.challenge_members
  for select to authenticated using (true);
create policy "members_insert" on public.challenge_members
  for insert to authenticated with check (user_id = auth.uid());
create policy "members_delete" on public.challenge_members
  for delete to authenticated
  using (user_id = auth.uid() or public.is_organizador());

-- checkins: todos leem; cada um posta o próprio; dono ou organizador exclui
create policy "checkins_select" on public.checkins
  for select to authenticated using (true);
create policy "checkins_insert" on public.checkins
  for insert to authenticated with check (user_id = auth.uid());
create policy "checkins_delete" on public.checkins
  for delete to authenticated
  using (user_id = auth.uid() or public.is_organizador());

-- reactions: todos leem; cada um gerencia a própria
create policy "reactions_select" on public.reactions
  for select to authenticated using (true);
create policy "reactions_insert" on public.reactions
  for insert to authenticated with check (user_id = auth.uid());
create policy "reactions_update" on public.reactions
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "reactions_delete" on public.reactions
  for delete to authenticated using (user_id = auth.uid());

-- comments: todos leem; autor comenta; autor ou organizador exclui
create policy "comments_select" on public.comments
  for select to authenticated using (true);
create policy "comments_insert" on public.comments
  for insert to authenticated with check (user_id = auth.uid());
create policy "comments_delete" on public.comments
  for delete to authenticated
  using (user_id = auth.uid() or public.is_organizador());

-- reports: qualquer aluno denuncia; só organizador vê e resolve
create policy "reports_insert" on public.reports
  for insert to authenticated with check (user_id = auth.uid());
create policy "reports_select" on public.reports
  for select to authenticated using (public.is_organizador());
create policy "reports_update" on public.reports
  for update to authenticated
  using (public.is_organizador()) with check (public.is_organizador());

-- events (agenda): todos leem; organizador gerencia
create policy "events_select" on public.events
  for select to authenticated using (true);
create policy "events_write" on public.events
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- feriados (cancelamentos): todos leem; organizador gerencia
create policy "feriados_select" on public.feriados
  for select to authenticated using (true);
create policy "feriados_write" on public.feriados
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- aberturas antecipadas: mesma regra dos feriados
create policy "aberturas_antecipadas_select" on public.aberturas_antecipadas
  for select to authenticated using (true);
create policy "aberturas_antecipadas_write" on public.aberturas_antecipadas
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- semestres: todos leem; só organizador registra um encerramento
create policy "semestres_select" on public.semestres
  for select to authenticated using (true);
create policy "semestres_insert" on public.semestres
  for insert to authenticated with check (public.is_organizador());

-- duplas: todos leem; ninguém insere direto (só marcar_dupla, que
-- exige co-presença); apaga quem marcou ou quem foi marcado
create policy "duplas_select" on public.duplas
  for select to authenticated using (true);
create policy "duplas_delete" on public.duplas
  for delete to authenticated
  using (de_user = auth.uid() or para_user = auth.uid());

-- confirmações "eu vou": todos leem (a graça é ver quem vai);
-- cada um escreve só a própria
create policy "confirmacoes_select" on public.confirmacoes_presenca
  for select to authenticated using (true);
create policy "confirmacoes_insert" on public.confirmacoes_presenca
  for insert to authenticated with check (user_id = auth.uid());
create policy "confirmacoes_delete" on public.confirmacoes_presenca
  for delete to authenticated using (user_id = auth.uid());

-- alunos_cadastrados (lista de chamada): só organizador
-- (o cadastro por telefone usa funções security definer)
create policy "alunos_all" on public.alunos_cadastrados
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- turmas do semestre: todos leem; organizador gerencia
create policy "turmas_select" on public.turmas
  for select to authenticated using (true);
create policy "turmas_write" on public.turmas
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- cargos: todos leem (aparecem nos perfis); organizador gerencia
create policy "cargos_select" on public.cargos
  for select to authenticated using (true);
create policy "cargos_write" on public.cargos
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- profile_cargos: todos leem; só organizador atribui — é o que
-- impede alguém de se autodeclarar Presidência
create policy "profile_cargos_select" on public.profile_cargos
  for select to authenticated using (true);
create policy "profile_cargos_write" on public.profile_cargos
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- distintivos: todos leem (aparecem no perfil de quem recebeu);
-- só organizador cria/edita/remove do catálogo
create policy "distintivos_select" on public.distintivos
  for select to authenticated using (true);
create policy "distintivos_write" on public.distintivos
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- distintivos_concedidos: todos leem; só organizador concede/revoga —
-- é o que impede alguém de se autoconceder um distintivo
create policy "distintivos_concedidos_select" on public.distintivos_concedidos
  for select to authenticated using (true);
create policy "distintivos_concedidos_write" on public.distintivos_concedidos
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- push_subscriptions: cada um gerencia as próprias
create policy "push_select" on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());
create policy "push_insert" on public.push_subscriptions
  for insert to authenticated with check (user_id = auth.uid());
create policy "push_update" on public.push_subscriptions
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "push_delete" on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid());

-- ---------- Storage (bucket de fotos) ----------

insert into storage.buckets (id, name, public)
values ('fotos', 'fotos', true)
on conflict (id) do nothing;

create policy "fotos_leitura_publica" on storage.objects
  for select using (bucket_id = 'fotos');
create policy "fotos_upload_proprio" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'fotos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "fotos_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'fotos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_organizador()
    )
  );

-- ---------- Realtime (feed ao vivo) ----------

alter publication supabase_realtime add table public.checkins;
alter publication supabase_realtime add table public.comments;
alter publication supabase_realtime add table public.reactions;

-- ---------- Caça aos professores (migração 041) ----------

alter table public.profiles
  add column if not exists papel_principal text;

alter table public.profiles drop constraint if exists profiles_papel_principal_check;
alter table public.profiles add constraint profiles_papel_principal_check
  check (papel_principal in ('Condutor(a)', 'Conduzido(a)'));

create table if not exists public.caca_semestres (
  id uuid primary key default gen_random_uuid(),
  inicio timestamptz,
  fim timestamptz not null default now()
);

create table if not exists public.caca_equipe (
  semestre_id uuid not null references public.caca_semestres(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  papel text not null check (papel in ('Condutor(a)', 'Conduzido(a)')),
  primary key (semestre_id, user_id)
);

create table if not exists public.caca_resultados (
  semestre_id uuid not null references public.caca_semestres(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  nivel int not null check (nivel between 1 and 4),
  pegos int not null,
  meta int not null,
  total_equipe int not null,
  primary key (semestre_id, user_id)
);

alter table public.caca_semestres enable row level security;
alter table public.caca_equipe enable row level security;
alter table public.caca_resultados enable row level security;

-- Só leitura: a escrita passa pela função (security definer)
drop policy if exists "caca_semestres_select" on public.caca_semestres;
drop policy if exists "caca_equipe_select" on public.caca_equipe;
drop policy if exists "caca_resultados_select" on public.caca_resultados;
create policy "caca_semestres_select" on public.caca_semestres
  for select to authenticated using (true);
create policy "caca_equipe_select" on public.caca_equipe
  for select to authenticated using (true);
create policy "caca_resultados_select" on public.caca_resultados
  for select to authenticated using (true);

/**
 * Chamada pelo "Encerrar semestre": guarda a foto da caça calculada pelo
 * app. p = {"inicio": iso|null, "equipe": [{"user_id","papel"}],
 * "resultados": [{"user_id","nivel","pegos","meta","total_equipe"}]}.
 * Só entra quem chegou ao nível 1 (o check recusa 0). Tudo numa
 * transação só; devolve o id do semestre guardado.
 */
create or replace function public.guardar_caca_do_semestre(p jsonb)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  sid uuid;
begin
  if not is_organizador() then
    raise exception 'Só a organização encerra o semestre';
  end if;

  -- Idempotente: se o encerramento falhar depois daqui e a organização
  -- tentar de novo, vale a primeira foto do semestre (mesmo início). A
  -- nova tentativa roda com as turmas já zeradas em parte e calcularia
  -- uma foto pior; por isso ela não substitui nem duplica.
  select id into sid from caca_semestres
  where inicio is not distinct from nullif(p->>'inicio', '')::timestamptz
  limit 1;
  if sid is not null then
    return sid;
  end if;

  insert into caca_semestres (inicio)
  values (nullif(p->>'inicio', '')::timestamptz)
  returning id into sid;

  insert into caca_equipe (semestre_id, user_id, papel)
  select sid, (e->>'user_id')::uuid, e->>'papel'
  from jsonb_array_elements(coalesce(p->'equipe', '[]'::jsonb)) e;

  insert into caca_resultados (semestre_id, user_id, nivel, pegos, meta, total_equipe)
  select sid, (r->>'user_id')::uuid, (r->>'nivel')::int, (r->>'pegos')::int,
         (r->>'meta')::int, (r->>'total_equipe')::int
  from jsonb_array_elements(coalesce(p->'resultados', '[]'::jsonb)) r;

  return sid;
end;
$$;

grant execute on function public.guardar_caca_do_semestre(jsonb) to authenticated;

-- ---------- Destaques do perfil (migração 042) ----------
-- Até 3 distintivos escolhidos, em ordem; nulo = o app escolhe
alter table public.profiles
  add column if not exists destaques text[];

alter table public.profiles drop constraint if exists profiles_destaques_check;
alter table public.profiles add constraint profiles_destaques_check
  check (destaques is null or cardinality(destaques) <= 3);

-- ---------- Desafio de ingresso (migração 043) ----------

alter table public.challenges
  add column if not exists evento_data date,
  add column if not exists evento_inicio time,
  add column if not exists evento_fim time,
  -- Outros desafios cujos check-ins também valem como "noite extra"
  add column if not exists noite_extra_para uuid[] not null default '{}',
  add column if not exists ingresso_emoji text,
  add column if not exists ingresso_titulo text,
  add column if not exists presenca_emoji text,
  add column if not exists presenca_titulo text;

alter table public.challenges drop constraint if exists challenges_ingresso_completo;
alter table public.challenges add constraint challenges_ingresso_completo
  check (
    evento_data is null
    or (entrada_restrita and evento_inicio is not null and evento_fim is not null)
  );

-- ---------- Origem de quem entra ----------

alter table public.challenge_members
  add column if not exists origem text not null default 'manual';
alter table public.challenge_members drop constraint if exists challenge_members_origem_check;
alter table public.challenge_members add constraint challenge_members_origem_check
  check (origem in ('manual', 'planilha'));

alter table public.challenge_convidados
  add column if not exists origem text not null default 'manual';
alter table public.challenge_convidados drop constraint if exists challenge_convidados_origem_check;
alter table public.challenge_convidados add constraint challenge_convidados_origem_check
  check (origem in ('manual', 'planilha'));

-- ---------- Tabelas novas ----------

create table if not exists public.ingresso_segredos (
  challenge_id uuid primary key references public.challenges(id) on delete cascade,
  segredo_hash text not null,
  criado_em timestamptz not null default now()
);
-- Sem policy de propósito: nem a organização lê o hash pela API.
alter table public.ingresso_segredos enable row level security;

create table if not exists public.ingresso_sincronizacoes (
  challenge_id uuid primary key references public.challenges(id) on delete cascade,
  em timestamptz not null,
  resumo jsonb not null
);
alter table public.ingresso_sincronizacoes enable row level security;
drop policy if exists "ingresso_sync_select" on public.ingresso_sincronizacoes;
create policy "ingresso_sync_select" on public.ingresso_sincronizacoes
  for select to authenticated
  using (public.is_organizador());

create table if not exists public.ingresso_presencas (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  esteve boolean not null,
  primary key (challenge_id, user_id)
);
alter table public.ingresso_presencas enable row level security;
drop policy if exists "ingresso_presencas_organizador" on public.ingresso_presencas;
create policy "ingresso_presencas_organizador" on public.ingresso_presencas
  for all to authenticated
  using (public.is_organizador())
  with check (public.is_organizador());

-- ---------- Segredo da planilha ----------

create or replace function public.gerar_segredo_ingresso(p_desafio uuid)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  segredo text;
begin
  if not public.is_organizador() then
    raise exception 'Só a organização liga a planilha';
  end if;
  if not exists (
    select 1 from challenges where id = p_desafio and evento_data is not null
  ) then
    raise exception 'Este desafio não é de ingresso';
  end if;

  segredo := replace(gen_random_uuid()::text, '-', '')
          || replace(gen_random_uuid()::text, '-', '');

  insert into ingresso_segredos (challenge_id, segredo_hash)
  values (p_desafio, encode(sha256(convert_to(segredo, 'UTF8')), 'hex'))
  on conflict (challenge_id) do update
    set segredo_hash = excluded.segredo_hash, criado_em = now();

  return segredo;
end;
$$;

grant execute on function public.gerar_segredo_ingresso(uuid) to authenticated;

-- ---------- Convite vira membro (acompanha a origem) ----------

create or replace function public.membro_por_convite(p_user uuid, p_tel text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  insert into challenge_members (challenge_id, user_id, origem)
  select v.challenge_id, p_user, v.origem
  from challenge_convidados v
  where public.telefones_batem(v.telefone, p_tel)
  on conflict (challenge_id, user_id) do nothing;

  delete from challenge_convidados where public.telefones_batem(telefone, p_tel);
end;
$$;

-- Só o gatilho de cadastro chama: por API, qualquer um poria qualquer
-- conta em qualquer desafio.
revoke execute on function public.membro_por_convite(uuid, text) from public, anon, authenticated;

-- Igual à versão da migração 027, trocando só o bloco dos convites.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  tel text;
  tem_ddd boolean;
  nome_lista text;
  nome_convite text;
  versao text;
begin
  tel := new.raw_user_meta_data ->> 'telefone';
  tem_ddd := public.telefone_ddd(tel) is not null;
  versao := new.raw_user_meta_data ->> 'termos_versao';

  select nome into nome_lista from alunos_cadastrados
  where tem_ddd
    and public.telefones_batem(telefone, tel)
    and nullif(trim(nome), '') is not null
  limit 1;

  select nome into nome_convite from challenge_convidados
  where tem_ddd and public.telefones_batem(telefone, tel)
  limit 1;

  insert into profiles (
    id, nome, avatar_url, telefone, email,
    termos_versao, termos_aceitos_em
  )
  values (
    new.id,
    -- O que a pessoa digitou vem antes da lista: a tela só pergunta
    -- quando `telefone_na_lista` não achou nome, então quando o
    -- metadado existe é porque a lista não tinha.
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'nome'), ''),
      nome_lista,
      nome_convite,
      'Dançarino(a)'
    ),
    new.raw_user_meta_data ->> 'avatar_url',
    nullif(trim(coalesce(tel, '')), ''),
    case when new.email like '%@alunos.forrodesegunda.app' then null
         else new.email end,
    versao,
    case when versao is null then null else now() end
  )
  on conflict (id) do nothing;

  -- `a.turma is not null`: veterano sem turma entra sem vínculo nenhum
  insert into profile_turmas (user_id, turma, papel_danca)
  select new.id, a.turma, a.papel_danca
  from alunos_cadastrados a
  where tem_ddd
    and public.telefones_batem(a.telefone, tel)
    and a.turma is not null
  on conflict (user_id, turma) do nothing;

  if tem_ddd then
    perform public.membro_por_convite(new.id, tel);
  end if;

  insert into roles (user_id, papel) values (new.id, 'aluno')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

-- ---------- Distintivo derivado ----------

-- `evento_data` no fim: o app só comemora edições recentes. Mudar as
-- colunas de retorno exige recriar a função.
drop function if exists public.ingressos_do_perfil(uuid);
create or replace function public.ingressos_do_perfil(p_user uuid)
returns table (
  desafio_id uuid,
  titulo text,
  estado text,
  emoji text,
  titulo_distintivo text,
  desde timestamptz,
  evento_data date
)
language sql stable security definer
set search_path = public
as $$
  with festa as (
    select
      c.id, c.titulo, m.entrou_em, c.evento_data,
      c.ingresso_emoji, c.ingresso_titulo, c.presenca_emoji, c.presenca_titulo,
      -- A festa cruza a meia-noite quando o fim é antes do início
      ((c.evento_data + c.evento_inicio) at time zone 'America/Sao_Paulo') as abre,
      ((c.evento_data + (c.evento_fim < c.evento_inicio)::int + c.evento_fim)
        at time zone 'America/Sao_Paulo') as fecha,
      (select p.esteve from ingresso_presencas p
        where p.challenge_id = c.id and p.user_id = p_user) as correcao
    from challenges c
    join challenge_members m on m.challenge_id = c.id and m.user_id = p_user
    where c.evento_data is not null
  ),
  com_checkin as (
    select f.*,
      (select min(k.criado_em) from checkins k
        where k.user_id = p_user
          and not k.presenca_anulada
          and k.criado_em between f.abre and f.fecha) as primeiro
    from festa f
  ),
  decidido as (
    select cc.*,
      coalesce(cc.correcao, cc.primeiro is not null) as esteve
    from com_checkin cc
  )
  select
    d.id,
    d.titulo,
    case when d.esteve then 'presenca' else 'garantido' end,
    case when d.esteve then coalesce(d.presenca_emoji, '🎉')
         else coalesce(d.ingresso_emoji, '🎟️') end,
    case when d.esteve then coalesce(d.presenca_titulo, d.titulo || ' · Marquei presença')
         else coalesce(d.ingresso_titulo, d.titulo || ' · Ingresso garantido') end,
    -- Presença corrigida à mão sem check-in não tem instante de check-in:
    -- cai para a entrada no desafio
    case when d.esteve then coalesce(d.primeiro, d.entrou_em) else d.entrou_em end,
    d.evento_data
  from decidido d
  order by d.abre;
$$;

-- Só quem está logado: deslogado não tem por que ler o perfil de ninguém
revoke execute on function public.ingressos_do_perfil(uuid) from public, anon;
grant execute on function public.ingressos_do_perfil(uuid) to authenticated;

-- Quem do clube marcou presença, para a lista pública do desafio. O
-- aluno não lê `ingresso_presencas` (só a organização), e o ranking só
-- vê check-ins: sem esta função, a correção à mão não aparecia na lista.
-- Mesma regra de `ingressos_do_perfil`: a correção vence; sem ela, vale
-- um check-in não anulado no horário da festa. Só user_id e presente,
-- nada de telefone nem de outro dado.
create or replace function public.presencas_do_clube(p_desafio uuid)
returns table (user_id uuid, presente boolean)
language sql stable security definer
set search_path = public
as $$
  with festa as (
    select
      c.id,
      ((c.evento_data + c.evento_inicio) at time zone 'America/Sao_Paulo') as abre,
      ((c.evento_data + (c.evento_fim < c.evento_inicio)::int + c.evento_fim)
        at time zone 'America/Sao_Paulo') as fecha
    from challenges c
    where c.id = p_desafio and c.evento_data is not null
  )
  select
    m.user_id,
    coalesce(
      (select p.esteve from ingresso_presencas p
        where p.challenge_id = f.id and p.user_id = m.user_id),
      exists (
        select 1 from checkins k
        where k.user_id = m.user_id
          and not k.presenca_anulada
          and k.criado_em between f.abre and f.fecha
      )
    )
  from festa f
  join challenge_members m on m.challenge_id = f.id;
$$;

revoke execute on function public.presencas_do_clube(uuid) from public, anon;
grant execute on function public.presencas_do_clube(uuid) to authenticated;

create or replace function public.marcar_presenca_ingresso(
  p_desafio uuid, p_user uuid, p_esteve boolean
)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_organizador() then
    raise exception 'Só a organização corrige a presença';
  end if;

  if p_esteve is null then
    delete from ingresso_presencas where challenge_id = p_desafio and user_id = p_user;
  else
    insert into ingresso_presencas (challenge_id, user_id, esteve)
    values (p_desafio, p_user, p_esteve)
    on conflict (challenge_id, user_id) do update set esteve = excluded.esteve;
  end if;
end;
$$;

grant execute on function public.marcar_presenca_ingresso(uuid, uuid, boolean) to authenticated;

-- ---------- Sincronização da planilha ----------

-- O "agora" da sincronização. Em produção é só now(); existe para os
-- testes simularem o dia seguinte à festa com `create or replace`.
create or replace function public.ingresso_agora()
returns timestamptz
language sql stable
as $$ select now() $$;

-- Dígitos do telefone como veio da planilha. Quem copia do formulário
-- traz o +55 (12 ou 13 dígitos), e com ele `telefone_ddd` não acha o DDD;
-- por isso o 55 sai antes de validar.
create or replace function public.telefone_da_planilha(t text)
returns text
language sql immutable
as $$
  select case
    when length(d) in (12, 13) and left(d, 2) = '55' then substr(d, 3)
    else d
  end
  from (select regexp_replace(coalesce(t, ''), '\D', '', 'g') as d) x;
$$;

-- Quem a planilha trouxe e não está mais nela: `origem 'planilha'` cujo
-- telefone não bate com nenhuma das chaves (DDD + linha) da grade. A
-- sincronização e a confirmação da organização usam esta mesma
-- definição. Com `p_apagar = false` só conta.
-- Sair do desafio tira o distintivo derivado (é de quem é membro), mas
-- `ingresso_presencas` fica: se a pessoa voltar, a correção volta junto.
-- Custo: cada telefone (chave, membro, convite) vira (DDD, linha) uma
-- vez só, e a comparação é pela linha, que o banco junta por hash. Com
-- `telefones_batem` em cada par seriam membros × chaves expressões
-- regulares, e a chamada anon tem poucos segundos. A regra é a mesma de
-- `telefones_batem`: a linha bate sempre; o DDD, quando os dois têm.
create or replace function public.remover_fora_da_planilha(
  p_desafio uuid, p_chaves text[], p_apagar boolean
)
returns int
language sql
set search_path = public
as $$
  with chaves as (
    select public.telefone_ddd(k) as ddd, public.telefone_linha(k) as linha
    from unnest(p_chaves) k
  ),
  membros_tel as (
    select m.user_id,
           public.telefone_ddd(p.telefone) as ddd,
           public.telefone_linha(p.telefone) as linha
    from challenge_members m
    left join profiles p on p.id = m.user_id
    where m.challenge_id = p_desafio and m.origem = 'planilha'
  ),
  convidados_tel as (
    select v.telefone,
           public.telefone_ddd(v.telefone) as ddd,
           public.telefone_linha(v.telefone) as linha
    from challenge_convidados v
    where v.challenge_id = p_desafio and v.origem = 'planilha'
  ),
  fora_membros as (
    select t.user_id from membros_tel t
    where not exists (
      select 1 from chaves c
      where t.linha <> '' and c.linha = t.linha
        and (t.ddd is null or c.ddd is null or t.ddd = c.ddd)
    )
  ),
  fora_convidados as (
    select t.telefone from convidados_tel t
    where not exists (
      select 1 from chaves c
      where t.linha <> '' and c.linha = t.linha
        and (t.ddd is null or c.ddd is null or t.ddd = c.ddd)
    )
  ),
  apaga_membros as (
    delete from challenge_members m
    using fora_membros f
    where p_apagar and m.challenge_id = p_desafio and m.user_id = f.user_id
  ),
  apaga_convidados as (
    delete from challenge_convidados v
    using fora_convidados f
    where p_apagar and v.challenge_id = p_desafio and v.telefone = f.telefone
  )
  select ((select count(*) from fora_membros) + (select count(*) from fora_convidados))::int;
$$;

-- Interna: por API, apagaria gente sem segredo nem organização.
revoke execute on function public.remover_fora_da_planilha(uuid, text[], boolean)
  from public, anon, authenticated;

-- Chamada pelo Apps Script com a chave anon. Quem protege é o segredo do
-- desafio. A resposta só tem índice e situação de cada linha e contagens:
-- nome e linha dos avisos vão para `ingresso_sincronizacoes`, que só a
-- organização lê.
create or replace function public.sincronizar_planilha_ingresso(p_segredo text, p_grade jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_desafio uuid;
  v_congelado boolean;
  v_grade jsonb := case when jsonb_typeof(p_grade) = 'array' then p_grade else '[]' end;
  v_total int;
  v_cab int;
  c_nome int;
  c_tel int;
  c_marcar int;
  a_nome int;
  a_tel int;
  a_marcar int;
  v_linha jsonb;
  v_nome text;
  v_cel text;
  v_tel text;
  v_chave text;
  v_ddd text;
  v_lin text;
  v_perfis uuid[];
  v_convites text[];
  v_perfis_por_linha jsonb;
  v_convites_por_linha jsonb;
  v_sit text;
  v_status text;
  v_chaves text[] := '{}';
  v_linhas jsonb := '[]';
  v_invalidos jsonb := '[]';
  v_ambiguos jsonb := '[]';
  n_dentro int := 0;
  n_aguardando int := 0;
  n_convites int;
  n_da_planilha int;
  n_fora int := 0;
  n_removidos int := 0;
  n_travadas int := 0;
begin
  -- `for update`: duas sincronizações do mesmo desafio esperam uma a outra
  select s.challenge_id,
         -- Congelamento (spec, "Congelamento depois do evento"): do dia
         -- seguinte à festa em diante, nada entra nem sai. Se a planilha
         -- for limpa ou reaproveitada, a edição que passou não perde os
         -- distintivos. `noite_do_checkin` vira o dia às 05:00, então a
         -- madrugada da festa ainda conta como dia da festa.
         coalesce(public.noite_do_checkin(public.ingresso_agora()) > c.evento_data, false)
    into v_desafio, v_congelado
  from ingresso_segredos s
  join challenges c on c.id = s.challenge_id
  where c.evento_data is not null
    and s.segredo_hash = encode(sha256(convert_to(coalesce(p_segredo, ''), 'UTF8')), 'hex')
  for update of s;

  if v_desafio is null then
    raise exception 'Segredo inválido';
  end if;

  -- A base da trava é quem já vinha da planilha antes deste envio
  select (select count(*) from challenge_members
           where challenge_id = v_desafio and origem = 'planilha')
       + (select count(*) from challenge_convidados
           where challenge_id = v_desafio and origem = 'planilha')
    into n_da_planilha;

  -- Telefones decompostos uma vez por chamada, não a cada linha da
  -- planilha: cada perfil e cada convite deste desafio vira (DDD, linha)
  -- uma vez só, num mapa pela linha. Por linha da planilha fica uma busca
  -- no mapa, em vez de `telefones_batem` (várias expressões regulares)
  -- contra todos os perfis; a chamada anon tem poucos segundos. A regra
  -- de casar é a de `telefones_batem`: a linha bate sempre, e o DDD
  -- quando os dois lados o têm (a chave da planilha sempre tem).
  -- O mapa de convites não precisa ser refeito durante o laço: convite
  -- novo tem a chave da própria linha, e outra linha com a mesma chave é
  -- `repetido` antes de consultar o mapa.
  select coalesce(jsonb_object_agg(x.linha, x.itens), '{}')
    into v_perfis_por_linha
  from (
    select t.linha, jsonb_agg(jsonb_build_object('id', t.id, 'ddd', t.ddd)) as itens
    from (
      select p.id,
             public.telefone_ddd(p.telefone) as ddd,
             public.telefone_linha(p.telefone) as linha
      from profiles p
    ) t
    where t.linha <> ''
    group by t.linha
  ) x;

  select coalesce(jsonb_object_agg(x.linha, x.itens), '{}')
    into v_convites_por_linha
  from (
    select t.linha, jsonb_agg(jsonb_build_object('tel', t.telefone, 'ddd', t.ddd)) as itens
    from (
      select v.telefone,
             public.telefone_ddd(v.telefone) as ddd,
             public.telefone_linha(v.telefone) as linha
      from challenge_convidados v
      where v.challenge_id = v_desafio
    ) t
    where t.linha <> ''
    group by t.linha
  ) x;

  -- Cabeçalho: a primeira linha com uma célula NOME e outra CELULAR ou
  -- TELEFONE (sem diferenciar maiúsculas e acentos). A coluna de marcar
  -- é a que começa com ADICIONADO, e é opcional.
  v_total := jsonb_array_length(v_grade);
  for i in 0 .. v_total - 1 loop
    select
      min(e.k - 1) filter (where e.t = 'NOME'),
      min(e.k - 1) filter (where e.t in ('CELULAR', 'TELEFONE')),
      min(e.k - 1) filter (where e.t like 'ADICIONADO%')
      into a_nome, a_tel, a_marcar
    from (
      select k, upper(translate(trim(v),
        'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
        'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')) as t
      from jsonb_array_elements_text(
        case when jsonb_typeof(v_grade -> i) = 'array' then v_grade -> i else '[]' end
      ) with ordinality as x(v, k)
    ) e;

    if a_nome is not null and a_tel is not null then
      v_cab := i;
      c_nome := a_nome;
      c_tel := a_tel;
      c_marcar := a_marcar;
      exit;
    end if;
  end loop;

  if v_cab is not null then
    for i in v_cab + 1 .. v_total - 1 loop
      v_linha := case when jsonb_typeof(v_grade -> i) = 'array' then v_grade -> i else '[]' end;
      v_nome := trim(coalesce(v_linha ->> c_nome, ''));
      v_cel := trim(coalesce(v_linha ->> c_tel, ''));
      -- Linhas numeradas (QT.) sem nome nem telefone, no fim da lista
      continue when v_nome = '' and v_cel = '';

      v_tel := public.telefone_da_planilha(v_cel);
      v_ddd := public.telefone_ddd(v_tel);
      v_lin := public.telefone_linha(v_tel);
      v_sit := null;

      if v_ddd is null or length(v_lin) <> 8 then
        v_sit := 'telefone_invalido';
        v_invalidos := v_invalidos || jsonb_build_array(
          jsonb_build_object('linha', i + 1, 'nome', v_nome));
      else
        v_chave := v_ddd || v_lin;

        if v_chave = any(v_chaves) then
          v_sit := 'repetido';
        else
          v_chaves := v_chaves || v_chave;
          -- = telefones_batem(p.telefone, v_chave), pelo mapa
          select array_agg((e ->> 'id')::uuid) into v_perfis
          from jsonb_array_elements(coalesce(v_perfis_por_linha -> v_lin, '[]')) e
          where e ->> 'ddd' is null or e ->> 'ddd' = v_ddd;
          -- = telefones_batem(telefone, v_chave) nos convites do desafio
          select array_agg(e ->> 'tel') into v_convites
          from jsonb_array_elements(coalesce(v_convites_por_linha -> v_lin, '[]')) e
          where e ->> 'ddd' is null or e ->> 'ddd' = v_ddd;
          n_convites := coalesce(cardinality(v_convites), 0);

          if coalesce(cardinality(v_perfis), 0) > 1 then
            -- Contas antigas sem DDD casam só pela linha: ninguém entra
            -- por aqui, e a organização resolve à mão
            v_sit := 'ambiguo';
            v_ambiguos := v_ambiguos || jsonb_build_array(
              jsonb_build_object('linha', i + 1, 'nome', v_nome));
          elsif cardinality(v_perfis) = 1 then
            if v_congelado then
              -- Só lê: fora do desafio, a linha não entra na resposta e o
              -- script não mexe na caixa dela
              if exists (select 1 from challenge_members
                          where challenge_id = v_desafio and user_id = v_perfis[1]) then
                v_sit := 'dentro';
              end if;
            else
              -- Membro manual que está na planilha passa a ser da planilha
              insert into challenge_members (challenge_id, user_id, origem)
              values (v_desafio, v_perfis[1], 'planilha')
              on conflict (challenge_id, user_id) do update set origem = 'planilha';
              v_sit := 'dentro';
            end if;
          else
            if v_congelado then
              if n_convites > 0 then
                v_sit := 'aguardando_conta';
              end if;
            else
              if n_convites = 1 then
                -- Convite único que bate: passa a ser da planilha (como o
                -- membro manual que está nela)
                update challenge_convidados
                  set origem = 'planilha',
                      nome = coalesce(nullif(v_nome, ''), nome),
                      telefone_exibicao = v_cel
                where challenge_id = v_desafio
                  and telefone = v_convites[1];
              elsif n_convites = 0 then
                -- Guarda a chave (DDD + linha), não os dígitos crus:
                -- `normalizar_telefone` de um celular de 11 dígitos fica com
                -- os 10 últimos e perde o primeiro dígito do DDD, e aí o
                -- convite nunca bateria com o cadastro (`membro_por_convite`)
                insert into challenge_convidados
                  (challenge_id, telefone, telefone_exibicao, nome, origem)
                values
                  (v_desafio, public.normalizar_telefone(v_chave), v_cel,
                   nullif(v_nome, ''), 'planilha')
                on conflict (challenge_id, telefone) do nothing;
              else
                -- Dois ou mais convites batem (um antigo sem DDD casa só
                -- pela linha): nenhum vira da planilha, senão uma mudança
                -- na planilha apagaria um convite manual; e nada de convite
                -- novo, que seria duplicado. A pessoa já está convidada.
                null;
              end if;
              v_sit := 'aguardando_conta';
            end if;
          end if;
        end if;
      end if;

      if v_sit is not null then
        v_linhas := v_linhas || jsonb_build_array(
          jsonb_build_object('indice', i, 'situacao', v_sit));
        n_dentro := n_dentro + (v_sit = 'dentro')::int;
        n_aguardando := n_aguardando + (v_sit = 'aguardando_conta')::int;
      end if;
    end loop;
  end if;

  v_status := case
    when v_congelado then 'congelado'
    when v_cab is null then 'sem_cabecalho'
    else 'ok'
  end;

  if v_status = 'ok' then
    n_fora := public.remover_fora_da_planilha(v_desafio, v_chaves, false);
    -- Trava contra remoção em massa (spec, "Trava de segurança"): uma
    -- planilha esvaziada, uma aba trocada ou uma falha do Google não
    -- podem tirar o ingresso de ninguém. Lista válida vazia, ou mais de
    -- 20% de quem veio da planilha E mais de 3 pessoas: ninguém sai, as
    -- entradas valem, e a organização confirma pelo painel se for de
    -- propósito.
    if n_fora > 0 and (
      cardinality(v_chaves) = 0
      or (n_fora > 0.2 * n_da_planilha and n_fora > 3)
    ) then
      n_travadas := n_fora;
    elsif n_fora > 0 then
      n_removidos := public.remover_fora_da_planilha(v_desafio, v_chaves, true);
    end if;
  end if;

  insert into ingresso_sincronizacoes (challenge_id, em, resumo)
  values (v_desafio, now(), jsonb_build_object(
    'status', v_status,
    'dentro', n_dentro,
    'aguardando', n_aguardando,
    'invalidos', v_invalidos,
    'ambiguos', v_ambiguos,
    'removidos', n_removidos,
    'remocoes_travadas', n_travadas,
    'chaves', to_jsonb(v_chaves)
  ))
  on conflict (challenge_id) do update
    set em = excluded.em, resumo = excluded.resumo;

  return jsonb_build_object(
    'status', v_status,
    'coluna_marcar', c_marcar,
    'linhas', v_linhas,
    'removidos', n_removidos,
    'remocoes_travadas', n_travadas
  );
end;
$$;

grant execute on function public.sincronizar_planilha_ingresso(text, jsonb) to anon, authenticated;

-- A organização confirma a remoção que a trava segurou. Mesma definição
-- de "fora da planilha" da sincronização, com as chaves da última.
-- `p_esperado` é o número de travadas que o painel mostrou: o gatilho
-- roda a cada 5 minutos, e se a planilha mudou nesse meio-tempo (4
-- travadas viraram 100) a confirmação não vale para a lista nova.
drop function if exists public.confirmar_remocoes_ingresso(uuid);
create or replace function public.confirmar_remocoes_ingresso(p_desafio uuid, p_esperado int)
returns int
language plpgsql security definer
set search_path = public
as $$
declare
  v_resumo jsonb;
  v_congelado boolean;
  n int;
begin
  if not public.is_organizador() then
    raise exception 'Só a organização confirma a remoção';
  end if;

  -- Mesma fila da sincronização (o segredo do desafio)
  perform 1 from ingresso_segredos where challenge_id = p_desafio for update;

  select s.resumo,
         coalesce(public.noite_do_checkin(public.ingresso_agora()) > c.evento_data, false)
    into v_resumo, v_congelado
  from ingresso_sincronizacoes s
  join challenges c on c.id = s.challenge_id
  where s.challenge_id = p_desafio;

  if coalesce((v_resumo ->> 'remocoes_travadas')::int, 0) is distinct from p_esperado then
    raise exception 'A lista mudou desde que você conferiu. Confira de novo.';
  end if;

  -- Só sobre uma leitura boa da planilha: sem cabeçalho as chaves vêm
  -- vazias e tirariam todo mundo; depois da festa ninguém sai mais.
  if v_resumo is null or v_resumo ->> 'status' <> 'ok' or v_congelado then
    return 0;
  end if;

  n := public.remover_fora_da_planilha(
    p_desafio,
    array(select jsonb_array_elements_text(v_resumo -> 'chaves')),
    true
  );

  update ingresso_sincronizacoes
    set resumo = resumo || jsonb_build_object('remocoes_travadas', 0, 'removidos', n)
  where challenge_id = p_desafio;

  return n;
end;
$$;

revoke execute on function public.confirmar_remocoes_ingresso(uuid, int) from public, anon;
grant execute on function public.confirmar_remocoes_ingresso(uuid, int) to authenticated;

-- ============================================================
-- PASSOS PÓS-INSTALAÇÃO
--
-- 1. IMPORTANTE: desative a confirmação de e-mail (o login usa
--    telefone + senha com e-mail sintético que não recebe mensagens):
--    Authentication > Providers > Email > desligue "Confirm email".
--
-- 2. Adicione SEU telefone à lista de chamada para poder se cadastrar:
--
--   insert into public.alunos_cadastrados (nome, telefone, turma)
--   values ('Seu Nome', '11 91234-5678', 'Avançado');
--
-- 3. Crie sua conta no app (aba "Primeira vez") e torne-se organizador(a).
--    O e-mail da conta é sintético: a<10 últimos dígitos do telefone>@...
--
--   update public.roles set papel = 'organizador'
--   where user_id = (
--     select id from auth.users where email like 'a1191234567%'
--   );
--
-- 4. Importe a lista de chamada completa pelo painel do app (CSV) ou:
--    Um aluno em duas turmas = duas linhas com o mesmo telefone.
--
--   insert into public.alunos_cadastrados (nome, telefone, turma, papel_danca)
--   values
--     ('Fulana', '11 91234-5678', 'Iniciante 01', 'Conduzido(a)'),
--     ('Beltrano', '11 99876-5432', 'Avançado', 'Condutor(a)'),
--     ('Beltrano', '11 99876-5432', 'Intermediário', 'Conduzido(a)');
-- ============================================================

-- Migração 045: resumo da sincronização com o total e os repetidos
create or replace function public.sincronizar_planilha_ingresso(p_segredo text, p_grade jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_desafio uuid;
  v_congelado boolean;
  v_grade jsonb := case when jsonb_typeof(p_grade) = 'array' then p_grade else '[]' end;
  v_total int;
  v_cab int;
  c_nome int;
  c_tel int;
  c_marcar int;
  a_nome int;
  a_tel int;
  a_marcar int;
  v_linha jsonb;
  v_nome text;
  v_cel text;
  v_tel text;
  v_chave text;
  v_ddd text;
  v_lin text;
  v_perfis uuid[];
  v_convites text[];
  v_perfis_por_linha jsonb;
  v_convites_por_linha jsonb;
  v_sit text;
  v_status text;
  v_chaves text[] := '{}';
  v_linhas jsonb := '[]';
  v_invalidos jsonb := '[]';
  v_ambiguos jsonb := '[]';
  v_repetidos jsonb := '[]';
  -- chave -> linha (1, 2, …, como na planilha) onde ela apareceu primeiro
  v_primeira jsonb := '{}';
  n_linhas int := 0;
  n_dentro int := 0;
  n_aguardando int := 0;
  n_convites int;
  n_da_planilha int;
  n_fora int := 0;
  n_removidos int := 0;
  n_travadas int := 0;
begin
  -- `for update`: duas sincronizações do mesmo desafio esperam uma a outra
  select s.challenge_id,
         -- Congelamento (spec, "Congelamento depois do evento"): do dia
         -- seguinte à festa em diante, nada entra nem sai. Se a planilha
         -- for limpa ou reaproveitada, a edição que passou não perde os
         -- distintivos. `noite_do_checkin` vira o dia às 05:00, então a
         -- madrugada da festa ainda conta como dia da festa.
         coalesce(public.noite_do_checkin(public.ingresso_agora()) > c.evento_data, false)
    into v_desafio, v_congelado
  from ingresso_segredos s
  join challenges c on c.id = s.challenge_id
  where c.evento_data is not null
    and s.segredo_hash = encode(sha256(convert_to(coalesce(p_segredo, ''), 'UTF8')), 'hex')
  for update of s;

  if v_desafio is null then
    raise exception 'Segredo inválido';
  end if;

  -- A base da trava é quem já vinha da planilha antes deste envio
  select (select count(*) from challenge_members
           where challenge_id = v_desafio and origem = 'planilha')
       + (select count(*) from challenge_convidados
           where challenge_id = v_desafio and origem = 'planilha')
    into n_da_planilha;

  -- Telefones decompostos uma vez por chamada, não a cada linha da
  -- planilha: cada perfil e cada convite deste desafio vira (DDD, linha)
  -- uma vez só, num mapa pela linha. Por linha da planilha fica uma busca
  -- no mapa, em vez de `telefones_batem` (várias expressões regulares)
  -- contra todos os perfis; a chamada anon tem poucos segundos. A regra
  -- de casar é a de `telefones_batem`: a linha bate sempre, e o DDD
  -- quando os dois lados o têm (a chave da planilha sempre tem).
  -- O mapa de convites não precisa ser refeito durante o laço: convite
  -- novo tem a chave da própria linha, e outra linha com a mesma chave é
  -- `repetido` antes de consultar o mapa.
  select coalesce(jsonb_object_agg(x.linha, x.itens), '{}')
    into v_perfis_por_linha
  from (
    select t.linha, jsonb_agg(jsonb_build_object('id', t.id, 'ddd', t.ddd)) as itens
    from (
      select p.id,
             public.telefone_ddd(p.telefone) as ddd,
             public.telefone_linha(p.telefone) as linha
      from profiles p
    ) t
    where t.linha <> ''
    group by t.linha
  ) x;

  select coalesce(jsonb_object_agg(x.linha, x.itens), '{}')
    into v_convites_por_linha
  from (
    select t.linha, jsonb_agg(jsonb_build_object('tel', t.telefone, 'ddd', t.ddd)) as itens
    from (
      select v.telefone,
             public.telefone_ddd(v.telefone) as ddd,
             public.telefone_linha(v.telefone) as linha
      from challenge_convidados v
      where v.challenge_id = v_desafio
    ) t
    where t.linha <> ''
    group by t.linha
  ) x;

  -- Cabeçalho: a primeira linha com uma célula NOME e outra CELULAR ou
  -- TELEFONE (sem diferenciar maiúsculas e acentos). A coluna de marcar
  -- é a que começa com ADICIONADO, e é opcional.
  v_total := jsonb_array_length(v_grade);
  for i in 0 .. v_total - 1 loop
    select
      min(e.k - 1) filter (where e.t = 'NOME'),
      min(e.k - 1) filter (where e.t in ('CELULAR', 'TELEFONE')),
      min(e.k - 1) filter (where e.t like 'ADICIONADO%')
      into a_nome, a_tel, a_marcar
    from (
      select k, upper(translate(trim(v),
        'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
        'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')) as t
      from jsonb_array_elements_text(
        case when jsonb_typeof(v_grade -> i) = 'array' then v_grade -> i else '[]' end
      ) with ordinality as x(v, k)
    ) e;

    if a_nome is not null and a_tel is not null then
      v_cab := i;
      c_nome := a_nome;
      c_tel := a_tel;
      c_marcar := a_marcar;
      exit;
    end if;
  end loop;

  if v_cab is not null then
    for i in v_cab + 1 .. v_total - 1 loop
      v_linha := case when jsonb_typeof(v_grade -> i) = 'array' then v_grade -> i else '[]' end;
      v_nome := trim(coalesce(v_linha ->> c_nome, ''));
      v_cel := trim(coalesce(v_linha ->> c_tel, ''));
      -- Linhas numeradas (QT.) sem nome nem telefone, no fim da lista
      continue when v_nome = '' and v_cel = '';
      n_linhas := n_linhas + 1;

      v_tel := public.telefone_da_planilha(v_cel);
      v_ddd := public.telefone_ddd(v_tel);
      v_lin := public.telefone_linha(v_tel);
      v_sit := null;

      if v_ddd is null or length(v_lin) <> 8 then
        v_sit := 'telefone_invalido';
        v_invalidos := v_invalidos || jsonb_build_array(
          jsonb_build_object('linha', i + 1, 'nome', v_nome));
      else
        v_chave := v_ddd || v_lin;

        if v_chave = any(v_chaves) then
          v_sit := 'repetido';
          v_repetidos := v_repetidos || jsonb_build_array(
            jsonb_build_object('linha', i + 1, 'nome', v_nome,
                               'igual_a', (v_primeira ->> v_chave)::int));
        else
          v_chaves := v_chaves || v_chave;
          v_primeira := v_primeira || jsonb_build_object(v_chave, i + 1);
          -- = telefones_batem(p.telefone, v_chave), pelo mapa
          select array_agg((e ->> 'id')::uuid) into v_perfis
          from jsonb_array_elements(coalesce(v_perfis_por_linha -> v_lin, '[]')) e
          where e ->> 'ddd' is null or e ->> 'ddd' = v_ddd;
          -- = telefones_batem(telefone, v_chave) nos convites do desafio
          select array_agg(e ->> 'tel') into v_convites
          from jsonb_array_elements(coalesce(v_convites_por_linha -> v_lin, '[]')) e
          where e ->> 'ddd' is null or e ->> 'ddd' = v_ddd;
          n_convites := coalesce(cardinality(v_convites), 0);

          if coalesce(cardinality(v_perfis), 0) > 1 then
            -- Contas antigas sem DDD casam só pela linha: ninguém entra
            -- por aqui, e a organização resolve à mão
            v_sit := 'ambiguo';
            v_ambiguos := v_ambiguos || jsonb_build_array(
              jsonb_build_object('linha', i + 1, 'nome', v_nome));
          elsif cardinality(v_perfis) = 1 then
            if v_congelado then
              -- Só lê: fora do desafio, a linha não entra na resposta e o
              -- script não mexe na caixa dela
              if exists (select 1 from challenge_members
                          where challenge_id = v_desafio and user_id = v_perfis[1]) then
                v_sit := 'dentro';
              end if;
            else
              -- Membro manual que está na planilha passa a ser da planilha
              insert into challenge_members (challenge_id, user_id, origem)
              values (v_desafio, v_perfis[1], 'planilha')
              on conflict (challenge_id, user_id) do update set origem = 'planilha';
              v_sit := 'dentro';
            end if;
          else
            if v_congelado then
              if n_convites > 0 then
                v_sit := 'aguardando_conta';
              end if;
            else
              if n_convites = 1 then
                -- Convite único que bate: passa a ser da planilha (como o
                -- membro manual que está nela)
                update challenge_convidados
                  set origem = 'planilha',
                      nome = coalesce(nullif(v_nome, ''), nome),
                      telefone_exibicao = v_cel
                where challenge_id = v_desafio
                  and telefone = v_convites[1];
              elsif n_convites = 0 then
                -- Guarda a chave (DDD + linha), não os dígitos crus:
                -- `normalizar_telefone` de um celular de 11 dígitos fica com
                -- os 10 últimos e perde o primeiro dígito do DDD, e aí o
                -- convite nunca bateria com o cadastro (`membro_por_convite`)
                insert into challenge_convidados
                  (challenge_id, telefone, telefone_exibicao, nome, origem)
                values
                  (v_desafio, public.normalizar_telefone(v_chave), v_cel,
                   nullif(v_nome, ''), 'planilha')
                on conflict (challenge_id, telefone) do nothing;
              else
                -- Dois ou mais convites batem (um antigo sem DDD casa só
                -- pela linha): nenhum vira da planilha, senão uma mudança
                -- na planilha apagaria um convite manual; e nada de convite
                -- novo, que seria duplicado. A pessoa já está convidada.
                null;
              end if;
              v_sit := 'aguardando_conta';
            end if;
          end if;
        end if;
      end if;

      if v_sit is not null then
        v_linhas := v_linhas || jsonb_build_array(
          jsonb_build_object('indice', i, 'situacao', v_sit));
        n_dentro := n_dentro + (v_sit = 'dentro')::int;
        n_aguardando := n_aguardando + (v_sit = 'aguardando_conta')::int;
      end if;
    end loop;
  end if;

  v_status := case
    when v_congelado then 'congelado'
    when v_cab is null then 'sem_cabecalho'
    else 'ok'
  end;

  if v_status = 'ok' then
    n_fora := public.remover_fora_da_planilha(v_desafio, v_chaves, false);
    -- Trava contra remoção em massa (spec, "Trava de segurança"): uma
    -- planilha esvaziada, uma aba trocada ou uma falha do Google não
    -- podem tirar o ingresso de ninguém. Lista válida vazia, ou mais de
    -- 20% de quem veio da planilha E mais de 3 pessoas: ninguém sai, as
    -- entradas valem, e a organização confirma pelo painel se for de
    -- propósito.
    if n_fora > 0 and (
      cardinality(v_chaves) = 0
      or (n_fora > 0.2 * n_da_planilha and n_fora > 3)
    ) then
      n_travadas := n_fora;
    elsif n_fora > 0 then
      n_removidos := public.remover_fora_da_planilha(v_desafio, v_chaves, true);
    end if;
  end if;

  insert into ingresso_sincronizacoes (challenge_id, em, resumo)
  values (v_desafio, now(), jsonb_build_object(
    'status', v_status,
    'dentro', n_dentro,
    'aguardando', n_aguardando,
    'invalidos', v_invalidos,
    'ambiguos', v_ambiguos,
    'repetidos', v_repetidos,
    'linhas_planilha', n_linhas,
    'removidos', n_removidos,
    'remocoes_travadas', n_travadas,
    'chaves', to_jsonb(v_chaves)
  ))
  on conflict (challenge_id) do update
    set em = excluded.em, resumo = excluded.resumo;

  return jsonb_build_object(
    'status', v_status,
    'coluna_marcar', c_marcar,
    'linhas', v_linhas,
    'removidos', n_removidos,
    'remocoes_travadas', n_travadas
  );
end;
$$;

grant execute on function public.sincronizar_planilha_ingresso(text, jsonb) to anon, authenticated;

-- Migração 047: desafio de ingresso cujo distintivo não evolui
alter table public.challenges
  add column if not exists ingresso_evolui boolean not null default true;

drop function if exists public.ingressos_do_perfil(uuid);
create or replace function public.ingressos_do_perfil(p_user uuid)
returns table (
  desafio_id uuid,
  titulo text,
  estado text,
  emoji text,
  titulo_distintivo text,
  desde timestamptz,
  evento_data date
)
language sql stable security definer
set search_path = public
as $$
  with festa as (
    select
      c.id, c.titulo, m.entrou_em, c.evento_data, c.ingresso_evolui,
      c.ingresso_emoji, c.ingresso_titulo, c.presenca_emoji, c.presenca_titulo,
      -- A festa cruza a meia-noite quando o fim é antes do início
      ((c.evento_data + c.evento_inicio) at time zone 'America/Sao_Paulo') as abre,
      ((c.evento_data + (c.evento_fim < c.evento_inicio)::int + c.evento_fim)
        at time zone 'America/Sao_Paulo') as fecha,
      (select p.esteve from ingresso_presencas p
        where p.challenge_id = c.id and p.user_id = p_user) as correcao
    from challenges c
    join challenge_members m on m.challenge_id = c.id and m.user_id = p_user
    where c.evento_data is not null
  ),
  com_checkin as (
    select f.*,
      (select min(k.criado_em) from checkins k
        where k.user_id = p_user
          and not k.presenca_anulada
          and k.criado_em between f.abre and f.fecha) as primeiro
    from festa f
  ),
  decidido as (
    select cc.*,
      -- Distintivo que não evolui (workshop): nunca há presença
      cc.ingresso_evolui and coalesce(cc.correcao, cc.primeiro is not null) as esteve
    from com_checkin cc
  )
  select
    d.id,
    d.titulo,
    case when d.esteve then 'presenca' else 'garantido' end,
    case when d.esteve then coalesce(d.presenca_emoji, '🎉')
         else coalesce(d.ingresso_emoji, '🎟️') end,
    case when d.esteve then coalesce(d.presenca_titulo, d.titulo || ' · Marquei presença')
         else coalesce(d.ingresso_titulo, d.titulo || ' · Ingresso garantido') end,
    -- Presença corrigida à mão sem check-in não tem instante de check-in:
    -- cai para a entrada no desafio
    case when d.esteve then coalesce(d.primeiro, d.entrou_em) else d.entrou_em end,
    d.evento_data
  from decidido d
  order by d.abre;
$$;

-- Só quem está logado: deslogado não tem por que ler o perfil de ninguém
revoke execute on function public.ingressos_do_perfil(uuid) from public, anon;
grant execute on function public.ingressos_do_perfil(uuid) to authenticated;

-- Quem do clube marcou presença, para a lista pública do desafio. O
-- aluno não lê `ingresso_presencas` (só a organização), e o ranking só
-- vê check-ins: sem esta função, a correção à mão não aparecia na lista.
-- Mesma regra de `ingressos_do_perfil`: a correção vence; sem ela, vale
-- um check-in não anulado no horário da festa. Só user_id e presente,
-- nada de telefone nem de outro dado.
create or replace function public.presencas_do_clube(p_desafio uuid)
returns table (user_id uuid, presente boolean)
language sql stable security definer
set search_path = public
as $$
  with festa as (
    select
      c.id,
      c.ingresso_evolui,
      ((c.evento_data + c.evento_inicio) at time zone 'America/Sao_Paulo') as abre,
      ((c.evento_data + (c.evento_fim < c.evento_inicio)::int + c.evento_fim)
        at time zone 'America/Sao_Paulo') as fecha
    from challenges c
    where c.id = p_desafio and c.evento_data is not null
  )
  select
    m.user_id,
    f.ingresso_evolui and coalesce(
      (select p.esteve from ingresso_presencas p
        where p.challenge_id = f.id and p.user_id = m.user_id),
      exists (
        select 1 from checkins k
        where k.user_id = m.user_id
          and not k.presenca_anulada
          and k.criado_em between f.abre and f.fecha
      )
    )
  from festa f
  join challenge_members m on m.challenge_id = f.id;
$$;

revoke execute on function public.presencas_do_clube(uuid) from public, anon;
grant execute on function public.presencas_do_clube(uuid) to authenticated;

-- ============================================================
-- MIGRAÇÃO 048 — Ranking oculto até a cerimônia
--
-- O PROBLEMA
-- A premiação do desafio é numa cerimônia depois do fim. Com o ranking
-- à mostra, todo mundo chega sabendo quem ganhou.
--
-- O QUE MUDA
-- `challenges.ranking_oculto` (padrão false). Ligado, o app mostra o
-- ranking só para a organização; aluno vê "Ranking em segredo". O
-- "Encerrar semestre" do painel desliga em todos os desafios, para o
-- ranking não ficar escondido para sempre se ninguém lembrar.
--
-- É uma cortina na tela, não uma trava: o ranking é calculado no
-- navegador a partir dos check-ins, que seguem legíveis.
--
-- Rode no SQL Editor (ou `npm run migrar`). Pode rodar mais de uma vez.
-- ============================================================

alter table public.challenges
  add column if not exists ranking_oculto boolean not null default false;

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
  /** um = só quem dança; dupla = dança + de fora, ficha única; todos = cada um a sua. */
  banca text not null default 'dupla' check (banca in ('um', 'dupla', 'todos')),
  /** { conceitos: [{id, grupo, nome, descricao}], corte: {...} | null, estrelas: [{titulo, texto}] } */
  ficha jsonb not null check (jsonb_array_length(ficha -> 'conceitos') > 0),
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
  primary key (exame_id, user_id)
);

create table if not exists public.nivelamento_inscricoes (
  id uuid primary key default gen_random_uuid(),
  exame_id uuid not null references public.nivelamento_exames(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  papel_danca text not null check (papel_danca in ('Condutor(a)', 'Conduzido(a)')),
  situacao text not null default 'inscrito'
    check (situacao in ('inscrito', 'na_fila', 'chamado', 'avaliado', 'ausente')),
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

/** Pode operar a fila: a organização e quem foi escolhido para a mesa. */
create or replace function public.nivelamento_e_mesa(p_nivelamento uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select is_organizador() or exists (
    select 1 from nivelamentos where id = p_nivelamento and auth.uid() = any (mesa)
  )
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
        'id', e.id, 'nivel', e.nivel, 'hora', e.hora, 'banca', e.banca
      ) order by nivelamento_ordem(e.nivel)), '[]'::jsonb)
      from nivelamento_exames e where e.nivelamento_id = n.id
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
        'veredito', case when n.resultado_em is not null then i.veredito end
      ) order by nivelamento_ordem(e.nivel)), '[]'::jsonb)
      from nivelamento_inscricoes i
      join nivelamento_exames e on e.id = i.exame_id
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
    where e.nivelamento_id = n.id and i.user_id = v_uid
  ) then
    raise exception 'Dá para se inscrever em até dois níveis seguidos';
  end if;

  insert into nivelamento_inscricoes (exame_id, user_id, papel_danca) values (p_exame, v_uid, p_papel);
  -- Inscrição no próprio dia, com a foto já tirada: entra direto na fila
  if n.data = v_hoje and exists (
    select 1 from checkins
    where user_id = v_uid and (criado_em at time zone 'America/Sao_Paulo')::date = v_hoje
  ) then
    update nivelamento_inscricoes set situacao = 'na_fila', chegou_em = clock_timestamp()
    where exame_id = p_exame and user_id = v_uid;
  end if;
end;
$$;

create or replace function public.nivelamento_desistir(p_inscricao uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from nivelamento_inscricoes
  where id = p_inscricao and user_id = auth.uid() and situacao in ('inscrito', 'na_fila');
  if not found then
    raise exception 'Essa inscrição não pode mais ser cancelada pelo app';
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
    and i.situacao = 'inscrito'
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
          'id', e.id, 'nivel', e.nivel, 'hora', e.hora, 'banca', e.banca,
          'conceitos', jsonb_array_length(e.ficha -> 'conceitos'),
          'examinadores', (
            select coalesce(jsonb_agg(jsonb_build_object(
              'user_id', p.id, 'nome', p.nome, 'avatar_url', p.avatar_url,
              'papeis', to_jsonb(x.papeis), 'disponivel', x.disponivel,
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
        ) order by nivelamento_ordem(e.nivel)), '[]'::jsonb)
        from nivelamento_exames e where e.nivelamento_id = n.id
      )
    )
    from nivelamentos n where n.id = p_nivelamento
  );
end;
$$;

/**
 * Sorteia a banca entre quem está livre; quem avaliou menos vem antes e o
 * acaso desempata. Dança quem faz a função oposta à do aluno; o de fora da
 * dupla faz a mesma. A dupla é escolhida junta: escolher um de cada vez
 * poderia gastar em "dançar" a única pessoa que servia para ficar de fora.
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
    select x.user_id, x.papeis, (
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
    on v_banca = 'dupla' and f.user_id <> d.user_id and p_papel = any (f.papeis)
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

  if p_acao = 'chegou' and v_situacao in ('inscrito', 'ausente') then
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

/** Inscreve alguém na mão, fora do prazo ou sem celular. No dia, já entra na fila. */
create or replace function public.nivelamento_adicionar(p_exame uuid, p_user uuid, p_papel text)
returns void language plpgsql security definer set search_path = public as $$
declare
  n nivelamentos;
  v_no_dia boolean;
begin
  select x.* into n from nivelamentos x
    join nivelamento_exames e on e.nivelamento_id = x.id where e.id = p_exame;
  if n.id is null or not nivelamento_e_mesa(n.id) then
    raise exception 'Só a mesa do nivelamento inscreve outra pessoa';
  elsif n.resultado_em is not null then
    raise exception 'O resultado já foi liberado';
  end if;
  v_no_dia := n.data = nivelamento_hoje();
  insert into nivelamento_inscricoes (exame_id, user_id, papel_danca, situacao, chegou_em)
  values (
    p_exame, p_user, p_papel,
    case when v_no_dia then 'na_fila' else 'inscrito' end,
    case when v_no_dia then clock_timestamp() end
  )
  on conflict (exame_id, user_id) do nothing;
  if not found then
    raise exception 'Essa pessoa já está nesse exame';
  end if;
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
      'exames', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', e.id, 'nivel', e.nivel, 'hora', e.hora, 'banca', e.banca, 'ficha', e.ficha
        ) order by nivelamento_ordem(e.nivel)), '[]'::jsonb)
        from nivelamento_exames e
        where e.nivelamento_id = n.id and (
          exists (select 1 from nivelamento_examinadores x where x.exame_id = e.id and x.user_id = auth.uid())
          or exists (
            select 1 from nivelamento_fichas f join nivelamento_inscricoes i on i.id = f.inscricao_id
            where i.exame_id = e.id and f.user_id = auth.uid()
          )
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

/** Pausa: sai do sorteio (água, banheiro) sem sair do grupo. */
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
  on conflict (exame_id, user_id) do update set papeis = excluded.papeis;
  insert into profile_cargos (user_id, cargo) values (p_user, 'Examinador(a)') on conflict do nothing;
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
  public.nivelamento_fila(uuid),
  public.nivelamento_chamar(uuid, uuid),
  public.nivelamento_mover(uuid, text),
  public.nivelamento_adicionar(uuid, uuid, text),
  public.nivelamento_minhas_fichas(uuid),
  public.nivelamento_salvar_ficha(uuid, jsonb, text, boolean),
  public.nivelamento_decidir(uuid, text),
  public.nivelamento_disponivel(uuid, boolean),
  public.nivelamento_salvar(jsonb),
  public.nivelamento_examinador(uuid, uuid, text[]),
  public.nivelamento_liberar(uuid, boolean),
  public.nivelamento_resultado(uuid),
  public.nivelamentos_do_perfil(uuid)
from public, anon;

grant execute on function
  public.nivelamento_e_mesa(uuid),
  public.nivelamentos_ver(),
  public.nivelamento_inscrever(uuid, text),
  public.nivelamento_desistir(uuid),
  public.nivelamento_fila(uuid),
  public.nivelamento_chamar(uuid, uuid),
  public.nivelamento_mover(uuid, text),
  public.nivelamento_adicionar(uuid, uuid, text),
  public.nivelamento_minhas_fichas(uuid),
  public.nivelamento_salvar_ficha(uuid, jsonb, text, boolean),
  public.nivelamento_decidir(uuid, text),
  public.nivelamento_disponivel(uuid, boolean),
  public.nivelamento_salvar(jsonb),
  public.nivelamento_examinador(uuid, uuid, text[]),
  public.nivelamento_liberar(uuid, boolean),
  public.nivelamento_resultado(uuid),
  public.nivelamentos_do_perfil(uuid)
to authenticated;
