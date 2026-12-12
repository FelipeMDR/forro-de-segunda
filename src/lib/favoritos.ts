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
