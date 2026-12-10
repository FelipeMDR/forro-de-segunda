import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rankingEscondido } from '../../src/lib/ranking'

function instalarLocalStorage() {
  const dados = new Map<string, string>()
  globalThis.localStorage = {
    getItem: (k: string) => dados.get(k) ?? null,
    setItem: (k: string, v: string) => void dados.set(k, String(v)),
    removeItem: (k: string) => void dados.delete(k),
    clear: () => dados.clear(),
    key: (i: number) => [...dados.keys()][i] ?? null,
    get length() {
      return dados.size
    },
  } as Storage
}

describe('rankingEscondido', () => {
  it('esconde do aluno quando o ranking está oculto', () => {
    expect(rankingEscondido({ ranking_oculto: true }, 'aluno')).toBe(true)
    expect(rankingEscondido({ ranking_oculto: true }, null)).toBe(true)
  })

  it('a organização sempre vê', () => {
    expect(rankingEscondido({ ranking_oculto: true }, 'organizador')).toBe(false)
  })

  it('ranking visível aparece para todo mundo', () => {
    expect(rankingEscondido({ ranking_oculto: false }, 'aluno')).toBe(false)
  })
})

describe('DemoApi — ranking oculto', () => {
  beforeEach(() => {
    instalarLocalStorage()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T12:00:00'))
  })
  afterEach(() => vi.useRealTimers())

  async function montar() {
    const { DemoApi } = await import('../../src/lib/demoApi')
    const api = new DemoApi()
    await api.signInTelefone('11 98888-0003', 'forro123') // Ana, organizadora
    const id = await api.saveChallenge({
      titulo: 'Espaço Livre 2026.2',
      descricao: '',
      data_inicio: '2026-12-01',
      data_fim: '2026-12-31',
      janelas: [{ dia_semana: 1, hora_inicio: '18:00', hora_fim: '22:00' }],
      local: null,
      entrada_restrita: false,
      modalidades: ['checkin'],
      ingresso: null,
    })
    return { api, id }
  }

  it('desafio novo nasce com o ranking visível', async () => {
    const { api, id } = await montar()
    expect((await api.getChallenge(id))!.ranking_oculto).toBe(false)
  })

  it('esconde e mostra de novo', async () => {
    const { api, id } = await montar()
    await api.definirRankingOculto(id, true)
    expect((await api.getChallenge(id))!.ranking_oculto).toBe(true)
    await api.definirRankingOculto(id, false)
    expect((await api.getChallenge(id))!.ranking_oculto).toBe(false)
  })

  it('encerrar o semestre revela todos os rankings escondidos', async () => {
    const { api, id } = await montar()
    await api.definirRankingOculto(id, true)
    await api.encerrarSemestre()
    const todos = await api.listChallenges()
    expect(todos.every((c) => c.ranking_oculto === false)).toBe(true)
    expect((await api.getChallenge(id))!.ranking_oculto).toBe(false)
  })
})
