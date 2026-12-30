/**
 * Período de favoritos de um instante: quantos "Encerrar semestre"
 * aconteceram ANTES dele. Fotos com o mesmo número são do mesmo
 * semestre (ou da mesma turma de férias, se ela foi encerrada no app),
 * e cada período tem seu próprio teto de LIMITE_FAVORITOS. Uma foto do
 * instante exato de um encerramento conta no período que ele fechou.
 *
 * Mesma regra de `favoritar_checkin` (migração 051) — mudou aqui, mude lá.
 */
export function periodoDe(instanteISO: string, encerramentos: string[]): number {
  const t = new Date(instanteISO).getTime()
  return encerramentos.filter((e) => new Date(e).getTime() < t).length
}

/** Quantos dos favoritos são do semestre em andamento (depois do último encerramento). */
export function favoritosDoSemestreAtual(
  favoritos: { criado_em: string }[],
  encerramentos: string[],
): number {
  const atual = encerramentos.length
  return favoritos.filter((f) => periodoDe(f.criado_em, encerramentos) === atual).length
}

/** Se a foto é de um semestre já encerrado. `null` = ainda carregando: não se sabe. */
export function deSemestreEncerrado(
  criadoEm: string,
  encerramentos: string[] | null,
): boolean | null {
  return encerramentos && periodoDe(criadoEm, encerramentos) < encerramentos.length
}

/**
 * Se o botão de favoritar aparece na foto. Guardar pode sempre; TIRAR
 * dos favoritos, só com o semestre da foto em andamento: depois dele, um
 * toque sem querer a deixaria para a limpeza dos 4 meses, que apaga de
 * vez. Quem não quer mais a foto exclui a publicação, que pede
 * confirmação.
 *
 * Com os encerramentos ainda carregando (`null`), na dúvida não deixa tirar.
 */
export function podeMudarFavorito(
  foto: { criado_em: string; favorito: boolean },
  encerramentos: string[] | null,
): boolean {
  return !foto.favorito || deSemestreEncerrado(foto.criado_em, encerramentos) === false
}
