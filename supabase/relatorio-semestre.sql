-- ============================================================
-- Relatório do semestre para reunião — SÓ LEITURA (não altera nada)
--
-- Rode no SQL Editor do Supabase, uma consulta por vez, e copie o
-- resultado (botão "Download CSV" ou print) para a apresentação.
--
-- "Semestre atual" = desde o último encerramento em public.semestres
-- (ou desde o começo, se nunca houve encerramento).
-- "Presença" = dia com check-in (foto), no fuso de São Paulo, contando
-- no máximo um por pessoa por dia.
-- ============================================================

-- 1) RESUMO GERAL — os números de capa
with ini as (
  select coalesce(max(encerrado_em), '2000-01-01'::timestamptz) as desde
  from public.semestres
), pres as (
  select distinct c.user_id, (c.criado_em at time zone 'America/Sao_Paulo')::date as dia
  from public.checkins c, ini where c.criado_em >= ini.desde
)
select
  (select desde from ini)::date                                as semestre_desde,
  (select count(*) from public.profile_turmas pt
     join public.roles r on r.user_id = pt.user_id and r.papel = 'aluno'
  )                                                            as matriculas_em_turmas,
  (select count(distinct user_id) from pres)                   as alunos_que_vieram,
  (select count(*) from pres)                                  as presencas_totais,
  (select count(distinct dia) from pres)                       as dias_com_aula,
  round((select count(*) from pres)::numeric
        / nullif((select count(distinct dia) from pres), 0), 1) as media_pessoas_por_dia,
  round((select count(*) from pres)::numeric
        / nullif((select count(distinct user_id) from pres), 0), 1) as media_presencas_por_aluno,
  (select count(*) from public.profiles p, ini
     where p.criado_em >= ini.desde)                           as cadastros_novos_no_app;

-- 2) FREQUÊNCIA POR TURMA
with ini as (select coalesce(max(encerrado_em), '2000-01-01'::timestamptz) as desde from public.semestres),
pres as (
  select distinct c.user_id, (c.criado_em at time zone 'America/Sao_Paulo')::date as dia
  from public.checkins c, ini where c.criado_em >= ini.desde
)
select pt.turma,
       count(distinct pt.user_id)                                   as alunos_na_turma,
       count(distinct pr.user_id)                                   as alunos_ativos,
       round(100.0 * count(distinct pr.user_id) / nullif(count(distinct pt.user_id),0)) as pct_ativos,
       count(pr.dia)                                                as presencas,
       round(count(pr.dia)::numeric / nullif(count(distinct pt.user_id),0), 1) as presencas_por_aluno,
       count(distinct pt.user_id) filter (where pt.papel_danca = 'Condutor(a)')  as condutores,
       count(distinct pt.user_id) filter (where pt.papel_danca = 'Conduzido(a)') as conduzidos
from public.profile_turmas pt
left join pres pr on pr.user_id = pt.user_id
group by pt.turma
order by presencas desc;

-- 3) EVOLUÇÃO SEMANAL (bom para gráfico de linha)
with ini as (select coalesce(max(encerrado_em), '2000-01-01'::timestamptz) as desde from public.semestres),
pres as (
  select distinct c.user_id, (c.criado_em at time zone 'America/Sao_Paulo')::date as dia
  from public.checkins c, ini where c.criado_em >= ini.desde
)
select date_trunc('week', dia)::date as semana,
       count(*)                      as presencas,
       count(distinct user_id)       as pessoas_distintas,
       count(distinct dia)           as dias_de_aula
from pres group by 1 order by 1;

-- 4) DIA DA SEMANA MAIS CHEIO
with ini as (select coalesce(max(encerrado_em), '2000-01-01'::timestamptz) as desde from public.semestres),
pres as (
  select distinct c.user_id, (c.criado_em at time zone 'America/Sao_Paulo')::date as dia
  from public.checkins c, ini where c.criado_em >= ini.desde
)
select to_char(dia, 'TMDay') as dia_semana, extract(isodow from dia) as ordem,
       count(*) as presencas, count(distinct dia) as aulas,
       round(count(*)::numeric / count(distinct dia), 1) as media_por_aula
from pres group by 1, 2 order by 2;

-- 5) DISTRIBUIÇÃO DE ASSIDUIDADE (quantos vieram 1x, 2-4x, 5-9x, 10+)
with ini as (select coalesce(max(encerrado_em), '2000-01-01'::timestamptz) as desde from public.semestres),
pres as (
  select c.user_id, count(distinct (c.criado_em at time zone 'America/Sao_Paulo')::date) as n
  from public.checkins c, ini where c.criado_em >= ini.desde group by 1
)
select case when n = 1 then '1 vez' when n <= 4 then '2 a 4' when n <= 9 then '5 a 9' else '10 ou mais' end as faixa,
       count(*) as alunos
from pres group by 1 order by min(n);

-- 6) TOP 15 MAIS ASSÍDUOS (para reconhecimento)
with ini as (select coalesce(max(encerrado_em), '2000-01-01'::timestamptz) as desde from public.semestres)
select p.nome, count(distinct (c.criado_em at time zone 'America/Sao_Paulo')::date) as presencas
from public.checkins c join public.profiles p on p.id = c.user_id, ini
where c.criado_em >= ini.desde
group by p.nome order by presencas desc limit 15;

-- 7) EM RISCO DE EVASÃO: vieram 3+ vezes mas sumiram há 3+ semanas
with ini as (select coalesce(max(encerrado_em), '2000-01-01'::timestamptz) as desde from public.semestres),
pres as (
  select c.user_id,
         count(distinct (c.criado_em at time zone 'America/Sao_Paulo')::date) as n,
         max(c.criado_em)::date as ultima
  from public.checkins c, ini where c.criado_em >= ini.desde group by 1
)
select p.nome, pr.n as presencas, pr.ultima as ultima_presenca,
       current_date - pr.ultima as dias_sumido
from pres pr join public.profiles p on p.id = pr.user_id
where pr.n >= 3 and pr.ultima < current_date - 21
order by pr.n desc;

-- 8) MATRICULADOS QUE NUNCA VIERAM neste semestre
with ini as (select coalesce(max(encerrado_em), '2000-01-01'::timestamptz) as desde from public.semestres)
select p.nome, string_agg(pt.turma, ', ') as turmas
from public.profile_turmas pt
join public.profiles p on p.id = pt.user_id
join public.roles r on r.user_id = p.id and r.papel = 'aluno'
where not exists (
  select 1 from public.checkins c, ini
  where c.user_id = pt.user_id and c.criado_em >= ini.desde)
group by p.nome order by p.nome;

-- 9) ENGAJAMENTO SOCIAL NO APP (reações, comentários, duplas)
with ini as (select coalesce(max(encerrado_em), '2000-01-01'::timestamptz) as desde from public.semestres)
select
  (select count(*) from public.reactions r, ini where r.criado_em >= ini.desde) as reacoes,
  (select count(*) from public.comments  m, ini where m.criado_em >= ini.desde) as comentarios,
  (select count(*) from public.duplas d, ini where d.criado_em >= ini.desde and d.confirmada) as duplas_confirmadas,
  (select count(distinct user_id) from public.challenge_members cm, ini
     where cm.entrou_em >= ini.desde) as pessoas_em_desafios;
