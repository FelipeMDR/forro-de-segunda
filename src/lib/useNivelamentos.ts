import { useCallback } from 'react'
import { useAuth } from '../context/AuthContext'
import { toISODate } from './dates'
import { useLembrado } from './memoriaTelas'
import type { Nivelamento } from './nivelamento'
import { useAtualizacaoPeriodica } from './useAtualizacaoPeriodica'

/**
 * Os nivelamentos com a minha situação. Só quem está esperando a vez no
 * dia consulta de 15 em 15 segundos; para o resto, a cada cinco minutos.
 */
export function useNivelamentos() {
  const { api } = useAuth()
  const [lista, setLista] = useLembrado<Nivelamento[] | null>('nivelamentos', null)
  const carregar = useCallback(async () => {
    try {
      setLista(await api.listNivelamentos())
    } catch {
      // Sem a migração 053 não há nada a mostrar; sem internet, fica o que tinha
      setLista((l) => l ?? [])
    }
  }, [api, setLista])
  const hoje = toISODate(new Date())
  const esperando = lista?.some(
    (n) =>
      n.data === hoje &&
      !n.resultado_em &&
      n.inscricoes.some((i) => ['convidado', 'inscrito', 'na_fila', 'chamado'].includes(i.situacao)),
  )
  useAtualizacaoPeriodica(carregar, esperando ? 15_000 : 300_000)
  return { lista, carregar, hoje }
}
