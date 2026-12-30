import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar } from './Avatar'
import { Icone, type NomeIcone } from './Icone'
import { BotaoAcao, BotaoSuave, ChipEscolha, Folha } from './ui'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { toISODate } from '../lib/dates'
import {
  defExame,
  FUNCAO_BANCA,
  nomeExame,
  porConvite,
  type ExameResumo,
  type MembroBanca,
  type Nivelamento,
  type Nota,
  type SituacaoAluno,
} from '../lib/nivelamento'
import { PAPEIS_DANCA, type PapelDanca } from '../lib/types'
import { diaCurto, diaMes } from '../pages/painel/planejamento/pecas'

/** As estrelas de um conceito: 2 de 3 preenchidas. */
export function Estrelas({ nota, tamanho = 20 }: { nota: Nota | undefined; tamanho?: number }) {
  return (
    <span
      className="flex shrink-0 gap-0.5"
      role="img"
      aria-label={nota ? `${nota} de 3 estrelas` : 'Sem nota'}
    >
      {[1, 2, 3].map((n) => (
        <Icone
          key={n}
          nome="estrela"
          tamanho={tamanho}
          preenchido={n <= (nota ?? 0)}
          className={n <= (nota ?? 0) ? 'text-brasa-500' : 'text-linha'}
        />
      ))}
    </span>
  )
}

/** "Rita (dançando) e Zé (de fora)" */
export const nomesDaBanca = (banca: MembroBanca[]) =>
  banca
    .map((b) => `${b.nome.split(' ')[0]} (${FUNCAO_BANCA[b.funcao].toLowerCase()})`)
    .join(', ')
    .replace(/, ([^,]*)$/, ' e $1')

/** Quem avalia, um por linha. */
export function ListaBanca({ banca }: { banca: MembroBanca[] }) {
  return (
    <div className="flex flex-col">
      {banca.map((b) => (
        <div key={b.user_id} className="flex min-h-[54px] items-center gap-3">
          <Avatar nome={b.nome} url={b.avatar_url} tamanho={40} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-base font-extrabold">{b.nome}</span>
            <span className="text-[13px] text-ink3">{FUNCAO_BANCA[b.funcao]}</span>
          </span>
        </div>
      ))}
    </div>
  )
}

/** Em qual função a pessoa vai ser avaliada: o passo depois de escolher quem. */
export function FolhaFuncao({
  pessoa,
  onEscolher,
  onFechar,
}: {
  pessoa: { nome: string; papel_principal?: PapelDanca | null } | null
  onEscolher: (p: PapelDanca) => void
  onFechar: () => void
}) {
  return (
    <Folha aberta={pessoa !== null} onFechar={onFechar} titulo={pessoa && `${pessoa.nome} vai como`}>
      <div className="flex gap-2 px-5 pb-10 pt-1">
        {PAPEIS_DANCA.map((p) => (
          <ChipEscolha key={p} ativo={pessoa?.papel_principal === p} className="flex-1" onClick={() => onEscolher(p)}>
            {p}
          </ChipEscolha>
        ))}
      </div>
    </Folha>
  )
}

/** Os dois botões do convite para o exame final. */
export function ResponderConvite({ inscricaoId, onMudou }: { inscricaoId: string; onMudou: () => Promise<void> }) {
  const { api } = useAuth()
  const toast = useToast()
  const [ocupado, setOcupado] = useState(false)
  const responder = async (vai: boolean) => {
    setOcupado(true)
    try {
      await api.responderConvite(inscricaoId, vai)
      toast(textoDaResposta(vai))
    } catch (e) {
      toast((e as Error).message, 'erro')
    }
    await onMudou()
    setOcupado(false)
  }
  return (
    <div className="flex flex-col gap-2">
      <BotaoAcao cor="preto" sombra={false} bloco disabled={ocupado} onClick={() => void responder(true)}>
        Vou participar
      </BotaoAcao>
      <BotaoSuave bloco disabled={ocupado} onClick={() => void responder(false)}>
        Não posso
      </BotaoSuave>
    </div>
  )
}
export const textoDaResposta = (vai: boolean) =>
  vai ? 'Presença confirmada no exame final!' : 'A organização vai saber. Mudou de ideia? Aceite na tela do nivelamento.'

interface Cartaz {
  /** Fundo da marca; sem cor = cartão calmo, nada a fazer agora. */
  cor?: string
  pulsa?: boolean
  rotulo: string
  titulo: string
  texto: string
  botao?: { icone?: NomeIcone; rotulo: string; para: string }
}

const naFrente = (f: number) => (f === 1 ? '1 pessoa na sua frente' : `${f} pessoas na sua frente`)

function cartazDe(n: Nivelamento, s: SituacaoAluno, meu: ExameResumo | undefined, hoje: string): Cartaz | null {
  const exame = meu ? nomeExame(meu.nivel) : ''
  switch (s.tipo) {
    case 'nada':
      return null
    case 'abertas':
      return {
        cor: 'bg-brasa-300',
        rotulo: 'Nivelamento',
        titulo: 'Inscrições abertas',
        texto:
          n.data === hoje
            ? 'O nivelamento é hoje, e ainda dá tempo de participar.'
            : `Tente passar de nível em ${diaCurto(n.data)}. Dá para se inscrever até ${diaMes(n.inscricoes_ate)}.`,
        botao: { rotulo: 'Quero me inscrever', para: '/nivelamento' },
      }
    case 'convite':
      return {
        cor: 'bg-brasa-300',
        rotulo: 'Convite da organização',
        titulo: 'Você foi convidado(a) para o exame final',
        texto: `É ${n.data === hoje ? 'hoje' : `em ${diaCurto(n.data)}`}${
          meu!.hora ? `, às ${meu!.hora}` : ''
        }, e você se apresenta como ${s.inscricao.papel_danca.toLowerCase()}. Podemos contar com você?`,
      }
    case 'inscrito':
      if (porConvite(meu!))
        return {
          rotulo: 'Exame final',
          titulo: 'Presença confirmada',
          texto: `Sua apresentação é em ${diaCurto(n.data)}${
            meu!.hora ? `, às ${meu!.hora}` : ''
          }. No dia, tire sua foto no app ao chegar para entrar na fila.`,
        }
      return {
        rotulo: 'Nivelamento',
        titulo: 'Você está inscrito(a)',
        texto: `${exame}, em ${diaCurto(n.data)}. No dia, tire sua foto no app ao chegar para entrar na fila.`,
      }
    case 'chegar':
      return {
        cor: 'bg-brasa-500',
        rotulo: 'O nivelamento é hoje',
        titulo: 'Chegou? Entre na fila',
        texto: `Tire sua foto do dia e você entra na fila do ${exame}.${
          meu!.etapa === 'depois' && meu!.hora ? ` Ele está previsto para ${meu!.hora}.` : ''
        }`,
        botao: { icone: 'camera', rotulo: 'Fazer check-in', para: '/checkin?passo=camera' },
      }
    case 'fila': {
      const f = s.inscricao.na_frente ?? 0
      const rotulo = `Na fila · ${defExame(meu!.nivel).curto}`
      const agora = n.exames.find((e) => e.etapa === 'agora')
      if (meu!.etapa === 'depois' && agora)
        return {
          cor: 'bg-azul-500',
          rotulo,
          titulo: 'Seu exame ainda não começou',
          texto: `Agora é o ${nomeExame(agora.nivel)}. O seu vem depois${
            meu!.hora ? `, previsto para ${meu!.hora}` : ''
          }${f === 0 ? ', e você é o primeiro da fila' : `, com ${naFrente(f)}`}.`,
        }
      return {
        cor: 'bg-azul-500',
        rotulo,
        titulo: f === 0 ? 'Você é o próximo' : naFrente(f),
        texto: 'Fique por perto: a chamada é no microfone, e o app também avisa aqui.',
      }
    }
    case 'vez':
      return {
        cor: 'bg-verde-500',
        pulsa: true,
        rotulo: `${exame}`,
        titulo: 'É a sua vez!',
        texto: `Quem avalia você: ${nomesDaBanca(s.inscricao.banca)}.`,
      }
    case 'ausente':
      return {
        rotulo: 'Nivelamento',
        titulo: 'Chamaram você e não te acharam',
        texto: 'Se você está aqui, fale com a mesa para voltar para a fila.',
      }
    case 'acabou':
      return {
        rotulo: 'Nivelamento',
        titulo: 'Esse exame já acabou',
        texto: `O ${exame} foi encerrado. Se você está aqui e não foi avaliado(a), fale com a mesa.`,
      }
    case 'avaliado':
      return {
        rotulo: 'Nivelamento',
        titulo: 'Avaliação feita',
        texto: 'O resultado é anunciado ao vivo no fim do dia. Depois do anúncio, a sua ficha aparece aqui.',
      }
    case 'resultado':
      return {
        cor: 'bg-azul-500',
        rotulo: n.nome,
        titulo: 'Seu resultado saiu',
        texto: `${exame}: veja a sua ficha com a nota de cada conceito.`,
        botao: { rotulo: 'Ver minha avaliação', para: `/nivelamento/resultado/${s.inscricao.id}` },
      }
  }
}

/**
 * O recado do nivelamento, igual na tela Hoje e na tela do nivelamento:
 * uma cor quando há algo a fazer ou esperar, neutro quando não há.
 */
export function CartazNivelamento({
  n,
  situacao,
  onMudou,
  naTelaHoje = false,
}: {
  n: Nivelamento
  situacao: SituacaoAluno
  /** Respondeu ao convite: recarrega. */
  onMudou: () => Promise<void>
  naTelaHoje?: boolean
}) {
  const navigate = useNavigate()
  const meu = 'inscricao' in situacao ? n.exames.find((e) => e.id === situacao.inscricao.exame_id) : undefined
  const c = cartazDe(n, situacao, meu, toISODate(new Date()))
  if (!c) return null
  // Na própria tela, o botão que só traria até aqui não faz sentido
  const botao = c.botao && (naTelaHoje || c.botao.para !== '/nivelamento') ? c.botao : undefined
  const corpo = (
    <>
      <span className={`flex items-center gap-2 text-sm font-extrabold ${c.cor ? '' : 'text-or-t'}`}>
        {c.pulsa && <span className="pulso h-2.5 w-2.5 rounded-full bg-preto" />}
        {c.rotulo}
      </span>
      <span className="text-[26px] font-extrabold leading-[1.05] tracking-[-.02em]">{c.titulo}</span>
      <span className={`text-[15px] leading-snug ${c.cor ? 'font-semibold' : 'text-ink2'}`}>{c.texto}</span>
    </>
  )
  return (
    <div
      role="status"
      className={`flex flex-col gap-4 rounded-[26px] p-5 ${
        c.cor
          ? `border-2 border-preto text-preto shadow-[0_5px_0_#000507] ${c.cor}`
          : 'border border-linha bg-sf text-ink'
      }`}
    >
      {naTelaHoje && !botao ? (
        <button type="button" onClick={() => navigate('/nivelamento')} className="flex flex-col gap-1 text-left">
          {corpo}
        </button>
      ) : (
        <div className="flex flex-col gap-1">{corpo}</div>
      )}
      {situacao.tipo === 'convite' && <ResponderConvite inscricaoId={situacao.inscricao.id} onMudou={onMudou} />}
      {botao && (
        <BotaoAcao cor="preto" sombra={false} bloco onClick={() => navigate(botao.para)}>
          {botao.icone && <Icone nome={botao.icone} />}
          {botao.rotulo}
        </BotaoAcao>
      )}
    </div>
  )
}
