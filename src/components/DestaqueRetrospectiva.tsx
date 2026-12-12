import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useNoite } from '../context/NoiteContext'
import { useLembrado } from '../lib/memoriaTelas'
import {
  carregarRetrospectivaAberta,
  desafioDoSemestre,
  periodoDoDesafio,
} from '../lib/retrospectiva'
import { codigoDoSemestre } from '../lib/storyRetrospectiva'
import { Icone } from './Icone'

/**
 * A retrospectiva na tela Hoje, o primeiro cartão de quem abre o app.
 *
 * Avisos e perfil já tinham o convite, mas só achava quem ia procurar.
 * Aqui ele aparece grande, com a cara do story que vai sair dali (o
 * laranja com o sol de raios), para ninguém passar o fim do semestre
 * sem ver. Mesmo critério dos outros convites: do encerramento até o
 * semestre seguinte começar (`retrospectivaAberta`).
 */
export function DestaqueRetrospectiva() {
  const { api } = useAuth()
  const { desafios } = useNoite()
  const [encerrado, setEncerrado] = useLembrado('retrospectivaAberta', false)

  useEffect(() => {
    let vivo = true
    void carregarRetrospectivaAberta(api)
      .then((e) => vivo && setEncerrado(e))
      .catch(() => vivo && setEncerrado(false))
    return () => {
      vivo = false
    }
  }, [api, setEncerrado])

  if (!encerrado) return null
  const principal = desafioDoSemestre(desafios)
  const codigo = principal ? codigoDoSemestre(periodoDoDesafio(principal).referencia) : null

  return (
    <Link
      to="/retrospectiva"
      className="relative flex flex-col gap-4 overflow-hidden rounded-[26px] border-2 border-preto bg-brasa-500 p-5 text-preto shadow-[0_5px_0_#000507] active:scale-[.98]"
      style={{ animation: 'estoura .6s cubic-bezier(.2,1.3,.4,1) both' }}
    >
      {/* O sol de raios do story, girando devagar atrás do texto */}
      <div
        aria-hidden
        className="pointer-events-none absolute -right-[160px] -top-[160px] h-[420px] w-[420px] rounded-full"
        style={{
          background: 'repeating-conic-gradient(rgba(0,5,7,.1) 0 7deg,transparent 7deg 20deg)',
          animation: 'gira 40s linear infinite',
        }}
      />
      <div className="relative flex flex-col gap-1">
        <span className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-[.06em]">
          <span className="pulso h-2.5 w-2.5 rounded-full bg-preto" />
          Chegou a sua retrospectiva
        </span>
        <span className="text-[34px] font-extrabold leading-[.98] tracking-[-.03em]">
          Seu semestre
          {codigo ? ` ${codigo}` : ''} em stories
        </span>
        <span className="text-[15px] font-semibold leading-snug">
          Quantas noites você dançou, com quem mais rodou o salão e a música que tocou a seu pedido.
        </span>
      </div>
      <span className="relative flex h-[56px] items-center justify-center gap-2.5 rounded-[18px] bg-preto text-lg font-extrabold text-branco">
        Ver minha retrospectiva
        <Icone nome="avancar" tamanho={22} traco={2.6} />
      </span>
    </Link>
  )
}
