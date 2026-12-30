import { useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { useLembrado } from './memoriaTelas'

/**
 * As datas de "Encerrar semestre", para saber de que semestre é cada
 * foto (ver `periodoDe`) — null enquanto carrega pela primeira vez.
 */
export function useEncerramentos(): string[] | null {
  const { api } = useAuth()
  const [encerramentos, setEncerramentos] = useLembrado<string[] | null>('encerramentos', null)

  useEffect(() => {
    void api
      .encerramentosDeSemestre()
      .catch(() => [] as string[])
      .then((novos) =>
        // Encerramento não se desfaz: lista menor que a conhecida é
        // consulta que falhou (a api devolve [] no erro), não novidade
        setEncerramentos((atual) => (atual && atual.length > novos.length ? atual : novos)),
      )
  }, [api, setEncerramentos])

  return encerramentos
}
