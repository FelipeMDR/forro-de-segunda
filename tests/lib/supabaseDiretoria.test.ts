import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * `encerrarSemestre` no Supabase guardando a equipe do semestre (migração 050),
 * com um cliente falso: a ordem — guardar antes de apagar as matrículas —
 * e o que acontece quando a função falha ou não existe.
 */

// Chamadas ao banco falso, na ordem: [tabela ou rpc, método, ...args]
const log: unknown[][] = []
let erroEquipe: { message: string } | null = null
let linhasEquipe: unknown[] | null = []
let erroLeitura: { message: string } | null = null

const PERFIL = {
  id: 'u1',
  nome: 'Ana',
  avatar_url: null,
  criado_em: '2026-03-01T00:00:00Z',
  turmas: [{ turma: 'Iniciante', papel_danca: 'Conduzido(a)' }],
  cargos: [],
}

/** Consulta encadeável: todo método devolve a mesma consulta; `await` resolve. */
function consulta(tabela: string) {
  const resultado = () => {
    if (tabela === 'equipe_semestres') return { data: linhasEquipe, error: erroLeitura }
    return { data: tabela === 'profiles' ? [PERFIL] : [], error: null }
  }
  const proxy: unknown = new Proxy(
    {},
    {
      get(_alvo, prop) {
        if (prop === 'then') {
          return (ok: (v: unknown) => unknown, erro: (e: unknown) => unknown) =>
            Promise.resolve(resultado()).then(ok, erro)
        }
        return (...args: unknown[]) => {
          log.push([tabela, prop, ...args])
          return proxy
        }
      },
    },
  )
  return proxy
}

const sbFalso = {
  from: (tabela: string) => consulta(tabela),
  rpc: async (nome: string) => {
    log.push(['rpc', nome])
    return {
      data: null,
      error: nome === 'guardar_equipe_do_semestre' ? erroEquipe : null,
    }
  },
  auth: {
    getSession: async () => ({ data: { session: { user: { id: 'org' } } } }),
  },
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => sbFalso }))
vi.mock('../../src/lib/caca', async (original) => ({
  ...(await original<typeof import('../../src/lib/caca')>()),
  cacaParaCongelar: async () => ({ inicio: null, equipe: [], resultados: [] }),
}))

const apagou = () => log.some((c) => c[1] === 'delete')

async function novaApi() {
  const { SupabaseApi } = await import('../../src/lib/supabaseApi')
  return new SupabaseApi()
}

describe('SupabaseApi — equipe do semestre', () => {
  beforeEach(() => {
    log.length = 0
    erroEquipe = null
    linhasEquipe = []
    erroLeitura = null
  })

  it('guarda a equipe antes de apagar as matrículas', async () => {
    await (await novaApi()).encerrarSemestre()
    const guardou = log.findIndex(
      (c) => c[0] === 'rpc' && c[1] === 'guardar_equipe_do_semestre',
    )
    const apagouTurmas = log.findIndex((c) => c[0] === 'profile_turmas' && c[1] === 'delete')
    expect(guardou).toBeGreaterThanOrEqual(0)
    expect(apagouTurmas).toBeGreaterThan(guardou)
  })

  it('sem a migração 050, o semestre fecha mesmo assim', async () => {
    erroEquipe = {
      message:
        'Could not find the function public.guardar_equipe_do_semestre without parameters in the schema cache',
    }
    await expect((await novaApi()).encerrarSemestre()).resolves.toBe(1)
    expect(apagou()).toBe(true)
  })

  it('outro erro interrompe antes de apagar qualquer coisa', async () => {
    erroEquipe = { message: 'Só a organização encerra o semestre' }
    await expect((await novaApi()).encerrarSemestre()).rejects.toThrow(
      'Só a organização encerra o semestre',
    )
    expect(apagou()).toBe(false)
    expect(log.some((c) => c[0] === 'semestres')).toBe(false)
  })

  it('não remove cargo de ninguém', async () => {
    await (await novaApi()).encerrarSemestre()
    expect(log.some((c) => c[0] === 'profile_cargos' && c[1] === 'delete')).toBe(false)
  })

  it('equipeDe devolve os cargos da pessoa, o mais recente primeiro', async () => {
    linhasEquipe = [
      { cargo: 'Monitor(a)', inicio: null, fim: '2026-08-17T00:00:00Z' },
      { cargo: 'Professor(a)', inicio: '2026-08-17T00:00:00Z', fim: '2026-12-12T00:00:00Z' },
    ]
    const lista = await (await novaApi()).equipeDe('u1')
    expect(lista.map((c) => c.cargo)).toEqual(['Professor(a)', 'Monitor(a)'])
    expect(log).toContainEqual(['equipe_semestres', 'eq', 'user_id', 'u1'])
  })

  it('equipeDe sem a tabela (sem a 050) devolve vazio', async () => {
    linhasEquipe = null
    erroLeitura = { message: 'relation "public.equipe_semestres" does not exist' }
    expect(await (await novaApi()).equipeDe('u1')).toEqual([])
  })
})
