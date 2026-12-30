import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { NoiteProvider, useNoite } from '../context/NoiteContext'
import { useBarraEncolhida } from '../lib/barraEncolhe'
import { jaVisto, marcarVisto, proximaComemoracao } from '../lib/ingressoVisto'
import type { IngressoPerfil } from '../lib/types'
import { FolhaIngresso } from './FolhaIngresso'
import { Icone, type NomeIcone } from './Icone'

/**
 * Quatro abas: Hoje, Feed, Avisos e Eu.
 *
 * A barra é uma pílula de vidro solta sobre a tela, só com ícones: o
 * da aba atual fica preenchido, sobre um realce que desliza de uma aba
 * para a outra. O nome de cada aba continua no `aria-label`. Descendo a
 * tela ela encolhe por inteiro; subindo, volta (lib/barraEncolhe.ts).
 *
 * O check-in não tem mais botão próprio na barra: ele mora no topo da
 * tela Hoje, que é a primeira coisa que abre — e lá ele responde "já
 * registrei?" por extenso, coisa que um ícone redondo não fazia. A aba
 * Hoje ganha uma bolinha laranja enquanto ainda vale ponto e a foto não
 * saiu.
 */
const ABAS = ['hoje', 'feed', 'avisos', 'eu'] as const
type NomeAba = (typeof ABAS)[number]

function Aba({
  to,
  icone,
  rotulo,
  ativa,
  marca,
}: {
  to: string
  icone: NomeIcone
  rotulo: string
  ativa: boolean
  /** Bolinha (true) ou contagem (número > 0) no ícone. */
  marca?: boolean | number
}) {
  const aviso =
    marca === true
      ? ', check-in valendo ponto agora'
      : marca
        ? `, ${marca} não ${marca === 1 ? 'lida' : 'lidas'}`
        : ''
  return (
    // Link e não NavLink: quem decide a aba acesa é abaDe(), e o NavLink
    // anunciaria "Eu" como página atual no perfil de outra pessoa
    <Link
      to={to}
      aria-label={rotulo + aviso}
      aria-current={ativa ? 'page' : undefined}
      className="relative flex h-[52px] items-center justify-center rounded-full text-ink transition-transform active:scale-90"
    >
      <Icone nome={icone} tamanho={26} traco={2} preenchido={ativa} />
      {marca === true && (
        <span
          aria-hidden
          className="absolute left-[calc(50%+7px)] top-2.5 h-2.5 w-2.5 rounded-full bg-brasa-500"
        />
      )}
      {typeof marca === 'number' && marca > 0 && (
        <span
          aria-hidden
          className="absolute left-[calc(50%+3px)] top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brasa-500 px-1 text-[11px] font-extrabold text-preto"
        >
          {marca > 9 ? '9+' : marca}
        </span>
      )}
    </Link>
  )
}

/**
 * Componente à parte para que encolher e crescer redesenhe só a barra,
 * e não a tela que está rolando.
 */
function Barra({
  aba,
  valendo,
  naoLidas,
}: {
  aba: NomeAba
  valendo: boolean
  naoLidas: number
}) {
  const encolhida = useBarraEncolhida()
  return (
    // A faixa em volta da pílula não captura toque: o que aparece ao
    // lado dela continua clicável. Com a safe area do iPhone a barra
    // desce um pouco para dentro dela, sem encostar no traço do sistema
    <nav
      aria-label="Principal"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-6"
      style={{ paddingBottom: 'max(14px, calc(env(safe-area-inset-bottom) - 12px))' }}
    >
      {/* 84% em 260ms, com o centro parado: medido no Instagram. Quem
          pede menos movimento fica com a barra sempre inteira */}
      <div
        className={`pointer-events-auto relative mx-auto grid w-full max-w-[352px] grid-cols-4 rounded-full border border-linha bg-barra p-1 shadow-[0_8px_28px_rgb(0_5_7/0.2)] backdrop-blur-[18px] backdrop-saturate-150 transition-transform duration-[260ms] ease-[cubic-bezier(.2,.4,.6,1)] ${
          encolhida ? 'motion-safe:scale-[0.84]' : ''
        }`}
      >
        <span
          aria-hidden
          className="absolute inset-y-1 left-1 w-[calc((100%-8px)/4)] rounded-full bg-barra-ativa transition-transform duration-300 ease-out"
          style={{ transform: `translateX(${ABAS.indexOf(aba) * 100}%)` }}
        />
        <Aba to="/" icone="hoje" rotulo="Hoje" ativa={aba === 'hoje'} marca={valendo} />
        <Aba to="/feed" icone="feed" rotulo="Feed" ativa={aba === 'feed'} />
        <Aba
          to="/notificacoes"
          icone="sino"
          rotulo="Avisos"
          ativa={aba === 'avisos'}
          marca={naoLidas}
        />
        <Aba to="/perfil" icone="pessoa" rotulo="Eu" ativa={aba === 'eu'} />
      </div>
    </nav>
  )
}

/** Intervalo mínimo entre duas recontagens da bolinha de avisos. */
const ESPERA_CONTAGEM_MS = 60_000

/** Telas de tela cheia, sem a barra de baixo. */
const IMERSIVAS = /^\/(checkin|retrospectiva|nivelamento\/[^/]+\/avaliar)/

/** Qual aba acende em cada tela. */
function abaDe(pathname: string): NomeAba {
  if (pathname.startsWith('/feed') || pathname.startsWith('/publicacao')) return 'feed'
  if (pathname.startsWith('/notificacoes')) return 'avisos'
  if (pathname.startsWith('/perfil') || pathname.startsWith('/organizador')) {
    // O perfil de OUTRA pessoa é navegação, não "Eu"
    return /^\/perfil\/(?!conta|duplas|distintivos)[^/]+/.test(pathname) ? 'hoje' : 'eu'
  }
  return 'hoje'
}

function Casca() {
  const { api, userId } = useAuth()
  const { pathname } = useLocation()
  const { situacao } = useNoite()
  const [naoLidas, setNaoLidas] = useState(0)
  /** Quando a bolinha foi recontada pela última vez — ver o efeito abaixo. */
  const ultimaContagem = useRef(0)
  const telaAnterior = useRef(pathname)
  const [comemorar, setComemorar] = useState<IngressoPerfil | null>(null)
  const ultimaChecagemIngresso = useRef(0)
  const navigate = useNavigate()

  // Recontagem ao trocar de tela, com freio.
  //
  // Contar não-lidas não é barato como parecia: são cinco consultas
  // (perfil + as quatro origens de aviso), e trocar de aba é o gesto
  // mais comum do app — de uma noite de forró saíam milhares de
  // consultas só para redesenhar uma bolinha. Uma vez por minuto
  // chega: aviso é coisa que pode esperar um minuto.
  //
  // A exceção é sair do painel de avisos: ali eles acabaram de ser
  // marcados como vistos, e a bolinha PRECISA zerar na hora, senão
  // continuaria anunciando o que a pessoa acabou de ler.
  useEffect(() => {
    const saindoDosAvisos = telaAnterior.current === '/notificacoes'
    telaAnterior.current = pathname
    const agora = Date.now()
    if (!saindoDosAvisos && agora - ultimaContagem.current < ESPERA_CONTAGEM_MS) {
      return
    }
    ultimaContagem.current = agora
    let cancelado = false
    void api
      .contarNaoLidas()
      .then((n) => !cancelado && setNaoLidas(n))
      // Sem a migração 016 a consulta falha — o app segue sem o contador
      .catch(() => {})
    return () => {
      cancelado = true
    }
  }, [api, pathname])

  // Comemoração do ingresso: ao abrir o app e a cada troca de tela, com o
  // mesmo freio de um minuto (são consultas ao banco, não ao navegador).
  useEffect(() => {
    if (!userId) return
    const agora = Date.now()
    if (agora - ultimaChecagemIngresso.current < ESPERA_CONTAGEM_MS) return
    ultimaChecagemIngresso.current = agora
    // Sem cancelar na troca de tela: a checagem já gastou a vez do minuto
    void api
      .ingressosDoPerfil(userId)
      .then((lista) => setComemorar((atual) => atual ?? proximaComemoracao(lista, jaVisto)))
      // Sem a migração 043 não há ingressos: segue sem comemorar
      .catch(() => {})
  }, [api, userId, pathname])

  const fecharComemoracao = () => {
    if (comemorar) marcarVisto(comemorar)
    setComemorar(null)
  }

  // Cada tela nova começa do topo, como num app nativo
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  const imersiva = IMERSIVAS.test(pathname)
  const aba = abaDe(pathname)
  // O planejamento é a única tela que cresce no computador: a grade da
  // semana e o calendário não cabem na coluna de celular
  const larga = pathname.startsWith('/organizador/planejamento')

  return (
    <div className={`mx-auto flex min-h-dvh w-full max-w-md flex-col ${larga ? 'lg:max-w-6xl' : ''}`}>
      {/* pt = safe area: no iPhone o app roda sob a barra de status */}
      <main
        className={`flex-1 ${imersiva ? '' : 'pb-28'}`}
        style={{
          paddingTop: imersiva ? undefined : 'calc(env(safe-area-inset-top) + 8px)',
        }}
      >
        <Outlet />
      </main>

      {!imersiva && (
        <Barra aba={aba} valendo={situacao === 'valendo'} naoLidas={naoLidas} />
      )}

      {!imersiva && (
        <FolhaIngresso
          ingresso={comemorar}
          onFechar={fecharComemoracao}
          onVerPerfil={() => {
            fecharComemoracao()
            navigate('/perfil')
          }}
        />
      )}
    </div>
  )
}

export function Layout() {
  return (
    <NoiteProvider>
      <Casca />
    </NoiteProvider>
  )
}
