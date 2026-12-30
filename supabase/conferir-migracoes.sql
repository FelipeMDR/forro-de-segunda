-- ============================================================
-- Quais migrações já estão no banco?
--
-- Cole no SQL Editor e rode. Cada linha procura algo que só existe
-- depois daquela migração — coluna, tabela ou função. Não altera nada.
--
-- Serve para quando bate a dúvida de "será que rodei essa?": o app não
-- guarda registro do que foi aplicado, e uma migração faltando aparece
-- para o aluno como erro de "schema cache", que não explica nada.
-- ============================================================

select migracao, case when aplicada then '✅ ok' else '❌ FALTA RODAR' end as situacao
from (values
  (
    '012 — cancelar aula suspende o desafio',
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'feriados'
        and column_name = 'suspende_desafios'
    )
  ),
  (
    '013 — e-mail na conta e "esqueci minha senha"',
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'profiles'
        and column_name = 'email'
    )
    and exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'sincroniza_email'
    )
  ),
  (
    '014 — veredito de local antes de entrar no desafio',
    -- O sinal aqui é uma AUSÊNCIA: a versão nova deixou de cruzar com
    -- challenge_members, porque o veredito é sobre o lugar, não sobre
    -- quem já era membro.
    exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'registrar_checkin'
        and pg_get_functiondef(p.oid) not like '%challenge_members%'
    )
  ),
  (
    '015 — "eu vou hoje" na agenda',
    to_regclass('public.confirmacoes_presenca') is not null
  ),
  (
    '016 — marcar dupla',
    to_regclass('public.duplas') is not null
  ),
  (
    '017 — histórico de semestres (retrospectiva)',
    to_regclass('public.semestres') is not null
  ),
  (
    '018 — noite de forró (virada às 5h + fuso de Itajubá)',
    exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'noite_do_checkin'
    )
  ),
  (
    '019 — consentimento LGPD no cadastro',
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'profiles'
        and column_name = 'termos_aceitos_em'
    )
    and exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'aceitar_termos'
    )
  ),
  (
    '020 — abertura antecipada (oposto do feriado)',
    to_regclass('public.aberturas_antecipadas') is not null
  ),
  (
    '021 — telefone: achar pelos últimos 8 dígitos',
    exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'telefones_batem'
    )
  ),
  (
    '022 — telefone: DDD obrigatório, comparação com/sem 9',
    exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'telefone_ddd'
    )
  ),
  (
    '023 — turmas em que a pessoa dá aula',
    to_regclass('public.turma_professores') is not null
  ),
  (
    '024 — mais de uma disputa no mesmo desafio',
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'challenges'
        and column_name = 'modalidades'
    )
  ),
  (
    '026 — organização revisa as fotos e anula presença',
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'checkins'
        and column_name = 'presenca_anulada'
    )
  ),
  (
    '027 — nome no cadastro (gatilho prefere o que a pessoa digitou)',
    exists (
      select 1 from pg_proc
      where proname = 'handle_new_user'
        and pronamespace = 'public'::regnamespace
        and prosrc like '%nullif(trim(new.raw_user_meta_data ->> ''nome''), '''')%'
    )
  ),
  (
    '028 — tempo real so nas fotos (reactions/comments fora)',
    not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename in ('reactions', 'comments')
    )
  ),
  (
    '029 — pedidos de musica no Espaco Livre (Modo DJ)',
    to_regclass('public.pedidos_musica') is not null
      and exists (select 1 from pg_proc where proname = 'reservar_proximo_pedido')
  ),
  (
    '030 — agendamento consegue chamar o dj-loop',
    exists (select 1 from pg_proc where proname = 'dj_loop_autorizado')
  ),
  (
    '031 — tempo real na sessao do DJ e loop a cada 15 s',
    exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename = 'dj_sessoes'
    )
  ),
  (
    '033 — cargo de DJ com teto de 5',
    exists (select 1 from pg_proc where proname = 'conceder_cargo_dj')
  ),
  (
    '034 — Modo DJ fecha os pedidos sozinho',
    exists (select 1 from pg_proc where proname = 'programar_fechamento_dj')
  ),
  (
    '037 — cancelar só o Espaço Livre, mantendo as aulas',
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'feriados'
        and column_name = 'cancela_aulas'
    )
  ),
  (
    '041 — caça aos professores',
    exists (select 1 from pg_proc where proname = 'guardar_caca_do_semestre')
  ),
  (
    '043 — desafio de ingresso',
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'challenges'
        and column_name = 'evento_data'
    )
  ),
  (
    -- Migração só de dados: "aplicada" = nenhum convite com valor
    -- original de DDD + linha guardado com outra chave
    '044 — convites com o DDD certo',
    not exists (
      select 1 from public.challenge_convidados v
      where v.telefone_exibicao is not null
        and public.telefone_ddd(v.telefone_exibicao) is not null
        and length(public.telefone_linha(v.telefone_exibicao)) = 8
        and v.telefone <> public.telefone_ddd(v.telefone_exibicao)
                          || public.telefone_linha(v.telefone_exibicao)
    )
  ),
  (
    '045 — resumo da sincronização com repetidos',
    exists (
      select 1 from pg_proc
      where proname = 'sincronizar_planilha_ingresso'
        and prosrc like '%linhas_planilha%'
    )
  ),
  (
    '046 — métricas do card de divulgação',
    exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = 'divulgacao_eventos'
    )
  ),
  (
    '047 — desafio de ingresso sem evolução',
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'challenges'
        and column_name = 'ingresso_evolui'
    )
  ),
  (
    '048 — ranking oculto até a cerimônia',
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'challenges'
        and column_name = 'ranking_oculto'
    )
  ),
  (
    -- Sem ela o "Encerrar semestre" fecha sem guardar ninguém: as
    -- matrículas são apagadas e não há como refazer. Confira ANTES.
    '049 — formaturas (distintivo de formando)',
    to_regprocedure('public.guardar_formandos_do_semestre()') is not null
      and to_regclass('public.formaturas') is not null
  ),
  (
    -- Idem: sem ela o encerramento fecha sem guardar a equipe
    '050 — equipe do semestre (distintivo da diretoria)',
    to_regprocedure('public.guardar_equipe_do_semestre()') is not null
      and to_regclass('public.equipe_semestres') is not null
  ),
  (
    '052 — planejamento do semestre',
    to_regclass('public.planejamentos') is not null
      and to_regclass('public.planejamento_itens') is not null
  ),
  (
    '053 — dia do nivelamento',
    to_regclass('public.nivelamentos') is not null
      and to_regprocedure('public.nivelamentos_ver()') is not null
  )
) as t(migracao, aplicada)
order by migracao;
