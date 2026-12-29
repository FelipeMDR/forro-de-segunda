import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Cabecalho, ChipEscolha, Tela } from '../../../components/ui'
import { semanasDoPlano, trilhasDoPlano, type DiaPlano, type SemanaPlano } from '../../../lib/planejamento'
import { Dica } from '../contexto'
import { usePlano } from './contexto'
import { ItensDoDia, MarcaDia, periodo } from './pecas'

const vazio = (d: DiaPlano) => d.aulas.length === 0 && d.datas.length === 0

/** No celular, uma lista de dias; em tela grande, a grade da planilha. */
function Semana({ s, hoje }: { s: SemanaPlano; hoje: string }) {
  const { editar } = usePlano()
  const atual = s.inicio <= hoje && hoje <= s.fim
  return (
    <section className={`overflow-hidden rounded-[20px] border-[1.5px] bg-sf ${atual ? 'border-brasa-500' : 'border-linha'}`}>
      <header className="flex flex-col gap-0.5 px-4 pb-2.5 pt-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="m-0 text-lg font-extrabold tracking-[-.02em]">{periodo(s.inicio, s.fim)}</h2>
          <span className={`shrink-0 text-[13px] font-extrabold ${atual ? 'text-or-t' : 'text-ink3'}`}>
            {atual ? 'Esta semana' : s.numero ? `Semana ${s.numero}` : ''}
          </span>
        </div>
        {s.etapa && <span className="text-[13px] font-bold text-ink2">{s.etapa}</span>}
        {s.faixas.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => editar(f)}
            className="min-h-8 text-left text-[13px] font-bold text-bl-t"
          >
            {f.dados.nome}: {periodo(f.dados.de, f.dados.ate)}
          </button>
        ))}
      </header>
      <div className="border-t border-linha lg:grid lg:grid-cols-7">
        {s.dias.map((d) => (
          <div
            key={d.data}
            className={`gap-2 border-t border-linha py-2 pl-3 pr-1.5 first:border-t-0 lg:flex lg:min-h-[104px] lg:flex-col lg:border-l lg:border-t-0 lg:p-1.5 lg:first:border-l-0 ${
              vazio(d) ? 'hidden' : 'flex'
            } ${d.data === hoje ? 'bg-brasa-300/25' : ''}`}
          >
            <MarcaDia data={d.data} hoje={d.data === hoje} naGrade />
            <div className="flex min-w-0 flex-1 flex-col">
              <ItensDoDia dia={d} />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

export function SemanasPage() {
  const { plano, itens, aulas, hoje } = usePlano()
  const [trilha, setTrilha] = useState<string | null>(null)
  const [comPassadas, setComPassadas] = useState(false)
  if (!plano) return <Navigate to="/organizador/planejamento" replace />

  const todas = semanasDoPlano(itens, aulas).map((s) => ({
    ...s,
    dias: s.dias.map((d) => ({ ...d, aulas: d.aulas.filter((a) => !trilha || a.turma.dados.trilha === trilha) })),
  }))
  const passadas = todas.filter((s) => s.fim < hoje)
  const encerrado = passadas.length === todas.length
  const visiveis = comPassadas || encerrado ? todas : todas.filter((s) => s.fim >= hoje)

  return (
    <Tela>
      <Cabecalho titulo="Semanas" sobretitulo={`Planejamento ${plano.nome}`} fallback="/organizador/planejamento" />
      <div className="flex flex-col gap-3 px-4 pt-2">
        <div className="sem-barra -mx-4 flex gap-2 overflow-x-auto px-4">
          <ChipEscolha ativo={!trilha} onClick={() => setTrilha(null)}>
            Todas
          </ChipEscolha>
          {trilhasDoPlano(itens).map((t) => (
            <ChipEscolha key={t} ativo={trilha === t} onClick={() => setTrilha(t)}>
              {t}
            </ChipEscolha>
          ))}
        </div>
        {passadas.length > 0 && !encerrado && (
          <button
            type="button"
            onClick={() => setComPassadas(!comPassadas)}
            className="min-h-11 text-sm font-extrabold text-bl-t"
          >
            {comPassadas
              ? 'Esconder as semanas que já passaram'
              : passadas.length === 1
                ? 'Ver a semana que já passou'
                : `Ver as ${passadas.length} semanas que já passaram`}
          </button>
        )}
        {visiveis.length === 0 && <Dica>Cadastre turmas e datas para as semanas aparecerem aqui.</Dica>}
        {visiveis.map((s) => (
          <Semana key={s.inicio} s={s} hoje={hoje} />
        ))}
      </div>
    </Tela>
  )
}
