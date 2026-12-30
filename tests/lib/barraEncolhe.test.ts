import { describe, expect, it } from 'vitest'
import { aoRolar, type EstadoBarra } from '../../src/lib/barraEncolhe'

const FIM = 2000
const inteira = (y: number): EstadoBarra => ({ y, encolhida: false })
const pequena = (y: number): EstadoBarra => ({ y, encolhida: true })
const rolar = (inicio: EstadoBarra, ...ys: number[]) =>
  ys.reduce((estado, y) => aoRolar(estado, y, FIM), inicio)

describe('aoRolar', () => {
  it('descer encolhe e subir devolve o tamanho', () => {
    expect(rolar(inteira(0), 40).encolhida).toBe(true)
    expect(rolar(inteira(0), 40, 400, 380).encolhida).toBe(false)
  })

  it('continua pequena enquanto a pessoa só desce', () => {
    expect(rolar(inteira(0), 100, 300, 900, 1500).encolhida).toBe(true)
  })

  it('tremor do dedo não muda nada', () => {
    expect(rolar(pequena(500), 497, 501, 496)).toEqual(pequena(500))
    expect(rolar(inteira(500), 503, 499, 504)).toEqual(inteira(500))
  })

  it('rolagem lenta conta: os passos pequenos se somam', () => {
    expect(rolar(inteira(500), 502, 504, 506).encolhida).toBe(true)
    expect(rolar(pequena(500), 498, 496, 494).encolhida).toBe(false)
  })

  it('no topo está sempre inteira, inclusive puxando além dele', () => {
    expect(rolar(pequena(300), 0).encolhida).toBe(false)
    expect(rolar(inteira(0), -80, -40, 0).encolhida).toBe(false)
  })

  it('o repique do fim da página não conta como subida', () => {
    expect(rolar(pequena(1900), FIM, FIM + 90, FIM + 40, FIM).encolhida).toBe(true)
  })

  it('tela que não rola fica com a barra inteira', () => {
    expect(aoRolar(inteira(0), 60, -20)).toEqual(inteira(0))
  })
})
