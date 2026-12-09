import { describe, expect, it } from 'vitest'
import { caberNaLargura, nomeDoRank } from '../../src/lib/storyRetrospectiva'

describe('nomeDoRank', () => {
  it('fica com o primeiro e o último nome', () => {
    expect(nomeDoRank('Carlos Eduardo Mitê da Silva')).toBe('Carlos Silva')
  })

  it('nome de uma ou duas palavras fica como está', () => {
    expect(nomeDoRank('Emily')).toBe('Emily')
    expect(nomeDoRank('Carlos Mitê')).toBe('Carlos Mitê')
  })

  it('ignora espaços sobrando', () => {
    expect(nomeDoRank('  Iuri   Souza  ')).toBe('Iuri Souza')
  })
})

describe('caberNaLargura', () => {
  // 10 "pixels" por caractere
  const medir = (t: string) => t.length * 10

  it('texto que cabe não muda', () => {
    expect(caberNaLargura('Emily', 100, medir)).toBe('Emily')
  })

  it('texto que não cabe ganha reticências dentro da largura', () => {
    const r = caberNaLargura('3 Carlos Miteiro', 100, medir)
    expect(r.endsWith('…')).toBe(true)
    expect(medir(r)).toBeLessThanOrEqual(100)
  })
})
