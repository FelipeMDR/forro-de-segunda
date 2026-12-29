import { describe, expect, it } from 'vitest'
import {
  aulasDaTurma,
  aulasDoPlano,
  conceitosDoFoco,
  copiarItens,
  doTipo,
  etapasDoPlano,
  pendenciasAutomaticas,
  planoPadrao,
  proximosDias,
  semanasDoPlano,
  situacaoDoPlano,
  type DadosPlano,
  type ItemDe,
  type ItemPlano,
  type TipoItem,
} from '../../src/lib/planejamento'

/** Planejamento do semestre: o que é calculado a partir do que a organização decidiu. */

let n = 0
function item<T extends TipoItem>(tipo: T, dados: DadosPlano[T], id = `i${++n}`): ItemPlano {
  return { id, planejamento_id: 'p', tipo, ordem: ++n, dados } as unknown as ItemPlano
}

/** 02/03/2027 é uma terça. */
const turma = (resto: Partial<DadosPlano['turma']> = {}, id = 'terca') =>
  item(
    'turma',
    {
      nome: 'Terça',
      trilha: 'Iniciante',
      etapa: '1º ciclo',
      dias: [2],
      hora: '19h às 21h',
      local: 'Salão',
      inicio: '2027-03-02',
      aulas: 4,
      ...resto,
    },
    id,
  )

const data = (resto: Partial<DadosPlano['data']>) =>
  item('data', {
    nome: 'Data', categoria: 'outro', de: '2027-03-09', ate: '', hora: '', local: '', publico: '', detalhe: '', ...resto,
  })

const tema = (numero: number, conteudo: string, trilha = 'Iniciante') =>
  item('conteudo', { trilha, numero, conteudo, foco: '', aquecimento: '' })

const escala = (dia: string, professores: string, monitores = '') =>
  item('escala', { turma_id: 'terca', data: dia, professores, monitores })

const troca = (sem_aula: string, repoe_em: string) =>
  item('troca', { turma_id: 'terca', sem_aula, repoe_em, motivo: '' })

const resumo = (itens: ItemPlano[], id = 'terca') =>
  aulasDaTurma(doTipo(itens, 'turma').find((t) => t.id === id) as ItemDe<'turma'>, itens).map(
    (a) => `${a.data.slice(5)} ${a.numero ?? '-'}`,
  )

describe('aulas da turma', () => {
  it('dá uma aula por semana até completar o número de aulas', () => {
    expect(resumo([turma()])).toEqual(['03-02 1', '03-09 2', '03-16 3', '03-23 4'])
  })

  it('turma de dois dias por semana alterna os dias', () => {
    expect(resumo([turma({ dias: [2, 4] })])).toEqual(['03-02 1', '03-04 2', '03-09 3', '03-11 4'])
  })

  it('feriado não conta como aula e empurra o fim', () => {
    const itens = [turma(), data({ categoria: 'feriado', nome: 'Feriado', de: '2027-03-09' })]
    expect(resumo(itens)).toEqual(['03-02 1', '03-09 -', '03-16 2', '03-23 3', '03-30 4'])
  })

  it('recesso de vários dias tira todas as aulas do período', () => {
    const itens = [turma(), data({ categoria: 'feriado', nome: 'Recesso', de: '2027-03-08', ate: '2027-03-17' })]
    expect(resumo(itens)).toEqual(['03-02 1', '03-09 -', '03-16 -', '03-23 2', '03-30 3', '04-06 4'])
  })

  it('data que não é feriado não mexe nas aulas', () => {
    expect(resumo([turma(), data({ categoria: 'reuniao' })])).toHaveLength(4)
  })

  it('aula trocada para outro dia da semana mantém a numeração na ordem das datas', () => {
    expect(resumo([turma(), troca('2027-03-09', '2027-03-11')])).toEqual([
      '03-02 1', '03-09 -', '03-11 2', '03-16 3', '03-23 4',
    ])
  })

  it('reposição marcada em feriado vale: foi escolha de alguém', () => {
    const itens = [
      turma(),
      troca('2027-03-09', '2027-03-11'),
      data({ categoria: 'feriado', nome: 'Feriado', de: '2027-03-11' }),
    ]
    expect(resumo(itens)).toContain('03-11 2')
  })

  it('troca sem reposição só anda a turma uma semana', () => {
    expect(resumo([turma(), troca('2027-03-09', '')]).at(-1)).toBe('03-30 4')
  })

  it('reposição antes do início antecipa a primeira aula', () => {
    expect(resumo([turma(), troca('2027-03-09', '2027-02-25')])).toEqual([
      '02-25 1', '03-02 2', '03-09 -', '03-16 3', '03-23 4',
    ])
  })

  it('turma sem dia da semana ou sem início não dá aula (e não trava)', () => {
    expect(resumo([turma({ dias: [] })])).toEqual([])
    expect(resumo([turma({ inicio: '' })])).toEqual([])
  })

  it('o tema segue o número da aula, não a data', () => {
    const itens = [turma(), tema(1, 'Base'), tema(2, 'Giro'), data({ categoria: 'feriado', nome: 'Feriado' })]
    const aulas = aulasDoPlano(itens)
    expect(aulas.map((a) => a.conteudo?.dados.conteudo ?? null)).toEqual(['Base', null, 'Giro', null, null])
  })
})

describe('semanas e etapas', () => {
  const itens = [
    turma(),
    data({ nome: 'Inscrições', categoria: 'inscricao', de: '2027-02-15', ate: '2027-02-19' }),
    data({ nome: 'Nivelamento', categoria: 'nivelamento', de: '2027-03-30' }),
  ]

  it('vão de segunda a domingo e só contam as que têm aula', () => {
    const s = semanasDoPlano(itens)
    expect(s[0]).toMatchObject({ inicio: '2027-02-15', fim: '2027-02-21', numero: null })
    expect(s.map((x) => x.numero)).toEqual([null, null, 1, 2, 3, 4, null])
    expect(s.every((x) => x.dias.length === 7)).toBe(true)
  })

  it('o que dura dias vira faixa, e não se repete no nome da semana', () => {
    const s = semanasDoPlano(itens)
    expect(s[0].faixas.map((f) => f.dados.nome)).toEqual(['Inscrições'])
    expect(s[0].etapa).toBe('')
    expect(s[2].etapa).toBe('1º ciclo')
    expect(s[6].etapa).toBe('Nivelamento')
  })

  it('a linha do tempo mistura o que foi marcado com os ciclos calculados', () => {
    expect(etapasDoPlano(itens).map((e) => [e.nome, e.de, e.ate])).toEqual([
      ['Inscrições', '2027-02-15', '2027-02-19'],
      ['1º ciclo', '2027-03-02', '2027-03-23'],
      ['Nivelamento', '2027-03-30', '2027-03-30'],
    ])
  })

  it('plano vazio não tem semana', () => {
    expect(semanasDoPlano([])).toEqual([])
  })

  it('situação: antes, durante e depois', () => {
    const aulas = aulasDoPlano(itens)
    const em = (hoje: string) => situacaoDoPlano(etapasDoPlano(itens), aulas, hoje)
    expect(em('2027-01-10')).toMatchObject({ fase: 'antes', atual: null, proxima: { nome: 'Inscrições' }, dadas: 0 })
    expect(em('2027-03-10')).toMatchObject({ fase: 'durante', atual: { nome: '1º ciclo' }, dadas: 2, total: 4 })
    expect(em('2027-05-01')).toMatchObject({ fase: 'depois', proxima: null, dadas: 4 })
  })

  it('próximos dias pula os dias sem nada', () => {
    expect(proximosDias(itens, aulasDoPlano(itens), '2027-03-17', 2).map((d) => d.data)).toEqual([
      '2027-03-23', '2027-03-30',
    ])
  })
})

describe('pendências automáticas', () => {
  const titulos = (itens: ItemPlano[], hoje = '') => pendenciasAutomaticas(itens, undefined, hoje).map((p) => p.titulo)
  const completo = [
    turma({ aulas: 1 }),
    tema(1, 'Base'),
    escala('2027-03-02', 'Ana', 'Bia'),
  ]

  it('nada falta quando tema e equipe estão preenchidos', () => {
    expect(titulos(completo)).toEqual([])
  })

  it('aponta tema, professor e monitor que faltam', () => {
    expect(titulos([turma()])).toEqual(['Conteúdo de Iniciante', 'Escala de professores'])
    expect(titulos([turma({ aulas: 1 }), tema(1, 'A definir'), escala('2027-03-02', 'Ana', 'A confirmar Caio')])).toEqual([
      'Conteúdo de Iniciante', 'Monitores a confirmar',
    ])
  })

  it('aula que já passou não cobra mais nada', () => {
    expect(titulos([turma()], '2027-04-01')).toEqual([])
  })

  it('avisa quando duas coisas caem na mesma sala e hora', () => {
    const itens = [...completo, data({ nome: 'Reunião', de: '2027-03-02', hora: '19h às 21h', local: 'salão' })]
    expect(pendenciasAutomaticas(itens)).toEqual([
      { titulo: 'Choque de sala em 02/03', texto: 'Terça e Reunião', destino: 'semanas', grave: true },
    ])
  })

  it('online e local a definir não dão choque; "a definir" vira pendência', () => {
    const itens = [
      data({ nome: 'A', hora: '19h', local: 'Online' }),
      data({ nome: 'B', hora: '19h', local: 'Online' }),
      data({ nome: 'C', hora: 'a definir', local: 'A definir' }),
    ]
    expect(pendenciasAutomaticas(itens)).toEqual([
      { titulo: 'C', texto: '09/03 · falta definir horário, local', destino: 'calendario' },
    ])
  })
})

describe('conceitos do foco', () => {
  const conceito = (nome: string, trilha = 'Iniciante') => item('conceito', { trilha, grupo: '', nome, descricao: '' })
  const itens = [conceito('Marcação'), conceito('Automarcação'), conceito('Ritmo'), conceito('Ritmo', 'Avançado')]
  const nomes = (foco: string) => conceitosDoFoco(foco, 'Iniciante', itens).map((c) => c.dados.nome)

  it('acha cada conceito citado, só da própria trilha', () => {
    expect(nomes('Ritmo e marcação')).toEqual(['Marcação', 'Ritmo'])
  })

  it('não confunde um nome que está dentro de outro', () => {
    expect(nomes('Automarcação')).toEqual(['Automarcação'])
    expect(nomes('')).toEqual([])
  })
})

describe('próximo semestre', () => {
  it('aproveita turmas e temas no mesmo dia da semana; datas e escala, não', () => {
    const itens = [
      turma(),
      tema(1, 'Base'),
      data({}),
      troca('2027-03-09', ''),
      escala('2027-03-02', 'Ana'),
      item('pendencia', { titulo: 'X', texto: '', feita: false }),
      item('horario', { inicio: '19h', fim: '', nome: 'Abertura', publico: '', responsaveis: 'Ana' }),
    ]
    const copia = copiarItens(itens, '2027-02-15', '2027-08-02')
    expect(copia.map((i) => i.tipo)).toEqual(['turma', 'conteudo', 'horario'])
    // Terça da terceira semana continua terça da terceira semana
    expect(copia[0].dados).toMatchObject({ inicio: '2027-08-17', dias: [2] })
    expect(copia[2].dados).toMatchObject({ nome: 'Abertura', responsaveis: '' })
  })

  it('abre no que está correndo; senão no próximo; senão no último', () => {
    const p = (nome: string, inicio: string, fim: string) => ({ id: nome, nome, inicio, fim })
    const planos = [p('2027.1', '2027-03-01', '2027-07-10'), p('Férias', '2027-01-04', '2027-02-20')]
    expect(planoPadrao(planos, '2027-01-20')?.nome).toBe('Férias')
    expect(planoPadrao(planos, '2027-02-25')?.nome).toBe('2027.1')
    expect(planoPadrao(planos, '2027-12-01')?.nome).toBe('2027.1')
    expect(planoPadrao([], '2027-12-01')).toBeNull()
  })
})
