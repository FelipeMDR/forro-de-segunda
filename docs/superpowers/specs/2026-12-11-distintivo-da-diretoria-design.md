# Distintivo da diretoria — design

## Por quê

Premiar quem fez parte da equipe no semestre. O distintivo de cargo de
hoje é calculado dos cargos atuais e some quando a organização troca a
equipe; nada guarda que a pessoa serviu naquele semestre. Precisa estar
no ar antes do encerramento de 2026-12-12.

## Regra (decidida pelo usuário)

- **Quem ganha:** quem tem qualquer cargo em `profile_cargos` no momento
  do "Encerrar semestre", **menos DJ**. Entram presidência, vice,
  diretores, membros de área, professores e monitores.
- **Um por pessoa por semestre**, não um por cargo.
- **Título:** `Diretoria 2026.2` (ano.número do semestre). O cargo não vai
  no título.
- **Descrição:** os cargos da pessoa naquele semestre, sem DJ, separados
  por ` · ` (ex.: `Professor(a) · Membro de Recursos`).
- **Sem retroativo:** semestres anteriores não têm cargos guardados.
- **Os cargos continuam:** o encerramento só premia; não remove cargo de
  ninguém (`profile_cargos` fica intacto). A troca de equipe continua
  sendo feita à mão no painel. Um teste garante isso.

## Abordagens

1. **Foto dos cargos no encerramento (escolhida).** Igual à 049: uma
   função copia `profile_cargos` para uma tabela permanente antes do
   carimbo do semestre. Guarda **todos** os cargos, inclusive DJ; o app
   é quem tira o DJ na hora de mostrar. Assim, se a regra mudar depois
   (ex.: premiar DJ também), os dados do semestre já estão lá.
2. **Filtrar o DJ no SQL.** Mais simples na tela, mas perde o registro
   de quem foi DJ. Descartada.
3. **Distintivo personalizado concedido à mão.** Depende de alguém
   lembrar a cada semestre. Descartada.

## Banco — migração 050

- Tabela `equipe_semestres`: `user_id` (→ profiles, cascade), `cargo`
  text, `inicio` timestamptz nulo, `fim` timestamptz default now().
- RLS: todo logado lê; ninguém escreve direto.
- Função `guardar_equipe_do_semestre()`: só organizador; `inicio` =
  último `semestres.encerrado_em`; se já existe linha com esse `inicio`,
  devolve 0 (não duplica numa nova tentativa); senão copia
  `profile_cargos` inteiro. Devolve quantas linhas gravou.

## App

- `encerrarSemestre` (real e demo) chama a função junto da 049, antes de
  apagar as matrículas e antes do carimbo. Sem a migração, segue sem
  gravar (mesmo tratamento das outras).
- `api.equipeDe(userId)` devolve os cargos guardados; sem a tabela, `[]`.
- `computeBadges` agrupa por semestre (`inicio`, `fim`), tira o DJ (mesma
  regra de `emojiCargo`: a palavra "dj" no nome) e, se sobrar cargo,
  mostra:
  - emoji 🏛️ (escolha minha: um só para todos, porque o título não
    diferencia cargo)
  - título `Diretoria 2026.2`
  - descrição: os cargos, na ordem de `pesoCargo`
  - tipo `Diretoria · 2º semestre de 2026`
  - `congelado: true`; id `diretoria-<inicio ?? 'inicio'>`
- Fica logo depois dos cargos atuais na grade.
- `conferir-migracoes.sql` ganha a 050.

## Fora do escopo

- Premiar DJ, critério de tempo no cargo, editar ou revogar.
