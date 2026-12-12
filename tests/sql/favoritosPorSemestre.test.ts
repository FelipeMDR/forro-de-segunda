import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Migração 051: o teto de 12 favoritos vale por semestre (período entre
 * dois "Encerrar semestre"), contado pela data da FOTO.
 */

const MIGRACAO = fileURLToPath(
  new URL('../../supabase/migracoes/051-favoritos-por-semestre.sql', import.meta.url),
)

const ANA = '00000000-0000-0000-0000-00000000000a'
const BIA = '00000000-0000-0000-0000-00000000000b'

/** Só o que a função toca — cópia mínima das tabelas de produção. */
const BASE = `
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('teste.uid', true), '')::uuid
$$;
create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  favorito boolean not null default false,
  criado_em timestamptz not null default now()
);
create table public.semestres (
  id uuid primary key default gen_random_uuid(),
  encerrado_em timestamptz not null default now()
);
`

async function banco() {
  const db = new PGlite()
  await db.exec(BASE)
  await db.exec(readFileSync(MIGRACAO, 'utf8'))
  await db.query(`insert into semestres (encerrado_em) values ('2026-07-10 22:00Z'), ('2026-12-11 22:00Z')`)
  await db.query(`select set_config('teste.uid', $1, false)`, [ANA])
  return db
}

async function foto(db: PGlite, quando: string, dono = ANA, favorito = false) {
  const r = await db.query<{ id: string }>(
    `insert into checkins (user_id, criado_em, favorito) values ($1, $2, $3) returning id`,
    [dono, quando, favorito],
  )
  return r.rows[0].id
}

async function favoritar(db: PGlite, id: string, valor = true) {
  await db.query(`select favoritar_checkin($1, $2)`, [id, valor])
}

/** 12 favoritos já guardados no 2º semestre de 2026 (set–dez). */
async function semestreCheio(db: PGlite) {
  for (let i = 1; i <= 12; i++) {
    await foto(db, `2026-09-${String(i).padStart(2, '0')} 23:00Z`, ANA, true)
  }
}

describe('migração 051 — favoritos por semestre', () => {
  it('barra o 13º favorito do mesmo semestre', async () => {
    const db = await banco()
    await semestreCheio(db)
    const nova = await foto(db, '2026-10-05 23:00Z')
    await expect(favoritar(db, nova)).rejects.toThrow(/12 fotos deste semestre/)
  })

  it('o semestre seguinte começa com 12 vagas novas', async () => {
    const db = await banco()
    await semestreCheio(db)
    const novas = []
    for (let i = 1; i <= 12; i++) {
      novas.push(await foto(db, `2027-01-${String(i).padStart(2, '0')} 23:00Z`))
    }
    for (const id of novas) await favoritar(db, id)
    const r = await db.query<{ n: number }>(
      `select count(*)::int as n from checkins where favorito and criado_em > '2026-12-11 22:00Z'`,
    )
    expect(r.rows[0].n).toBe(12)
  })

  it('foto antiga ocupa vaga do semestre dela, não do atual', async () => {
    const db = await banco()
    await semestreCheio(db)
    const antiga = await foto(db, '2026-03-02 23:00Z') // 1º semestre, vazio
    await favoritar(db, antiga)
    const tardia = await foto(db, '2026-11-30 23:00Z') // 2º semestre, cheio
    await expect(favoritar(db, tardia)).rejects.toThrow(/12 fotos/)
  })

  it('foto do instante do encerramento conta no semestre que ele fechou', async () => {
    const db = await banco()
    await semestreCheio(db)
    const limite = await foto(db, '2026-12-11 22:00Z')
    await expect(favoritar(db, limite)).rejects.toThrow(/12 fotos/)
  })

  it('favoritos dos outros não contam e desmarcar sempre funciona', async () => {
    const db = await banco()
    for (let i = 1; i <= 12; i++) {
      await foto(db, `2026-09-${String(i).padStart(2, '0')} 23:00Z`, BIA, true)
    }
    const minha = await foto(db, '2026-09-20 23:00Z')
    await favoritar(db, minha)
    await favoritar(db, minha, false)
    const r = await db.query<{ favorito: boolean }>(`select favorito from checkins where id = $1`, [minha])
    expect(r.rows[0].favorito).toBe(false)
  })

  it('só o dono favorita', async () => {
    const db = await banco()
    const daBia = await foto(db, '2026-09-20 23:00Z', BIA)
    await expect(favoritar(db, daBia)).rejects.toThrow(/seus próprios/)
  })
})
