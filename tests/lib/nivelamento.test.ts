import { describe, expect, it } from 'vitest'
import { computeBadges } from '../../src/lib/badges'
import {
  aprovados,
  cartoesDeHoje,
  fichaDoPlano,
  notaDoMeio,
  podeSomarNivel,
  duplaLivre,
  duplasDe,
  semBancaPara,
  situacaoDoAluno,
  sugerir,
  type ExameFila,
  type FichaAvaliada,
  type FilaNivelamento,
  type Nivelamento,
  type Nota,
  type Notas,
} from '../../src/lib/nivelamento'
import type { ItemPlano } from '../../src/lib/planejamento'

const conceitos = ['a', 'b', 'c'].map((id) => ({ id, grupo: '', nome: id, descricao: '' }))
const ficha = (a: Nota, b: Nota, c: Nota) => ({ notas: { a, b, c } }) as FichaAvaliada
/** Notas com `umas` conceitos de 1 estrela e `duas` de 2; o resto, 3. */
const notas = (umas: number, duas: number): Notas =>
  Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`c${i}`, i < umas ? 1 : i < umas + duas ? 2 : 3]))

describe('nivelamento', () => {
  it('nota do meio: um examinador fora da curva não decide', () => {
    expect(notaDoMeio([ficha(3, 3, 1), ficha(2, 3, 1), ficha(1, 1, 3)], conceitos)).toEqual({ a: 2, b: 3, c: 1 })
    // Par com o meio empatado: a menor
    expect(notaDoMeio([ficha(3, 2, 2), ficha(2, 1, 2)], conceitos)).toEqual({ a: 2, b: 1, c: 2 })
    expect(notaDoMeio([{ notas: null }, ficha(3, 3, 3)], conceitos)).toEqual({ a: 3, b: 3, c: 3 })
  })

  it('segue os cortes, inclusive "2 ou 3" e campo vazio', () => {
    const corte = { reprova: '4', conversa: '2 ou 3', conversa2: '9' }
    expect(sugerir(notas(4, 0), corte)?.veredito).toBe('reprovado')
    expect(sugerir(notas(2, 0), corte)).toEqual({ veredito: 'conversa', motivo: '1 estrela em 2 conceitos' })
    expect(sugerir(notas(1, 8), corte)?.veredito).toBe('aprovado')
    expect(sugerir(notas(1, 9), corte)?.veredito).toBe('conversa')
    expect(sugerir(notas(0, 1), { reprova: '1', conversa: '', conversa2: '2' })?.veredito).toBe('aprovado')
    expect(sugerir(notas(9, 0), null)).toBeNull()
  })

  it('copia do planejamento só a ficha da turma atual', () => {
    const item = (tipo: string, ordem: number, dados: object) => ({ id: `${tipo}${ordem}`, tipo, ordem, dados })
    const itens = [
      item('conceito', 2, { trilha: 'Iniciante 01', grupo: 'G', nome: 'Dois', descricao: 'd' }),
      item('conceito', 1, { trilha: 'Iniciante 01', grupo: 'G', nome: 'Um', descricao: 'd' }),
      item('conceito', 3, { trilha: 'Iniciante 02', grupo: 'G', nome: 'Outro', descricao: 'd' }),
      item('corte', 1, { trilha: 'Iniciante 1', faixa: 'x', reprova: '1', conversa: '', conversa2: '2' }),
      item('regra', 1, { secao: 'estrelas', titulo: '3 estrelas', texto: 'Bem' }),
      item('regra', 2, { secao: 'avaliacao', titulo: 'Não entra', texto: '' }),
    ] as unknown as ItemPlano[]
    expect(fichaDoPlano(itens, 'ini1')).toEqual({
      conceitos: [
        { id: 'conceito1', grupo: 'G', nome: 'Um', descricao: 'd' },
        { id: 'conceito2', grupo: 'G', nome: 'Dois', descricao: 'd' },
      ],
      corte: { reprova: '1', conversa: '', conversa2: '2' },
      estrelas: [{ titulo: '3 estrelas', texto: 'Bem' }],
    })
    expect(fichaDoPlano(itens, 'av')).toBeNull()
  })

  it('mostra uma situação por vez, a mais urgente', () => {
    const i = (situacao: string, na_frente: number | null = null, exame_id = 'ini1') =>
      ({ situacao, na_frente, exame_id, veredito: null })
    const exames = (...etapas: string[]) => ({ exames: etapas.map((etapa, k) => ({ id: `ini${k + 1}`, etapa })) })
    const n = (inscricoes: object[], mais: object = {}) =>
      ({
        data: '2027-03-14', inscricoes_de: '2027-03-08', inscricoes_ate: '2027-03-12',
        resultado_em: null, inscricoes, ...exames('agora', 'depois'), ...mais,
      }) as unknown as Nivelamento
    const tipo = (x: Nivelamento, hoje: string) => situacaoDoAluno(x, hoje).tipo
    expect(tipo(n([]), '2027-03-07')).toBe('nada')
    expect(tipo(n([]), '2027-03-12')).toBe('abertas')
    expect(tipo(n([]), '2027-03-13')).toBe('nada')
    expect(tipo(n([i('inscrito')]), '2027-03-13')).toBe('inscrito')
    expect(tipo(n([i('inscrito')]), '2027-03-14')).toBe('chegar')
    expect(tipo(n([i('inscrito')]), '2027-03-15')).toBe('nada')
    // Em dois níveis, vale o que vem antes no dia, mesmo com menos gente na fila do outro
    const dois = [i('na_fila', 1, 'ini2'), i('na_fila', 4)]
    const vale = (etapas: object) => situacaoDoAluno(n(dois, etapas), '2027-03-14')
    expect(vale({})).toMatchObject({ tipo: 'fila', inscricao: { na_frente: 4 } })
    expect(vale(exames('acabou', 'agora'))).toMatchObject({ tipo: 'fila', inscricao: { na_frente: 1 } })
    expect(vale(exames('acabou', 'acabou'))).toMatchObject({ tipo: 'acabou' })
    expect(tipo(n([i('inscrito')], exames('acabou', 'agora')), '2027-03-14')).toBe('acabou')
    expect(tipo(n([i('na_fila', 0), i('chamado')]), '2027-03-14')).toBe('vez')
    // Convite do exame final: pede resposta antes de tudo o que não é a fila
    const convite = [i('inscrito'), i('convidado', null, 'ini2')]
    expect(tipo(n(convite), '2027-03-01')).toBe('convite')
    expect(tipo(n(convite), '2027-03-14')).toBe('convite')
    expect(tipo(n([i('na_fila', 2), convite[1]]), '2027-03-14')).toBe('fila')
    expect(tipo(n(convite, exames('agora', 'acabou')), '2027-03-14')).toBe('chegar')
    expect(tipo(n([i('recusou')]), '2027-03-01')).toBe('nada')
    // Só com o exame final não há o que abrir; com os outros encerrados, também não
    const so = (nivel: string, etapa: string) => n([], { exames: [{ id: 'x', nivel, etapa }] })
    expect([so('av', 'agora'), so('ini1', 'acabou'), so('ini1', 'agora')].map((x) => tipo(x, '2027-03-12')))
      .toEqual(['nada', 'nada', 'abertas'])
    expect(tipo(n([i('avaliado')]), '2027-03-14')).toBe('avaliado')
    const liberado = { resultado_em: '2027-03-14T21:00:00Z' }
    expect(tipo(n([i('avaliado')], liberado), '2027-03-14')).toBe('resultado')
    expect(tipo(n([i('ausente')], liberado), '2027-03-14')).toBe('nada')

    // Na tela Hoje: some depois de uma semana, e o meu cala os convites
    const no = (dia: string, lista: Nivelamento[]) => cartoesDeHoje(lista, new Date(`${dia}T15:00:00Z`), dia).length
    expect(no('2027-03-15', [n([i('avaliado')], liberado)])).toBe(1)
    expect(no('2027-03-22', [n([i('avaliado')], liberado)])).toBe(0)
    expect(no('2027-03-22', [n([i('avaliado')])])).toBe(0)
    expect(no('2027-03-10', [n([]), n([i('inscrito')])])).toBe(1)
    expect(no('2027-03-10', [n([]), n([])])).toBe(1)
  })

  it('diz quem a equipe ainda não consegue avaliar', () => {
    const [c, z] = ['Condutor(a)', 'Conduzido(a)']
    const e = (banca: string, ...gente: Array<[string[], number?]>) => {
      const examinadores = gente.map(([papeis, dupla], i) => ({
        user_id: `${i}`, papeis, dupla: dupla ?? null, disponivel: true, ocupado: false,
      }))
      return { banca, examinadores } as unknown as ExameFila
    }
    expect(semBancaPara(e('dupla'))).toEqual([c, z])
    expect(semBancaPara(e('dupla', [[c]], [[z]]))).toEqual([c, z]) // estão no exame, mas não são dupla
    expect(semBancaPara(e('dupla', [[c], 1], [[z], 2]))).toEqual([c, z])
    expect(semBancaPara(e('dupla', [[c], 1], [[z], 1]))).toEqual([])
    expect(semBancaPara(e('um', [[c]]))).toEqual([c])
    expect(semBancaPara(e('todos', [[c, z]]))).toEqual([])

    const { examinadores } = e('dupla', [[z], 2], [[c], 1], [[c], 2], [[z], 1], [[c], 3])
    const duplas = duplasDe(examinadores)
    expect(duplas.map((d) => [d.numero, d.condutor.user_id, d.conduzido.user_id])).toEqual([[1, '1', '3'], [2, '2', '0']])
    expect(duplas.map(duplaLivre)).toEqual([true, true])
    examinadores[3].disponivel = false
    examinadores[2].ocupado = true
    expect(duplasDe(examinadores).map(duplaLivre)).toEqual([false, false])
  })

  it('dois níveis só se forem vizinhos', () => {
    expect(podeSomarNivel([], 'inter')).toBe(true)
    expect(podeSomarNivel(['ini2'], 'ini1')).toBe(true)
    expect(podeSomarNivel(['ini1'], 'inter')).toBe(false)
    expect(podeSomarNivel(['ini1', 'ini2'], 'inter')).toBe(false)
  })

  it('quem passou em dois níveis fica só no mais alto', () => {
    const i = (user_id: string, veredito: string) => ({ user_id, nome: user_id, veredito })
    const f = {
      exames: [
        { nivel: 'ini2', inscricoes: [i('ana', 'aprovado'), i('bia', 'reprovado')] },
        { nivel: 'ini1', inscricoes: [i('ana', 'aprovado'), i('bia', 'aprovado')] },
      ],
    } as unknown as FilaNivelamento
    expect(aprovados(f).map((a) => [a.nome, a.nivel])).toEqual([['bia', 'ini1'], ['ana', 'ini2']])
  })

  it('o distintivo não entrega o resultado, e examinador não conta como diretoria', () => {
    const base = { inscricao_id: 'x', nome: 'Março', data: '2027-03-14', nivel: 'ini1' as const }
    const badges = (com_resultado: boolean) =>
      computeBadges({
        userId: 'u',
        turmas: [],
        checkinDates: [],
        nivelamentos: [{ ...base, com_resultado }],
        equipe: [{ cargo: 'Examinador(a)', inicio: null, fim: '2027-07-01T00:00:00Z' }],
      })
    expect(badges(false)).toHaveLength(1)
    expect(badges(false)[0]).toMatchObject({
      titulo: 'Exame do Iniciante 1',
      descricao: 'Marcou presença no exame para o Iniciante 2',
    })
    expect(badges(false)[0].link).toBeUndefined()
    expect(badges(true)[0].link?.para).toBe('/nivelamento/resultado/x')
  })
})
