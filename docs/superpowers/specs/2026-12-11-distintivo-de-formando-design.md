# Distintivo de formando — design

## Por quê

Ao encerrar o semestre, as matrículas são apagadas e o distintivo de
turma (🕺/💃/🎓 "Condutor(a) Avançado") some do perfil. Quem cursou a
turma não fica com nenhum registro disso. O distintivo de formando
guarda, para sempre, que a pessoa concluiu aquela turma naquela função.
Precisa estar no ar antes do encerramento de 2026-12-12.

## Regra

- **Quem ganha:** todo mundo matriculado (`profile_turmas`) no momento
  do "Encerrar semestre". Sem critério de presença.
- **Um por turma:** quem está em duas turmas ganha dois.
- **Professores não entram:** ficam em `turma_professores`, outra tabela.
- **Sem retroativo:** semestres já encerrados não têm matrícula guardada.

## Abordagens

1. **Foto no banco no encerramento (escolhida).** É o mesmo jeito da caça
   (041) e dos níveis da trilha (040): uma função `security definer`
   copia `profile_turmas` para uma tabela permanente antes de as
   matrículas serem apagadas. A regra é trivial (copiar linhas), então
   pode ficar em SQL, sem cálculo no app.
2. **Distintivo personalizado concedido em massa.** Reaproveitaria
   `distintivos_concedidos`, mas é um distintivo por turma e função por
   semestre, criado no catálogo a cada encerramento. Polui o catálogo do
   painel e mistura com os concedidos à mão. Descartada.
3. **Derivar dos check-ins.** Não há registro de matrícula no passado.
   Descartada.

## Banco — migração 049

- Tabela `formaturas`: `user_id` (→ profiles, cascade), `turma` text,
  `papel_danca` text nulo, `inicio` timestamptz nulo (encerramento
  anterior), `fim` timestamptz default now(). Chave única
  `(user_id, turma, inicio)`.
- RLS: todo usuário logado lê (aparece no perfil dos outros); ninguém
  escreve direto.
- Função `guardar_formandos_do_semestre()`: só organizador; `inicio` =
  último `semestres.encerrado_em` (nulo se nunca encerrou); insere uma
  linha por matrícula com `on conflict do nothing`, para que uma nova
  tentativa depois de falha não duplique. Devolve quantas linhas gravou.

## App

- `encerrarSemestre` (real e demo) chama a função logo depois de
  `guardar_niveis_do_semestre`, antes de apagar as matrículas. Sem a
  migração (função não existe), segue sem gravar, como as outras.
- `api.formaturasDe(userId)`; sem a tabela, devolve `[]`.
- `computeBadges` recebe `formaturas` e mostra, logo depois dos
  distintivos de turma, um por linha, mais recente primeiro:
  - emoji 🎓
  - título `Formando(a) · Avançado` (o nome da turma)
  - descrição `Condutor(a) na turma Avançado` (sem função:
    `Turma Avançado`)
  - tipo `Formatura · 2º semestre de 2026` (via `rotuloDoPeriodo`)
  - `congelado: true`; id `formatura-<inicio>-<turma>`
- Entra nos destaques do perfil como qualquer outro distintivo.

## Fora do escopo

- Critério de presença, cerimônia, revogar ou editar formaturas.

## Deixado para quem constrói

- Texto da regra exibida no detalhe do distintivo.
- Ordem exata dentro da grade quando há caça congelada do mesmo semestre.
