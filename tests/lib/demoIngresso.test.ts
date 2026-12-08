import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChallengeInput, IngressoConfig } from '../../src/lib/types'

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

type Banco = {
  db: {
    roles: Record<string, string>
    checkins: Array<Record<string, unknown>>
    members: Array<{ challenge_id: string; user_id: string; entrou_em: string }>
  }
  uid(): string
}

describe('DemoApi — desafio de ingresso', () => {
  beforeEach(() => {
    instalarLocalStorage()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T12:00:00'))
  })
  afterEach(() => vi.useRealTimers())

  async function novaApi() {
    const { DemoApi } = await import('../../src/lib/demoApi')
    const api = new DemoApi()
    const banco = api as unknown as Banco
    await api.signInTelefone('11 98888-0001', 'forro123')
    return { api, banco, uid: banco.uid() }
  }

  const base: Omit<ChallengeInput, 'titulo' | 'ingresso' | 'janelas' | 'entrada_restrita'> = {
    descricao: '',
    data_inicio: '2026-12-01',
    data_fim: '2026-12-31',
    local: null,
    modalidades: ['checkin'],
  }

  function config(extra: string[] = []): IngressoConfig {
    return {
      evento_data: '2026-12-05',
      evento_inicio: '18:00',
      evento_fim: '04:00',
      noite_extra_para: extra,
      garantido: { emoji: '🎟️', titulo: 'Forró na Rep · Ingresso garantido' },
      presenca: { emoji: '🎉', titulo: 'Forró na Rep · Marquei presença' },
    }
  }

  async function montar() {
    const ctx = await novaApi()
    const livre = await ctx.api.saveChallenge({
      ...base,
      titulo: 'Espaço Livre',
      // segundas: 05/12/2026 é sábado, então só a noite extra pode pontuar
      janelas: [{ dia_semana: 1, hora_inicio: '18:00', hora_fim: '22:00' }],
      entrada_restrita: false,
      ingresso: null,
    })
    const rep = await ctx.api.saveChallenge({
      ...base,
      titulo: 'Forró na Rep',
      janelas: [],
      entrada_restrita: true,
      ingresso: config([livre]),
    })
    // Só a organização corrige a presença
    ctx.banco.db.roles[ctx.uid] = 'organizador'
    const agora = new Date().toISOString()
    ctx.banco.db.members.push({ challenge_id: rep, user_id: ctx.uid, entrou_em: agora })
    ctx.banco.db.members.push({ challenge_id: livre, user_id: ctx.uid, entrou_em: agora })
    return { ...ctx, rep, livre }
  }

  function checkin(banco: Banco, uid: string, quando: string) {
    banco.db.checkins.push({
      id: `c-${quando}`,
      user_id: uid,
      foto_url: 'x',
      legenda: null,
      criado_em: new Date(quando).toISOString(),
    })
  }

  it('salva o desafio de ingresso e lista com a noite extra', async () => {
    const { api, rep } = await montar()
    const c = (await api.listChallenges()).find((x) => x.id === rep)!
    expect(c.ingresso?.evento_data).toBe('2026-12-05')
    expect(c.ingresso?.garantido.titulo).toBe('Forró na Rep · Ingresso garantido')
    expect(c.noites_extras).toEqual([
      { data: '2026-12-05', hora_inicio: '18:00', hora_fim: '04:00' },
    ])
  })

  it('o Espaço Livre indicado também volta com a noite', async () => {
    const { api, livre } = await montar()
    const c = (await api.getChallenge(livre))!
    expect(c.ingresso).toBeNull()
    expect(c.noites_extras).toHaveLength(1)
    expect(c.noites_extras[0].data).toBe('2026-12-05')
  })

  it('check-in às 01:30 de 06/12 dá presença; correção para false volta a garantido', async () => {
    const { api, banco, uid, rep } = await montar()
    expect((await api.ingressosDoPerfil(uid))[0].estado).toBe('garantido')

    checkin(banco, uid, '2026-12-06T01:30:00')
    const [p] = await api.ingressosDoPerfil(uid)
    expect(p.estado).toBe('presenca')
    expect(p.desafio_id).toBe(rep)
    expect(p.emoji).toBe('🎉')
    expect(p.desde).toBe(new Date('2026-12-06T01:30:00').toISOString())

    await api.marcarPresencaIngresso(rep, uid, false)
    expect((await api.ingressosDoPerfil(uid))[0].estado).toBe('garantido')

    await api.marcarPresencaIngresso(rep, uid, null)
    expect((await api.ingressosDoPerfil(uid))[0].estado).toBe('presenca')
  })

  it('correção true vale sem check-in e check-in anulado não conta', async () => {
    const { api, banco, uid, rep } = await montar()
    checkin(banco, uid, '2026-12-05T20:00:00')
    banco.db.checkins[banco.db.checkins.length - 1].presenca_anulada = true
    expect((await api.ingressosDoPerfil(uid))[0].estado).toBe('garantido')
    await api.marcarPresencaIngresso(rep, uid, true)
    expect((await api.ingressosDoPerfil(uid))[0].estado).toBe('presenca')
  })

  it('correcoesPresencaIngresso devolve o que foi gravado e null remove', async () => {
    const { api, uid, rep } = await montar()
    expect((await api.correcoesPresencaIngresso(rep)).size).toBe(0)
    await api.marcarPresencaIngresso(rep, uid, false)
    expect((await api.correcoesPresencaIngresso(rep)).get(uid)).toBe(false)
    await api.marcarPresencaIngresso(rep, uid, true)
    expect((await api.correcoesPresencaIngresso(rep)).get(uid)).toBe(true)
    await api.marcarPresencaIngresso(rep, uid, null)
    expect((await api.correcoesPresencaIngresso(rep)).has(uid)).toBe(false)
  })

  it('check-in fora do horário da festa não vira presença', async () => {
    const { api, banco, uid } = await montar()
    checkin(banco, uid, '2026-12-06T04:30:00')
    expect((await api.ingressosDoPerfil(uid))[0].estado).toBe('garantido')
  })

  it('o ranking do Espaço Livre dá 2 pontos (noite em dobro) ao check-in das 18:30 de 05/12', async () => {
    const { api, banco, uid, livre } = await montar()
    checkin(banco, uid, '2026-12-05T18:30:00')
    // Segunda foto na mesma noite não soma mais nada
    banco.db.checkins.push({ ...banco.db.checkins[banco.db.checkins.length - 1], id: 'c-2' })
    // Uma segunda-feira comum vale 1
    checkin(banco, uid, '2026-12-14T19:00:00')
    const desafio = (await api.getChallenge(livre))!
    const ranking = await api.getRanking(desafio)
    expect(ranking.find((r) => r.user_id === uid)?.pontos).toBe(3)
    // As chaves da trilha seguem contando noites reais
    expect((await api.pontosNoDesafioDe(desafio, uid)).presenca).toBe(2)
  })

  it('Parcerias: dupla na noite da festa conta como 2 noites juntos', async () => {
    const { api, banco, uid, livre } = await montar()
    checkin(banco, uid, '2026-12-05T20:00:00')
    checkin(banco, uid, '2026-12-14T19:00:00')
    const db = banco.db as unknown as { duplas?: Array<Record<string, unknown>> }
    db.duplas = [
      ...(db.duplas ?? []),
      { id: 'd1', de_user: uid, para_user: 'par', data: '2026-12-05', confirmada: true },
      { id: 'd2', de_user: uid, para_user: 'par', data: '2026-12-14', confirmada: true },
    ]
    const desafio = (await api.getChallenge(livre))!
    const ranking = await api.getRanking(desafio, 'duplas')
    // 2 + 1 = 3 noites juntos: carta "Parceria", vale 2
    expect(ranking.find((r) => r.user_id === uid)?.pontos).toBe(2)
    expect((await api.pontosNoDesafioDe(desafio, uid)).parcerias).toBe(1)
  })

  it('ingressosDoPerfil traz a data da festa', async () => {
    const { api, uid } = await montar()
    expect((await api.ingressosDoPerfil(uid))[0].evento_data).toBe('2026-12-05')
  })

  it('presencasDoClube: check-in no horário, correção vence, só membros', async () => {
    const { api, banco, uid, rep, livre } = await montar()
    const outro = 'outro-membro'
    banco.db.members.push({ challenge_id: rep, user_id: outro, entrou_em: new Date().toISOString() })
    expect(await api.presencasDoClube(rep)).toEqual(new Set())

    checkin(banco, uid, '2026-12-06T01:30:00')
    expect(await api.presencasDoClube(rep)).toEqual(new Set([uid]))

    await api.marcarPresencaIngresso(rep, uid, false)
    await api.marcarPresencaIngresso(rep, outro, true)
    expect(await api.presencasDoClube(rep)).toEqual(new Set([outro]))

    // Desafio comum não é clube
    expect(await api.presencasDoClube(livre)).toEqual(new Set())
  })

  it('statusSincronizacao e gerarSegredoIngresso no demo', async () => {
    const { api, rep } = await montar()
    expect(await api.statusSincronizacao(rep)).toBeNull()
    expect(await api.gerarSegredoIngresso(rep)).toBe(`demo-${rep}`)
    expect(await api.confirmarRemocoesIngresso(rep, 0)).toBe(0)
  })
})
