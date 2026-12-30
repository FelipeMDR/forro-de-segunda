import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ErrorState } from '../../components/ErrorState'
import { Spinner } from '../../components/Spinner'
import {
  BotaoAcao,
  Cabecalho,
  ChipEscolha,
  LinhaInterruptor,
  RotuloSecao,
  Tela,
} from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { toISODate } from '../../lib/dates'
import {
  BANCAS,
  defExame,
  EXAMES,
  fichaDoPlano,
  nomeExame,
  porConvite,
  tantosConceitos,
  type NivelExame,
  type TipoBanca,
} from '../../lib/nivelamento'
import { doTipo, planoPadrao, type DadosPlano, type ItemPlano } from '../../lib/planejamento'
import { Campo, Dica } from './contexto'
import { diaCurto } from './planejamento/pecas'

type Exames = Partial<Record<NivelExame, { hora: string; banca: TipoBanca }>>
interface Form {
  nome: string
  data: string
  inscricoes_de: string
  inscricoes_ate: string
}
const VAZIO: Form = { nome: 'Nivelamento', data: '', inscricoes_de: '', inscricoes_ate: '' }

/** O que impede de salvar, em palavras; null = pode. */
function problema(f: Form, exames: Exames): string | null {
  if (!f.nome.trim()) return 'Dê um nome ao nivelamento'
  if (!f.data) return 'Escolha o dia'
  if (!f.inscricoes_de || !f.inscricoes_ate) return 'Preencha o período de inscrição'
  if (f.inscricoes_de > f.inscricoes_ate) return 'As inscrições terminam antes de começar'
  if (f.inscricoes_ate > f.data) return 'As inscrições precisam terminar até o dia do nivelamento'
  if (Object.keys(exames).length === 0) return 'Escolha pelo menos um exame'
  return null
}

/** Criar ou editar o nivelamento. Datas e fichas já vêm do planejamento. */
export function FormNivelamentoPage() {
  const { id } = useParams()
  const { api } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [itens, setItens] = useState<ItemPlano[] | null>(null)
  const [form, setForm] = useState<Form>(VAZIO)
  const [exames, setExames] = useState<Exames>({})
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const usarData = (doPlano: DadosPlano['data'], todos: ItemPlano[]) => {
    const inscricao = doTipo(todos, 'data')
      .map((i) => i.dados)
      .filter((d) => d.categoria === 'inscricao' && d.de <= doPlano.de)
      .sort((a, b) => b.de.localeCompare(a.de))[0]
    setForm({
      nome: doPlano.nome,
      data: doPlano.de,
      inscricoes_de: inscricao?.de ?? '',
      inscricoes_ate: inscricao ? inscricao.ate || inscricao.de : '',
    })
  }

  useEffect(() => {
    let vivo = true
    const abrir = async () => {
      const [atual, planos] = await Promise.all([
        id ? api.filaNivelamento(id) : null,
        api.listPlanejamentos().catch(() => []),
      ])
      const hoje = toISODate(new Date())
      const plano = planoPadrao(planos, atual?.data ?? hoje)
      const doPlano = plano ? await api.listItensPlano(plano.id) : []
      if (!vivo) return
      if (atual) {
        setForm({
          nome: atual.nome,
          data: atual.data,
          inscricoes_de: atual.inscricoes_de,
          inscricoes_ate: atual.inscricoes_ate,
        })
        setExames(Object.fromEntries(atual.exames.map((e) => [e.nivel, { hora: e.hora, banca: e.banca }])))
      } else {
        const proxima = datasDoPlano(doPlano, hoje)[0]
        if (proxima) usarData(proxima, doPlano)
        setExames(
          Object.fromEntries(
            EXAMES.filter((e) => fichaDoPlano(doPlano, e.nivel)).map((e) => [e.nivel, padrao(e.nivel)]),
          ),
        )
      }
      setItens(doPlano)
    }
    abrir().catch((e) => vivo && setErro((e as Error).message))
    return () => {
      vivo = false
    }
  }, [api, id])

  const fichas = useMemo(
    () => new Map(EXAMES.map((e) => [e.nivel, fichaDoPlano(itens ?? [], e.nivel)])),
    [itens],
  )
  const sugestoes = id ? [] : datasDoPlano(itens ?? [], toISODate(new Date()))
  const [jaTinha, setJaTinha] = useState<Set<NivelExame>>(new Set())
  useEffect(() => {
    // Exame que já existe tem ficha guardada, mesmo que o planejamento tenha mudado
    if (id && itens) setJaTinha((s) => (s.size ? s : new Set(Object.keys(exames) as NivelExame[])))
  }, [id, itens, exames])

  const salvar = async () => {
    const falta = problema(form, exames)
    if (falta) return toast(falta, 'erro')
    setSalvando(true)
    try {
      const novo = await api.salvarNivelamento({
        ...(id ? { id } : {}),
        ...form,
        exames: EXAMES.filter((e) => exames[e.nivel]).map((e) => ({
          nivel: e.nivel,
          ...exames[e.nivel]!,
          ficha: fichas.get(e.nivel) ?? null,
        })),
      })
      toast(id ? 'Nivelamento salvo' : 'Nivelamento criado. Agora escolha os examinadores.')
      navigate(`/organizador/nivelamento/${novo}`, { replace: true })
    } catch (e) {
      toast((e as Error).message, 'erro')
      setSalvando(false)
    }
  }

  const campo = (chave: keyof Form) => ({
    className: 'input',
    value: form[chave],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [chave]: e.target.value }),
  })

  return (
    <Tela>
      <Cabecalho
        titulo={id ? 'Editar nivelamento' : 'Novo nivelamento'}
        sobretitulo="Painel"
        fallback="/organizador/nivelamento"
      />
      {erro ? (
        <div className="px-4 pt-4">
          <ErrorState erro={erro} />
        </div>
      ) : !itens ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-5 px-4 pt-2">
          {sugestoes.length > 0 && (
            <Campo rotulo="Do planejamento">
              <div className="flex flex-wrap gap-2">
                {sugestoes.map((d, i) => (
                  <ChipEscolha
                    key={i}
                    ativo={form.data === d.de && form.nome === d.nome}
                    onClick={() => usarData(d, itens)}
                  >
                    {diaCurto(d.de)}
                  </ChipEscolha>
                ))}
              </div>
            </Campo>
          )}
          <Campo rotulo="Nome">
            <input {...campo('nome')} maxLength={80} aria-label="Nome" />
          </Campo>
          <Campo rotulo="Dia">
            <input {...campo('data')} type="date" aria-label="Dia" />
          </Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Inscrições de">
              <input {...campo('inscricoes_de')} type="date" aria-label="Inscrições de" />
            </Campo>
            <Campo rotulo="Até">
              <input {...campo('inscricoes_ate')} type="date" aria-label="Inscrições até" />
            </Campo>
          </div>

          <section className="flex flex-col gap-2.5">
            <RotuloSecao>Exames do dia</RotuloSecao>
            <Dica>
              É um exame por vez, na ordem dos horários (sem horário, na ordem dos níveis). O próximo só começa quando a
              mesa encerra o anterior.
            </Dica>
            {EXAMES.map(({ nivel }) => {
              const ficha = fichas.get(nivel)
              const e = exames[nivel]
              const temFicha = Boolean(ficha) || jaTinha.has(nivel)
              const mudar = (parte: Partial<NonNullable<typeof e>>) =>
                setExames({ ...exames, [nivel]: { ...e!, ...parte } })
              return (
                <div key={nivel} className="flex flex-col gap-2.5">
                  <LinhaInterruptor
                    titulo={nomeExame(nivel)}
                    descricao={
                      ficha
                        ? `Ficha do ${defExame(nivel).de}, ${tantosConceitos(ficha.conceitos.length)}`
                        : temFicha
                          ? 'Fica com a ficha que já tem'
                          : `Cadastre os conceitos do ${defExame(nivel).de} no planejamento`
                    }
                    ligado={Boolean(e)}
                    disabled={!temFicha}
                    onChange={(v) => {
                      const { [nivel]: _fora, ...resto } = exames
                      setExames(v ? { ...exames, [nivel]: padrao(nivel) } : resto)
                    }}
                  />
                  {e && (
                    <div className="mb-2 flex flex-col gap-3 pl-3">
                      {porConvite({ nivel }) && (
                        <Dica>Sem inscrição: depois de criar, convide quem vai se apresentar na aba Inscritos.</Dica>
                      )}
                      <Campo rotulo="Quem avalia" dica={BANCAS[e.banca].descricao}>
                        <div className="flex flex-wrap gap-2">
                          {(Object.keys(BANCAS) as TipoBanca[]).map((b) => (
                            <ChipEscolha key={b} ativo={e.banca === b} onClick={() => mudar({ banca: b })}>
                              {BANCAS[b].rotulo}
                            </ChipEscolha>
                          ))}
                        </div>
                      </Campo>
                      <Campo rotulo="Começa às (opcional)">
                        <input
                          type="time"
                          className="input"
                          aria-label={`Horário do ${nomeExame(nivel)}`}
                          value={e.hora}
                          onChange={(ev) => mudar({ hora: ev.target.value })}
                        />
                      </Campo>
                    </div>
                  )}
                </div>
              )
            })}
          </section>

          <Dica>
            A ficha é copiada do planejamento quando você salva. Mudou um conceito lá? Abra aqui e salve de novo.
            Depois da primeira avaliação ela não muda mais.
          </Dica>
          <BotaoAcao bloco disabled={salvando} onClick={() => void salvar()}>
            {salvando ? 'Salvando…' : id ? 'Salvar' : 'Criar nivelamento'}
          </BotaoAcao>
        </div>
      )}
    </Tela>
  )
}

const padrao = (nivel: NivelExame): { hora: string; banca: TipoBanca } => ({
  hora: '',
  banca: nivel === 'av' ? 'todos' : 'dupla',
})

/** Os dias de nivelamento que o planejamento ainda prevê. */
const datasDoPlano = (itens: ItemPlano[], hoje: string) =>
  doTipo(itens, 'data')
    .map((i) => i.dados)
    .filter((d) => d.categoria === 'nivelamento' && d.de >= hoje)
    .sort((a, b) => a.de.localeCompare(b.de))
