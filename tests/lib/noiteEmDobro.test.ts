import { describe, expect, it } from 'vitest'
import { datasEmDobro, pontosDePresenca } from '../../src/lib/dates'
import { pontosDeParcerias } from '../../src/lib/forrodex'

const REP = '2026-12-05'
const emDobro = new Set([REP])

describe('noite extra vale em dobro', () => {
  it('datasEmDobro são as datas das noites extras', () => {
    expect(
      datasEmDobro({
        noites_extras: [{ data: REP, hora_inicio: '18:00', hora_fim: '04:00' }],
      }),
    ).toEqual(new Set([REP]))
    expect(datasEmDobro({ noites_extras: [] }).size).toBe(0)
  })

  it('presença: a noite extra vale 2, as outras 1', () => {
    expect(pontosDePresenca(new Set(['2026-12-01', REP]), emDobro)).toBe(3)
    expect(pontosDePresenca(new Set(['2026-12-01']), emDobro)).toBe(1)
    expect(pontosDePresenca(new Set([REP]), new Set())).toBe(1)
  })

  it('parcerias: só a noite extra juntos = 2 noites, ainda Primeira dança', () => {
    const rows = [{ de_user: 'a', para_user: 'b', data: REP }]
    const validas = new Map([['a', new Set([REP])]])
    expect(pontosDeParcerias(rows, validas, emDobro).get('a')).toBe(1)
  })

  it('parcerias: noite extra + 1 noite comum = 3 noites, vira Parceria', () => {
    const rows = [
      { de_user: 'a', para_user: 'b', data: REP },
      { de_user: 'a', para_user: 'b', data: '2026-12-01' },
    ]
    const validas = new Map([['a', new Set([REP, '2026-12-01'])]])
    expect(pontosDeParcerias(rows, validas, emDobro).get('a')).toBe(2)
    // Sem o dobro seriam 2 noites: Primeira dança
    expect(pontosDeParcerias(rows, validas).get('a')).toBe(1)
  })

  it('parcerias: dupla na noite extra sem check-in válido não conta', () => {
    const rows = [{ de_user: 'a', para_user: 'b', data: REP }]
    const validas = new Map([['a', new Set<string>()]])
    expect(pontosDeParcerias(rows, validas, emDobro).get('a') ?? 0).toBe(0)
  })
})
