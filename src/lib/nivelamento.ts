import { doTipo, type DadosPlano, type ItemPlano } from './planejamento'
import { PAPEIS_DANCA, type Badge, type Notificacao, type PapelDanca } from './types'

/**
 * Dia do nivelamento (migração 053): os tipos que a API devolve e as
 * contas que a tela faz. Quem enxerga o quê é decidido no banco.
 */

export const CARGO_EXAMINADOR = 'Examinador(a)'

/** Os quatro exames, do primeiro ao último. A ficha é a da turma ATUAL (`de`). */
export const EXAMES = [
  { nivel: 'ini1', curto: 'Ini 1', de: 'Iniciante 1', para: 'Iniciante 2' },
  { nivel: 'ini2', curto: 'Ini 2', de: 'Iniciante 2', para: 'Intermediário' },
  { nivel: 'inter', curto: 'Inter', de: 'Intermediário', para: 'Avançado' },
  { nivel: 'av', curto: 'Final', de: 'Avançado', para: 'Exame final' },
] as const

export type NivelExame = (typeof EXAMES)[number]['nivel']

export const defExame = (nivel: NivelExame) => EXAMES.find((e) => e.nivel === nivel)!
export const ordemExame = (nivel: NivelExame) => EXAMES.findIndex((e) => e.nivel === nivel)
/** "Iniciante 1 → Iniciante 2" */
export const nomeExame = (nivel: NivelExame) => `${defExame(nivel).de} → ${defExame(nivel).para}`
/** O exame final não tem inscrição: a organização convida, e a pessoa responde. */
export const porConvite = (e: { nivel: NivelExame }) => e.nivel === 'av'
/** Dentro de uma frase: "Iniciante 2", "exame final". */
export const exameNaFrase = (nivel: NivelExame) => (porConvite({ nivel }) ? 'exame final' : defExame(nivel).de)

/** Quem avalia cada pessoa. */
export type TipoBanca = 'um' | 'dupla' | 'todos'
export const BANCAS: Record<TipoBanca, { rotulo: string; descricao: string }> = {
  dupla: { rotulo: 'Dupla', descricao: 'Duplas fixas, montadas por vocês. Um dança, o outro fica de fora. Uma ficha só.' },
  um: { rotulo: 'Só quem dança', descricao: 'Um examinador, na função oposta à do aluno.' },
  todos: { rotulo: 'Todos', descricao: 'O grupo inteiro avalia, cada um com a sua ficha. Vale a nota do meio.' },
}

export type Nota = 1 | 2 | 3
export type Notas = Record<string, Nota>
export type Veredito = 'aprovado' | 'reprovado' | 'conversa'
/** `convidado` e `recusou` só existem no exame final. */
export type SituacaoInscricao = 'convidado' | 'recusou' | 'inscrito' | 'na_fila' | 'chamado' | 'avaliado' | 'ausente'
export type AcaoFila = 'chegou' | 'voltar' | 'ausente'

/** Só o nome: a descrição que existe no planejamento não vai para a ficha. */
export interface Conceito {
  id: string
  grupo: string
  nome: string
}
export type Corte = Pick<DadosPlano['corte'], 'reprova' | 'conversa' | 'conversa2'>
/** Cópia do planejamento feita ao criar o nivelamento. */
export interface FichaModelo {
  conceitos: Conceito[]
  /** Ausente para o aluno: os cortes são assunto da equipe. */
  corte?: Corte | null
  estrelas: Array<{ titulo: string; texto: string }>
}

export interface PessoaNivelamento {
  user_id: string
  nome: string
  avatar_url: string | null
}
export interface MembroBanca extends PessoaNivelamento {
  funcao: 'dancando' | 'de_fora'
  enviada: boolean
}
/** A ficha de um examinador. Notas nulas = ainda não dá para ver (banca de todos). */
export interface FichaAvaliada extends MembroBanca {
  notas: Notas | null
  observacao: string | null
}

/** Um exame por vez: o próximo só começa quando a mesa encerra o de agora. */
export type Etapa = 'depois' | 'agora' | 'acabou'

/** As listas de exames vêm sempre na ordem do dia. */
export interface ExameResumo {
  id: string
  nivel: NivelExame
  hora: string
  banca: TipoBanca
  etapa: Etapa
}

/** O nivelamento como cada pessoa vê: as datas e a própria situação. */
export interface Nivelamento {
  id: string
  nome: string
  data: string // "YYYY-MM-DD"
  inscricoes_de: string
  inscricoes_ate: string
  resultado_em: string | null
  sou_mesa: boolean
  examino: boolean
  exames: ExameResumo[]
  inscricoes: MinhaInscricao[]
}
export interface MinhaInscricao {
  id: string
  exame_id: string
  papel_danca: PapelDanca
  situacao: SituacaoInscricao
  /** Quantos estão antes na fila; null fora dela. */
  na_frente: number | null
  /** Quem está chamando; só enquanto a pessoa está sendo avaliada. */
  banca: MembroBanca[]
  /** Só depois de a organização liberar. */
  veredito: Veredito | null
  /** Quem me chamou para o exame final, e quando. */
  convite: { em: string; por: PessoaNivelamento } | null
}

export interface InscricaoFila extends PessoaNivelamento {
  id: string
  papel_danca: PapelDanca
  situacao: SituacaoInscricao
  chegou_em: string | null
  chamado_em: string | null
  banca: MembroBanca[]
  /** Só para a organização. */
  veredito: Veredito | null
}
export interface ExaminadorFila extends PessoaNivelamento {
  papeis: PapelDanca[]
  disponivel: boolean
  ocupado: boolean
  /** O número da dupla fixa; null = sem dupla. */
  dupla: number | null
}
export interface DuplaFila {
  numero: number
  condutor: ExaminadorFila
  conduzido: ExaminadorFila
}
export interface ExameFila extends ExameResumo {
  conceitos: number
  examinadores: ExaminadorFila[]
  inscricoes: InscricaoFila[]
}
/** O nivelamento inteiro, para a mesa e a organização. */
export interface FilaNivelamento {
  id: string
  nome: string
  data: string
  inscricoes_de: string
  inscricoes_ate: string
  resultado_em: string | null
  mesa: PessoaNivelamento[]
  exames: ExameFila[]
}

export interface Avaliacao {
  inscricao_id: string
  exame_id: string
  aluno: PessoaNivelamento
  papel_danca: PapelDanca
  situacao: SituacaoInscricao
  chamado_em: string | null
  veredito: Veredito | null
  fichas: FichaAvaliada[]
}
export interface MinhasFichas {
  nome: string
  data: string
  resultado_em: string | null
  /** false = em pausa, fora do sorteio. */
  disponivel: boolean
  /** O exame que está valendo, mesmo que não seja um dos meus. */
  agora: NivelExame | null
  exames: ExameQueAvalio[]
  avaliacoes: Avaliacao[]
}
export interface ExameQueAvalio extends ExameResumo {
  ficha: FichaModelo
  /** Com quem faz dupla fixa; null fora dos exames em dupla. */
  parceiro: (PessoaNivelamento & { disponivel: boolean }) | null
  /** O exame é em dupla e ainda falta a sua: fica fora do sorteio. */
  sem_dupla: boolean
}

export interface ResultadoNivelamento {
  inscricao_id: string
  nome: string
  data: string
  nivel: NivelExame
  banca: TipoBanca
  papel_danca: PapelDanca
  veredito: Veredito
  aluno: PessoaNivelamento
  ficha: FichaModelo
  fichas: FichaAvaliada[]
}

export interface NivelamentoPerfil {
  inscricao_id: string
  nome: string
  data: string
  nivel: NivelExame
  /** Só no próprio perfil, com o resultado liberado. */
  com_resultado: boolean
}

export interface NivelamentoInput {
  id?: string
  nome: string
  data: string
  inscricoes_de: string
  inscricoes_ate: string
  /** `ficha` nula = mantém a que já está no exame. */
  exames: Array<Omit<ExameResumo, 'id' | 'etapa'> & { ficha: FichaModelo | null }>
}

// ------------------------------------------------------------------ Ficha

/** "Iniciante 01" e "iniciante 1" são a mesma trilha. */
const chaveTrilha = (t: string) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b0+(?=\d)/g, '').replace(/\s+/g, ' ').trim()

/** A ficha de um exame tirada do planejamento; null se a turma não tem conceitos. */
export function fichaDoPlano(itens: ItemPlano[], nivel: NivelExame): FichaModelo | null {
  const alvo = chaveTrilha(defExame(nivel).de)
  const conceitos = doTipo(itens, 'conceito').filter((c) => chaveTrilha(c.dados.trilha) === alvo)
  if (conceitos.length === 0) return null
  const corte = doTipo(itens, 'corte').find((c) => chaveTrilha(c.dados.trilha) === alvo)?.dados
  return {
    conceitos: conceitos.map(({ id, dados: { grupo, nome } }) => ({ id, grupo, nome })),
    corte: corte ? { reprova: corte.reprova, conversa: corte.conversa, conversa2: corte.conversa2 } : null,
    estrelas: doTipo(itens, 'regra')
      .filter((r) => r.dados.secao === 'estrelas')
      .map((r) => ({ titulo: r.dados.titulo, texto: r.dados.texto })),
  }
}

/** Os conceitos por grupo, na ordem da ficha. */
export function porGrupo(conceitos: Conceito[]): Array<{ grupo: string; conceitos: Conceito[] }> {
  const grupos = [...new Set(conceitos.map((c) => c.grupo))]
  return grupos.map((grupo) => ({ grupo, conceitos: conceitos.filter((c) => c.grupo === grupo) }))
}

/**
 * Uma nota por conceito: a do meio entre os examinadores. Assim um mais
 * rígido ou mais generoso não decide o conceito sozinho. Com número par e
 * o meio empatado, vale a menor das duas.
 */
export function notaDoMeio(fichas: Array<Pick<FichaAvaliada, 'notas'>>, conceitos: Conceito[]): Notas {
  const r: Notas = {}
  for (const c of conceitos) {
    const notas = fichas.flatMap((f) => f.notas?.[c.id] ?? []).sort()
    if (notas.length) r[c.id] = notas[Math.floor((notas.length - 1) / 2)]
  }
  return r
}

/** "1 conceito", "12 conceitos" */
export const tantosConceitos = (n: number) => `${n} ${n === 1 ? 'conceito' : 'conceitos'}`

export const contarNotas = (notas: Notas, qual: Nota) => Object.values(notas).filter((n) => n === qual).length

/** O que a regra de corte indica. É sugestão: quem decide é a banca. */
export function sugerir(notas: Notas, corte: Corte | null | undefined): { veredito: Veredito; motivo: string } | null {
  if (!corte) return null
  // Os cortes são texto do planejamento: "4", "2 ou 3". Vale o menor número.
  const limite = (t: string) => {
    const n = (t.match(/\d+/g) ?? []).map(Number)
    return n.length ? Math.min(...n) : Infinity
  }
  const umas = contarNotas(notas, 1)
  const duas = contarNotas(notas, 2)
  if (umas >= limite(corte.reprova)) return { veredito: 'reprovado', motivo: `1 estrela em ${tantosConceitos(umas)}` }
  if (umas >= limite(corte.conversa)) return { veredito: 'conversa', motivo: `1 estrela em ${tantosConceitos(umas)}` }
  if (duas >= limite(corte.conversa2)) return { veredito: 'conversa', motivo: `2 estrelas em ${tantosConceitos(duas)}` }
  return { veredito: 'aprovado', motivo: 'fora dos cortes' }
}

// -------------------------------------------------------------- Inscrição

export const inscricoesAbertas = (n: Pick<Nivelamento, 'inscricoes_de' | 'inscricoes_ate'>, hoje: string) =>
  n.inscricoes_de <= hoje && hoje <= n.inscricoes_ate

/** Só com o exame final não há inscrição nenhuma. */
export const temInscricao = (n: Pick<Nivelamento, 'exames'>) => n.exames.some((e) => !porConvite(e))

/** Até dois níveis, e vizinhos: quem está em dúvida tenta também o de baixo. */
export function podeSomarNivel(ja: NivelExame[], novo: NivelExame): boolean {
  return ja.length === 0 || (ja.length === 1 && Math.abs(ordemExame(ja[0]) - ordemExame(novo)) === 1)
}

/** O que a pessoa precisa saber agora, em uma coisa só. */
export type SituacaoAluno =
  | {
      tipo: 'resultado' | 'vez' | 'fila' | 'convite' | 'chegar' | 'inscrito' | 'ausente' | 'acabou' | 'avaliado'
      inscricao: MinhaInscricao
    }
  | { tipo: 'abertas' | 'nada' }

export function situacaoDoAluno(n: Nivelamento, hoje: string): SituacaoAluno {
  // Inscrito em dois níveis: interessa o que vem antes no dia e ainda não acabou
  const ordem = (i: MinhaInscricao) => n.exames.findIndex((e) => e.id === i.exame_id)
  const minhas = n.inscricoes.filter((i) => i.situacao !== 'recusou').sort((a, b) => ordem(a) - ordem(b))
  const acabou = (i: MinhaInscricao) => n.exames[ordem(i)]?.etapa === 'acabou'
  const com = (s: SituacaoInscricao) => minhas.find((i) => i.situacao === s)
  if (n.resultado_em) {
    const inscricao = com('avaliado')
    return inscricao ? { tipo: 'resultado', inscricao } : { tipo: 'nada' }
  }
  const chamado = com('chamado')
  if (chamado) return { tipo: 'vez', inscricao: chamado }
  const fila = minhas.find((i) => i.situacao === 'na_fila' && !acabou(i))
  if (fila) return { tipo: 'fila', inscricao: fila }
  const convidado = minhas.find((i) => conviteEmAberto(n, i, hoje))
  if (convidado) return { tipo: 'convite', inscricao: convidado }
  const inscrito = minhas.find((i) => i.situacao === 'inscrito' && !acabou(i))
  if (inscrito && hoje <= n.data) return { tipo: hoje === n.data ? 'chegar' : 'inscrito', inscricao: inscrito }
  const ausente = com('ausente')
  if (ausente && hoje === n.data) return { tipo: 'ausente', inscricao: ausente }
  const perdeu = minhas.find((i) => ['inscrito', 'na_fila'].includes(i.situacao) && acabou(i))
  if (perdeu && hoje === n.data) return { tipo: 'acabou', inscricao: perdeu }
  const avaliado = com('avaliado')
  if (avaliado) return { tipo: 'avaliado', inscricao: avaliado }
  const daTempo = inscricoesAbertas(n, hoje) && n.exames.some((e) => !porConvite(e) && e.etapa !== 'acabou')
  return { tipo: minhas.length === 0 && daTempo ? 'abertas' : 'nada' }
}

const conviteEmAberto = (n: Nivelamento, i: MinhaInscricao, hoje: string) =>
  i.situacao === 'convidado' && podeResponder(n, i, hoje)

/** Aceitar, recusar ou mudar de ideia, até o exame final acabar. */
export const podeResponder = (n: Nivelamento, i: MinhaInscricao, hoje: string) =>
  !n.resultado_em && hoje <= n.data && n.exames.find((e) => e.id === i.exame_id)?.etapa !== 'acabou'

/** Os convites para o exame final no painel de avisos. O recusado sai da lista. */
export const avisosDeConvite = (lista: Nivelamento[], hoje: string): Notificacao[] =>
  lista.flatMap((n) =>
    n.inscricoes.flatMap((i) =>
      i.convite && i.situacao !== 'recusou'
        ? [
            {
              id: `convite:${i.id}`,
              tipo: 'convite' as const,
              criado_em: i.convite.em,
              autor: { id: i.convite.por.user_id, nome: i.convite.por.nome, avatar_url: i.convite.por.avatar_url },
              detalhe: n.exames.find((e) => e.id === i.exame_id)?.hora || null,
              checkin_id: null,
              inscricao_id: i.id,
              data: n.data,
              pendente: conviteEmAberto(n, i, hoje),
            },
          ]
        : [],
    ),
  )

const DIAS_DO_RESULTADO = 7

/**
 * O que vai para a tela Hoje. Quem já está inscrito em um não recebe o
 * convite dos outros; o resultado fica uma semana e depois mora no perfil.
 */
export function cartoesDeHoje(lista: Nivelamento[], agora: Date, hoje: string) {
  const cartoes = [...lista]
    .sort((a, b) => a.data.localeCompare(b.data))
    .map((nivelamento) => ({ nivelamento, situacao: situacaoDoAluno(nivelamento, hoje) }))
    .filter(({ nivelamento: n, situacao: s }) => {
      const desde = new Date(n.resultado_em ?? `${n.data}T12:00:00`).getTime()
      return s.tipo !== 'nada' && agora.getTime() - desde < DIAS_DO_RESULTADO * 86_400_000
    })
  const meus = cartoes.filter((c) => c.situacao.tipo !== 'abertas')
  return meus.length ? meus : cartoes.slice(0, 1)
}

/** O nivelamento que interessa agora: o de hoje, o próximo ou o que acabou de sair. */
export function nivelamentoDaVez(lista: Nivelamento[], hoje: string): Nivelamento | null {
  const futuros = lista.filter((n) => n.data >= hoje).sort((a, b) => a.data.localeCompare(b.data))
  const passados = lista.filter((n) => n.data < hoje).sort((a, b) => b.data.localeCompare(a.data))
  return futuros[0] ?? passados[0] ?? null
}

// -------------------------------------------------------------- Resultado

export interface Aprovado extends InscricaoFila {
  nivel: NivelExame
}

/**
 * Aprovados por exame, sem repetir ninguém: quem tentou dois níveis e
 * passou nos dois fica só no mais alto, e a vaga de baixo é liberada.
 */
export function aprovados(f: FilaNivelamento): Aprovado[] {
  const melhor = new Map<string, Aprovado>()
  for (const e of [...f.exames].sort((a, b) => ordemExame(a.nivel) - ordemExame(b.nivel)))
    for (const i of e.inscricoes) if (i.veredito === 'aprovado') melhor.set(i.user_id, { ...i, nivel: e.nivel })
  return [...melhor.values()].sort(
    (a, b) => ordemExame(a.nivel) - ordemExame(b.nivel) || a.nome.localeCompare(b.nome, 'pt-BR'),
  )
}

/** As duplas fixas de um exame. Quem perdeu o par não forma dupla. */
export function duplasDe(examinadores: ExaminadorFila[]): DuplaFila[] {
  const na = (numero: number, papel: PapelDanca) =>
    examinadores.find((x) => x.dupla === numero && x.papeis[0] === papel)
  return [...new Set(examinadores.flatMap((x) => x.dupla ?? []))]
    .sort((a, b) => a - b)
    .flatMap((numero) => {
      const [condutor, conduzido] = [na(numero, 'Condutor(a)'), na(numero, 'Conduzido(a)')]
      return condutor && conduzido ? [{ numero, condutor, conduzido }] : []
    })
}
export const duplaLivre = ({ condutor, conduzido }: DuplaFila) =>
  [condutor, conduzido].every((x) => x.disponivel && !x.ocupado)

/**
 * Quem a equipe de um exame ainda não consegue atender: dança a função
 * oposta à do aluno. Uma dupla tem as duas funções e atende qualquer um.
 */
export function semBancaPara(e: Pick<ExameFila, 'banca' | 'examinadores'>): PapelDanca[] {
  if (e.banca === 'dupla') return duplasDe(e.examinadores).length ? [] : PAPEIS_DANCA
  return PAPEIS_DANCA.filter(
    (papel) => !e.examinadores.some((x) => x.papeis.some((p) => p !== papel)),
  )
}

/** O que impede de liberar: ainda em avaliação ou em conversa. */
export function semDecisao(f: FilaNivelamento): Array<InscricaoFila & { nivel: NivelExame }> {
  return f.exames.flatMap((e) =>
    e.inscricoes
      .filter((i) => i.situacao === 'chamado' || i.veredito === 'conversa')
      .map((i) => ({ ...i, nivel: e.nivel })),
  )
}

/** Distintivo de quem foi avaliado. Nunca diz se passou: aparece no perfil dos outros. */
export function badgeDeNivelamento(n: NivelamentoPerfil): Badge {
  return {
    id: `nivelamento-${n.inscricao_id}`,
    emoji: '📝',
    titulo: n.nivel === 'av' ? 'Exame final' : `Exame do ${defExame(n.nivel).de}`,
    descricao: `Marcou presença no exame ${n.nivel === 'av' ? 'final' : `para o ${defExame(n.nivel).para}`}`,
    tipo: n.nome,
    regra: 'Dado a quem foi avaliado no dia do nivelamento. O resultado só aparece para a própria pessoa.',
    alcancadoEm: n.data,
    ...(n.com_resultado
      ? { link: { para: `/nivelamento/resultado/${n.inscricao_id}`, rotulo: 'Ver minha avaliação' } }
      : {}),
  }
}

// ----------------------------------------------------------------- Textos

export const VEREDITO: Record<Veredito, string> = {
  aprovado: 'Aprovado(a)',
  reprovado: 'Não aprovado(a)',
  conversa: 'Em conversa',
}
export const FUNCAO_BANCA = { dancando: 'Dançando', de_fora: 'De fora' } as const
