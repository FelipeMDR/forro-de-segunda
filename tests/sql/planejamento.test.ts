import type { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { bancoComMigracao, comoUsuario, IDS, pessoa } from './banco'

const SQL = readFileSync(
  fileURLToPath(new URL('../../supabase/migracoes/052-planejamento-do-semestre.sql', import.meta.url)),
  'utf8',
)

/**
 * Migração 052: o planejamento tem a escala e os critérios de avaliação,
 * então quem não é da organização não pode ver nem mexer, nem chamando a
 * API direto.
 */
describe('planejamento do semestre', () => {
  let db: PGlite

  beforeAll(async () => {
    db = await bancoComMigracao()
    await db.exec(SQL)
    await db.exec(SQL) // pode rodar mais de uma vez
    // No Supabase, tabela nova já nasce com estes grants: quem barra é a RLS
    await db.exec(`
      grant usage on schema public, auth to anon, authenticated;
      grant all on planejamentos, planejamento_itens to anon, authenticated;
    `)
    await pessoa(db, IDS.org, 'Olga', { organizador: true })
    await pessoa(db, IDS.a, 'Ana')
    await pessoa(db, IDS.prof, 'Paulo', { cargo: 'Professor(a)' })
    await como(IDS.org, async () => {
      await db.query(`insert into planejamentos (nome, inicio, fim) values ('2027.1', '2027-03-01', '2027-07-10')`)
      await db.query(
        `insert into planejamento_itens (planejamento_id, tipo, dados)
         select id, 'pendencia', '{"titulo":"Local"}' from planejamentos`,
      )
    })
  }, 60_000)

  /** Roda como a pessoa, com a RLS valendo (o dono do banco passa por cima dela). */
  async function como<T>(uid: string | null, fn: () => Promise<T>): Promise<T> {
    await comoUsuario(db, uid)
    await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`)
    try {
      return await fn()
    } finally {
      await db.exec('reset role')
      await comoUsuario(db, null)
    }
  }
  const contar = async (tabela: string) => (await db.query(`select 1 from ${tabela}`)).rows.length

  it('a organização lê o que gravou', async () => {
    await como(IDS.org, async () => {
      expect(await contar('planejamentos')).toBe(1)
      expect(await contar('planejamento_itens')).toBe(1)
    })
  })

  it.each([
    ['aluno', IDS.a],
    ['professor', IDS.prof],
    ['deslogado', null],
  ])('%s não vê, não cria, não muda e não apaga', async (_quem, uid) => {
    await como(uid, async () => {
      expect(await contar('planejamentos')).toBe(0)
      expect(await contar('planejamento_itens')).toBe(0)
      await db.query(`update planejamentos set nome = 'invadido'`)
      await db.query(`delete from planejamento_itens`)
      await expect(
        db.query(`insert into planejamentos (nome, inicio, fim) values ('x', '2027-01-01', '2027-02-01')`),
      ).rejects.toThrow('row-level security')
    })
    expect((await db.query(`select nome from planejamentos`)).rows).toEqual([{ nome: '2027.1' }])
    expect(await contar('planejamento_itens')).toBe(1)
  })

  it('recusa nome repetido, período ao contrário e tipo desconhecido', async () => {
    const criar = (nome: string, inicio: string, fim: string) =>
      db.query(`insert into planejamentos (nome, inicio, fim) values ($1, $2, $3)`, [nome, inicio, fim])
    await expect(criar('2027.1', '2027-08-01', '2027-12-01')).rejects.toThrow('unique')
    await expect(criar('2027.2', '2027-12-01', '2027-08-01')).rejects.toThrow('check')
    await expect(
      db.query(`insert into planejamento_itens (planejamento_id, tipo, dados) select id, 'nada', '{}' from planejamentos`),
    ).rejects.toThrow('check')
  })

  it('apagar o planejamento leva os itens', async () => {
    await como(IDS.org, () => db.query(`delete from planejamentos`))
    expect(await contar('planejamento_itens')).toBe(0)
  })
})
