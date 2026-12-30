import type {
  AcaoFila,
  FilaNivelamento,
  MinhasFichas,
  Nivelamento,
  NivelamentoInput,
  NivelamentoPerfil,
  Notas,
  ResultadoNivelamento,
  Veredito,
} from './nivelamento'
import type { ItemPlano, ItemPlanoInput, ItemSolto, Planejamento } from './planejamento'
import type { Coordenada } from './geo'
import type { EventoDivulgacao, TipoEventoDivulgacao } from './metricasDivulgacao'
import type { MusicaTocada } from './retrospectiva'
import type { PessoaMatricula } from './matricula'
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
  CheckinComReacoes,
  CheckinFavorito,
  Comment,
  ConexaoDJ,
  ConfirmacaoPresenca,
  ConvidadoDesafio,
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
} from './types'

/**
 * O cadastro já entrou, ou parou esperando o clique no e-mail?
 *
 * Depende de uma chave do painel do Supabase ("Confirm email"), não do
 * código — por isso é um resultado, e não uma constante. O app precisa
 * funcionar dos dois jeitos: se um dia a chave virar, nada aqui quebra.
 */
export type ResultadoCadastro = 'entrou' | 'confirmar'

/**
 * A troca de e-mail já valeu, ou espera confirmação no endereço novo?
 * Mesma história: quem decide é o painel.
 */
export type ResultadoTrocaEmail = 'trocado' | 'confirmar'

/**
 * Erro de login de quem ainda não clicou no link de confirmação.
 *
 * Vira um tipo próprio porque a tela reage diferente: em vez de só
 * mostrar o recado, ela oferece reenviar o e-mail.
 */
export class EmailNaoConfirmado extends Error {
  constructor(readonly email: string) {
    super('Confirme seu e-mail antes de entrar — o link está na sua caixa de entrada.')
    this.name = 'EmailNaoConfirmado'
  }
}

/**
 * Camada de dados única do app. Duas implementações:
 *  - SupabaseApi: produção (auth, Postgres, storage, realtime)
 *  - DemoApi: modo demonstração sem backend (localStorage) — usado
 *    automaticamente quando VITE_SUPABASE_URL não está configurada.
 */
export interface ForroApi {
  readonly mode: 'demo' | 'supabase'

  // ---- Autenticação (telefone + senha) ----
  getSessionUserId(): Promise<string | null>
  onAuthChange(cb: (userId: string | null) => void): () => void
  /**
   * Entra com e-mail + senha.
   *
   * Aceita telefone só pelas contas anteriores ao e-mail, que seguem no
   * endereço sintético — e esse é calculado a partir do número, sem
   * consulta nenhuma. Traduzir telefone em e-mail de verdade exigiria
   * uma consulta pública (quem vai entrar não tem sessão), que viraria
   * um jeito de descobrir o e-mail de qualquer aluno pelo número. Essa
   * porta some sozinha conforme as contas antigas cadastram e-mail.
   */
  signInTelefone(identificador: string, senha: string): Promise<void>
  /**
   * Primeiro acesso: cria a conta se o telefone estiver na lista de
   * chamada. Nome e turma vêm da lista automaticamente.
   *
   * O e-mail vira o e-mail da conta: é com ele que a pessoa passa a
   * entrar e é para ele que vai o link de recuperação de senha. O
   * telefone continua sendo o que libera o cadastro (é a chave da lista
   * de chamada), mas deixa de ser o identificador do login.
   *
   * Devolve 'confirmar' quando o Supabase está exigindo o clique no
   * e-mail: a conta existe, mas a sessão só nasce depois disso.
   *
   * `nome` é o que a pessoa digitou quando a lista de chamada não
   * trouxe nome nenhum para o telefone dela. Quando a lista tem o nome,
   * a tela nem pergunta e ele vai vazio.
   */
  signUpTelefone(
    telefone: string,
    email: string,
    senha: string,
    nome?: string,
  ): Promise<ResultadoCadastro>
  /**
   * Manda de novo o e-mail de confirmação de cadastro. Serve para quem
   * não recebeu, apagou sem querer ou deixou o link expirar.
   */
  reenviarConfirmacao(email: string): Promise<void>
  /**
   * Registra o aceite do aviso de privacidade para quem já tem conta.
   *
   * Quem se cadastra depois da exigência aceita na própria tela de
   * cadastro, e o registro nasce junto da conta. Isto é para as contas
   * anteriores, que nunca passaram por essa tela.
   */
  aceitarTermos(): Promise<void>
  /**
   * Dispara o e-mail de recuperação de senha. Não diz se a conta
   * existe: responder isso transformaria a tela num verificador de
   * quem é do projeto.
   */
  solicitarResetSenha(email: string): Promise<void>
  /** Define a senha nova (na sessão aberta pelo link do e-mail). */
  definirNovaSenha(senha: string): Promise<void>
  /** Troca a senha de quem está logado. */
  trocarSenha(senha: string): Promise<void>
  /**
   * Cadastra ou troca o e-mail de recuperação de quem está logado.
   *
   * Devolve 'confirmar' quando o endereço novo ainda precisa do clique:
   * até lá o login continua sendo pelo e-mail (ou telefone) antigo, e a
   * tela não pode dizer que já trocou.
   */
  trocarEmail(email: string): Promise<ResultadoTrocaEmail>
  /** Consulta pré-cadastro: o telefone está na lista? Já tem conta? */
  telefoneNaLista(
    telefone: string,
  ): Promise<{ existe: boolean; nome: string | null; jaTemConta: boolean }>
  signOut(): Promise<void>
  /** Só no modo demo: cria organizador(a) sem passar pela lista. */
  demoSignUpOrganizador(
    nome: string,
    telefone: string,
    senha: string,
  ): Promise<void>

  // ---- Perfil ----
  getProfile(id: string): Promise<Profile | null>
  /**
   * Todos os perfis para a busca do aluno — SEM telefone. Não use
   * listProfiles() aqui: aquela é do painel e traz o número de todo
   * mundo, que não tem por que ir parar no aparelho de cada aluno.
   */
  listPerfisPublicos(): Promise<PerfilPublico[]>
  getMyRole(): Promise<Papel>
  updateProfile(patch: { nome?: string; avatarBlob?: Blob }): Promise<void>

  // ---- Feed / check-ins ----
  /**
   * Página do feed, da mais nova para a mais antiga.
   *
   * `antesDe` é a data do último item já carregado — paginação por
   * cursor, e não por deslocamento: como o feed recebe publicações
   * novas o tempo todo, um `offset` faria repetir ou pular itens quando
   * alguém postasse entre uma página e outra.
   */
  getFeed(opcoes?: { limite?: number; antesDe?: string }): Promise<FeedItem[]>
  /**
   * Uma publicação específica, fora da paginação do feed — é o que uma
   * notificação abre. `null` se o check-in não existe mais (denúncia
   * removida etc.). A foto em si pode já ter sido arquivada pela
   * retenção; quem chama trata isso, `getCheckin` só busca o registro.
   */
  getCheckin(id: string): Promise<FeedItem | null>
  /** Notifica quando o feed muda (realtime). Retorna unsubscribe. */
  subscribeFeed(cb: () => void): () => void
  /**
   * `coords` só é usada para validar desafios com trava de local, e não
   * é guardada em lugar nenhum — o que fica salvo é apenas em quais
   * desafios a foto valeu. Null = aluno negou o GPS: a foto entra no
   * feed, mas não valida desafio com local.
   */
  createCheckin(
    foto: Blob,
    legenda: string,
    coords?: Coordenada | null,
  ): Promise<void>
  deleteCheckin(id: string): Promise<void>
  /**
   * Troca a legenda de um check-in próprio (só a legenda — a foto e a
   * data não mudam). Vazia remove a legenda.
   */
  editarLegenda(checkinId: string, legenda: string): Promise<void>
  toggleReaction(checkinId: string, tipo: string): Promise<void>
  getComments(checkinId: string): Promise<Comment[]>
  addComment(checkinId: string, texto: string): Promise<void>
  deleteComment(id: string): Promise<void>
  reportCheckin(checkinId: string, motivo: string): Promise<void>
  /**
   * Anota o que a pessoa fez com uma oferta do card de divulgação
   * (migração 046). Sempre em nome de quem está logado.
   */
  registrarEventoDivulgacao(divulgacao: string, evento: TipoEventoDivulgacao): Promise<void>
  /**
   * Check-ins de qualquer aluno (usado no próprio perfil e no público).
   *
   * Vem com `locais` — em quais desafios a foto valeu no local — porque
   * é o que decide se ela conta como presença (ver `lib/presenca.ts`).
   * Quem só quer saber "já postei hoje" pode ignorar o campo.
   */
  checkinsDe(
    userId: string,
  ): Promise<
    { criado_em: string; locais: string[]; presencaAnulada: boolean }[]
  >
  /**
   * Check-ins de um período com a contagem de reações — é o que a
   * retrospectiva usa para achar a foto mais curtida. Consulta à parte
   * porque `checkinsDe` é chamada em toda abertura de perfil e não
   * precisa carregar isso.
   */
  checkinsComReacoes(
    userId: string,
    desdeISO: string,
  ): Promise<CheckinComReacoes[]>
  /**
   * Marca/desmarca um check-in próprio como favorito. Favoritos ficam
   * numa galeria no perfil e escapam da política de retenção de fotos.
   * Erro se passar de LIMITE_FAVORITOS no semestre da foto (`periodoDe`).
   */
  setFavorito(checkinId: string, favorito: boolean): Promise<void>
  /** Galeria de favoritos de alguém (própria ou de outro aluno). */
  favoritosDe(userId: string): Promise<CheckinFavorito[]>
  /**
   * Os mesmos favoritos, mas como publicações inteiras (reações,
   * comentários, autor) — é o que a tela de favoritos rola como feed.
   */
  favoritosCompletosDe(userId: string): Promise<FeedItem[]>

  // ---- Desafios (competição de presença) ----
  listChallenges(): Promise<Challenge[]>
  getChallenge(id: string): Promise<Challenge | null>
  /** Cria ou edita; devolve o id do desafio. */
  saveChallenge(data: ChallengeInput): Promise<string>
  deleteChallenge(id: string): Promise<void>
  /**
   * Liga ou desliga a Forródex num desafio (organizador). Não move
   * sozinha: se outro desafio já está com ela, recusa dizendo qual —
   * a organização desliga lá primeiro.
   */
  definirForrodex(challengeId: string, ligado: boolean): Promise<void>
  /**
   * Esconde (ou revela) o ranking do desafio para os alunos, até a
   * cerimônia de premiação. Só a organização. `encerrarSemestre` revela
   * todos.
   */
  definirRankingOculto(challengeId: string, oculto: boolean): Promise<void>
  /** Qual outro desafio já está com a Forródex. null = nenhum. */
  desafioComForrodex(excetoId?: string): Promise<{ id: string; titulo: string } | null>
  /**
   * Período do desafio a que a Forródex está presa.
   * null = Forródex do semestre (nenhum preso, ou migração 035 não rodou).
   */
  recorteForrodex(): Promise<RecorteForrodex | null>
  /**
   * Parceiros de alguém dentro de um desafio, com a MESMA regra do
   * ranking de Parcerias: dupla confirmada numa noite que valeu para a
   * pessoa no desafio, com o parceiro inscrito ou não. `noites` conta
   * só essas noites. É o que a Forródex presa ao desafio mostra, para
   * os dois números baterem.
   */
  parceirosNoDesafio(challengeId: string, userId: string): Promise<ParceiroDanca[]>
  joinChallenge(id: string): Promise<void>
  leaveChallenge(id: string): Promise<void>
  /**
   * Ranking de UMA modalidade do desafio (ver `Modalidade`).
   *
   * Sempre devolve todos os membros, inclusive com 0 — quem entrou
   * aparece na lista mesmo sem ter pontuado ainda. Sem `modalidade`,
   * assume `checkin`, que é como o desafio sempre funcionou.
   */
  getRanking(
    challenge: Challenge,
    modalidade?: Modalidade,
  ): Promise<RankingEntry[]>
  /** Adiciona alguém a um desafio (organizador) — usado nos restritos. */
  addMembroDesafio(challengeId: string, userId: string): Promise<void>
  removeMembroDesafio(challengeId: string, userId: string): Promise<void>
  /** Convidados por telefone que ainda não criaram conta. */
  listConvidados(challengeId: string): Promise<ConvidadoDesafio[]>
  removeConvidado(challengeId: string, telefone: string): Promise<void>
  /**
   * Importa a lista de ingressos: quem já tem conta entra no desafio na
   * hora; quem não tem fica como convidado e entra sozinho ao se
   * cadastrar (a festa é aberta, nem todo comprador é do projeto).
   */
  importarConvidados(
    challengeId: string,
    linhas: { nome: string; telefone: string }[],
  ): Promise<{ adicionados: number; pendentes: number; jaEstavam: number }>
  // ---- Desafio de ingresso (migração 043) ----
  /**
   * Gera o segredo que liga a planilha ao desafio (organizador). O texto
   * só aparece aqui, uma vez; gerar de novo invalida o anterior.
   */
  gerarSegredoIngresso(desafioId: string): Promise<string>
  /** Resumo da última sincronização da planilha. null = nunca sincronizou. */
  statusSincronizacao(desafioId: string): Promise<StatusSincronizacao | null>
  /**
   * Confirma a remoção que a trava segurou. `esperado` é o número de
   * remoções travadas que o painel mostrou; se a lista mudou, recusa.
   * Devolve quantas pessoas saíram.
   */
  confirmarRemocoesIngresso(desafioId: string, esperado: number): Promise<number>
  /** Distintivos de ingresso de um perfil (derivados, nada é gravado). */
  ingressosDoPerfil(userId: string): Promise<IngressoPerfil[]>
  /**
   * Corrige à mão se a pessoa esteve na festa (organizador). null remove
   * a correção e volta ao automático.
   */
  marcarPresencaIngresso(
    desafioId: string,
    userId: string,
    esteve: boolean | null,
  ): Promise<void>
  /**
   * Quem do clube (desafio de ingresso) marcou presença, já com as
   * correções da organização. Qualquer pessoa logada lê. null quando o
   * banco ainda não tem a função: a tela cai no ranking.
   */
  presencasDoClube(desafioId: string): Promise<Set<string> | null>
  /** Correções manuais de presença do desafio: user_id -> esteve (organizador). */
  correcoesPresencaIngresso(desafioId: string): Promise<Map<string, boolean>>
  /** Em quantos desafios um aluno entrou (estatística do perfil). */
  contarDesafios(userId: string): Promise<number>

  // ---- Agenda ----
  listEvents(): Promise<AgendaEvent[]>
  saveEvent(e: AgendaEventInput): Promise<void>
  deleteEvent(id: string): Promise<void>
  /**
   * Feriados/cancelamentos: suspendem a(s) aula(s) recorrente(s) numa
   * data específica (ex.: feriado nacional, professor ausente).
   */
  listFeriados(): Promise<Feriado[]>
  saveFeriado(f: FeriadoInput): Promise<void>
  deleteFeriado(id: string): Promise<void>
  /**
   * O oposto do feriado: o espaço abriu mais cedo que o normal naquele
   * dia (ex.: uma aula anterior foi cancelada). Adianta o início da
   * janela dos desafios — nunca atrasa nem cria janela nova.
   */
  listAberturas(): Promise<AberturaAntecipada[]>
  saveAbertura(a: AberturaAntecipadaInput): Promise<void>
  deleteAbertura(id: string): Promise<void>
  /**
   * Quem confirmou presença nas datas pedidas. Traz nome e avatar
   * porque a graça é ver as caras de quem vai, não só a contagem.
   */
  confirmacoesDe(datas: string[]): Promise<ConfirmacaoPresenca[]>
  /** Confirma ou desmarca a própria presença numa ocorrência. */
  confirmarPresenca(
    eventoId: string,
    data: string,
    vai: boolean,
  ): Promise<void>

  // ---- Duplas de dança ----
  /**
   * Quem mais fez check-in naquele dia, já dizendo quem eu marquei.
   * É a grade de rostos que aparece depois do check-in.
   *
   * Lista vazia se EU não tiver check-in nesse dia — sem co-presença
   * minha não existe candidato válido, e a marcação seria recusada de
   * qualquer forma (ver `marcarDupla`).
   */
  /** Quem fez check-in na noite `data` (dia da noite), do mais recente ao mais antigo. */
  presentesDaNoite(data: string): Promise<PresenteNoite[]>
  parceirosPossiveis(data: string): Promise<ParceiroPossivel[]>
  /**
   * Marca que dancei com alguém. O banco exige que os dois tenham
   * check-in no dia e confirma sozinho se o outro já tinha marcado.
   */
  marcarDupla(parceiroId: string, data: string): Promise<void>
  /** Desfaz a marcação — vale para quem marcou e para quem foi marcado. */
  desmarcarDupla(parceiroId: string, data: string): Promise<void>
  /**
   * Pares confirmados de alguém.
   *
   * Sem `desde`: histórico completo — é o que alimenta o card do
   * perfil e o distintivo de rodízio, que são conquistas que não
   * fazem sentido zerar a cada semestre. Com `desde` (ISO): só as
   * noites dentro do período — é o que a retrospectiva usa, para não
   * herdar duplas de semestres já encerrados. `ate` (data ou ISO)
   * fecha o período no fim — é o recorte da Forródex presa a um desafio.
   */
  parceirosDe(userId: string, desde?: string, ate?: string): Promise<ParceiroDanca[]>

  // ---- Caça aos professores (migração 041) ----
  /** Função de dança de quem está sem turma. Só a própria pessoa ou a organização. */
  definirPapelPrincipal(userId: string, papel: PapelDanca | null): Promise<void>
  // ---- Destaques do perfil (migração 042) ----
  /**
   * Chaves dos distintivos em destaque, em ordem (ver `lib/destaques.ts`).
   * null = nunca escolheu; undefined = indisponível (banco sem a 042).
   */
  destaquesDe(userId: string): Promise<string[] | null | undefined>
  /** Salva os destaques do próprio perfil (até 3). null = volta ao automático. */
  definirDestaques(chaves: string[] | null): Promise<void>

  /**
   * Duplas confirmadas de todo mundo no período (`desde` ISO ou null =
   * desde sempre; `ate` data ou ISO). Uma linha por dupla-noite.
   */
  duplasConfirmadasEntre(
    desde: string | null,
    ate: string,
  ): Promise<{ de_user: string; para_user: string }[]>
  /** Caças de semestres encerrados da pessoa, a mais recente primeiro; [] sem a 041. */
  cacaCongeladaDe(userId: string): Promise<CacaCongelada[]>
  /** Turmas que a pessoa concluiu, a mais recente primeiro; [] sem a 049. */
  formaturasDe(userId: string): Promise<Formatura[]>
  /** Cargos da pessoa em semestres encerrados, o mais recente primeiro; [] sem a 050. */
  equipeDe(userId: string): Promise<CargoDoSemestre[]>
  /** Congela a caça do semestre que acaba de fechar. Só a organização. */
  guardarCacaDoSemestre(p: {
    inicio: string | null
    equipe: { user_id: string; papel: PapelDanca }[]
    resultados: {
      user_id: string
      nivel: number
      pegos: number
      meta: number
      total_equipe: number
    }[]
  }): Promise<void>

  // ---- Trilha de vídeo-aulas (migração 036) ----
  /** Todos os passos de todos os níveis (poucas dezenas de linhas). */
  listPassosTrilha(): Promise<PassoTrilha[]>
  /** Cria (sem `id`) ou atualiza um passo. Professores e organização. */
  salvarPassoTrilha(p: PassoTrilhaInput): Promise<void>
  removerPassoTrilha(id: string): Promise<void>
  /** Aulas sem vídeo de todos os níveis; [] sem a migração 039. */
  listAulasSemVideo(): Promise<AulaSemVideo[]>
  /** Cria (sem `id`) ou atualiza uma aula sem vídeo. Professores e organização. */
  salvarAulaSemVideo(a: AulaSemVideoInput): Promise<void>
  removerAulaSemVideo(id: string): Promise<void>

  // ---- Planejamento do semestre (migração 052), só para a organização ----
  listPlanejamentos(): Promise<Planejamento[]>
  /** Tudo o que foi decidido num planejamento; o resto é calculado (lib/planejamento.ts). */
  listItensPlano(planejamentoId: string): Promise<ItemPlano[]>
  /** Cria o período já com os itens de partida. Devolve o id. */
  criarPlanejamento(p: Omit<Planejamento, 'id'>, itens: ItemSolto[]): Promise<string>
  /** Muda nome e período. */
  salvarPlanejamento(p: Planejamento): Promise<void>
  /** Apaga o planejamento com tudo o que tem dentro. */
  removerPlanejamento(id: string): Promise<void>
  /** Cria (sem `id`) ou atualiza um item. */
  salvarItemPlano(item: ItemPlanoInput): Promise<void>
  /** Tirar uma turma leva junto as trocas e a escala dela. */
  removerItemPlano(id: string): Promise<void>

  // ---- Dia do nivelamento (migração 053) ----
  /** Os recentes e os de que participei, com a minha situação; [] sem a 053. */
  listNivelamentos(): Promise<Nivelamento[]>
  /** Inscreve ou, se já inscrito, troca a função. */
  inscreverNivelamento(exameId: string, papel: PapelDanca): Promise<void>
  desistirNivelamento(inscricaoId: string): Promise<void>
  /** Aceita ou recusa o convite para o exame final; dá para mudar de ideia. */
  responderConvite(inscricaoId: string, vai: boolean): Promise<void>
  /** Organização: chama alguém para o exame final; `papel` nulo cancela o convite. */
  convidarExameFinal(exameId: string, userId: string, papel: PapelDanca | null): Promise<void>
  /** Minha ficha avaliada (depois de liberada) ou a de quem avaliei. */
  resultadoNivelamento(inscricaoId: string): Promise<ResultadoNivelamento>
  nivelamentosDoPerfil(userId: string): Promise<NivelamentoPerfil[]>
  /** Mesa: a fila inteira. Para a organização, vem também o veredito. */
  filaNivelamento(id: string): Promise<FilaNivelamento>
  /** Chama o próximo (ou a pessoa indicada) e sorteia a banca. Devolve a inscrição. */
  chamarNivelamento(exameId: string, inscricaoId?: string): Promise<string>
  moverNaFila(inscricaoId: string, acao: AcaoFila): Promise<void>
  /** Mesa: inscreve alguém na mão. No dia, já entra na fila. No exame final, só a organização. */
  adicionarNaFila(exameId: string, userId: string, papel: PapelDanca): Promise<void>
  /** Examinador: quem avalio e avaliei. */
  minhasFichasNivelamento(id: string): Promise<MinhasFichas>
  /** Soma as notas às já guardadas. `observacao` nula = não mexe. */
  salvarFichaNivelamento(
    inscricaoId: string,
    notas: Notas,
    observacao: string | null,
    enviar: boolean,
  ): Promise<void>
  decidirNivelamento(inscricaoId: string, veredito: Veredito): Promise<void>
  /** Mesa: acaba um exame e o próximo começa; false reabre. */
  encerrarExame(exameId: string, encerrar: boolean): Promise<void>
  /** Examinador: entra no sorteio ou faz uma pausa. */
  disponivelNivelamento(id: string, disponivel: boolean): Promise<void>
  /** Organização: cria (sem `id`) ou atualiza. Devolve o id. */
  salvarNivelamento(n: NivelamentoInput): Promise<string>
  removerNivelamento(id: string): Promise<void>
  /** Põe no grupo de um nível e dá o cargo; `papeis` vazio tira do grupo. */
  definirExaminador(exameId: string, userId: string, papeis: PapelDanca[]): Promise<void>
  /** Monta uma dupla fixa; com `numero`, troca alguém da que já existe. */
  definirDupla(exameId: string, condutorId: string, conduzidoId: string, numero?: number): Promise<void>
  definirMesa(id: string, userIds: string[]): Promise<void>
  /** Mostra o resultado aos alunos; false recolhe. */
  liberarNivelamento(id: string, liberar: boolean): Promise<void>

  /** Nível e primeira aula da trilha de uma turma. */
  definirTrilhaDaTurma(turma: string, nivel: NivelTrilha | null, inicio: string | null): Promise<void>
  /** Passos que EU liberei com chave. */
  minhasLiberacoes(): Promise<LiberacaoTrilha[]>
  /**
   * Gasta `custo` chaves (1, 2, 4… conforme o passo está à frente da
   * turma, ver `situacaoDoNivel`). O banco recusa sem saldo.
   */
  liberarPassoComChave(passoId: string, custo: number): Promise<void>
  /**
   * Até que nível vai o acervo da trilha de quem está sem turma (migração
   * 040). null = Iniciante (o padrão, e também sem a migração).
   */
  meuAcessoTrilha(): Promise<NivelTrilha | null>
  /** Níveis de acesso acima de Iniciante, por user_id (organizador). */
  listAcessosTrilha(): Promise<Record<string, NivelTrilha>>
  /** Muda o nível de acesso de um aluno; vale até o próximo encerramento (organizador). */
  setAcessoTrilha(userId: string, nivel: NivelTrilha): Promise<void>
  /**
   * Pontos de uma pessoa num desafio, com as MESMAS regras do ranking:
   * `presenca` = noites que valeram, `parcerias` = soma das cartas da
   * Forródex no desafio. É o que vira chave na trilha de vídeos.
   */
  pontosNoDesafioDe(challenge: Challenge, userId: string): Promise<{ presenca: number; parcerias: number }>
  /** Nome e foto de algumas pessoas (professores dos passos). */
  perfisResumo(ids: string[]): Promise<PerfilResumo[]>
  /** Regras das chaves (padrão se a migração 036 não rodou). */
  regrasTrilha(): Promise<RegrasTrilha>
  /** Só a organização. */
  salvarRegrasTrilha(r: RegrasTrilha): Promise<void>

  // ---- Notificações ----
  /**
   * Curtidas, comentários, marcações e convites que apontam para mim.
   *
   * Sem `opcoes`, devolve o comportamento antigo (um lote generoso, sem
   * cursor) — é o que `contarNaoLidas` precisa, já que "não lidas" é
   * sobre tudo que existe, não só a primeira página. Com `limite` e
   * `antesDe`, pagina como o feed: pega a próxima fatia mais antiga que
   * o cursor.
   */
  listNotificacoes(opcoes?: {
    limite?: number
    antesDe?: string
  }): Promise<Notificacao[]>
  /** Quantas são mais novas que a última vez que abri o painel. */
  contarNaoLidas(): Promise<number>
  /**
   * Carimba o painel como visto agora. Devolve o carimbo ANTERIOR (null
   * se nunca abriu), que é o que diz quais avisos eram novos.
   */
  marcarNotificacoesVistas(): Promise<string | null>

  // ---- Organizador ----
  getAttendance(inicioISO: string, fimISO: string): Promise<AttendanceRow[]>
  /**
   * Liga/desliga a presença de um check-in (organizador).
   *
   * É a revisão humana das fotos, que faz o papel que a trava de GPS
   * não conseguiu: a foto continua no feed e só o ponto sai.
   * Reversível de propósito — a decisão é sobre uma pessoa, não sobre
   * um dado. Ver migração 026.
   */
  anularPresenca(checkinId: string, anulada: boolean): Promise<void>
  listReports(): Promise<Report[]>
  /** Tudo o que foi anotado no card de divulgação (organizador). */
  eventosDivulgacao(): Promise<EventoDivulgacao[]>
  resolveReport(id: string, removerPost: boolean): Promise<void>
  listAlunosCadastrados(): Promise<AlunoCadastrado[]>
  saveAlunoCadastrado(a: {
    nome: string
    telefone: string
    /** null/'' = veterano sem turma no semestre. */
    turma: string | null
    papel_danca: PapelDanca | null
  }): Promise<void>
  deleteAlunoCadastrado(id: string): Promise<void>
  /**
   * Matrícula do semestre a partir do CSV.
   *
   * Substitui o antigo `importAlunos`, que só escrevia na lista de
   * chamada — e por isso não fazia nada por quem já tinha conta, já que
   * a chamada só é lida na criação do cadastro. Aqui cada pessoa vai
   * para o lugar certo: quem tem conta tem as turmas do PERFIL
   * trocadas; quem não tem, a linha da CHAMADA.
   *
   * Recebe o plano já montado (`planejarMatricula`) porque é exatamente
   * o que o organizador conferiu na tela antes de confirmar.
   */
  matricularAlunos(
    plano: PessoaMatricula[],
  ): Promise<{ perfis: number; chamada: number }>
  /**
   * Tira da lista de chamada quem já criou conta. Não mexe no acesso
   * nem nas turmas: a chamada só vale na hora do cadastro, então essas
   * linhas já cumpriram o papel delas.
   */
  limparChamadaComConta(): Promise<number>
  /**
   * Fim de semestre: tira TODOS os alunos do app das turmas, sem tocar
   * em contas, pontos ou check-ins. Serve para rodar antes de importar
   * a matrícula nova — quem não voltar em nenhuma planilha simplesmente
   * fica sem turma, que é a situação de quem terminou o curso e
   * continua frequentando.
   *
   * Zera também quem DÁ AULA em cada turma (`addTurmaEnsino`), pelo
   * mesmo motivo: a equipe muda bastante de um semestre para o outro.
   * Isso é remarcado na mão no painel, não vem em planilha.
   *
   * Devolve quantas pessoas perderam algum vínculo de turma.
   */
  encerrarSemestre(): Promise<number>
  /**
   * O semestre está encerrado? É o estado em que NINGUÉM tem turma —
   * exatamente o que `encerrarSemestre` produz e a matrícula desfaz.
   *
   * Deriva do banco em vez de guardar uma bandeira: uma bandeira
   * poderia divergir do que aconteceu de fato (alguém apagar turmas na
   * mão, uma matrícula parcial), e aqui não tem como.
   */
  semestreEncerrado(): Promise<boolean>
  /**
   * Início do semestre atual: a data do último "Encerrar semestre".
   * `null` se isso nunca aconteceu — aí quem chama cai para a data de
   * criação da própria conta. É o que a retrospectiva usa em vez de
   * chutar pelo calendário (1º de janeiro / 1º de julho), que não tem
   * relação com quando as turmas do projeto de fato começam.
   */
  inicioSemestreAtual(): Promise<string | null>
  /**
   * Todas as datas de "Encerrar semestre", em ordem cronológica. A
   * retrospectiva usa as duas últimas: ela só aparece com o semestre
   * encerrado, então o período dela vai do penúltimo ao último.
   */
  encerramentosDeSemestre(): Promise<string[]>
  listProfiles(): Promise<Profile[]>
  /** Adiciona um vínculo turma+papel a um aluno (organizador). */
  addTurmaAluno(
    userId: string,
    turma: string,
    papel: PapelDanca | null,
  ): Promise<void>
  /** Remove um vínculo de turma de um aluno (organizador). */
  removeTurmaAluno(userId: string, turma: string): Promise<void>
  /**
   * Marca que alguém DÁ AULA numa turma (organizador). Não matricula:
   * é o vínculo que faz a turma aparecer na aba "Minhas turmas" do feed
   * de quem ensina, sem contar como aluno em ranking, distintivo de
   * turma ou lista de chamada.
   *
   * `encerrarSemestre` limpa estes vínculos junto com as matrículas: a
   * equipe do projeto tem rotatividade alta entre semestres, e um
   * vínculo que sobrevivesse sozinho deixaria ex-professor vendo o feed
   * da turma de quem assumiu. Ver migração 023.
   */
  addTurmaEnsino(userId: string, turma: string): Promise<void>
  removeTurmaEnsino(userId: string, turma: string): Promise<void>

  // ---- Turmas do semestre ----
  listTurmas(): Promise<Turma[]>
  saveTurma(nome: string): Promise<void>
  deleteTurma(id: string): Promise<void>

  // ---- Cargos do projeto ----
  listCargos(): Promise<Cargo[]>
  saveCargo(nome: string): Promise<void>
  deleteCargo(id: string): Promise<void>
  /** Dá um cargo a um aluno (organizador). */
  addCargoAluno(userId: string, cargo: string): Promise<void>
  removeCargoAluno(userId: string, cargo: string): Promise<void>
  /** Quem tem o cargo de DJ 💿 (no máximo 5, migração 033). */
  listDJs(): Promise<PessoaDJ[]>

  // ---- Distintivos personalizados ----
  /** Catálogo de distintivos que a organização pode conceder. */
  listDistintivos(): Promise<DistintivoDef[]>
  saveDistintivo(d: DistintivoDefInput): Promise<void>
  /** Apaga o distintivo do catálogo — remove também de quem já tinha. */
  deleteDistintivo(id: string): Promise<void>
  /** Quem já recebeu esse distintivo (pro painel gerenciar/revogar). */
  listRecebedores(distintivoId: string): Promise<DistintivoRecebedor[]>
  /** Concede um distintivo a um ou mais alunos de uma vez (ex.: top 3 de um desafio). */
  concederDistintivo(distintivoId: string, userIds: string[]): Promise<void>
  revogarDistintivo(distintivoId: string, userId: string): Promise<void>
  /** Distintivos personalizados que um aluno específico já recebeu. */
  distintivosDe(userId: string): Promise<Badge[]>

  // ---- Modo DJ e pedidos de música (migração 029) ----
  /** Situação da conexão Spotify de quem está logado — sem as chaves. */
  minhaConexaoDJ(): Promise<ConexaoDJ>
  /**
   * Termina a conexão OAuth: troca o `code` que o Spotify devolveu em
   * /spotify/conectado. A troca usa o Client Secret e por isso acontece
   * numa Edge Function.
   */
  conectarSpotify(code: string, redirectUri: string): Promise<ResultadoConexao>
  /** Apaga a conexão (e fecha a sessão de DJ aberta dessa pessoa). */
  desconectarSpotify(): Promise<void>
  /** A sessão de DJ aberta, ou null. No máximo uma no projeto. */
  sessaoDJAberta(): Promise<SessaoDJ | null>
  /** `assumir` = fechar a sessão de outro professor e abrir a minha. */
  ligarModoDJ(assumir: boolean): Promise<ResultadoLigarDJ>
  desligarModoDJ(): Promise<void>
  /** Quando os pedidos fecham sozinhos; null = até desligar (migração 034). */
  programarFechamentoDJ(fechaEm: string | null): Promise<void>
  /** Roda uma passada do loop agora (ao ligar), sem esperar o cron. */
  cutucarLoopDJ(): Promise<void>
  /**
   * Avisa quando a sessão de DJ muda — na prática, quando troca a
   * música que está tocando. Devolve a função que cancela a assinatura.
   *
   * É o único tempo real do Modo DJ, e é barato de propósito: o loop só
   * grava a sessão quando algo muda, então é um aviso por música.
   */
  assinarSessaoDJ(cb: () => void): () => void
  /**
   * Modo Resistência: o que o Spotify de quem chama está tocando, e em
   * que ponto. null = nenhum aparelho com o Spotify aberto.
   */
  playerAgora(): Promise<PlayerAgora | null>
  /** Dá play (retoma a música pausada). */
  playSpotify(): Promise<void>
  /** Busca no Spotify. Só ao enviar o formulário — nunca a cada tecla. */
  buscarMusicas(q: string): Promise<FaixaSpotify[]>
  pedirMusica(f: FaixaSpotify): Promise<void>
  cancelarPedido(id: string): Promise<void>
  /** Pedidos esperando da noite da sessão aberta, na ordem do rodízio. */
  filaDaNoite(): Promise<PedidoNaFila[]>
  /** Todos os pedidos não cancelados da noite (para o "já pedida hoje"). */
  pedidosDaNoite(): Promise<PedidoMusica[]>
  /** Quantos pedidos dessa pessoa de fato tocaram — o distintivo de DJ. */
  musicasTocadasDe(userId: string): Promise<number>
  /**
   * Os pedidos dessa pessoa que tocaram a partir de `desde` (ISO) — a
   * retrospectiva usa o início do semestre e escolhe a "música dela".
   */
  musicasTocadasDesde(userId: string, desde: string): Promise<MusicaTocada[]>

  // ---- Push (Fase 4) ----
  savePushSubscription(sub: PushSubscriptionJSON): Promise<void>
}

export function hasSupabaseEnv(): boolean {
  return Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY,
  )
}

let instance: ForroApi | null = null

export async function getApi(): Promise<ForroApi> {
  if (instance) return instance
  if (hasSupabaseEnv()) {
    const { SupabaseApi } = await import('./supabaseApi')
    instance = new SupabaseApi()
  } else {
    const { DemoApi } = await import('./demoApi')
    instance = new DemoApi()
  }
  return instance
}
