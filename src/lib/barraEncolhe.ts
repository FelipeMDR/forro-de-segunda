import { useEffect, useRef, useState } from 'react'

/**
 * A barra de navegação encolhe quando a pessoa desce a tela (está
 * lendo) e volta ao tamanho normal quando sobe (está procurando outra
 * coisa). Ela nunca some: as abas continuam a um toque.
 */
export interface EstadoBarra {
  /** Posição da rolagem na última decisão, não no último evento. */
  y: number
  encolhida: boolean
}

/** Movimento menor que isto é tremor do dedo, não mudança de direção. */
const FOLGA_PX = 6

/** Colada no topo a barra está sempre inteira. */
const TOPO_PX = 8

/**
 * Próximo estado depois de a tela rolar até `y`.
 *
 * `maximo` é o fim da página. O iPhone deixa puxar além das duas pontas
 * e devolve com um repique; sem prender `y` entre 0 e `maximo`, a volta
 * do fim da página contaria como subida e a barra cresceria sozinha.
 */
export function aoRolar(estado: EstadoBarra, y: number, maximo: number): EstadoBarra {
  const preso = Math.min(Math.max(y, 0), Math.max(maximo, 0))
  if (preso <= TOPO_PX) return { y: preso, encolhida: false }
  const passo = preso - estado.y
  // `estado.y` fica onde estava: passos pequenos seguidos se somam
  if (Math.abs(passo) < FOLGA_PX) return estado
  return { y: preso, encolhida: passo > 0 }
}

/** Se a barra deve estar encolhida agora, conforme a rolagem da janela. */
export function useBarraEncolhida(): boolean {
  const [encolhida, setEncolhida] = useState(false)
  const estado = useRef<EstadoBarra>({ y: 0, encolhida: false })

  useEffect(() => {
    estado.current = { y: window.scrollY, encolhida: false }
    const rolou = () => {
      const maximo = document.documentElement.scrollHeight - window.innerHeight
      estado.current = aoRolar(estado.current, window.scrollY, maximo)
      setEncolhida(estado.current.encolhida)
    }
    window.addEventListener('scroll', rolou, { passive: true })
    return () => window.removeEventListener('scroll', rolou)
  }, [])

  return encolhida
}
