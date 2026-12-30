import { describe, expect, it } from 'vitest'
import {
  favoritosDoSemestreAtual,
  favoritosPorSemestre,
  periodoDe,
  podeMudarFavorito,
} from '../../src/lib/favoritos'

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

describe('podeMudarFavorito', () => {
  const foto = (criado_em: string, favorito: boolean) => ({ criado_em, favorito })

  it('tirar dos favoritos, só com o semestre da foto em andamento', () => {
    expect(podeMudarFavorito(foto('2027-01-05T22:00:00.000Z', true), encerramentos)).toBe(true)
    expect(podeMudarFavorito(foto('2026-09-07T22:00:00.000Z', true), encerramentos)).toBe(false)
    expect(podeMudarFavorito(foto('2026-03-02T22:00:00.000Z', true), encerramentos)).toBe(false)
  })

  it('guardar pode sempre, mesmo foto antiga', () => {
    expect(podeMudarFavorito(foto('2027-01-05T22:00:00.000Z', false), encerramentos)).toBe(true)
    expect(podeMudarFavorito(foto('2026-03-02T22:00:00.000Z', false), encerramentos)).toBe(true)
    expect(podeMudarFavorito(foto('2026-03-02T22:00:00.000Z', false), null)).toBe(true)
  })

  it('foto no instante do encerramento já é do semestre encerrado', () => {
    expect(podeMudarFavorito(foto('2026-12-11T22:00:00.000Z', true), encerramentos)).toBe(false)
  })

  it('sem encerramento nenhum, toda favorita pode sair', () => {
    expect(podeMudarFavorito(foto('2026-09-07T22:00:00.000Z', true), [])).toBe(true)
  })

  it('enquanto não sabe dos encerramentos, não deixa tirar', () => {
    expect(podeMudarFavorito(foto('2027-01-05T22:00:00.000Z', true), null)).toBe(false)
  })
})

describe('favoritosPorSemestre', () => {
  const resumo = (datas: string[], enc: string[]) =>
    favoritosPorSemestre(
      datas.map((criado_em) => ({ criado_em })),
      enc,
    ).map((g) => [g.rotulo, g.fotos.length])

  it('separa pelo semestre em que a foto foi tirada, na ordem recebida', () => {
    expect(
      resumo(
        [
          '2027-03-08T22:00:00.000Z',
          '2026-11-30T22:00:00.000Z',
          '2026-09-07T22:00:00.000Z',
          '2026-04-06T22:00:00.000Z',
        ],
        encerramentos,
      ),
    ).toEqual([
      ['1º semestre de 2027', 1],
      ['2º semestre de 2026', 2],
      ['1º semestre de 2026', 1],
    ])
  })

  it('férias e o semestre seguinte têm o mesmo nome: um grupo só', () => {
    expect(
      resumo(
        ['2027-03-08T22:00:00.000Z', '2027-01-12T22:00:00.000Z'],
        [...encerramentos, '2027-02-10T22:00:00.000Z'],
      ),
    ).toEqual([['1º semestre de 2027', 2]])
  })

  it('sem encerramento nenhum, vale a metade do ano da foto', () => {
    expect(resumo(['2026-11-30T22:00:00.000Z', '2026-04-06T22:00:00.000Z'], [])).toEqual([
      ['2º semestre de 2026', 1],
      ['1º semestre de 2026', 1],
    ])
  })

  it('sem favoritos, sem grupos', () => {
    expect(resumo([], encerramentos)).toEqual([])
  })
})
