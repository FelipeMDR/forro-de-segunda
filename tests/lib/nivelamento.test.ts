import { describe, expect, it } from 'vitest'
import { computeBadges } from '../../src/lib/badges'
import {
  aprovados,
  fichaDoPlano,
  notaDoMeio,
  podeSomarNivel,
  sugerir,
  type FichaAvaliada,
  type FilaNivelamento,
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

  it('dois níveis só se forem vizinhos', () => {
    expect(podeSomarNivel([], 'av')).toBe(true)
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
    expect(badges(false)[0]).toMatchObject({ descricao: 'Marcou presença no exame' })
    expect(badges(false)[0].link).toBeUndefined()
    expect(badges(true)[0].link?.para).toBe('/nivelamento/resultado/x')
  })
})
