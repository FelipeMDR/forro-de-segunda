import { novoId } from './uuid'
import { decidirPassada, LIMITE_BUSCA } from '../../supabase/functions/_shared/djPuro'
import { mensagemForrodexOcupada, pontosDeParcerias } from './forrodex'
import type { ForroApi } from './api'
import { cacaParaCongelar } from './caca'
import { MAX_DESTAQUES } from './destaques'
import { periodoDe } from './favoritos'
import { aplicarNoitesExtras, textosPadraoIngresso } from './ingresso'
import {
  addDays,
  datasEmDobro,
  diaDaNoite,
  diasSuspensos,
  janelasNoDesafio,
  mapaAberturas,
  pontosDePresenca,
  proximaOcorrencia,
  toISODate,
} from './dates'
import { CATALOGO_DEMO, DURACAO_DEMO_MS, PLAYLIST_DEMO } from './catalogoDemo'
import { CARGO_DJ, LIMITE_DJS, podeSerDJ } from './dj'
import { distanciaMetros, type Coordenada } from './geo'
import type { EventoDivulgacao, TipoEventoDivulgacao } from './metricasDivulgacao'
import { blobToDataURL } from './image'
import { limiteCheckin, LIMITE_POR_JANELA } from './limites'
import type { PessoaMatricula } from './matricula'
import { NOME_PADRAO } from './nome'
import { ordenarFila } from './filaMusica'
import { ordenarPassos, REGRAS_PADRAO, somaDias, videoDoYoutube } from './trilha'
import { avisosDeConvite, type AcaoFila, type NivelamentoInput, type Notas, type Veredito } from './nivelamento'
import { NivelamentoDemo, semearNivelamento, type EstadoNivelamento } from './nivelamentoDemo'
import type { ItemPlano, ItemPlanoInput, ItemSolto, Planejamento } from './planejamento'
import { planejamentoDemo } from './planejamentoDemo'
import { paginaDeAvisos } from './notificacoes'
import { noitesNaoAnuladas } from './presenca'
import type { MusicaTocada } from './retrospectiva'
import { chaveDoConvite, ehEmail, normalizeTelefone, telefonesIguais } from './phone'
import {
  CARGOS_PADRAO,
  LIMITE_FAVORITOS,
  PAGINA_FEED,
  turmaLabel,
} from './types'
import type {
  CacaCongelada,
  CargoDoSemestre,
  Formatura,
  AberturaAntecipada,
  AberturaAntecipadaInput,
  AgendaEvent,
  AgendaEventInput,
  AlunoCadastrado,
  AttendanceRow,
  Badge,
  Cargo,
  Challenge,
  ChallengeInput,
  ChallengeJanela,
  ChallengeLocal,
  CheckinComReacoes,
  CheckinFavorito,
  Comment,
  ConexaoDJ,
  ConfirmacaoPresenca,
  DistintivoDef,
  DistintivoDefInput,
  DistintivoRecebedor,
  FaixaSpotify,
  PlayerAgora,
  FeedItem,
  Feriado,
  FeriadoInput,
  Modalidade,
  Notificacao,
  Papel,
  PapelDanca,
  ParceiroDanca,
  RecorteForrodex,
  ParceiroPossivel,
  PresenteNoite,
  PedidoMusica,
  PedidoNaFila,
  PerfilPublico,
  PessoaDJ,
  Profile,
  RankingEntry,
  Report,
  ResultadoConexao,
  ResultadoLigarDJ,
  SessaoDJ,
  StatusPedido,
  Turma,
  LiberacaoTrilha,
  NivelTrilha,
  PassoTrilha,
  PassoTrilhaInput,
  AulaSemVideo,
  AulaSemVideoInput,
  PerfilResumo,
  RegrasTrilha,
  StatusSincronizacao,
  IngressoPerfil,
  IngressoConfig,
} from './types'

/**
 * Implementação de demonstração: roda 100% no navegador, com dados de
 * exemplo em localStorage. Ativada automaticamente quando o Supabase
 * não está configurado (.env).
 */

interface CheckinRow {
  id: string
  user_id: string
  foto_url: string
  legenda: string | null
  criado_em: string
  /** Ausente nos dados antigos do localStorage — vale como false. */
  favorito?: boolean
  /** Desafios em que a foto valeu no local (espelha checkin_locais). */
  locais?: string[]
  /** A organização revisou e anulou a presença desta foto (mig. 026). */
  presenca_anulada?: boolean
}

interface ChallengeRow {
  id: string
  titulo: string
  descricao: string | null
  data_inicio: string
  data_fim: string
  janelas: ChallengeJanela[]
  local: ChallengeLocal | null
  entrada_restrita?: boolean
  /** Opcional: banco demo anterior às modalidades não tem o campo. */
  modalidades?: Modalidade[]
  /** Opcional: banco demo anterior à Forródex presa a desafio. */
  forrodex?: boolean
  /** Ranking oculto (mig. 048). Opcional: banco demo anterior. */
  ranking_oculto?: boolean
  /** Desafio de ingresso (mig. 043). Opcional: banco demo anterior. */
  ingresso?: IngressoConfig | null
  criado_por: string | null
}

interface DB {
  profiles: Profile[]
  /** Destaques do perfil (migração 042), por pessoa. Opcional: banco demo antigo. */
  destaques?: Record<string, string[]>
  roles: Record<string, Papel>
  /** telefone normalizado → senha (só no demo; produção usa Supabase Auth) */
  senhas: Record<string, string>
  checkins: CheckinRow[]
  reactions: {
    checkin_id: string
    user_id: string
    tipo: string
    /** Ausente nos dados antigos — cai na data da foto. */
    criado_em?: string
  }[]
  comments: {
    id: string
    checkin_id: string
    user_id: string
    texto: string
    criado_em: string
  }[]
  challenges: ChallengeRow[]
  members: { challenge_id: string; user_id: string; entrou_em: string }[]
  /** Correções da organização sobre a presença na festa (mig. 043). */
  presencasIngresso?: { challenge_id: string; user_id: string; esteve: boolean }[]
  /** Convidados por telefone que ainda não criaram conta. */
  convidados: {
    challenge_id: string
    telefone: string
    telefone_exibicao: string | null
    nome: string | null
  }[]
  /** Ausente nos bancos demo antigos: o construtor preenche. */
  divulgacaoEventos: EventoDivulgacao[]
  reports: {
    id: string
    checkin_id: string
    user_id: string
    motivo: string | null
    criado_em: string
    resolvido: boolean
  }[]
  events: AgendaEvent[]
  feriados: Feriado[]
  /** Ausente nos bancos demo antigos — vale como lista vazia. */
  confirmacoes?: { user_id: string; evento_id: string; data: string }[]
  /** O oposto do feriado: espaço aberto mais cedo naquele dia. */
  aberturas?: AberturaAntecipada[]
  duplas?: {
    id: string
    data: string
    de_user: string
    para_user: string
    confirmada: boolean
    criado_em: string
  }[]
  /** Última vez que cada pessoa abriu o painel de notificações. */
  notificacoesVistas?: Record<string, string>
  /** Datas (ISO) em que "Encerrar semestre" foi usado, em ordem. */
  semestres?: string[]
  /** Trilha de vídeos (migração 036) — ausente em bancos demo antigos. */
  trilhaPassos?: PassoTrilha[]
  trilhaAulasSemVideo?: AulaSemVideo[]
  /** Planejamento do semestre (migração 052) — ausente em bancos demo antigos. */
  planejamentos?: Planejamento[]
  planejamentoItens?: ItemPlano[]
  trilhaLiberacoes?: Array<{ user_id: string; passo_id: string; criado_em: string; custo?: number }>
  trilhaRegras?: RegrasTrilha
  /** Nível de acesso de quem está sem turma (migração 040); sem entrada = Iniciante. */
  trilhaAcesso?: Record<string, NivelTrilha>
  /** Caça aos professores (migração 041) — ausentes em bancos demo antigos. */
  /** Formaturas (migração 049) — ausentes em bancos demo antigos. */
  formaturas?: Array<Formatura & { user_id: string }>
  /** Equipe do semestre (migração 050) — ausente em bancos demo antigos. */
  equipeSemestres?: Array<CargoDoSemestre & { user_id: string }>
  cacaSemestres?: Array<{ id: string; inicio: string | null; fim: string }>
  cacaResultados?: Array<{
    semestre_id: string
    user_id: string
    nivel: 1 | 2 | 3 | 4
    pegos: number
    meta: number
    total_equipe: number
  }>
  /** Dia do nivelamento (migração 053), semeado no primeiro uso. */
  nivelamento?: EstadoNivelamento
  alunos: AlunoCadastrado[]
  turmas: Turma[]
  cargos: Cargo[]
  /** A contagem de recebedores é derivada em listDistintivos(). */
  distintivos: Omit<DistintivoDef, 'concedidos'>[]
  distintivosConcedidos: {
    distintivo_id: string
    user_id: string
    concedido_em: string
  }[]
  // ---- Modo DJ (migração 029) — opcionais: bancos demo antigos não têm ----
  djConexoes?: Record<string, { spotify_nome: string; plano: string }>
  djSessoes?: Array<{
    id: string
    dj_user_id: string
    noite: string
    aberta_em: string
    fechada_em: string | null
    motivo_fechamento: string | null
    tocando_pedido_id: string | null
    /** Migração 034; ausente em bancos demo antigos. */
    fecha_em?: string | null
  }>
  pedidosMusica?: Array<{
    id: string
    noite: string
    user_id: string
    uri: string
    titulo: string
    artista: string
    capa_url: string | null
    duracao_ms: number
    pedido_em: string
    status: StatusPedido
    enviado_em: string | null
    tocou_em: string | null
  }>
  /** O "Spotify de mentira": o que toca, desde quando, e a fila dele. */
  djSim?: {
    tocandoUri: string
    desde: number
    filaSpotify: string[]
    playlistIdx: number
  } | null
}

const DB_KEY = 'fds-demo-db-v10'
const SESSION_KEY = 'fds-demo-uid'

function uuid(): string {
  return novoId()
}

function svgPhoto(h1: number, h2: number, emoji: string, texto: string): string {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='800' height='1000'>` +
    `<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>` +
    `<stop offset='0' stop-color='hsl(${h1} 70% 40%)'/>` +
    `<stop offset='1' stop-color='hsl(${h2} 80% 22%)'/>` +
    `</linearGradient></defs>` +
    `<rect width='800' height='1000' fill='url(#g)'/>` +
    `<text x='400' y='520' font-size='260' text-anchor='middle'>${emoji}</text>` +
    `<text x='400' y='720' font-size='40' text-anchor='middle' fill='rgba(255,255,255,0.85)' font-family='sans-serif' font-weight='bold'>${texto}</text>` +
    `<text x='400' y='940' font-size='28' text-anchor='middle' fill='rgba(255,255,255,0.5)' font-family='sans-serif'>foto de exemplo — modo demonstração</text>` +
    `</svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

function monthRange(now: Date): { inicio: string; fim: string } {
  const inicio = new Date(now.getFullYear(), now.getMonth(), 1)
  const fim = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  return { inicio: toISODate(inicio), fim: toISODate(fim) }
}

function seed(): DB {
  const now = new Date()

  const mkProfile = (
    nome: string,
    turmas: Profile['turmas'],
    telefone: string | null,
    semanas: number,
    cargos: string[] = [],
    turmasEnsino: string[] = [],
    papelPrincipal: Profile['papel_principal'] = null,
  ): Profile => ({
    id: uuid(),
    nome,
    avatar_url: null,
    turmas,
    turmas_ensino: turmasEnsino,
    cargos,
    telefone,
    // Contas de exemplo nascem sem e-mail, como as contas antigas de
    // produção: dá para exercitar o "cadastre seu e-mail" do perfil.
    email: null,
    papel_principal: papelPrincipal,
    criado_em: addDays(now, -7 * semanas).toISOString(),
  })

  const maria = mkProfile(
    'Maria Bonita',
    [{ turma: 'Intermediário', papel_danca: 'Conduzido(a)' }],
    '11 98888-0001',
    12,
    ['Monitor(a)'],
    // Monitora de uma turma em que não estuda: é o caso que a aba
    // "Minhas turmas" do feed passou a cobrir (migração 023)
    ['Iniciante 01'],
  )
  const joao = mkProfile(
    'João do Acordeon',
    [{ turma: 'Iniciante 01', papel_danca: 'Condutor(a)' }],
    '11 98888-0002',
    8,
    ['Membro de Comunicação'],
  )
  // Ana dança em duas turmas com papéis diferentes e acumula cargos
  const ana = mkProfile(
    'Ana Xote',
    [
      { turma: 'Avançado', papel_danca: 'Condutor(a)' },
      { turma: 'Intermediário', papel_danca: 'Conduzido(a)' },
    ],
    '11 98888-0003',
    20,
    ['Presidência', 'Professor(a)'],
    // Dá aula nas duas iniciantes e estuda no Avançado/Inter — no feed
    // ela vê as quatro turmas na mesma aba
    ['Iniciante 01', 'Iniciante 02'],
    // Professora de exemplo da Caça aos professores
    'Condutor(a)',
  )
  const pedro = mkProfile(
    'Pedro Baião',
    [{ turma: 'Iniciante 02', papel_danca: 'Conduzido(a)' }],
    '11 98888-0004',
    3,
  )
  const profiles = [maria, joao, ana, pedro]

  const em = (diasAtras: number, hora: number, minuto: number): string => {
    const d = addDays(now, -diasAtras)
    d.setHours(hora, minuto, 0, 0)
    // Rodando o demo de manhã, "hoje às 19h" cairia no futuro e o feed
    // mostraria "em 17 horas". Puxa para o passado recente mantendo a
    // ordem do dia (hora mais tarde = mais perto de agora), sem
    // atravessar para ontem, o que quebraria a co-presença de hoje.
    if (d.getTime() > now.getTime()) {
      const inicioDoDia = new Date(now)
      inicioDoDia.setHours(0, 0, 0, 0)
      const atrasoMs = (24 * 60 - (hora * 60 + minuto)) * 1000
      const alvo = Math.max(now.getTime() - atrasoMs, inicioDoDia.getTime() + 1000)
      return new Date(alvo).toISOString()
    }
    return d.toISOString()
  }

  const fotos = [
    svgPhoto(15, 330, '💃', 'Que noite boa!'),
    svgPhoto(270, 20, '🕺', 'Xote até tarde'),
    svgPhoto(200, 300, '🎶', 'Trio completo hoje'),
    svgPhoto(30, 260, '🪗', 'Aula de baião'),
    svgPhoto(340, 40, '🔥', 'Roda de forró'),
    svgPhoto(180, 320, '✨', 'Primeira aula!'),
  ]

  const checkins: CheckinRow[] = [
    { id: uuid(), user_id: maria.id, foto_url: fotos[0], legenda: 'Mais uma noite no pé! 💃', criado_em: em(1, 19, 45) },
    { id: uuid(), user_id: ana.id, foto_url: fotos[3], legenda: 'Baião novo no repertório 🪗', criado_em: em(1, 20, 10) },
    { id: uuid(), user_id: pedro.id, foto_url: fotos[5], legenda: 'Primeira aula! Já quero a próxima 🔥', criado_em: em(2, 19, 15) },
    { id: uuid(), user_id: maria.id, foto_url: fotos[2], legenda: 'A turma tava completa hoje 🎶', criado_em: em(4, 19, 20) },
    { id: uuid(), user_id: joao.id, foto_url: fotos[1], legenda: 'Evoluindo devagar e sempre', criado_em: em(7, 19, 40) },
    { id: uuid(), user_id: ana.id, foto_url: fotos[0], legenda: 'Melhor jeito de fechar o dia', criado_em: em(8, 20, 35) },
    { id: uuid(), user_id: maria.id, foto_url: fotos[4], legenda: null, criado_em: em(9, 19, 50) },
    { id: uuid(), user_id: joao.id, foto_url: fotos[4], legenda: null, criado_em: em(14, 19, 25) },
    { id: uuid(), user_id: maria.id, foto_url: fotos[1], legenda: 'Aprendi o dois pra lá, dois pra cá', criado_em: em(16, 19, 10) },
    // Check-ins de HOJE (índices 9, 10, 11): é a co-presença que faz a
    // grade de "dancei com" e o botão do feed aparecerem sem preparo.
    { id: uuid(), user_id: maria.id, foto_url: fotos[2], legenda: 'Segunda de novo, e eu aqui 🎶', criado_em: em(0, 19, 55) },
    { id: uuid(), user_id: ana.id, foto_url: fotos[4], legenda: 'Salão cheio hoje!', criado_em: em(0, 20, 5) },
    { id: uuid(), user_id: joao.id, foto_url: fotos[3], legenda: 'Bora que bora', criado_em: em(0, 20, 15) },
  ]

  const { inicio, fim } = monthRange(now)
  const desafio: ChallengeRow = {
    id: uuid(),
    titulo: 'Copa do mês — quem dança mais?',
    descricao:
      'Duas disputas ao mesmo tempo: presença (cada check-in na janela vale 1 ponto) e parcerias (cada pessoa com quem você dança vira uma carta que vale mais quanto mais noites vocês dançam juntos). Quem lidera cada uma leva o destaque no Instagram! 🏆',
    data_inicio: inicio,
    data_fim: fim,
    // Janela ampla em todos os dias no demo, pra facilitar o teste em
    // qualquer dia/hora
    janelas: Array.from({ length: 7 }, (_, dia_semana) => ({
      dia_semana,
      hora_inicio: '00:00',
      hora_fim: '23:59',
    })),
    local: null,
    // Duas disputas no mesmo desafio, para o seletor de ranking já
    // nascer visível no demo (migração 024)
    modalidades: ['checkin', 'duplas'],
    criado_por: ana.id,
  }

  const turmas: Turma[] = [
    { id: uuid(), nome: 'Iniciante 01' },
    { id: uuid(), nome: 'Iniciante 02' },
    { id: uuid(), nome: 'Intermediário' },
    { id: uuid(), nome: 'Avançado' },
  ]

  const cargos: Cargo[] = CARGOS_PADRAO.map((nome) => ({ id: uuid(), nome }))

  // Distintivos personalizados de exemplo: um já concedido, outro
  // ainda sem ninguém (pra mostrar o fluxo de entregar pelo painel)
  type DistintivoRow = Omit<DistintivoDef, 'concedidos'>
  const distintivoAlma: DistintivoRow = {
    id: uuid(),
    emoji: '🌟',
    titulo: 'Alma do Forró',
    descricao: 'Contagia a turma com energia boa toda aula',
  }
  const distintivoPadrinho: DistintivoRow = {
    id: uuid(),
    emoji: '🤝',
    titulo: 'Padrinho(a) de calouro',
    descricao: 'Ajudou alguém novo a se sentir em casa',
  }
  const distintivos: DistintivoRow[] = [distintivoAlma, distintivoPadrinho]
  const distintivosConcedidos = [
    {
      distintivo_id: distintivoAlma.id,
      user_id: maria.id,
      concedido_em: addDays(now, -5).toISOString(),
    },
  ]

  const eventos: AgendaEvent[] = [
    {
      id: uuid(),
      titulo: 'Forró na Rep 🎉',
      descricao: 'A festa do projeto! Traz um amigo novo.',
      turma: null,
      dia_semana: null,
      data: toISODate(addDays(now, 8)),
      hora: '21:00',
    },
    {
      // Evento HOJE: fazer check-in hoje rende o distintivo do evento
      id: uuid(),
      titulo: 'Aulão especial',
      descricao: 'Aulão aberto para todas as turmas!',
      turma: null,
      dia_semana: null,
      data: toISODate(now),
      hora: '19:00',
    },
    { id: uuid(), titulo: 'Aula — Iniciante 01', descricao: null, turma: 'Iniciante 01', dia_semana: 1, data: null, hora: '19:00' },
    { id: uuid(), titulo: 'Aula — Iniciante 02', descricao: null, turma: 'Iniciante 02', dia_semana: 2, data: null, hora: '19:00' },
    { id: uuid(), titulo: 'Aula — Intermediário', descricao: null, turma: 'Intermediário', dia_semana: 3, data: null, hora: '19:00' },
    { id: uuid(), titulo: 'Aula — Avançado', descricao: null, turma: 'Avançado', dia_semana: 4, data: null, hora: '20:00' },
  ]

  // Feriado de exemplo: cancela a PRÓXIMA aula de segunda (Iniciante 01)
  // para todas as turmas — mostra como a agenda avisa o cancelamento.
  const proximaSegunda = proximaOcorrencia(eventos[2], now)
  const feriados: Feriado[] = proximaSegunda
    ? [
        {
          id: uuid(),
          data: toISODate(proximaSegunda),
          motivo: 'Feriado nacional (exemplo)',
          turma: null,
          suspende_desafios: true,
          cancela_aulas: true,
        },
      ]
    : []

  const alunos: AlunoCadastrado[] = [
    { id: uuid(), nome: 'Maria Bonita', telefone: '11 98888-0001', turma: 'Intermediário', papel_danca: 'Conduzido(a)' },
    { id: uuid(), nome: 'João do Acordeon', telefone: '11 98888-0002', turma: 'Iniciante 01', papel_danca: 'Condutor(a)' },
    { id: uuid(), nome: 'Ana Xote', telefone: '11 98888-0003', turma: 'Avançado', papel_danca: 'Condutor(a)' },
    { id: uuid(), nome: 'Ana Xote', telefone: '11 98888-0003', turma: 'Intermediário', papel_danca: 'Conduzido(a)' },
    { id: uuid(), nome: 'Pedro Baião', telefone: '11 98888-0004', turma: 'Iniciante 02', papel_danca: 'Conduzido(a)' },
    // Alunos da chamada que ainda não criaram conta — use um destes
    // telefones na aba "Primeira vez" para testar o cadastro:
    { id: uuid(), nome: 'Luiz Gonzaga', telefone: '11 97777-1234', turma: 'Avançado', papel_danca: 'Condutor(a)' },
    // Felipe está em DUAS turmas com papéis diferentes:
    { id: uuid(), nome: 'Felipe Medeiros', telefone: '11 99999-0000', turma: 'Avançado', papel_danca: 'Condutor(a)' },
    { id: uuid(), nome: 'Felipe Medeiros', telefone: '11 99999-0000', turma: 'Intermediário', papel_danca: 'Conduzido(a)' },
  ]

  // Senha dos perfis de exemplo (só no demo): forro123
  const senhas: Record<string, string> = {}
  for (const p of profiles) {
    if (p.telefone) senhas[normalizeTelefone(p.telefone)] = 'forro123'
  }

  const reactions = [
    { checkin_id: checkins[0].id, user_id: joao.id, tipo: '🔥', criado_em: em(1, 20, 5) },
    { checkin_id: checkins[0].id, user_id: ana.id, tipo: '❤️', criado_em: em(1, 21, 30) },
    { checkin_id: checkins[2].id, user_id: maria.id, tipo: '👏', criado_em: em(2, 19, 30) },
    { checkin_id: checkins[2].id, user_id: ana.id, tipo: '❤️', criado_em: em(2, 20, 0) },
    { checkin_id: checkins[5].id, user_id: maria.id, tipo: '💃', criado_em: em(8, 21, 0) },
    // Nas fotos de hoje da Maria, para o painel de notificações dela
    // já nascer com coisa nova para ver
    { checkin_id: checkins[9].id, user_id: ana.id, tipo: '❤️', criado_em: em(0, 20, 5) },
    { checkin_id: checkins[9].id, user_id: joao.id, tipo: '👏', criado_em: em(0, 20, 20) },
  ]

  const comments = [
    {
      id: uuid(),
      checkin_id: checkins[2].id,
      user_id: maria.id,
      texto: 'Bem-vindo, Pedro! Amanhã tem mais 🎶',
      criado_em: em(2, 19, 40),
    },
    {
      id: uuid(),
      checkin_id: checkins[0].id,
      user_id: pedro.id,
      texto: 'Arrasou demais!',
      criado_em: em(1, 20, 0),
    },
  ]

  // Duplas de exemplo. A Maria entra com três parceiros confirmados
  // (rende o distintivo de rodízio) e uma marcação PENDENTE do Pedro,
  // que é o que faz o painel de notificações nascer com algo a fazer.
  // `em()` cuida de não jogar a marcação para o futuro quando o demo
  // roda de manhã — mesma questão dos check-ins de hoje.
  const dupla = (
    de: string,
    para: string,
    diasAtras: number,
    confirmada: boolean,
  ) => ({
    id: uuid(),
    data: toISODate(addDays(now, -diasAtras)),
    de_user: de,
    para_user: para,
    confirmada,
    criado_em: em(diasAtras, 21, 0),
  })

  const duplas = [
    // Confirmadas dos dois lados
    ...[
      [ana.id, 1],
      [joao.id, 4],
      [joao.id, 9],
      [pedro.id, 16],
    ].flatMap(([outro, dias]) => [
      dupla(maria.id, outro as string, dias as number, true),
      dupla(outro as string, maria.id, dias as number, true),
    ]),
    // Mão única: o Pedro marcou hoje e a Maria ainda não respondeu
    dupla(pedro.id, maria.id, 0, false),
  ]

  // "Eu vou" no aulão de hoje, para o botão já nascer com companhia
  const confirmacoes = [ana.id, joao.id, pedro.id].map((user_id) => ({
    user_id,
    evento_id: eventos[1].id,
    data: toISODate(now),
  }))

  return {
    profiles,
    roles: {
      [maria.id]: 'aluno',
      [joao.id]: 'aluno',
      [ana.id]: 'organizador',
      [pedro.id]: 'aluno',
    },
    senhas,
    checkins,
    reactions,
    comments,
    challenges: [desafio],
    members: profiles.map((p) => ({
      challenge_id: desafio.id,
      user_id: p.id,
      entrou_em: em(16, 12, 0),
    })),
    convidados: [],
    reports: [],
    divulgacaoEventos: [],
    events: eventos,
    feriados,
    confirmacoes,
    duplas,
    // Como a migração faz em produção: tudo que é antigo já nasce
    // visto. Sobram as reações de hoje e a marcação pendente, que é o
    // contador que faz sentido ver ao abrir o demo.
    notificacoesVistas: Object.fromEntries(
      profiles.map((p) => [p.id, addDays(now, -2).toISOString()]),
    ),
    alunos,
    turmas,
    cargos,
    distintivos,
    distintivosConcedidos,
  }
}

export class DemoApi implements ForroApi {
  readonly mode = 'demo' as const
  private db: DB
  /** Modo Resistência no demo: quando a "playlist" começou. */
  private resistenciaDesde: number | null = null
  private authListeners = new Set<(uid: string | null) => void>()
  private feedListeners = new Set<() => void>()

  constructor() {
    const raw = localStorage.getItem(DB_KEY)
    if (raw) {
      this.db = JSON.parse(raw) as DB
      // Campo novo (turmas de ensino, migração 023): um banco demo
      // gravado antes dele não tem a lista. Preencher aqui evita
      // descartar o banco inteiro só por causa de um campo a mais —
      // quem está com o demo aberto perderia tudo que criou.
      for (const p of this.db.profiles) {
        if (!p.turmas_ensino) p.turmas_ensino = []
        // Campo da migração 041: banco demo antigo não tem a função
        if (p.papel_principal === undefined) p.papel_principal = null
      }
      // Campo da migração 046
      this.db.divulgacaoEventos ??= []
    } else {
      // Versões antigas do banco demo são descartadas
      for (const k of [
        'fds-demo-db-v1',
        'fds-demo-db-v2',
        'fds-demo-db-v3',
        'fds-demo-db-v4',
        'fds-demo-db-v5',
        'fds-demo-db-v6',
        'fds-demo-db-v7',
        'fds-demo-db-v8',
        'fds-demo-db-v9',
      ]) {
        localStorage.removeItem(k)
      }
      this.db = seed()
      this.persist()
    }
    // Sessão órfã (perfil não existe mais, ex.: após reset do banco demo):
    // limpa para não travar o app numa conta fantasma.
    const uid = localStorage.getItem(SESSION_KEY)
    if (uid && !this.db.profiles.some((p) => p.id === uid)) {
      localStorage.removeItem(SESSION_KEY)
    }
  }

  private persist() {
    localStorage.setItem(DB_KEY, JSON.stringify(this.db))
  }

  private notifyFeed() {
    this.feedListeners.forEach((cb) => cb())
  }

  private uid(): string {
    const uid = localStorage.getItem(SESSION_KEY)
    if (!uid) throw new Error('Você precisa entrar primeiro')
    return uid
  }

  private iniciarSessao(userId: string) {
    localStorage.setItem(SESSION_KEY, userId)
    this.authListeners.forEach((cb) => cb(userId))
  }

  private membrosDaLista(telefone: string): AlunoCadastrado[] {
    return this.db.alunos.filter((a) => telefonesIguais(a.telefone, telefone))
  }

  // ---- Autenticação (telefone + senha) ----

  async getSessionUserId() {
    return localStorage.getItem(SESSION_KEY)
  }

  onAuthChange(cb: (uid: string | null) => void) {
    this.authListeners.add(cb)
    return () => this.authListeners.delete(cb)
  }

  async telefoneNaLista(telefone: string) {
    const matches = this.membrosDaLista(telefone)
    // Convidado de festa também pode se cadastrar: a festa é aberta,
    // então quem comprou ingresso pode não estar na lista de chamada.
    const convite = this.db.convidados.find((c) =>
      telefonesIguais(c.telefone, telefone),
    )
    const jaTemConta = this.db.profiles.some(
      (p) => p.telefone && telefonesIguais(p.telefone, telefone),
    )
    return {
      existe: matches.length > 0 || Boolean(convite),
      // Qualquer linha com nome serve: o telefone pode estar em duas
      // turmas e só uma delas ter vindo com o nome preenchido.
      nome: matches.find((m) => m.nome)?.nome ?? convite?.nome ?? null,
      jaTemConta,
    }
  }

  async signInTelefone(identificador: string, senha: string) {
    const id = identificador.trim()
    const porEmail = ehEmail(id)
    const p = porEmail
      ? this.db.profiles.find(
          (x) => x.email && x.email.toLowerCase() === id.toLowerCase(),
        )
      : // Espelha a produção: quem cadastrou e-mail perdeu o endereço
        // sintético, então o telefone não acha mais a conta
        this.db.profiles.find(
          (x) => !x.email && x.telefone && telefonesIguais(x.telefone, id),
        )
    // A senha é guardada pelo telefone, que é a chave estável do demo
    const chave = p?.telefone ? normalizeTelefone(p.telefone) : ''
    if (!p || this.db.senhas[chave] !== senha) {
      if (
        !porEmail &&
        this.db.profiles.some(
          (x) => x.email && x.telefone && telefonesIguais(x.telefone, id),
        )
      ) {
        throw new Error(
          'Não encontramos essa conta pelo telefone. Se você já cadastrou um e-mail, entre com ele.',
        )
      }
      throw new Error(
        porEmail ? 'E-mail ou senha incorretos' : 'Telefone ou senha incorretos',
      )
    }
    this.iniciarSessao(p.id)
  }

  async solicitarResetSenha(email: string) {
    // Sem servidor de e-mail no demo: o link seria impossível de
    // entregar, então a tela só confirma o envio como em produção.
    console.info('[demo] link de recuperação iria para', email)
  }

  async definirNovaSenha(senha: string) {
    await this.trocarSenha(senha)
  }

  async trocarSenha(senha: string) {
    const uid = localStorage.getItem(SESSION_KEY)
    const p = this.db.profiles.find((x) => x.id === uid)
    if (!p?.telefone) throw new Error('Entre na conta primeiro')
    this.db.senhas[normalizeTelefone(p.telefone)] = senha
    this.persist()
  }

  async trocarEmail(email: string) {
    const uid = localStorage.getItem(SESSION_KEY)
    const p = this.db.profiles.find((x) => x.id === uid)
    if (!p) throw new Error('Entre na conta primeiro')
    const novo = email.trim()
    if (
      novo &&
      this.db.profiles.some(
        (x) => x.id !== p.id && x.email?.toLowerCase() === novo.toLowerCase(),
      )
    ) {
      throw new Error('Esse e-mail já está em outra conta')
    }
    p.email = novo || null
    this.persist()
    // Idem: no demo não há link para clicar, então a troca já vale
    return 'trocado' as const
  }

  async signUpTelefone(
    telefone: string,
    email: string,
    senha: string,
    nome?: string,
  ) {
    const { existe, jaTemConta } = await this.telefoneNaLista(telefone)
    if (jaTemConta) {
      throw new Error('Este telefone já tem conta — use a aba Entrar')
    }
    if (!existe) {
      throw new Error(
        'Telefone não encontrado na lista de alunos. Fale com a organização!',
      )
    }
    const matches = this.membrosDaLista(telefone)
    const convite = this.db.convidados.find((c) =>
      telefonesIguais(c.telefone, telefone),
    )
    const profile: Profile = {
      id: uuid(),
      // Mesma ordem de handle_new_user (migração 027): a lista de
      // chamada manda; se ela não tem nome, vale o que a pessoa
      // digitou; convidado da festa não está na lista de chamada, mas o
      // nome veio na planilha de ingressos.
      nome:
        matches.find((m) => m.nome)?.nome ??
        (nome?.trim() || undefined) ??
        convite?.nome ??
        NOME_PADRAO,
      avatar_url: null,
      // Veterano sem turma entra sem vínculo (espelha handle_new_user,
      // que filtra `a.turma is not null`)
      turmas: matches
        .filter((m): m is typeof m & { turma: string } => m.turma !== null)
        .map((m) => ({ turma: m.turma, papel_danca: m.papel_danca })),
      turmas_ensino: [],
      papel_principal: null,
      cargos: [],
      telefone: telefone.trim(),
      email: email.trim() || null,
      // Quem passa pela tela de cadastro já aceitou: o botão nem
      // destrava sem a marcação.
      termos_aceitos_em: new Date().toISOString(),
      criado_em: new Date().toISOString(),
    }
    this.db.profiles.push(profile)
    this.db.roles[profile.id] = 'aluno'
    this.db.senhas[normalizeTelefone(telefone)] = senha

    // Convites viram participação e saem da espera (espelha o trecho
    // acrescentado a handle_new_user na migração 010). Mesma folga de
    // `telefonesIguais` — sem ela, um convite que só batia pelos 8
    // dígitos entraria na conta mas nunca sairia da fila de convidados.
    for (const convite of this.db.convidados.filter((c) =>
      telefonesIguais(c.telefone, telefone),
    )) {
      this.db.members.push({
        challenge_id: convite.challenge_id,
        user_id: profile.id,
        entrou_em: new Date().toISOString(),
      })
    }
    this.db.convidados = this.db.convidados.filter(
      (c) => !telefonesIguais(c.telefone, telefone),
    )

    this.persist()
    this.iniciarSessao(profile.id)
    // Sem servidor de e-mail aqui, confirmar seria pedir um clique num
    // link que não existe. O demo entra direto — de propósito.
    return 'entrou' as const
  }

  async reenviarConfirmacao(email: string) {
    console.info('[demo] e-mail de confirmação iria para', email)
  }

  async aceitarTermos() {
    const p = this.db.profiles.find((x) => x.id === this.uid())
    if (p && !p.termos_aceitos_em) {
      p.termos_aceitos_em = new Date().toISOString()
      this.persist()
    }
  }

  async demoSignUpOrganizador(nome: string, telefone: string, senha: string) {
    const matches = this.membrosDaLista(telefone)
    const profile: Profile = {
      id: uuid(),
      nome: nome.trim() || matches[0]?.nome || 'Organizador(a)',
      avatar_url: null,
      // Veterano sem turma entra sem vínculo (espelha handle_new_user,
      // que filtra `a.turma is not null`)
      turmas: matches
        .filter((m): m is typeof m & { turma: string } => m.turma !== null)
        .map((m) => ({ turma: m.turma, papel_danca: m.papel_danca })),
      turmas_ensino: [],
      papel_principal: null,
      cargos: [],
      telefone: telefone.trim() || null,
      email: null,
      criado_em: new Date().toISOString(),
    }
    this.db.profiles.push(profile)
    this.db.roles[profile.id] = 'organizador'
    if (telefone.trim()) {
      this.db.senhas[normalizeTelefone(telefone)] = senha
    }
    this.persist()
    this.iniciarSessao(profile.id)
  }

  async signOut() {
    localStorage.removeItem(SESSION_KEY)
    this.authListeners.forEach((cb) => cb(null))
  }

  // ---- Perfil ----

  async getProfile(id: string) {
    const p = this.db.profiles.find((x) => x.id === id)
    if (!p) return null
    // Cópia, não o objeto do banco. As escritas do demo alteram o
    // registro no lugar; devolvendo a mesma referência, um setState com
    // ela é ignorado pelo React e a tela fica mostrando o dado velho —
    // era o que fazia o nome salvar sem o título do perfil mudar. Em
    // produção cada busca já traz um objeto novo.
    //
    // Só o dono vê o próprio telefone e e-mail — espelha a mesma regra
    // do supabaseApi. Chamado tanto para a própria sessão (AuthContext)
    // quanto para qualquer /perfil/:id.
    const ehEuMesmo = id === this.uid()
    return {
      ...p,
      telefone: ehEuMesmo ? p.telefone : null,
      email: ehEuMesmo ? p.email : null,
      termos_aceitos_em: ehEuMesmo ? p.termos_aceitos_em : null,
    }
  }

  async getMyRole(): Promise<Papel> {
    return this.db.roles[this.uid()] ?? 'aluno'
  }

  async updateProfile(patch: { nome?: string; avatarBlob?: Blob }) {
    const p = this.db.profiles.find((x) => x.id === this.uid())
    if (!p) throw new Error('Perfil não encontrado')
    if (patch.nome !== undefined) p.nome = patch.nome
    if (patch.avatarBlob) p.avatar_url = await blobToDataURL(patch.avatarBlob)
    this.persist()
    this.notifyFeed()
  }

  // ---- Feed / check-ins ----

  async getFeed(opcoes?: {
    limite?: number
    antesDe?: string
  }): Promise<FeedItem[]> {
    return [...this.db.checkins]
      .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
      .filter((c) => !opcoes?.antesDe || c.criado_em < opcoes.antesDe)
      .slice(0, opcoes?.limite ?? PAGINA_FEED)
      .map((c) => this.toFeedItem(c))
  }

  async getCheckin(id: string): Promise<FeedItem | null> {
    const c = this.db.checkins.find((x) => x.id === id)
    return c ? this.toFeedItem(c) : null
  }

  async favoritosCompletosDe(userId: string): Promise<FeedItem[]> {
    return this.db.checkins
      .filter((c) => c.user_id === userId && c.favorito)
      .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
      .map((c) => this.toFeedItem(c))
  }

  private toFeedItem(c: CheckinRow): FeedItem {
    const autor = this.db.profiles.find((p) => p.id === c.user_id)
    return {
      ...c,
      favorito: Boolean(c.favorito),
      autor: {
        nome: autor?.nome ?? 'Alguém',
        avatar_url: autor?.avatar_url ?? null,
        turma: autor ? turmaLabel(autor.turmas) : null,
        turmas: (autor?.turmas ?? []).map((t) => t.turma),
        cargos: autor?.cargos ?? [],
      },
      reacoes: this.db.reactions
        .filter((r) => r.checkin_id === c.id)
        .map((r) => ({ tipo: r.tipo, user_id: r.user_id })),
      comentarios: this.db.comments.filter((x) => x.checkin_id === c.id).length,
    }
  }

  subscribeFeed(cb: () => void) {
    this.feedListeners.add(cb)
    return () => this.feedListeners.delete(cb)
  }

  async createCheckin(
    foto: Blob,
    legenda: string,
    coords?: Coordenada | null,
  ) {
    // Mesma trava do trigger em produção (migração 007)
    const estado = limiteCheckin(
      this.db.checkins
        .filter((c) => c.user_id === this.uid())
        .map((c) => new Date(c.criado_em)),
    )
    if (!estado.pode) {
      throw new Error(
        estado.motivo === 'intervalo'
          ? 'Espere alguns minutos entre uma foto e outra 😉'
          : `Você já postou ${LIMITE_POR_JANELA} check-ins nas últimas horas. Curte a festa que depois dá pra postar mais! 💃`,
      )
    }
    const row: CheckinRow = {
      id: uuid(),
      user_id: this.uid(),
      foto_url: await blobToDataURL(foto),
      legenda: legenda.trim() || null,
      criado_em: new Date().toISOString(),
      // Mesmo veredito que a função registrar_checkin faz no servidor:
      // guarda em quais desafios valeu, nunca a coordenada. Não olha
      // participação de propósito — o veredito é sobre o lugar, e é o
      // que faz o ponto aparecer para quem entra depois (migração 014).
      locais: coords
        ? this.db.challenges
            .filter(
              (c) =>
                c.local && distanciaMetros(coords, c.local) <= c.local.raio_m,
            )
            .map((c) => c.id)
        : [],
    }
    this.db.checkins.push(row)
    // No dia do nivelamento, a foto põe na fila (gatilho da migração 053)
    await this.nivelamento((n) => n.aoFazerCheckin())
    this.persist()
    this.notifyFeed()
  }

  async editarLegenda(checkinId: string, legenda: string) {
    // Mesmas travas da função editar_legenda (migração 032)
    const c = this.db.checkins.find((x) => x.id === checkinId)
    if (!c) throw new Error('Check-in não encontrado')
    if (c.user_id !== this.uid()) {
      throw new Error('Você só pode editar os seus próprios check-ins')
    }
    const nova = legenda.trim()
    if (nova.length > 200) {
      throw new Error('A legenda pode ter no máximo 200 caracteres')
    }
    c.legenda = nova || null
    this.persist()
    this.notifyFeed()
  }

  async deleteCheckin(id: string) {
    this.db.checkins = this.db.checkins.filter((c) => c.id !== id)
    this.db.reactions = this.db.reactions.filter((r) => r.checkin_id !== id)
    this.db.comments = this.db.comments.filter((c) => c.checkin_id !== id)
    this.db.reports = this.db.reports.filter((r) => r.checkin_id !== id)
    this.persist()
    this.notifyFeed()
  }

  async toggleReaction(checkinId: string, tipo: string) {
    const uid = this.uid()
    const existing = this.db.reactions.find(
      (r) => r.checkin_id === checkinId && r.user_id === uid,
    )
    const agora = new Date().toISOString()
    if (existing && existing.tipo === tipo) {
      this.db.reactions = this.db.reactions.filter((r) => r !== existing)
    } else if (existing) {
      existing.tipo = tipo
      existing.criado_em = agora
    } else {
      this.db.reactions.push({
        checkin_id: checkinId,
        user_id: uid,
        tipo,
        criado_em: agora,
      })
    }
    this.persist()
    this.notifyFeed()
  }

  async getComments(checkinId: string): Promise<Comment[]> {
    return this.db.comments
      .filter((c) => c.checkin_id === checkinId)
      .sort((a, b) => a.criado_em.localeCompare(b.criado_em))
      .map((c) => {
        const autor = this.db.profiles.find((p) => p.id === c.user_id)
        return {
          ...c,
          autor: {
            nome: autor?.nome ?? 'Alguém',
            avatar_url: autor?.avatar_url ?? null,
          },
        }
      })
  }

  async addComment(checkinId: string, texto: string) {
    this.db.comments.push({
      id: uuid(),
      checkin_id: checkinId,
      user_id: this.uid(),
      texto: texto.trim(),
      criado_em: new Date().toISOString(),
    })
    this.persist()
    this.notifyFeed()
  }

  async deleteComment(id: string) {
    this.db.comments = this.db.comments.filter((c) => c.id !== id)
    this.persist()
    this.notifyFeed()
  }

  async reportCheckin(checkinId: string, motivo: string) {
    this.db.reports.push({
      id: uuid(),
      checkin_id: checkinId,
      user_id: this.uid(),
      motivo: motivo.trim() || null,
      criado_em: new Date().toISOString(),
      resolvido: false,
    })
    this.persist()
  }

  async registrarEventoDivulgacao(divulgacao: string, evento: TipoEventoDivulgacao) {
    this.db.divulgacaoEventos.push({
      divulgacao,
      user_id: this.uid(),
      evento,
      criado_em: new Date().toISOString(),
    })
    this.persist()
  }

  async checkinsDe(userId: string) {
    return this.db.checkins
      .filter((c) => c.user_id === userId)
      .map((c) => ({
        criado_em: c.criado_em,
        locais: c.locais ?? [],
        presencaAnulada: c.presenca_anulada === true,
      }))
  }

  async checkinsComReacoes(
    userId: string,
    desdeISO: string,
  ): Promise<CheckinComReacoes[]> {
    return this.db.checkins
      .filter((c) => c.user_id === userId && c.criado_em >= desdeISO)
      .map((c) => ({
        id: c.id,
        foto_url: c.foto_url,
        legenda: c.legenda,
        criado_em: c.criado_em,
        reacoes: this.db.reactions.filter((r) => r.checkin_id === c.id).length,
        locais: c.locais ?? [],
        presencaAnulada: c.presenca_anulada === true,
      }))
      .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
  }

  async setFavorito(checkinId: string, favorito: boolean) {
    const c = this.db.checkins.find((x) => x.id === checkinId)
    if (!c) throw new Error('Check-in não encontrado')
    if (c.user_id !== this.uid()) {
      throw new Error('Você só pode favoritar os seus próprios check-ins')
    }
    if (favorito) {
      // O teto é por semestre: conta só as fotos do mesmo período da
      // que está sendo guardada (ver `periodoDe`, migração 051)
      const encerramentos = this.db.semestres ?? []
      const periodo = periodoDe(c.criado_em, encerramentos)
      const total = this.db.checkins.filter(
        (x) =>
          x.user_id === c.user_id &&
          x.favorito &&
          x.id !== checkinId &&
          periodoDe(x.criado_em, encerramentos) === periodo,
      ).length
      if (total >= LIMITE_FAVORITOS) {
        throw new Error(
          `Você já guardou ${LIMITE_FAVORITOS} fotos deste semestre. Desmarque uma dele para guardar outra.`,
        )
      }
    }
    c.favorito = favorito
    this.persist()
    this.notifyFeed()
  }

  async favoritosDe(userId: string): Promise<CheckinFavorito[]> {
    // A galeria só mostra miniaturas; reações e comentários vêm da
    // publicação inteira quando alguém toca (ver getCheckin).
    return this.db.checkins
      .filter((c) => c.user_id === userId && c.favorito)
      .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
      .map((c) => ({
        id: c.id,
        foto_url: c.foto_url,
        legenda: c.legenda,
        criado_em: c.criado_em,
      }))
  }

  // ---- Desafios ----

  private toChallenge(c: ChallengeRow): Challenge {
    const uid = localStorage.getItem(SESSION_KEY)
    return {
      ...c,
      entrada_restrita: Boolean(c.entrada_restrita),
      // Banco demo gravado antes das modalidades existirem: só presença,
      // que é como o desafio funcionava.
      modalidades: c.modalidades?.length ? c.modalidades : ['checkin'],
      forrodex: c.forrodex === true,
      ranking_oculto: c.ranking_oculto === true,
      ingresso: c.ingresso ?? null,
      // Derivada de `ingresso` em `desafiosComNoites`
      noites_extras: [],
      participantes: this.db.members.filter((m) => m.challenge_id === c.id)
        .length,
      sou_membro: this.db.members.some(
        (m) => m.challenge_id === c.id && m.user_id === uid,
      ),
    }
  }

  /** Todos os desafios já com as noites extras espalhadas (como na produção). */
  private desafiosComNoites(): Challenge[] {
    return aplicarNoitesExtras(
      this.db.challenges.map((c) => {
        const d = this.toChallenge(c)
        // Desafio salvo no aparelho antes da opção `evolui`: evoluía
        return d.ingresso ? { ...d, ingresso: { ...d.ingresso, evolui: d.ingresso.evolui !== false } } : d
      }),
    )
  }

  async listChallenges(): Promise<Challenge[]> {
    return this.desafiosComNoites().sort((a, b) =>
      b.data_inicio.localeCompare(a.data_inicio),
    )
  }

  async getChallenge(id: string) {
    return this.desafiosComNoites().find((x) => x.id === id) ?? null
  }

  async saveChallenge(data: ChallengeInput): Promise<string> {
    let id = data.id ?? ''
    if (data.id) {
      const c = this.db.challenges.find((x) => x.id === data.id)
      if (!c) throw new Error('Desafio não encontrado')
      Object.assign(c, {
        titulo: data.titulo,
        descricao: data.descricao || null,
        data_inicio: data.data_inicio,
        data_fim: data.data_fim,
        janelas: data.janelas,
        entrada_restrita: data.entrada_restrita,
        modalidades: data.modalidades,
        ingresso: data.ingresso,
        // Espelha o trigger marca_local_desde (migração 009): o marco
        // nasce quando a trava é ligada e é preservado depois.
        local: data.local && {
          ...data.local,
          desde: c.local?.desde ?? new Date().toISOString(),
        },
      })
    } else {
      id = uuid()
      this.db.challenges.push({
        id,
        titulo: data.titulo,
        descricao: data.descricao || null,
        data_inicio: data.data_inicio,
        data_fim: data.data_fim,
        janelas: data.janelas,
        entrada_restrita: data.entrada_restrita,
        modalidades: data.modalidades,
        ingresso: data.ingresso,
        local: data.local && {
          ...data.local,
          desde: new Date().toISOString(),
        },
        criado_por: this.uid(),
      })
    }
    this.persist()
    return id
  }

  async deleteChallenge(id: string) {
    this.db.challenges = this.db.challenges.filter((c) => c.id !== id)
    this.db.members = this.db.members.filter((m) => m.challenge_id !== id)
    this.persist()
  }

  async desafioComForrodex(excetoId?: string) {
    const c = this.db.challenges.find((x) => x.forrodex && x.id !== excetoId)
    return c ? { id: c.id, titulo: c.titulo } : null
  }

  async definirForrodex(challengeId: string, ligado: boolean) {
    if (ligado) {
      const outro = await this.desafioComForrodex(challengeId)
      if (outro) throw new Error(mensagemForrodexOcupada(outro.titulo))
    }
    const c = this.db.challenges.find((x) => x.id === challengeId)
    if (!c) throw new Error('Desafio não encontrado')
    c.forrodex = ligado
    this.persist()
  }

  async definirRankingOculto(challengeId: string, oculto: boolean) {
    const c = this.db.challenges.find((x) => x.id === challengeId)
    if (!c) throw new Error('Desafio não encontrado')
    c.ranking_oculto = oculto
    this.persist()
  }

  async recorteForrodex(): Promise<RecorteForrodex | null> {
    const c = this.db.challenges.find((x) => x.forrodex)
    if (!c) return null
    return {
      challenge_id: c.id,
      data_inicio: c.data_inicio,
      data_fim: c.data_fim,
    }
  }

  private exigeConvite(id: string) {
    const c = this.db.challenges.find((x) => x.id === id)
    if (c?.entrada_restrita && this.db.roles[this.uid()] !== 'organizador') {
      throw new Error(
        'Este desafio é só para quem a organização adicionar (evento restrito)',
      )
    }
  }

  async joinChallenge(id: string) {
    const uid = this.uid()
    this.exigeConvite(id)
    if (
      !this.db.members.some((m) => m.challenge_id === id && m.user_id === uid)
    ) {
      this.db.members.push({
        challenge_id: id,
        user_id: uid,
        entrou_em: new Date().toISOString(),
      })
      this.persist()
    }
  }

  async leaveChallenge(id: string) {
    const uid = this.uid()
    this.exigeConvite(id)
    this.db.members = this.db.members.filter(
      (m) => !(m.challenge_id === id && m.user_id === uid),
    )
    this.persist()
  }

  async addMembroDesafio(challengeId: string, userId: string) {
    if (
      !this.db.members.some(
        (m) => m.challenge_id === challengeId && m.user_id === userId,
      )
    ) {
      this.db.members.push({
        challenge_id: challengeId,
        user_id: userId,
        entrou_em: new Date().toISOString(),
      })
      this.persist()
    }
  }

  async removeMembroDesafio(challengeId: string, userId: string) {
    this.db.members = this.db.members.filter(
      (m) => !(m.challenge_id === challengeId && m.user_id === userId),
    )
    this.persist()
  }

  async listConvidados(challengeId: string) {
    return this.db.convidados
      .filter((c) => c.challenge_id === challengeId)
      .map(({ telefone, telefone_exibicao, nome }) => ({
        telefone,
        telefone_exibicao,
        nome,
      }))
      .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? ''))
  }

  async removeConvidado(challengeId: string, telefone: string) {
    const alvo = chaveDoConvite(telefone)
    this.db.convidados = this.db.convidados.filter(
      (c) => !(c.challenge_id === challengeId && c.telefone === alvo),
    )
    this.persist()
  }

  async importarConvidados(
    challengeId: string,
    linhas: { nome: string; telefone: string }[],
  ) {
    let adicionados = 0
    let pendentes = 0
    let jaEstavam = 0
    for (const linha of linhas) {
      const perfil = this.db.profiles.find(
        (p) => p.telefone && telefonesIguais(p.telefone, linha.telefone),
      )
      if (!perfil) {
        const tel = chaveDoConvite(linha.telefone)
        const existente = this.db.convidados.find(
          (c) => c.challenge_id === challengeId && c.telefone === tel,
        )
        if (existente) existente.nome = linha.nome || existente.nome
        else
          this.db.convidados.push({
            challenge_id: challengeId,
            telefone: tel,
            telefone_exibicao: linha.telefone,
            nome: linha.nome || null,
          })
        pendentes++
      } else if (
        this.db.members.some(
          (m) => m.challenge_id === challengeId && m.user_id === perfil.id,
        )
      ) {
        jaEstavam++
      } else {
        this.db.members.push({
          challenge_id: challengeId,
          user_id: perfil.id,
          entrou_em: new Date().toISOString(),
        })
        adicionados++
      }
    }
    this.persist()
    return { adicionados, pendentes, jaEstavam }
  }

  /** Noites em que `uid` valeu no desafio (espelha `janelasValidasPorMembro`). */
  private noitesValidas(challenge: Challenge, uid: string): Set<string> {
    // Aula cancelada = sem janela naquele dia, ninguém pontua. Espaço
    // aberto mais cedo é o oposto: a janela adianta naquele dia.
    const suspensos = diasSuspensos(this.db.feriados)
    const aberturas = mapaAberturas(this.db.aberturas ?? [])
    return janelasNoDesafio(
      this.db.checkins
        .filter(
          (c) =>
            c.user_id === uid &&
            // Revisão da organização vence tudo (mig. 026)
            c.presenca_anulada !== true &&
            // Com trava de local, valem só os que têm veredito —
            // menos os anteriores à trava, que continuam valendo
            (!challenge.local ||
              (challenge.local.desde !== null &&
                c.criado_em < challenge.local.desde) ||
              (c.locais ?? []).includes(challenge.id)),
        )
        .map((c) => new Date(c.criado_em)),
      challenge,
      suspensos,
      aberturas,
    )
  }

  async parceirosNoDesafio(
    challengeId: string,
    userId: string,
  ): Promise<ParceiroDanca[]> {
    const c = this.db.challenges.find((x) => x.id === challengeId)
    if (!c) return []
    const validas = this.noitesValidas(
      (await this.getChallenge(challengeId)) ?? this.toChallenge(c),
      userId,
    )
    // Mesmo filtro das Parcerias: só noite que valeu. O nome e a foto
    // vêm de `parceirosDe`, que já agrupa por pessoa.
    const duplas = (this.db.duplas ?? []).filter(
      (d) =>
        d.confirmada &&
        d.de_user === userId &&
        d.data >= c.data_inicio &&
        d.data <= c.data_fim &&
        validas.has(d.data),
    )
    return (await this.parceirosDe(userId, c.data_inicio, c.data_fim))
      .map((p) => ({
        ...p,
        noites: new Set(
          duplas.filter((d) => d.para_user === p.user_id).map((d) => d.data),
        ).size,
      }))
      .filter((p) => p.noites > 0)
      .sort((a, b) => b.noites - a.noites || a.nome.localeCompare(b.nome))
  }

  async getRanking(
    challenge: Challenge,
    modalidade: Modalidade = 'checkin',
  ): Promise<RankingEntry[]> {
    const memberIds = this.db.members
      .filter((m) => m.challenge_id === challenge.id)
      .map((m) => m.user_id)
    return memberIds
      .map((uid) => {
        const p = this.db.profiles.find((x) => x.id === uid)
        // As noites que valeram para esta pessoa neste desafio — base
        // das duas modalidades (espelha `janelasValidasPorMembro`).
        // A noite extra vale em dobro só no ranking (ver `datasEmDobro`)
        const { presenca, parcerias } = this.pontosDe(challenge, uid, datasEmDobro(challenge))
        const pontos = modalidade === 'duplas' ? parcerias : presenca
        return {
          user_id: uid,
          nome: p?.nome ?? 'Alguém',
          avatar_url: p?.avatar_url ?? null,
          turma: p ? turmaLabel(p.turmas) : null,
          pontos,
        }
      })
      .sort((a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome))
  }

  /** Presença e Parcerias de alguém num desafio: a base do ranking. */
  private pontosDe(
    challenge: Challenge,
    uid: string,
    emDobro: ReadonlySet<string> = new Set(),
  ): { presenca: number; parcerias: number } {
    // As noites que valeram para esta pessoa neste desafio — base
    // das duas modalidades (espelha `janelasValidasPorMembro`).
    const janelas = this.noitesValidas(challenge, uid)
    // Parcerias: carta por parceiro, valendo pelo nível — mesma
    // regra da produção (ver `pontosDeParcerias`)
    const parcerias =
      pontosDeParcerias(
        (this.db.duplas ?? []).filter(
          (d) =>
            d.confirmada &&
            d.de_user === uid &&
            d.data >= challenge.data_inicio &&
            d.data <= challenge.data_fim,
        ),
        new Map([[uid, janelas]]),
        emDobro,
      ).get(uid) ?? 0
    return { presenca: pontosDePresenca(janelas, emDobro), parcerias }
  }

  async pontosNoDesafioDe(challenge: Challenge, userId: string) {
    return this.pontosDe(challenge, userId)
  }

  // ---- Desafio de ingresso (mig. 043) ----

  async gerarSegredoIngresso(desafioId: string): Promise<string> {
    return `demo-${desafioId}`
  }

  async statusSincronizacao(): Promise<StatusSincronizacao | null> {
    return null
  }

  async confirmarRemocoesIngresso(): Promise<number> {
    return 0
  }

  /**
   * A regra de presença de `ingressos_do_perfil` e `presencas_do_clube`
   * (migração 043): a correção vence; sem ela, um check-in não anulado
   * no horário da festa. `primeiro` é o primeiro check-in que valeu.
   */
  private presencaNaFesta(
    desafioId: string,
    cfg: IngressoConfig,
    userId: string,
  ): { abre: number; esteve: boolean; primeiro: string | undefined } {
    const abre = new Date(`${cfg.evento_data}T${cfg.evento_inicio}:00`)
    const fecha = new Date(`${cfg.evento_data}T${cfg.evento_fim}:00`)
    if (cfg.evento_fim < cfg.evento_inicio) fecha.setDate(fecha.getDate() + 1)
    const primeiro = this.db.checkins
      .filter((k) => k.user_id === userId && k.presenca_anulada !== true)
      .map((k) => k.criado_em)
      .filter((t) => {
        const ms = new Date(t).getTime()
        return ms >= abre.getTime() && ms <= fecha.getTime()
      })
      .sort()[0]
    const correcao = (this.db.presencasIngresso ?? []).find(
      (p) => p.challenge_id === desafioId && p.user_id === userId,
    )?.esteve
    // Distintivo que não evolui (workshop, migração 047): nunca há presença.
    // `evolui` ausente = desafio salvo antes dessa opção, que evoluía.
    if (cfg.evolui === false) return { abre: abre.getTime(), esteve: false, primeiro: undefined }
    return { abre: abre.getTime(), esteve: correcao ?? primeiro !== undefined, primeiro }
  }

  /** Espelha `ingressos_do_perfil` (migração 043), no fuso local do demo. */
  async ingressosDoPerfil(userId: string): Promise<IngressoPerfil[]> {
    const linhas: Array<{ abre: number; item: IngressoPerfil }> = []
    for (const c of this.db.challenges) {
      const cfg = c.ingresso
      const membro = this.db.members.find(
        (m) => m.challenge_id === c.id && m.user_id === userId,
      )
      if (!cfg || !membro) continue
      const { abre, esteve, primeiro } = this.presencaNaFesta(c.id, cfg, userId)
      const textos = textosPadraoIngresso(c.titulo)
      const texto = esteve ? cfg.presenca : cfg.garantido
      const padrao = esteve ? textos.presenca : textos.garantido
      linhas.push({
        abre,
        item: {
          desafio_id: c.id,
          titulo: c.titulo,
          estado: esteve ? 'presenca' : 'garantido',
          emoji: texto.emoji || padrao.emoji,
          titulo_distintivo: texto.titulo || padrao.titulo,
          // Presença corrigida à mão sem check-in cai na entrada no desafio
          desde: esteve ? (primeiro ?? membro.entrou_em) : membro.entrou_em,
          evento_data: cfg.evento_data,
        },
      })
    }
    return linhas.sort((a, b) => a.abre - b.abre).map((l) => l.item)
  }

  /** Espelha `presencas_do_clube` (migração 043). */
  async presencasDoClube(desafioId: string): Promise<Set<string> | null> {
    const cfg = this.db.challenges.find((c) => c.id === desafioId)?.ingresso
    if (!cfg) return new Set()
    return new Set(
      this.db.members
        .filter((m) => m.challenge_id === desafioId)
        .map((m) => m.user_id)
        .filter((uid) => this.presencaNaFesta(desafioId, cfg, uid).esteve),
    )
  }

  async marcarPresencaIngresso(
    desafioId: string,
    userId: string,
    esteve: boolean | null,
  ): Promise<void> {
    if (this.db.roles[this.uid()] !== 'organizador') {
      throw new Error('Só a organização corrige a presença')
    }
    const resto = (this.db.presencasIngresso ?? []).filter(
      (p) => !(p.challenge_id === desafioId && p.user_id === userId),
    )
    this.db.presencasIngresso =
      esteve === null
        ? resto
        : [...resto, { challenge_id: desafioId, user_id: userId, esteve }]
    this.persist()
  }

  async correcoesPresencaIngresso(desafioId: string): Promise<Map<string, boolean>> {
    return new Map(
      (this.db.presencasIngresso ?? [])
        .filter((p) => p.challenge_id === desafioId)
        .map((p) => [p.user_id, p.esteve]),
    )
  }

  async contarDesafios(userId: string) {
    return this.db.members.filter((m) => m.user_id === userId).length
  }

  // ---- Agenda ----

  async listEvents(): Promise<AgendaEvent[]> {
    return [...this.db.events]
  }

  async saveEvent(e: AgendaEventInput) {
    this.db.events.push({
      id: uuid(),
      titulo: e.titulo,
      descricao: e.descricao || null,
      turma: e.turma,
      dia_semana: e.dia_semana,
      data: e.data,
      hora: e.hora,
    })
    this.persist()
  }

  async deleteEvent(id: string) {
    this.db.events = this.db.events.filter((e) => e.id !== id)
    this.persist()
  }

  async listFeriados(): Promise<Feriado[]> {
    // Demo salvo antes da migração 037 não tem o campo: cancelava aula
    return this.db.feriados
      .map((f) => ({ ...f, cancela_aulas: f.cancela_aulas !== false }))
      .sort((a, b) => a.data.localeCompare(b.data))
  }

  async saveFeriado(f: FeriadoInput) {
    this.db.feriados.push({
      id: uuid(),
      data: f.data,
      motivo: f.motivo.trim() || null,
      turma: f.turma,
      suspende_desafios: f.suspende_desafios,
      cancela_aulas: f.cancela_aulas,
    })
    if (f.reposicao && f.turma) {
      this.db.events.push({
        id: uuid(),
        titulo: `Reposição · ${f.turma}`,
        descricao: f.motivo.trim() || null,
        turma: f.turma,
        dia_semana: null,
        data: f.reposicao.data,
        hora: f.reposicao.hora || null,
        reposicao_de: f.data,
      })
    }
    this.persist()
  }

  async deleteFeriado(id: string) {
    const f = this.db.feriados.find((x) => x.id === id)
    this.db.feriados = this.db.feriados.filter((x) => x.id !== id)
    if (f?.turma) {
      this.db.events = this.db.events.filter(
        (e) => !(e.turma === f.turma && e.reposicao_de === f.data),
      )
    }
    this.persist()
  }

  async listAberturas(): Promise<AberturaAntecipada[]> {
    return [...(this.db.aberturas ?? [])].sort((a, b) =>
      a.data.localeCompare(b.data),
    )
  }

  async saveAbertura(a: AberturaAntecipadaInput) {
    this.db.aberturas = [
      ...(this.db.aberturas ?? []),
      {
        id: uuid(),
        data: a.data,
        hora_abertura: a.hora_abertura,
        motivo: a.motivo.trim() || null,
      },
    ]
    this.persist()
  }

  async deleteAbertura(id: string) {
    this.db.aberturas = (this.db.aberturas ?? []).filter((a) => a.id !== id)
    this.persist()
  }

  // ---- Duplas de dança ----

  private fezCheckinEm(userId: string, data: string) {
    return this.db.checkins.some(
      (c) =>
        c.user_id === userId && diaDaNoite(new Date(c.criado_em)) === data,
    )
  }

  async presentesDaNoite(data: string): Promise<PresenteNoite[]> {
    this.uid()
    const chegada = new Map<string, string>()
    for (const c of this.db.checkins) {
      if (diaDaNoite(new Date(c.criado_em)) !== data) continue
      const antes = chegada.get(c.user_id)
      if (!antes || c.criado_em < antes) chegada.set(c.user_id, c.criado_em)
    }
    return [...chegada.entries()]
      .map(([id, chegou_em]) => {
        const p = this.db.profiles.find((x) => x.id === id)
        return {
          user_id: id,
          nome: p?.nome ?? 'Alguém',
          avatar_url: p?.avatar_url ?? null,
          turma: p ? turmaLabel(p.turmas) : null,
          cargos: p?.cargos ?? [],
          chegou_em,
        }
      })
      .sort((a, b) => b.chegou_em.localeCompare(a.chegou_em))
  }

  async parceirosPossiveis(data: string): Promise<ParceiroPossivel[]> {
    const uid = this.uid()
    // Sem check-in meu no dia, não existe candidato nenhum — mesma regra
    // que marcarDupla exige na hora de gravar, só que aqui na hora de
    // LISTAR. Sem isso, o botão de marcar dupla aparecia para quem nem
    // apareceu naquele dia: a marcação era recusada ao confirmar, mas só
    // depois de convidar para uma ação que nunca ia dar certo.
    if (!this.fezCheckinEm(uid, data)) return []
    const minhas = (this.db.duplas ?? []).filter(
      (d) => d.de_user === uid && d.data === data,
    )
    const ids = new Set(
      this.db.checkins
        .filter(
          (c) =>
            diaDaNoite(new Date(c.criado_em)) === data && c.user_id !== uid,
        )
        .map((c) => c.user_id),
    )
    return [...ids]
      .map((id) => {
        const p = this.db.profiles.find((x) => x.id === id)
        const marca = minhas.find((d) => d.para_user === id)
        return {
          user_id: id,
          nome: p?.nome ?? 'Alguém',
          avatar_url: p?.avatar_url ?? null,
          turma: p ? turmaLabel(p.turmas) : null,
          marcado: !!marca,
          confirmada: marca?.confirmada === true,
        }
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  }

  async marcarDupla(parceiroId: string, data: string) {
    const uid = this.uid()
    if (parceiroId === uid) throw new Error('Não dá para marcar você mesmo')
    // Espelha a checagem de co-presença da função marcar_dupla
    if (!this.fezCheckinEm(uid, data)) {
      throw new Error('Você não fez check-in nesse dia')
    }
    if (!this.fezCheckinEm(parceiroId, data)) {
      throw new Error('Essa pessoa não fez check-in nesse dia')
    }
    this.db.duplas = this.db.duplas ?? []
    if (
      !this.db.duplas.some(
        (d) => d.data === data && d.de_user === uid && d.para_user === parceiroId,
      )
    ) {
      this.db.duplas.push({
        id: uuid(),
        data,
        de_user: uid,
        para_user: parceiroId,
        confirmada: false,
        criado_em: new Date().toISOString(),
      })
    }
    // Os dois se marcaram: confirma sozinho
    const oOutroMarcou = this.db.duplas.some(
      (d) => d.data === data && d.de_user === parceiroId && d.para_user === uid,
    )
    if (oOutroMarcou) {
      for (const d of this.db.duplas) {
        const par =
          d.data === data &&
          ((d.de_user === uid && d.para_user === parceiroId) ||
            (d.de_user === parceiroId && d.para_user === uid))
        if (par) d.confirmada = true
      }
    }
    this.persist()
  }

  async desmarcarDupla(parceiroId: string, data: string) {
    const uid = this.uid()
    this.db.duplas = (this.db.duplas ?? []).filter(
      (d) =>
        !(
          d.data === data &&
          ((d.de_user === uid && d.para_user === parceiroId) ||
            (d.de_user === parceiroId && d.para_user === uid))
        ),
    )
    this.persist()
  }

  async parceirosDe(
    userId: string,
    desde?: string,
    ate?: string,
  ): Promise<ParceiroDanca[]> {
    // Mesmo corte de dia que o Supabase: `desde` é ISO datetime,
    // `d.data` é só "AAAA-MM-DD".
    const desdeData = desde?.slice(0, 10)
    const ateData = ate?.slice(0, 10)
    const porPessoa = new Map<string, { nome: string; avatar: string | null; dias: Set<string> }>()
    for (const d of this.db.duplas ?? []) {
      if (d.de_user !== userId || !d.confirmada) continue
      if (desdeData && d.data < desdeData) continue
      if (ateData && d.data > ateData) continue
      const p = this.db.profiles.find((x) => x.id === d.para_user)
      const atual = porPessoa.get(d.para_user) ?? {
        nome: p?.nome ?? 'Alguém',
        avatar: p?.avatar_url ?? null,
        dias: new Set<string>(),
      }
      atual.dias.add(d.data)
      porPessoa.set(d.para_user, atual)
    }
    return [...porPessoa.entries()]
      .map(([user_id, v]) => ({
        user_id,
        nome: v.nome,
        avatar_url: v.avatar,
        noites: v.dias.size,
        primeira: [...v.dias].sort()[0],
      }))
      .sort((a, b) => b.noites - a.noites || a.nome.localeCompare(b.nome))
  }

  // ---- Notificações ----

  async listNotificacoes(opcoes?: {
    limite?: number
    antesDe?: string
  }): Promise<Notificacao[]> {
    const uid = this.uid()
    const meus = new Set(
      this.db.checkins.filter((c) => c.user_id === uid).map((c) => c.id),
    )
    const perfil = (id: string) => {
      const p = this.db.profiles.find((x) => x.id === id)
      return {
        id,
        nome: p?.nome ?? 'Alguém',
        avatar_url: p?.avatar_url ?? null,
      }
    }

    const itens: Notificacao[] = [
      ...this.db.reactions
        .filter((r) => meus.has(r.checkin_id) && r.user_id !== uid)
        .map((r) => ({
          id: `reacao:${r.checkin_id}:${r.user_id}`,
          tipo: 'reacao' as const,
          // Reações antigas do demo não têm hora: usa a da foto
          criado_em:
            r.criado_em ??
            this.db.checkins.find((c) => c.id === r.checkin_id)?.criado_em ??
            new Date().toISOString(),
          autor: perfil(r.user_id),
          detalhe: r.tipo,
          checkin_id: r.checkin_id,
          foto_url:
            this.db.checkins.find((c) => c.id === r.checkin_id)?.foto_url ??
            null,
        })),
      ...this.db.comments
        .filter((c) => meus.has(c.checkin_id) && c.user_id !== uid)
        .map((c) => ({
          id: `comentario:${c.id}`,
          tipo: 'comentario' as const,
          criado_em: c.criado_em,
          autor: perfil(c.user_id),
          detalhe: c.texto,
          checkin_id: c.checkin_id,
          foto_url:
            this.db.checkins.find((x) => x.id === c.checkin_id)?.foto_url ??
            null,
        })),
      ...(this.db.duplas ?? [])
        .filter((d) => d.para_user === uid)
        .map((d) => ({
          id: `dupla:${d.id}`,
          tipo: 'dupla' as const,
          criado_em: d.criado_em,
          autor: perfil(d.de_user),
          detalhe: null,
          checkin_id: null,
          data: d.data,
          pendente: !d.confirmada,
        })),
      ...avisosDeConvite(await this.listNivelamentos(), toISODate(new Date())),
    ]
    // O demo monta a lista inteira de uma vez (é só filtrar arrays em
    // memória) — a paginação aqui é só recortar o resultado já pronto,
    // sem o malabarismo de fonte-por-fonte que o Supabase precisa.
    return paginaDeAvisos(itens, opcoes)
  }

  async contarNaoLidas(): Promise<number> {
    const desde = this.db.notificacoesVistas?.[this.uid()]
    const itens = await this.listNotificacoes()
    return itens.filter((n) => n.pendente || !desde || n.criado_em > desde)
      .length
  }

  async marcarNotificacoesVistas() {
    this.db.notificacoesVistas = this.db.notificacoesVistas ?? {}
    const antes = this.db.notificacoesVistas[this.uid()] ?? null
    this.db.notificacoesVistas[this.uid()] = new Date().toISOString()
    this.persist()
    return antes
  }

  async confirmacoesDe(datas: string[]): Promise<ConfirmacaoPresenca[]> {
    const alvo = new Set(datas)
    return (this.db.confirmacoes ?? [])
      .filter((c) => alvo.has(c.data))
      .map((c) => {
        const p = this.db.profiles.find((x) => x.id === c.user_id)
        return {
          evento_id: c.evento_id,
          data: c.data,
          user_id: c.user_id,
          nome: p?.nome ?? 'Alguém',
          avatar_url: p?.avatar_url ?? null,
        }
      })
  }

  async confirmarPresenca(eventoId: string, data: string, vai: boolean) {
    const uid = this.uid()
    this.db.confirmacoes = (this.db.confirmacoes ?? []).filter(
      (c) => !(c.user_id === uid && c.evento_id === eventoId && c.data === data),
    )
    if (vai) {
      this.db.confirmacoes.push({ user_id: uid, evento_id: eventoId, data })
    }
    this.persist()
  }

  // ---- Organizador ----

  async getAttendance(inicioISO: string, fimISO: string) {
    const rows: AttendanceRow[] = this.db.checkins
      .filter((c) => {
        const dia = toISODate(new Date(c.criado_em))
        return dia >= inicioISO && dia <= fimISO
      })
      .map((c) => {
        const p = this.db.profiles.find((x) => x.id === c.user_id)
        return {
          id: c.id,
          data: c.criado_em,
          nome: p?.nome ?? 'Alguém',
          turma: p ? (turmaLabel(p.turmas) ?? '') : '',
          foto_url: c.foto_url,
          locais: c.locais ?? [],
          presencaAnulada: c.presenca_anulada === true,
        }
      })
    return rows.sort((a, b) => b.data.localeCompare(a.data))
  }

  async anularPresenca(checkinId: string, anulada: boolean) {
    if (this.db.roles[this.uid()] !== 'organizador') {
      throw new Error('Só a organização pode revisar presenças')
    }
    const c = this.db.checkins.find((x) => x.id === checkinId)
    if (!c) throw new Error('Check-in não encontrado')
    c.presenca_anulada = anulada
    this.persist()
    this.notifyFeed()
  }

  async eventosDivulgacao(): Promise<EventoDivulgacao[]> {
    return [...this.db.divulgacaoEventos]
  }

  async listReports(): Promise<Report[]> {
    return this.db.reports
      .filter((r) => !r.resolvido)
      .map((r) => {
        const checkin = this.db.checkins.find((c) => c.id === r.checkin_id)
        const autor = checkin
          ? this.db.profiles.find((p) => p.id === checkin.user_id)
          : undefined
        const denunciante = this.db.profiles.find((p) => p.id === r.user_id)
        return {
          id: r.id,
          checkin_id: r.checkin_id,
          motivo: r.motivo,
          criado_em: r.criado_em,
          foto_url: checkin?.foto_url ?? null,
          autor_nome: autor?.nome ?? null,
          denunciante_nome: denunciante?.nome ?? null,
        }
      })
  }

  async resolveReport(id: string, removerPost: boolean) {
    const report = this.db.reports.find((r) => r.id === id)
    if (!report) return
    if (removerPost) {
      await this.deleteCheckin(report.checkin_id)
    } else {
      report.resolvido = true
      this.persist()
    }
  }

  async listAlunosCadastrados(): Promise<AlunoCadastrado[]> {
    return [...this.db.alunos].sort(
      (a, b) =>
        (a.nome ?? '').localeCompare(b.nome ?? '') ||
        (a.turma ?? '').localeCompare(b.turma ?? ''),
    )
  }

  async saveAlunoCadastrado(a: {
    nome: string
    telefone: string
    turma: string
    papel_danca: PapelDanca | null
  }) {
    this.db.alunos.push({
      id: uuid(),
      nome: a.nome.trim() || null,
      telefone: a.telefone.trim(),
      turma: a.turma,
      papel_danca: a.papel_danca,
    })
    this.persist()
  }

  async deleteAlunoCadastrado(id: string) {
    this.db.alunos = this.db.alunos.filter((a) => a.id !== id)
    this.persist()
  }

  async matricularAlunos(plano: PessoaMatricula[]) {
    const comConta = plano.filter((p) => p.userId)
    const semConta = plano.filter((p) => !p.userId)

    // Quem tem conta: a planilha do semestre substitui as turmas do perfil
    for (const p of comConta) {
      const perfil = this.db.profiles.find((x) => x.id === p.userId)
      if (!perfil) continue
      perfil.turmas = p.turmasNovas
        .filter((t) => t.turma)
        .map((t) => ({ turma: t.turma!, papel_danca: t.papel_danca }))
    }

    // Quem não tem: a linha da chamada é que muda
    const idsVelhos = new Set(
      semConta.flatMap((p) => p.linhasChamada.map((l) => l.id)),
    )
    this.db.alunos = this.db.alunos.filter((a) => !idsVelhos.has(a.id))
    for (const p of semConta) {
      for (const t of p.turmasNovas) {
        this.db.alunos.push({
          id: uuid(),
          nome: p.nome,
          telefone: p.telefone.trim(),
          turma: t.turma,
          papel_danca: t.papel_danca,
        })
      }
    }

    this.persist()
    return { perfis: comConta.length, chamada: semConta.length }
  }

  async limparChamadaComConta() {
    const antes = this.db.alunos.length
    this.db.alunos = this.db.alunos.filter(
      (a) =>
        !this.db.profiles.some(
          (p) => p.telefone && telefonesIguais(a.telefone, p.telefone),
        ),
    )
    this.persist()
    return antes - this.db.alunos.length
  }

  async semestreEncerrado() {
    return this.db.profiles.every((p) => p.turmas.length === 0)
  }

  async encerrarSemestre() {
    // Espelha guardar_niveis_do_semestre (migração 040): o maior nível de
    // cada um nas turmas que acabam; quem já estava sem turma volta a Iniciante.
    const acesso: Record<string, NivelTrilha> = {}
    for (const p of this.db.profiles) {
      const niveis = p.turmas.flatMap((v) => this.db.turmas.find((t) => t.nome === v.turma)?.nivel ?? [])
      if (niveis.includes('avancado')) acesso[p.id] = 'avancado'
      else if (niveis.includes('intermediario')) acesso[p.id] = 'intermediario'
    }
    this.db.trilhaAcesso = acesso
    // Caça aos professores (migração 041): congela antes de zerar as
    // turmas, porque o papel de quem tem turma vem dela. Grava direto,
    // sem a checagem de organizador: o encerramento do demo não tem.
    this.gravarCaca(await cacaParaCongelar(this))
    // Formaturas (migração 049), também antes de zerar: cada matrícula
    // vira o distintivo de formando. Mesma trava do real contra duplicar
    // numa nova tentativa do mesmo semestre.
    const inicio = await this.inicioSemestreAtual()
    const formaturas = this.db.formaturas ?? []
    if (!formaturas.some((f) => f.inicio === inicio)) {
      const fim = new Date().toISOString()
      this.db.formaturas = [
        ...formaturas,
        ...this.db.profiles.flatMap((p) =>
          p.turmas.map((m) => ({
            user_id: p.id,
            turma: m.turma,
            papel_danca: m.papel_danca,
            inicio,
            fim,
          })),
        ),
      ]
    }
    // Equipe do semestre (migração 050): foto dos cargos, DJ inclusive.
    // Só premia — os cargos continuam, a troca de equipe é à mão.
    // Sem matrícula nenhuma o semestre já foi encerrado: os cargos
    // sobrevivem ao encerramento, e um segundo clique premiaria a equipe
    // num semestre que ela ainda não serviu (igual à 050).
    const equipe = this.db.equipeSemestres ?? []
    const haSemestre = this.db.profiles.some((p) => p.turmas.length > 0)
    if (haSemestre && !equipe.some((c) => c.inicio === inicio)) {
      const fim = new Date().toISOString()
      this.db.equipeSemestres = [
        ...equipe,
        ...this.db.profiles.flatMap((p) =>
          (p.cargos ?? []).map((cargo) => ({ user_id: p.id, cargo, inicio, fim })),
        ),
      ]
    }
    const afetados = this.db.profiles.filter(
      (p) => p.turmas.length > 0 || p.turmas_ensino.length > 0,
    )
    for (const p of afetados) {
      p.turmas = []
      // Quem dá aula também é zerado: a equipe tem rotatividade alta
      // entre semestres, e um vínculo que sobrevive sozinho deixaria
      // ex-professor vendo o feed da turma de quem assumiu.
      p.turmas_ensino = []
    }
    // Ranking escondido para a cerimônia volta a aparecer (ver o real)
    for (const c of this.db.challenges) c.ranking_oculto = false
    this.db.semestres = [...(this.db.semestres ?? []), new Date().toISOString()]
    this.persist()
    return afetados.length
  }

  async inicioSemestreAtual(): Promise<string | null> {
    const lista = this.db.semestres ?? []
    return lista.length > 0 ? lista[lista.length - 1] : null
  }

  async encerramentosDeSemestre(): Promise<string[]> {
    return [...(this.db.semestres ?? [])]
  }

  async listProfiles(): Promise<Profile[]> {
    return [...this.db.profiles].sort((a, b) => a.nome.localeCompare(b.nome))
  }

  async listPerfisPublicos(): Promise<PerfilPublico[]> {
    return [...this.db.profiles]
      .sort((a, b) => a.nome.localeCompare(b.nome))
      .map(({ telefone: _ignorado, ...publico }) => publico)
  }

  async addTurmaAluno(userId: string, turma: string, papel: PapelDanca | null) {
    const p = this.db.profiles.find((x) => x.id === userId)
    if (!p) throw new Error('Aluno não encontrado')
    p.turmas = [
      ...p.turmas.filter((m) => m.turma !== turma),
      { turma, papel_danca: papel },
    ]
    this.persist()
    this.notifyFeed()
  }

  async removeTurmaAluno(userId: string, turma: string) {
    const p = this.db.profiles.find((x) => x.id === userId)
    if (!p) throw new Error('Aluno não encontrado')
    p.turmas = p.turmas.filter((m) => m.turma !== turma)
    this.persist()
    this.notifyFeed()
  }

  async addTurmaEnsino(userId: string, turma: string) {
    const p = this.db.profiles.find((x) => x.id === userId)
    if (!p) throw new Error('Aluno não encontrado')
    if (!p.turmas_ensino.includes(turma)) {
      p.turmas_ensino = [...p.turmas_ensino, turma]
    }
    this.persist()
    this.notifyFeed()
  }

  // ---- Caça aos professores (migração 041) ----

  async definirPapelPrincipal(userId: string, papel: PapelDanca | null) {
    const eu = this.uid()
    if (userId !== eu && this.db.roles[eu] !== 'organizador') {
      throw new Error('Só a organização define a função de outra pessoa')
    }
    const p = this.db.profiles.find((x) => x.id === userId)
    if (!p) throw new Error('Aluno não encontrado')
    p.papel_principal = papel
    this.persist()
    this.notifyFeed()
  }

  // ---- Destaques do perfil (migração 042) ----

  async destaquesDe(userId: string) {
    return this.db.destaques?.[userId] ?? null
  }

  async definirDestaques(chaves: string[] | null) {
    const eu = this.uid()
    const todos = { ...(this.db.destaques ?? {}) }
    if (chaves) todos[eu] = chaves.slice(0, MAX_DESTAQUES)
    else delete todos[eu]
    this.db.destaques = todos
    this.persist()
  }

  async duplasConfirmadasEntre(desde: string | null, ate: string) {
    const desdeData = desde?.slice(0, 10)
    const ateData = ate.slice(0, 10)
    return (this.db.duplas ?? [])
      .filter(
        (d) =>
          d.confirmada && (!desdeData || d.data >= desdeData) && d.data <= ateData,
      )
      .map((d) => ({ de_user: d.de_user, para_user: d.para_user }))
  }

  async equipeDe(userId: string): Promise<CargoDoSemestre[]> {
    return (this.db.equipeSemestres ?? [])
      .filter((c) => c.user_id === userId)
      .map(({ user_id: _dono, ...c }) => c)
      .sort((a, b) => b.fim.localeCompare(a.fim))
  }

  async formaturasDe(userId: string): Promise<Formatura[]> {
    return (this.db.formaturas ?? [])
      .filter((f) => f.user_id === userId)
      .map(({ user_id: _dono, ...f }) => f)
      .sort((a, b) => b.fim.localeCompare(a.fim))
  }

  async cacaCongeladaDe(userId: string): Promise<CacaCongelada[]> {
    const semestres = new Map((this.db.cacaSemestres ?? []).map((s) => [s.id, s]))
    return (this.db.cacaResultados ?? [])
      .filter((r) => r.user_id === userId && semestres.has(r.semestre_id))
      .map((r) => {
        const s = semestres.get(r.semestre_id)!
        return {
          inicio: s.inicio,
          fim: s.fim,
          nivel: r.nivel,
          pegos: r.pegos,
          meta: r.meta,
          total_equipe: r.total_equipe,
        }
      })
      .sort((a, b) => b.fim.localeCompare(a.fim))
  }

  async guardarCacaDoSemestre(p: {
    inicio: string | null
    equipe: { user_id: string; papel: PapelDanca }[]
    resultados: {
      user_id: string
      nivel: number
      pegos: number
      meta: number
      total_equipe: number
    }[]
  }) {
    if (this.db.roles[this.uid()] !== 'organizador') {
      throw new Error('Só a organização encerra o semestre')
    }
    this.gravarCaca(p)
  }

  private gravarCaca(p: Parameters<DemoApi['guardarCacaDoSemestre']>[0]) {
    // Igual à função: se o mesmo semestre (mesmo início) já foi guardado,
    // vale a primeira foto. A nova tentativa de encerrar roda com as
    // turmas já zeradas em parte e não deve substituir nem duplicar.
    if ((this.db.cacaSemestres ?? []).some((s) => s.inicio === p.inicio)) return
    const id = uuid()
    this.db.cacaSemestres = [
      ...(this.db.cacaSemestres ?? []),
      { id, inicio: p.inicio, fim: new Date().toISOString() },
    ]
    this.db.cacaResultados = [
      ...(this.db.cacaResultados ?? []),
      ...p.resultados.map((r) => ({
        semestre_id: id,
        user_id: r.user_id,
        nivel: r.nivel as 1 | 2 | 3 | 4,
        pegos: r.pegos,
        meta: r.meta,
        total_equipe: r.total_equipe,
      })),
    ]
    this.persist()
  }

  async removeTurmaEnsino(userId: string, turma: string) {
    const p = this.db.profiles.find((x) => x.id === userId)
    if (!p) throw new Error('Aluno não encontrado')
    p.turmas_ensino = p.turmas_ensino.filter((t) => t !== turma)
    this.persist()
    this.notifyFeed()
  }

  // ---- Turmas do semestre ----

  private passosTrilha(): PassoTrilha[] {
    if (!this.db.trilhaPassos) {
      this.db.trilhaPassos = ['Base parada e marcação', 'Dois pra lá, dois pra cá', 'Caminhada', 'Giro simples da dama'].map(
        (nome, i) => ({
          id: uuid(), nivel: 'iniciante' as const, ordem: i + 1, nome,
          video_frente: null, video_condutor: null, video_conduzida: null, dica: null, professores_ids: [], pode_chave: true,
        }),
      )
    }
    return this.db.trilhaPassos
  }

  async listPassosTrilha(): Promise<PassoTrilha[]> {
    // Bancos demo de antes do campo `professores_ids`
    // e vídeo do Drive salvo antes conta como "sem vídeo" (só YouTube)
    return ordenarPassos(this.passosTrilha()).map((p) => ({
      ...p,
      professores_ids: p.professores_ids ?? [],
      video_frente: videoDoYoutube(p.video_frente),
      video_condutor: videoDoYoutube(p.video_condutor),
      video_conduzida: videoDoYoutube(p.video_conduzida),
    }))
  }

  async salvarPassoTrilha(p: PassoTrilhaInput) {
    const lista = this.passosTrilha()
    const linha = { ...p, nome: p.nome.trim(), dica: p.dica?.trim() || null, professores_ids: [...p.professores_ids] }
    if (p.id) {
      const i = lista.findIndex((x) => x.id === p.id)
      if (i < 0) throw new Error('Esse passo não existe mais')
      lista[i] = { ...linha, id: p.id }
    } else {
      lista.push({ ...linha, id: uuid() })
    }
    this.persist()
  }

  async removerPassoTrilha(id: string) {
    this.db.trilhaPassos = this.passosTrilha().filter((p) => p.id !== id)
    this.db.trilhaLiberacoes = (this.db.trilhaLiberacoes ?? []).filter((l) => l.passo_id !== id)
    this.persist()
  }

  async listAulasSemVideo(): Promise<AulaSemVideo[]> {
    return [...(this.db.trilhaAulasSemVideo ?? [])].sort(
      (a, b) => a.nivel.localeCompare(b.nivel) || a.ordem - b.ordem,
    )
  }

  async salvarAulaSemVideo(a: AulaSemVideoInput) {
    const lista = (this.db.trilhaAulasSemVideo ??= [])
    const linha = { ...a, nome: a.nome.trim(), descricao: a.descricao?.trim() || null }
    if (a.id) {
      const i = lista.findIndex((x) => x.id === a.id)
      if (i < 0) throw new Error('Essa aula não existe mais')
      lista[i] = { ...linha, id: a.id }
    } else {
      lista.push({ ...linha, id: uuid() })
    }
    this.persist()
  }

  async removerAulaSemVideo(id: string) {
    this.db.trilhaAulasSemVideo = (this.db.trilhaAulasSemVideo ?? []).filter((a) => a.id !== id)
    this.persist()
  }

// ---- Dia do nivelamento (migração 053) ----

  /** Roda sobre o estado do nivelamento e guarda o que mudou. */
  private async nivelamento<T>(fazer: (n: NivelamentoDemo) => T): Promise<T> {
    if (!this.db.nivelamento) {
      await this.listPlanejamentos()
      const { profiles, roles } = this.db
      this.db.nivelamento = semearNivelamento(this.db.planejamentoItens ?? [], {
        organizadora: profiles.find((p) => roles[p.id] === 'organizador')?.id ?? '',
        aluna: profiles[0].id,
      })
    }
    const r = fazer(
      new NivelamentoDemo(this.db.nivelamento, {
        uid: this.uid(),
        organizador: (id) => this.db.roles[id] === 'organizador',
        perfil: (id) => {
          const p = this.db.profiles.find((x) => x.id === id)
          return p && { user_id: id, nome: p.nome, avatar_url: p.avatar_url, cargos: p.cargos }
        },
        fezCheckinHoje: (id) =>
          this.db.checkins.some(
            (c) => c.user_id === id && toISODate(new Date(c.criado_em)) === toISODate(new Date()),
          ),
      }),
    )
    this.persist()
    return r
  }

  listNivelamentos() {
    return this.nivelamento((n) => n.ver())
  }
  inscreverNivelamento(exameId: string, papel: PapelDanca) {
    return this.nivelamento((n) => n.inscrever(exameId, papel))
  }
  desistirNivelamento(inscricaoId: string) {
    return this.nivelamento((n) => n.desistir(inscricaoId))
  }
  responderConvite(inscricaoId: string, vai: boolean) {
    return this.nivelamento((n) => n.responderConvite(inscricaoId, vai))
  }
  convidarExameFinal(exameId: string, userId: string, papel: PapelDanca | null) {
    return this.nivelamento((n) => n.convidar(exameId, userId, papel))
  }
  resultadoNivelamento(inscricaoId: string) {
    return this.nivelamento((n) => n.resultado(inscricaoId))
  }
  nivelamentosDoPerfil(userId: string) {
    return this.nivelamento((n) => n.doPerfil(userId))
  }
  filaNivelamento(id: string) {
    return this.nivelamento((n) => n.fila(id))
  }
  chamarNivelamento(exameId: string, inscricaoId?: string) {
    return this.nivelamento((n) => n.chamar(exameId, inscricaoId))
  }
  moverNaFila(inscricaoId: string, acao: AcaoFila) {
    return this.nivelamento((n) => n.mover(inscricaoId, acao))
  }
  adicionarNaFila(exameId: string, userId: string, papel: PapelDanca) {
    return this.nivelamento((n) => n.adicionar(exameId, userId, papel))
  }
  minhasFichasNivelamento(id: string) {
    return this.nivelamento((n) => n.minhasFichas(id))
  }
  salvarFichaNivelamento(inscricaoId: string, notas: Notas, observacao: string | null, enviar: boolean) {
    return this.nivelamento((n) => n.salvarFicha(inscricaoId, notas, observacao, enviar))
  }
  decidirNivelamento(inscricaoId: string, veredito: Veredito) {
    return this.nivelamento((n) => n.decidir(inscricaoId, veredito))
  }
  disponivelNivelamento(id: string, disponivel: boolean) {
    return this.nivelamento((n) => n.disponivel(id, disponivel))
  }
  encerrarExame(exameId: string, encerrar: boolean) {
    return this.nivelamento((n) => n.encerrar(exameId, encerrar))
  }
  salvarNivelamento(dados: NivelamentoInput) {
    return this.nivelamento((n) => n.salvar(dados))
  }
  removerNivelamento(id: string) {
    return this.nivelamento((n) => n.remover(id))
  }
  definirExaminador(exameId: string, userId: string, papeis: PapelDanca[]) {
    return this.nivelamento((n) => n.definirExaminador(exameId, userId, papeis))
  }
  definirDupla(exameId: string, condutorId: string, conduzidoId: string, numero?: number) {
    return this.nivelamento((n) => n.definirDupla(exameId, condutorId, conduzidoId, numero))
  }
  definirMesa(id: string, userIds: string[]) {
    return this.nivelamento((n) => n.definirMesa(id, userIds))
  }
  liberarNivelamento(id: string, liberar: boolean) {
    return this.nivelamento((n) => n.liberar(id, liberar))
  }

  async listPlanejamentos(): Promise<Planejamento[]> {
    if (!this.db.planejamentos) {
      const { plano, itens } = planejamentoDemo(new Date())
      this.db.planejamentos = [plano]
      this.db.planejamentoItens = itens
      this.persist()
    }
    return [...this.db.planejamentos].sort((a, b) => a.inicio.localeCompare(b.inicio))
  }

  async listItensPlano(planejamentoId: string): Promise<ItemPlano[]> {
    return (this.db.planejamentoItens ?? []).filter((i) => i.planejamento_id === planejamentoId)
  }

  async criarPlanejamento(p: Omit<Planejamento, 'id'>, itens: ItemSolto[]): Promise<string> {
    const planos = (this.db.planejamentos ??= [])
    const nome = p.nome.trim()
    if (planos.some((x) => x.nome === nome)) throw new Error('Já existe um planejamento com esse nome')
    const id = uuid()
    planos.push({ ...p, nome, id })
    const lista = (this.db.planejamentoItens ??= [])
    lista.push(...itens.map((i) => ({ ...i, id: uuid(), planejamento_id: id }) as ItemPlano))
    this.persist()
    return id
  }

  async salvarPlanejamento(p: Planejamento) {
    const planos = this.db.planejamentos ?? []
    const nome = p.nome.trim()
    if (planos.some((x) => x.nome === nome && x.id !== p.id))
      throw new Error('Já existe um planejamento com esse nome')
    this.db.planejamentos = planos.map((x) => (x.id === p.id ? { ...p, nome } : x))
    this.persist()
  }

  async removerPlanejamento(id: string) {
    this.db.planejamentos = (this.db.planejamentos ?? []).filter((p) => p.id !== id)
    this.db.planejamentoItens = (this.db.planejamentoItens ?? []).filter((i) => i.planejamento_id !== id)
    this.persist()
  }

  async salvarItemPlano(item: ItemPlanoInput) {
    const lista = (this.db.planejamentoItens ??= [])
    if (item.id) {
      const i = lista.findIndex((x) => x.id === item.id)
      if (i < 0) throw new Error('Esse item não existe mais')
      lista[i] = item as ItemPlano
    } else {
      lista.push({ ...item, id: uuid() } as ItemPlano)
    }
    this.persist()
  }

  async removerItemPlano(id: string) {
    this.db.planejamentoItens = (this.db.planejamentoItens ?? []).filter(
      (i) => i.id !== id && !('turma_id' in i.dados && i.dados.turma_id === id),
    )
    this.persist()
  }

  async definirTrilhaDaTurma(turma: string, nivel: NivelTrilha | null, inicio: string | null) {
    const t = this.db.turmas.find((x) => x.nome === turma)
    if (!t) throw new Error('Turma não encontrada')
    t.nivel = nivel
    t.trilha_inicio = inicio
    this.persist()
  }

  async minhasLiberacoes(): Promise<LiberacaoTrilha[]> {
    const uid = this.uid()
    return (this.db.trilhaLiberacoes ?? [])
      .filter((l) => l.user_id === uid)
      .map(({ passo_id, criado_em, custo }) => ({ passo_id, criado_em, custo: custo ?? 1 }))
  }

  async meuAcessoTrilha() {
    return this.db.trilhaAcesso?.[this.uid()] ?? null
  }

  async listAcessosTrilha() {
    return { ...(this.db.trilhaAcesso ?? {}) }
  }

  async setAcessoTrilha(userId: string, nivel: NivelTrilha) {
    const acesso = { ...(this.db.trilhaAcesso ?? {}) }
    if (nivel === 'iniciante') delete acesso[userId]
    else acesso[userId] = nivel
    this.db.trilhaAcesso = acesso
    this.persist()
  }

  async liberarPassoComChave(passoId: string, custo: number) {
    // Espelha liberar_passo_com_chave (migração 036), com o mesmo teto.
    const uid = this.uid()
    if (!Number.isInteger(custo) || custo < 1 || custo > 100) {
      throw new Error('Preço de chave inválido')
    }
    const passo = this.passosTrilha().find((p) => p.id === passoId)
    if (!passo) throw new Error('Esse passo não existe mais')
    if (!passo.pode_chave) throw new Error('Esse passo só abre depois da aula')
    if (!passo.video_frente) throw new Error('Esse passo ainda não tem vídeo')
    const libs = (this.db.trilhaLiberacoes = this.db.trilhaLiberacoes ?? [])
    if (libs.some((l) => l.user_id === uid && l.passo_id === passoId)) return
    // Mesmo teto do banco: período do desafio principal (o da Forródex),
    // contando por cima — noites com check-in e uma por dupla confirmada.
    const principal = this.db.challenges.find((c) => c.forrodex)
    const de = principal ? somaDias(principal.data_inicio, -1) : '9999-12-31'
    const ate = principal ? somaDias(principal.data_fim, 1) : '0000-01-01'
    const noPeriodo = (d: string) => d >= de && d <= ate
    const presencas = new Set(
      this.db.checkins
        .filter((c) => c.user_id === uid && c.presenca_anulada !== true)
        .map((c) => diaDaNoite(new Date(c.criado_em)))
        .filter(noPeriodo),
    ).size
    const parcerias = (this.db.duplas ?? []).filter(
      (d) => d.de_user === uid && d.confirmada && noPeriodo(d.data),
    ).length
    const usadas = principal
      ? libs
          .filter((l) => l.user_id === uid && l.criado_em >= principal.data_inicio)
          .reduce((soma, l) => soma + (l.custo ?? 1), 0)
      : 0
    const { pontos_por_chave, peso_presenca, peso_parceria } = await this.regrasTrilha()
    if (peso_presenca * presencas + peso_parceria * parcerias < pontos_por_chave * (usadas + custo)) {
      throw new Error('Você ainda não tem chaves suficientes')
    }
    libs.push({ user_id: uid, passo_id: passoId, criado_em: new Date().toISOString(), custo })
    this.persist()
  }

  async perfisResumo(ids: string[]): Promise<PerfilResumo[]> {
    return this.db.profiles
      .filter((p) => ids.includes(p.id))
      .map((p) => ({ id: p.id, nome: p.nome, avatar_url: p.avatar_url }))
  }

  async regrasTrilha(): Promise<RegrasTrilha> {
    // Bancos demo antigos guardavam outros campos: fica só o que existe hoje
    const r = { ...REGRAS_PADRAO, ...this.db.trilhaRegras }
    return {
      pontos_por_chave: r.pontos_por_chave,
      peso_presenca: r.peso_presenca,
      peso_parceria: r.peso_parceria,
      preco_por_passo: r.preco_por_passo,
    }
  }

  async salvarRegrasTrilha(r: RegrasTrilha) {
    // Espelha salvar_regras_trilha (migração 036)
    if (this.db.roles[this.uid()] !== 'organizador') {
      throw new Error('Só a organização muda as regras das chaves')
    }
    const faixa = (n: number, de: number, ate: number) => Number.isInteger(n) && n >= de && n <= ate
    if (
      !faixa(r.pontos_por_chave, 1, 20) ||
      !faixa(r.peso_presenca, 0, 10) ||
      !faixa(r.peso_parceria, 0, 10) ||
      !faixa(r.preco_por_passo, 1, 10)
    ) {
      throw new Error('Valores fora da faixa permitida')
    }
    this.db.trilhaRegras = { ...r }
    this.persist()
  }

  async listTurmas(): Promise<Turma[]> {
    return [...this.db.turmas].sort((a, b) => a.nome.localeCompare(b.nome))
  }

  async saveTurma(nome: string) {
    const limpo = nome.trim()
    if (!limpo) throw new Error('Nome da turma vazio')
    if (this.db.turmas.some((t) => t.nome.toLowerCase() === limpo.toLowerCase())) {
      throw new Error('Essa turma já existe')
    }
    this.db.turmas.push({ id: uuid(), nome: limpo })
    this.persist()
  }

  async deleteTurma(id: string) {
    this.db.turmas = this.db.turmas.filter((t) => t.id !== id)
    this.persist()
  }

  // ---- Cargos do projeto ----

  async listCargos(): Promise<Cargo[]> {
    return [...this.db.cargos]
  }

  async saveCargo(nome: string) {
    const limpo = nome.trim()
    if (!limpo) throw new Error('Nome do cargo vazio')
    if (this.db.cargos.some((c) => c.nome.toLowerCase() === limpo.toLowerCase())) {
      throw new Error('Esse cargo já existe')
    }
    this.db.cargos.push({ id: uuid(), nome: limpo })
    this.persist()
  }

  async deleteCargo(id: string) {
    this.db.cargos = this.db.cargos.filter((c) => c.id !== id)
    this.persist()
  }

  async addCargoAluno(userId: string, cargo: string) {
    const p = this.db.profiles.find((x) => x.id === userId)
    if (!p) throw new Error('Aluno não encontrado')
    if (p.cargos.includes(cargo)) return
    // O mesmo teto do gatilho `cargo_dj_no_limite` (migração 033)
    if (cargo === CARGO_DJ && this.totalDJs() >= LIMITE_DJS) {
      throw new Error(`Já há ${LIMITE_DJS} DJs. Tire o cargo de alguém antes.`)
    }
    p.cargos = [...p.cargos, cargo]
    this.persist()
    this.notifyFeed()
  }

  async removeCargoAluno(userId: string, cargo: string) {
    const p = this.db.profiles.find((x) => x.id === userId)
    if (!p) throw new Error('Aluno não encontrado')
    p.cargos = p.cargos.filter((c) => c !== cargo)
    // Sem o cargo de DJ, sem Spotify (gatilho `cargo_dj_removido`)
    if (cargo === CARGO_DJ) {
      const s = this.sessaoAberta()
      if (s?.dj_user_id === userId) {
        s.fechada_em = new Date().toISOString()
        s.motivo_fechamento = 'desligou'
      }
      if (this.db.djConexoes) delete this.db.djConexoes[userId]
    }
    this.persist()
    this.notifyFeed()
  }

  async listDJs(): Promise<PessoaDJ[]> {
    return this.db.profiles
      .filter((p) => p.cargos.includes(CARGO_DJ))
      .map((p) => ({ id: p.id, nome: p.nome, avatar_url: p.avatar_url }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  }

  private totalDJs(): number {
    return this.db.profiles.filter((p) => p.cargos.includes(CARGO_DJ)).length
  }

  private podeSerDJ(uid: string): boolean {
    const perfil = this.db.profiles.find((p) => p.id === uid)
    return Boolean(
      perfil && podeSerDJ(perfil.cargos, this.db.roles[uid] ?? 'aluno', this.totalDJs()),
    )
  }

  // ---- Distintivos personalizados ----

  async listDistintivos(): Promise<DistintivoDef[]> {
    return this.db.distintivos.map((d) => ({
      ...d,
      concedidos: this.db.distintivosConcedidos.filter(
        (c) => c.distintivo_id === d.id,
      ).length,
    }))
  }

  async saveDistintivo(d: DistintivoDefInput) {
    const titulo = d.titulo.trim()
    if (!titulo) throw new Error('Título do distintivo vazio')
    if (!d.emoji.trim()) throw new Error('Escolha um emoji para o distintivo')
    this.db.distintivos.push({
      id: uuid(),
      emoji: d.emoji.trim(),
      titulo,
      descricao: d.descricao.trim(),
    })
    this.persist()
  }

  async deleteDistintivo(id: string) {
    this.db.distintivos = this.db.distintivos.filter((d) => d.id !== id)
    this.db.distintivosConcedidos = this.db.distintivosConcedidos.filter(
      (c) => c.distintivo_id !== id,
    )
    this.persist()
    this.notifyFeed()
  }

  async listRecebedores(distintivoId: string): Promise<DistintivoRecebedor[]> {
    return this.db.distintivosConcedidos
      .filter((c) => c.distintivo_id === distintivoId)
      .map((c) => {
        const p = this.db.profiles.find((x) => x.id === c.user_id)
        return {
          user_id: c.user_id,
          nome: p?.nome ?? 'Alguém',
          concedido_em: c.concedido_em,
        }
      })
      .sort((a, b) => b.concedido_em.localeCompare(a.concedido_em))
  }

  async concederDistintivo(distintivoId: string, userIds: string[]) {
    const agora = new Date().toISOString()
    for (const userId of userIds) {
      const jaTem = this.db.distintivosConcedidos.some(
        (c) => c.distintivo_id === distintivoId && c.user_id === userId,
      )
      if (!jaTem) {
        this.db.distintivosConcedidos.push({
          distintivo_id: distintivoId,
          user_id: userId,
          concedido_em: agora,
        })
      }
    }
    this.persist()
    this.notifyFeed()
  }

  async revogarDistintivo(distintivoId: string, userId: string) {
    this.db.distintivosConcedidos = this.db.distintivosConcedidos.filter(
      (c) => !(c.distintivo_id === distintivoId && c.user_id === userId),
    )
    this.persist()
    this.notifyFeed()
  }

  async distintivosDe(userId: string): Promise<Badge[]> {
    return this.db.distintivosConcedidos
      .filter((c) => c.user_id === userId)
      .map((c): Badge | null => {
        const def = this.db.distintivos.find((d) => d.id === c.distintivo_id)
        return def
          ? {
              id: `custom-${def.id}`,
              emoji: def.emoji,
              titulo: def.titulo,
              descricao: def.descricao,
              alcancadoEm: c.concedido_em,
            }
          : null
      })
      .filter((b): b is Badge => b !== null)
  }

  // ---- Push ----

  // ---- Modo DJ e pedidos de música (espelha a migração 029) ----

  private sessaoAberta() {
    const s = (this.db.djSessoes ?? []).find((x) => x.fechada_em === null) ?? null
    // Espelha o agendamento da migração 034: a sessão vencida fecha
    if (s?.fecha_em && new Date(s.fecha_em).getTime() <= Date.now()) {
      s.fechada_em = s.fecha_em
      s.motivo_fechamento = 'horario'
      this.persist()
      return null
    }
    return s
  }

  private pedidosDe(noite: string) {
    return (this.db.pedidosMusica ?? []).filter((p) => p.noite === noite)
  }

  private comPerfil<T extends { user_id: string }>(p: T) {
    const perfil = this.db.profiles.find((x) => x.id === p.user_id)
    return { ...p, nome: perfil?.nome ?? 'Alguém', avatar_url: perfil?.avatar_url ?? null }
  }

  /**
   * O "Spotify de mentira" anda até agora: uma música a cada
   * DURACAO_DEMO_MS. A cada música que acaba, roda a MESMA decisão do
   * loop de produção (decidirPassada), como se o cron passasse ali.
   *
   * `passadaAgora` só vem do "cutucar" (ligar o Modo DJ), como em
   * produção: LER a fila nunca manda pedido ao Spotify — só o loop.
   */
  private avancarDJ(passadaAgora = false) {
    const s = this.sessaoAberta()
    if (!s) return
    if (!this.db.djSim) {
      this.db.djSim = {
        tocandoUri: PLAYLIST_DEMO[0].uri,
        desde: Date.now(),
        filaSpotify: [],
        playlistIdx: 0,
      }
    }
    const sim = this.db.djSim
    while (Date.now() - sim.desde >= DURACAO_DEMO_MS) {
      sim.desde += DURACAO_DEMO_MS
      const proxima = sim.filaSpotify.shift()
      if (proxima) {
        sim.tocandoUri = proxima
      } else {
        sim.playlistIdx = (sim.playlistIdx + 1) % PLAYLIST_DEMO.length
        sim.tocandoUri = PLAYLIST_DEMO[sim.playlistIdx].uri
      }
      this.passadaDJ(new Date(sim.desde))
      if (!this.sessaoAberta()) break
    }
    if (passadaAgora && this.sessaoAberta()) this.passadaDJ(new Date())
    this.persist()
  }

  private passadaDJ(agora: Date) {
    const s = this.sessaoAberta()
    const sim = this.db.djSim
    if (!s || !sim) return
    const pedidos = this.pedidosDe(s.noite)
    const pendente =
      pedidos
        .filter((p) => p.status === 'enviado')
        .sort((a, b) => (b.enviado_em ?? '').localeCompare(a.enviado_em ?? ''))[0] ?? null
    const fila = ordenarFila(pedidos)
    const tocando = CATALOGO_DEMO.find((f) => f.uri === sim.tocandoUri) ?? PLAYLIST_DEMO[0]

    const acao = decidirPassada({
      agora,
      noite: s.noite,
      temConexao: Boolean(this.db.djConexoes?.[s.dj_user_id]),
      player: { tocando, filaUris: sim.filaSpotify },
      enviadoPendente: pendente
        ? { id: pendente.id, trackUri: pendente.uri, enviadoEm: pendente.enviado_em ?? agora.toISOString() }
        : null,
      temProximo: fila.length > 0,
      // O Spotify de mentira nunca perde o aparelho
      voltouSemAparelho: false,
    })
    if (acao.tipo === 'fechar') {
      s.fechada_em = agora.toISOString()
      s.motivo_fechamento = acao.motivo
      return
    }
    if (acao.tipo !== 'passada') return
    if (acao.marcarTocou && pendente) {
      pendente.status = 'tocou'
      pendente.tocou_em = agora.toISOString()
    }
    s.tocando_pedido_id =
      pedidos.find(
        (p) => p.uri === sim.tocandoUri && (p.status === 'enviado' || p.status === 'tocou'),
      )?.id ?? null
    if (acao.enviar && fila[0]) {
      const proximo = pedidos.find((p) => p.id === fila[0].id)!
      proximo.status = 'enviado'
      proximo.enviado_em = agora.toISOString()
      sim.filaSpotify.push(proximo.uri)
    }
  }

  async minhaConexaoDJ(): Promise<ConexaoDJ> {
    const c = this.db.djConexoes?.[this.uid()]
    return c
      ? { conectado: true, spotify_nome: c.spotify_nome, plano: c.plano }
      : { conectado: false, spotify_nome: null, plano: null }
  }

  async conectarSpotify(_code: string, _redirectUri: string): Promise<ResultadoConexao> {
    const uid = this.uid()
    const perfil = this.db.profiles.find((p) => p.id === uid)
    if (!perfil || !this.podeSerDJ(uid)) {
      throw new Error('As vagas de DJ estão preenchidas (ou você não é professor)')
    }
    // No demo não há Spotify: a conexão só fica marcada como feita, e
    // quem conecta ganha o cargo de DJ 💿, como na Edge Function
    if (!perfil.cargos.includes(CARGO_DJ)) perfil.cargos = [...perfil.cargos, CARGO_DJ]
    this.db.djConexoes = {
      ...(this.db.djConexoes ?? {}),
      [uid]: { spotify_nome: perfil.nome, plano: 'premium' },
    }
    this.persist()
    return 'ok'
  }

  async desconectarSpotify() {
    const uid = this.uid()
    const s = this.sessaoAberta()
    if (s?.dj_user_id === uid) {
      s.fechada_em = new Date().toISOString()
      s.motivo_fechamento = 'desligou'
    }
    if (this.db.djConexoes) delete this.db.djConexoes[uid]
    this.persist()
  }

  async sessaoDJAberta(): Promise<SessaoDJ | null> {
    this.avancarDJ()
    const s = this.sessaoAberta()
    if (!s) return null
    const sim = this.db.djSim
    const tocando = sim ? CATALOGO_DEMO.find((f) => f.uri === sim.tocandoUri) : undefined
    const pedido = s.tocando_pedido_id
      ? (this.db.pedidosMusica ?? []).find((p) => p.id === s.tocando_pedido_id)
      : undefined
    return {
      id: s.id,
      dj_user_id: s.dj_user_id,
      dj_nome: this.db.profiles.find((p) => p.id === s.dj_user_id)?.nome ?? 'Alguém',
      noite: s.noite,
      aberta_em: s.aberta_em,
      aviso: null,
      fecha_em: s.fecha_em ?? null,
      tocando: tocando
        ? {
            titulo: tocando.titulo,
            artista: tocando.artista,
            capa_url: tocando.capa_url,
            pedido_id: pedido?.id ?? null,
            pedido_por: pedido ? this.comPerfil(pedido).nome : null,
            pedido_por_avatar: pedido ? this.comPerfil(pedido).avatar_url : null,
          }
        : null,
      atualizado_em: new Date().toISOString(),
    }
  }

  async ligarModoDJ(assumir: boolean): Promise<ResultadoLigarDJ> {
    const uid = this.uid()
    if (!this.podeSerDJ(uid)) {
      throw new Error('Só professores podem ligar o Modo DJ')
    }
    if (!this.db.djConexoes?.[uid]) {
      throw new Error('Conecte seu Spotify antes de ligar o Modo DJ')
    }
    const aberta = this.sessaoAberta()
    if (aberta) {
      if (aberta.dj_user_id === uid) return { tipo: 'ligado' }
      if (!assumir) {
        return {
          tipo: 'ocupado',
          dj_nome: this.db.profiles.find((p) => p.id === aberta.dj_user_id)?.nome ?? 'Alguém',
        }
      }
      aberta.fechada_em = new Date().toISOString()
      aberta.motivo_fechamento = 'assumida'
    }
    this.db.djSessoes = [
      ...(this.db.djSessoes ?? []),
      {
        id: uuid(),
        dj_user_id: uid,
        noite: diaDaNoite(new Date()),
        aberta_em: new Date().toISOString(),
        fechada_em: null,
        motivo_fechamento: null,
        tocando_pedido_id: null,
      },
    ]
    // Spotify de mentira recomeça com a playlist
    this.db.djSim = null
    this.persist()
    return { tipo: 'ligado' }
  }

  async desligarModoDJ() {
    const uid = this.uid()
    const s = this.sessaoAberta()
    if (s && (s.dj_user_id === uid || this.db.roles[uid] === 'organizador')) {
      s.fechada_em = new Date().toISOString()
      s.motivo_fechamento = 'desligou'
      this.persist()
    }
  }

  async programarFechamentoDJ(fechaEm: string | null) {
    const uid = this.uid()
    if (fechaEm && new Date(fechaEm).getTime() <= Date.now()) {
      throw new Error('Esse horário já passou')
    }
    const s = this.sessaoAberta()
    if (!s || s.dj_user_id !== uid) throw new Error('Seu Modo DJ não está ligado')
    s.fecha_em = fechaEm
    this.persist()
  }

  async cutucarLoopDJ() {
    this.avancarDJ(true)
  }

  /**
   * No demo não há banco para escutar: a cada 5 s avisa que a sessão
   * pode ter mudado, e a leitura que a tela faz em seguida anda o
   * Spotify de mentira. Tudo local, sem custo nenhum.
   */
  assinarSessaoDJ(cb: () => void) {
    const timer = setInterval(cb, 5_000)
    return () => clearInterval(timer)
  }

  /**
   * Spotify de mentira do Modo Resistência: a playlist do demo tocando
   * em sequência, cada música com 3 min, contados do relógio. Não
   * depende do Modo DJ ligado, como em produção.
   */
  async playerAgora(): Promise<PlayerAgora | null> {
    if (!this.db.djConexoes?.[this.uid()]) return null
    const duracao = 180_000
    const desde = (this.resistenciaDesde ??= Date.now())
    const passou = Date.now() - desde
    const idx = Math.floor(passou / duracao) % PLAYLIST_DEMO.length
    return {
      faixa: { ...PLAYLIST_DEMO[idx], duracao_ms: duracao },
      progresso_ms: passou % duracao,
      tocando: true,
    }
  }

  async playSpotify() {}

  async buscarMusicas(q: string) {
    const normal = (t: string) =>
      t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    const termo = normal(q.trim())
    if (termo.length < 2) return []
    return CATALOGO_DEMO.filter((f) =>
      normal(`${f.titulo} ${f.artista}`).includes(termo),
    ).slice(0, LIMITE_BUSCA)
  }

  async pedirMusica(f: FaixaSpotify) {
    const uid = this.uid()
    const s = this.sessaoAberta()
    if (!s) throw new Error('O Modo DJ não está ligado agora')
    const temCheckin = this.db.checkins.some(
      (c) =>
        c.user_id === uid &&
        !c.presenca_anulada &&
        diaDaNoite(new Date(c.criado_em)) === s.noite,
    )
    if (!temCheckin) throw new Error('Faça seu check-in para pedir música')
    if (this.pedidosDe(s.noite).some((p) => p.uri === f.uri && p.status !== 'cancelado')) {
      throw new Error('Essa música já foi pedida hoje')
    }
    this.db.pedidosMusica = [
      ...(this.db.pedidosMusica ?? []),
      {
        id: uuid(),
        noite: s.noite,
        user_id: uid,
        uri: f.uri,
        titulo: f.titulo,
        artista: f.artista,
        capa_url: f.capa_url,
        duracao_ms: f.duracao_ms,
        pedido_em: new Date().toISOString(),
        status: 'esperando',
        enviado_em: null,
        tocou_em: null,
      },
    ]
    this.persist()
  }

  async cancelarPedido(id: string) {
    const uid = this.uid()
    const p = (this.db.pedidosMusica ?? []).find((x) => x.id === id)
    if (!p) throw new Error('Pedido não encontrado')
    if (p.status !== 'esperando') throw new Error('Esse pedido já foi para o Spotify')
    const dj = this.sessaoAberta()?.dj_user_id
    if (p.user_id !== uid && dj !== uid && this.db.roles[uid] !== 'organizador') {
      throw new Error('Você só pode cancelar os seus pedidos')
    }
    p.status = 'cancelado'
    this.persist()
  }

  async filaDaNoite(): Promise<PedidoNaFila[]> {
    this.avancarDJ()
    const s = this.sessaoAberta()
    if (!s) return []
    return ordenarFila(this.pedidosDe(s.noite)).map((p) => this.comPerfil(p))
  }

  async pedidosDaNoite(): Promise<PedidoMusica[]> {
    this.avancarDJ()
    const s = this.sessaoAberta()
    if (!s) return []
    return this.pedidosDe(s.noite)
      .filter((p) => p.status !== 'cancelado')
      .map((p) => this.comPerfil(p))
  }

  /** Pedidos que tocaram numa noite cujo check-in não foi anulado. */
  private tocadasQueContam(userId: string) {
    const valem = noitesNaoAnuladas(
      this.db.checkins
        .filter((c) => c.user_id === userId)
        .map((c) => ({ criado_em: c.criado_em, presencaAnulada: c.presenca_anulada === true })),
    )
    return (this.db.pedidosMusica ?? []).filter(
      (p) => p.user_id === userId && p.status === 'tocou' && valem.has(p.noite),
    )
  }

  async musicasTocadasDesde(userId: string, desde: string): Promise<MusicaTocada[]> {
    return this.tocadasQueContam(userId)
      .filter((p) => p.tocou_em !== null && p.tocou_em >= desde)
      .map((p) => ({
        uri: p.uri,
        titulo: p.titulo,
        artista: p.artista,
        capa_url: p.capa_url,
        tocou_em: p.tocou_em!,
      }))
  }

  async musicasTocadasDe(userId: string) {
    return this.tocadasQueContam(userId).length
  }

  async savePushSubscription() {
    // Sem backend no modo demo — nada a fazer.
  }
}
