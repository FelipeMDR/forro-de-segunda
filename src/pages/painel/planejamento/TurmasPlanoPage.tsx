import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { Icone } from '../../../components/Icone'
import { BotaoSuave, Cabecalho, RotuloSecao, Tela } from '../../../components/ui'
import { doTipo, type AulaPlano, type ItemDe } from '../../../lib/planejamento'
import { DIAS_SEMANA } from '../../../lib/types'
import { Dica } from '../contexto'
import { usePlano } from './contexto'
import { BotaoAdicionar, Cartao, diaMes, EtiquetaTrilha, LinhaAula, periodo } from './pecas'

function resumo(t: ItemDe<'turma'>, aulas: AulaPlano[]) {
  const dadas = aulas.filter((a) => a.turma.id === t.id && a.numero !== null)
  return {
    quando: [t.dados.dias.map((d) => DIAS_SEMANA[d].toLowerCase()).join(' e '), t.dados.hora].filter(Boolean).join(' · '),
    aulas: dadas.length
      ? `${dadas.length} aulas · ${periodo(dadas[0].data, dadas[dadas.length - 1].data)}`
      : 'Sem aulas: confira o início e os dias',
  }
}

export function TurmasPlanoPage() {
  const { plano, itens, aulas, adicionar } = usePlano()
  const navigate = useNavigate()
  if (!plano) return <Navigate to="/organizador/planejamento" replace />
  const turmas = doTipo(itens, 'turma')
  const etapas = [...new Set(turmas.map((t) => t.dados.etapa))]
  return (
    <Tela>
      <Cabecalho titulo="Turmas e aulas" sobretitulo={`Planejamento ${plano.nome}`} fallback="/organizador/planejamento" />
      <div className="flex flex-col gap-5 px-4 pt-2">
        {turmas.length === 0 && (
          <Dica>Cadastre a primeira turma. Com o dia, o início e o número de aulas, o app monta as datas.</Dica>
        )}
        {etapas.map((e) => (
          <section key={e} className="flex flex-col gap-2">
            {e && <RotuloSecao>{e}</RotuloSecao>}
            <div className="grid gap-2.5 lg:grid-cols-2">
              {turmas
                .filter((t) => t.dados.etapa === e)
                .map((t) => {
                  const r = resumo(t, aulas)
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => navigate(t.id)}
                      className="flex items-center gap-3 rounded-[20px] border border-linha bg-sf p-4 text-left text-ink"
                    >
                      <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                        <EtiquetaTrilha trilha={t.dados.trilha}>{t.dados.nome}</EtiquetaTrilha>
                        <span className="text-base font-extrabold leading-tight first-letter:uppercase">{r.quando}</span>
                        <span className="text-[13px] text-ink3">{r.aulas}</span>
                      </span>
                      <Icone nome="avancar" tamanho={18} className="shrink-0 text-ink3" />
                    </button>
                  )
                })}
            </div>
          </section>
        ))}
        <BotaoAdicionar onClick={() => adicionar('turma', { inicio: plano.inicio })}>Nova turma</BotaoAdicionar>
      </div>
    </Tela>
  )
}

export function TurmaPlanoPage() {
  const { plano, itens, aulas, editar, adicionar } = usePlano()
  const { id } = useParams()
  const turma = doTipo(itens, 'turma').find((t) => t.id === id)
  if (!plano || !turma) return <Navigate to="/organizador/planejamento/turmas" replace />
  const r = resumo(turma, aulas)
  const trocas = doTipo(itens, 'troca').filter((t) => t.dados.turma_id === turma.id)
  return (
    <Tela>
      <Cabecalho titulo={turma.dados.nome} sobretitulo="Turmas e aulas" fallback="/organizador/planejamento/turmas" />
      <div className="flex flex-col gap-5 px-4 pt-2 lg:grid lg:grid-cols-[1fr_1.6fr] lg:items-start">
        <div className="flex flex-col gap-5">
          <Cartao className="flex flex-col items-start gap-1.5 p-4">
            <EtiquetaTrilha trilha={turma.dados.trilha} />
            <span className="text-lg font-extrabold leading-tight first-letter:uppercase">{r.quando}</span>
            <span className="text-[15px] text-ink2">{[turma.dados.local, turma.dados.etapa].filter(Boolean).join(' · ')}</span>
            <span className="text-[15px] text-ink2">{r.aulas}</span>
            <BotaoSuave className="mt-2" bloco onClick={() => editar(turma)}>
              Editar turma
            </BotaoSuave>
          </Cartao>
          <section className="flex flex-col gap-2">
            <RotuloSecao>Aulas em data diferente</RotuloSecao>
            {trocas.length > 0 && (
              <Cartao className="p-1.5">
                {trocas.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => editar(t)}
                    className="flex min-h-11 w-full flex-col rounded-xl px-2 py-1.5 text-left text-ink hover:bg-chip"
                  >
                    <span className="text-[15px] font-bold">
                      {diaMes(t.dados.sem_aula)} → {t.dados.repoe_em ? diaMes(t.dados.repoe_em) : 'semana seguinte'}
                    </span>
                    {t.dados.motivo && <span className="text-[13px] text-ink3">{t.dados.motivo}</span>}
                  </button>
                ))}
              </Cartao>
            )}
            <BotaoAdicionar onClick={() => adicionar('troca', { turma_id: turma.id })}>Trocar uma data</BotaoAdicionar>
          </section>
        </div>
        <section className="flex min-w-0 flex-col gap-2">
          <RotuloSecao>Aulas</RotuloSecao>
          <Cartao className="flex flex-col gap-0.5 p-1.5">
            {aulas
              .filter((a) => a.turma.id === turma.id)
              .map((a) => (
                <LinhaAula key={a.data} aula={a} comData />
              ))}
          </Cartao>
          <Dica>Mudar o tema de uma aula muda em todas as turmas com o conteúdo de {turma.dados.trilha}.</Dica>
        </section>
      </div>
    </Tela>
  )
}
