import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { BotaoIcone, Cabecalho, Tela } from '../../../components/ui'
import { mondayOf, toISODate } from '../../../lib/dates'
import { doTipo } from '../../../lib/planejamento'
import { somaDias } from '../../../lib/trilha'
import { Dica } from '../contexto'
import { usePlano } from './contexto'
import { BotaoAdicionar, Cartao, COR_CATEGORIA, diaCurto, LinhaData } from './pecas'

const mesDe = (iso: string) => iso.slice(0, 7)
function somaMes(mes: string, n: number): string {
  const d = new Date(`${mes}-01T12:00:00`)
  d.setMonth(d.getMonth() + n)
  return mesDe(toISODate(d))
}

/** Tudo que tem dia marcado e não é aula. Tocar num dia filtra a lista. */
export function CalendarioPage() {
  const { plano, itens, hoje, adicionar } = usePlano()
  const [mes, setMes] = useState(() =>
    mesDe(!plano || (plano.inicio <= hoje && hoje <= plano.fim) ? hoje : plano.inicio),
  )
  const [dia, setDia] = useState<string | null>(null)
  if (!plano) return <Navigate to="/organizador/planejamento" replace />

  const datas = doTipo(itens, 'data').sort((a, b) => a.dados.de.localeCompare(b.dados.de))
  const caiEm = (de: string, ate: string) => datas.filter((d) => d.dados.de <= ate && (d.dados.ate || d.dados.de) >= de)
  const inicio = toISODate(mondayOf(new Date(`${mes}-01T12:00:00`)))
  const fimDoMes = somaDias(`${somaMes(mes, 1)}-01`, -1)
  const celulas: string[] = []
  for (let d = inicio; d <= fimDoMes || celulas.length % 7 !== 0; d = somaDias(d, 1)) celulas.push(d)
  const lista = dia ? caiEm(dia, dia) : caiEm(`${mes}-01`, fimDoMes)
  const nomeMes = new Date(`${mes}-01T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  const mudarMes = (n: number) => {
    setMes(somaMes(mes, n))
    setDia(null)
  }

  return (
    <Tela>
      <Cabecalho titulo="Calendário" sobretitulo={`Planejamento ${plano.nome}`} fallback="/organizador/planejamento" />
      <div className="flex flex-col gap-4 px-4 pt-2 lg:grid lg:grid-cols-[1.6fr_1fr] lg:items-start">
        <Cartao className="p-2.5">
          <div className="flex items-center justify-between">
            <BotaoIcone icone="voltar" rotulo="Mês anterior" onClick={() => mudarMes(-1)} />
            <h2 className="m-0 text-lg font-extrabold first-letter:uppercase" aria-live="polite">
              {nomeMes}
            </h2>
            <BotaoIcone icone="avancar" rotulo="Próximo mês" onClick={() => mudarMes(1)} />
          </div>
          <div className="grid grid-cols-7 gap-0.5 pb-1 pt-1 text-center text-xs font-bold text-ink3 lg:text-left" aria-hidden>
            {['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((d) => (
              <span key={d} className="lg:pl-3">{d}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {celulas.map((c) => {
              const doDia = caiEm(c, c)
              const fora = mesDe(c) !== mes
              return (
                <button
                  key={c}
                  type="button"
                  disabled={fora}
                  aria-pressed={dia === c}
                  aria-label={`${diaCurto(c)}${doDia.length ? `: ${doDia.map((d) => d.dados.nome).join(', ')}` : ''}`}
                  onClick={() => setDia(dia === c ? null : c)}
                  className={`flex min-h-[52px] min-w-0 flex-col items-center gap-1 rounded-xl border-[1.5px] p-1 lg:min-h-[92px] lg:items-stretch ${
                    dia === c ? 'border-brasa-500' : 'border-transparent'
                  } ${fora ? 'opacity-0' : 'hover:bg-chip'}`}
                >
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-[15px] font-extrabold ${
                      c === hoje ? 'bg-brasa-500 text-preto' : doDia.length ? 'text-ink' : 'text-ink3'
                    }`}
                  >
                    {Number(c.slice(8))}
                  </span>
                  <span className="flex justify-center gap-0.5 lg:hidden">
                    {doDia.slice(0, 4).map((d) => (
                      <span
                        key={d.id}
                        className={`h-2 w-2 rounded-full outline outline-1 outline-ink3 ${COR_CATEGORIA[d.dados.categoria]}`}
                      />
                    ))}
                  </span>
                  <span className="hidden flex-col gap-1 lg:flex">
                    {doDia.slice(0, 3).map((d) => (
                      <span
                        key={d.id}
                        className={`line-clamp-3 rounded-md px-1.5 py-0.5 text-left text-[11px] font-bold leading-tight ${COR_CATEGORIA[d.dados.categoria]}`}
                      >
                        {d.dados.nome}
                      </span>
                    ))}
                    {doDia.length > 3 && <span className="text-left text-xs text-ink3">+{doDia.length - 3}</span>}
                  </span>
                </button>
              )
            })}
          </div>
        </Cartao>

        <div className="flex min-w-0 flex-col gap-2.5">
          <div className="flex min-h-8 items-center justify-between gap-3 px-1">
            <h3 className="m-0 text-base font-extrabold">{dia ? diaCurto(dia) : 'No mês'}</h3>
            {dia && (
              <button type="button" className="min-h-8 text-sm font-extrabold text-bl-t" onClick={() => setDia(null)}>
                Ver o mês todo
              </button>
            )}
          </div>
          {lista.length > 0 ? (
            <Cartao className="flex flex-col gap-1 p-1.5">
              {lista.map((d) => (
                <LinhaData key={d.id} item={d} comData />
              ))}
            </Cartao>
          ) : (
            <Dica>{dia ? 'Nada marcado neste dia.' : 'Nada marcado neste mês.'} As aulas ficam em Semanas.</Dica>
          )}
          <BotaoAdicionar onClick={() => adicionar('data', { de: dia ?? '' })}>
            {dia ? 'Marcar neste dia' : 'Nova data'}
          </BotaoAdicionar>
        </div>
      </div>
    </Tela>
  )
}
