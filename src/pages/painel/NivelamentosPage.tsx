import { useCallback, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Avatar } from '../../components/Avatar'
import { EmptyState } from '../../components/EmptyState'
import { ErrorState } from '../../components/ErrorState'
import { Icone } from '../../components/Icone'
import { FolhaFuncao } from '../../components/nivelamento'
import { Spinner } from '../../components/Spinner'
import {
  BotaoAcao,
  BotaoIcone,
  BotaoSuave,
  Cabecalho,
  CartaoAtalho,
  ChipEscolha,
  Confirmar,
  Etiqueta,
  LinhaPessoa,
  MenuAcoes,
  RotuloSecao,
  Segmentado,
  Tela,
} from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { downloadCSV } from '../../lib/csv'
import { toISODate } from '../../lib/dates'
import { useLembrado } from '../../lib/memoriaTelas'
import {
  aprovados,
  BANCAS,
  defExame,
  duplasDe,
  exameNaFrase,
  inscricoesAbertas,
  nomeExame,
  porConvite,
  semBancaPara,
  semDecisao,
  VEREDITO,
  type DuplaFila,
  type ExameFila,
  type FilaNivelamento,
  type InscricaoFila,
  type NivelExame,
  type SituacaoInscricao,
  type Veredito,
} from '../../lib/nivelamento'
import { PAPEIS_DANCA, type PapelDanca, type Profile } from '../../lib/types'
import { useAtualizacaoPeriodica } from '../../lib/useAtualizacaoPeriodica'
import { useNivelamentos } from '../../lib/useNivelamentos'
import { Dica, EscolherPessoa } from './contexto'
import { diaCurto, periodo } from './planejamento/pecas'

/** Os nivelamentos, do mais novo para o mais antigo. */
export function NivelamentosPage() {
  const navigate = useNavigate()
  const { lista, hoje } = useNivelamentos()
  return (
    <Tela>
      <Cabecalho titulo="Dia do nivelamento" sobretitulo="Painel" fallback="/organizador" />
      <div className="flex flex-col gap-2.5 px-4 pt-2">
        {!lista ? (
          <Spinner />
        ) : lista.length === 0 ? (
          <EmptyState
            emoji="📝"
            titulo="Nenhum nivelamento ainda"
            texto="Crie o primeiro: as datas e as fichas já vêm do planejamento."
          />
        ) : (
          lista.map((n) => (
            <CartaoAtalho
              key={n.id}
              icone="estrela"
              cor={n.resultado_em ? '#7CC6EE' : '#9BC22D'}
              titulo={n.nome}
              descricao={`${diaCurto(n.data)} · ${
                n.resultado_em
                  ? 'resultado liberado'
                  : n.data === hoje
                    ? 'é hoje'
                    : inscricoesAbertas(n, hoje)
                      ? 'inscrições abertas'
                      : n.data > hoje
                        ? `inscrições ${periodo(n.inscricoes_de, n.inscricoes_ate)}`
                        : 'resultado não liberado'
              }`}
              onClick={() => navigate(`/organizador/nivelamento/${n.id}`)}
            />
          ))
        )}
        <BotaoAcao bloco className="mt-2" onClick={() => navigate('/organizador/nivelamento/novo')}>
          <Icone nome="mais" />
          Novo nivelamento
        </BotaoAcao>
      </div>
    </Tela>
  )
}

type Aba = 'equipe' | 'inscritos' | 'resultado'

/** Um nivelamento por dentro: quem avalia, quem se inscreveu e o resultado. */
export function DetalheNivelamentoPage() {
  const { id = '' } = useParams()
  const { api } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [fila, setFila] = useLembrado<FilaNivelamento | null>(`nivelamento:fila:${id}`, null)
  const [erro, setErro] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [apagando, setApagando] = useState(false)

  const carregar = useCallback(async () => {
    try {
      setFila(await api.filaNivelamento(id))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [api, id, setFila])
  useAtualizacaoPeriodica(carregar, 15_000)

  const fazer = async (acao: () => Promise<void>, feito?: string) => {
    try {
      await acao()
      if (feito) toast(feito)
    } catch (e) {
      toast((e as Error).message, 'erro')
    }
    await carregar()
  }

  if (!fila)
    return (
      <Tela>
        <Cabecalho titulo="Nivelamento" sobretitulo="Painel" fallback="/organizador/nivelamento" />
        {erro ? (
          <div className="px-4 pt-4">
            <ErrorState erro={erro} onRetry={() => void carregar()} />
          </div>
        ) : (
          <Spinner />
        )}
      </Tela>
    )

  // No dia, e depois dele, o que interessa é o resultado
  const aba =
    (params.get('aba') as Aba | null) ?? (toISODate(new Date()) >= fila.data ? 'resultado' : 'equipe')
  const inscritos = fila.exames.reduce((s, e) => s + e.inscricoes.filter((i) => i.situacao !== 'recusou').length, 0)
  return (
    <Tela>
      <Cabecalho
        titulo={fila.nome}
        sobretitulo={diaCurto(fila.data)}
        fallback="/organizador/nivelamento"
        acao={<BotaoIcone icone="engrenagem" rotulo="Opções" onClick={() => setMenu(true)} />}
      />
      <div className="flex flex-col gap-5 px-4 pt-2">
        <CartaoAtalho
          icone="pessoas"
          cor="#FFB98C"
          titulo="Abrir a mesa"
          descricao="Chamar a fila no dia, com o sorteio dos examinadores"
          onClick={() => navigate(`/nivelamento/${id}/mesa`)}
        />
        <Segmentado
          valor={aba}
          onChange={(v) => setParams({ aba: v }, { replace: true })}
          opcoes={[
            { valor: 'equipe', rotulo: 'Equipe' },
            { valor: 'inscritos', rotulo: `Inscritos · ${inscritos}` },
            { valor: 'resultado', rotulo: 'Resultado' },
          ]}
        />
        {aba === 'equipe' && <Equipe fila={fila} fazer={fazer} />}
        {aba === 'inscritos' && <Inscritos fila={fila} fazer={fazer} />}
        {aba === 'resultado' && <Resultado fila={fila} fazer={fazer} />}
      </div>
      <MenuAcoes
        aberto={menu}
        onFechar={() => setMenu(false)}
        acoes={[
          { rotulo: 'Editar datas e exames', onClick: () => navigate(`/organizador/nivelamento/${id}/editar`) },
          {
            rotulo: 'Apagar nivelamento',
            perigo: true,
            onClick: () => {
              setMenu(false)
              setApagando(true)
            },
          },
        ]}
      />
      <Confirmar
        aberto={apagando}
        titulo="Apagar este nivelamento?"
        texto={
          inscritos > 0
            ? `As ${inscritos} inscrições vão junto, com as fichas avaliadas e o distintivo de quem participou. Não dá para desfazer.`
            : 'Ninguém se inscreveu ainda. Não dá para desfazer.'
        }
        ok="Apagar"
        onVoltar={() => setApagando(false)}
        onOk={() =>
          void api
            .removerNivelamento(id)
            .then(() => {
              toast('Nivelamento apagado')
              navigate('/organizador/nivelamento', { replace: true })
            })
            .catch((e) => toast((e as Error).message, 'erro'))
        }
      />
    </Tela>
  )
}

type Fazer = (acao: () => Promise<void>, feito?: string) => Promise<void>
const CARTAO = 'flex flex-col rounded-[20px] border border-linha bg-sf px-4 py-3'

function Equipe({ fila, fazer }: { fila: FilaNivelamento; fazer: Fazer }) {
  const { api } = useAuth()
  const [escolhendo, setEscolhendo] = useState<ExameFila | 'mesa' | null>(null)
  const noExame = escolhendo && escolhendo !== 'mesa' ? escolhendo : null
  const mesa = fila.mesa.map((p) => p.user_id)

  const trocarPapel = (e: ExameFila, userId: string, papeis: PapelDanca[], p: PapelDanca) =>
    fazer(() =>
      api.definirExaminador(e.id, userId, papeis.includes(p) ? papeis.filter((x) => x !== p) : [...papeis, p]),
    )
  return (
    <>
      <Dica>
        As duplas são fixas: o sorteio escolhe a dupla, e os dois avaliam juntos o dia todo. Quem faz a função oposta à
        do aluno dança com ele; o outro fica de fora.
      </Dica>
      {fila.exames.map((e) => {
        const falta = semBancaPara(e)
        if (e.banca === 'dupla') return <Duplas key={e.id} exame={e} fazer={fazer} />
        return (
          <section key={e.id} className="flex flex-col gap-2">
            <TituloExame exame={e} />
            {falta.length > 0 && (
              <p className="px-1 text-[13px] font-bold leading-snug text-or-t">
                {e.examinadores.length === 0
                  ? 'Escolha os examinadores deste exame.'
                  : `Ainda não dá para avaliar ${falta.map((p) => p.toLowerCase()).join(' nem ')} com esta equipe.`}
              </p>
            )}
            {e.examinadores.length > 0 && (
              <div className={CARTAO}>
                {e.examinadores.map((x) => (
                  <div key={x.user_id} className="flex flex-col gap-2 border-b border-linha py-2.5 last:border-none">
                    <div className="flex items-center gap-3">
                      <Avatar nome={x.nome} url={x.avatar_url} tamanho={38} />
                      <span className="min-w-0 flex-1 truncate text-base font-extrabold">{x.nome}</span>
                      <BotaoIcone
                        icone="fechar"
                        rotulo={`Tirar ${x.nome} deste exame`}
                        tamanhoIcone={18}
                        onClick={() =>
                          void fazer(() => api.definirExaminador(e.id, x.user_id, []), `${x.nome} saiu do exame`)
                        }
                      />
                    </div>
                    <div className="flex gap-2">
                      {PAPEIS_DANCA.map((p) => (
                        <ChipEscolha
                          key={p}
                          ativo={x.papeis.includes(p)}
                          className="flex-1"
                          // Tirar a última função é tirar do exame: para isso há o X
                          disabled={x.papeis.length === 1 && x.papeis[0] === p}
                          onClick={() => void trocarPapel(e, x.user_id, x.papeis, p)}
                        >
                          {p}
                        </ChipEscolha>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <BotaoSuave onClick={() => setEscolhendo(e)}>
              <Icone nome="mais" tamanho={18} />
              Adicionar examinador
            </BotaoSuave>
          </section>
        )
      })}

      <section className="flex flex-col gap-2">
        <RotuloSecao>Mesa</RotuloSecao>
        <Dica>
          A organização já pode chamar a fila. Adicione aqui quem mais vai ajudar no dia. Essa pessoa não vê quem
          passou.
        </Dica>
        {fila.mesa.length > 0 && (
          <div className={CARTAO}>
            {fila.mesa.map((p) => (
              <div key={p.user_id} className="flex items-center gap-3 border-b border-linha py-1.5 last:border-none">
                <Avatar nome={p.nome} url={p.avatar_url} tamanho={38} />
                <span className="min-w-0 flex-1 truncate text-base font-extrabold">{p.nome}</span>
                <BotaoIcone
                  icone="fechar"
                  rotulo={`Tirar ${p.nome} da mesa`}
                  tamanhoIcone={18}
                  onClick={() =>
                    void fazer(() => api.definirMesa(fila.id, mesa.filter((u) => u !== p.user_id)), `${p.nome} saiu da mesa`)
                  }
                />
              </div>
            ))}
          </div>
        )}
        <BotaoSuave onClick={() => setEscolhendo('mesa')}>
          <Icone nome="mais" tamanho={18} />
          Adicionar à mesa
        </BotaoSuave>
      </section>

      <EscolherPessoa
        aberta={escolhendo !== null}
        titulo={noExame ? `Examinador do ${nomeExame(noExame.nivel)}` : 'Quem ajuda na mesa'}
        excluir={noExame ? noExame.examinadores.map((x) => x.user_id) : mesa}
        onFechar={() => setEscolhendo(null)}
        onEscolher={(p) => {
          setEscolhendo(null)
          if (!noExame) return void fazer(() => api.definirMesa(fila.id, [...mesa, p.id]), `${p.nome} está na mesa`)
          // Sem função no perfil, entra nas duas e a organização desmarca
          const papeis = p.papel_principal ? [p.papel_principal] : PAPEIS_DANCA
          void fazer(() => api.definirExaminador(noExame.id, p.id, papeis), `${p.nome} é examinador(a)`)
        }}
      />
    </>
  )
}

function TituloExame({ exame }: { exame: ExameFila }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <RotuloSecao>{nomeExame(exame.nivel)}</RotuloSecao>
      <span className="shrink-0 text-[13px] text-ink3">{BANCAS[exame.banca].rotulo}</span>
    </div>
  )
}

const primeiroNome = (p: { nome: string }) => p.nome.split(' ')[0]

/** As duplas fixas de um exame: montar, trocar uma pessoa, desfazer. */
function Duplas({ exame, fazer }: { exame: ExameFila; fazer: Fazer }) {
  const { api } = useAuth()
  /** O lugar que está sendo preenchido. Sem `par`, é a primeira pessoa de uma dupla nova. */
  const [vaga, setVaga] = useState<{ papel: PapelDanca; par?: { id: string; nome: string }; numero?: number } | null>(
    null,
  )
  const duplas = duplasDe(exame.examinadores)
  const emDupla = duplas.flatMap((d) => [d.condutor.user_id, d.conduzido.user_id])
  const soltos = exame.examinadores.filter((x) => !emDupla.includes(x.user_id))

  const lugar = (d: DuplaFila, papel: PapelDanca) => {
    const [quem, par] = papel === 'Condutor(a)' ? [d.condutor, d.conduzido] : [d.conduzido, d.condutor]
    return (
      <LinhaPessoa
        avatar={<Avatar nome={quem.nome} url={quem.avatar_url} tamanho={38} />}
        nome={quem.nome}
        sub={papel}
        seta={false}
        direita={<span className="shrink-0 text-[13px] font-bold text-ink2">Trocar</span>}
        onClick={() => setVaga({ papel, par: { id: par.user_id, nome: par.nome }, numero: d.numero })}
      />
    )
  }
  return (
    <section className="flex flex-col gap-2">
      <TituloExame exame={exame} />
      {duplas.length === 0 && (
        <p className="px-1 text-[13px] font-bold leading-snug text-or-t">Monte a primeira dupla deste exame.</p>
      )}
      {duplas.map((d) => (
        <div key={d.numero} className={CARTAO}>
          <div className="flex items-center justify-between">
            <span className="px-2 text-[15px] font-extrabold">Dupla {d.numero}</span>
            <BotaoIcone
              icone="fechar"
              rotulo={`Tirar a dupla ${d.numero} deste exame`}
              tamanhoIcone={18}
              onClick={() =>
                void fazer(async () => {
                  await api.definirExaminador(exame.id, d.condutor.user_id, [])
                  await api.definirExaminador(exame.id, d.conduzido.user_id, [])
                }, `${primeiroNome(d.condutor)} e ${primeiroNome(d.conduzido)} saíram do exame`)
              }
            />
          </div>
          <div className="[&>:last-child]:border-none">
            {lugar(d, 'Condutor(a)')}
            {lugar(d, 'Conduzido(a)')}
          </div>
        </div>
      ))}
      {soltos.length > 0 && (
        <div className={CARTAO}>
          <span className="px-2 pt-1 text-[15px] font-extrabold">Sem dupla</span>
          <span className="px-2 pb-1 text-[13px] leading-snug text-or-t">
            Fora do sorteio até entrar numa dupla.
          </span>
          {soltos.map((x) => (
            <div key={x.user_id} className="flex items-center gap-3 border-b border-linha p-2 last:border-none">
              <Avatar nome={x.nome} url={x.avatar_url} tamanho={38} />
              <span className="min-w-0 flex-1 truncate text-base font-extrabold">{x.nome}</span>
              <BotaoIcone
                icone="fechar"
                rotulo={`Tirar ${x.nome} deste exame`}
                tamanhoIcone={18}
                onClick={() =>
                  void fazer(() => api.definirExaminador(exame.id, x.user_id, []), `${x.nome} saiu do exame`)
                }
              />
            </div>
          ))}
        </div>
      )}
      <BotaoSuave onClick={() => setVaga({ papel: 'Condutor(a)' })}>
        <Icone nome="mais" tamanho={18} />
        Montar dupla
      </BotaoSuave>

      <EscolherPessoa
        // Do primeiro para o segundo nome a lista volta ao topo
        key={vaga?.par?.id}
        aberta={vaga !== null}
        titulo={
          vaga?.par
            ? `${vaga.papel} na dupla com ${primeiroNome(vaga.par)}`
            : 'Quem é o condutor(a) da dupla?'
        }
        excluir={[...emDupla, ...(vaga?.par ? [vaga.par.id] : [])]}
        onFechar={() => setVaga(null)}
        onEscolher={(p) => {
          if (!vaga?.par) return setVaga({ papel: 'Conduzido(a)', par: p })
          const { papel, par, numero } = vaga
          setVaga(null)
          const [condutor, conduzido] = papel === 'Condutor(a)' ? [p.id, par.id] : [par.id, p.id]
          void fazer(
            () => api.definirDupla(exame.id, condutor, conduzido, numero),
            `${primeiroNome(par)} e ${primeiroNome(p)} são uma dupla`,
          )
        }}
      />
    </section>
  )
}

const SITUACAO: Record<SituacaoInscricao, string> = {
  convidado: 'Sem resposta',
  recusou: 'Não vai',
  inscrito: 'Não chegou',
  na_fila: 'Na fila',
  chamado: 'Avaliando',
  avaliado: 'Avaliado(a)',
  ausente: 'Não apareceu',
}

/** Aqui a pessoa ainda não chegou porque o dia não veio: o que importa é a resposta. */
const situacaoDoConvite = (s: SituacaoInscricao) => (s === 'inscrito' ? 'Vai' : SITUACAO[s])

/** O exame final não tem inscrição: a organização escolhe quem se apresenta. */
function Convidados({ exame, fila, fazer }: { exame: ExameFila; fila: FilaNivelamento; fazer: Fazer }) {
  const { api } = useAuth()
  const [escolhendo, setEscolhendo] = useState(false)
  const [quem, setQuem] = useState<Profile | null>(null)
  const [cancelando, setCancelando] = useState<InscricaoFila | null>(null)
  const fechado = fila.resultado_em !== null || exame.etapa === 'acabou' || fila.data < toISODate(new Date())
  const semResposta = exame.inscricoes.filter((i) => i.situacao === 'convidado').length
  const vazio = exame.inscricoes.length === 0
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <RotuloSecao>Exame final · por convite</RotuloSecao>
        {semResposta > 0 && <span className="shrink-0 text-[13px] text-ink3">{semResposta} sem resposta</span>}
      </div>
      {!fechado && (
        <Dica>
          Aqui não tem inscrição: vocês escolhem quem se apresenta. O convite aparece nos Avisos e na tela Hoje da
          pessoa, e ela responde por lá.
        </Dica>
      )}
      {!vazio && (
        <div className="flex flex-col">
          {[...exame.inscricoes]
            .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
            .map((i) => (
              <div key={i.id} className="flex min-h-[56px] items-center gap-3 border-b border-linha px-2">
                <Avatar nome={i.nome} url={i.avatar_url} tamanho={38} />
                {/* A resposta embaixo: ao lado, com o botão, ela cortava o nome */}
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 py-2">
                  <span className="truncate text-base font-extrabold">{i.nome}</span>
                  <span className="flex items-center gap-2 text-[13px] text-ink3">
                    <Etiqueta cor={i.situacao === 'inscrito' ? 'verde' : i.situacao === 'convidado' ? 'pessego' : 'chip'}>
                      {situacaoDoConvite(i.situacao)}
                    </Etiqueta>
                    {i.papel_danca}
                  </span>
                </span>
                {!fechado && !['chamado', 'avaliado'].includes(i.situacao) && (
                  <BotaoIcone
                    icone="fechar"
                    rotulo={`Cancelar o convite de ${i.nome}`}
                    tamanhoIcone={18}
                    onClick={() => setCancelando(i)}
                  />
                )}
              </div>
            ))}
        </div>
      )}
      {vazio && fechado && <p className="px-1 py-2 text-[15px] text-ink3">Ninguém foi convidado.</p>}
      {!fechado && (
        <BotaoSuave bloco onClick={() => setEscolhendo(true)}>
          <Icone nome="mais" tamanho={18} />
          Convidar para o exame final
        </BotaoSuave>
      )}

      <EscolherPessoa
        aberta={escolhendo && quem === null}
        titulo="Quem vai para o exame final?"
        // Quem recusou pode ser convidado de novo
        excluir={exame.inscricoes.filter((i) => i.situacao !== 'recusou').map((i) => i.user_id)}
        onEscolher={setQuem}
        onFechar={() => setEscolhendo(false)}
      />
      <FolhaFuncao
        pessoa={quem}
        onFechar={() => setQuem(null)}
        onEscolher={(p) => {
          const { id, nome } = quem!
          setQuem(null)
          setEscolhendo(false)
          void fazer(() => api.convidarExameFinal(exame.id, id, p), `Convite enviado para ${nome}`)
        }}
      />
      <Confirmar
        aberto={cancelando !== null}
        titulo={`Cancelar o convite de ${cancelando?.nome.split(' ')[0]}?`}
        texto="O convite some do app da pessoa. Se ela já respondeu, avise também por fora."
        ok="Cancelar convite"
        onVoltar={() => setCancelando(null)}
        onOk={() => {
          const { user_id } = cancelando!
          setCancelando(null)
          void fazer(() => api.convidarExameFinal(exame.id, user_id, null), 'Convite cancelado')
        }}
      />
    </section>
  )
}

function Inscritos({ fila, fazer }: { fila: FilaNivelamento; fazer: Fazer }) {
  const total = fila.exames.some((e) => e.inscricoes.length > 0)
  const final = fila.exames.find(porConvite)
  return (
    <>
      {final && <Convidados exame={final} fila={fila} fazer={fazer} />}
      {fila.exames.filter((e) => !porConvite(e)).map((e) => {
        const quantos = (p: PapelDanca) => e.inscricoes.filter((i) => i.papel_danca === p).length
        return (
          <section key={e.id} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3">
              <RotuloSecao>{nomeExame(e.nivel)}</RotuloSecao>
              <span className="shrink-0 text-[13px] text-ink3">
                {quantos('Condutor(a)')} cond. · {quantos('Conduzido(a)')} conduz.
              </span>
            </div>
            {e.inscricoes.length === 0 && <p className="px-1 py-2 text-[15px] text-ink3">Ninguém inscrito ainda.</p>}
            {[...e.inscricoes]
              .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
              .map((i) => (
                <div key={i.id} className="flex min-h-[56px] items-center gap-3 border-b border-linha px-2">
                  <Avatar nome={i.nome} url={i.avatar_url} tamanho={38} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-base font-extrabold">{i.nome}</span>
                    <span className="text-[13px] text-ink3">{i.papel_danca}</span>
                  </span>
                  {i.situacao !== 'inscrito' && <Etiqueta>{SITUACAO[i.situacao]}</Etiqueta>}
                </div>
              ))}
          </section>
        )
      })}
      {total && (
        <BotaoSuave
          bloco
          onClick={() =>
            downloadCSV(
              `nivelamento-inscritos-${fila.data}`,
              ['Exame', 'Nome', 'Função', 'Situação'],
              fila.exames.flatMap((e) =>
                e.inscricoes.map((i) => [
                  nomeExame(e.nivel),
                  i.nome,
                  i.papel_danca,
                  porConvite(e) ? situacaoDoConvite(i.situacao) : SITUACAO[i.situacao],
                ]),
              ),
            )
          }
        >
          <Icone nome="baixar" tamanho={18} />
          Baixar inscritos (CSV)
        </BotaoSuave>
      )}
    </>
  )
}

function Resultado({ fila, fazer }: { fila: FilaNivelamento; fazer: Fazer }) {
  const { api } = useAuth()
  const navigate = useNavigate()
  const [confirmando, setConfirmando] = useState(false)
  const [decidindo, setDecidindo] = useState<InscricaoFila | null>(null)
  const pendentes = semDecisao(fila)
  const passaram = aprovados(fila)
  const nivelDe = new Map(fila.exames.flatMap((e) => e.inscricoes.map((i) => [i.id, e.nivel])))
  const reprovados = fila.exames.flatMap((e) => e.inscricoes.filter((i) => i.veredito === 'reprovado'))
  const esperando = fila.exames.reduce((s, e) => s + e.inscricoes.filter((i) => i.situacao === 'na_fila').length, 0)
  const naoComecaram = fila.exames
    .filter((e) => e.etapa === 'depois' && e.inscricoes.some((i) => i.situacao !== 'recusou'))
    .map((e) => exameNaFrase(e.nivel))
  const liberado = fila.resultado_em !== null
  const verFicha = (i: InscricaoFila) => navigate(`/nivelamento/resultado/${i.id}`)
  const linha = (i: InscricaoFila, sub: string, onClick: () => void) => (
    <LinhaPessoa
      key={i.id}
      avatar={<Avatar nome={i.nome} url={i.avatar_url} tamanho={38} />}
      nome={i.nome}
      sub={sub}
      onClick={onClick}
    />
  )
  const decidir = (v: Veredito) => {
    const i = decidindo!
    setDecidindo(null)
    void fazer(() => api.decidirNivelamento(i.id, v), `${i.nome}: ${VEREDITO[v].toLowerCase()}`)
  }

  return (
    <>
      {passaram.length + reprovados.length + pendentes.length === 0 && (
        <EmptyState
          emoji="📝"
          titulo="Nenhuma avaliação ainda"
          texto="Os aprovados aparecem aqui conforme os examinadores fecham as fichas."
        />
      )}

      {pendentes.length > 0 && (
        <section className="flex flex-col gap-1">
          <RotuloSecao>Falta decidir · {pendentes.length}</RotuloSecao>
          {pendentes.map((i) =>
            linha(
              i,
              `${nomeExame(i.nivel)} · ${i.situacao === 'chamado' ? 'sendo avaliado(a)' : 'em conversa'}`,
              () => setDecidindo(i),
            ),
          )}
        </section>
      )}

      {passaram.length > 0 && (
        <section className="flex flex-col gap-3">
          <RotuloSecao>Aprovados · {passaram.length}</RotuloSecao>
          {fila.exames
            .filter((e) => passaram.some((a) => a.nivel === e.nivel))
            .map((e) => (
              <div key={e.id} className={CARTAO}>
                <span className="pb-1 text-[17px] font-extrabold">
                  {e.nivel === 'av' ? 'Passaram no exame final' : `Vão para o ${defExame(e.nivel).para}`}
                </span>
                {passaram.filter((a) => a.nivel === e.nivel).map((a) => linha(a, a.papel_danca, () => verFicha(a)))}
              </div>
            ))}
          <Dica>Quem passou em dois níveis aparece só no mais alto. As turmas vocês montam como sempre.</Dica>
          <BotaoSuave
            bloco
            onClick={() =>
              downloadCSV(
                `nivelamento-aprovados-${fila.data}`,
                ['Nível', 'Nome', 'Função'],
                passaram.map((a) => [defExame(a.nivel).para, a.nome, a.papel_danca]),
              )
            }
          >
            <Icone nome="baixar" tamanho={18} />
            Baixar aprovados (CSV)
          </BotaoSuave>
        </section>
      )}

      {reprovados.length > 0 && (
        <details className="flex flex-col">
          <summary className="cursor-pointer px-1 py-2 text-[15px] font-extrabold">
            Não aprovados · {reprovados.length}
          </summary>
          {reprovados.map((i) => linha(i, nomeExame(nivelDe.get(i.id) as NivelExame), () => verFicha(i)))}
        </details>
      )}

      {liberado ? (
        <section className="flex flex-col gap-2.5 rounded-[26px] border border-linha bg-sf p-5">
          <span className="text-[21px] font-extrabold">Resultado liberado</span>
          <span className="text-[15px] leading-snug text-ink2">
            Cada aluno já vê a própria ficha. Os outros só veem que a pessoa marcou presença no exame.
          </span>
          <BotaoSuave perigo onClick={() => void fazer(() => api.liberarNivelamento(fila.id, false), 'Resultado recolhido')}>
            Recolher o resultado
          </BotaoSuave>
        </section>
      ) : (
        passaram.length + reprovados.length > 0 && (
          <div className="flex flex-col gap-2">
            <BotaoAcao bloco disabled={pendentes.length > 0} onClick={() => setConfirmando(true)}>
              Liberar o resultado no app
            </BotaoAcao>
            <span className="px-1 text-center text-[13px] leading-snug text-ink3">
              {pendentes.length > 0
                ? 'Decida os casos em aberto antes de liberar.'
                : 'Faça isso depois do anúncio no microfone.'}
            </span>
          </div>
        )
      )}

      <Confirmar
        aberto={confirmando}
        titulo="Já anunciou no microfone?"
        texto={
          <>
            Os alunos passam a ver se foram aprovados e a ficha completa, com o nome de quem avaliou.
            {naoComecaram.length > 0 &&
              ` Atenção: ainda não ${naoComecaram.length === 1 ? 'começou' : 'começaram'}: ${naoComecaram.join(', ')}.`}
            {esperando > 0 &&
              ` Ainda ${esperando === 1 ? 'tem 1 pessoa' : `tem ${esperando} pessoas`} na fila, e ela fecha ao liberar.`}
          </>
        }
        ok="Liberar"
        onVoltar={() => setConfirmando(false)}
        onOk={() => {
          setConfirmando(false)
          void fazer(() => api.liberarNivelamento(fila.id, true), 'Resultado liberado')
        }}
      />
      <MenuAcoes
        aberto={decidindo !== null}
        onFechar={() => setDecidindo(null)}
        acoes={[
          ...(decidindo?.situacao === 'avaliado'
            ? [{ rotulo: 'Ver a ficha', onClick: () => verFicha(decidindo) }]
            : []),
          { rotulo: 'Aprovar', onClick: () => decidir('aprovado') },
          { rotulo: 'Não aprovar', onClick: () => decidir('reprovado') },
        ]}
      />
    </>
  )
}
