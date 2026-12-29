import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { EmptyState } from '../../../components/EmptyState'
import { Icone, type NomeIcone } from '../../../components/Icone'
import { BotaoAcao, BotaoIcone, Cabecalho, Confirmar, Folha, RotuloSecao, Segmentado, Tela } from '../../../components/ui'
import { useAuth } from '../../../context/AuthContext'
import { useToast } from '../../../context/ToastContext'
import {
  copiarItens,
  diasEntre,
  doTipo,
  etapasDoPlano,
  pendenciasAutomaticas,
  proximosDias,
  semanasDoPlano,
  situacaoDoPlano,
  type Etapa,
  type Situacao,
} from '../../../lib/planejamento'
import { Campo } from '../contexto'
import { usePlano } from './contexto'
import { Cartao, diaCurto, diaMes, LinhaDia, periodo } from './pecas'

const faltam = (n: number) => (n === 1 ? 'Falta 1 dia' : `Faltam ${n} dias`)

/** O título responde "onde estamos?"; a barra, "quanto já foi?". */
function Agora({ s, hoje, semana }: { s: Situacao; hoje: string; semana: string | null }) {
  const alvo = s.atual ?? s.proxima
  const titulo =
    s.fase === 'depois' ? 'Encerrado' : s.atual ? s.atual.nome : s.proxima ? faltam(diasEntre(hoje, s.proxima.de)) : ''
  const sub =
    s.fase === 'depois'
      ? 'Todas as etapas deste planejamento já passaram.'
      : s.atual
        ? s.atual.ate === hoje
          ? 'Último dia'
          : `Até ${diaCurto(s.atual.ate)}`
        : alvo && `para ${alvo.nome}, ${diaCurto(alvo.de)}`
  const pct = s.total ? Math.round((s.dadas / s.total) * 100) : 0
  return (
    <Cartao className="flex flex-col gap-3 p-5">
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-[32px] font-extrabold leading-[1.05] tracking-[-.03em]">{titulo}</h2>
        <p className="m-0 text-base font-bold text-ink2">{sub}</p>
      </div>
      {s.total > 0 && (
        <div className="flex flex-col gap-1.5">
          <div
            role="progressbar"
            aria-label="Aulas dadas"
            aria-valuenow={s.dadas}
            aria-valuemin={0}
            aria-valuemax={s.total}
            className="h-2.5 overflow-hidden rounded-full bg-sf2"
          >
            <div className="h-full rounded-full bg-verde-500" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-[13px] text-ink3">
            {[semana, `${s.dadas} de ${s.total} aulas dadas`].filter(Boolean).join(' · ')}
          </span>
        </div>
      )}
    </Cartao>
  )
}

function Atalho({ icone, cor, titulo, sub, para }: { icone: NomeIcone; cor: string; titulo: string; sub: string; para: string }) {
  const navigate = useNavigate()
  return (
    <button
      type="button"
      onClick={() => navigate(para)}
      className="flex min-w-0 flex-col gap-2.5 rounded-[20px] border border-linha bg-sf p-3.5 text-left text-ink transition-transform active:scale-[.98]"
    >
      <span className={`flex h-10 w-10 items-center justify-center rounded-[13px] border-2 border-preto text-preto ${cor}`}>
        <Icone nome={icone} tamanho={20} traco={2.3} />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-base font-extrabold leading-tight">{titulo}</span>
        <span className="text-[13px] leading-snug text-ink3">{sub}</span>
      </span>
    </button>
  )
}

function LinhaDoTempo({ etapas, hoje }: { etapas: Etapa[]; hoje: string }) {
  return (
    <Cartao className="px-4 py-3">
      <ol className="m-0 flex list-none flex-col p-0">
        {etapas.map((e, i) => {
          const passou = e.ate < hoje
          const agora = !passou && e.de <= hoje
          return (
            <li key={`${e.nome}-${e.de}`} className="flex gap-3" aria-current={agora ? 'step' : undefined}>
              <span className="flex w-5 shrink-0 flex-col items-center">
                <span
                  className={`mt-1.5 flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                    agora ? 'border-preto bg-brasa-500' : passou ? 'border-transparent bg-sf2 text-ink3' : 'border-ink3'
                  }`}
                >
                  {passou && <Icone nome="check" tamanho={12} traco={3} />}
                </span>
                {i < etapas.length - 1 && <span className="my-1 w-0.5 flex-1 rounded-full bg-sf2" />}
              </span>
              <span className={`flex min-w-0 flex-1 flex-col pb-3.5 pt-1 ${passou ? 'text-ink3' : ''}`}>
                <span className="text-base font-extrabold leading-tight">{e.nome}</span>
                <span className={`text-[13px] font-bold ${agora ? 'text-or-t' : 'text-ink2'}`}>
                  {agora ? `Agora · até ${diaMes(e.ate)}` : periodo(e.de, e.ate)}
                </span>
                {e.detalhe && <span className="text-[13px] leading-snug text-ink3">{e.detalhe}</span>}
              </span>
            </li>
          )
        })}
      </ol>
    </Cartao>
  )
}

export function PlanejamentoPage() {
  const navigate = useNavigate()
  const { planos, plano, itens, aulas, hoje, escolher } = usePlano()
  const [folha, setFolha] = useState<'novo' | 'editar' | null>(null)

  const cabecalho = (
    <Cabecalho
      titulo="Planejamento"
      sobretitulo="Organização"
      fallback="/organizador"
      acao={
        plano && (
          <>
            <BotaoIcone icone="engrenagem" rotulo={`Editar ${plano.nome}`} onClick={() => setFolha('editar')} />
            <BotaoIcone icone="mais" rotulo="Novo planejamento" onClick={() => setFolha('novo')} />
          </>
        )
      }
    />
  )
  const folhaPlano = folha && <FolhaPlanejamento modo={folha} onFechar={() => setFolha(null)} />

  if (!plano)
    return (
      <Tela>
        {cabecalho}
        <div className="px-4 pt-4">
          <EmptyState
            emoji="🗓️"
            titulo="Nenhum planejamento ainda"
            texto="Crie o período e monte turmas, aulas, eventos e nivelamento num lugar só."
          >
            <BotaoAcao onClick={() => setFolha('novo')}>Criar planejamento</BotaoAcao>
          </EmptyState>
        </div>
        {folhaPlano}
      </Tela>
    )

  const etapas = etapasDoPlano(itens, aulas)
  const semanas = semanasDoPlano(itens, aulas)
  const situacao = situacaoDoPlano(etapas, aulas, hoje)
  const comAula = semanas.filter((s) => s.numero !== null).length
  const atual = semanas.find((s) => s.inicio <= hoje && hoje <= s.fim)
  const proximos = proximosDias(itens, aulas, hoje)
  const autos = pendenciasAutomaticas(itens, aulas, hoje)
  const abertas = [
    ...autos.filter((p) => p.grave),
    ...doTipo(itens, 'pendencia').filter((p) => !p.dados.feita).map((p) => p.dados),
    ...autos.filter((p) => !p.grave),
  ]
  const nivelamento = etapas.find((e) => e.tipo === 'nivelamento' && e.ate >= hoje)
  const eventos = doTipo(itens, 'data').length
  const turmas = doTipo(itens, 'turma').length

  return (
    <Tela>
      {cabecalho}
      <div className="flex flex-col gap-5 px-4 pt-2 lg:grid lg:grid-cols-[1.25fr_1fr] lg:items-start">
        <div className="flex min-w-0 flex-col gap-5">
          {planos.length > 1 && (
            <Segmentado
              valor={plano.id}
              onChange={escolher}
              opcoes={planos.map((p) => ({ valor: p.id, rotulo: p.nome }))}
            />
          )}
          {etapas.length > 0 && (
            <Agora
              s={situacao}
              hoje={hoje}
              semana={atual?.numero ? `Semana ${atual.numero} de ${comAula}` : null}
            />
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <Atalho icone="feed" cor="bg-brasa-300" titulo="Semanas" sub={`${comAula} semanas com aula`} para="semanas" />
            <Atalho icone="agenda" cor="bg-azul-300" titulo="Calendário" sub={`${eventos} datas marcadas`} para="calendario" />
            <Atalho icone="camadas" cor="bg-verde-300" titulo="Turmas e aulas" sub={`${turmas} turmas · ${situacao.total} aulas`} para="turmas" />
            <Atalho
              icone="estrela"
              cor="bg-brasa-400"
              titulo="Nivelamento"
              sub={nivelamento ? diaCurto(nivelamento.de) : 'Dia, ficha e conceitos'}
              para="nivelamento"
            />
          </div>
          {proximos.length > 0 && (
            <section className="flex flex-col gap-2">
              <RotuloSecao>Próximos dias</RotuloSecao>
              <Cartao>
                {proximos.map((d) => (
                  <LinhaDia key={d.data} dia={d} hoje={d.data === hoje} />
                ))}
              </Cartao>
            </section>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <section className="flex flex-col gap-2">
            <RotuloSecao>Falta resolver{abertas.length > 0 && ` · ${abertas.length}`}</RotuloSecao>
            <button
              type="button"
              onClick={() => navigate('pendencias')}
              className="flex w-full flex-col gap-2 rounded-[20px] border border-linha bg-sf p-4 text-left text-ink"
            >
              {abertas.length === 0 && <span className="text-[15px] text-ink2">Nada em aberto. Tudo definido.</span>}
              {abertas.slice(0, 4).map((p, i) => (
                <span key={i} className="flex flex-col">
                  <span className="text-[15px] font-extrabold leading-snug">{p.titulo}</span>
                  {p.texto && <span className="line-clamp-2 text-[13px] leading-snug text-ink3">{p.texto}</span>}
                </span>
              ))}
              <span className="flex min-h-7 items-center justify-between pt-1 text-sm font-extrabold text-bl-t">
                {abertas.length > 4 ? `Ver todas as ${abertas.length}` : 'Abrir pendências'}
                <Icone nome="avancar" tamanho={16} />
              </span>
            </button>
          </section>
          {etapas.length > 0 && (
            <section className="flex flex-col gap-2">
              <RotuloSecao>Linha do tempo</RotuloSecao>
              <LinhaDoTempo etapas={etapas} hoje={hoje} />
            </section>
          )}
        </div>
      </div>
      {folhaPlano}
    </Tela>
  )
}

/** Criar um período (do zero ou a partir de outro), renomear ou excluir. */
function FolhaPlanejamento({ modo, onFechar }: { modo: 'novo' | 'editar'; onFechar: () => void }) {
  const { api } = useAuth()
  const toast = useToast()
  const { planos, plano, recarregarPlanos } = usePlano()
  const editando = modo === 'editar' && plano
  const [v, setV] = useState(editando ? { nome: plano.nome, inicio: plano.inicio, fim: plano.fim } : { nome: '', inicio: '', fim: '' })
  const [de, setDe] = useState(plano?.id ?? '')
  const [ocupado, setOcupado] = useState(false)
  const [excluindo, setExcluindo] = useState(false)

  const tentar = async (acao: () => Promise<void>) => {
    setOcupado(true)
    try {
      await acao()
      onFechar()
    } catch (e) {
      toast((e as Error).message, 'erro')
      setOcupado(false)
    }
  }
  const salvar = () => {
    if (!v.nome.trim() || !v.inicio || !v.fim) return toast('Preencha o nome e as duas datas', 'erro')
    if (v.fim < v.inicio) return toast('O fim vem antes do início', 'erro')
    void tentar(async () => {
      if (editando) {
        await api.salvarPlanejamento({ ...v, id: plano.id })
        await recarregarPlanos()
        toast('Salvo')
        return
      }
      const origem = planos.find((p) => p.id === de)
      const itens = origem ? copiarItens(await api.listItensPlano(origem.id), origem.inicio, v.inicio) : []
      await recarregarPlanos(await api.criarPlanejamento(v, itens))
      toast(`${v.nome.trim()} criado`)
    })
  }

  return (
    <>
      <Folha
        aberta
        onFechar={onFechar}
        titulo={editando ? 'Editar planejamento' : 'Novo planejamento'}
        rodape={
          <div className="flex gap-2.5">
            {editando && (
              <button
                type="button"
                disabled={ocupado}
                onClick={() => setExcluindo(true)}
                className="h-12 rounded-2xl px-4 text-[15px] font-extrabold text-or-t"
              >
                Excluir
              </button>
            )}
            <BotaoAcao tamanho="m" sombra={false} className="flex-1" disabled={ocupado} onClick={salvar}>
              {ocupado ? 'Um momento…' : editando ? 'Salvar' : 'Criar planejamento'}
            </BotaoAcao>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-3.5 px-5 pb-5">
          <div className="col-span-2">
            <Campo rotulo="Nome">
              <input className="input" aria-label="Nome" placeholder="Ex.: 2027.2" value={v.nome} onChange={(e) => setV({ ...v, nome: e.target.value })} />
            </Campo>
          </div>
          <Campo rotulo="Começa em">
            <input type="date" className="input" aria-label="Começa em" value={v.inicio} onChange={(e) => setV({ ...v, inicio: e.target.value })} />
          </Campo>
          <Campo rotulo="Termina em">
            <input type="date" className="input" aria-label="Termina em" value={v.fim} onChange={(e) => setV({ ...v, fim: e.target.value })} />
          </Campo>
          {!editando && planos.length > 0 && (
            <div className="col-span-2">
              <Campo
                rotulo="Aproveitar de"
                dica={de ? 'Copia turmas, temas, conceitos e regras. Datas, trocas e escala começam vazias.' : undefined}
              >
                <select className="input" aria-label="Aproveitar de" value={de} onChange={(e) => setDe(e.target.value)}>
                  <option value="">Começar do zero</option>
                  {planos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </Campo>
            </div>
          )}
        </div>
      </Folha>
      <Confirmar
        aberto={excluindo}
        titulo={`Excluir ${plano?.nome}?`}
        texto="Turmas, temas, datas, escala e pendências deste planejamento são apagados para toda a organização. Não dá para desfazer."
        ok="Excluir tudo"
        ocupado={ocupado}
        onOk={() =>
          void tentar(async () => {
            await api.removerPlanejamento(plano!.id)
            await recarregarPlanos()
            toast('Planejamento excluído')
          })
        }
        onVoltar={() => setExcluindo(false)}
      />
    </>
  )
}
