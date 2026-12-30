import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { Avatar } from '../../components/Avatar'
import { ErrorState } from '../../components/ErrorState'
import { Icone } from '../../components/Icone'
import { Estrelas, nomesDaBanca } from '../../components/nivelamento'
import { Spinner } from '../../components/Spinner'
import {
  BotaoAcao,
  BotaoSuave,
  Cabecalho,
  Etiqueta,
  Folha,
  LinhaInterruptor,
  LinhaPessoa,
  RotuloSecao,
  Tela,
} from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { useLembrado } from '../../lib/memoriaTelas'
import {
  contarNotas,
  defExame,
  nomeExame,
  notaDoMeio,
  porGrupo,
  sugerir,
  tantosConceitos,
  VEREDITO,
  type Avaliacao,
  type ExameQueAvalio,
  type MinhasFichas,
  type Nota,
  type Notas,
  type Veredito,
} from '../../lib/nivelamento'
import { useAtualizacaoPeriodica } from '../../lib/useAtualizacaoPeriodica'

/** O que toquei e ainda não chegou ao servidor. */
interface Pendente {
  notas: Notas
  observacao: string | null
}

/**
 * A tela do examinador. Fica aberta durante o dia: quando o sorteio cai
 * nele, a ficha abre sozinha. Cada toque já fica guardado.
 */
export function AvaliarPage() {
  const { id = '' } = useParams()
  const { api, userId } = useAuth()
  const toast = useToast()
  const [dados, setDados] = useLembrado<MinhasFichas | null>(`nivelamento:fichas:${id}`, null)
  const [erro, setErro] = useState<string | null>(null)
  /** Uma ficha já fechada, reaberta para conferir ou corrigir. */
  const [reaberta, setReaberta] = useState<string | null>(null)
  const [pendentes, setPendentes] = useState<Record<string, Pendente>>({})
  const pend = useRef(pendentes)
  pend.current = pendentes
  /** Muda a cada gravação: resposta pedida antes dela já nasce velha. */
  const gravacoes = useRef(0)

  const guardar = useCallback(
    async (inscricaoId: string, enviar = false) => {
      const p = pend.current[inscricaoId] ?? { notas: {}, observacao: null }
      gravacoes.current++
      await api.salvarFichaNivelamento(inscricaoId, p.notas, p.observacao, enviar)
      gravacoes.current++
      // O que foi tocado durante o envio continua pendente
      setPendentes((todos) => {
        const agora = todos[inscricaoId]
        if (!agora) return todos
        const notas = Object.fromEntries(
          Object.entries(agora.notas).filter(([c, n]) => p.notas[c] !== n),
        ) as Notas
        const observacao = agora.observacao === p.observacao ? null : agora.observacao
        const { [inscricaoId]: _feito, ...resto } = todos
        return Object.keys(notas).length || observacao !== null
          ? { ...resto, [inscricaoId]: { notas, observacao } }
          : resto
      })
      setDados((d) =>
        d && {
          ...d,
          avaliacoes: d.avaliacoes.map((a) =>
            a.inscricao_id !== inscricaoId
              ? a
              : {
                  ...a,
                  fichas: a.fichas.map((f) =>
                    f.user_id !== userId
                      ? f
                      : { ...f, notas: { ...f.notas, ...p.notas }, observacao: p.observacao ?? f.observacao },
                  ),
                },
          ),
        },
      )
    },
    [api, setDados, userId],
  )

  const carregar = useCallback(async () => {
    // Sem internet na hora do toque? A próxima volta tenta de novo.
    await Promise.all(Object.keys(pend.current).map((i) => guardar(i).catch(() => {})))
    const antes = gravacoes.current
    try {
      const novo = await api.minhasFichasNivelamento(id)
      if (gravacoes.current === antes) setDados(novo)
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [api, id, guardar, setDados])
  useAtualizacaoPeriodica(carregar, 5_000)

  const atual = dados?.avaliacoes.find((a) => a.situacao === 'chamado')
  const chamada = atual?.inscricao_id
  const chamadaAnterior = useRef(chamada)
  useEffect(() => {
    if (chamada && chamada !== chamadaAnterior.current) {
      navigator.vibrate?.([200, 100, 200])
      setReaberta(null)
    }
    chamadaAnterior.current = chamada
  }, [chamada])

  // A espera é com a tela aberta: sem isto o celular apaga e o aviso não chega
  const esperandoVez = Boolean(
    dados?.disponivel && !dados.resultado_em && dados.exames.some((e) => e.etapa === 'agora'),
  )
  useEffect(() => {
    if (!esperandoVez || !('wakeLock' in navigator)) return
    let trava: WakeLockSentinel | null = null
    let vivo = true
    const pedir = () => {
      if (document.hidden) return
      navigator.wakeLock
        .request('screen')
        .then((t) => (vivo ? (trava = t) : void t.release()))
        .catch(() => {}) // bateria baixa: o aparelho recusa, e tudo bem
    }
    pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => {
      vivo = false
      document.removeEventListener('visibilitychange', pedir)
      void trava?.release().catch(() => {})
    }
  }, [esperandoVez])

  if (!dados)
    return (
      <Moldura>
        <Cabecalho titulo="Avaliar" fallback="/nivelamento" />
        {erro ? (
          <div className="px-4 pt-4">
            <ErrorState erro={erro} onRetry={() => void carregar()} />
          </div>
        ) : (
          <Spinner />
        )}
      </Moldura>
    )

  const aberta = dados.avaliacoes.find((a) => a.inscricao_id === reaberta) ?? atual
  if (aberta)
    return (
      <Ficha
        key={aberta.inscricao_id}
        dados={dados}
        a={aberta}
        pendente={pendentes[aberta.inscricao_id]}
        onNotar={(p) => {
          const i = aberta.inscricao_id
          const antes = pend.current[i]
          const junto: Pendente = {
            notas: { ...antes?.notas, ...p.notas },
            observacao: p.observacao ?? antes?.observacao ?? null,
          }
          pend.current = { ...pend.current, [i]: junto }
          setPendentes(pend.current)
        }}
        onGuardar={(enviar) => guardar(aberta.inscricao_id, enviar)}
        onRecarregar={carregar}
        onVoltar={reaberta ? () => setReaberta(null) : undefined}
      />
    )

  const conversas = dados.avaliacoes.filter((a) => a.veredito === 'conversa')
  const feitas = dados.avaliacoes.filter((a) => a.veredito && a.veredito !== 'conversa')
  const nivelDe = (a: Avaliacao) => dados.exames.find((e) => e.id === a.exame_id)!.nivel
  const valendo = dados.exames.some((e) => e.etapa === 'agora')
  const seguinte = dados.exames.find((e) => e.etapa === 'depois')
  const [titulo, texto] = !dados.disponivel
    ? ['Você está em pausa', `O sorteio pula ${dados.exames.some((e) => e.parceiro) ? 'a sua dupla' : 'você'} até ligar de novo.`]
    : valendo
      ? ['Esperando a próxima pessoa', 'Deixe esta tela aberta. Quando sortearem você, a ficha aparece sozinha.']
      : seguinte
        ? [
            'Seu exame ainda não começou',
            `Agora é o ${nomeExame(dados.agora!)}. O ${nomeExame(seguinte.nivel)} vem depois${
              seguinte.hora ? `, previsto para ${seguinte.hora}` : ''
            }.`,
          ]
        : ['Seus exames acabaram', 'Se a mesa reabrir algum, a ficha volta a aparecer aqui.']
  const semDupla = dados.exames.filter((e) => e.sem_dupla).map((e) => defExame(e.nivel).de)
  /** Com quem a pessoa faz dupla, e em quais exames (quase sempre é uma só). */
  const parceiros = [
    ...dados.exames
      .reduce((m, { parceiro: p, nivel }) => {
        if (p) m.set(p.user_id, { ...p, niveis: [...(m.get(p.user_id)?.niveis ?? []), defExame(nivel).de] })
        return m
      }, new Map<string, NonNullable<ExameQueAvalio['parceiro']> & { niveis: string[] }>())
      .values(),
  ]
  const linha = (a: Avaliacao) => (
    <LinhaPessoa
      key={a.inscricao_id}
      avatar={<Avatar nome={a.aluno.nome} url={a.aluno.avatar_url} tamanho={42} />}
      nome={a.aluno.nome}
      sub={`${defExame(nivelDe(a)).de} · ${a.papel_danca}`}
      direita={
        <Etiqueta cor={a.veredito === 'aprovado' ? 'verde' : a.veredito === 'conversa' ? 'pessego' : 'chip'}>
          {VEREDITO[a.veredito!]}
        </Etiqueta>
      }
      onClick={() => setReaberta(a.inscricao_id)}
    />
  )
  return (
    <Moldura>
      <Cabecalho titulo={dados.nome} sobretitulo="Avaliar" fallback="/nivelamento" />
      <div className="flex flex-col gap-5 px-4 pt-2">
        {dados.resultado_em ? (
          <p className="px-1 text-[15px] leading-relaxed text-ink2">
            O resultado já foi liberado. As fichas ficam aqui para consulta.
          </p>
        ) : (
          <>
            <div
              className={`flex flex-col gap-1 rounded-[26px] p-5 ${
                esperandoVez
                  ? 'border-2 border-preto bg-azul-500 text-preto shadow-[0_5px_0_#000507]'
                  : 'border border-linha bg-sf text-ink'
              }`}
            >
              <span className="text-[26px] font-extrabold leading-[1.05] tracking-[-.02em]">{titulo}</span>
              <span className={`text-[15px] leading-snug ${esperandoVez ? 'font-semibold' : 'text-ink2'}`}>{texto}</span>
            </div>
            {(valendo || seguinte) && semDupla.length > 0 && (
              <p className="px-1 text-[15px] font-bold leading-snug text-or-t">
                Você está sem dupla no {semDupla.join(' e no ')}, então fica fora do sorteio. Avise a organização.
              </p>
            )}
            {(valendo || seguinte) && parceiros.length > 0 && (
              <section className="flex flex-col gap-1">
                <RotuloSecao>{parceiros.length === 1 ? 'Sua dupla' : 'Suas duplas'}</RotuloSecao>
                {parceiros.map((p) => (
                  <div key={p.user_id} className="flex min-h-[60px] items-center gap-3 border-b border-linha p-2">
                    <Avatar nome={p.nome} url={p.avatar_url} tamanho={42} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-base font-extrabold">{p.nome}</span>
                      <span className="text-[13px] leading-snug text-ink3">
                        {p.disponivel ? p.niveis.join(' e ') : 'Vocês voltam ao sorteio quando a pausa acabar'}
                      </span>
                    </span>
                    {!p.disponivel && <Etiqueta>Em pausa</Etiqueta>}
                  </div>
                ))}
              </section>
            )}
            {(valendo || seguinte) && (
              <LinhaInterruptor
                titulo="Disponível para o sorteio"
                descricao="Desligue para beber água ou descansar"
                ligado={dados.disponivel}
                onChange={(v) => {
                  setDados({ ...dados, disponivel: v })
                  gravacoes.current++
                  api
                    .disponivelNivelamento(id, v)
                    .catch((e) => toast((e as Error).message, 'erro'))
                    .finally(() => {
                      gravacoes.current++
                      void carregar()
                    })
                }}
              />
            )}
          </>
        )}
        {conversas.length > 0 && (
          <section className="flex flex-col gap-1">
            <RotuloSecao>Falta decidir · {conversas.length}</RotuloSecao>
            {conversas.map(linha)}
          </section>
        )}
        {feitas.length > 0 && (
          <section className="flex flex-col gap-1">
            <RotuloSecao>Você avaliou · {feitas.length}</RotuloSecao>
            {feitas.map(linha)}
          </section>
        )}
        <section className="flex flex-col gap-1.5">
          <RotuloSecao>Seus exames</RotuloSecao>
          {dados.exames.map((e) => (
            <span key={e.id} className="px-1 text-[15px] text-ink2">
              {nomeExame(e.nivel)} · {tantosConceitos(e.ficha.conceitos.length)}{e.etapa === 'acabou' ? ' · já acabou' : e.hora && ` · ${e.hora}`}
            </span>
          ))}
        </section>
      </div>
    </Moldura>
  )
}

/** Sem a barra de baixo, o topo da tela é por nossa conta. */
function Moldura({ children }: { children: ReactNode }) {
  return (
    <div style={{ paddingTop: 'calc(env(safe-area-inset-top) + 8px)' }}>
      <Tela>{children}</Tela>
    </div>
  )
}

function Ficha({
  dados,
  a,
  pendente,
  onNotar,
  onGuardar,
  onRecarregar,
  onVoltar,
}: {
  dados: MinhasFichas
  a: Avaliacao
  pendente: Pendente | undefined
  onNotar: (p: Pendente) => void
  onGuardar: (enviar: boolean) => Promise<void>
  onRecarregar: () => Promise<void>
  /** Só quando a ficha foi reaberta da lista. */
  onVoltar?: () => void
}) {
  const { api, userId } = useAuth()
  const toast = useToast()
  const exame = dados.exames.find((e) => e.id === a.exame_id)!
  const { conceitos, corte, estrelas } = exame.ficha
  const minha = a.fichas.find((f) => f.user_id === userId)!
  const outros = a.fichas.filter((f) => f.user_id !== userId)
  const notas: Notas = { ...minha.notas, ...pendente?.notas }
  const faltam = conceitos.filter((c) => !notas[c.id])
  const feitos = conceitos.length - faltam.length
  const travada = dados.resultado_em !== null
  const [fechando, setFechando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [semRede, setSemRede] = useState(false)

  const gravar = () =>
    onGuardar(false)
      .then(() => setSemRede(false))
      .catch(() => setSemRede(true))
  const notar = (conceito: string, nota: Nota) => {
    onNotar({ notas: { [conceito]: nota }, observacao: null })
    void gravar()
  }
  // A observação vai junto quando a pessoa para de digitar
  const texto = pendente?.observacao
  const gravarRef = useRef(gravar)
  gravarRef.current = gravar
  useEffect(() => {
    if (texto == null) return
    const t = setTimeout(() => void gravarRef.current(), 1_000)
    return () => clearTimeout(t)
  }, [texto])

  const todasEnviadas = a.fichas.every((f) => f.enviada)
  const esperando = exame.banca === 'todos' && minha.enviada && !todasEnviadas
  const consolidadas =
    exame.banca === 'todos' && todasEnviadas
      ? notaDoMeio(a.fichas.map((f) => (f.user_id === userId ? { notas } : f)), conceitos)
      : notas
  const sugestao = sugerir(consolidadas, corte)

  const fechar = async () => {
    setOcupado(true)
    try {
      await onGuardar(true)
      await onRecarregar()
      setFechando(true)
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setOcupado(false)
    }
  }
  const decidir = async (v: Veredito) => {
    setOcupado(true)
    try {
      await api.decidirNivelamento(a.inscricao_id, v)
      toast(v === 'conversa' ? 'Guardado para decidir depois' : `${a.aluno.nome}: ${VEREDITO[v].toLowerCase()}`)
      setFechando(false)
      onVoltar?.()
      await onRecarregar()
    } catch (e) {
      toast((e as Error).message, 'erro')
      setOcupado(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <div
        className="sticky top-0 z-20 border-b border-linha bg-fundo px-4 pb-3"
        style={{ paddingTop: 'calc(env(safe-area-inset-top) + 10px)' }}
      >
        <div className="flex items-center gap-3">
          {onVoltar && (
            <button
              type="button"
              aria-label="Voltar"
              onClick={onVoltar}
              className="-ml-2 flex h-11 w-9 shrink-0 items-center justify-center text-ink"
            >
              <Icone nome="voltar" tamanho={24} />
            </button>
          )}
          <Avatar nome={a.aluno.nome} url={a.aluno.avatar_url} tamanho={48} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[21px] font-extrabold leading-tight">{a.aluno.nome}</span>
            <span className="truncate text-[13px] text-ink2">
              {a.papel_danca} · {defExame(exame.nivel).de}
            </span>
          </span>
          <Etiqueta cor={minha.funcao === 'dancando' ? 'brasa' : 'azul'} className="shrink-0">
            {minha.funcao === 'dancando' ? 'Você dança' : 'Você observa'}
          </Etiqueta>
        </div>
        <div className="flex items-center gap-3 pt-3">
          <div
            className="h-2 flex-1 overflow-hidden rounded-full bg-chip"
            role="progressbar"
            aria-valuenow={feitos}
            aria-valuemax={conceitos.length}
            aria-label="Conceitos avaliados"
          >
            <div
              className="h-full rounded-full bg-brasa-500 transition-[width]"
              style={{ width: `${(feitos / conceitos.length) * 100}%` }}
            />
          </div>
          <span className="text-[13px] font-extrabold text-ink2">
            {feitos} de {conceitos.length}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-5 px-4 pb-6 pt-4">
        {outros.length > 0 && (
          <p className="px-1 text-[15px] leading-snug text-ink2">
            {exame.banca === 'dupla'
              ? `Com ${nomesDaBanca(outros)}. A ficha é uma só: o que um marca aparece para o outro.`
              : `Com ${nomesDaBanca(outros)}. Cada um dá a sua nota, e elas só se abrem quando todos enviam.`}
          </p>
        )}
        {estrelas.length > 0 && (
          <details className="rounded-[20px] border border-linha bg-sf px-4 py-3">
            <summary className="cursor-pointer text-[15px] font-extrabold">O que cada nota quer dizer</summary>
            <dl className="flex flex-col gap-2 pt-2.5 text-[15px] leading-snug text-ink2">
              {estrelas.map((e) => (
                <div key={e.titulo}>
                  <dt className="font-extrabold text-ink">{e.titulo}</dt>
                  <dd className="whitespace-pre-line">{e.texto}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}

        {porGrupo(conceitos).map(({ grupo, conceitos: lista }) => (
          <section key={grupo} className="flex flex-col gap-2.5">
            {grupo && <RotuloSecao>{grupo}</RotuloSecao>}
            {lista.map((c) => (
              <div
                key={c.id}
                id={`conceito-${c.id}`}
                className="flex scroll-mt-32 flex-col gap-3 rounded-[20px] border border-linha bg-sf p-4"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="text-[17px] font-extrabold leading-tight">{c.nome}</span>
                  <span className="text-[15px] leading-snug text-ink2">{c.descricao}</span>
                </div>
                <div className="flex gap-2" role="radiogroup" aria-label={c.nome}>
                  {([1, 2, 3] as const).map((n) => {
                    const ativa = notas[c.id] === n
                    return (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={ativa}
                        aria-label={`${n} ${n === 1 ? 'estrela' : 'estrelas'}`}
                        disabled={travada}
                        onClick={() => notar(c.id, n)}
                        className={`flex h-[52px] flex-1 items-center justify-center gap-0.5 rounded-2xl transition-transform active:scale-[.96] ${
                          ativa
                            ? 'border-2 border-preto bg-brasa-500 text-preto'
                            : 'border-[1.5px] border-linha bg-chip text-ink2'
                        }`}
                      >
                        {Array.from({ length: n }, (_, i) => (
                          <Icone key={i} nome="estrela" tamanho={19} preenchido={ativa} />
                        ))}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </section>
        ))}

        <section className="flex flex-col gap-2">
          <RotuloSecao>Observação</RotuloSecao>
          <textarea
            className="input min-h-[120px] leading-relaxed"
            aria-label="Observação para o aluno"
            placeholder="O que foi bem e o que treinar"
            maxLength={2000}
            disabled={travada}
            value={texto ?? minha.observacao ?? ''}
            onChange={(e) => onNotar({ notas: {}, observacao: e.target.value })}
          />
          <span className="px-1 text-[13px] text-ink3">O aluno lê isto depois que o resultado sair.</span>
        </section>
      </div>

      {!travada && (
        <div
          className="sticky bottom-0 z-20 flex flex-col gap-2 border-t border-linha bg-fundo px-4 pt-3"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 14px)' }}
        >
          {semRede && (
            <span role="status" className="text-center text-[13px] font-bold text-or-t">
              Sem conexão: suas notas estão guardadas aqui e vão ser enviadas de novo.
            </span>
          )}
          {faltam.length > 0 ? (
            <BotaoSuave
              tamanho="g"
              bloco
              onClick={() =>
                document
                  .getElementById(`conceito-${faltam[0].id}`)
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            >
              {faltam.length === 1 ? 'Falta' : 'Faltam'} {tantosConceitos(faltam.length)}
            </BotaoSuave>
          ) : (
            <BotaoAcao bloco disabled={ocupado} onClick={() => void fechar()}>
              {exame.banca === 'todos' && !minha.enviada ? 'Enviar minha ficha' : 'Fechar avaliação'}
            </BotaoAcao>
          )}
        </div>
      )}

      <Folha
        aberta={fechando}
        onFechar={() => setFechando(false)}
        titulo={esperando ? 'Ficha enviada' : `${a.aluno.nome} passou?`}
      >
        {esperando ? (
          <div className="flex flex-col gap-2 px-5 pb-10">
            <span className="text-base leading-relaxed text-ink2">
              Esperando{' '}
              {outros
                .filter((f) => !f.enviada)
                .map((f) => f.nome.split(' ')[0])
                .join(', ')
                .replace(/, ([^,]*)$/, ' e $1')}
              . Quando todos enviarem, a nota do meio aparece aqui para vocês decidirem.
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-4 px-5 pb-8">
            <div className="flex flex-col gap-2 rounded-[20px] bg-chip p-4">
              {([3, 2, 1] as const).map((n) => (
                <div key={n} className="flex items-center justify-between">
                  <Estrelas nota={n} />
                  <span className="text-[15px] font-extrabold">
                    {tantosConceitos(contarNotas(consolidadas, n))}
                  </span>
                </div>
              ))}
              {exame.banca === 'todos' && (
                <span className="text-[13px] text-ink2">Nota do meio entre {a.fichas.length} examinadores</span>
              )}
            </div>
            {sugestao && (
              <p className="px-1 text-[15px] leading-snug text-ink2">
                Pela regra do {defExame(exame.nivel).de}:{' '}
                <strong className="text-ink">
                  {sugestao.veredito === 'conversa' ? 'caso para conversar' : VEREDITO[sugestao.veredito].toLowerCase()}
                </strong>{' '}
                ({sugestao.motivo}). Quem decide é a banca.
              </p>
            )}
            <div className="flex flex-col gap-2.5">
              <BotaoAcao cor="verde" sombra={false} bloco disabled={ocupado} onClick={() => void decidir('aprovado')}>
                <Icone nome="check" />
                Aprovar
              </BotaoAcao>
              <BotaoAcao cor="pessego" sombra={false} bloco disabled={ocupado} onClick={() => void decidir('reprovado')}>
                Não aprovar
              </BotaoAcao>
              <BotaoSuave tamanho="g" bloco disabled={ocupado} onClick={() => void decidir('conversa')}>
                Decidir depois, em conversa
              </BotaoSuave>
            </div>
            <span className="text-center text-[13px] text-ink3">O aluno só vê depois do anúncio.</span>
          </div>
        )}
      </Folha>
    </div>
  )
}
