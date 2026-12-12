import { describe, expect, it } from 'vitest'
import { favoritosDoSemestreAtual, periodoDe } from '../../src/lib/favoritos'

const encerramentos = ['2026-07-10T22:00:00.000Z', '2026-12-11T22:00:00.000Z']

describe('periodoDe', () => {
  it('conta os encerramentos anteriores à foto', () => {
    expect(periodoDe('2026-03-02T22:00:00.000Z', encerramentos)).toBe(0)
    expect(periodoDe('2026-09-07T22:00:00.000Z', encerramentos)).toBe(1)
    expect(periodoDe('2027-01-12T22:00:00.000Z', encerramentos)).toBe(2)
  })

  it('foto no instante do encerramento fica no período que ele fechou', () => {
    expect(periodoDe('2026-07-10T22:00:00.000Z', encerramentos)).toBe(0)
  })

  it('sem encerramento nenhum, tudo é um período só', () => {
    expect(periodoDe('2026-09-07T22:00:00.000Z', [])).toBe(0)
  })
})

describe('favoritosDoSemestreAtual', () => {
  it('conta só o que veio depois do último encerramento', () => {
    const favoritos = [
      { criado_em: '2026-09-07T22:00:00.000Z' },
      { criado_em: '2026-12-14T22:00:00.000Z' },
      { criado_em: '2027-01-05T22:00:00.000Z' },
    ]
    expect(favoritosDoSemestreAtual(favoritos, encerramentos)).toBe(2)
  })
})
