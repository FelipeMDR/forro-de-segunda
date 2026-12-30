import { describe, expect, it } from 'vitest'
import { paginaDeAvisos } from '../../src/lib/notificacoes'
import type { Notificacao } from '../../src/lib/types'

const aviso = (id: string, dia: number, mais: Partial<Notificacao> = {}): Notificacao => ({
  id, tipo: 'reacao', criado_em: `2027-03-${String(dia).padStart(2, '0')}T12:00:00+00:00`,
  autor: { id: 'x', nome: 'X', avatar_url: null }, detalhe: null, checkin_id: 'c', ...mais,
})

describe('página de avisos', () => {
  it('convite sem resposta abre a primeira página, por mais antigo que seja, e não se repete', () => {
    const itens = [
      aviso('convite', 1, { tipo: 'convite', pendente: true }),
      aviso('respondido', 4, { tipo: 'convite', pendente: false }),
      aviso('a', 3), aviso('b', 5), aviso('c', 2),
    ]
    const ids = (o?: Parameters<typeof paginaDeAvisos>[1]) => paginaDeAvisos(itens, o).map((n) => n.id)
    expect(ids()).toEqual(['convite', 'b', 'respondido', 'a', 'c'])
    expect(ids({ limite: 3 })).toEqual(['convite', 'b', 'respondido'])
    expect(ids({ limite: 3, antesDe: itens[1].criado_em })).toEqual(['a', 'c'])
  })
})
