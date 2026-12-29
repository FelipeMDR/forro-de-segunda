import { Navigate, useNavigate } from 'react-router-dom'
import { Icone } from '../../../components/Icone'
import { Cabecalho, RotuloSecao, Tela } from '../../../components/ui'
import { useToast } from '../../../context/ToastContext'
import { doTipo, pendenciasAutomaticas, type ItemDe } from '../../../lib/planejamento'
import { Dica } from '../contexto'
import { usePlano } from './contexto'
import { BotaoAdicionar, Cartao } from './pecas'

/** O que falta decidir: o que alguém anotou e o que o app percebeu sozinho. */
export function PendenciasPage() {
  const { plano, itens, aulas, hoje, editar, adicionar, salvar } = usePlano()
  const navigate = useNavigate()
  const toast = useToast()
  if (!plano) return <Navigate to="/organizador/planejamento" replace />
  const anotadas = doTipo(itens, 'pendencia')
  const autos = pendenciasAutomaticas(itens, aulas, hoje).sort((a, b) => Number(!!b.grave) - Number(!!a.grave))
  const marcar = (p: ItemDe<'pendencia'>) =>
    void salvar({ ...p, dados: { ...p.dados, feita: !p.dados.feita } }).catch((e) => toast((e as Error).message, 'erro'))

  const linha = (p: ItemDe<'pendencia'>) => (
    <div key={p.id} className="flex items-start">
      <button
        type="button"
        role="checkbox"
        aria-checked={p.dados.feita}
        aria-label={`${p.dados.titulo}: resolvida`}
        onClick={() => marcar(p)}
        className="flex h-11 w-11 shrink-0 items-center justify-center"
      >
        <span
          className={`flex h-6 w-6 items-center justify-center rounded-lg border-2 ${
            p.dados.feita ? 'border-preto bg-verde-500 text-preto' : 'border-ink3 text-transparent'
          }`}
        >
          <Icone nome="check" tamanho={14} traco={3.2} />
        </span>
      </button>
      <button
        type="button"
        onClick={() => editar(p)}
        className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-xl px-2 py-1.5 text-left text-ink hover:bg-chip"
      >
        <span className={`text-base font-extrabold leading-snug ${p.dados.feita ? 'text-ink3 line-through' : ''}`}>
          {p.dados.titulo}
        </span>
        {p.dados.texto && <span className="text-[13px] leading-snug text-ink3">{p.dados.texto}</span>}
      </button>
    </div>
  )
  const abertas = anotadas.filter((p) => !p.dados.feita)
  const feitas = anotadas.filter((p) => p.dados.feita)

  return (
    <Tela>
      <Cabecalho titulo="Pendências" sobretitulo={`Planejamento ${plano.nome}`} fallback="/organizador/planejamento" />
      <div className="flex flex-col gap-5 px-4 pt-2 lg:mx-auto lg:max-w-3xl">
        <section className="flex flex-col gap-2">
          <RotuloSecao>Anotadas pela equipe</RotuloSecao>
          {abertas.length > 0 && <Cartao className="flex flex-col gap-1 p-1.5">{abertas.map(linha)}</Cartao>}
          <BotaoAdicionar onClick={() => adicionar('pendencia')}>Nova pendência</BotaoAdicionar>
        </section>
        <section className="flex flex-col gap-2">
          <RotuloSecao>Falta preencher</RotuloSecao>
          <Dica>
            {autos.length
              ? 'O app encontra estas sozinho. Cada uma some quando a informação for preenchida.'
              : 'Nada faltando no planejamento.'}
          </Dica>
          {autos.length > 0 && (
            <Cartao className="flex flex-col gap-1 p-1.5">
              {autos.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => navigate(`/organizador/planejamento/${p.destino}`)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-ink hover:bg-chip"
                >
                  {p.grave && <Icone nome="alerta" tamanho={20} className="shrink-0 text-or-t" />}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-base font-extrabold leading-snug">{p.titulo}</span>
                    <span className="text-[13px] leading-snug text-ink3">{p.texto}</span>
                  </span>
                  <Icone nome="avancar" tamanho={18} className="shrink-0 text-ink3" />
                </button>
              ))}
            </Cartao>
          )}
        </section>
        {feitas.length > 0 && (
          <section className="flex flex-col gap-2">
            <RotuloSecao>Resolvidas</RotuloSecao>
            <Cartao className="flex flex-col gap-1 p-1.5">{feitas.map(linha)}</Cartao>
          </section>
        )}
      </div>
    </Tela>
  )
}
