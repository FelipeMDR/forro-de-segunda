import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CartazNivelamento, ResponderConvite, textoDaResposta } from '../../components/nivelamento'
import { EmptyState } from '../../components/EmptyState'
import { Spinner } from '../../components/Spinner'
import {
  BotaoAcao,
  BotaoSuave,
  Cabecalho,
  CartaoAtalho,
  ChipEscolha,
  Confirmar,
  Etiqueta,
  Folha,
  RotuloSecao,
  Segmentado,
  Tela,
} from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import {
  defExame,
  inscricoesAbertas,
  nivelamentoDaVez,
  podeResponder,
  podeSomarNivel,
  porConvite,
  situacaoDoAluno,
  temInscricao,
  type ExameResumo,
  type MinhaInscricao,
  type SituacaoInscricao,
} from '../../lib/nivelamento'
import { PAPEIS_DANCA, type PapelDanca } from '../../lib/types'
import { useNivelamentos } from '../../lib/useNivelamentos'
import { diaCurto, diaMes, periodo } from '../painel/planejamento/pecas'

const SITUACAO: Record<SituacaoInscricao, string> = {
  convidado: 'Convite',
  recusou: 'Você não vai',
  inscrito: 'Inscrito(a)',
  na_fila: 'Na fila',
  chamado: 'Sua vez',
  avaliado: 'Avaliado(a)',
  ausente: 'Não apareceu',
}

const PASSOS = [
  ['Inscreva-se', 'Escolha o exame da turma em que você está hoje.'],
  ['No dia, tire a foto', 'O check-in de sempre põe você na fila.'],
  ['Espere seu nome', 'É um exame por vez, e a chamada é no microfone. O app mostra quantos faltam.'],
  ['Veja o resultado', 'Depois do anúncio ao vivo, a sua ficha aparece aqui e no seu perfil.'],
]

const PASSO_CONVITE = ['Responda ao convite', 'Para o exame final não tem inscrição: a organização chama você.']

/** O nivelamento para quem vai ser avaliado: inscrição, fila e resultado. */
export function InscricaoPage() {
  const { api, profile } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const { lista: todos, carregar, hoje } = useNivelamentos()
  const [escolhido, setEscolhido] = useState<string | null>(null)
  const [inscrevendo, setInscrevendo] = useState<ExameResumo | null>(null)
  const [papel, setPapel] = useState<PapelDanca | null>(null)
  const [cancelando, setCancelando] = useState<MinhaInscricao | null>(null)
  const [ocupado, setOcupado] = useState(false)

  if (!todos) return <Spinner />
  // Dos que já passaram, só os de que participei
  const lista = todos.filter((x) => x.data >= hoje || x.inscricoes.length > 0 || x.examino)
  const n = lista.find((x) => x.id === escolhido) ?? nivelamentoDaVez(lista, hoje)
  if (!n)
    return (
      <Tela>
        <Cabecalho titulo="Nivelamento" />
        <div className="px-4 pt-4">
          <EmptyState
            emoji="📝"
            titulo="Nenhum nivelamento marcado"
            texto="Quando a organização abrir as inscrições, elas aparecem aqui e na tela Hoje."
          />
        </div>
      </Tela>
    )

  const inscricao = temInscricao(n)
  const abertas = inscricao && !n.resultado_em && inscricoesAbertas(n, hoje)
  const situacao = situacaoDoAluno(n, hoje)
  const idFinal = n.exames.find(porConvite)?.id
  const convidado = n.inscricoes.some((i) => i.exame_id === idFinal)
  const meus = n.exames.filter((e) => !porConvite(e) && n.inscricoes.some((i) => i.exame_id === e.id)).map((e) => e.nivel)

  const fazer = async (acao: () => Promise<void>, feito: string) => {
    setOcupado(true)
    try {
      await acao()
      toast(feito)
      setInscrevendo(null)
      setCancelando(null)
      await carregar()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setOcupado(false)
    }
  }
  const abrirInscricao = (e: ExameResumo, atual?: MinhaInscricao) => {
    const daTurma = profile?.turmas.find((t) => t.papel_danca)?.papel_danca
    setPapel(atual?.papel_danca ?? profile?.papel_principal ?? daTurma ?? null)
    setInscrevendo(e)
  }
  const jaInscrito = inscrevendo && n.inscricoes.some((i) => i.exame_id === inscrevendo.id)

  return (
    <Tela>
      <Cabecalho titulo="Nivelamento" />
      <div className="flex flex-col gap-5 px-4 pt-2">
        {lista.length > 1 && (
          <Segmentado
            forma="pilula"
            className="self-start"
            opcoes={lista.map((x) => ({ valor: x.id, rotulo: diaCurto(x.data) }))}
            valor={n.id}
            onChange={setEscolhido}
          />
        )}
        <div className="flex flex-col gap-0.5 px-1">
          <span className="text-[19px] font-extrabold leading-tight">{n.nome}</span>
          <span className="text-[15px] text-ink2">
            {diaCurto(n.data)}
            {inscricao && ` · inscrições ${periodo(n.inscricoes_de, n.inscricoes_ate)}`}
          </span>
        </div>

        <CartazNivelamento n={n} situacao={situacao} onMudou={carregar} />

        {(n.examino || n.sou_mesa) && (
          <div className="flex flex-col gap-2.5">
            {n.examino && (
              <CartaoAtalho
                icone="estrela"
                cor="#9BC22D"
                titulo="Avaliar"
                descricao="As fichas de quem você avalia"
                onClick={() => navigate(`/nivelamento/${n.id}/avaliar`)}
              />
            )}
            {n.sou_mesa && (
              <CartaoAtalho
                icone="pessoas"
                cor="#FFB98C"
                titulo="Mesa"
                descricao="Chamar a fila e inscrever quem falta"
                onClick={() => navigate(`/nivelamento/${n.id}/mesa`)}
              />
            )}
          </div>
        )}

        <section className="flex flex-col gap-2.5">
          <RotuloSecao>Exames</RotuloSecao>
          {n.exames.map((e) => {
            const def = defExame(e.nivel)
            const minha = n.inscricoes.find((i) => i.exame_id === e.id)
            const final = porConvite(e)
            const responde = final && minha && podeResponder(n, minha, hoje)
            const podeMexer = !final && minha && abertas && e.etapa !== 'acabou' && minha.situacao === 'inscrito'
            return (
              <div key={e.id} className="flex flex-col gap-3 rounded-[20px] border border-linha bg-sf p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[17px] font-extrabold leading-tight">
                      {def.de} → {def.para}
                    </span>
                    <span className="text-[13px] text-ink3">
                      {e.etapa === 'acabou' ? 'Já acabou · ' : hoje === n.data && e.etapa === 'agora' ? 'Acontecendo agora · ' : e.hora && `Às ${e.hora} · `}
                      {final ? 'por convite da organização' : `para quem está no ${def.de}`}
                    </span>
                  </div>
                  {minha && (
                    <Etiqueta cor={minha.situacao === 'chamado' ? 'verde' : 'pessego'} className="shrink-0">
                      {final && minha.situacao === 'inscrito' ? 'Confirmado(a)' : SITUACAO[minha.situacao]}
                    </Etiqueta>
                  )}
                </div>
                {minha && minha.situacao !== 'recusou' && (
                  <span className="text-[15px] font-bold text-ink2">Você vai como {minha.papel_danca.toLowerCase()}</span>
                )}
                {podeMexer && (
                  <div className="flex gap-2">
                    <BotaoSuave tamanho="p" className="flex-1" onClick={() => abrirInscricao(e, minha)}>
                      Trocar função
                    </BotaoSuave>
                    <BotaoSuave tamanho="p" perigo className="flex-1" onClick={() => setCancelando(minha)}>
                      Cancelar
                    </BotaoSuave>
                  </div>
                )}
                {/* O cartaz lá em cima já traz os botões, a não ser que esteja falando de outro exame */}
                {responde && minha.situacao === 'convidado' && situacao.tipo !== 'convite' && (
                  <ResponderConvite inscricaoId={minha.id} onMudou={carregar} />
                )}
                {responde && ['inscrito', 'na_fila'].includes(minha.situacao) && (
                  <BotaoSuave tamanho="p" perigo onClick={() => setCancelando(minha)}>
                    Não vou poder ir
                  </BotaoSuave>
                )}
                {responde && minha.situacao === 'recusou' && (
                  <BotaoSuave
                    tamanho="p"
                    disabled={ocupado}
                    onClick={() => void fazer(() => api.responderConvite(minha.id, true), textoDaResposta(true))}
                  >
                    Mudei de ideia, vou participar
                  </BotaoSuave>
                )}
                {!final && !minha && abertas && e.etapa !== 'acabou' && podeSomarNivel(meus, e.nivel) && (
                  <BotaoAcao
                    tamanho="m"
                    cor={meus.length ? 'claro' : 'brasa'}
                    sombra={false}
                    bloco
                    onClick={() => abrirInscricao(e)}
                  >
                    {meus.length ? 'Tentar este também' : 'Me inscrever'}
                  </BotaoAcao>
                )}
              </div>
            )
          })}
          {abertas && (
            <p className="px-1 text-[13px] leading-relaxed text-ink3">
              Em dúvida entre dois níveis? Você pode se inscrever em dois seguidos.
            </p>
          )}
          {inscricao && !abertas && !n.resultado_em && n.inscricoes.length === 0 && (
            <p className="px-1 text-[13px] leading-relaxed text-ink3">
              {hoje < n.inscricoes_de
                ? `As inscrições abrem em ${diaMes(n.inscricoes_de)}.`
                : 'As inscrições já fecharam. Se você ainda quer participar, fale com a organização.'}
            </p>
          )}
        </section>

        {!n.resultado_em && (
          <section className="flex flex-col gap-3">
            <RotuloSecao>Como funciona</RotuloSecao>
            <ol className="flex flex-col gap-3.5 rounded-[20px] border border-linha bg-sf p-4">
              {(convidado ? [PASSO_CONVITE, ...PASSOS.slice(1)] : PASSOS).map(([titulo, texto], i) => (
                <li key={titulo} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-chip text-sm font-extrabold">
                    {i + 1}
                  </span>
                  <span className="flex flex-col">
                    <span className="text-[15px] font-extrabold leading-7">{titulo}</span>
                    <span className="text-[13px] leading-snug text-ink3">{texto}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>

      <Folha
        aberta={inscrevendo !== null}
        onFechar={() => setInscrevendo(null)}
        titulo={inscrevendo && `${defExame(inscrevendo.nivel).de} → ${defExame(inscrevendo.nivel).para}`}
        rodape={
          <BotaoAcao
            bloco
            disabled={!papel || ocupado}
            onClick={() =>
              void fazer(
                () => api.inscreverNivelamento(inscrevendo!.id, papel!),
                jaInscrito ? 'Função trocada' : 'Inscrição feita!',
              )
            }
          >
            {jaInscrito ? 'Salvar' : 'Confirmar inscrição'}
          </BotaoAcao>
        }
      >
        <div className="flex flex-col gap-3 px-5 pb-6">
          <span className="text-[15px] leading-snug text-ink2">
            Em qual função você quer ser avaliado(a)?
          </span>
          <div className="flex gap-2">
            {PAPEIS_DANCA.map((p) => (
              <ChipEscolha key={p} ativo={papel === p} className="flex-1" onClick={() => setPapel(p)}>
                {p}
              </ChipEscolha>
            ))}
          </div>
        </div>
      </Folha>

      <Confirmar
        aberto={cancelando !== null}
        {...(cancelando && cancelando.exame_id === idFinal
          ? {
              titulo: 'Não vai mais participar?',
              texto: 'A organização fica sabendo. Dá para mudar de ideia até o exame final acabar.',
              ok: 'Não vou',
              onOk: () => void fazer(() => api.responderConvite(cancelando.id, false), textoDaResposta(false)),
            }
          : {
              titulo: 'Cancelar a inscrição?',
              texto: `Você pode se inscrever de novo até ${diaMes(n.inscricoes_ate)}.`,
              ok: 'Cancelar inscrição',
              onOk: () => void fazer(() => api.desistirNivelamento(cancelando!.id), 'Inscrição cancelada'),
            })}
        ocupado={ocupado}
        onVoltar={() => setCancelando(null)}
      />
    </Tela>
  )
}
