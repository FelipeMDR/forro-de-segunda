import { useCallback, useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { Avatar } from '../../components/Avatar'
import { ErrorState } from '../../components/ErrorState'
import { FolhaPessoas } from '../../components/FolhaPessoas'
import { Icone } from '../../components/Icone'
import { FolhaFuncao, nomesDaBanca } from '../../components/nivelamento'
import { Spinner } from '../../components/Spinner'
import {
  BotaoAcao,
  BotaoSuave,
  Cabecalho,
  Confirmar,
  Etiqueta,
  Folha,
  LinhaPessoa,
  MenuAcoes,
  RotuloSecao,
  Segmentado,
  Tela,
} from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { toISODate } from '../../lib/dates'
import { useLembrado } from '../../lib/memoriaTelas'
import {
  defExame,
  duplasDe,
  exameNaFrase,
  nomeExame,
  porConvite,
  type AcaoFila,
  type FilaNivelamento,
  type InscricaoFila,
  type SituacaoInscricao,
} from '../../lib/nivelamento'
import type { PerfilPublico } from '../../lib/types'
import { useAtualizacaoPeriodica } from '../../lib/useAtualizacaoPeriodica'
import { diaCurto } from '../painel/planejamento/pecas'

const minutosDesde = (iso: string | null) =>
  iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000)) : 0
const ha = (min: number) => (min < 1 ? 'agora' : `há ${min} min`)

/**
 * A mesa: chama a fila no microfone. O app sorteia a banca e diz o nome
 * para anunciar; quem não aparece sai com um toque e vem o próximo.
 */
export function MesaPage() {
  const { id = '' } = useParams()
  const { api, papel } = useAuth()
  const toast = useToast()
  const [fila, setFila] = useLembrado<FilaNivelamento | null>(`nivelamento:fila:${id}`, null)
  const [erro, setErro] = useState<string | null>(null)
  /** A aba escolhida; null = acompanha o exame que está valendo. */
  const [exameId, setExameId] = useLembrado<string | null>(`nivelamento:exame:${id}`, null)
  const [encerrando, setEncerrando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  /** Quem acabou de ser chamado: fica em letra grande para ler no microfone. */
  const [anuncio, setAnuncio] = useState<{ id: string; escolhido: boolean } | null>(null)
  const [menu, setMenu] = useState<InscricaoFila | null>(null)
  const [pessoas, setPessoas] = useState<PerfilPublico[] | null>(null)
  const [nova, setNova] = useState<PerfilPublico | null>(null)

  const carregar = useCallback(async () => {
    try {
      setFila(await api.filaNivelamento(id))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [api, id, setFila])
  useAtualizacaoPeriodica(carregar, 5_000)

  if (!fila)
    return (
      <Tela>
        <Cabecalho titulo="Mesa" fallback="/nivelamento" />
        {erro ? (
          <div className="px-4 pt-4">
            <ErrorState erro={erro} onRetry={() => void carregar()} />
          </div>
        ) : (
          <Spinner />
        )}
      </Tela>
    )

  const agora = fila.exames.find((e) => e.etapa === 'agora')
  const exame = fila.exames.find((e) => e.id === exameId) ?? agora ?? fila.exames[0]
  const proximo = fila.exames.find((e) => e.etapa === 'depois')
  const com = (s: SituacaoInscricao) => exame.inscricoes.filter((i) => i.situacao === s)
  const naFila = com('na_fila')
  const faltaChegar = [...com('inscrito'), ...com('convidado')]
  const hoje = toISODate(new Date())
  const final = porConvite(exame)
  const rotuloAdicionar = !final
    ? 'Inscrever alguém neste exame'
    : fila.data === hoje
      ? 'Colocar alguém no exame final'
      : 'Convidar para o exame final'
  const chamados = com('chamado')
  /** Quem o sorteio escolhe: as duplas fixas ou, nos outros exames, cada pessoa. */
  const bancas =
    exame.banca === 'dupla'
      ? duplasDe(exame.examinadores).map((d) => ({
          id: `${d.numero}`,
          pessoas: [d.condutor, d.conduzido],
          sub: `Dupla ${d.numero}`,
        }))
      : exame.examinadores.map((x) => ({ id: x.user_id, pessoas: [x], sub: x.papeis.join(' e ') }))
  const livres = bancas.filter((b) => b.pessoas.every((x) => x.disponivel && !x.ocupado)).length
  const [uma, varias] = exame.banca === 'dupla' ? ['dupla', 'duplas'] : ['examinador', 'examinadores']
  const chamado = exame.inscricoes.find((i) => i.id === anuncio?.id && i.situacao === 'chamado')
  /** Quem chegou antes do chamado e ficou: não havia banca livre para a função. */
  const pulado = chamado && !anuncio?.escolhido && naFila.find((i) => i.chegou_em! < chamado.chegou_em!)

  const fazer = async (acao: () => Promise<void>, feito?: string) => {
    setOcupado(true)
    setMenu(null)
    try {
      await acao()
      if (feito) toast(feito)
    } catch (e) {
      toast((e as Error).message, 'erro')
    }
    await carregar()
    setOcupado(false)
  }
  const chamar = (inscricaoId?: string) =>
    fazer(async () => {
      const id = await api.chamarNivelamento(exame.id, inscricaoId)
      setAnuncio({ id, escolhido: Boolean(inscricaoId) })
    })
  const mover = (i: InscricaoFila, acao: AcaoFila, feito: string) =>
    fazer(async () => {
      await api.moverNaFila(i.id, acao)
      setAnuncio(null)
    }, feito)
  const abrirPessoas = () =>
    api
      .listPerfisPublicos()
      .then(setPessoas)
      .catch((e) => toast((e as Error).message, 'erro'))

  const encerrar = (sim: boolean) =>
    fazer(
      async () => {
        setEncerrando(false)
        await api.encerrarExame(exame.id, sim)
        setExameId(null)
      },
      sim
        ? proximo
          ? `Agora é o ${nomeExame(proximo.nivel)}`
          : 'Todos os exames acabaram'
        : `${nomeExame(exame.nivel)} reaberto`,
    )
  /** Quem ficaria para trás se o exame acabasse agora. */
  const faltando = [
    [naFila.length, 'na fila'],
    [faltaChegar.length, 'que ainda não chegou', 'que ainda não chegaram'],
  ].flatMap(([n, uma, varias]) =>
    n ? [`${n} ${n === 1 ? 'pessoa' : 'pessoas'} ${n === 1 ? uma : (varias ?? uma)}`] : [],
  )

  const primeiro = (i: { nome: string }) => i.nome.split(' ')[0]
  const acoes = !menu
    ? []
    : menu.situacao === 'na_fila'
      ? [
          ...(exame.etapa === 'agora' ? [{ rotulo: 'Chamar agora', onClick: () => void chamar(menu.id) }] : []),
          {
            rotulo: 'Não apareceu',
            perigo: true,
            onClick: () => void mover(menu, 'ausente', `${primeiro(menu)} saiu da fila`),
          },
        ]
      : menu.situacao === 'chamado'
        ? [
            { rotulo: 'Voltar para a fila', onClick: () => void mover(menu, 'voltar', `${primeiro(menu)} voltou para a fila`) },
            {
              rotulo: 'Não apareceu',
              perigo: true,
              onClick: () => void mover(menu, 'ausente', `${primeiro(menu)} saiu da fila`),
            },
          ]
        : [
            {
              rotulo: 'Chegou: colocar na fila',
              onClick: () => void mover(menu, 'chegou', `${primeiro(menu)} entrou na fila`),
            },
          ]

  const linha = (i: InscricaoFila, sub: string, esquerda?: ReactNode) => (
    <LinhaPessoa
      key={i.id}
      avatar={
        <>
          {esquerda}
          <Avatar nome={i.nome} url={i.avatar_url} tamanho={42} />
        </>
      }
      nome={i.nome}
      sub={sub}
      seta={!fila.resultado_em}
      onClick={fila.resultado_em ? undefined : () => setMenu(i)}
    />
  )
  const lista = (titulo: string, itens: InscricaoFila[], sub: (i: InscricaoFila) => string) =>
    itens.length > 0 && (
      <section className="flex flex-col gap-1">
        <RotuloSecao>
          {titulo} · {itens.length}
        </RotuloSecao>
        {itens.map((i) => linha(i, sub(i)))}
      </section>
    )

  return (
    <Tela>
      <Cabecalho titulo={fila.nome} sobretitulo="Mesa" fallback="/nivelamento" />
      <div className="flex flex-col gap-5 px-4 pt-2">
        {fila.data !== hoje && (
          <p className="px-1 text-[15px] font-bold text-or-t">Este nivelamento é {diaCurto(fila.data)}.</p>
        )}
        <Segmentado
          opcoes={fila.exames.map((e) => {
            const esperando = e.inscricoes.filter((i) => i.situacao === 'na_fila').length
            return {
              valor: e.id,
              rotulo: `${defExame(e.nivel).curto}${esperando ? ` · ${esperando}` : ''}`,
            }
          })}
          valor={exame.id}
          onChange={(v) => setExameId(v === agora?.id ? null : v)}
        />

        {fila.resultado_em ? (
          <p className="px-1 text-[15px] leading-relaxed text-ink2">
            O resultado já foi liberado, então a fila está fechada.
          </p>
        ) : exame.etapa === 'depois' ? (
          <div className="flex flex-col gap-1 rounded-[26px] border border-linha bg-sf p-5">
            <span className="text-[21px] font-extrabold leading-tight">Ainda não começou</span>
            <span className="text-[15px] leading-snug text-ink2">
              A chamada abre quando o {agora && nomeExame(agora.nivel)} acabar
              {exame.hora && `, prevista para ${exame.hora}`}. Quem já fez o check-in espera aqui.
            </span>
          </div>
        ) : exame.etapa === 'acabou' ? (
          <div className="flex flex-col gap-3 rounded-[26px] border border-linha bg-sf p-5">
            <div className="flex flex-col gap-1">
              <span className="text-[21px] font-extrabold leading-tight">Este exame acabou</span>
              <span className="text-[15px] leading-snug text-ink2">
                Alguém chegou atrasado? Reabra para chamar, e depois encerre de novo.
              </span>
            </div>
            <BotaoSuave disabled={ocupado} onClick={() => void encerrar(false)}>
              Reabrir este exame
            </BotaoSuave>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            <BotaoAcao bloco disabled={ocupado || naFila.length === 0} onClick={() => void chamar()}>
              <Icone nome="sino" />
              Chamar próximo
            </BotaoAcao>
            <span className="px-1 text-center text-[13px] text-ink3">
              {bancas.length === 0
                ? `Este exame ainda não tem ${varias}`
                : `${livres} de ${bancas.length} ${bancas.length === 1 ? `${uma} livre` : `${varias} livres`}`}
            </span>
            <BotaoSuave bloco disabled={ocupado || chamados.length > 0} onClick={() => setEncerrando(true)}>
              {proximo ? `Encerrar e começar o ${exameNaFrase(proximo.nivel)}` : 'Encerrar este exame'}
            </BotaoSuave>
          </div>
        )}

        {lista('Avaliando agora', chamados, (i) => `${ha(minutosDesde(i.chamado_em))} · ${nomesDaBanca(i.banca)}`)}

        <section className="flex flex-col gap-1">
          <RotuloSecao>Na fila · {naFila.length}</RotuloSecao>
          {naFila.map((i, n) =>
            linha(
              i,
              `${i.papel_danca} · chegou ${ha(minutosDesde(i.chegou_em))}`,
              <span className="w-6 shrink-0 text-center text-[17px] font-extrabold text-ink3">{n + 1}</span>,
            ),
          )}
          {naFila.length === 0 && (
            <p className="px-1 py-3 text-[15px] leading-snug text-ink3">
              Ninguém esperando. Quem tirar a foto do dia aparece aqui.
            </p>
          )}
        </section>

        {lista('Não apareceu', com('ausente'), (i) => `${i.papel_danca} · toque se voltou`)}
        {lista(
          'Ainda não chegou',
          faltaChegar,
          (i) => `${i.papel_danca}${i.situacao === 'convidado' ? ' · não respondeu ao convite' : ''}`,
        )}
        {lista('Recusou o convite', com('recusou'), (i) => `${i.papel_danca} · toque se veio`)}

        {!fila.resultado_em && exame.etapa !== 'acabou' && (!final || papel === 'organizador') && (
          <BotaoSuave bloco onClick={() => void abrirPessoas()}>
            <Icone nome="mais" />
            {rotuloAdicionar}
          </BotaoSuave>
        )}

        {com('avaliado').length > 0 && (
          <p className="px-1 text-[15px] text-ink2">
            {com('avaliado').length} {com('avaliado').length === 1 ? 'pessoa avaliada' : 'pessoas avaliadas'} neste exame.
          </p>
        )}

        {bancas.length > 0 && (
          <section className="flex flex-col gap-1">
            <RotuloSecao>{exame.banca === 'dupla' ? 'Duplas' : 'Examinadores'}</RotuloSecao>
            {bancas.map(({ id, pessoas, sub }) => {
              const ocupada = pessoas.some((x) => x.ocupado)
              const emPausa = pessoas.filter((x) => !x.disponivel)
              return (
                <div key={id} className="flex min-h-[54px] items-center gap-3 border-b border-linha p-2">
                  <span className="flex shrink-0 -space-x-2.5">
                    {pessoas.map((x) => (
                      <Avatar key={x.user_id} nome={x.nome} url={x.avatar_url} tamanho={36} />
                    ))}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[15px] font-extrabold">
                      {pessoas.length > 1 ? pessoas.map(primeiro).join(' e ') : pessoas[0].nome}
                    </span>
                    <span className="truncate text-[13px] text-ink3">
                      {pessoas.length > 1 && emPausa.length === 1 ? `${primeiro(emPausa[0])} está em pausa` : sub}
                    </span>
                  </span>
                  <Etiqueta cor={ocupada ? 'azul' : emPausa.length ? 'chip' : 'verde'}>
                    {ocupada ? 'Avaliando' : emPausa.length ? 'Em pausa' : 'Livre'}
                  </Etiqueta>
                </div>
              )
            })}
          </section>
        )}
      </div>

      <Folha
        aberta={Boolean(chamado)}
        onFechar={() => setAnuncio(null)}
        rodape={
          <div className="flex gap-2.5">
            <BotaoSuave
              tamanho="g"
              perigo
              className="flex-1"
              disabled={ocupado}
              onClick={() => void mover(chamado!, 'ausente', 'Fora da fila. Chame o próximo.')}
            >
              Não apareceu
            </BotaoSuave>
            <BotaoAcao cor="verde" sombra={false} className="flex-1" onClick={() => setAnuncio(null)}>
              Apareceu
            </BotaoAcao>
          </div>
        }
      >
        {chamado && (
          <div className="flex flex-col gap-4 px-5 pb-6 pt-2">
            <div className="flex flex-col gap-1">
              <span className="text-[15px] font-bold text-or-t">Chame no microfone</span>
              <span className="text-[38px] font-extrabold leading-[1.02] tracking-[-.03em] [overflow-wrap:anywhere]">
                {chamado.nome}
              </span>
              <span className="text-[15px] text-ink2">
                {nomeExame(exame.nivel)} · {chamado.papel_danca}
              </span>
            </div>
            <div className="rounded-[20px] bg-chip p-4">
              <span className="text-[13px] text-ink2">Vai com</span>
              {chamado.banca.map((b) => (
                <div key={b.user_id} className="flex items-baseline justify-between gap-3 pt-1">
                  <span className="truncate text-[19px] font-extrabold">{b.nome}</span>
                  <span className="shrink-0 text-[13px] text-ink2">
                    {b.funcao === 'dancando' ? 'dançando' : 'de fora'}
                  </span>
                </div>
              ))}
            </div>
            {pulado && (
              <p className="text-[13px] leading-snug text-ink3">
                {pulado.nome} chegou antes, mas não há banca livre para{' '}
                {pulado.papel_danca.toLowerCase()} agora. Continua na frente da fila.
              </p>
            )}
          </div>
        )}
      </Folha>

      <Confirmar
        aberto={encerrando}
        titulo={`Encerrar o ${nomeExame(exame.nivel)}?`}
        texto={[
          faltando.length > 0 && `Ainda tem ${faltando.join(' e ')}.`,
          proximo ? `Em seguida começa o ${nomeExame(proximo.nivel)}.` : 'É o último exame do dia.',
          'Dá para reabrir se alguém chegar atrasado.',
        ]
          .filter(Boolean)
          .join(' ')}
        ok="Encerrar"
        ocupado={ocupado}
        onOk={() => void encerrar(true)}
        onVoltar={() => setEncerrando(false)}
      />

      <MenuAcoes aberto={menu !== null} onFechar={() => setMenu(null)} acoes={acoes} />

      <FolhaPessoas
        aberta={pessoas !== null && nova === null}
        titulo={final ? rotuloAdicionar : `Inscrever no ${nomeExame(exame.nivel)}`}
        pessoas={pessoas ?? []}
        excluir={exame.inscricoes.map((i) => i.user_id)}
        onEscolher={setNova}
        onFechar={() => setPessoas(null)}
      />
      <FolhaFuncao
        pessoa={nova}
        onFechar={() => setNova(null)}
        onEscolher={(p) => {
          const quem = nova!
          setNova(null)
          setPessoas(null)
          void fazer(
            () => api.adicionarNaFila(exame.id, quem.id, p),
            final && fila.data !== hoje ? `Convite enviado para ${quem.nome}` : `${quem.nome} está no exame`,
          )
        }}
      />
    </Tela>
  )
}
