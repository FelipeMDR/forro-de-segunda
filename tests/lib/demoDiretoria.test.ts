import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Equipe do semestre no demo (migração 050): o "Encerrar semestre"
 * guarda os cargos de todo mundo — e NÃO remove cargo de ninguém.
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

type PerfilDemo = { id: string; telefone: string | null; cargos: string[] }

describe('DemoApi — equipe do semestre', () => {
  beforeEach(() => {
    instalarLocalStorage()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-12T01:00:00.000Z'))
  })
  afterEach(() => vi.useRealTimers())

  /** Como a organizadora (Ana); só o João com cargo. */
  async function novaApi() {
    const { DemoApi } = await import('../../src/lib/demoApi')
    const api = new DemoApi()
    const banco = api as unknown as { db: { profiles: PerfilDemo[]; semestres?: string[] } }
    await api.signInTelefone('11 98888-0003', 'forro123')
    for (const p of banco.db.profiles) p.cargos = []
    banco.db.semestres = []
    const joao = banco.db.profiles.find((p) => p.telefone === '11 98888-0002')!
    joao.cargos = ['Professor(a)', 'DJ']
    return { api, banco, joao }
  }

  it('encerrarSemestre guarda os cargos de cada um, inclusive DJ', async () => {
    const { api, joao } = await novaApi()
    await api.encerrarSemestre()
    const lista = await api.equipeDe(joao.id)
    expect(lista.map((c) => c.cargo).sort()).toEqual(['DJ', 'Professor(a)'])
    expect(lista.every((c) => c.inicio === null)).toBe(true)
    expect(lista[0].fim).toBe('2026-12-12T01:00:00.000Z')
  })

  it('encerrarSemestre não remove os cargos', async () => {
    const { api, joao } = await novaApi()
    await api.encerrarSemestre()
    expect(joao.cargos).toEqual(['Professor(a)', 'DJ'])
    expect((await api.getProfile(joao.id))?.cargos).toEqual(['Professor(a)', 'DJ'])
  })

  it('encerrar de novo com o semestre já encerrado não premia ninguém', async () => {
    // Os cargos sobrevivem ao encerramento: um segundo clique copiaria a
    // equipe com o encerramento de agora como início ("Diretoria 2027.1"
    // antes de a pessoa servir nele). Sem matrícula, não há semestre.
    const { api, joao } = await novaApi()
    await api.encerrarSemestre()
    vi.setSystemTime(new Date('2026-12-12T02:00:00.000Z'))
    await api.encerrarSemestre()
    const lista = await api.equipeDe(joao.id)
    expect(lista).toHaveLength(2)
    expect(lista.every((c) => c.inicio === null)).toBe(true)
  })

  it('encerrar de novo no mesmo semestre não duplica', async () => {
    const { api, banco, joao } = await novaApi()
    await api.encerrarSemestre()
    banco.db.semestres = []
    await api.encerrarSemestre()
    expect(await api.equipeDe(joao.id)).toHaveLength(2)
  })
})
