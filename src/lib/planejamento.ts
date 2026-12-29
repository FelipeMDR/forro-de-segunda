import { mondayOf, toISODate } from './dates'
import { somaDias } from './trilha'

/**
 * Planejamento do semestre (migração 052).
 *
 * O que a organização DECIDE fica guardado como itens soltos: turmas,
 * conteúdos, datas, trocas, escala… O que é CONSEQUÊNCIA sai daqui e
 * nunca é gravado: a lista de aulas, a numeração, as semanas, as etapas e
 * boa parte das pendências. É o que faz mover um feriado arrastar as
 * aulas seguintes sozinho, como as fórmulas da planilha faziam.
 */

export interface Planejamento {
  id: string
  /** "2027.1", "Férias 2027". */
  nome: string
  inicio: string // "YYYY-MM-DD"
  fim: string // "YYYY-MM-DD"
}

export const CATEGORIAS = {
  inscricao: 'Inscrições',
  nivelamento: 'Nivelamento',
  feriado: 'Feriado',
  aviso: 'Aviso',
  treinamento: 'Treinamento',
  revisao: 'Revisão',
  reuniao: 'Reunião',
  workshop: 'Workshop',
  rep: 'Forró na Rep',
  outro: 'Outro',
} as const

export type Categoria = keyof typeof CATEGORIAS

/** O conteúdo de cada tipo de item (coluna `dados`). Texto vazio = não informado. */
export interface DadosPlano {
  turma: {
    nome: string
    /** De onde vêm os conteúdos: turmas da mesma trilha dão as mesmas aulas. */
    trilha: string
    /** "1º ciclo", "2º ciclo", "Semestre". */
    etapa: string
    dias: number[] // 0–6, domingo a sábado
    hora: string
    local: string
    inicio: string
    aulas: number
  }
  conteudo: { trilha: string; numero: number; conteudo: string; foco: string; aquecimento: string }
  /** Tudo que tem dia no calendário e não é aula. `ate` vazio = um dia só. */
  data: {
    nome: string
    categoria: Categoria
    de: string
    ate: string
    hora: string
    local: string
    publico: string
    detalhe: string
  }
  /** Aula fora do dia normal. Sem `repoe_em`, a aula só anda para a semana seguinte. */
  troca: { turma_id: string; sem_aula: string; repoe_em: string; motivo: string }
  escala: { turma_id: string; data: string; professores: string; monitores: string }
  conceito: { trilha: string; grupo: string; nome: string; descricao: string }
  /** Programação do dia de nivelamento. */
  horario: { inicio: string; fim: string; nome: string; publico: string; responsaveis: string }
  regra: { secao: 'inscricoes' | 'estrelas' | 'avaliacao'; titulo: string; texto: string }
  corte: { trilha: string; faixa: string; reprova: string; conversa: string; conversa2: string }
  pendencia: { titulo: string; texto: string; feita: boolean }
}

export type TipoItem = keyof DadosPlano

export interface ItemDe<T extends TipoItem> {
  id: string
  planejamento_id: string
  tipo: T
  ordem: number
  dados: DadosPlano[T]
}
export type ItemPlano = { [T in TipoItem]: ItemDe<T> }[TipoItem]
/** Sem `id` = item novo. */
export type ItemPlanoInput = { [T in TipoItem]: Omit<ItemDe<T>, 'id'> & { id?: string } }[TipoItem]
/** Item que ainda não pertence a um planejamento (cópia, exemplo). */
export type ItemSolto = { [T in TipoItem]: Pick<ItemDe<T>, 'tipo' | 'ordem' | 'dados'> }[TipoItem]

/** Os itens de um tipo, na ordem em que aparecem na tela. */
export function doTipo<T extends TipoItem>(itens: ItemPlano[], tipo: T): ItemDe<T>[] {
  const lista = itens.filter((i) => i.tipo === tipo) as unknown as ItemDe<T>[]
  return lista.sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id))
}

const diaSemana = (iso: string) => new Date(`${iso}T12:00:00`).getDay()
const segunda = (iso: string) => toISODate(mondayOf(new Date(`${iso}T12:00:00`)))
const fimDe = (d: DadosPlano['data']) => d.ate || d.de

/** Trilhas na ordem das turmas; é a ordem que dá a cor de cada uma. */
export function trilhasDoPlano(itens: ItemPlano[]): string[] {
  return [
    ...new Set([
      ...doTipo(itens, 'turma').map((t) => t.dados.trilha),
      ...doTipo(itens, 'conteudo').map((c) => c.dados.trilha),
    ]),
  ].filter(Boolean)
}

// ---------------------------------------------------------------- Aulas

export interface AulaPlano {
  turma: ItemDe<'turma'>
  data: string
  /** null = dia da turma sem aula (feriado ou dia cedido). */
  numero: number | null
  /** Por que não tem aula. */
  motivo: string | null
  /** Data que esta aula repõe, quando a organização marcou. */
  reposicaoDe: string | null
  conteudo: ItemDe<'conteudo'> | null
  escala: ItemDe<'escala'> | null
}

/** Trava contra turma mal preenchida (dia que nunca chega): um ano de busca. */
const MAX_DIAS = 366

/**
 * As aulas de uma turma: a partir do início, todo dia da semana dela, até
 * completar o número de aulas. Feriado e dia cedido não contam e empurram
 * o fim; a data de reposição entra mesmo fora do dia normal.
 */
export function aulasDaTurma(turma: ItemDe<'turma'>, itens: ItemPlano[]): AulaPlano[] {
  const { dias, inicio, aulas: total, trilha } = turma.dados
  if (!inicio || (dias.length === 0 && total > 0)) return []
  const trocas = doTipo(itens, 'troca').filter((t) => t.dados.turma_id === turma.id)
  const feriados = doTipo(itens, 'data').filter((d) => d.dados.categoria === 'feriado')
  const conteudos = doTipo(itens, 'conteudo').filter((c) => c.dados.trilha === trilha)
  const escalas = doTipo(itens, 'escala').filter((e) => e.dados.turma_id === turma.id)

  const primeira = [inicio, ...trocas.map((t) => t.dados.repoe_em).filter(Boolean)].sort()[0]
  const lista: AulaPlano[] = []
  let n = 0
  for (let i = 0; i < MAX_DIAS && n < total; i++) {
    const data = somaDias(primeira, i)
    const reposicao = trocas.find((t) => t.dados.repoe_em === data)
    const normal = data >= inicio && dias.includes(diaSemana(data))
    if (!reposicao && !normal) continue

    // A reposição marcada à mão vale até em feriado: foi escolha de alguém
    const cedida = reposicao ? undefined : trocas.find((t) => t.dados.sem_aula === data)
    const feriado = reposicao
      ? undefined
      : feriados.find((f) => f.dados.de <= data && data <= fimDe(f.dados))
    const motivo = feriado?.dados.nome || (cedida ? cedida.dados.motivo || 'Sem aula' : null)
    if (!motivo) n++
    lista.push({
      turma,
      data,
      numero: motivo ? null : n,
      motivo,
      reposicaoDe: reposicao?.dados.sem_aula || null,
      conteudo: motivo ? null : (conteudos.find((c) => c.dados.numero === n) ?? null),
      escala: escalas.find((e) => e.dados.data === data) ?? null,
    })
  }
  return lista
}

export function aulasDoPlano(itens: ItemPlano[]): AulaPlano[] {
  return doTipo(itens, 'turma')
    .flatMap((t) => aulasDaTurma(t, itens))
    .sort((a, b) => a.data.localeCompare(b.data) || a.turma.ordem - b.turma.ordem)
}

/**
 * Os conceitos citados no foco de uma aula. Compara pedaço a pedaço, e não
 * por trecho: "Automarcação" não pode trazer "Marcação" junto.
 */
export function conceitosDoFoco(foco: string, trilha: string, itens: ItemPlano[]): ItemDe<'conceito'>[] {
  const pedacos = foco.toLowerCase().split(/,| e /).map((p) => p.trim())
  return doTipo(itens, 'conceito').filter(
    (c) => c.dados.trilha === trilha && pedacos.some((p) => p.startsWith(c.dados.nome.toLowerCase())),
  )
}

// --------------------------------------------------------------- Etapas

export interface Etapa {
  nome: string
  de: string
  ate: string
  tipo: 'inscricao' | 'nivelamento' | 'aulas'
  detalhe: string
}

/** A linha do tempo: inscrições e nivelamentos marcados + ciclos calculados das aulas. */
export function etapasDoPlano(itens: ItemPlano[], aulas = aulasDoPlano(itens)): Etapa[] {
  const marcadas = doTipo(itens, 'data').flatMap<Etapa>(({ dados: d }) =>
    d.categoria === 'inscricao' || d.categoria === 'nivelamento'
      ? [{ nome: d.nome, de: d.de, ate: fimDe(d), tipo: d.categoria, detalhe: d.publico || d.detalhe }]
      : [],
  )
  const ciclos = new Map<string, { datas: string[]; turmas: Set<string> }>()
  for (const a of aulas) {
    if (a.numero === null) continue
    const nome = a.turma.dados.etapa || 'Aulas'
    const c = ciclos.get(nome) ?? { datas: [], turmas: new Set<string>() }
    c.datas.push(a.data)
    c.turmas.add(a.turma.dados.nome)
    ciclos.set(nome, c)
  }
  const calculadas = [...ciclos].map<Etapa>(([nome, c]) => ({
    nome,
    de: c.datas[0],
    ate: c.datas[c.datas.length - 1],
    tipo: 'aulas',
    detalhe: [...c.turmas].join(', '),
  }))
  return [...marcadas, ...calculadas].sort(
    (a, b) => a.de.localeCompare(b.de) || a.ate.localeCompare(b.ate),
  )
}

// -------------------------------------------------------------- Semanas

export interface DiaPlano {
  data: string
  aulas: AulaPlano[]
  datas: ItemDe<'data'>[]
}

export interface SemanaPlano {
  inicio: string // segunda
  fim: string // domingo
  /** Posição entre as semanas com aula; null quando não há aula nela. */
  numero: number | null
  etapa: string
  /** O que dura mais de um dia (inscrições), fora da grade dos dias. */
  faixas: ItemDe<'data'>[]
  dias: DiaPlano[] // sempre 7, de segunda a domingo
}

export function semanasDoPlano(itens: ItemPlano[], aulas = aulasDoPlano(itens)): SemanaPlano[] {
  const datas = doTipo(itens, 'data').filter((d) => d.dados.de)
  const pontas = [
    ...aulas.map((a) => a.data),
    ...datas.flatMap((d) => [d.dados.de, fimDe(d.dados)]),
  ].sort()
  if (pontas.length === 0) return []
  const ultima = pontas[pontas.length - 1]
  const etapas = etapasDoPlano(itens, aulas)

  const semanas: SemanaPlano[] = []
  let numero = 0
  for (let inicio = segunda(pontas[0]); inicio <= ultima; inicio = somaDias(inicio, 7)) {
    const fim = somaDias(inicio, 6)
    const dias = Array.from({ length: 7 }, (_, i) => {
      const data = somaDias(inicio, i)
      return {
        data,
        aulas: aulas.filter((a) => a.data === data),
        datas: datas.filter((d) => d.dados.de === data && fimDe(d.dados) === data),
      }
    })
    // O que dura mais de um dia já aparece nas faixas, com as datas
    const comecam = etapas.filter(
      (e) => e.tipo !== 'aulas' && e.de === e.ate && e.de >= inicio && e.de <= fim,
    )
    const correndo = etapas.filter((e) => e.tipo === 'aulas' && e.de <= fim && e.ate >= inicio)
    // Entre dois ciclos na mesma semana, o mais curto diz mais que "Semestre"
    correndo.sort((a, b) => duracao(a) - duracao(b))
    semanas.push({
      inicio,
      fim,
      numero: dias.some((d) => d.aulas.some((a) => a.numero !== null)) ? ++numero : null,
      etapa: comecam.length
        ? comecam.slice(0, 2).map((e) => e.nome).join(' · ')
        : (correndo[0]?.nome ?? ''),
      faixas: datas.filter(
        (d) => fimDe(d.dados) > d.dados.de && d.dados.de <= fim && fimDe(d.dados) >= inicio,
      ),
      dias,
    })
  }
  return semanas
}

function duracao(e: Etapa): number {
  return new Date(e.ate).getTime() - new Date(e.de).getTime()
}

export function diasEntre(de: string, ate: string): number {
  return Math.round((new Date(ate).getTime() - new Date(de).getTime()) / 86_400_000)
}

// ------------------------------------------------------------ Onde estamos

export interface Situacao {
  fase: 'antes' | 'durante' | 'depois'
  atual: Etapa | null
  proxima: Etapa | null
  dadas: number
  total: number
}

export function situacaoDoPlano(etapas: Etapa[], aulas: AulaPlano[], hoje: string): Situacao {
  const valendo = aulas.filter((a) => a.numero !== null)
  const correndo = etapas
    .filter((e) => e.de <= hoje && hoje <= e.ate)
    // Inscrição aberta pede ação hoje; ciclo é pano de fundo
    .sort((a, b) => Number(a.tipo === 'aulas') - Number(b.tipo === 'aulas') || duracao(a) - duracao(b))
  const proxima = etapas.find((e) => e.de > hoje) ?? null
  return {
    fase: etapas.every((e) => e.de > hoje) ? 'antes' : etapas.every((e) => e.ate < hoje) ? 'depois' : 'durante',
    atual: correndo[0] ?? null,
    proxima,
    dadas: valendo.filter((a) => a.data < hoje).length,
    total: valendo.length,
  }
}

/** O que vem a partir de hoje, aulas e datas misturadas, dia a dia. */
export function proximosDias(itens: ItemPlano[], aulas: AulaPlano[], hoje: string, limite = 4): DiaPlano[] {
  return semanasDoPlano(itens, aulas)
    .flatMap((s) => s.dias)
    .filter((d) => d.data >= hoje && (d.aulas.length > 0 || d.datas.length > 0))
    .slice(0, limite)
}

// ------------------------------------------------------------ Pendências

export type DestinoPendencia = 'turmas' | 'calendario' | 'nivelamento' | 'semanas'

export interface PendenciaAuto {
  titulo: string
  texto: string
  destino: DestinoPendencia
  /** Erro de montagem (choque de sala), não só informação que falta. */
  grave?: boolean
}

export const emAberto = (texto: string | undefined) => /a (definir|confirmar)/i.test(texto ?? '')
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
const dataCurta = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`

/**
 * O que o próprio planejamento mostra que falta. Some sozinho quando
 * alguém preenche, diferente da pendência escrita à mão.
 */
export function pendenciasAutomaticas(
  itens: ItemPlano[],
  aulas = aulasDoPlano(itens),
  hoje = '',
): PendenciaAuto[] {
  const lista: PendenciaAuto[] = []
  const valendo = aulas.filter((a) => a.numero !== null && a.data >= hoje)
  const datas = doTipo(itens, 'data').filter((d) => fimDe(d.dados) >= hoje)

  // Mesmo dia, hora e lugar. ponytail: compara o texto, não o intervalo;
  // "19h às 21h" x "20h" passa. Trocar por horário estruturado se acontecer.
  const ocupacao = new Map<string, string[]>()
  const ocupar = (data: string, hora: string, local: string, quem: string) => {
    if (!hora || !local || emAberto(local) || /online/i.test(local)) return
    const k = `${data}|${hora}|${local}`.toLowerCase()
    ocupacao.set(k, [...(ocupacao.get(k) ?? []), quem])
  }
  for (const a of valendo) ocupar(a.data, a.turma.dados.hora, a.turma.dados.local, a.turma.dados.nome)
  for (const { dados: d } of datas) {
    for (let dia = d.de; dia <= fimDe(d); dia = somaDias(dia, 1)) ocupar(dia, d.hora, d.local, d.nome)
  }
  for (const [k, quem] of ocupacao) {
    if (quem.length < 2) continue
    lista.push({
      titulo: `Choque de sala em ${dataCurta(k.slice(0, 10))}`,
      texto: quem.join(' e '),
      destino: 'semanas',
      grave: true,
    })
  }

  for (const trilha of trilhasDoPlano(itens)) {
    const faltam = new Set(
      valendo
        .filter((a) => a.turma.dados.trilha === trilha)
        .filter((a) => !a.conteudo?.dados.conteudo || emAberto(a.conteudo.dados.conteudo))
        .map((a) => a.numero),
    )
    if (faltam.size)
      lista.push({
        titulo: `Conteúdo de ${trilha}`,
        texto: `${plural(faltam.size, 'aula', 'aulas')} sem tema definido`,
        destino: 'turmas',
      })
  }

  const semProfessor = valendo.filter((a) => !a.escala?.dados.professores || emAberto(a.escala.dados.professores))
  if (semProfessor.length)
    lista.push({
      titulo: 'Escala de professores',
      texto: `${plural(semProfessor.length, 'aula sem', 'aulas sem')} professor definido`,
      destino: 'turmas',
    })
  const aConfirmar = valendo.filter((a) => emAberto(a.escala?.dados.monitores))
  if (aConfirmar.length)
    lista.push({
      titulo: 'Monitores a confirmar',
      texto: `${plural(aConfirmar.length, 'aula', 'aulas')} com monitor sem confirmação`,
      destino: 'turmas',
    })

  for (const { dados: d } of datas) {
    const faltam = [
      emAberto(d.hora) && 'horário',
      emAberto(d.local) && 'local',
      emAberto(d.publico) && 'público',
      emAberto(d.detalhe) && 'detalhes',
    ].filter(Boolean)
    if (faltam.length)
      lista.push({
        titulo: d.nome,
        texto: `${dataCurta(d.de)} · falta definir ${faltam.join(', ')}`,
        destino: 'calendario',
      })
  }

  const semResponsavel = doTipo(itens, 'horario').filter((h) => !h.dados.responsaveis.trim())
  if (semResponsavel.length)
    lista.push({
      titulo: 'Equipe do dia de nivelamento',
      texto: `${plural(semResponsavel.length, 'horário', 'horários')} sem responsável`,
      destino: 'nivelamento',
    })
  return lista
}

// ------------------------------------------------------- Próximo semestre

/** O que se aproveita de um semestre para o outro. Datas, trocas e escala, não. */
const REAPROVEITA: TipoItem[] = ['turma', 'conteudo', 'conceito', 'regra', 'corte', 'horario']

/**
 * Itens para começar um planejamento a partir de outro. A primeira aula de
 * cada turma anda em semanas inteiras, para cair no mesmo dia da semana.
 */
export function copiarItens(itens: ItemPlano[], inicioDe: string, inicioPara: string): ItemSolto[] {
  const semanas = Math.round(diasEntre(segunda(inicioDe), segunda(inicioPara)) / 7)
  return itens
    .filter((i) => REAPROVEITA.includes(i.tipo))
    .map((i): ItemSolto => {
      if (i.tipo === 'turma')
        return { tipo: i.tipo, ordem: i.ordem, dados: { ...i.dados, inicio: somaDias(i.dados.inicio, semanas * 7) } }
      if (i.tipo === 'horario') return { tipo: i.tipo, ordem: i.ordem, dados: { ...i.dados, responsaveis: '' } }
      return { tipo: i.tipo, ordem: i.ordem, dados: i.dados } as ItemSolto
    })
}

/** Qual planejamento abrir: o que está correndo, senão o próximo, senão o último. */
export function planoPadrao(planos: Planejamento[], hoje: string): Planejamento | null {
  const ordem = [...planos].sort((a, b) => a.inicio.localeCompare(b.inicio))
  return (
    ordem.find((p) => p.inicio <= hoje && hoje <= p.fim) ??
    ordem.find((p) => p.inicio > hoje) ??
    ordem[ordem.length - 1] ??
    null
  )
}
