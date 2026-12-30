import { useNavigate } from 'react-router-dom'
import { CartazNivelamento } from './nivelamento'
import { CartaoAtalho } from './ui'
import { cartoesDeHoje } from '../lib/nivelamento'
import { useNivelamentos } from '../lib/useNivelamentos'

/** O nivelamento na tela Hoje: some quando não há inscrição, fila nem resultado novo. */
export function CartaoNivelamento() {
  const navigate = useNavigate()
  const { lista, carregar, hoje } = useNivelamentos()
  if (!lista) return null
  const trabalho = lista.find((n) => n.data === hoje && !n.resultado_em && (n.examino || n.sou_mesa))
  return (
    <>
      {trabalho?.examino && (
        <CartaoAtalho
          icone="estrela"
          cor="#9BC22D"
          titulo="Avaliar no nivelamento"
          descricao="Deixe aberto: a ficha aparece quando sortearem você"
          onClick={() => navigate(`/nivelamento/${trabalho.id}/avaliar`)}
        />
      )}
      {trabalho?.sou_mesa && (
        <CartaoAtalho
          icone="pessoas"
          cor="#FFB98C"
          titulo="Mesa do nivelamento"
          descricao="Chamar a fila e cuidar de quem chegou"
          onClick={() => navigate(`/nivelamento/${trabalho.id}/mesa`)}
        />
      )}
      {cartoesDeHoje(lista, new Date(), hoje).map(({ nivelamento, situacao }) => (
        <CartazNivelamento key={nivelamento.id} n={nivelamento} situacao={situacao} onMudou={carregar} naTelaHoje />
      ))}
    </>
  )
}
