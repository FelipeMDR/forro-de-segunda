import type { ProfessorCaca } from './caca'

export type Papel = 'aluno' | 'organizador'

/** Papel na dança dentro de uma turma. */
export type PapelDanca = 'Condutor(a)' | 'Conduzido(a)'

export const PAPEIS_DANCA: PapelDanca[] = ['Condutor(a)', 'Conduzido(a)']

/**
 * Vínculo aluno ↔ turma. Um aluno pode estar em várias turmas com
 * papéis diferentes (ex.: Condutor no Avançado e Conduzido no Inter).
 */
export interface TurmaMembro {
  turma: string
  papel_danca: PapelDanca | null
}

export interface Profile {
  id: string
  nome: string
  avatar_url: string | null
  /** Turmas definidas pela organização — aluno não edita. */
  turmas: TurmaMembro[]
  /**
   * Turmas em que a pessoa DÁ AULA (professor, monitor). Coisa
   * diferente de `turmas`, que é onde ela estuda: é por isso que são
   * dois campos e duas tabelas — quem dá aula no Avançado não é aluno
   * do Avançado, e não deve ganhar o distintivo nem entrar no ranking
   * da turma por isso.
   *
   * Vazio para quase todo mundo. Só a organização define (migração 023).
   */
  turmas_ensino: string[]
  /** Cargos no projeto (Presidência, Professor(a)…) — só a organização define. */
  cargos: string[]
  telefone: string | null
  /**
   * E-mail de recuperação de senha. null = conta antiga que ainda usa o
   * e-mail sintético e por isso não consegue recuperar a senha sozinha.
   */
  email: string | null
  /**
   * Quando a pessoa aceitou o aviso de privacidade. null = conta
   * anterior à exigência, que ainda precisa aceitar (LGPD).
   */
  termos_aceitos_em?: string | null
  /**
   * Papel que a pessoa dança quando não tem turma (Caça aos professores).
   * null = ainda não escolheu; undefined = função indisponível (banco sem
   * a migração 041), e aí nada de função aparece na tela.
   */
  papel_principal: PapelDanca | null | undefined
  criado_em: string
}

/** Resultado da Caça aos professores de um semestre já encerrado (migração 041). */
export interface CacaCongelada {
  inicio: string | null
  fim: string
  nivel: 1 | 2 | 3 | 4
  pegos: number
  meta: number
  total_equipe: number
}

/**
 * Matrícula de um semestre já encerrado (migração 049): vira o
 * distintivo 🎓 de formando. `inicio` = encerramento anterior (nulo no
 * primeiro da história); `fim` = quando o semestre foi encerrado.
 */
export interface Formatura {
  turma: string
  papel_danca: PapelDanca | null
  inicio: string | null
  fim: string
}

/**
 * Cargo que a pessoa tinha num semestre já encerrado (migração 050):
 * base do distintivo 🏛️ da diretoria. Guarda todos os cargos, DJ
 * inclusive; quem decide o que premiar é `computeBadges`.
 */
export interface CargoDoSemestre {
  cargo: string
  inicio: string | null
  fim: string
}

/**
 * Perfil como os outros alunos podem ver: sem telefone e sem e-mail. A
 * busca de perfis usa este formato justamente para o contato de ninguém
 * sair trafegando para o aparelho de todo mundo.
 */
export type PerfilPublico = Omit<Profile, 'telefone' | 'email'>

/** Rótulo compacto das turmas de alguém (feed, ranking, chamada). */
export function turmaLabel(turmas: TurmaMembro[]): string | null {
  if (turmas.length === 0) return null
  return turmas
    .map((m) =>
      m.papel_danca
        ? `${m.turma} (${m.papel_danca === 'Condutor(a)' ? 'condutor' : 'conduzido'})`
        : m.turma,
    )
    .join(' · ')
}

/**
 * Publicações por página do feed.
 *
 * Eram 60 de uma vez. Quase ninguém rola tanto, e o custo se repetia a
 * cada atualização em tempo real, que refaz a consulta inteira — com
 * uma noite movimentada isso virava megabytes de dados móveis por
 * pessoa, só de metadados.
 */
export const PAGINA_FEED = 12

/** Mesma lógica do PAGINA_FEED, para o painel de notificações. */
export const PAGINA_NOTIFICACOES = 15

export interface FeedItem {
  id: string
  user_id: string
  foto_url: string
  legenda: string | null
  criado_em: string
  /** Marcado como favorito pelo dono — aparece no perfil e não é arquivado. */
  favorito: boolean
  autor: {
    nome: string
    avatar_url: string | null
    /** Rótulo pronto para exibir ("Avançado (condutor) · Inter"). */
    turma: string | null
    /** Nomes crus das turmas — é por aqui que o filtro do feed casa. */
    turmas: string[]
    cargos: string[]
  }
  reacoes: { tipo: string; user_id: string }[]
  comentarios: number
}

/**
 * Check-in favoritado, como aparece na galeria do perfil. As fotos dos
 * check-ins comuns são apagadas pela política de retenção (4 meses);
 * as favoritas ficam guardadas.
 */
export interface CheckinFavorito {
  id: string
  foto_url: string
  legenda: string | null
  criado_em: string
}

/**
 * Teto de favoritos por pessoa EM CADA SEMESTRE (período entre dois
 * encerramentos — ver `periodoDe` em lib/favoritos.ts). Favorito = foto
 * que nunca é apagada, então o limite é o que segura o storage dentro
 * do plano gratuito. Mudou aqui? Mude também em `favoritar_checkin`
 * (migração 051).
 */
export const LIMITE_FAVORITOS = 12

export interface Comment {
  id: string
  checkin_id: string
  user_id: string
  texto: string
  criado_em: string
  autor: { nome: string; avatar_url: string | null }
}

/**
 * Janela de check-in de um dia específico da semana. Cada espaço tem
 * seu próprio horário de aula, então cada dia pode ter uma janela
 * diferente dentro do mesmo desafio (ex.: segunda 18h–23h, quarta
 * 20h–22h). `hora_fim < hora_inicio` = janela vira a noite.
 */
export interface ChallengeJanela {
  /** 0 = domingo … 6 = sábado. */
  dia_semana: number
  /** "HH:MM" */
  hora_inicio: string
  /** "HH:MM" */
  hora_fim: string
}

/**
 * Trava de local: com ela, só conta ponto quem tirou a foto dentro do
 * raio. Serve para amarrar o desafio ao salão da aula ou ao local da
 * festa. Sem isso (local = null), vale de qualquer lugar.
 */
export interface ChallengeLocal {
  /** Como o aluno vê o lugar ("Espaço Livre", "Rep do Zé"). */
  nome: string | null
  lat: number
  lng: number
  raio_m: number
  /**
   * Quando a trava foi ligada (ISO). Check-in anterior a isso conta
   * como sempre contou — ligar a regra no meio do desafio não pode
   * confiscar ponto de quem já compareceu. O banco preenche sozinho
   * (migração 009); o cliente não define.
   */
  desde: string | null
}

/** Raio inicial sugerido: cobre um salão e o entorno imediato. */
export const RAIO_LOCAL_PADRAO_M = 200

/**
 * Tipo de disputa dentro de um desafio.
 *
 * Um desafio pode rodar mais de uma ao mesmo tempo: o "Espaço Livre
 * 2026.2" tem o rank de presença E o de parcerias, e a pessoa
 * compete nos dois sem fazer nada a mais — os dois saem dos mesmos
 * check-ins e das mesmas marcações de dupla que já existiam.
 */
export type Modalidade = 'checkin' | 'duplas'

export interface DefinicaoModalidade {
  id: Modalidade
  emoji: string
  /** Nome curto, para a aba do ranking. */
  nome: string
  /** Como o ponto se chama: [singular, plural]. */
  unidade: [string, string]
  /** Uma linha explicando a regra, mostrada abaixo do ranking. */
  regra: string
}

export const MODALIDADES: DefinicaoModalidade[] = [
  {
    id: 'checkin',
    emoji: '📸',
    nome: 'Presença',
    unidade: ['presença', 'presenças'],
    regra:
      'Cada janela com check-in válido vale 1 ponto — várias fotos na mesma janela contam uma vez.',
  },
  {
    id: 'duplas',
    emoji: '🤝',
    // O id continua 'duplas' (é o que está gravado nos desafios); o
    // nome e a regra mudaram — antes era o Rodízio, que contava só
    // pessoas diferentes. Ver `pontosDeParcerias`.
    nome: 'Parcerias',
    unidade: ['ponto', 'pontos'],
    regra:
      'Cada pessoa com quem você dançou (dupla confirmada dos dois lados) vira uma carta que vale pelo nível: 1 noite juntos vale 1 ponto, 3 noites 2, 6 noites 3 e 10 noites 4. Voltar a dançar com quem já dançou também rende.',
  },
]

export function defModalidade(m: Modalidade): DefinicaoModalidade {
  return MODALIDADES.find((x) => x.id === m) ?? MODALIDADES[0]
}

/** "3 parceiros" / "1 presença" — rótulo do ponto naquela modalidade. */
export function rotuloPontos(m: Modalidade, n: number): string {
  const [um, varios] = defModalidade(m).unidade
  return `${n} ${n === 1 ? um : varios}`
}

/**
 * Desafio = competição dentro de um período. A disputa principal é de
 * presença (check-in dentro da janela do dia), e o mesmo desafio pode
 * abrir outras disputas em paralelo — ver `Modalidade`.
 */
export interface Challenge {
  id: string
  titulo: string
  descricao: string | null
  data_inicio: string // "YYYY-MM-DD"
  data_fim: string // "YYYY-MM-DD"
  /** No máximo uma janela por dia da semana. */
  janelas: ChallengeJanela[]
  /** null = conta de qualquer lugar. */
  local: ChallengeLocal | null
  /**
   * Evento pago: o aluno não entra nem sai sozinho, só a organização
   * adiciona (normalmente importando a lista de ingressos).
   */
  entrada_restrita: boolean
  /**
   * Disputas abertas neste desafio. Nunca vazio — sem modalidade
   * nenhuma não há o que rankear. Desafio criado antes desta ideia
   * existir vem só com `['checkin']`, que é como sempre funcionou.
   */
  modalidades: Modalidade[]
  /**
   * A Forródex está presa a este desafio: mostra só quem participa e as
   * duplas do período dele. No máximo um por vez, e só o organizador
   * enxerga — para os alunos é só a Forródex de sempre.
   */
  forrodex: boolean
  /**
   * Ranking escondido dos alunos até a cerimônia de premiação; só a
   * organização vê. O "Encerrar semestre" desliga. Sem a migração 048,
   * sempre false.
   */
  ranking_oculto: boolean
  /**
   * Desafio de ingresso (ex.: Forró na Rep): o evento, os ids de desafios
   * que ganham a noite extra e os textos dos distintivos. null nos demais.
   */
  ingresso: IngressoConfig | null
  /**
   * Noites fora da janela semanal que também contam neste desafio. Não vem
   * do banco: é derivada de `ingresso` por `aplicarNoitesExtras`.
   */
  noites_extras: NoiteExtra[]
  criado_por: string | null
  participantes: number
  sou_membro: boolean
}

/** Uma noite avulsa que conta como janela do desafio. */
export interface NoiteExtra {
  data: string // "AAAA-MM-DD"
  hora_inicio: string // "HH:MM"
  hora_fim: string // "HH:MM"; menor que o início = atravessa a meia-noite
}

export interface TextoDistintivo {
  emoji: string
  titulo: string
}

export interface IngressoConfig {
  evento_data: string
  evento_inicio: string
  evento_fim: string
  /** Ids de desafios que também ganham a noite do evento. */
  noite_extra_para: string[]
  /**
   * O distintivo evolui para "Marquei presença" com check-in no horário
   * (Forró na Rep). Com false (workshop) fica em "Ingresso garantido": sem
   * noite extra, sem presença. Antes da migração 047, sempre true.
   */
  evolui: boolean
  garantido: TextoDistintivo
  presenca: TextoDistintivo
}

/** Linha de `ingressos_do_perfil`: o distintivo de ingresso de um perfil. */
export interface IngressoPerfil {
  desafio_id: string
  titulo: string
  estado: 'garantido' | 'presenca'
  emoji: string
  titulo_distintivo: string
  desde: string | null
  /** Data da festa (YYYY-MM-DD): só edições recentes comemoram. */
  evento_data: string
}

/** Última sincronização da planilha de ingressos (só a organização lê). */
export interface StatusSincronizacao {
  em: string
  status: 'ok' | 'congelado' | 'sem_cabecalho'
  dentro: number
  aguardando: number
  invalidos: { linha: number; nome: string }[]
  ambiguos: { linha: number; nome: string }[]
  /** Mesmo telefone de uma linha anterior (`igual_a`). Vazio antes da 045. */
  repetidos: { linha: number; nome: string; igual_a: number }[]
  /** Linhas com nome ou telefone; null quando a sincronização é anterior à 045. */
  linhas_planilha: number | null
  removidos: number
  remocoes_travadas: number
}

export interface ChallengeInput {
  id?: string
  titulo: string
  descricao: string
  data_inicio: string
  data_fim: string
  janelas: ChallengeJanela[]
  local: ChallengeLocal | null
  entrada_restrita: boolean
  modalidades: Modalidade[]
  ingresso: IngressoConfig | null
}

/**
 * Convidado de um desafio restrito que ainda não tem conta no app — a
 * festa é aberta, então parte da lista de ingressos é de fora do
 * projeto. Entra sozinho no desafio quando criar a conta.
 */
export interface ConvidadoDesafio {
  /** Normalizado (só dígitos) — é a chave que casa com o cadastro. */
  telefone: string
  /** Como veio na planilha, para conferir a olho. */
  telefone_exibicao: string | null
  nome: string | null
}

export interface RankingEntry {
  user_id: string
  nome: string
  avatar_url: string | null
  turma: string | null
  pontos: number
}

/** Evento da agenda: data única (ex.: Forró na Rep) ou semanal (aula da turma). */
export interface AgendaEvent {
  id: string
  titulo: string
  descricao: string | null
  /** null = para todo mundo; senão só aparece para essa turma. */
  turma: string | null
  /** Recorrente semanal: 0–6. Excludente com `data`. */
  dia_semana: number | null
  /** Data única "YYYY-MM-DD". Excludente com `dia_semana`. */
  data: string | null
  /** "HH:MM" */
  hora: string | null
  /**
   * Reposição: este evento (data única) repõe a aula cancelada nesta
   * data ("YYYY-MM-DD"). Conta como aula da trilha. Migração 036.
   */
  reposicao_de?: string | null
}

export interface AgendaEventInput {
  titulo: string
  descricao: string
  turma: string | null
  dia_semana: number | null
  data: string | null
  hora: string | null
}

/**
 * Alguém que fez check-in na mesma noite — candidato a "dancei com".
 *
 * A lista é limitada a quem esteve lá justamente para o marcar não
 * virar uma busca entre 300 pessoas: são uns 30 rostos, é só tocar.
 * E de quebra impede a mentira que incomodaria — dizer que dançou com
 * quem nem apareceu.
 */
export interface ParceiroPossivel {
  user_id: string
  nome: string
  avatar_url: string | null
  turma: string | null
  /** Já marquei essa pessoa nesta data. */
  marcado: boolean
  /** Os dois se marcaram. */
  confirmada: boolean
}

/**
 * Quem fez check-in numa noite — a lista "No salão agora". Diferente de
 * `ParceiroPossivel`, não depende de eu ter feito check-in: serve para
 * ver quem está no salão antes de chegar.
 */
export interface PresenteNoite {
  user_id: string
  nome: string
  avatar_url: string | null
  turma: string | null
  cargos: string[]
  /** Primeiro check-in da pessoa na noite (ISO). */
  chegou_em: string
}

/** Par confirmado dos dois lados — é o que conta para distintivo. */
export interface ParceiroDanca {
  user_id: string
  nome: string
  avatar_url: string | null
  /** Quantas noites vocês dançaram juntos. */
  noites: number
  /** Primeira noite juntos ("AAAA-MM-DD") — data dos marcos de rodízio. */
  primeira?: string
}

/** O desafio a que a Forródex está presa: de onde saem os parceiros. */
export interface RecorteForrodex {
  challenge_id: string
  data_inicio: string // "YYYY-MM-DD"
  data_fim: string // "YYYY-MM-DD"
}

/** Check-in com a contagem de reações — base da retrospectiva. */
export interface CheckinComReacoes {
  id: string
  foto_url: string
  legenda: string | null
  criado_em: string
  reacoes: number
  /** Desafios em que valeu no local — ver `lib/presenca.ts`. */
  locais: string[]
  /** A organização anulou a presença desta foto (migração 026). */
  presencaAnulada: boolean
}

export type TipoNotificacao = 'reacao' | 'comentario' | 'dupla' | 'convite'

/**
 * Item do painel de notificações.
 *
 * Não existe tabela para isso: a lista é montada das reações,
 * comentários, marcações e convites que apontam para mim. Uma tabela própria
 * cresceria para sempre e precisaria de gatilhos para se manter em dia.
 */
export interface Notificacao {
  id: string
  tipo: TipoNotificacao
  criado_em: string
  autor: { id: string; nome: string; avatar_url: string | null }
  /** Reação: o emoji. Comentário: o texto. Convite: o horário. Dupla: null. */
  detalhe: string | null
  /** Para abrir a foto (reação e comentário). */
  checkin_id: string | null
  /**
   * Miniatura da publicação (reação e comentário) — é o que deixa
   * claro DE QUAL foto a notificação está falando, sem precisar abrir
   * nada. Vazio se a foto já foi arquivada pela retenção.
   */
  foto_url?: string | null
  /** Dupla: a noite. Convite: o dia do nivelamento. */
  data?: string
  /** Dupla ou convite: ainda falta eu responder. */
  pendente?: boolean
  /** Convite para o exame final: o que responder. */
  inscricao_id?: string
}

/**
 * Quem confirmou presença numa ocorrência da agenda. A chave é
 * (pessoa, evento, data): confirmar a aula desta segunda não confirma
 * a da semana que vem.
 */
export interface ConfirmacaoPresenca {
  evento_id: string
  data: string // "YYYY-MM-DD"
  user_id: string
  nome: string
  avatar_url: string | null
}

/**
 * Feriado ou cancelamento pontual: suspende a(s) aula(s) recorrente(s)
 * numa data específica (ex.: feriado nacional, professor ausente).
 * `turma: null` cancela a aula de TODAS as turmas nesse dia; com uma
 * turma definida, cancela só a aula daquela turma.
 */
export interface Feriado {
  id: string
  data: string // "YYYY-MM-DD"
  motivo: string | null
  turma: string | null
  /**
   * Fecha também a janela dos desafios nesse dia. Sem isso, cancelar a
   * aula só avisava na agenda: quem aparecesse no salão marcava presença
   * num dia em que não houve forró.
   *
   * É uma escolha do cancelamento, e não uma consequência automática,
   * porque nem todo cancelamento fecha o espaço — um feriado que suspende
   * as aulas pode ser exatamente a noite do Forró na Rep.
   */
  suspende_desafios: boolean
  /**
   * Falso quando as aulas aconteceram e só o Espaço Livre não abriu
   * (migração 037): o dia fecha os desafios e não mexe em aula, agenda
   * nem trilha. Vem sempre com `turma: null`.
   */
  cancela_aulas: boolean
}

export interface FeriadoInput {
  data: string
  motivo: string
  turma: string | null
  suspende_desafios: boolean
  cancela_aulas: boolean
  /** Repor a aula em outro dia (só com `turma`): cria o evento de reposição. */
  reposicao?: { data: string; hora: string } | null
}

/**
 * O oposto do feriado: abrir o espaço livre MAIS CEDO que o normal —
 * comum quando uma aula anterior é cancelada e o salão libera antes da
 * hora. Sem isso, quem chegasse e desse check-in nesse intervalo extra
 * apareceria no feed, mas não pontuaria: a janela do desafio só começa
 * no horário de sempre.
 *
 * Só adianta o INÍCIO da janela naquele dia — nunca atrasa nem encurta
 * nada. Um desafio que já abriria mais cedo que `hora_abertura`, ou que
 * não tem janela naquele dia da semana, simplesmente não é afetado.
 */
export interface AberturaAntecipada {
  id: string
  data: string // "YYYY-MM-DD"
  hora_abertura: string // "HH:MM"
  motivo: string | null
}

export interface AberturaAntecipadaInput {
  data: string
  hora_abertura: string
  motivo: string
}

/**
 * Linha da lista de chamada: telefone → turma (+ papel na dança).
 * O mesmo telefone pode aparecer em várias linhas (uma por turma).
 */
export interface AlunoCadastrado {
  id: string
  nome: string | null
  telefone: string
  /**
   * null = veterano sem turma no semestre. A linha existe só para
   * liberar o cadastro; a pessoa entra no app sem vínculo de turma.
   */
  turma: string | null
  papel_danca: PapelDanca | null
}

/**
 * Distintivo exibido no perfil. Alguns são derivados automaticamente
 * (turma, presença, cargo…); outros são personalizados, criados e
 * concedidos manualmente pela organização (ver DistintivoDef).
 */
export interface Badge {
  id: string
  emoji: string
  titulo: string
  descricao: string
  /**
   * Distintivo de marco (presença, rodízio, músicas): quanto falta para
   * o próximo nível. Ausente nos outros e no último nível.
   */
  progresso?: {
    atual: number
    meta: number
    /** "faltam 18 para 🥇 50" */
    rotulo: string
  }
  /** Categoria no detalhe do distintivo: "Presença", "Rodízio"… */
  tipo?: string
  /** Como o distintivo conta — o critério, explicado no detalhe. */
  regra?: string
  /**
   * Quando foi alcançado (marcos) ou concedido (personalizados), em ISO
   * ou "AAAA-MM-DD". Ausente quando não dá pra saber.
   */
  alcancadoEm?: string
  /** Distintivos de marco: todos os níveis e o total de agora. */
  trilha?: {
    marcos: Array<{ minimo: number; emoji: string; titulo: string }>
    valor: number
    /** "dias", "pessoas", "músicas" */
    unidade: string
  }
  /** Caça aos professores ao vivo: quem já dançou e quem falta. */
  caca?: {
    pegos: ProfessorCaca[]
    faltam: ProfessorCaca[]
    /** Sem função escolhida: o cartão leva à escolha. */
    abrirFuncao?: boolean
    /**
     * Nível 0 e convite à função: o cartão aparece, mas ainda não é
     * conquista (fica fora da contagem de conquistados).
     */
    pendente?: boolean
  }
  /**
   * Distintivo de um semestre já encerrado: não muda mais, então o
   * detalhe não mostra próximo marco nem total até agora.
   */
  congelado?: boolean
  /** Botão no detalhe (a avaliação do nivelamento, só no próprio perfil). */
  link?: { para: string; rotulo: string }
}

/**
 * Catálogo de distintivos personalizados que a organização pode criar
 * e entregar pra quem quiser — não só quem venceu um desafio. Dá pra
 * entregar a um aluno específico ou ao topo do ranking de um desafio
 * (top 1, top 3, top 5…).
 */
export interface DistintivoDef {
  id: string
  emoji: string
  titulo: string
  descricao: string
  /** Quantas pessoas já receberam — ajuda a navegar quando há muitos. */
  concedidos: number
}

export interface DistintivoDefInput {
  emoji: string
  titulo: string
  descricao: string
}

/** Quem recebeu um distintivo personalizado — pro painel gerenciar. */
export interface DistintivoRecebedor {
  user_id: string
  nome: string
  concedido_em: string
}

export interface AttendanceRow {
  /** Do check-in em si — é por ele que a revisão anula a presença. */
  id: string
  data: string
  nome: string
  turma: string
  /** Para a organização olhar a foto e decidir (migração 026). */
  foto_url: string
  /**
   * Desafios em que a foto valeu no local — é o que decide se a linha
   * conta como presença de verdade (ver `lib/presenca.ts`).
   */
  locais: string[]
  /** Já revisada e anulada pela organização. */
  presencaAnulada: boolean
}

export interface Report {
  id: string
  checkin_id: string
  motivo: string | null
  criado_em: string
  foto_url: string | null
  autor_nome: string | null
  denunciante_nome: string | null
}

/** Turma do semestre, definida pela organização (ex.: "Iniciante 01"). */
export interface Turma {
  id: string
  nome: string
  /** Nível da trilha de vídeos (migração 036). null = turma fora da trilha. */
  nivel?: NivelTrilha | null
  /** Primeira aula da trilha ("YYYY-MM-DD"). */
  trilha_inicio?: string | null
}

/** Cargo no projeto (Presidência, Diretor(a) de Ensino, Monitor(a)…). */
export interface Cargo {
  id: string
  nome: string
}

/** Cargos padrão do Forró de Segunda (editáveis no painel). */
export const CARGOS_PADRAO = [
  'Presidência',
  'Vice-Presidência',
  'Diretor(a) de Ensino',
  'Diretor(a) de RH',
  'Diretor(a) de Comunicação',
  'Diretor(a) de Recursos',
  'Professor(a)',
  'Monitor(a)',
  'Membro de RH',
  'Membro de Comunicação',
  'Membro de Recursos',
  'DJ',
  'Examinador(a)',
] as const

/** Peso hierárquico do cargo (menor = mais alto). Usado para destacar. */
export function pesoCargo(nome: string): number {
  const n = nome.toLowerCase()
  if (n.includes('presid')) return n.includes('vice') ? 2 : 1
  if (n.includes('diretor')) return 3
  if (n.includes('professor')) return 4
  if (n.includes('monitor')) return 5
  if (n.includes('membro')) return 6
  return 7
}

/**
 * Está na equipe do projeto: tem qualquer cargo (diretoria, professor,
 * monitor, membro de comissão…). Lista inicial da busca — mostrar o
 * projeto inteiro deixa de caber conforme ele cresce, e a equipe é quem
 * se procura sem saber o nome.
 *
 * Qualquer cargo, e não uma lista fechada, para que cargo novo criado
 * no painel entre aqui sozinho.
 */
export function ehEquipeDoProjeto(cargos: string[]): boolean {
  return cargos.length > 0
}

/** Cargo mais alto de alguém — é o que aparece em destaque no feed. */
export function cargoPrincipal(cargos: string[]): string | null {
  if (cargos.length === 0) return null
  return [...cargos].sort((a, b) => pesoCargo(a) - pesoCargo(b))[0]
}

/** Emoji do cargo — por palavra-chave, para cargos novos também terem um. */
export function emojiCargo(nome: string): string {
  const n = nome.toLowerCase()
  if (n.includes('presid')) return n.includes('vice') ? '⭐' : '👑'
  if (n.includes('ensino')) return '📚'
  if (n.includes('professor')) return '🪗'
  if (n.includes('monitor')) return '🙋'
  if (n.includes('comunica')) return '📣'
  if (n.includes('recurso')) return '💰'
  if (n.includes('rh') || n.includes('humanos')) return '🤝'
  if (n.split(/[^a-z]+/).includes('dj')) return '💿'
  if (n.includes('examinador')) return '📝'
  return '🎖️'
}

export const REACTION_TYPES = ['❤️', '🔥', '👏', '💃'] as const

export const DIAS_SEMANA = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
] as const

export const DIAS_ABREV = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const

// ---- Pedidos de música (Modo DJ, migração 029) ----

/** Uma música como o app guarda e mostra (vem da busca do Spotify). */
export interface FaixaSpotify {
  uri: string
  titulo: string
  artista: string
  capa_url: string | null
  duracao_ms: number
}

/** O player do DJ para o Modo Resistência: qual música e em que ponto. */
export interface PlayerAgora {
  faixa: FaixaSpotify | null
  progresso_ms: number
  tocando: boolean
}

export type StatusPedido = 'esperando' | 'enviado' | 'tocou' | 'cancelado'

/** Um pedido da noite, com quem pediu. */
export interface PedidoMusica extends FaixaSpotify {
  id: string
  noite: string
  user_id: string
  nome: string
  avatar_url: string | null
  pedido_em: string
  status: StatusPedido
  /** Quando o loop mandou para a fila do Spotify (null = ainda esperando). */
  enviado_em: string | null
}

/** Pedido esperando, com o lugar dele no rodízio (1 = o próximo). */
export interface PedidoNaFila extends PedidoMusica {
  rodada: number
  posicao: number
}

/** A sessão de DJ aberta (no máximo uma no projeto). */
export interface SessaoDJ {
  id: string
  dj_user_id: string
  dj_nome: string
  noite: string
  aberta_em: string
  aviso: 'sem_aparelho' | 'sem_premium' | null
  /**
   * Quando os pedidos fecham sozinhos (migração 034). null = até o DJ
   * desligar — e é o que vem de um banco sem a migração.
   */
  fecha_em: string | null
  /** O que o loop viu tocando na última passada. */
  tocando: {
    titulo: string
    artista: string
    capa_url: string | null
    pedido_id: string | null
    pedido_por: string | null
    /** Foto de quem pediu, para aparecer junto do nome. */
    pedido_por_avatar: string | null
  } | null
  atualizado_em: string | null
}

/** A conexão Spotify de quem está logado, sem as chaves. */
export interface ConexaoDJ {
  conectado: boolean
  spotify_nome: string | null
  plano: string | null
}

/** Quem tem o cargo de DJ 💿 (migração 033). */
export interface PessoaDJ {
  id: string
  nome: string
  avatar_url: string | null
}

export type ResultadoConexao = 'ok' | 'sem_premium' | 'nao_liberado'

export type ResultadoLigarDJ =
  | { tipo: 'ligado' }
  | { tipo: 'ocupado'; dj_nome: string }

// ---- Trilha de vídeo-aulas (migração 036) ----
export type NivelTrilha = 'iniciante' | 'intermediario' | 'avancado'

export interface PassoTrilha {
  id: string
  nivel: NivelTrilha
  ordem: number
  nome: string
  /** IDs de 11 caracteres do YouTube. */
  video_frente: string | null
  video_condutor: string | null
  video_conduzida: string | null
  dica: string | null
  /** Perfis de quem ensinou o passo (foto e nome aparecem no vídeo). */
  professores_ids: string[]
  pode_chave: boolean
}

export type PassoTrilhaInput = Omit<PassoTrilha, 'id'> & { id?: string }

/**
 * Aula de conceito, sem vídeo (migração 039). Ocupa uma semana na
 * sequência do nível; não aparece na trilha nem conta para chaves.
 */
export interface AulaSemVideo {
  id: string
  nivel: NivelTrilha
  /** Posição na sequência do nível: a aula nº N é a N-ésima aula da turma. */
  ordem: number
  nome: string
  descricao: string | null
}

export type AulaSemVideoInput = Omit<AulaSemVideo, 'id'> & { id?: string }

/** Regras das chaves, editáveis pela organização (tabela `trilha_regras`). */
export interface RegrasTrilha {
  pontos_por_chave: number
  /** Pontos de chave por noite de presença no desafio principal. */
  peso_presenca: number
  /** Pontos de chave por ponto de parceria (carta da Forródex). */
  peso_parceria: number
  /** O k-ésimo passo à frente da turma custa k × isto. */
  preco_por_passo: number
}

/** O mínimo de um perfil para mostrar foto e nome. */
export interface PerfilResumo {
  id: string
  nome: string
  avatar_url: string | null
}

export interface LiberacaoTrilha {
  passo_id: string
  criado_em: string
  /** Chaves pagas (1, 2, 4…). */
  custo: number
}
