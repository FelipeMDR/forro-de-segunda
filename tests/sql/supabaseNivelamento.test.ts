import type { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, it, vi } from 'vitest'
import { bancoComMigracao, comoUsuario, IDS, pessoa } from './banco'

/**
 * A `SupabaseApi` de verdade contra as funções da migração 053: o cliente
 * falso chama cada função pelos NOMES dos parâmetros, como o PostgREST.
 * Um nome trocado de um dos lados só apareceria no dia do nivelamento.
 */
let db: PGlite
let quem: string

async function chamarComoPostgrest(funcao: string, args: Record<string, unknown> = {}) {
  await comoUsuario(db, quem)
  await db.exec('set role authenticated')
  try {
    const nomes = Object.keys(args)
    const valores = nomes.map((n) => {
      const v = args[n]
      return v && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : v
    })
    const lista = nomes.map((n, i) => n + ' => $' + (i + 1)).join(', ')
    const { rows } = await db.query<{ r: unknown }>('select ' + funcao + '(' + lista + ') as r', valores)
    return { data: rows[0].r, error: null }
  } catch (e) {
    const { code, message } = e as { code: string; message: string }
    return { data: null, error: { code, message } }
  } finally {
    await db.exec('reset role')
  }
}

const sbFalso = {
  auth: { getSession: async () => ({ data: { session: { user: { id: quem } } } }) },
  rpc: chamarComoPostgrest as (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>,
}
vi.mock('@supabase/supabase-js', () => ({ createClient: () => sbFalso }))

const MIGRACAO = readFileSync(
  fileURLToPath(new URL('../../supabase/migracoes/053-dia-do-nivelamento.sql', import.meta.url)),
  'utf8',
)

it('o dia inteiro pela SupabaseApi, da criação ao resultado', async () => {
  const { SupabaseApi } = await import('../../src/lib/supabaseApi')
  db = await bancoComMigracao()
  await db.exec(MIGRACAO)
  await pessoa(db, IDS.org, 'Olga', { organizador: true })
  await pessoa(db, IDS.a, 'Ana')
  await pessoa(db, IDS.b, 'Bia')
  await pessoa(db, IDS.prof, 'Paulo')
  await pessoa(db, IDS.prof2, 'Rita')
  const { rows } = await db.query<{ d: string }>('select nivelamento_hoje()::text as d')
  const hoje = rows[0].d
  const api = new SupabaseApi()
  const ficha = {
    conceitos: [{ id: 'c1', grupo: '', nome: 'Um', descricao: '' }],
    corte: { reprova: '1', conversa: '', conversa2: '' },
    estrelas: [],
  }

  quem = IDS.org
  const id = await api.salvarNivelamento({
    nome: 'Março',
    data: hoje,
    inscricoes_de: hoje,
    inscricoes_ate: hoje,
    exames: [
      { nivel: 'ini1', hora: '', banca: 'dupla', ficha },
      { nivel: 'av', hora: '', banca: 'todos', ficha },
    ],
  })
  const [exame, final] = (await api.filaNivelamento(id)).exames
  await api.definirExaminador(exame.id, IDS.prof, ['Condutor(a)'])
  await api.definirDupla(exame.id, IDS.prof, IDS.a)
  await api.definirDupla(exame.id, IDS.prof, IDS.prof2, 1)
  await api.definirExaminador(exame.id, IDS.a, [])
  expect((await api.filaNivelamento(id)).exames[0].examinadores).toMatchObject([
    { nome: 'Paulo', papeis: ['Condutor(a)'], dupla: 1 },
    { nome: 'Rita', papeis: ['Conduzido(a)'], dupla: 1 },
  ])
  await api.adicionarNaFila(exame.id, IDS.b, 'Condutor(a)')

  await api.convidarExameFinal(final.id, IDS.a, 'Condutor(a)')
  quem = IDS.a
  const convite = (await api.listNivelamentos())[0].inscricoes[0]
  expect(convite).toMatchObject({ situacao: 'convidado', convite: { por: { nome: 'Olga' } } })
  await api.responderConvite(convite.id, true)
  await api.responderConvite(convite.id, false)
  quem = IDS.org
  expect((await api.filaNivelamento(id)).exames[1].inscricoes).toMatchObject([{ nome: 'Ana', situacao: 'recusou' }])
  await api.convidarExameFinal(final.id, IDS.a, null)

  quem = IDS.a
  await api.inscreverNivelamento(exame.id, 'Condutor(a)')
  const [visto] = await api.listNivelamentos()
  await api.desistirNivelamento(visto.inscricoes[0].id)
  await api.inscreverNivelamento(exame.id, 'Conduzido(a)')
  await expect(api.filaNivelamento(id)).rejects.toThrow('mesa')

  quem = IDS.org
  const chamada = await api.chamarNivelamento(exame.id)
  await api.moverNaFila(chamada, 'ausente')
  await api.moverNaFila(chamada, 'chegou')
  expect(await api.chamarNivelamento(exame.id, chamada)).toBe(chamada)

  await api.moverNaFila(chamada, 'voltar')
  await api.encerrarExame(exame.id, true)
  expect((await api.listNivelamentos())[0].exames).toMatchObject([{ etapa: 'acabou' }, { etapa: 'agora' }])
  await expect(api.chamarNivelamento(exame.id)).rejects.toThrow('já acabou')
  await api.encerrarExame(exame.id, false)
  await api.chamarNivelamento(exame.id, chamada)

  quem = IDS.prof
  await api.disponivelNivelamento(id, false)
  await api.salvarFichaNivelamento(chamada, { c1: 3 }, 'Boa', true)
  await api.decidirNivelamento(chamada, 'aprovado')
  expect(await api.minhasFichasNivelamento(id)).toMatchObject({
    disponivel: false,
    agora: 'ini1',
    exames: [{ parceiro: { nome: 'Rita', disponivel: true }, sem_dupla: false }],
    avaliacoes: [{ veredito: 'aprovado', fichas: [{ notas: { c1: 3 } }, { notas: { c1: 3 } }] }],
  })

  quem = IDS.org
  await api.liberarNivelamento(id, true)
  quem = IDS.b
  expect(await api.nivelamentosDoPerfil(IDS.b)).toMatchObject([{ nivel: 'ini1', com_resultado: true }])
  expect(await api.resultadoNivelamento(chamada)).toMatchObject({ veredito: 'aprovado', nome: 'Março' })
  quem = IDS.a
  expect(await api.nivelamentosDoPerfil(IDS.b)).toMatchObject([{ com_resultado: false }])
  await expect(api.resultadoNivelamento(chamada)).rejects.toThrow('disponível')
})

it('sem a migração, a API diz qual falta', async () => {
  const { SupabaseApi } = await import('../../src/lib/supabaseApi')
  sbFalso.rpc = async () => ({ data: null, error: { code: 'PGRST202', message: 'not found' } })
  await expect(new SupabaseApi().listNivelamentos()).rejects.toThrow('053')
  sbFalso.rpc = chamarComoPostgrest
})
