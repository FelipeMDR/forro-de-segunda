import type { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it } from 'vitest'
import { bancoComMigracao, comoUsuario, IDS, pessoa } from './banco'

const SQL = readFileSync(
  fileURLToPath(new URL('../../supabase/migracoes/053-dia-do-nivelamento.sql', import.meta.url)),
  'utf8',
)

const COND = 'Condutor(a)'
const CONDZ = 'Conduzido(a)'
const FICHA = {
  conceitos: [
    { id: 'c1', grupo: 'Base', nome: 'Um', descricao: '' },
    { id: 'c2', grupo: 'Base', nome: 'Dois', descricao: '' },
  ],
  corte: { reprova: '1', conversa: '', conversa2: '2' },
  estrelas: [],
}
const NOTAS = { c1: 3, c2: 2 }
/** Examinadores a mais, além de prof e prof2. */
const PROF3 = '00000000-0000-0000-0000-0000000000d3'
const PROF4 = '00000000-0000-0000-0000-0000000000d4'
const MESA = '00000000-0000-0000-0000-0000000000f1'

/** Migração 053: inscrição, fila, sorteio, ficha e quem vê o quê. */
describe('dia do nivelamento', () => {
  let db: PGlite
  let niv: string
  let exame: Record<string, string>

  /** Roda como a pessoa, com a RLS e os grants valendo. */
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
  const rpc = async <T = unknown>(uid: string | null, chamada: string, args: unknown[] = []): Promise<T> =>
    como(uid, async () => {
      const marcas = args.map((_, i) => `$${i + 1}`).join(', ')
      return (await db.query<{ r: T }>(`select ${chamada}(${marcas}) as r`, args)).rows[0].r
    })
  const salvar = (extra: object = {}, exames: object[] = [
    { nivel: 'ini1', hora: '09h00', banca: 'dupla', ficha: FICHA },
    { nivel: 'ini2', hora: '13h30', banca: 'um', ficha: FICHA },
    { nivel: 'inter', hora: '15h00', banca: 'dupla', ficha: FICHA },
    { nivel: 'av', hora: '16h00', banca: 'todos', ficha: FICHA },
  ]) =>
    db.query<{ d: string }>(`select nivelamento_hoje()::text as d`).then(({ rows: [{ d }] }) =>
      rpc<string>(IDS.org, 'nivelamento_salvar', [
        JSON.stringify({ nome: 'Março', data: d, inscricoes_de: d, inscricoes_ate: d, exames, ...extra }),
      ]),
    )
  const examinador = (nivel: string, uid: string, papeis: string[]) =>
    rpc(IDS.org, 'nivelamento_examinador', [exame[nivel], uid, papeis])
  const dupla = (nivel: string, condutor: string, conduzido: string, numero: number | null = null) =>
    rpc(IDS.org, 'nivelamento_dupla', [exame[nivel], condutor, conduzido, numero])
  /** { número: [condutor, conduzido] }; em 0, quem está sem dupla. */
  const duplas = async (nivel: string) => {
    const { rows } = await db.query<{ n: number; quem: string[] }>(
      `select coalesce(dupla, 0) as n, array_agg(user_id::text order by papeis, user_id) as quem
       from nivelamento_examinadores where exame_id = $1 group by 1`,
      [exame[nivel]],
    )
    return Object.fromEntries(rows.map((r) => [r.n, r.quem]))
  }
  const convidar = (uid: string, papel: string | null, quem: string = IDS.org) =>
    rpc(quem, 'nivelamento_convidar', [exame.av, uid, papel])
  /** No exame final não há inscrição: a organização convida. */
  const inscrever = async (uid: string, nivel: string, papel: string) => {
    if (nivel === 'av') await convidar(uid, papel)
    else await rpc(uid, 'nivelamento_inscrever', [exame[nivel], papel])
    return (
      await db.query<{ id: string }>(`select id from nivelamento_inscricoes where user_id = $1 and exame_id = $2`, [
        uid,
        exame[nivel],
      ])
    ).rows[0].id
  }
  const foto = (uid: string) => db.query(`insert into checkins (user_id) values ($1)`, [uid])
  const linha = async (id: string) =>
    (
      await db.query<{ situacao: string; veredito: string | null }>(
        `select situacao, veredito from nivelamento_inscricoes where id = $1`,
        [id],
      )
    ).rows[0]
  const banca = async (id: string) =>
    (
      await db.query<{ user_id: string; funcao: string }>(
        `select user_id, funcao from nivelamento_fichas where inscricao_id = $1 order by funcao`,
        [id],
      )
    ).rows
  /** Pula o dia até a vez deste exame: só um vale por vez. */
  const valendo = (nivel: string) =>
    db.query(
      `update nivelamento_exames e
       set encerrado_em = case when nivelamento_ordem(e.nivel) < nivelamento_ordem($1) then now() end`,
      [nivel],
    )
  const chamar = async (nivel: string, id: string | null = null, uid: string = IDS.org) => {
    await valendo(nivel)
    return rpc<string>(uid, 'nivelamento_chamar', [exame[nivel], id])
  }

  beforeEach(async () => {
    db = await bancoComMigracao()
    await db.exec(SQL)
    await db.exec(SQL) // pode rodar mais de uma vez
    await db.exec(`
      grant usage on schema public, auth to anon, authenticated;
      grant all on nivelamentos, nivelamento_exames, nivelamento_examinadores,
        nivelamento_inscricoes, nivelamento_fichas to anon, authenticated;
    `)
    await pessoa(db, IDS.org, 'Olga', { organizador: true })
    for (const [id, nome] of [
      [IDS.a, 'Ana'], [IDS.b, 'Bia'], [IDS.c, 'Caio'],
      [IDS.prof, 'Paulo'], [IDS.prof2, 'Rita'], [PROF3, 'Tito'], [PROF4, 'Zeca'], [MESA, 'Mel'],
    ])
      await pessoa(db, id, nome)
    niv = await salvar()
    exame = Object.fromEntries(
      (await db.query<{ id: string; nivel: string }>(`select id, nivel from nivelamento_exames`)).rows.map((e) => [
        e.nivel,
        e.id,
      ]),
    )
  }, 60_000)

  describe('inscrição e check-in', () => {
    it('a foto do dia põe na fila, uma vez só', async () => {
      const id = await inscrever(IDS.a, 'ini1', COND)
      expect(await linha(id)).toMatchObject({ situacao: 'inscrito' })
      await foto(IDS.a)
      expect(await linha(id)).toMatchObject({ situacao: 'na_fila' })
      await rpc(IDS.org, 'nivelamento_mover', [id, 'ausente'])
      await foto(IDS.a) // quem perdeu a vez volta pela mesa, não por outra foto
      expect(await linha(id)).toMatchObject({ situacao: 'ausente' })
    })

    it('foto de outro dia não vale, e quem já tirou a de hoje entra direto na fila', async () => {
      const id = await inscrever(IDS.a, 'ini1', COND)
      await db.query(`insert into checkins (user_id, criado_em) values ($1, now() - interval '2 days')`, [IDS.a])
      expect(await linha(id)).toMatchObject({ situacao: 'inscrito' })
      await foto(IDS.b)
      expect(await linha(await inscrever(IDS.b, 'ini1', COND))).toMatchObject({ situacao: 'na_fila' })
    })

    it('até dois níveis, e só vizinhos', async () => {
      await inscrever(IDS.a, 'ini1', COND)
      await expect(inscrever(IDS.a, 'inter', COND)).rejects.toThrow('dois níveis')
      await inscrever(IDS.a, 'ini2', COND)
      await expect(inscrever(IDS.a, 'inter', COND)).rejects.toThrow('dois níveis')
    })

    it('fora do prazo recusa o aluno, mas a mesa inscreve', async () => {
      await db.exec(`update nivelamentos set inscricoes_de = data - 5, inscricoes_ate = data - 1`)
      await expect(inscrever(IDS.a, 'ini1', COND)).rejects.toThrow('já fecharam')
      await expect(rpc(IDS.b, 'nivelamento_adicionar', [exame.ini1, IDS.a, COND])).rejects.toThrow('Só a mesa')
      await rpc(IDS.org, 'nivelamento_adicionar', [exame.ini1, IDS.a, COND])
      const [ver] = await rpc<Array<{ inscricoes: object[] }>>(IDS.a, 'nivelamentos_ver')
      expect(ver.inscricoes).toMatchObject([{ situacao: 'na_fila', na_frente: 0 }])
    })

    it('troca de função e desistência só na própria inscrição', async () => {
      const id = await inscrever(IDS.a, 'ini1', COND)
      expect(await inscrever(IDS.a, 'ini1', CONDZ)).toBe(id)
      await expect(rpc(IDS.b, 'nivelamento_desistir', [id])).rejects.toThrow('não pode mais')
      await rpc(IDS.a, 'nivelamento_desistir', [id])
      expect(await linha(id)).toBeUndefined()
    })
  })

  describe('chamada e sorteio', () => {
    it('dupla: dança quem faz a função oposta, de fora quem faz a mesma', async () => {
      await dupla('ini1', IDS.prof, IDS.prof2)
      const [ana, bia] = [await inscrever(IDS.a, 'ini1', COND), await inscrever(IDS.b, 'ini1', CONDZ)]
      await foto(IDS.a)
      expect(await chamar('ini1')).toBe(ana)
      expect(await banca(ana)).toEqual([
        { user_id: IDS.prof2, funcao: 'dancando' },
        { user_id: IDS.prof, funcao: 'de_fora' },
      ])
      // A mesma dupla atende a outra função: só troca quem dança
      await rpc(IDS.org, 'nivelamento_mover', [ana, 'ausente'])
      await foto(IDS.b)
      expect(await chamar('ini1')).toBe(bia)
      expect(await banca(bia)).toEqual([
        { user_id: IDS.prof, funcao: 'dancando' },
        { user_id: IDS.prof2, funcao: 'de_fora' },
      ])
    })

    it('duplas são fixas: o sorteio nunca mistura uma com a outra', async () => {
      await dupla('ini1', IDS.prof, IDS.prof2)
      await dupla('ini1', PROF3, PROF4)
      const pares = [[IDS.prof, IDS.prof2], [PROF3, PROF4]].map((d) => d.sort().join())
      const id = await inscrever(IDS.a, 'ini1', COND)
      const outra = await inscrever(IDS.b, 'ini1', CONDZ)
      await foto(IDS.a)
      const quem = async (i: string) => (await banca(i)).map((b) => b.user_id).sort().join()
      const saiu = new Set<string>()
      // Sorteando pessoa por pessoa, passar aqui 16 vezes seria uma chance em 65 mil
      for (let i = 0; i < 16; i++) {
        await chamar('ini1')
        saiu.add(await quem(id))
        await rpc(IDS.org, 'nivelamento_mover', [id, 'voltar'])
      }
      expect([...saiu].sort()).toEqual([...pares].sort())
      // Com uma dupla ocupada, a próxima pessoa vai para a outra, inteira
      await foto(IDS.b)
      await chamar('ini1')
      expect(await chamar('ini1')).toBe(outra)
      expect([await quem(id), await quem(outra)].sort()).toEqual([...pares].sort())
    })

    it('a dupla espera junto: em pausa ou sem par, ninguém dela é sorteado', async () => {
      await dupla('ini1', IDS.prof, IDS.prof2)
      await inscrever(IDS.a, 'ini1', COND)
      await foto(IDS.a)
      type Minhas = { exames: Array<{ parceiro: object | null; sem_dupla: boolean }> }
      const minhas = async (uid: string) => (await rpc<Minhas>(uid, 'nivelamento_minhas_fichas', [niv])).exames
      await rpc(IDS.prof, 'nivelamento_disponivel', [niv, false])
      await expect(chamar('ini1')).rejects.toThrow('Nenhuma banca livre')
      expect(await minhas(IDS.prof2)).toMatchObject([
        { parceiro: { user_id: IDS.prof, nome: 'Paulo', disponivel: false }, sem_dupla: false },
      ])
      await rpc(IDS.prof, 'nivelamento_disponivel', [niv, true])
      await examinador('ini1', IDS.prof, [])
      await examinador('ini1', PROF3, [COND]) // livre, mas não é par de ninguém
      await expect(chamar('ini1')).rejects.toThrow('Nenhuma banca livre')
      expect(await minhas(IDS.prof2)).toMatchObject([{ parceiro: null, sem_dupla: true }])
      expect(await minhas(PROF3)).toMatchObject([{ parceiro: null, sem_dupla: true }])
      await dupla('ini1', PROF3, IDS.prof2)
      await chamar('ini1')
    })

    it('pula quem não pode ser atendido agora e respeita a ordem de chegada', async () => {
      await examinador('ini2', IDS.prof, [COND])
      const ana = await inscrever(IDS.a, 'ini2', COND) // precisaria de alguém conduzido
      const bia = await inscrever(IDS.b, 'ini2', CONDZ)
      const caio = await inscrever(IDS.c, 'ini2', CONDZ)
      for (const u of [IDS.a, IDS.b, IDS.c]) await foto(u)
      expect(await chamar('ini2')).toBe(bia)
      await expect(chamar('ini2')).rejects.toThrow('Nenhuma banca livre')
      // Não apareceu: a banca fica livre e a próxima pessoa entra no lugar
      await rpc(IDS.org, 'nivelamento_mover', [bia, 'ausente'])
      expect(await banca(bia)).toEqual([])
      expect(await chamar('ini2')).toBe(caio)
      expect(await linha(ana)).toMatchObject({ situacao: 'na_fila' })
      // Voltou: vai para o fim da fila
      await rpc(IDS.org, 'nivelamento_mover', [bia, 'chegou'])
      expect(await linha(bia)).toMatchObject({ situacao: 'na_fila' })
    })

    it('ninguém é sorteado para si, nem em duas avaliações ao mesmo tempo', async () => {
      await dupla('ini1', IDS.prof, IDS.prof2)
      const dele = await inscrever(IDS.prof2, 'ini1', COND)
      const ana = await inscrever(IDS.a, 'ini1', COND)
      const bia = await inscrever(IDS.b, 'ini1', COND)
      for (const u of [IDS.prof2, IDS.a, IDS.b]) await foto(u)
      expect(await chamar('ini1')).toBe(ana)
      await expect(chamar('ini1')).rejects.toThrow('Nenhuma banca livre')
      await dupla('ini1', PROF3, PROF4)
      // Rita está avaliando a Ana: a vez dela espera, e a Bia vai com a outra dupla
      expect(await chamar('ini1')).toBe(bia)
      expect(await linha(dele)).toMatchObject({ situacao: 'na_fila' })
    })

    it('exame final: todo mundo livre entra na banca, um dançando', async () => {
      await examinador('av', IDS.prof, [COND])
      await examinador('av', IDS.prof2, [CONDZ])
      await examinador('av', PROF3, [COND])
      const id = await inscrever(IDS.a, 'av', COND)
      await foto(IDS.a)
      await chamar('av')
      expect(await banca(id)).toHaveLength(3)
      expect((await banca(id)).filter((b) => b.funcao === 'dancando')).toEqual([
        { user_id: IDS.prof2, funcao: 'dancando' },
      ])
    })

    it('a mesa opera a fila sem ser da organização, e não vê veredito', async () => {
      await expect(chamar('ini1', null, MESA)).rejects.toThrow('Só a mesa')
      await db.query(`update nivelamentos set mesa = array[$1::uuid]`, [MESA])
      await examinador('ini2', IDS.prof, [CONDZ])
      const id = await inscrever(IDS.a, 'ini2', COND)
      await foto(IDS.a)
      await chamar('ini2', null, MESA)
      await rpc(IDS.prof, 'nivelamento_salvar_ficha', [id, JSON.stringify(NOTAS), '', true])
      await rpc(IDS.prof, 'nivelamento_decidir', [id, 'aprovado'])
      type Fila = { exames: Array<{ nivel: string; inscricoes: Array<{ veredito: string | null }> }> }
      const daMesa = await rpc<Fila>(MESA, 'nivelamento_fila', [niv])
      const daOrg = await rpc<Fila>(IDS.org, 'nivelamento_fila', [niv])
      expect(daMesa.exames[1].inscricoes[0]).toMatchObject({ situacao: 'avaliado', veredito: null })
      expect(daOrg.exames[1].inscricoes[0].veredito).toBe('aprovado')
      await expect(rpc(MESA, 'nivelamento_liberar', [niv, true])).rejects.toThrow('Só a organização')
    })
  })

  describe('exame final por convite', () => {
    type Meus = Array<{ inscricoes: Array<{ id: string; situacao: string; convite: { por: { nome: string } } | null }> }>
    const meus = async (uid: string) => (await rpc<Meus>(uid, 'nivelamentos_ver'))[0].inscricoes
    const responder = (uid: string, id: string, vai: boolean) => rpc(uid, 'nivelamento_responder', [id, vai])

    it('ninguém se inscreve: só a organização convida, a qualquer momento', async () => {
      await expect(rpc(IDS.a, 'nivelamento_inscrever', [exame.av, COND])).rejects.toThrow('por convite')
      await expect(convidar(IDS.a, COND, IDS.a)).rejects.toThrow('Só a organização')
      await expect(rpc(IDS.org, 'nivelamento_convidar', [exame.ini1, IDS.a, COND])).rejects.toThrow('Só o exame final')
      // Antes de as inscrições dos outros exames abrirem
      await db.exec(`update nivelamentos set data = data + 9, inscricoes_de = data + 5, inscricoes_ate = data + 7`)
      await convidar(IDS.a, COND)
      await expect(convidar(IDS.a, COND)).rejects.toThrow('já foi convidada')
      expect(await meus(IDS.a)).toMatchObject([{ situacao: 'convidado', convite: { por: { nome: 'Olga' } } }])
      expect(await meus(IDS.b)).toEqual([])
    })

    it('aceita, desiste e muda de ideia; a organização vê a resposta e cancela', async () => {
      const id = await inscrever(IDS.a, 'av', COND)
      await expect(responder(IDS.b, id, true)).rejects.toThrow('não existe mais')
      await responder(IDS.a, id, true)
      expect(await linha(id)).toMatchObject({ situacao: 'inscrito' })
      await expect(responder(IDS.a, id, true)).rejects.toThrow('já foi respondido')
      await expect(rpc(IDS.a, 'nivelamento_desistir', [id])).rejects.toThrow('cancelada')
      await responder(IDS.a, id, false)
      expect(await linha(id)).toMatchObject({ situacao: 'recusou' })
      await foto(IDS.a) // recusou: a foto do dia não põe na fila
      expect(await linha(id)).toMatchObject({ situacao: 'recusou' })
      await responder(IDS.a, id, true) // mudou de ideia, e já tinha chegado
      expect(await linha(id)).toMatchObject({ situacao: 'na_fila' })

      await responder(IDS.a, id, false)
      await convidar(IDS.a, CONDZ) // de novo, na outra função
      expect(await meus(IDS.a)).toMatchObject([{ id, situacao: 'convidado', papel_danca: CONDZ }])
      await convidar(IDS.a, null)
      expect(await meus(IDS.a)).toEqual([])
      await expect(responder(IDS.a, id, true)).rejects.toThrow('não existe mais')
    })

    it('quem não respondeu e apareceu entra na fila; o convite não conta nos dois níveis', async () => {
      const id = await inscrever(IDS.a, 'av', COND)
      await inscrever(IDS.a, 'ini1', COND)
      await inscrever(IDS.a, 'ini2', COND)
      await foto(IDS.a)
      expect(await linha(id)).toMatchObject({ situacao: 'na_fila' })
      // Sem celular: a mesa marca que chegou, mesmo sem resposta
      const bia = await inscrever(IDS.b, 'av', COND)
      await rpc(IDS.org, 'nivelamento_mover', [bia, 'chegou'])
      expect(await linha(bia)).toMatchObject({ situacao: 'na_fila' })
    })

    it('na mesa, só a organização põe alguém; antes do dia, vira convite', async () => {
      await db.query(`update nivelamentos set mesa = array[$1::uuid]`, [MESA])
      const adicionar = (uid: string, quem: string) => rpc(quem, 'nivelamento_adicionar', [exame.av, uid, COND])
      await expect(adicionar(IDS.a, MESA)).rejects.toThrow('Só a organização')
      await adicionar(IDS.a, IDS.org)
      expect(await meus(IDS.a)).toMatchObject([{ situacao: 'na_fila', convite: { por: { nome: 'Olga' } } }])
      await db.exec(`update nivelamentos set data = data + 3`)
      await adicionar(IDS.b, IDS.org)
      expect(await meus(IDS.b)).toMatchObject([{ situacao: 'convidado' }])
    })

    it('depois de chamado ou encerrado, o convite não muda mais', async () => {
      await examinador('av', IDS.prof, [CONDZ])
      const id = await inscrever(IDS.a, 'av', COND)
      const bia = await inscrever(IDS.b, 'av', COND)
      await foto(IDS.a)
      await chamar('av')
      await expect(responder(IDS.a, id, false)).rejects.toThrow('já foi respondido')
      await expect(convidar(IDS.a, null)).rejects.toThrow('já foi chamada')
      await db.exec(`update nivelamento_exames set encerrado_em = now()`)
      await expect(responder(IDS.b, bia, true)).rejects.toThrow('já acabou')
      await expect(convidar(IDS.c, COND)).rejects.toThrow('já acabou')
      await expect(rpc(IDS.a, 'nivelamento_ja_chegou', [IDS.b, '2027-01-01'])).rejects.toThrow('permission denied')
    })
  })

  describe('um exame por vez', () => {
    type Exames = { exames: Array<{ nivel: string; etapa: string }> }
    const etapas = async (uid = IDS.org) =>
      Object.fromEntries((await rpc<Exames>(uid, 'nivelamento_fila', [niv])).exames.map((e) => [e.nivel, e.etapa]))
    const encerrar = (nivel: string, sim = true, uid = IDS.org) =>
      rpc(uid, 'nivelamento_encerrar', [exame[nivel], sim])
    const chama = (nivel: string) => rpc<string>(IDS.org, 'nivelamento_chamar', [exame[nivel], null])

    it('o próximo só começa quando a mesa encerra o anterior', async () => {
      await dupla('ini1', IDS.prof, IDS.prof2)
      await examinador('ini2', IDS.prof, [CONDZ])
      const ana = await inscrever(IDS.a, 'ini1', COND)
      const bia = await inscrever(IDS.b, 'ini2', COND)
      await foto(IDS.b) // chegou cedo: já fica na fila do exame que vem depois
      await foto(IDS.a)
      expect(await etapas()).toEqual({ ini1: 'agora', ini2: 'depois', inter: 'depois', av: 'depois' })
      await expect(chama('ini2')).rejects.toThrow('anterior ainda não acabou')
      await expect(encerrar('ini2')).rejects.toThrow('ainda não começou')
      await expect(encerrar('ini1', true, IDS.a)).rejects.toThrow('Só a mesa')

      expect(await chama('ini1')).toBe(ana)
      await expect(encerrar('ini1')).rejects.toThrow('sendo avaliada')
      await rpc(IDS.org, 'nivelamento_mover', [ana, 'ausente'])
      await encerrar('ini1')
      await encerrar('ini1') // duas pessoas da mesa tocaram juntas: não pula o seguinte
      expect(await etapas()).toEqual({ ini1: 'acabou', ini2: 'agora', inter: 'depois', av: 'depois' })
      expect(await chama('ini2')).toBe(bia)
    })

    it('exame encerrado não chama nem inscreve; reaberto, volta a ser o da vez', async () => {
      await dupla('ini1', IDS.prof, IDS.prof2)
      await examinador('ini2', IDS.prof, [CONDZ])
      const ana = await inscrever(IDS.a, 'ini1', COND)
      const bia = await inscrever(IDS.b, 'ini2', COND)
      await foto(IDS.b)
      await encerrar('ini1')
      await foto(IDS.a) // atrasada: a mesa vê que ela chegou, mas precisa reabrir
      expect(await linha(ana)).toMatchObject({ situacao: 'na_fila' })
      await expect(chama('ini1')).rejects.toThrow('já acabou')
      await expect(inscrever(IDS.c, 'ini1', COND)).rejects.toThrow('já acabou')
      await expect(rpc(IDS.org, 'nivelamento_adicionar', [exame.ini1, IDS.c, COND])).rejects.toThrow('já acabou')

      await chama('ini2')
      await expect(encerrar('ini1', false)).rejects.toThrow('sendo avaliada')
      await rpc(IDS.org, 'nivelamento_mover', [bia, 'voltar'])
      await encerrar('ini1', false)
      expect(await etapas()).toMatchObject({ ini1: 'agora', ini2: 'depois' })
      expect(await chama('ini1')).toBe(ana)
    })

    it('segue os horários quando todos têm; senão, os níveis', async () => {
      const com = (horas: Record<string, string>) =>
        salvar({ id: niv }, Object.entries(horas).map(([nivel, hora]) => ({ nivel, hora, banca: 'um', ficha: null })))
      const ordem = async () => (await rpc<Exames>(IDS.org, 'nivelamento_fila', [niv])).exames.map((e) => e.nivel)
      await com({ ini1: '14:00', ini2: '09:00', inter: '15:00', av: '11:00' })
      expect(await ordem()).toEqual(['ini2', 'av', 'ini1', 'inter'])
      expect(await etapas()).toMatchObject({ ini2: 'agora', ini1: 'depois' })
      await com({ ini1: '14:00', ini2: '09:00', inter: '', av: '11:00' })
      expect(await ordem()).toEqual(['ini1', 'ini2', 'inter', 'av'])
    })

    it('aluno e examinador sabem qual é o de agora', async () => {
      await dupla('ini2', IDS.prof, IDS.prof2)
      await inscrever(IDS.a, 'ini2', COND)
      const [visto] = await rpc<Exames[]>(IDS.a, 'nivelamentos_ver')
      expect(visto.exames.slice(0, 2)).toMatchObject([{ etapa: 'agora' }, { nivel: 'ini2', etapa: 'depois' }])
      expect(await rpc(IDS.prof, 'nivelamento_minhas_fichas', [niv])).toMatchObject({
        agora: 'ini1', exames: [{ nivel: 'ini2', etapa: 'depois' }],
      })
      await expect(rpc(IDS.a, 'nivelamento_etapas', [niv])).rejects.toThrow('permission denied')
      for (const nivel of ['ini1', 'ini2', 'inter', 'av']) await encerrar(nivel)
      expect(await rpc(IDS.prof, 'nivelamento_minhas_fichas', [niv])).toMatchObject({ agora: null })
    })
  })

  describe('ficha e resultado', () => {
    async function naBanca(nivel: 'ini1' | 'ini2' | 'av') {
      if (nivel === 'ini1') await dupla(nivel, IDS.prof, IDS.prof2)
      else {
        await examinador(nivel, IDS.prof, [COND])
        await examinador(nivel, IDS.prof2, [CONDZ])
      }
      const id = await inscrever(IDS.a, nivel, COND)
      await foto(IDS.a)
      await chamar(nivel)
      return id
    }
    const ficha = (uid: string, id: string, notas: object, enviar = false, obs: string | null = null) =>
      rpc(uid, 'nivelamento_salvar_ficha', [id, JSON.stringify(notas), obs, enviar])

    it('dupla: uma ficha só, em que cada um marca um pedaço', async () => {
      const id = await naBanca('ini1')
      await ficha(IDS.prof, id, { c1: 3 })
      await expect(ficha(IDS.prof, id, {}, true)).rejects.toThrow('Falta dar nota em 1')
      await ficha(IDS.prof2, id, { c2: 1 }, true, 'boa base')
      const { rows } = await db.query(`select notas, observacao, enviada_em is not null as ok from nivelamento_fichas`)
      expect(rows).toEqual([
        { notas: { c1: 3, c2: 1 }, observacao: 'boa base', ok: true },
        { notas: { c1: 3, c2: 1 }, observacao: 'boa base', ok: true },
      ])
    })

    it('exame final: cada um a sua, às cegas até todos enviarem', async () => {
      const id = await naBanca('av')
      type Minhas = { avaliacoes: Array<{ fichas: Array<{ user_id: string; notas: object | null }> }> }
      const notasDo = async (uid: string, de: string) =>
        (await rpc<Minhas>(uid, 'nivelamento_minhas_fichas', [niv])).avaliacoes[0].fichas.find((f) => f.user_id === de)!
          .notas
      await ficha(IDS.prof, id, { c1: 1, c2: 1 }, true)
      expect(await notasDo(IDS.prof2, IDS.prof)).toBeNull()
      await expect(rpc(IDS.prof, 'nivelamento_decidir', [id, 'reprovado'])).rejects.toThrow('falta ficha')
      await ficha(IDS.prof2, id, NOTAS, true)
      expect(await notasDo(IDS.prof2, IDS.prof)).toEqual({ c1: 1, c2: 1 })
      await rpc(IDS.prof, 'nivelamento_decidir', [id, 'reprovado'])
      expect(await linha(id)).toEqual({ situacao: 'avaliado', veredito: 'reprovado' })
    })

    it('recusa nota fora da ficha e quem não é da banca', async () => {
      const id = await naBanca('ini1')
      await expect(ficha(IDS.prof, id, { c1: 4 })).rejects.toThrow('Nota inválida')
      await expect(ficha(IDS.prof, id, { outro: 1 })).rejects.toThrow('Nota inválida')
      await expect(ficha(IDS.b, id, { c1: 1 })).rejects.toThrow('não está mais com você')
      await expect(rpc(IDS.b, 'nivelamento_decidir', [id, 'aprovado'])).rejects.toThrow('Só quem avaliou')
      await expect(rpc(IDS.b, 'nivelamento_minhas_fichas', [niv])).rejects.toThrow('não está entre')
    })

    it('o aluno só vê o resultado depois da liberação; os outros, só a presença', async () => {
      const id = await naBanca('ini1')
      type Ver = Array<{ inscricoes: Array<{ veredito: string | null; situacao: string }> }>
      await ficha(IDS.prof, id, NOTAS, true, 'ótimo ritmo')
      await rpc(IDS.prof, 'nivelamento_decidir', [id, 'conversa'])
      await expect(rpc(IDS.org, 'nivelamento_liberar', [niv, true])).rejects.toThrow('falta decidir 1')
      await rpc(IDS.prof, 'nivelamento_decidir', [id, 'aprovado'])

      expect((await rpc<Ver>(IDS.a, 'nivelamentos_ver'))[0].inscricoes[0]).toMatchObject({
        situacao: 'avaliado',
        veredito: null,
      })
      await expect(rpc(IDS.a, 'nivelamento_resultado', [id])).rejects.toThrow('ainda não')
      const presenca = { inscricao_id: id, nivel: 'ini1', com_resultado: false }
      expect(await rpc(IDS.a, 'nivelamentos_do_perfil', [IDS.a])).toMatchObject([presenca])

      await rpc(IDS.org, 'nivelamento_liberar', [niv, true])
      expect((await rpc<Ver>(IDS.a, 'nivelamentos_ver'))[0].inscricoes[0].veredito).toBe('aprovado')
      const r = await rpc<{ ficha: object; fichas: object[] }>(IDS.a, 'nivelamento_resultado', [id])
      expect(r).toMatchObject({ veredito: 'aprovado', fichas: [{ nome: 'Rita', notas: NOTAS }, { nome: 'Paulo' }] })
      expect(r.ficha).not.toHaveProperty('corte')
      expect(await rpc(IDS.a, 'nivelamentos_do_perfil', [IDS.a])).toMatchObject([{ com_resultado: true }])

      expect(await rpc(IDS.b, 'nivelamentos_do_perfil', [IDS.a])).toMatchObject([presenca])
      await expect(rpc(IDS.b, 'nivelamento_resultado', [id])).rejects.toThrow('ainda não')
      // Liberado: nada mais muda
      await expect(ficha(IDS.prof, id, { c1: 1 })).rejects.toThrow('não está mais com você')
      await expect(rpc(IDS.prof, 'nivelamento_decidir', [id, 'reprovado'])).rejects.toThrow('já foi liberado')
      await rpc(IDS.org, 'nivelamento_liberar', [niv, false])
      await expect(rpc(IDS.a, 'nivelamento_resultado', [id])).rejects.toThrow('ainda não')
    })

    it('quem examina também pode ser aluno, e não vê o próprio resultado antes', async () => {
      await examinador('ini1', IDS.a, [COND])
      const id = await naBanca('ini2')
      await ficha(IDS.prof2, id, NOTAS, true)
      await rpc(IDS.prof2, 'nivelamento_decidir', [id, 'reprovado'])
      await expect(rpc(IDS.a, 'nivelamento_resultado', [id])).rejects.toThrow('ainda não')
      expect(await rpc(IDS.a, 'nivelamento_minhas_fichas', [niv])).toMatchObject({ avaliacoes: [] })
    })

    it('ninguém lê nem escreve inscrição e ficha direto na tabela', async () => {
      await naBanca('ini1')
      for (const uid of [IDS.a, IDS.prof, IDS.org, null])
        await como(uid, async () => {
          for (const t of ['nivelamento_inscricoes', 'nivelamento_fichas'])
            expect((await db.query(`select 1 from ${t}`)).rows).toHaveLength(0)
          await db.query(`update nivelamento_inscricoes set veredito = 'aprovado'`)
        })
      expect((await db.query(`select veredito from nivelamento_inscricoes`)).rows).toEqual([{ veredito: null }])
      // As critérios do exame também não: só a organização
      await como(IDS.a, async () => {
        expect((await db.query(`select 1 from nivelamento_exames`)).rows).toHaveLength(0)
      })
      await expect(rpc(null, 'nivelamentos_ver')).rejects.toThrow('permission denied')
      await expect(rpc(IDS.a, 'nivelamento_sortear', [exame.ini1, IDS.a, COND])).rejects.toThrow('permission denied')
    })
  })

  describe('organização', () => {
    it('só ela cria, e o examinador ganha o cargo', async () => {
      await expect(rpc(IDS.a, 'nivelamento_salvar', ['{}'])).rejects.toThrow('Só a organização')
      await expect(rpc(IDS.a, 'nivelamento_examinador', [exame.ini1, IDS.a, [COND]])).rejects.toThrow('Só a organização')
      await examinador('ini1', IDS.prof, [COND])
      await examinador('ini1', IDS.prof, [])
      expect((await db.query(`select cargo from profile_cargos where user_id = $1`, [IDS.prof])).rows).toEqual([
        { cargo: 'Examinador(a)' },
      ])
      expect((await db.query(`select 1 from nivelamento_examinadores`)).rows).toHaveLength(0)
    })

    it('monta, troca e desfaz duplas sem deixar ninguém em duas', async () => {
      await expect(rpc(IDS.a, 'nivelamento_dupla', [exame.ini1, IDS.a, IDS.b, null])).rejects.toThrow('Só a organização')
      await expect(dupla('ini1', IDS.prof, IDS.prof)).rejects.toThrow('duas pessoas')
      await dupla('ini1', IDS.prof, IDS.prof2)
      await dupla('ini1', PROF3, PROF4)
      expect(await duplas('ini1')).toEqual({ 1: [IDS.prof, IDS.prof2], 2: [PROF3, PROF4] })
      expect((await db.query(`select 1 from profile_cargos where cargo = 'Examinador(a)'`)).rows).toHaveLength(4)
      // Troca uma pessoa: o número fica, e quem saiu continua no exame sem dupla
      await dupla('ini1', IDS.prof, IDS.a, 1)
      expect(await duplas('ini1')).toEqual({ 0: [IDS.prof2], 1: [IDS.prof, IDS.a], 2: [PROF3, PROF4] })
      // Puxar alguém de outra dupla desfaz a outra, e o número dela volta a valer
      await dupla('ini1', IDS.prof, PROF4, 1)
      expect(await duplas('ini1')).toMatchObject({ 1: [IDS.prof, PROF4], 2: [PROF3] })
      await dupla('ini1', PROF3, IDS.prof2)
      expect(await duplas('ini1')).toEqual({ 0: [IDS.a], 1: [IDS.prof, PROF4], 2: [PROF3, IDS.prof2] })
      // Trocar as funções dentro da mesma dupla também vale
      await dupla('ini1', PROF4, IDS.prof, 1)
      expect((await duplas('ini1'))[1]).toEqual([PROF4, IDS.prof])
    })

    it('não tira exame com inscritos nem troca a ficha de quem já foi chamado', async () => {
      const nova = { ...FICHA, conceitos: [FICHA.conceitos[0]] }
      const total = async () =>
        (await db.query<{ n: number }>(`select jsonb_array_length(ficha -> 'conceitos') as n from nivelamento_exames`))
          .rows
      const so = (ficha: object | null) => salvar({ id: niv }, [{ nivel: 'ini2', hora: '', banca: 'um', ficha }])
      await examinador('ini2', IDS.prof, [CONDZ])
      const id = await inscrever(IDS.a, 'ini1', COND)
      await expect(so(FICHA)).rejects.toThrow('já tem gente inscrita')
      await rpc(IDS.a, 'nivelamento_desistir', [id])
      await so(nova)
      expect(await total()).toEqual([{ n: 1 }])
      await so(null) // sem ficha = mantém
      expect(await total()).toEqual([{ n: 1 }])
      await inscrever(IDS.a, 'ini2', COND)
      await foto(IDS.a)
      await chamar('ini2')
      await so(FICHA)
      expect(await total()).toEqual([{ n: 1 }])
    })
  })
})
