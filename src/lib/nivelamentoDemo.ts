import { toISODate } from './dates'
import {
  CARGO_EXAMINADOR,
  fichaDoPlano,
  inscricoesAbertas,
  ordemExame,
  podeResponder,
  podeSomarNivel,
  porConvite,
  semDecisao,
  type AcaoFila,
  type Etapa,
  type ExameResumo,
  type FichaModelo,
  type FilaNivelamento,
  type InscricaoFila,
  type MembroBanca,
  type MinhasFichas,
  type Nivelamento,
  type NivelamentoInput,
  type NivelamentoPerfil,
  type NivelExame,
  type Nota,
  type Notas,
  type PessoaNivelamento,
  type ResultadoNivelamento,
  type SituacaoInscricao,
  type TipoBanca,
  type Veredito,
} from './nivelamento'
import type { ItemPlano } from './planejamento'
import { somaDias } from './trilha'
import type { PapelDanca } from './types'
import { novoId } from './uuid'

/**
 * O dia do nivelamento no modo demonstração. Espelha as funções da
 * migração 053, com alunos e examinadores fictícios que avaliam sozinhos.
 */
export interface EstadoNivelamento {
  /** Fila e examinadores inventados: não são contas do demo. */
  pessoas: PessoaNivelamento[]
  nivelamentos: Array<
    Pick<Nivelamento, 'id' | 'nome' | 'data' | 'inscricoes_de' | 'inscricoes_ate' | 'resultado_em'> & { mesa: string[] }
  >
  exames: Array<Omit<ExameResumo, 'etapa'> & { nivelamento_id: string; ficha: FichaModelo; encerrado: boolean }>
  examinadores: Array<{
    exame_id: string
    user_id: string
    papeis: PapelDanca[]
    disponivel: boolean
    dupla: number | null
  }>
  inscricoes: Array<{
    id: string
    exame_id: string
    user_id: string
    papel_danca: PapelDanca
    situacao: SituacaoInscricao
    chegou_em: string | null
    chamado_em: string | null
    veredito: Veredito | null
    /** Exame final: quem da organização chamou, e quando. */
    convite?: { em: string; por: string }
  }>
  fichas: Array<{
    inscricao_id: string
    user_id: string
    funcao: MembroBanca['funcao']
    notas: Notas
    observacao: string | null
    enviada: boolean
  }>
}

const CONDUTOR: PapelDanca = 'Condutor(a)'
const CONDUZIDO: PapelDanca = 'Conduzido(a)'
/** Quanto os examinadores fictícios levam para avaliar alguém. */
const AVALIACAO_FICTICIA_MS = 25_000

export function semearNivelamento(
  itens: ItemPlano[],
  quem: { organizadora: string; aluna: string },
): EstadoNivelamento {
  const hoje = toISODate(new Date())
  const e: EstadoNivelamento = {
    pessoas: [], nivelamentos: [], exames: [], examinadores: [], inscricoes: [], fichas: [],
  }
  const pessoa = (nome: string) => {
    const user_id = novoId()
    e.pessoas.push({ user_id, nome, avatar_url: null })
    return user_id
  }
  const evento = (nome: string, data: string, resultado_em: string | null) => {
    const id = novoId()
    e.nivelamentos.push({
      id, nome, data, resultado_em,
      inscricoes_de: somaDias(data, -6), inscricoes_ate: data, mesa: [],
    })
    return id
  }
  const exame = (nivelamento_id: string, nivel: NivelExame, hora: string, banca: TipoBanca) => {
    const id = novoId()
    e.exames.push({ id, nivelamento_id, nivel, hora, banca, ficha: fichaDoPlano(itens, nivel)!, encerrado: false })
    return id
  }
  const inscrito = (
    exame_id: string,
    user_id: string,
    papel_danca: PapelDanca,
    minutos: number | null,
  ) => {
    const id = novoId()
    e.inscricoes.push({
      id, exame_id, user_id, papel_danca,
      situacao: minutos === null ? 'inscrito' : 'na_fila',
      chegou_em: minutos === null ? null : new Date(Date.now() - minutos * 60_000).toISOString(),
      chamado_em: null,
      veredito: null,
    })
    return id
  }

  const rita = pessoa('Rita Zabumba')
  const ze = pessoa('Zé Triângulo')
  const lurdes = pessoa('Lurdes Ciranda')
  const rosa = pessoa('Rosa Fulô')
  const chico = pessoa('Chico Baião')

  // O de hoje: fila formada, com a organizadora entre os examinadores
  const atual = evento('Nivelamento demo', hoje, null)
  const ini1 = exame(atual, 'ini1', '09:00', 'dupla')
  const ini2 = exame(atual, 'ini2', '10:00', 'dupla')
  const av = exame(atual, 'av', '11:00', 'todos')
  const naEquipe = (exame_id: string, user_id: string, papeis: PapelDanca[], dupla: number | null = null) =>
    e.examinadores.push({ exame_id, user_id, papeis, disponivel: true, dupla })
  const duplas = (exame_id: string, lista: Array<[string, string]>) =>
    lista.forEach(([condutor, conduzido], i) => {
      naEquipe(exame_id, condutor, [CONDUTOR], i + 1)
      naEquipe(exame_id, conduzido, [CONDUZIDO], i + 1)
    })
  duplas(ini1, [[quem.organizadora, rita], [ze, lurdes]])
  duplas(ini2, [[chico, rosa]])
  naEquipe(av, quem.organizadora, [CONDUTOR, CONDUZIDO])
  naEquipe(av, rosa, [CONDUZIDO])
  naEquipe(av, chico, [CONDUTOR])
  inscrito(ini1, pessoa('Bento Sanfona'), CONDUTOR, 40)
  inscrito(ini1, pessoa('Lia Ganzá'), CONDUZIDO, 32)
  inscrito(ini1, pessoa('Tonho Agogô'), CONDUTOR, 21)
  inscrito(ini1, pessoa('Nina Xaxado'), CONDUZIDO, null)
  inscrito(ini2, pessoa('Caio Pandeiro'), CONDUTOR, 18)
  inscrito(ini2, pessoa('Duda Rabeca'), CONDUZIDO, 9)
  const convidar = (inscricao: string, resposta?: 'convidado') =>
    Object.assign(e.inscricoes.find((x) => x.id === inscricao)!, {
      convite: { em: new Date(Date.now() - 2 * 86_400_000).toISOString(), por: quem.organizadora },
      ...(resposta && { situacao: resposta }),
    })
  convidar(inscrito(av, pessoa('Iara Viola'), CONDUZIDO, 27))
  convidar(inscrito(av, quem.aluna, CONDUZIDO, null), 'convidado')

  // Um que já passou, com o resultado da aluna de exemplo liberado
  const antigo = evento('Nivelamento anterior', somaDias(hoje, -20), new Date(Date.now() - 20 * 86_400_000).toISOString())
  const feito = inscrito(exame(antigo, 'ini2', '10:00', 'dupla'), quem.aluna, CONDUZIDO, null)
  const i = e.inscricoes.find((x) => x.id === feito)!
  Object.assign(i, { situacao: 'avaliado', veredito: 'aprovado', chamado_em: `${somaDias(hoje, -20)}T13:00:00Z` })
  const conceitos = e.exames.find((x) => x.id === i.exame_id)!.ficha.conceitos
  for (const [user_id, funcao] of [[chico, 'dancando'], [rosa, 'de_fora']] as const)
    e.fichas.push({
      inscricao_id: feito, user_id, funcao, enviada: true,
      notas: Object.fromEntries(conceitos.map((c, n) => [c.id, (n === 0 ? 3 : 2) as Nota])),
      observacao: 'Ritmo muito firme! Agora é soltar o abraço nos giros e curtir mais a música.',
    })
  return e
}

export class NivelamentoDemo {
  constructor(
    private e: EstadoNivelamento,
    private ctx: {
      uid: string
      organizador: (uid: string) => boolean
      perfil: (uid: string) => (PessoaNivelamento & { cargos: string[] }) | undefined
      fezCheckinHoje: (uid: string) => boolean
    },
  ) {}

  private hoje = toISODate(new Date())

  private pessoa(uid: string): PessoaNivelamento {
    const p = this.ctx.perfil(uid) ?? this.e.pessoas.find((x) => x.user_id === uid)
    return { user_id: uid, nome: p?.nome ?? 'Alguém', avatar_url: p?.avatar_url ?? null }
  }
  private get org() {
    return this.ctx.organizador(this.ctx.uid)
  }
  private evento(id: string) {
    const n = this.e.nivelamentos.find((x) => x.id === id)
    if (!n) throw new Error('Esse nivelamento não existe mais')
    return n
  }
  private exame(id: string) {
    const x = this.e.exames.find((y) => y.id === id)
    if (!x) throw new Error('Esse nivelamento não existe mais')
    return x
  }
  private inscricao(id: string) {
    const i = this.e.inscricoes.find((x) => x.id === id)
    if (!i) throw new Error('Essa inscrição não existe mais')
    const exame = this.exame(i.exame_id)
    return { i, exame, evento: this.evento(exame.nivelamento_id) }
  }
  /** Na ordem do dia, como `nivelamento_etapas`: pela hora, se todos têm; senão, pelo nível. */
  private examesDe(nivelamentoId: string) {
    const exames = this.e.exames.filter((x) => x.nivelamento_id === nivelamentoId)
    const porHora = exames.every((x) => x.hora)
    return exames.sort(
      (a, b) => (porHora ? a.hora.localeCompare(b.hora) : 0) || ordemExame(a.nivel) - ordemExame(b.nivel),
    )
  }
  private etapa(exame: EstadoNivelamento['exames'][number]): Etapa {
    if (exame.encerrado) return 'acabou'
    return this.examesDe(exame.nivelamento_id).find((x) => !x.encerrado) === exame ? 'agora' : 'depois'
  }
  private fichasDe(inscricaoId: string) {
    return this.e.fichas.filter((f) => f.inscricao_id === inscricaoId)
  }
  private bancaDe(inscricaoId: string): MembroBanca[] {
    return this.fichasDe(inscricaoId).map((f) => ({
      ...this.pessoa(f.user_id), funcao: f.funcao, enviada: f.enviada,
    }))
  }
  private filaDe(exameId: string) {
    return this.e.inscricoes
      .filter((i) => i.exame_id === exameId && i.situacao === 'na_fila')
      .sort((a, b) => a.chegou_em!.localeCompare(b.chegou_em!))
  }
  private ocupado(uid: string, nivelamentoId: string) {
    const exames = new Set(this.examesDe(nivelamentoId).map((x) => x.id))
    return this.e.inscricoes.some(
      (i) =>
        exames.has(i.exame_id) && i.situacao === 'chamado' &&
        (i.user_id === uid || this.fichasDe(i.id).some((f) => f.user_id === uid)),
    )
  }
  private ehMesa(nivelamentoId: string) {
    return this.org || this.evento(nivelamentoId).mesa.includes(this.ctx.uid)
  }
  private exigeMesa(n: { id: string; resultado_em: string | null }) {
    if (!this.ehMesa(n.id)) throw new Error('Só a mesa do nivelamento mexe na fila')
    if (n.resultado_em) throw new Error('O resultado já foi liberado')
  }
  private exigeOrg() {
    if (!this.org) throw new Error('Só a organização cuida do nivelamento')
  }

  /** As bancas só de fictícios se avaliam sozinhas depois de um tempo. */
  private avancarFicticios() {
    for (const i of this.e.inscricoes) {
      if (i.situacao !== 'chamado') continue
      const fichas = this.fichasDe(i.id)
      if (fichas.some((f) => this.ctx.perfil(f.user_id))) continue
      if (Date.now() - new Date(i.chamado_em!).getTime() < AVALIACAO_FICTICIA_MS) continue
      fichas.forEach((f) => this.responder(f))
      i.situacao = 'avaliado'
      i.veredito = i.papel_danca === CONDUTOR ? 'aprovado' : 'reprovado'
    }
  }
  private responder(f: EstadoNivelamento['fichas'][number]) {
    const { exame } = this.inscricao(f.inscricao_id)
    f.notas = Object.fromEntries(exame.ficha.conceitos.map((c, n) => [c.id, ((n % 2) + 2) as Nota]))
    f.enviada = true
  }

  ver(): Nivelamento[] {
    const { uid } = this.ctx
    this.avancarFicticios()
    return [...this.e.nivelamentos]
      .sort((a, b) => b.data.localeCompare(a.data))
      .map(({ mesa: _mesa, ...n }) => {
        const exames = this.examesDe(n.id)
        return {
          ...n,
          sou_mesa: this.ehMesa(n.id),
          examino: this.e.examinadores.some((x) => x.user_id === uid && exames.some((y) => y.id === x.exame_id)),
          exames: exames.map((x) => ({ id: x.id, nivel: x.nivel, hora: x.hora, banca: x.banca, etapa: this.etapa(x) })),
          inscricoes: exames.flatMap((x) =>
            this.e.inscricoes
              .filter((i) => i.exame_id === x.id && i.user_id === uid)
              .map((i) => ({
                id: i.id, exame_id: i.exame_id, papel_danca: i.papel_danca, situacao: i.situacao,
                na_frente: i.situacao === 'na_fila' ? this.filaDe(x.id).indexOf(i) : null,
                banca: i.situacao === 'chamado' ? this.bancaDe(i.id) : [],
                veredito: n.resultado_em ? i.veredito : null,
                convite: i.convite ? { em: i.convite.em, por: this.pessoa(i.convite.por) } : null,
              })),
          ),
        }
      })
  }

  inscrever(exameId: string, papel: PapelDanca) {
    const { uid } = this.ctx
    const exame = this.exame(exameId)
    const n = this.evento(exame.nivelamento_id)
    if (porConvite(exame)) throw new Error('O exame final é por convite da organização')
    if (!inscricoesAbertas(n, this.hoje)) throw new Error('As inscrições não estão abertas')
    if (exame.encerrado) throw new Error('Esse exame já acabou. Fale com a mesa.')
    const minhas = this.examesDe(n.id).flatMap((x) =>
      this.e.inscricoes.filter((i) => i.exame_id === x.id && i.user_id === uid).map((i) => ({ i, nivel: x.nivel })),
    )
    const ja = minhas.find((m) => m.nivel === exame.nivel)?.i
    if (ja) {
      if (ja.situacao !== 'inscrito') throw new Error('Você já fez o check-in nesse exame')
      ja.papel_danca = papel
      return
    }
    if (!podeSomarNivel(minhas.filter((m) => !porConvite(m)).map((m) => m.nivel), exame.nivel))
      throw new Error('Dá para se inscrever em até dois níveis seguidos')
    this.novaInscricao(exameId, uid, papel, n.data === this.hoje && this.ctx.fezCheckinHoje(uid))
  }
  private novaInscricao(exame_id: string, user_id: string, papel_danca: PapelDanca, naFila: boolean) {
    this.e.inscricoes.push({
      id: novoId(), exame_id, user_id, papel_danca,
      situacao: naFila ? 'na_fila' : 'inscrito',
      chegou_em: naFila ? new Date().toISOString() : null,
      chamado_em: null, veredito: null,
      ...(porConvite(this.exame(exame_id)) && { convite: { em: new Date().toISOString(), por: this.ctx.uid } }),
    })
  }

  convidar(exameId: string, userId: string, papel: PapelDanca | null) {
    if (!this.org) throw new Error('Só a organização convida para o exame final')
    const exame = this.exame(exameId)
    if (!porConvite(exame)) throw new Error('Só o exame final é por convite')
    if (exame.encerrado || this.evento(exame.nivelamento_id).resultado_em) throw new Error('O exame final já acabou')
    const atual = this.e.inscricoes.find((i) => i.exame_id === exameId && i.user_id === userId)
    if (papel === null) {
      if (!atual || ['chamado', 'avaliado'].includes(atual.situacao))
        throw new Error('Essa pessoa já foi chamada para o exame')
    } else if (atual && atual.situacao !== 'recusou') throw new Error('Essa pessoa já foi convidada')
    this.e.inscricoes = this.e.inscricoes.filter((i) => i !== atual)
    if (papel === null) return
    this.novaInscricao(exameId, userId, papel, false)
    this.e.inscricoes[this.e.inscricoes.length - 1].situacao = 'convidado'
  }

  responderConvite(id: string, vai: boolean) {
    const { uid } = this.ctx
    const n = this.ver().find((x) => x.inscricoes.some((i) => i.id === id && i.convite))
    if (!n) throw new Error('Esse convite não existe mais')
    if (!podeResponder(n, n.inscricoes.find((i) => i.id === id)!, this.hoje)) throw new Error('O exame final já acabou')
    const { i } = this.inscricao(id)
    if (!(vai ? ['convidado', 'recusou'] : ['convidado', 'inscrito', 'na_fila']).includes(i.situacao))
      throw new Error('Esse convite já foi respondido. Fale com a organização.')
    const chegou = vai && n.data === this.hoje && this.ctx.fezCheckinHoje(uid)
    i.situacao = !vai ? 'recusou' : chegou ? 'na_fila' : 'inscrito'
    i.chegou_em = chegou ? new Date().toISOString() : null
  }

  desistir(id: string) {
    const { i, exame } = this.inscricao(id)
    if (i.user_id !== this.ctx.uid || porConvite(exame) || !['inscrito', 'na_fila'].includes(i.situacao))
      throw new Error('Essa inscrição não pode mais ser cancelada pelo app')
    this.e.inscricoes = this.e.inscricoes.filter((x) => x !== i)
  }

  /** O gatilho da foto do dia. */
  aoFazerCheckin() {
    for (const i of this.e.inscricoes) {
      if (i.user_id !== this.ctx.uid || !['inscrito', 'convidado'].includes(i.situacao)) continue
      const { evento } = this.inscricao(i.id)
      if (evento.data !== this.hoje || evento.resultado_em) continue
      i.situacao = 'na_fila'
      i.chegou_em = new Date().toISOString()
    }
  }

  fila(id: string): FilaNivelamento {
    const { mesa, ...n } = this.evento(id)
    if (!this.ehMesa(id)) throw new Error('Só a mesa do nivelamento vê a fila')
    this.avancarFicticios()
    return {
      ...n,
      mesa: mesa.map((u) => this.pessoa(u)),
      exames: this.examesDe(id).map((x) => ({
        id: x.id, nivel: x.nivel, hora: x.hora, banca: x.banca, etapa: this.etapa(x),
        conceitos: x.ficha.conceitos.length,
        examinadores: this.e.examinadores
          .filter((y) => y.exame_id === x.id)
          .map((y) => ({
            ...this.pessoa(y.user_id), papeis: y.papeis, disponivel: y.disponivel,
            ocupado: this.ocupado(y.user_id, id), dupla: y.dupla,
          }))
          .sort((a, b) => a.nome.localeCompare(b.nome)),
        inscricoes: this.e.inscricoes
          .filter((i) => i.exame_id === x.id)
          .map(
            (i): InscricaoFila => ({
              ...this.pessoa(i.user_id), id: i.id, papel_danca: i.papel_danca, situacao: i.situacao,
              chegou_em: i.chegou_em, chamado_em: i.chamado_em, banca: this.bancaDe(i.id),
              veredito: this.org ? i.veredito : null,
            }),
          )
          .sort((a, b) =>
            (a.chegou_em ?? '9').localeCompare(b.chegou_em ?? '9') || a.nome.localeCompare(b.nome),
          ),
      })),
    }
  }

  chamar(exameId: string, inscricaoId?: string): string {
    const exame = this.exame(exameId)
    const n = this.evento(exame.nivelamento_id)
    this.exigeMesa(n)
    if (this.etapa(exame) === 'depois') throw new Error('O exame anterior ainda não acabou')
    if (exame.encerrado) throw new Error('Esse exame já acabou. Reabra para chamar mais alguém.')
    const fila = this.filaDe(exameId).filter(
      (i) => (!inscricaoId || i.id === inscricaoId) && !this.ocupado(i.user_id, n.id),
    )
    for (const i of fila) {
      const banca = this.sortear(exame, i.user_id, i.papel_danca)
      if (!banca) continue
      for (const [user_id, funcao] of banca)
        this.e.fichas.push({ inscricao_id: i.id, user_id, funcao, notas: {}, observacao: null, enviada: false })
      i.situacao = 'chamado'
      i.chamado_em = new Date().toISOString()
      return i.id
    }
    throw new Error(
      fila.length ? 'Nenhuma banca livre agora para quem está esperando' : 'Não tem ninguém para chamar nessa fila',
    )
  }

  /** Espelha `nivelamento_sortear`: as duplas são fixas, e quem avaliou menos vem antes. */
  private sortear(
    exame: EstadoNivelamento['exames'][number], aluno: string, papel: PapelDanca,
  ): Array<[string, MembroBanca['funcao']]> | null {
    const oposto = papel === CONDUTOR ? CONDUZIDO : CONDUTOR
    const carga = (u: string) => this.e.fichas.filter((f) => f.user_id === u).length
    const livres = this.e.examinadores.filter(
      (x) =>
        x.exame_id === exame.id && x.disponivel && x.user_id !== aluno &&
        !this.ocupado(x.user_id, exame.nivelamento_id),
    )
    const dancam = livres.filter((x) => x.papeis.includes(oposto))
    const opcoes =
      exame.banca === 'dupla'
        ? dancam.flatMap((d) =>
            livres
              .filter((f) => d.dupla !== null && f.dupla === d.dupla && f.papeis.includes(papel))
              .map((f) => [d.user_id, f.user_id]),
          )
        : dancam.map((d) => [d.user_id])
    const [escolhida] = opcoes
      .map((quem) => ({ quem, peso: quem.reduce((s, u) => s + carga(u), 0) + Math.random() / 2 }))
      .sort((a, b) => a.peso - b.peso)
    if (!escolhida) return null
    const [danca, ...fora] = escolhida.quem
    const outros = exame.banca === 'todos' ? livres.map((x) => x.user_id).filter((u) => u !== danca) : fora
    return [[danca, 'dancando'], ...outros.map((u): [string, 'de_fora'] => [u, 'de_fora'])]
  }

  mover(id: string, acao: AcaoFila) {
    const { i, evento } = this.inscricao(id)
    this.exigeMesa(evento)
    if (this.fichasDe(id).some((f) => f.enviada)) throw new Error('A avaliação dessa pessoa já foi enviada')
    const de: Record<AcaoFila, SituacaoInscricao[]> = {
      chegou: ['inscrito', 'convidado', 'recusou', 'ausente'], voltar: ['chamado'], ausente: ['na_fila', 'chamado'],
    }
    if (!de[acao].includes(i.situacao))
      throw new Error('Essa pessoa já mudou de situação. Confira a fila de novo.')
    if (acao === 'chegou') i.chegou_em = new Date().toISOString()
    else this.e.fichas = this.e.fichas.filter((f) => f.inscricao_id !== id)
    if (acao !== 'ausente') i.chamado_em = null
    i.situacao = acao === 'ausente' ? 'ausente' : 'na_fila'
  }

  adicionar(exameId: string, userId: string, papel: PapelDanca) {
    const exame = this.exame(exameId)
    const n = this.evento(exame.nivelamento_id)
    this.exigeMesa(n)
    if (porConvite(exame) && !this.org) throw new Error('Só a organização convida para o exame final')
    if (exame.encerrado) throw new Error('Esse exame já acabou. Reabra para inscrever mais alguém.')
    if (porConvite(exame) && n.data !== this.hoje) return this.convidar(exameId, userId, papel)
    if (this.e.inscricoes.some((i) => i.exame_id === exameId && i.user_id === userId))
      throw new Error('Essa pessoa já está nesse exame')
    this.novaInscricao(exameId, userId, papel, n.data === this.hoje)
  }

  encerrar(exameId: string, sim: boolean) {
    const exame = this.exame(exameId)
    this.exigeMesa(this.evento(exame.nivelamento_id))
    this.avancarFicticios()
    const doDia = this.examesDe(exame.nivelamento_id).map((x) => x.id)
    if (this.e.inscricoes.some((i) => i.situacao === 'chamado' && doDia.includes(i.exame_id)))
      throw new Error('Ainda tem gente sendo avaliada. Espere terminar.')
    if (sim && this.etapa(exame) === 'depois') throw new Error('Esse exame ainda não começou')
    exame.encerrado = sim
  }

  minhasFichas(id: string): MinhasFichas {
    const { uid } = this.ctx
    const n = this.evento(id)
    const grupos = this.e.examinadores.filter((x) => x.user_id === uid)
    const minhas = this.e.fichas.filter((f) => f.user_id === uid).map((f) => this.inscricao(f.inscricao_id).i)
    const exames = this.examesDe(id).filter(
      (x) => grupos.some((g) => g.exame_id === x.id) || minhas.some((i) => i.exame_id === x.id),
    )
    if (exames.length === 0) throw new Error('Você não está entre os examinadores desse nivelamento')
    return {
      nome: n.nome, data: n.data, resultado_em: n.resultado_em,
      disponivel: grupos.some((g) => g.disponivel && exames.some((x) => x.id === g.exame_id)),
      agora: this.examesDe(id).find((x) => !x.encerrado)?.nivel ?? null,
      exames: exames.map((x) => {
        const eu = x.banca === 'dupla' ? grupos.find((g) => g.exame_id === x.id) : undefined
        const par =
          eu?.dupla &&
          this.e.examinadores.find((y) => y.exame_id === x.id && y.dupla === eu.dupla && y.user_id !== uid)
        return {
          id: x.id, nivel: x.nivel, hora: x.hora, banca: x.banca, etapa: this.etapa(x), ficha: x.ficha,
          parceiro: par ? { ...this.pessoa(par.user_id), disponivel: par.disponivel } : null,
          sem_dupla: Boolean(eu && !par),
        }
      }),
      avaliacoes: minhas
        .filter((i) => exames.some((x) => x.id === i.exame_id))
        .sort((a, b) => b.chamado_em!.localeCompare(a.chamado_em!))
        .map((i) => {
          const fichas = this.fichasDe(i.id)
          const abertas = this.exame(i.exame_id).banca !== 'todos' || fichas.every((f) => f.enviada)
          return {
            inscricao_id: i.id, exame_id: i.exame_id, aluno: this.pessoa(i.user_id),
            papel_danca: i.papel_danca, situacao: i.situacao, chamado_em: i.chamado_em, veredito: i.veredito,
            fichas: fichas.map((f) => {
              const pode = abertas || f.user_id === uid
              return {
                ...this.pessoa(f.user_id), funcao: f.funcao, enviada: f.enviada,
                notas: pode ? { ...f.notas } : null, observacao: pode ? f.observacao : null,
              }
            }),
          }
        }),
    }
  }

  salvarFicha(id: string, notas: Notas, observacao: string | null, enviar: boolean) {
    const { i, exame, evento } = this.inscricao(id)
    const minha = this.fichasDe(id).find((f) => f.user_id === this.ctx.uid)
    if (!minha || !['chamado', 'avaliado'].includes(i.situacao) || evento.resultado_em)
      throw new Error('Essa avaliação não está mais com você')
    const alvos = exame.banca === 'dupla' ? this.fichasDe(id) : [minha]
    for (const f of alvos) {
      Object.assign(f.notas, notas)
      if (observacao !== null) f.observacao = observacao
    }
    if (!enviar) return
    const faltam = exame.ficha.conceitos.filter((c) => !minha.notas[c.id]).length
    if (faltam) throw new Error(`Falta dar nota em ${faltam} conceito(s)`)
    alvos.forEach((f) => (f.enviada = true))
    // Os examinadores fictícios da banca respondem na hora
    this.fichasDe(id).filter((f) => !f.enviada && !this.ctx.perfil(f.user_id)).forEach((f) => this.responder(f))
  }

  decidir(id: string, veredito: Veredito) {
    const { i, evento } = this.inscricao(id)
    const fichas = this.fichasDe(id)
    if (!this.org && !fichas.some((f) => f.user_id === this.ctx.uid)) throw new Error('Só quem avaliou decide')
    if (evento.resultado_em) throw new Error('O resultado já foi liberado')
    const enviadas = fichas.filter((f) => f.enviada).length
    if (enviadas === 0 || (enviadas < fichas.length && !this.org))
      throw new Error('Ainda falta ficha para fechar essa avaliação')
    i.situacao = 'avaliado'
    i.veredito = veredito
  }

  disponivel(id: string, sim: boolean) {
    const exames = this.examesDe(id)
    for (const x of this.e.examinadores)
      if (x.user_id === this.ctx.uid && exames.some((y) => y.id === x.exame_id)) x.disponivel = sim
  }

  salvar({ exames, ...dados }: NivelamentoInput): string {
    this.exigeOrg()
    const id = dados.id ?? novoId()
    const saem = this.examesDe(id).filter((x) => !exames.some((y) => y.nivel === x.nivel))
    if (saem.some((x) => this.e.inscricoes.some((i) => i.exame_id === x.id)))
      throw new Error('Não dá para tirar um exame que já tem gente inscrita')
    if (dados.id) Object.assign(this.evento(id), { ...dados, nome: dados.nome.trim() })
    else this.e.nivelamentos.push({ ...dados, id, nome: dados.nome.trim(), resultado_em: null, mesa: [] })
    this.tirarExames(saem.map((x) => x.id))
    for (const { ficha, ...x } of exames) {
      const atual = this.examesDe(id).find((y) => y.nivel === x.nivel)
      if (!atual) {
        this.e.exames.push({ ...x, id: novoId(), nivelamento_id: id, ficha: ficha!, encerrado: false })
        continue
      }
      const avaliando = this.e.fichas.some((f) => this.inscricao(f.inscricao_id).exame === atual)
      Object.assign(atual, x, ficha && !avaliando ? { ficha } : {})
    }
    return id
  }
  private tirarExames(ids: string[]) {
    const some = new Set(ids)
    const inscricoes = new Set(this.e.inscricoes.filter((i) => some.has(i.exame_id)).map((i) => i.id))
    this.e.fichas = this.e.fichas.filter((f) => !inscricoes.has(f.inscricao_id))
    this.e.inscricoes = this.e.inscricoes.filter((i) => !some.has(i.exame_id))
    this.e.examinadores = this.e.examinadores.filter((x) => !some.has(x.exame_id))
    this.e.exames = this.e.exames.filter((x) => !some.has(x.id))
  }

  remover(id: string) {
    this.exigeOrg()
    this.tirarExames(this.examesDe(id).map((x) => x.id))
    this.e.nivelamentos = this.e.nivelamentos.filter((n) => n.id !== id)
  }

  definirExaminador(exameId: string, userId: string, papeis: PapelDanca[]) {
    this.exigeOrg()
    const atual = this.e.examinadores.find((x) => x.exame_id === exameId && x.user_id === userId)
    if (papeis.length === 0) {
      this.e.examinadores = this.e.examinadores.filter((x) => x !== atual)
      return
    }
    this.porNaEquipe(exameId, userId, papeis, null)
  }
  private porNaEquipe(exame_id: string, user_id: string, papeis: PapelDanca[], dupla: number | null) {
    const atual = this.e.examinadores.find((x) => x.exame_id === exame_id && x.user_id === user_id)
    if (atual) Object.assign(atual, { papeis, dupla })
    else this.e.examinadores.push({ exame_id, user_id, papeis, disponivel: true, dupla })
    const perfil = this.ctx.perfil(user_id)
    if (perfil && !perfil.cargos.includes(CARGO_EXAMINADOR)) perfil.cargos.push(CARGO_EXAMINADOR)
  }

  definirDupla(exameId: string, condutorId: string, conduzidoId: string, numero?: number) {
    this.exigeOrg()
    if (condutorId === conduzidoId) throw new Error('A dupla precisa de duas pessoas')
    const outros = this.e.examinadores.filter(
      (x) => x.exame_id === exameId && x.user_id !== condutorId && x.user_id !== conduzidoId,
    )
    let livre = 1
    while (outros.filter((x) => x.dupla === livre).length === 2) livre++
    const n = numero ?? livre
    for (const x of outros) if (x.dupla === n) x.dupla = null
    this.porNaEquipe(exameId, condutorId, [CONDUTOR], n)
    this.porNaEquipe(exameId, conduzidoId, [CONDUZIDO], n)
  }

  definirMesa(id: string, userIds: string[]) {
    this.exigeOrg()
    this.evento(id).mesa = userIds
  }

  liberar(id: string, sim: boolean) {
    this.exigeOrg()
    const abertas = semDecisao(this.fila(id)).length
    if (sim && abertas) throw new Error(`Ainda falta decidir ${abertas} avaliação(ões)`)
    this.evento(id).resultado_em = sim ? new Date().toISOString() : null
  }

  resultado(id: string): ResultadoNivelamento {
    const { i, exame, evento } = this.inscricao(id)
    const { uid } = this.ctx
    const pode =
      i.user_id === uid
        ? Boolean(evento.resultado_em)
        : this.org || this.fichasDe(id).some((f) => f.user_id === uid)
    if (i.situacao !== 'avaliado' || !pode) throw new Error('Esse resultado ainda não está disponível')
    const { corte: _corte, ...ficha } = exame.ficha
    return {
      inscricao_id: id, nome: evento.nome, data: evento.data, nivel: exame.nivel, banca: exame.banca,
      papel_danca: i.papel_danca, veredito: i.veredito!, aluno: this.pessoa(i.user_id), ficha,
      fichas: this.fichasDe(id)
        .filter((f) => f.enviada)
        .map((f) => ({
          ...this.pessoa(f.user_id), funcao: f.funcao, enviada: true, notas: { ...f.notas }, observacao: f.observacao,
        })),
    }
  }

  doPerfil(userId: string): NivelamentoPerfil[] {
    return this.e.inscricoes
      .filter((i) => i.user_id === userId && i.situacao === 'avaliado')
      .map((i) => {
        const { exame, evento } = this.inscricao(i.id)
        return {
          inscricao_id: i.id, nome: evento.nome, data: evento.data, nivel: exame.nivel,
          com_resultado: userId === this.ctx.uid && Boolean(evento.resultado_em),
        }
      })
      .sort((a, b) => b.data.localeCompare(a.data) || ordemExame(b.nivel) - ordemExame(a.nivel))
  }
}
