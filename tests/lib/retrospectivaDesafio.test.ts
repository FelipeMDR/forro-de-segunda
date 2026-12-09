import { describe, expect, it } from 'vitest'
import {
  desafioDoSemestre,
  naNoiteDoDesafio,
  periodoDoDesafio,
} from '../../src/lib/retrospectiva'
import type { Challenge } from '../../src/lib/types'

const desafio = (over: Partial<Challenge> = {}): Challenge => ({
  id: 'el-2026-2',
  titulo: 'Espaço Livre 2026.2',
  descricao: null,
  data_inicio: '2026-09-07',
  data_fim: '2026-12-10',
  janelas: [],
  local: null,
  entrada_restrita: false,
  modalidades: ['checkin', 'duplas'],
  forrodex: true,
  criado_por: null,
  participantes: 133,
  sou_membro: true,
  ...over,
})

// Instante no fuso local, como o celular grava
const as = (iso: string) => new Date(iso).toISOString()

describe('desafioDoSemestre', () => {
  it('é o desafio com a Forródex ligada', () => {
    const rep = desafio({ id: 'rep', titulo: 'Forró na Rep', forrodex: false })
    expect(desafioDoSemestre([rep, desafio()])?.id).toBe('el-2026-2')
  })

  it('sem desafio com a Forródex, não há desafio do semestre', () => {
    expect(desafioDoSemestre([desafio({ forrodex: false })])).toBeNull()
  })
})

describe('naNoiteDoDesafio', () => {
  const d = desafio()

  it('a primeira e a última noite do desafio entram', () => {
    expect(naNoiteDoDesafio(as('2026-09-07T22:00:00'), d)).toBe(true)
    expect(naNoiteDoDesafio(as('2026-12-10T23:30:00'), d)).toBe(true)
  })

  it('a madrugada da última noite ainda é a última noite', () => {
    expect(naNoiteDoDesafio(as('2026-12-11T01:30:00'), d)).toBe(true)
  })

  it('antes do início e depois do fim ficam de fora', () => {
    expect(naNoiteDoDesafio(as('2026-09-06T22:00:00'), d)).toBe(false)
    // madrugada do dia 7 é a noite do dia 6
    expect(naNoiteDoDesafio(as('2026-09-07T02:00:00'), d)).toBe(false)
    expect(naNoiteDoDesafio(as('2026-12-11T21:30:00'), d)).toBe(false)
  })
})

describe('periodoDoDesafio', () => {
  it('começa na primeira noite e rotula pelo início do desafio', () => {
    const p = periodoDoDesafio(desafio())
    expect(new Date(p.desde).getTime()).toBe(new Date('2026-09-07T05:00:00').getTime())
    expect(p.rotulo).toBe('2º semestre de 2026')
  })

  it('desafio que começa em fevereiro é o 1º semestre', () => {
    const p = periodoDoDesafio(desafio({ data_inicio: '2027-02-22', data_fim: '2027-06-30' }))
    expect(p.rotulo).toBe('1º semestre de 2027')
  })
})
