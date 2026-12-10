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
