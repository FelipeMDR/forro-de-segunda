import { describe, expect, it } from 'vitest'
import { retrospectivaAberta } from '../../src/lib/retrospectiva'

const encerrou = new Date('2026-12-11T23:30:00').toISOString()

describe('retrospectivaAberta', () => {
  it('fechada sem nenhum encerramento', () => {
    expect(retrospectivaAberta([], { data_inicio: '2026-09-07' })).toBe(false)
  })

  it('continua aberta dias depois do encerramento, com o desafio do semestre que acabou', () => {
    const depois = new Date('2026-12-20T10:00:00')
    expect(retrospectivaAberta([encerrou], { data_inicio: '2026-09-07' }, depois)).toBe(true)
  })

  it('fecha quando o desafio do semestre novo começa depois do encerramento', () => {
    expect(retrospectivaAberta([encerrou], { data_inicio: '2027-03-02' })).toBe(false)
  })

  it('sem desafio do semestre, vale por um tempo depois do encerramento', () => {
    expect(retrospectivaAberta([encerrou], null, new Date('2026-12-13T10:00:00'))).toBe(true)
    expect(retrospectivaAberta([encerrou], null, new Date('2027-03-01T10:00:00'))).toBe(false)
  })
})
