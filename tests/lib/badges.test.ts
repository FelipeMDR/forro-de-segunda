import { describe, expect, it } from 'vitest'
import { computeBadges } from '../../src/lib/badges'

const dj = (musicasTocadas?: number) =>
  computeBadges({ userId: 'u', turmas: [], checkinDates: [], musicasTocadas }).filter((b) =>
    b.id.startsWith('dj-'),
  )

describe('distintivo DJ do Espaço Livre', () => {
  it('sem música tocada não aparece', () => {
    expect(dj(0)).toEqual([])
    expect(dj(undefined)).toEqual([])
  })

  it('evolui sem acumular: mostra só o maior nível', () => {
    expect(dj(1).map((b) => b.emoji)).toEqual(['🎵'])
    expect(dj(12).map((b) => b.emoji)).toEqual(['🎶'])
    expect(dj(25).map((b) => b.emoji)).toEqual(['🎧'])
    expect(dj(80).map((b) => b.emoji)).toEqual(['🔊'])
  })

  it('a descrição traz o número exato', () => {
    expect(dj(1)[0].descricao).toBe('1 música tocada no Espaço Livre')
    expect(dj(12)[0].descricao).toBe('12 músicas tocadas no Espaço Livre')
  })
})

const prof = (id: string, papel: 'Condutor(a)' | 'Conduzido(a)' = 'Conduzido(a)') => ({
  user_id: id,
  nome: id,
  avatar_url: null,
  papel,
})
const INICIO = '2026-07-20T22:00:00Z'

/** Progresso sintético: meta de `m` professores, `p` pegos, equipe de `t`. */
function progresso(m: number, p: number, t = m + 3, pe = p) {
  const meta = Array.from({ length: m }, (_, i) => prof(`m${i}`))
  const nivelPor = (): 0 | 1 | 2 | 3 | 4 => {
    if (pe === t) return 4
    if (p >= m) return 3
    if (p >= Math.ceil(m / 2) && p > 1) return 2
    return p >= 1 ? 1 : 0
  }
  return {
    meta,
    pegos: meta.slice(0, p),
    faltam: meta.slice(p),
    totalEquipe: t,
    pegosEquipe: pe,
    nivel: nivelPor(),
  }
}

const caca = (
  prog: ReturnType<typeof progresso> | null,
  extra: { proprio?: boolean; semPapel?: boolean } = {},
) =>
  computeBadges({
    userId: 'u',
    turmas: [],
    checkinDates: [],
    cacaAtual: {
      progresso: prog,
      inicio: INICIO,
      proprio: extra.proprio ?? false,
      semPapel: extra.semPapel ?? false,
    },
  }).filter((b) => b.id.startsWith('caca'))

describe('distintivo de função', () => {
  const funcao = (turmas: Parameters<typeof computeBadges>[0]['turmas'], papel: 'Conduzido(a)' | null) =>
    computeBadges({ userId: 'u', turmas, checkinDates: [], papelPrincipal: papel }).filter(
      (b) => b.id === 'funcao',
    )

  it('sem turma e com papel principal aparece', () => {
    const [b] = funcao([], 'Conduzido(a)')
    expect(b).toMatchObject({
      emoji: '💃',
      titulo: 'Conduzido(a)',
      descricao: 'Função principal na dança',
      tipo: 'Função',
      regra: 'Função principal na dança, para quem está sem turma. Dá pra trocar no perfil.',
    })
  })

  it('com turma não aparece', () => {
    expect(funcao([{ turma: 'Avançado', papel_danca: 'Conduzido(a)' } as never], 'Conduzido(a)')).toEqual([])
  })

  it('sem papel não aparece', () => {
    expect(funcao([], null)).toEqual([])
  })

  it('vem depois dos cargos e especiais', () => {
    const ids = computeBadges({
      userId: 'u',
      turmas: [],
      checkinDates: [],
      cargos: ['Professor'],
      papelPrincipal: 'Conduzido(a)',
      distintivosCustom: [{ id: 'x', emoji: '⭐', titulo: 'X', descricao: 'd' }],
    }).map((b) => b.id)
    expect(ids).toEqual(['cargo-Professor', 'x', 'funcao'])
  })
})

describe('distintivo da caça aos professores', () => {
  it('nível 2 ao vivo', () => {
    const [b] = caca(progresso(7, 4), { proprio: true })
    expect(b).toMatchObject({
      id: 'caca-atual',
      emoji: '🌗',
      titulo: 'Meia equipe',
      descricao: '4 de 7 professores',
      tipo: 'Caça aos professores · 2º semestre de 2026',
      regra:
        'Conta professores diferentes do papel oposto ao seu, com dupla confirmada pelos dois lados. Vale o semestre todo.',
    })
    expect(b.progresso?.rotulo).toBe('faltam 3 para 🏅 Caça completa')
    expect(b.trilha?.marcos).toHaveLength(3)
    expect(b.trilha?.valor).toBe(4)
    expect(b.caca?.pegos).toHaveLength(4)
    expect(b.caca?.faltam).toHaveLength(3)
  })

  it('nível 3 esconde o easter egg', () => {
    const [b] = caca(progresso(7, 7))
    expect(b.titulo).toBe('Caça completa')
    expect(b.progresso).toBeUndefined()
    expect(b.trilha?.marcos).toHaveLength(3)
    expect([b.regra, b.descricao, b.progresso?.rotulo].join(' ')).not.toContain('Equipe inteira')
  })

  it('nível 4 mostra a Equipe inteira', () => {
    const [b] = caca(progresso(7, 7, 10, 10))
    expect(b.emoji + ' ' + b.titulo).toBe('🏆 Equipe inteira')
    expect(b.trilha?.marcos).toHaveLength(4)
    expect(b.progresso).toBeUndefined()
  })

  it('nível 0 só para o próprio perfil', () => {
    const [b] = caca(progresso(7, 0), { proprio: true })
    expect(b).toMatchObject({ emoji: '🎯', titulo: 'Caça aos professores', descricao: '0 de 7 professores' })
    expect(caca(progresso(7, 0), { proprio: false })).toEqual([])
  })

  it('sem papel, no próprio perfil, convida a escolher a função', () => {
    const [b] = caca(null, { proprio: true, semPapel: true })
    expect(b.descricao).toBe('Escolha sua função para entrar')
    expect(b.caca?.abrirFuncao).toBe(true)
    expect(caca(null, { proprio: false, semPapel: true })).toEqual([])
  })

  it('com quem dançou e quem falta só aparecem no próprio perfil', () => {
    const [meu] = caca(progresso(7, 4), { proprio: true })
    expect(meu.caca?.pegos).toHaveLength(4)
    expect(meu.caca?.faltam).toHaveLength(3)

    // No perfil dos outros, só o emblema e a contagem — sem nomes
    const [deOutro] = caca(progresso(7, 4), { proprio: false })
    expect(deOutro).toMatchObject({ titulo: 'Meia equipe', descricao: '4 de 7 professores' })
    expect(deOutro.caca?.pegos ?? []).toEqual([])
    expect(deOutro.caca?.faltam ?? []).toEqual([])
  })

  it('meta zero não mostra nada', () => {
    expect(caca(progresso(0, 0), { proprio: true })).toEqual([])
    expect(caca(null, { proprio: true, semPapel: false })).toEqual([])
  })

  it('caça congelada de semestre encerrado', () => {
    const out = computeBadges({
      userId: 'u',
      turmas: [],
      checkinDates: [],
      cacasCongeladas: [
        { inicio: INICIO, fim: '2026-12-14T22:00:00Z', nivel: 3, pegos: 7, meta: 7, total_equipe: 10 },
      ],
    }).filter((b) => b.id.startsWith('caca'))
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({
      id: `caca-${INICIO}`,
      emoji: '🏅',
      titulo: 'Caça completa',
      descricao: '7 de 7 professores',
      tipo: 'Caça aos professores · 2º semestre de 2026',
    })
    expect(out[0].progresso).toBeUndefined()
  })

  it('caça congelada no nível 4 mostra a trilha cheia até 🏆', () => {
    const [b] = computeBadges({
      userId: 'u',
      turmas: [],
      checkinDates: [],
      cacasCongeladas: [
        { inicio: INICIO, fim: '2026-12-14T22:00:00Z', nivel: 4, pegos: 7, meta: 7, total_equipe: 14 },
      ],
    }).filter((b) => b.id.startsWith('caca'))
    expect(b.emoji).toBe('🏆')
    expect(b.descricao).toBe('14 de 14 professores')
    expect(b.trilha?.marcos).toHaveLength(4)
    expect(b.trilha?.valor).toBe(14)
  })

  it('só a caça congelada é marcada como congelada', () => {
    const [congelada] = computeBadges({
      userId: 'u',
      turmas: [],
      checkinDates: [],
      cacasCongeladas: [
        { inicio: INICIO, fim: '2026-12-14T22:00:00Z', nivel: 2, pegos: 4, meta: 7, total_equipe: 14 },
      ],
    }).filter((b) => b.id.startsWith('caca'))
    expect(congelada.congelado).toBe(true)
    expect(caca(progresso(7, 4))[0].congelado).toBeUndefined()
  })

  it('o cartão de nível 0 e o convite à função ficam marcados como pendentes', () => {
    expect(caca(progresso(7, 0), { proprio: true })[0].caca?.pendente).toBe(true)
    expect(caca(null, { proprio: true, semPapel: true })[0].caca?.pendente).toBe(true)
    expect(caca(progresso(7, 1))[0].caca?.pendente).toBeUndefined()
    expect(caca(progresso(7, 4))[0].caca?.pendente).toBeUndefined()
  })

  it('caça congelada sem inicio rotula pelo semestre que fechou', () => {
    const tipo = (fim: string) =>
      computeBadges({
        userId: 'u',
        turmas: [],
        checkinDates: [],
        cacasCongeladas: [{ inicio: null, fim, nivel: 1, pegos: 1, meta: 7, total_equipe: 10 }],
      }).find((b) => b.id === 'caca-inicio')?.tipo
    expect(tipo('2026-12-14T22:00:00Z')).toContain('2º semestre de 2026')
    expect(tipo('2026-07-20T22:00:00Z')).toContain('1º semestre de 2026')
  })
})

describe('distintivos de ingresso', () => {
  const garantido = {
    desafio_id: 'd-2026-2',
    titulo: 'Forró na Rep 2026/2',
    estado: 'garantido' as const,
    emoji: '🎟️',
    titulo_distintivo: 'Ingresso garantido',
    desde: '2026-10-05',
    evento_data: '2026-11-28',
  }
  const presenca = {
    desafio_id: 'd-2027-1',
    titulo: 'Forró na Rep 2027/1',
    estado: 'presenca' as const,
    emoji: '🎉',
    titulo_distintivo: 'Marquei presença',
    desde: '2027-03-20',
    evento_data: '2027-05-15',
  }

  it('gera um por edição, logo depois dos personalizados, com os títulos das linhas', () => {
    const out = computeBadges({
      userId: 'u',
      turmas: [{ turma: 'Avançada', papel_danca: 'Condutor(a)' }],
      cargos: ['DJ'],
      distintivosCustom: [{ id: 'custom-a', emoji: '🏆', titulo: 'Especial', descricao: '' }],
      checkinDates: [],
      ingressos: [garantido, presenca],
    })
    const ids = out.map((b) => b.id)
    expect(ids.slice(0, 4)).toEqual(['cargo-DJ', 'custom-a', 'ingresso-d-2026-2', 'ingresso-d-2027-1'])
    // Igual aos distintivos especiais: o título é o evento, a frase do
    // estado vai na descrição
    const ingressos = out.filter((b) => b.id.startsWith('ingresso-'))
    expect(ingressos.map((b) => b.titulo)).toEqual(['Forró na Rep 2026/2', 'Forró na Rep 2027/1'])
    expect(ingressos.map((b) => b.descricao)).toEqual(['Ingresso garantido', 'Marquei presença'])
  })

  it('sem ingressos não muda nada', () => {
    const base = { userId: 'u', turmas: [], checkinDates: [] }
    expect(computeBadges({ ...base, ingressos: [] })).toEqual(computeBadges(base))
  })
})
describe('distintivo de formando', () => {
  const FORMATURA = {
    turma: 'Avançado',
    papel_danca: 'Condutor(a)' as const,
    inicio: '2026-07-20T22:00:00Z',
    fim: '2026-12-12T00:00:00Z',
  }
  const formandos = (formaturas: Parameters<typeof computeBadges>[0]['formaturas']) =>
    computeBadges({ userId: 'u', turmas: [], checkinDates: [], formaturas }).filter((b) =>
      b.id.startsWith('formatura'),
    )

  it('mostra turma, função e o semestre, congelado', () => {
    expect(formandos([FORMATURA])).toEqual([
      expect.objectContaining({
        id: 'formatura-2026-07-20T22:00:00Z-Avançado',
        emoji: '🎓',
        titulo: 'Formando(a) · Avançado',
        descricao: 'Condutor(a) na turma Avançado',
        tipo: 'Formatura · 2º semestre de 2026',
        congelado: true,
      }),
    ])
  })

  it('turma sem função diz só a turma', () => {
    expect(formandos([{ ...FORMATURA, papel_danca: null }])[0].descricao).toBe('Turma Avançado')
  })

  it('primeiro semestre da história (sem inicio) rotula pelo fim', () => {
    const [b] = formandos([{ ...FORMATURA, inicio: null }])
    expect(b.id).toBe('formatura-inicio-Avançado')
    expect(b.tipo).toBe('Formatura · 2º semestre de 2026')
  })

  it('duas turmas no mesmo semestre viram dois distintivos', () => {
    const ids = formandos([FORMATURA, { ...FORMATURA, turma: 'Intermediário' }]).map((b) => b.id)
    expect(new Set(ids).size).toBe(2)
  })

  it('vem depois das turmas e antes da função e da caça', () => {
    const ids = computeBadges({
      userId: 'u',
      turmas: [{ turma: 'Avançado', papel_danca: 'Condutor(a)' }],
      checkinDates: [],
      formaturas: [FORMATURA],
      cacasCongeladas: [
        { inicio: null, fim: '2026-06-30T00:00:00Z', nivel: 1, pegos: 1, meta: 7, total_equipe: 10 },
      ],
    }).map((b) => b.id.split('-')[0])
    expect(ids).toEqual(['turma', 'formatura', 'caca'])
  })
})

describe('distintivo da diretoria', () => {
  const S2 = { inicio: '2026-07-20T22:00:00Z', fim: '2026-12-12T00:00:00Z' }
  const diretoria = (equipe: Parameters<typeof computeBadges>[0]['equipe'], cargos?: string[]) =>
    computeBadges({ userId: 'u', turmas: [], checkinDates: [], cargos, equipe }).filter((b) =>
      b.id.startsWith('diretoria'),
    )

  it('um só por semestre, com os cargos na descrição', () => {
    expect(
      diretoria([
        { cargo: 'Membro de Recursos', ...S2 },
        { cargo: 'Professor(a)', ...S2 },
      ]),
    ).toEqual([
      expect.objectContaining({
        id: 'diretoria-2026-07-20T22:00:00Z',
        emoji: '🏛️',
        titulo: 'Diretoria 2026.2',
        descricao: 'Professor(a) · Membro de Recursos',
        tipo: 'Diretoria · 2º semestre de 2026',
        congelado: true,
      }),
    ])
  })

  it('DJ não conta: só DJ não ganha, e DJ some da descrição', () => {
    expect(diretoria([{ cargo: 'DJ', ...S2 }])).toEqual([])
    expect(diretoria([{ cargo: 'Professor(a)', ...S2 }, { cargo: 'DJ', ...S2 }])[0].descricao).toBe(
      'Professor(a)',
    )
  })

  it('dois semestres viram dois distintivos, o mais recente primeiro', () => {
    const S1 = { inicio: null, fim: '2026-08-17T00:00:00Z' }
    const lista = diretoria([{ cargo: 'Monitor(a)', ...S1 }, { cargo: 'Professor(a)', ...S2 }])
    expect(lista.map((b) => b.titulo)).toEqual(['Diretoria 2026.2', 'Diretoria 2026.1'])
    expect(new Set(lista.map((b) => b.id)).size).toBe(2)
  })

  it('vem logo depois dos cargos atuais', () => {
    const ids = computeBadges({
      userId: 'u',
      turmas: [{ turma: 'Avançado', papel_danca: 'Condutor(a)' }],
      checkinDates: [],
      cargos: ['Professor(a)'],
      equipe: [{ cargo: 'Professor(a)', ...S2 }],
    }).map((b) => b.id.split('-')[0])
    expect(ids).toEqual(['cargo', 'diretoria', 'turma'])
  })
})
