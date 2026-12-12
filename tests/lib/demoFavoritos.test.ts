import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Favoritos no demo (migração 051): 12 por semestre, contados pela data
 * da foto — o mesmo que `favoritar_checkin` faz no Supabase.
 */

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

type CheckinDemo = {
  id: string
  user_id: string
  foto_url: string
  legenda: string | null
  criado_em: string
  favorito?: boolean
}
type Banco = { db: { checkins: CheckinDemo[]; semestres?: string[]; profiles: { id: string; telefone: string | null }[] } }

describe('DemoApi — favoritos por semestre', () => {
  beforeEach(() => {
    instalarLocalStorage()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-20T01:00:00.000Z'))
  })
  afterEach(() => vi.useRealTimers())

  async function novaApi() {
    const { DemoApi } = await import('../../src/lib/demoApi')
    const api = new DemoApi()
    const banco = api as unknown as Banco
    await api.signInTelefone('11 98888-0003', 'forro123')
    const eu = banco.db.profiles.find((p) => p.telefone === '11 98888-0003')!.id
    banco.db.checkins = []
    banco.db.semestres = ['2026-12-11T22:00:00.000Z']
    let n = 0
    const foto = (criado_em: string, favorito = false) => {
      const id = `foto-${++n}`
      banco.db.checkins.push({ id, user_id: eu, foto_url: '', legenda: null, criado_em, favorito })
      return id
    }
    // 12 guardadas no 2º semestre de 2026
    for (let i = 1; i <= 12; i++) foto(`2026-09-${String(i).padStart(2, '0')}T23:00:00.000Z`, true)
    return { api, foto }
  }

  it('barra o 13º do mesmo semestre', async () => {
    const { api, foto } = await novaApi()
    const id = foto('2026-10-05T23:00:00.000Z')
    await expect(api.setFavorito(id, true)).rejects.toThrow(/12 fotos deste semestre/)
  })

  it('o semestre novo tem vagas próprias', async () => {
    const { api, foto } = await novaApi()
    const id = foto('2027-01-12T23:00:00.000Z')
    await api.setFavorito(id, true)
    expect((await api.favoritosDe((await api.getSessionUserId())!)).length).toBe(13)
  })
})
