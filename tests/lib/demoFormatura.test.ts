import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Formaturas no demo (migração 049): o "Encerrar semestre" guarda cada
 * matrícula antes de zerar as turmas, e o perfil lê de `formaturasDe`.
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

type PerfilDemo = {
  id: string
  telefone: string | null
  turmas: Array<{ turma: string; papel_danca: string | null }>
  turmas_ensino: string[]
}

describe('DemoApi — formaturas', () => {
  beforeEach(() => {
    instalarLocalStorage()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-12T01:00:00.000Z'))
  })
  afterEach(() => vi.useRealTimers())

  /** Como a organizadora (Ana); só Maria e João com turma ou aula. */
  async function novaApi() {
    const { DemoApi } = await import('../../src/lib/demoApi')
    const api = new DemoApi()
    const banco = api as unknown as {
      db: { profiles: PerfilDemo[]; semestres?: string[] }
    }
    await api.signInTelefone('11 98888-0003', 'forro123')
    for (const p of banco.db.profiles) {
      p.turmas = []
      p.turmas_ensino = []
    }
    banco.db.semestres = []
    const maria = banco.db.profiles.find((p) => p.telefone === '11 98888-0001')!
    const joao = banco.db.profiles.find((p) => p.telefone === '11 98888-0002')!
    return { api, banco, maria, joao }
  }

  it('encerrarSemestre guarda uma formatura por matrícula', async () => {
    const { api, maria } = await novaApi()
    maria.turmas = [
      { turma: 'Intermediário', papel_danca: 'Conduzido(a)' },
      { turma: 'Avançado', papel_danca: null },
    ]
    await api.encerrarSemestre()
    expect(maria.turmas).toEqual([])
    const lista = await api.formaturasDe(maria.id)
    expect(lista).toHaveLength(2)
    expect(lista).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ turma: 'Intermediário', papel_danca: 'Conduzido(a)', inicio: null }),
        expect.objectContaining({ turma: 'Avançado', papel_danca: null, inicio: null }),
      ]),
    )
    expect(lista[0].fim).toBe('2026-12-12T01:00:00.000Z')
  })

  it('quem só dá aula não vira formando', async () => {
    const { api, joao } = await novaApi()
    joao.turmas_ensino = ['Avançado']
    await api.encerrarSemestre()
    expect(await api.formaturasDe(joao.id)).toEqual([])
  })

  it('segundo semestre usa o encerramento anterior como início e vem primeiro', async () => {
    const { api, maria } = await novaApi()
    maria.turmas = [{ turma: 'Intermediário', papel_danca: 'Conduzido(a)' }]
    await api.encerrarSemestre()
    vi.setSystemTime(new Date('2027-06-30T01:00:00.000Z'))
    maria.turmas = [{ turma: 'Avançado', papel_danca: 'Conduzido(a)' }]
    await api.encerrarSemestre()
    const lista = await api.formaturasDe(maria.id)
    expect(lista.map((f) => f.turma)).toEqual(['Avançado', 'Intermediário'])
    expect(lista[0].inicio).toBe('2026-12-12T01:00:00.000Z')
  })

  it('encerrar de novo depois de uma falha não duplica nem substitui', async () => {
    const { api, banco, maria } = await novaApi()
    maria.turmas = [{ turma: 'Intermediário', papel_danca: 'Conduzido(a)' }]
    await api.encerrarSemestre()
    // "Falhou" antes do carimbo do semestre: a nova tentativa tem o
    // mesmo início e já encontra a turma de outro jeito.
    banco.db.semestres = []
    maria.turmas = [{ turma: 'Avançado', papel_danca: 'Condutor(a)' }]
    await api.encerrarSemestre()
    const lista = await api.formaturasDe(maria.id)
    expect(lista).toHaveLength(1)
    expect(lista[0]).toMatchObject({ turma: 'Intermediário', papel_danca: 'Conduzido(a)' })
  })
})
