import { doTipo, type DadosPlano, type ItemPlano } from './planejamento'
import type { Badge, PapelDanca } from './types'

/**
 * Dia do nivelamento (migração 053): os tipos que a API devolve e as
 * contas que a tela faz. Quem enxerga o quê é decidido no banco.
 */

export const CARGO_EXAMINADOR = 'Examinador(a)'

/** Os quatro exames, do primeiro ao último. A ficha é a da turma ATUAL (`de`). */
export const EXAMES = [
  { nivel: 'ini1', de: 'Iniciante 1', para: 'Iniciante 2' },
  { nivel: 'ini2', de: 'Iniciante 2', para: 'Intermediário' },
  { nivel: 'inter', de: 'Intermediário', para: 'Avançado' },
  { nivel: 'av', de: 'Avançado', para: 'Exame final' },
] as const

export type NivelExame = (typeof EXAMES)[number]['nivel']

export const defExame = (nivel: NivelExame) => EXAMES.find((e) => e.nivel === nivel)!
export const ordemExame = (nivel: NivelExame) => EXAMES.findIndex((e) => e.nivel === nivel)
/** "Iniciante 1 → Iniciante 2" */
export const nomeExame = (nivel: NivelExame) => `${defExame(nivel).de} → ${defExame(nivel).para}`

/** Quem avalia cada pessoa. */
export type TipoBanca = 'um' | 'dupla' | 'todos'
export const BANCAS: Record<TipoBanca, { rotulo: string; descricao: string }> = {
  dupla: { rotulo: 'Dupla', descricao: 'Um dança na função oposta, outro fica de fora na mesma. Uma ficha só.' },
  um: { rotulo: 'Só quem dança', descricao: 'Um examinador, na função oposta à do aluno.' },
  todos: { rotulo: 'Todos', descricao: 'O grupo inteiro avalia, cada um com a sua ficha. Vale a nota do meio.' },
}

export type Nota = 1 | 2 | 3
export type Notas = Record<string, Nota>
export type Veredito = 'aprovado' | 'reprovado' | 'conversa'
export type SituacaoInscricao = 'inscrito' | 'na_fila' | 'chamado' | 'avaliado' | 'ausente'
export type AcaoFila = 'chegou' | 'voltar' | 'ausente'

export interface Conceito {
  id: string
  grupo: string
  nome: string
  descricao: string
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

export interface ExameResumo {
  id: string
  nivel: NivelExame
  hora: string
  banca: TipoBanca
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
  exames: Array<ExameResumo & { ficha: FichaModelo }>
  avaliacoes: Avaliacao[]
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
  exames: Array<Omit<ExameResumo, 'id'> & { ficha: FichaModelo | null }>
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
    conceitos: conceitos.map(({ id, dados: { grupo, nome, descricao } }) => ({ id, grupo, nome, descricao })),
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

export const contarNotas = (notas: Notas, qual: Nota) => Object.values(notas).filter((n) => n === qual).length

const conceitosCom = (n: number, estrelas: string) => `${estrelas} em ${n} ${n === 1 ? 'conceito' : 'conceitos'}`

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
  if (umas >= limite(corte.reprova)) return { veredito: 'reprovado', motivo: conceitosCom(umas, '1 estrela') }
  if (umas >= limite(corte.conversa)) return { veredito: 'conversa', motivo: conceitosCom(umas, '1 estrela') }
  if (duas >= limite(corte.conversa2)) return { veredito: 'conversa', motivo: conceitosCom(duas, '2 estrelas') }
  return { veredito: 'aprovado', motivo: 'fora dos cortes' }
}

// -------------------------------------------------------------- Inscrição

export type FaseNivelamento = 'antes' | 'inscricoes' | 'espera' | 'dia' | 'depois'

export function faseDo(n: Pick<Nivelamento, 'data' | 'inscricoes_de' | 'inscricoes_ate'>, hoje: string): FaseNivelamento {
  if (hoje > n.data) return 'depois'
  if (hoje === n.data) return 'dia'
  if (hoje < n.inscricoes_de) return 'antes'
  return hoje <= n.inscricoes_ate ? 'inscricoes' : 'espera'
}

export const inscricoesAbertas = (n: Pick<Nivelamento, 'inscricoes_de' | 'inscricoes_ate'>, hoje: string) =>
  n.inscricoes_de <= hoje && hoje <= n.inscricoes_ate

/** Até dois níveis, e vizinhos: quem está em dúvida tenta também o de baixo. */
export function podeSomarNivel(ja: NivelExame[], novo: NivelExame): boolean {
  return ja.length === 0 || (ja.length === 1 && Math.abs(ordemExame(ja[0]) - ordemExame(novo)) === 1)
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
    titulo: `Nivelamento ${nomeExame(n.nivel)}`,
    descricao: 'Marcou presença no exame',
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

/** "dom, 14 de mar" */
export const diaDoNivelamento = (iso: string) =>
  new Date(`${iso}T12:00:00`)
    .toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })
    .replace(/\./g, '')
