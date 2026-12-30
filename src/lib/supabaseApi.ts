import {
  avisosDeConvite,
  type AcaoFila,
  type FilaNivelamento,
  type MinhasFichas,
  type Nivelamento,
  type NivelamentoInput,
  type NivelamentoPerfil,
  type Notas,
  type ResultadoNivelamento,
  type Veredito,
} from './nivelamento'
import type { ItemPlano, ItemPlanoInput, ItemSolto, Planejamento } from './planejamento'
import { novoId } from './uuid'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { EmailNaoConfirmado, type ForroApi } from './api'
import {
  datasEmDobro,
  diasSuspensos,
  janelasNoDesafio,
  limitesDaNoite,
  mapaAberturas,
  pontosDePresenca,
  toISODate,
} from './dates'
import { cacaParaCongelar } from './caca'
import { MAX_DESTAQUES } from './destaques'
import { mensagemForrodexOcupada, pontosDeParcerias } from './forrodex'
import type { PessoaMatricula } from './matricula'
import { extensionFor } from './image'
import type { Coordenada } from './geo'
import type { EventoDivulgacao, TipoEventoDivulgacao } from './metricasDivulgacao'
import type { MusicaTocada } from './retrospectiva'
import { paginaDeAvisos } from './notificacoes'
import { noitesNaoAnuladas } from './presenca'
import { chaveDoConvite, ehEmail, synthEmail, telefonesIguais } from './phone'
import { VERSAO_TERMOS } from './termos'
import { REGRAS_PADRAO, videoDoYoutube } from './trilha'
import { NOME_PADRAO } from './nome'
import { CARGO_DJ } from './dj'
import { aplicarNoitesExtras, textosPadraoIngresso } from './ingresso'
import { MODALIDADES, PAGINA_FEED, turmaLabel } from './types'
import type {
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
  TurmaMembro,
  CacaCongelada,
  CargoDoSemestre,
  Formatura,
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
 * Para onde o link do e-mail traz a pessoa de volta.
 *
 * O endereço precisa estar em Authentication > URL Configuration >
 * Redirect URLs; fora da lista o Supabase ignora e joga na Site URL.
 * Como o app roda em localhost, na prévia da Vercel e em produção, sai
 * daqui de dentro do navegador em vez de virar variável de ambiente.
 */
const URL_CONFIRMADO = () => `${window.location.origin}/confirmado`
const URL_NOVA_SENHA = () => `${window.location.origin}/nova-senha`

/** Traduz mensagens comuns do Supabase Auth para o usuário final. */
function traduz(msg: string): string {
  const mapa: Record<string, string> = {
    'Invalid login credentials': 'Telefone ou senha incorretos',
    'User already registered':
      'Este telefone já tem conta — use a aba Entrar',
    'Password should be at least 6 characters':
      'A senha precisa ter pelo menos 6 caracteres',
    'Email not confirmed':
      'Confirme seu e-mail antes de entrar — o link está na sua caixa de entrada.',
  }
  if (mapa[msg]) return mapa[msg]
  // Limite de envio do GoTrue. O recado padrão só fala em "rate limit",
  // que não diz nada a quem está tentando entrar na aula.
  if (/rate limit|too many requests/i.test(msg)) {
    return (
      'Muitos e-mails pedidos de uma vez. Espere alguns minutos e tente ' +
      'de novo — se estiver na correria da aula, fale com a organização.'
    )
  }
  // Trava anti-spam por endereço: "you can only request this after N seconds"
  const espera = msg.match(/after (\d+) seconds/i)
  if (espera) {
    return `Acabamos de mandar um e-mail. Espere ${espera[1]} segundos para pedir outro.`
  }
  // O domínio do endereço sintético nunca existiu de verdade, e o
  // Supabase passou a validar isso. Quem tem conta antiga esbarra nele
  // ao trocar o e-mail, porque a troca confirma no endereço atual.
  if (/alunos\.forrodesegunda\.app.*invalid/i.test(msg)) {
    return (
      'Sua conta usa o endereço interno antigo, que o Supabase não aceita ' +
      'mais. A organização resolve em Authentication > Users, trocando seu ' +
      'e-mail por lá — depois é só entrar com ele.'
    )
  }
  // Tabela/coluna nova que ainda não foi criada no banco em produção
  if (msg.includes('schema cache') || /column .* does not exist/.test(msg)) {
    return (
      'Falta rodar a migração do banco. No Supabase: SQL Editor → cole o ' +
      'arquivo mais recente de supabase/migracoes → Run, e depois ' +
      'Project Settings → API → Reload schema cache.'
    )
  }
  return msg
}

/**
 * Fatia uma lista em lotes. Filtros `.in(...)` do PostgREST viajam na
 * URL: com 300 alunos de uma vez o endereço passaria de 10 KB e
 * apanharia de proxy pelo caminho.
 */
function emLotes<T>(itens: T[], tamanho: number): T[][] {
  const lotes: T[][] = []
  for (let i = 0; i < itens.length; i += tamanho) {
    lotes.push(itens.slice(i, i + tamanho))
  }
  return lotes
}

/**
 * Teto de linhas que o PostgREST devolve numa resposta quando ninguém
 * pede página nenhuma (Project Settings → API → "Max rows", 1000 por
 * padrão). O corte é SILENCIOSO: nada de erro, nada de aviso — a lista
 * chega mais curta e o app segue contando como se fosse inteira.
 */
const PAGINA_POSTGREST = 1000

/**
 * Traz TODAS as linhas de uma consulta, página por página.
 *
 * Foi o corte silencioso acima que fez o rodízio "perder ponto com o
 * passar dos dias": o ranking buscava as duplas confirmadas do desafio
 * inteiro numa consulta só, e uma dupla confirmada são duas linhas —
 * com 40 pessoas marcando 4 parceiros por noite, a milésima linha chega
 * na segunda semana. Dali em diante cada noite nova empurrava linhas
 * antigas para fora da resposta (sem `order`, o banco escolhe quais), e
 * parceiros que já tinham contado sumiam da soma. Presença demorava
 * mais a sentir (é uma linha por foto), mas ia pelo mesmo caminho.
 *
 * `monta(de, ate)` recebe o intervalo (inclusivo, base 0) e devolve a
 * consulta já com `.range(de, ate)`. A consulta PRECISA ter uma ordem
 * total (`.order('id')` basta): sem isso, o banco pode repetir uma
 * linha numa página e omitir outra na seguinte.
 *
 * `data: unknown` de propósito: o tipo que o supabase-js infere para um
 * select com relações vem cheio de `any`/erro de parse, e é o chamador
 * quem sabe o formato — como já faz com `as` nas outras consultas.
 */
export async function todasAsLinhas<T>(
  monta: (
    de: number,
    ate: number,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const linhas: T[] = []
  for (let de = 0; ; de += PAGINA_POSTGREST) {
    const pagina = (ok(await monta(de, de + PAGINA_POSTGREST - 1)) ??
      []) as T[]
    linhas.push(...pagina)
    if (pagina.length < PAGINA_POSTGREST) return linhas
  }
}

/**
 * Caminho do arquivo dentro do bucket a partir da URL pública
 * (…/object/public/fotos/<uid>/<arquivo>). Devolve null para URL vazia,
 * de outro domínio ou de foto já arquivada pela retenção.
 */
export function caminhoNoBucket(url: string | null | undefined): string | null {
  if (!url) return null
  const marca = '/object/public/fotos/'
  const i = url.indexOf(marca)
  if (i === -1) return null
  const caminho = url.slice(i + marca.length).split('?')[0]
  return caminho ? decodeURIComponent(caminho) : null
}

function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(traduz(res.error.message))
  return res.data
}

function horaCurta(v: unknown): string {
  return String(v ?? '00:00').slice(0, 5)
}

/**
 * As modalidades que o app entende, vindas de uma coluna que pode nem
 * existir (antes da migração 024) ou trazer um valor que esta versão do
 * app ainda não conhece — o banco aceitaria um valor novo antes de o
 * app aprender a desenhar a aba dele.
 *
 * Nunca devolve vazio: sem modalidade não há ranking nenhum na tela, e
 * "só presença" é o comportamento de sempre.
 */
function modalidadesValidas(bruto: unknown): Modalidade[] {
  const conhecidas = MODALIDADES.map((m) => m.id) as string[]
  const lista = Array.isArray(bruto)
    ? bruto.filter((m): m is Modalidade => conhecidas.includes(m as string))
    : []
  return lista.length > 0 ? lista : ['checkin']
}

/** Distintivo sem a contagem de recebedores (embed simples). */
type DistintivoBasico = Omit<DistintivoDef, 'concedidos'>

/** Formas cruas das consultas que alimentam o painel de notificações. */
type PerfilNotif = { nome: string; avatar_url: string | null } | null
interface ReacaoNotif {
  checkin_id: string
  user_id: string
  tipo: string
  criado_em: string
  perfil: PerfilNotif
}
interface ComentarioNotif {
  id: string
  checkin_id: string
  user_id: string
  texto: string
  criado_em: string
  perfil: PerfilNotif
}
interface DuplaNotif {
  id: string
  data: string
  de_user: string
  confirmada: boolean
  criado_em: string
  perfil: PerfilNotif
}

/** Uma linha de `duplas` do meu lado, com o perfil do parceiro. */
interface LinhaParceiro {
  data: string
  para_user: string
  perfil: { nome: string; avatar_url: string | null } | null
}

/** Uma entrada por parceiro, com quantas noites diferentes dançamos. */
function agruparParceiros(rows: LinhaParceiro[]): ParceiroDanca[] {
  const porPessoa = new Map<string, ParceiroDanca & { dias: Set<string> }>()
  for (const r of rows) {
    let p = porPessoa.get(r.para_user)
    if (!p) {
      p = {
        user_id: r.para_user,
        nome: r.perfil?.nome ?? 'Alguém',
        avatar_url: r.perfil?.avatar_url ?? null,
        noites: 0,
        dias: new Set(),
      }
      porPessoa.set(r.para_user, p)
    }
    p.dias.add(r.data)
  }
  return [...porPessoa.values()]
    .map(({ dias, ...p }) => ({ ...p, noites: dias.size, primeira: [...dias].sort()[0] }))
    .sort((a, b) => b.noites - a.noites || a.nome.localeCompare(b.nome))
}

export class SupabaseApi implements ForroApi {
  readonly mode = 'supabase' as const
  private sb: SupabaseClient

  constructor() {
    this.sb = createClient(
      import.meta.env.VITE_SUPABASE_URL,
      import.meta.env.VITE_SUPABASE_ANON_KEY,
    )
  }

  // ---- Autenticação ----

  async getSessionUserId() {
    const { data } = await this.sb.auth.getSession()
    return data.session?.user.id ?? null
  }

  onAuthChange(cb: (uid: string | null) => void) {
    const { data } = this.sb.auth.onAuthStateChange((_event, session) => {
      cb(session?.user.id ?? null)
    })
    return () => data.subscription.unsubscribe()
  }

  async telefoneNaLista(telefone: string) {
    const data = ok(
      await this.sb.rpc('telefone_na_lista', { tel: telefone }),
    ) as { existe: boolean; nome: string | null; ja_tem_conta: boolean }
    return {
      existe: data.existe,
      nome: data.nome,
      jaTemConta: data.ja_tem_conta,
    }
  }

  async signInTelefone(identificador: string, senha: string) {
    // Telefone só serve às contas anteriores ao e-mail, que seguem no
    // endereço sintético — e esse é CALCULADO aqui, sem consultar nada.
    // Traduzir telefone em e-mail exigiria uma consulta pública, que
    // viraria um jeito de descobrir o e-mail de qualquer aluno.
    const porTelefone = !ehEmail(identificador)
    const email = porTelefone
      ? synthEmail(identificador)
      : identificador.trim()
    const { error } = await this.sb.auth.signInWithPassword({
      email,
      password: senha,
    })
    if (!error) return
    // Conta criada mas sem o clique no link. A tela precisa saber disso
    // para oferecer o reenvio em vez de só repetir o recado.
    if (/email not confirmed/i.test(error.message)) {
      throw new EmailNaoConfirmado(email)
    }
    // Quem já cadastrou e-mail perdeu o endereço sintético: o telefone
    // deixa de achar a conta e o erro genérico não ajudaria em nada.
    if (porTelefone && /invalid login credentials/i.test(error.message)) {
      throw new Error(
        'Não encontramos essa conta pelo telefone. Se você já cadastrou um e-mail, entre com ele.',
      )
    }
    // `traduz` fala em "telefone" porque é o caso mais comum do app —
    // mas quem digitou um e-mail está olhando pro campo "E-mail" da
    // tela, e ler "telefone" ali soa como resposta errada, não como erro
    // de senha. Mesma causa (Supabase não reconheceu login+senha), texto
    // que casa com o que a pessoa realmente digitou.
    if (!porTelefone && /invalid login credentials/i.test(error.message)) {
      throw new Error('E-mail ou senha incorretos')
    }
    throw new Error(traduz(error.message))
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
    // Nada de cair no endereço sintético quando o e-mail vem vazio:
    // aquele domínio não existe de verdade, e o Supabase passou a
    // recusá-lo. A conta nasceria quebrada — melhor não deixar criar.
    if (!email.trim()) {
      throw new Error('Informe um e-mail para poder recuperar a senha depois')
    }
    // O e-mail informado vira o e-mail da conta: é com ele que a pessoa
    // entra e é para ele que vai o link de "esqueci minha senha".
    // O aceite viaja como metadado e o gatilho da migração 019 o grava
    // no perfil junto com o resto: assim não existe instante em que a
    // conta exista sem o registro do consentimento.
    //
    // O nome também vai por metadado. O gatilho (migração 027) só usa
    // ele quando a lista de chamada não tem nome para o telefone — que
    // é exatamente quando a tela pediu. Sem isso a conta nascia
    // "Dançarino(a)", e ninguém reparava até aparecer no painel.
    const { data, error } = await this.sb.auth.signUp({
      email: email.trim(),
      password: senha,
      options: {
        data: {
          telefone,
          nome: nome?.trim() || undefined,
          termos_versao: VERSAO_TERMOS,
        },
        emailRedirectTo: URL_CONFIRMADO(),
      },
    })
    if (error) throw new Error(traduz(error.message))
    // Endereço já usado por outra conta: com a confirmação ligada o
    // GoTrue não conta isso (seria um jeito de descobrir quem tem conta)
    // e devolve um usuário de fachada, sem identities. Sem esse teste a
    // tela mandaria a pessoa esperar um e-mail que nunca vem.
    if (data.user && data.user.identities?.length === 0) {
      throw new Error(
        'Esse e-mail já está em uso em outra conta. Use outro endereço, ' +
          'ou entre com ele em "Esqueci minha senha".',
      )
    }
    // Sem sessão = "Confirm email" ligado: a conta existe, mas só vale
    // depois do clique. Não é erro; é outro caminho de tela.
    return data.session ? 'entrou' : 'confirmar'
  }

  async aceitarTermos() {
    // A função só escreve se ainda estiver em branco: consentimento é
    // um fato datado, não um campo que se sobrescreve a cada entrada.
    const { error } = await this.sb.rpc('aceitar_termos', {
      p_versao: VERSAO_TERMOS,
    })
    if (error) throw new Error(traduz(error.message))
  }

  async reenviarConfirmacao(email: string) {
    const { error } = await this.sb.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: URL_CONFIRMADO() },
    })
    if (error) throw new Error(traduz(error.message))
  }

  async solicitarResetSenha(email: string) {
    const { error } = await this.sb.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: URL_NOVA_SENHA(),
    })
    // Erro de e-mail inexistente é engolido de propósito: a tela não
    // pode virar um verificador de quem é do projeto. Falha de rede ou
    // de limite de envio, essa sim, precisa aparecer.
    if (error && !/user not found/i.test(error.message)) {
      throw new Error(traduz(error.message))
    }
  }

  async definirNovaSenha(senha: string) {
    const { error } = await this.sb.auth.updateUser({ password: senha })
    if (error) throw new Error(traduz(error.message))
  }

  async trocarSenha(senha: string) {
    await this.definirNovaSenha(senha)
  }

  async trocarEmail(email: string) {
    const novo = email.trim()
    const { data, error } = await this.sb.auth.updateUser(
      { email: novo },
      { emailRedirectTo: URL_CONFIRMADO() },
    )
    if (error) throw new Error(traduz(error.message))
    // Com confirmação ligada o GoTrue guarda o endereço em `new_email` e
    // só move para `email` depois do clique. Escrever em profiles agora
    // faria a tela dizer que trocou enquanto o login ainda é o antigo.
    if (data.user?.email !== novo) return 'confirmar'
    // O gatilho da migração 013 copia para profiles.email; se ele ainda
    // não existir, ao menos a tela do painel não fica mentindo.
    const uid = await this.getSessionUserId()
    if (uid) {
      await this.sb.from('profiles').update({ email: novo }).eq('id', uid)
    }
    return 'trocado'
  }

  async demoSignUpOrganizador(): Promise<void> {
    throw new Error('Modo demo indisponível com Supabase configurado')
  }

  async signOut() {
    await this.sb.auth.signOut()
  }

  // ---- Perfil ----

  private static PROFILE_SELECT =
    '*, turmas:profile_turmas(turma, papel_danca), cargos:profile_cargos(cargo)'

  // Igual ao de cima, sem telefone nem e-mail. `getProfile` busca o
  // perfil de QUALQUER pessoa (é o que abastece /perfil/:id) — com `*`,
  // telefone e e-mail de quem está sendo visitado viajavam na resposta
  // da rede mesmo a tela nunca mostrando os dois. RLS libera a leitura
  // (profiles_select é `using (true)`), então o corte tem que ser aqui,
  // nas colunas pedidas — não dá para confiar só na tela não exibir.
  private static PROFILE_SELECT_PUBLICO =
    'id, nome, avatar_url, criado_em, turmas:profile_turmas(turma, papel_danca), cargos:profile_cargos(cargo)'

  private mapProfile(data: Record<string, unknown>): Profile {
    return {
      id: data.id as string,
      nome: data.nome as string,
      avatar_url: (data.avatar_url as string) ?? null,
      telefone: (data.telefone as string) ?? null,
      email: (data.email as string) ?? null,
      // Sem a migração 019 a coluna não existe — vira null, e o app
      // trata isso como "ainda não aceitou".
      termos_aceitos_em: (data.termos_aceitos_em as string) ?? null,
      criado_em: data.criado_em as string,
      turmas: (data.turmas as TurmaMembro[]) ?? [],
      cargos: ((data.cargos as Array<{ cargo: string }>) ?? []).map(
        (c) => c.cargo,
      ),
      // Não vem do embed: `turma_professores` é da migração 023, e um
      // embed para tabela que talvez não exista derrubaria a consulta
      // inteira do perfil. Quem chama preenche depois (ver
      // `turmasEnsinoDe` / `ensinoPorUsuario`).
      turmas_ensino: [],
      // Idem: `papel_principal` é da migração 041 e fica fora do select
      // (ver `papelPrincipalDe` / `papelPrincipalPorUsuario`). Até quem
      // chama preencher, fica "indisponível".
      papel_principal: undefined,
    }
  }

  /** Turmas do aluno em consulta separada (plano B do embed). */
  private async turmasDe(userId: string): Promise<TurmaMembro[]> {
    const { data } = await this.sb
      .from('profile_turmas')
      .select('turma, papel_danca')
      .eq('user_id', userId)
    return (data ?? []) as TurmaMembro[]
  }

  /** Cargos do aluno em consulta separada (plano B do embed). */
  private async cargosDe(userId: string): Promise<string[]> {
    const { data } = await this.sb
      .from('profile_cargos')
      .select('cargo')
      .eq('user_id', userId)
    return ((data ?? []) as Array<{ cargo: string }>).map((c) => c.cargo)
  }

  /**
   * Turmas em que a pessoa dá aula. Consulta separada e tolerante a
   * falha: sem a migração 023 a tabela não existe, e nesse caso o perfil
   * ainda vale — só a aba do professor é que não tem o que mostrar.
   */
  private async turmasEnsinoDe(userId: string): Promise<string[]> {
    const { data, error } = await this.sb
      .from('turma_professores')
      .select('turma')
      .eq('user_id', userId)
    if (error) {
      console.warn('[perfil] turmas de ensino indisponíveis:', error)
      return []
    }
    return ((data ?? []) as Array<{ turma: string }>).map((t) => t.turma)
  }

  /**
   * Todas as turmas de ensino de uma vez, por pessoa — para as listas do
   * painel e da busca, que já trazem todos os perfis. A tabela tem uma
   * linha por professor por turma (dezenas, não milhares), então buscar
   * inteira sai mais barato que uma consulta por perfil.
   */
  private async ensinoPorUsuario(): Promise<Map<string, string[]>> {
    const mapa = new Map<string, string[]>()
    const { data, error } = await this.sb
      .from('turma_professores')
      .select('user_id, turma')
    if (error) {
      console.warn('[perfis] turmas de ensino indisponíveis:', error)
      return mapa
    }
    for (const r of (data ?? []) as Array<{ user_id: string; turma: string }>) {
      mapa.set(r.user_id, [...(mapa.get(r.user_id) ?? []), r.turma])
    }
    return mapa
  }

  /**
   * Função de dança de quem está sem turma. Consulta separada e tolerante
   * a falha: sem a migração 041 a coluna não existe, e pô-la no select do
   * perfil derrubaria o perfil inteiro. Com erro, devolve undefined
   * ("indisponível"), não null ("não escolheu"): sem a coluna, a tela não
   * pode convidar a escolher uma função que não tem onde ser salva.
   */
  private async papelPrincipalDe(
    userId: string,
  ): Promise<PapelDanca | null | undefined> {
    const { data, error } = await this.sb
      .from('profiles')
      .select('papel_principal')
      .eq('id', userId)
      .maybeSingle()
    if (error) {
      console.warn('[perfil] função de dança indisponível:', error)
      return undefined
    }
    return ((data as { papel_principal?: PapelDanca | null } | null)
      ?.papel_principal ?? null) as PapelDanca | null
  }

  /**
   * Todas as funções de uma vez, para as listas (mesma tolerância). null =
   * indisponível para todo mundo; quem não está no mapa não escolheu.
   */
  private async papelPrincipalPorUsuario(): Promise<Map<string, PapelDanca> | null> {
    const mapa = new Map<string, PapelDanca>()
    let linhas: Array<{ id: string; papel_principal: PapelDanca | null }>
    try {
      linhas = await todasAsLinhas((de, ate) =>
        this.sb
          .from('profiles')
          .select('id, papel_principal')
          .not('papel_principal', 'is', null)
          .order('id')
          .range(de, ate),
      )
    } catch (e) {
      console.warn('[perfis] função de dança indisponível:', e)
      return null
    }
    for (const r of linhas) {
      if (r.papel_principal) mapa.set(r.id, r.papel_principal)
    }
    return mapa
  }

  async getProfile(id: string): Promise<Profile | null> {
    // Só o dono vê o próprio telefone e e-mail. Chamado tanto pelo
    // AuthContext (a própria sessão) quanto por /perfil/:id (qualquer
    // pessoa) — o mesmo método, então a distinção precisa ser feita aqui.
    const meuId = await this.getSessionUserId()
    const ehEuMesmo = meuId !== null && meuId === id
    // Tipado como `string`, não como literal: com um dos dois selects
    // certos (mas escolhido em runtime), o gerador de tipos do
    // supabase-js tenta interpretar a UNIÃO como select literal e
    // falha ao montar o tipo de retorno. Cru assim, cai no caminho
    // genérico — que é como o resto do arquivo já lida com `.select()`.
    const colunas: string = ehEuMesmo
      ? SupabaseApi.PROFILE_SELECT
      : SupabaseApi.PROFILE_SELECT_PUBLICO

    // Em paralelo, e não depois: as turmas de ensino vêm de outra tabela
    // (ver `turmasEnsinoDe`) e não dependem do resultado daqui — em
    // sequência, isso viraria uma ida a mais à rede em cada abertura de
    // perfil, no celular, de graça.
    const [{ data, error }, turmasEnsino, papelPrincipal] = await Promise.all([
      this.sb.from('profiles').select(colunas).eq('id', id).maybeSingle(),
      this.turmasEnsinoDe(id),
      this.papelPrincipalDe(id),
    ])
    if (data) {
      return {
        ...this.mapProfile(data as unknown as Record<string, unknown>),
        turmas_ensino: turmasEnsino,
        papel_principal: papelPrincipal,
      }
    }

    if (error) {
      // Embed falhou: busca o perfil e as turmas separadamente
      console.warn('[perfil] embed falhou, usando consultas simples:', error)
      const camposFallback: string = ehEuMesmo
        ? 'id, nome, avatar_url, telefone, email, termos_aceitos_em, criado_em'
        : 'id, nome, avatar_url, criado_em'
      const { data: simples } = await this.sb
        .from('profiles')
        .select(camposFallback)
        .eq('id', id)
        .maybeSingle()
      if (simples) {
        const [turmas, cargos] = await Promise.all([
          this.turmasDe(id),
          this.cargosDe(id),
        ])
        // Monta o objeto campo a campo (não espalha `simples` direto):
        // telefone/e-mail dependem de `ehEuMesmo`, não só de terem
        // vindo na consulta — dupla proteção, mesmo que o select acima
        // um dia peça coluna a mais por engano.
        const base = simples as unknown as Record<string, unknown>
        return {
          id: base.id as string,
          nome: base.nome as string,
          avatar_url: (base.avatar_url as string) ?? null,
          telefone: ehEuMesmo ? ((base.telefone as string) ?? null) : null,
          email: ehEuMesmo ? ((base.email as string) ?? null) : null,
          termos_aceitos_em: ehEuMesmo
            ? ((base.termos_aceitos_em as string) ?? null)
            : null,
          criado_em: base.criado_em as string,
          turmas,
          cargos,
          turmas_ensino: turmasEnsino,
          papel_principal: papelPrincipal,
        }
      }
    }

    // Fallback: se o trigger de criação de perfil ainda não rodou,
    // cria o perfil a partir dos metadados da sessão.
    const { data: s } = await this.sb.auth.getSession()
    const user = s.session?.user
    if (!user || user.id !== id) return null
    const nome = (user.user_metadata?.nome as string) || NOME_PADRAO
    const novo = {
      id,
      nome,
      avatar_url: (user.user_metadata?.avatar_url as string) ?? null,
      telefone: (user.user_metadata?.telefone as string) ?? null,
    }
    const { data: criado } = await this.sb
      .from('profiles')
      .upsert(novo)
      .select(SupabaseApi.PROFILE_SELECT)
      .maybeSingle()
    return criado
      ? this.mapProfile(criado as unknown as Record<string, unknown>)
      : null
  }

  async getMyRole(): Promise<Papel> {
    const uid = await this.getSessionUserId()
    if (!uid) return 'aluno'
    const { data } = await this.sb
      .from('roles')
      .select('papel')
      .eq('user_id', uid)
      .maybeSingle()
    return (data?.papel as Papel) ?? 'aluno'
  }

  private async requireUid(): Promise<string> {
    const uid = await this.getSessionUserId()
    if (!uid) throw new Error('Você precisa entrar primeiro')
    return uid
  }

  /**
   * Apaga arquivos do bucket sem derrubar a operação principal: o registro
   * no banco já foi gravado, e uma sobra no storage é problema de limpeza
   * (a retencao.sql varre órfãos), não motivo para mostrar erro ao aluno.
   */
  private async apagarDoBucket(urls: (string | null | undefined)[]) {
    const caminhos = urls
      .map((u) => caminhoNoBucket(u))
      .filter((c): c is string => c !== null)
    if (caminhos.length === 0) return
    try {
      await this.sb.storage.from('fotos').remove(caminhos)
    } catch (e) {
      console.warn('[storage] não deu para apagar', caminhos, e)
    }
  }

  async updateProfile(patch: { nome?: string; avatarBlob?: Blob }) {
    const uid = await this.requireUid()
    const valores: Record<string, unknown> = {}
    if (patch.nome !== undefined) valores.nome = patch.nome

    let avatarAntigo: string | null = null
    if (patch.avatarBlob) {
      const { data: atual } = await this.sb
        .from('profiles')
        .select('avatar_url')
        .eq('id', uid)
        .maybeSingle()
      avatarAntigo = (atual?.avatar_url as string | null) ?? null

      const path = `${uid}/avatar-${Date.now()}.${extensionFor(patch.avatarBlob)}`
      ok(
        await this.sb.storage.from('fotos').upload(path, patch.avatarBlob, {
          contentType: patch.avatarBlob.type,
        }),
      )
      valores.avatar_url = this.sb.storage
        .from('fotos')
        .getPublicUrl(path).data.publicUrl
    }
    if (Object.keys(valores).length === 0) return
    ok(await this.sb.from('profiles').update(valores).eq('id', uid))

    // Só depois de o perfil já apontar para a foto nova — se apagasse
    // antes e o update falhasse, o aluno ficaria sem avatar nenhum.
    if (avatarAntigo) await this.apagarDoBucket([avatarAntigo])
  }

  // ---- Feed / check-ins ----

  async getFeed(opcoes?: {
    limite?: number
    antesDe?: string
  }): Promise<FeedItem[]> {
    const limite = opcoes?.limite ?? PAGINA_FEED
    let consulta = this.sb
      .from('checkins')
      // `profiles!user_id`: há mais de um caminho entre checkins e profiles
      // (a FK direta e o M2M que o PostgREST deduz via `reactions`), então
      // é preciso apontar a chave estrangeira explicitamente.
      .select(
        `id, user_id, foto_url, legenda, criado_em, favorito,
           autor:profiles!user_id(nome, avatar_url, turmas:profile_turmas(turma, papel_danca), cargos:profile_cargos(cargo)),
           reacoes:reactions(tipo, user_id),
           comentarios:comments(count)`,
      )
      .order('criado_em', { ascending: false })
      .limit(limite)
    if (opcoes?.antesDe) consulta = consulta.lt('criado_em', opcoes.antesDe)
    const res = await consulta

    // O embed aninhado (checkins → profiles → profile_turmas) depende das
    // FKs estarem no cache do PostgREST. Se falhar, monta o feed com
    // consultas simples em vez de deixar a tela vazia.
    if (res.error) {
      console.warn('[feed] embed falhou, usando consultas simples:', res.error)
      return this.getFeedSimples(opcoes)
    }

    const data = res.data as unknown as Array<Record<string, unknown>>
    return data.map((c) => this.mapFeedRow(c))
  }

  /** Mesmo mapeamento usado por `getFeed` e `getCheckin`, num lugar só. */
  private mapFeedRow(c: Record<string, unknown>): FeedItem {
    const autor = c.autor as {
      nome: string
      avatar_url: string | null
      turmas: TurmaMembro[] | null
      cargos: Array<{ cargo: string }> | null
    } | null
    return {
      id: c.id as string,
      user_id: c.user_id as string,
      foto_url: c.foto_url as string,
      legenda: c.legenda as string | null,
      criado_em: c.criado_em as string,
      favorito: Boolean(c.favorito),
      autor: {
        nome: autor?.nome ?? 'Alguém',
        avatar_url: autor?.avatar_url ?? null,
        turma: turmaLabel(autor?.turmas ?? []),
        turmas: (autor?.turmas ?? []).map((t) => t.turma),
        cargos: (autor?.cargos ?? []).map((x) => x.cargo),
      },
      reacoes: (c.reacoes as FeedItem['reacoes']) ?? [],
      comentarios:
        (c.comentarios as Array<{ count: number }>)?.[0]?.count ?? 0,
    }
  }

  /**
   * Uma publicação específica — é o que a notificação abre ("reagiu à
   * sua foto") em vez de deixar a pessoa procurar no feed. Fora da
   * página de 12, então precisa da própria busca.
   */
  async getCheckin(id: string): Promise<FeedItem | null> {
    const res = await this.sb
      .from('checkins')
      .select(
        `id, user_id, foto_url, legenda, criado_em, favorito,
           autor:profiles!user_id(nome, avatar_url, turmas:profile_turmas(turma, papel_danca), cargos:profile_cargos(cargo)),
           reacoes:reactions(tipo, user_id),
           comentarios:comments(count)`,
      )
      .eq('id', id)
      .maybeSingle()

    if (res.error) {
      console.warn('[checkin] embed falhou, usando consulta simples:', res.error)
      const lista = await this.getFeedSimples({ id })
      return lista[0] ?? null
    }
    return res.data ? this.mapFeedRow(res.data as Record<string, unknown>) : null
  }

  async favoritosCompletosDe(userId: string): Promise<FeedItem[]> {
    // Sem paginação: o teto de favoritos (LIMITE_FAVORITOS por semestre)
    // já segura o tamanho, e uma consulta só sai mais barato que uma por foto.
    const res = await this.sb
      .from('checkins')
      .select(
        `id, user_id, foto_url, legenda, criado_em, favorito,
           autor:profiles!user_id(nome, avatar_url, turmas:profile_turmas(turma, papel_danca), cargos:profile_cargos(cargo)),
           reacoes:reactions(tipo, user_id),
           comentarios:comments(count)`,
      )
      .eq('user_id', userId)
      .eq('favorito', true)
      .order('criado_em', { ascending: false })

    if (res.error) {
      console.warn('[favoritos] embed falhou, usando consultas simples:', res.error)
      const ids = (await this.favoritosDe(userId)).map((f) => f.id)
      if (ids.length === 0) return []
      const lista = await this.getFeedSimples({ ids })
      return lista.map((i) => ({ ...i, favorito: true }))
    }
    const data = res.data as unknown as Array<Record<string, unknown>>
    return data.map((c) => this.mapFeedRow(c))
  }

  /** Plano B do feed: sem embeds, só consultas diretas + junção no cliente. */
  private async getFeedSimples(opcoes?: {
    limite?: number
    antesDe?: string
    /** Uma publicação específica em vez de uma página — ver `getCheckin`. */
    id?: string
    /** Publicações específicas, mais novas primeiro — ver `favoritosCompletosDe`. */
    ids?: string[]
  }): Promise<FeedItem[]> {
    let base = this.sb
      .from('checkins')
      .select('id, user_id, foto_url, legenda, criado_em')
    if (opcoes?.id) {
      base = base.eq('id', opcoes.id)
    } else if (opcoes?.ids) {
      base = base.in('id', opcoes.ids).order('criado_em', { ascending: false })
    } else {
      base = base
        .order('criado_em', { ascending: false })
        .limit(opcoes?.limite ?? PAGINA_FEED)
      if (opcoes?.antesDe) base = base.lt('criado_em', opcoes.antesDe)
    }
    const checkins = ok(await base) as Array<{
      id: string
      user_id: string
      foto_url: string
      legenda: string | null
      criado_em: string
    }>
    if (checkins.length === 0) return []

    const userIds = [...new Set(checkins.map((c) => c.user_id))]
    const checkinIds = checkins.map((c) => c.id)

    const [perfis, turmasRows, cargosRows, reacoes, comentarios] = await Promise.all([
      this.sb
        .from('profiles')
        .select('id, nome, avatar_url')
        .in('id', userIds)
        .then((r) => (r.data ?? []) as Array<{ id: string; nome: string; avatar_url: string | null }>),
      this.sb
        .from('profile_turmas')
        .select('user_id, turma, papel_danca')
        .in('user_id', userIds)
        .then(
          (r) =>
            (r.data ?? []) as Array<
              { user_id: string } & TurmaMembro
            >,
        ),
      this.sb
        .from('profile_cargos')
        .select('user_id, cargo')
        .in('user_id', userIds)
        .then(
          (r) => (r.data ?? []) as Array<{ user_id: string; cargo: string }>,
        ),
      this.sb
        .from('reactions')
        .select('checkin_id, tipo, user_id')
        .in('checkin_id', checkinIds)
        .then((r) => (r.data ?? []) as Array<{ checkin_id: string; tipo: string; user_id: string }>),
      this.sb
        .from('comments')
        .select('checkin_id')
        .in('checkin_id', checkinIds)
        .then((r) => (r.data ?? []) as Array<{ checkin_id: string }>),
    ])

    const perfilPor = new Map(perfis.map((p) => [p.id, p]))
    const turmasPor = new Map<string, TurmaMembro[]>()
    for (const t of turmasRows) {
      const lista = turmasPor.get(t.user_id) ?? []
      lista.push({ turma: t.turma, papel_danca: t.papel_danca })
      turmasPor.set(t.user_id, lista)
    }
    const cargosPor = new Map<string, string[]>()
    for (const c of cargosRows) {
      cargosPor.set(c.user_id, [...(cargosPor.get(c.user_id) ?? []), c.cargo])
    }
    const nComentarios = new Map<string, number>()
    for (const c of comentarios) {
      nComentarios.set(c.checkin_id, (nComentarios.get(c.checkin_id) ?? 0) + 1)
    }

    return checkins.map((c) => {
      const p = perfilPor.get(c.user_id)
      return {
        ...c,
        // Este plano B também cobre o caso da migração 005 não ter
        // rodado ainda (sem a coluna `favorito` o embed acima falha).
        favorito: false,
        autor: {
          nome: p?.nome ?? 'Alguém',
          avatar_url: p?.avatar_url ?? null,
          turma: turmaLabel(turmasPor.get(c.user_id) ?? []),
          turmas: (turmasPor.get(c.user_id) ?? []).map((t) => t.turma),
          cargos: cargosPor.get(c.user_id) ?? [],
        },
        reacoes: reacoes
          .filter((r) => r.checkin_id === c.id)
          .map((r) => ({ tipo: r.tipo, user_id: r.user_id })),
        comentarios: nComentarios.get(c.id) ?? 0,
      }
    })
  }

  /**
   * Avisa quando uma FOTO NOVA entra (ou sai) do feed.
   *
   * Só `checkins`, e só insert/delete. Antes eram as três tabelas com
   * `event: '*'`, reações incluídas — e reação é, de longe, a tabela
   * que mais muda: numa segunda movimentada são centenas de linhas, e
   * CADA uma virava um evento para CADA aparelho conectado, que em
   * resposta recarregava o feed. Cinquenta pessoas no salão viravam
   * dezenas de milhares de requisições por noite, e foi isso que
   * estourou a cota de logs do Supabase.
   *
   * A reação dos outros continua chegando — na próxima carga natural
   * (abrir o app, voltar para ele depois de dois minutos, rolar a
   * lista). A minha aparece na hora, porque a tela já a desenha sem
   * esperar o servidor. O que não dá para adiar é a foto nova: é ela
   * que faz o feed parecer vivo, e é a linha mais rara das três.
   */
  subscribeFeed(cb: () => void) {
    const channel = this.sb
      .channel('feed-changes')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'checkins' },
        cb,
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'checkins' },
        cb,
      )
      .subscribe()
    return () => {
      void this.sb.removeChannel(channel)
    }
  }

  async createCheckin(
    foto: Blob,
    legenda: string,
    coords?: Coordenada | null,
  ) {
    const uid = await this.requireUid()
    const path = `${uid}/${novoId()}.${extensionFor(foto)}`
    ok(
      await this.sb.storage.from('fotos').upload(path, foto, {
        contentType: foto.type,
      }),
    )
    const foto_url = this.sb.storage.from('fotos').getPublicUrl(path).data
      .publicUrl
    // Via função: ela cria o check-in e decide, no servidor, em quais
    // desafios a coordenada caiu dentro do raio. A coordenada não é
    // guardada — some junto com a chamada.
    const { error } = await this.sb.rpc('registrar_checkin', {
      p_foto_url: foto_url,
      p_legenda: legenda.trim() || null,
      p_lat: coords?.lat ?? null,
      p_lng: coords?.lng ?? null,
    })
    if (error) throw new Error(traduz(error.message))
  }

  async editarLegenda(checkinId: string, legenda: string) {
    // Via função, como favoritar: não há policy de update em checkins
    // (migração 032)
    const { error } = await this.sb.rpc('editar_legenda', {
      p_checkin: checkinId,
      p_legenda: legenda.trim() || null,
    })
    if (error) throw new Error(traduz(error.message))
  }

  async deleteCheckin(id: string) {
    // Guarda a URL antes: depois do delete não há como descobrir o arquivo,
    // e ele ficaria ocupando o bucket para sempre.
    const { data } = await this.sb
      .from('checkins')
      .select('foto_url')
      .eq('id', id)
      .maybeSingle()
    ok(await this.sb.from('checkins').delete().eq('id', id))
    await this.apagarDoBucket([data?.foto_url as string | undefined])
  }

  async toggleReaction(checkinId: string, tipo: string) {
    const uid = await this.requireUid()
    const { data: atual } = await this.sb
      .from('reactions')
      .select('tipo')
      .eq('checkin_id', checkinId)
      .eq('user_id', uid)
      .maybeSingle()
    if (atual?.tipo === tipo) {
      ok(
        await this.sb
          .from('reactions')
          .delete()
          .eq('checkin_id', checkinId)
          .eq('user_id', uid),
      )
    } else {
      ok(
        await this.sb
          .from('reactions')
          .upsert(
            { checkin_id: checkinId, user_id: uid, tipo },
            { onConflict: 'checkin_id,user_id' },
          ),
      )
    }
  }

  async getComments(checkinId: string): Promise<Comment[]> {
    const data = ok(
      await this.sb
        .from('comments')
        .select(
          'id, checkin_id, user_id, texto, criado_em, autor:profiles!user_id(nome, avatar_url)',
        )
        .eq('checkin_id', checkinId)
        .order('criado_em', { ascending: true }),
    ) as unknown as Comment[]
    return data
  }

  async addComment(checkinId: string, texto: string) {
    const uid = await this.requireUid()
    ok(
      await this.sb
        .from('comments')
        .insert({ checkin_id: checkinId, user_id: uid, texto: texto.trim() }),
    )
  }

  async deleteComment(id: string) {
    ok(await this.sb.from('comments').delete().eq('id', id))
  }

  async reportCheckin(checkinId: string, motivo: string) {
    const uid = await this.requireUid()
    ok(
      await this.sb.from('reports').insert({
        checkin_id: checkinId,
        user_id: uid,
        motivo: motivo.trim() || null,
      }),
    )
  }

  async registrarEventoDivulgacao(divulgacao: string, evento: TipoEventoDivulgacao) {
    // user_id vem do default auth.uid() e o RLS confere
    ok(await this.sb.from('divulgacao_eventos').insert({ divulgacao, evento }))
  }

  async checkinsDe(userId: string) {
    const data = ok(
      await this.sb
        .from('checkins')
        .select('criado_em, presenca_anulada, locais:checkin_locais(challenge_id)')
        .eq('user_id', userId),
    ) as unknown as Array<{
      criado_em: string
      presenca_anulada: boolean | null
      locais: Array<{ challenge_id: string }> | null
    }>
    return data.map((c) => ({
      criado_em: c.criado_em,
      locais: (c.locais ?? []).map((l) => l.challenge_id),
      presencaAnulada: c.presenca_anulada === true,
    }))
  }

  async checkinsComReacoes(
    userId: string,
    desdeISO: string,
  ): Promise<CheckinComReacoes[]> {
    const data = ok(
      await this.sb
        .from('checkins')
        .select(
          'id, foto_url, legenda, criado_em, presenca_anulada, reacoes:reactions(count), locais:checkin_locais(challenge_id)',
        )
        .eq('user_id', userId)
        .gte('criado_em', desdeISO)
        .order('criado_em', { ascending: false }),
    ) as unknown as Array<{
      id: string
      foto_url: string
      legenda: string | null
      criado_em: string
      reacoes: { count: number }[]
      presenca_anulada: boolean | null
      locais: Array<{ challenge_id: string }> | null
    }>
    return data.map((c) => ({
      id: c.id,
      foto_url: c.foto_url,
      legenda: c.legenda,
      criado_em: c.criado_em,
      reacoes: c.reacoes?.[0]?.count ?? 0,
      locais: (c.locais ?? []).map((l) => l.challenge_id),
      presencaAnulada: c.presenca_anulada === true,
    }))
  }

  async setFavorito(checkinId: string, favorito: boolean) {
    // A regra de dono e o teto ficam na função (security definer): a RLS
    // de checkins não permite update, e nem deve — a foto é imutável.
    const { error } = await this.sb.rpc('favoritar_checkin', {
      p_checkin: checkinId,
      p_valor: favorito,
    })
    if (error) throw new Error(traduz(error.message))
  }

  async favoritosDe(userId: string): Promise<CheckinFavorito[]> {
    // Reações e comentários não vêm mais daqui: a galeria só mostra
    // miniaturas, e quem toca abre a publicação inteira (getCheckin),
    // que busca isso na hora — sem duplicar a contagem em dois lugares.
    const data = ok(
      await this.sb
        .from('checkins')
        .select('id, foto_url, legenda, criado_em')
        .eq('user_id', userId)
        .eq('favorito', true)
        .order('criado_em', { ascending: false }),
    ) as unknown as Array<Record<string, unknown>>
    return data.map((c) => ({
      id: c.id as string,
      foto_url: c.foto_url as string,
      legenda: c.legenda as string | null,
      criado_em: c.criado_em as string,
    }))
  }

  async addMembroDesafio(challengeId: string, userId: string) {
    ok(
      await this.sb
        .from('challenge_members')
        .upsert(
          { challenge_id: challengeId, user_id: userId },
          { onConflict: 'challenge_id,user_id' },
        ),
    )
  }

  async removeMembroDesafio(challengeId: string, userId: string) {
    ok(
      await this.sb
        .from('challenge_members')
        .delete()
        .eq('challenge_id', challengeId)
        .eq('user_id', userId),
    )
  }

  async listConvidados(challengeId: string): Promise<ConvidadoDesafio[]> {
    const data = ok(
      await this.sb
        .from('challenge_convidados')
        .select('telefone, telefone_exibicao, nome')
        .eq('challenge_id', challengeId)
        .order('nome'),
    ) as ConvidadoDesafio[]
    return data
  }

  async removeConvidado(challengeId: string, telefone: string) {
    ok(
      await this.sb
        .from('challenge_convidados')
        .delete()
        .eq('challenge_id', challengeId)
        .eq('telefone', chaveDoConvite(telefone)),
    )
  }

  async importarConvidados(
    challengeId: string,
    linhas: { nome: string; telefone: string }[],
  ) {
    // Casa a lista de ingressos com quem já tem conta. O telefone é o
    // elo: é o login do app e o que a bilheteria costuma anotar.
    const perfis = await todasAsLinhas<{ id: string; telefone: string | null }>(
      (de, ate) =>
        this.sb.from('profiles').select('id, telefone').order('id').range(de, ate),
    )

    const jaMembros = ok(
      await this.sb
        .from('challenge_members')
        .select('user_id')
        .eq('challenge_id', challengeId),
    ) as Array<{ user_id: string }>
    const membros = new Set(jaMembros.map((m) => m.user_id))

    const novosMembros: string[] = []
    const pendentes: Array<{
      challenge_id: string
      telefone: string
      telefone_exibicao: string
      nome: string | null
    }> = []
    let jaEstavam = 0

    for (const linha of linhas) {
      const perfil = perfis.find(
        (p) => p.telefone && telefonesIguais(p.telefone, linha.telefone),
      )
      if (!perfil) {
        pendentes.push({
          challenge_id: challengeId,
          telefone: chaveDoConvite(linha.telefone),
          telefone_exibicao: linha.telefone,
          nome: linha.nome || null,
        })
      } else if (membros.has(perfil.id)) {
        jaEstavam++
      } else {
        novosMembros.push(perfil.id)
        membros.add(perfil.id)
      }
    }

    if (novosMembros.length > 0) {
      ok(
        await this.sb.from('challenge_members').upsert(
          novosMembros.map((user_id) => ({
            challenge_id: challengeId,
            user_id,
          })),
          { onConflict: 'challenge_id,user_id' },
        ),
      )
    }
    if (pendentes.length > 0) {
      ok(
        await this.sb
          .from('challenge_convidados')
          .upsert(pendentes, { onConflict: 'challenge_id,telefone' }),
      )
    }

    return {
      adicionados: novosMembros.length,
      pendentes: pendentes.length,
      jaEstavam,
    }
  }

  async contarDesafios(userId: string) {
    const { count, error } = await this.sb
      .from('challenge_members')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
    if (error) throw new Error(traduz(error.message))
    return count ?? 0
  }

  // ---- Desafios ----

  /** O desafio é de ingresso quando tem `evento_data`; textos nulos caem no padrão. */
  private ingressoDaLinha(c: Record<string, unknown>): Challenge['ingresso'] {
    if (c.evento_data == null) return null
    const titulo = c.titulo as string
    const padrao = textosPadraoIngresso(titulo)
    const texto = (v: unknown, p: string) => (typeof v === 'string' && v ? v : p)
    return {
      evento_data: String(c.evento_data),
      evento_inicio: horaCurta(c.evento_inicio),
      evento_fim: horaCurta(c.evento_fim),
      noite_extra_para: (c.noite_extra_para as string[] | null) ?? [],
      // Sem a migração 047 a coluna não existe: evolui, como sempre foi
      evolui: c.ingresso_evolui !== false,
      garantido: {
        emoji: texto(c.ingresso_emoji, padrao.garantido.emoji),
        titulo: texto(c.ingresso_titulo, padrao.garantido.titulo),
      },
      presenca: {
        emoji: texto(c.presenca_emoji, padrao.presenca.emoji),
        titulo: texto(c.presenca_titulo, padrao.presenca.titulo),
      },
    }
  }

  private mapChallenge(
    c: Record<string, unknown>,
    meusIds: Set<string>,
  ): Challenge {
    const janelas = (c.janelas as Array<Record<string, unknown>>) ?? []
    return {
      id: c.id as string,
      titulo: c.titulo as string,
      descricao: c.descricao as string | null,
      data_inicio: c.data_inicio as string,
      data_fim: c.data_fim as string,
      janelas: janelas
        .map((j) => ({
          dia_semana: j.dia_semana as number,
          hora_inicio: horaCurta(j.hora_inicio),
          hora_fim: horaCurta(j.hora_fim),
        }))
        .sort((a, b) => a.dia_semana - b.dia_semana),
      entrada_restrita: Boolean(c.entrada_restrita),
      // Sem a migração 024 a coluna não existe: cai em só presença, que
      // é como o desafio funcionava antes de existir modalidade.
      modalidades: modalidadesValidas(c.modalidades),
      // Sem a migração 035 a coluna não existe: Forródex do semestre
      forrodex: c.forrodex === true,
      // Sem a migração 048 a coluna não existe: ranking à mostra
      ranking_oculto: c.ranking_oculto === true,
      // Sem a migração 043 as colunas não existem: não é desafio de ingresso
      ingresso: this.ingressoDaLinha(c),
      // Derivada de `ingresso` em `listChallenges` (aplicarNoitesExtras)
      noites_extras: [],
      // Ausente enquanto a migração 008 não roda — sem trava de local
      local:
        c.local_lat != null && c.local_lng != null
          ? {
              nome: (c.local_nome as string | null) ?? null,
              lat: Number(c.local_lat),
              lng: Number(c.local_lng),
              raio_m: Number(c.local_raio_m),
              desde: (c.local_desde as string | null) ?? null,
            }
          : null,
      criado_por: c.criado_por as string | null,
      participantes:
        (c.participantes as Array<{ count: number }>)?.[0]?.count ?? 0,
      sou_membro: meusIds.has(c.id as string),
    }
  }

  async listChallenges(): Promise<Challenge[]> {
    const uid = await this.getSessionUserId()
    const data = ok(
      await this.sb
        .from('challenges')
        .select(
          '*, participantes:challenge_members(count), janelas:challenge_janelas(dia_semana, hora_inicio, hora_fim)',
        )
        .order('data_inicio', { ascending: false }),
    ) as unknown as Array<Record<string, unknown>>
    const meus = uid
      ? ((ok(
          await this.sb
            .from('challenge_members')
            .select('challenge_id')
            .eq('user_id', uid),
        ) as Array<{ challenge_id: string }>) ?? [])
      : []
    const meusIds = new Set(meus.map((m) => m.challenge_id))
    return aplicarNoitesExtras(data.map((c) => this.mapChallenge(c, meusIds)))
  }

  async getChallenge(id: string) {
    const all = await this.listChallenges()
    return all.find((c) => c.id === id) ?? null
  }

  async saveChallenge(data: ChallengeInput) {
    const valores = {
      titulo: data.titulo,
      descricao: data.descricao || null,
      data_inicio: data.data_inicio,
      data_fim: data.data_fim,
      local_nome: data.local?.nome || null,
      local_lat: data.local?.lat ?? null,
      local_lng: data.local?.lng ?? null,
      local_raio_m: data.local?.raio_m ?? null,
      entrada_restrita: data.entrada_restrita,
      // Nunca vazio: o banco recusa (constraint da migração 024), e o
      // formulário também não deixa desmarcar tudo.
      modalidades: data.modalidades.length > 0 ? data.modalidades : ['checkin'],
      // Colunas da migração 043 só vão no envio quando é desafio de
      // ingresso: sem a migração, salvar qualquer outro desafio não pode falhar
      ...(data.ingresso
        ? {
            evento_data: data.ingresso.evento_data,
            evento_inicio: data.ingresso.evento_inicio,
            evento_fim: data.ingresso.evento_fim,
            // Sem evolução não há noite extra para ninguém
            noite_extra_para: data.ingresso.evolui ? data.ingresso.noite_extra_para : [],
            ingresso_evolui: data.ingresso.evolui,
            ingresso_emoji: data.ingresso.garantido.emoji,
            ingresso_titulo: data.ingresso.garantido.titulo,
            presenca_emoji: data.ingresso.presenca.emoji,
            presenca_titulo: data.ingresso.presenca.titulo,
          }
        : {}),
    }
    let challengeId = data.id
    if (challengeId) {
      if (!data.ingresso) {
        // Desafio que deixou de ser de ingresso: limpa as colunas da 043 à
        // parte e sem exigir sucesso, para não quebrar sem a migração.
        // ANTES da atualização principal: ela pode desligar a entrada
        // restrita, e com `evento_data` ainda preenchido o banco recusaria
        // (constraint `challenges_ingresso_completo`).
        await this.sb
          .from('challenges')
          .update({
            evento_data: null,
            evento_inicio: null,
            evento_fim: null,
            noite_extra_para: [],
            ingresso_emoji: null,
            ingresso_titulo: null,
            presenca_emoji: null,
            presenca_titulo: null,
          })
          .eq('id', challengeId)
          .then(
            () => undefined,
            () => undefined,
          )
      }
      ok(
        await this.sb.from('challenges').update(valores).eq('id', challengeId),
      )
    } else {
      const uid = await this.requireUid()
      const criado = ok(
        await this.sb
          .from('challenges')
          .insert({ ...valores, criado_por: uid })
          .select('id')
          .single(),
      ) as { id: string }
      challengeId = criado.id
    }

    // GRAVA as janelas novas ANTES de apagar as velhas — nunca o
    // contrário. Editar e apagar são duas idas à rede separadas, sem
    // transação amarrando as duas: se a rede caísse entre elas, um
    // "apaga tudo, insere depois" deixava o desafio SEM NENHUMA janela
    // até a próxima edição — e sem janela, `getRanking` não reconhece
    // check-in nenhum, de ninguém, mesmo os já feitos (os pontos não
    // ficam gravados por check-in, são recalculados na hora a partir da
    // janela do desafio). Foi exatamente isso que aconteceu em produção:
    // editar o horário do Espaço Livre zerou os pontos do desafio
    // inteiro. Nesta ordem, o pior cenário de uma falha no meio do
    // caminho é sobrar um dia antigo pontuando a mais — nunca ninguém
    // deixar de pontuar.
    if (data.janelas.length > 0) {
      ok(
        await this.sb.from('challenge_janelas').upsert(
          data.janelas.map((j) => ({
            challenge_id: challengeId,
            dia_semana: j.dia_semana,
            hora_inicio: j.hora_inicio,
            hora_fim: j.hora_fim,
          })),
          { onConflict: 'challenge_id,dia_semana' },
        ),
      )
    }
    const diasNovos = data.janelas.map((j) => j.dia_semana)
    let apagar = this.sb
      .from('challenge_janelas')
      .delete()
      .eq('challenge_id', challengeId)
    if (diasNovos.length > 0) {
      apagar = apagar.not('dia_semana', 'in', `(${diasNovos.join(',')})`)
    }
    ok(await apagar)
    return challengeId
  }

  async deleteChallenge(id: string) {
    ok(await this.sb.from('challenges').delete().eq('id', id))
  }

  async desafioComForrodex(excetoId?: string) {
    let consulta = this.sb
      .from('challenges')
      .select('id, titulo')
      .eq('forrodex', true)
    if (excetoId) consulta = consulta.neq('id', excetoId)
    const { data, error } = await consulta.maybeSingle()
    if (error) throw new Error(traduz(error.message))
    return (data as { id: string; titulo: string } | null) ?? null
  }

  async definirForrodex(challengeId: string, ligado: boolean) {
    if (ligado) {
      const outro = await this.desafioComForrodex(challengeId)
      if (outro) throw new Error(mensagemForrodexOcupada(outro.titulo))
    }
    // O índice único da migração 035 segura a corrida de dois
    // organizadores ligando ao mesmo tempo
    ok(
      await this.sb
        .from('challenges')
        .update({ forrodex: ligado })
        .eq('id', challengeId),
    )
  }

  async definirRankingOculto(challengeId: string, oculto: boolean) {
    ok(
      await this.sb
        .from('challenges')
        .update({ ranking_oculto: oculto })
        .eq('id', challengeId),
    )
  }

  async recorteForrodex(): Promise<RecorteForrodex | null> {
    const { data, error } = await this.sb
      .from('challenges')
      .select('id, data_inicio, data_fim')
      .eq('forrodex', true)
      .maybeSingle()
    // Sem a migração 035 a coluna não existe — Forródex do semestre
    if (error || !data) return null
    const desafio = data as { id: string; data_inicio: string; data_fim: string }
    return {
      challenge_id: desafio.id,
      data_inicio: desafio.data_inicio,
      data_fim: desafio.data_fim,
    }
  }

  async parceirosNoDesafio(
    challengeId: string,
    userId: string,
  ): Promise<ParceiroDanca[]> {
    const challenge = await this.getChallenge(challengeId)
    if (!challenge) return []
    const validas =
      (await this.janelasValidasPorMembro(challenge, [userId])).get(userId) ??
      new Set<string>()
    if (validas.size === 0) return []
    const rows = await this.duplasConfirmadasDe(
      userId,
      challenge.data_inicio,
      challenge.data_fim,
    )
    // Mesmo filtro de `pontosDeParcerias`: só noite que valeu
    return agruparParceiros(rows.filter((r) => validas.has(r.data)))
  }

  async joinChallenge(id: string) {
    const uid = await this.requireUid()
    ok(
      await this.sb
        .from('challenge_members')
        .upsert(
          { challenge_id: id, user_id: uid },
          { onConflict: 'challenge_id,user_id' },
        ),
    )
  }

  async leaveChallenge(id: string) {
    const uid = await this.requireUid()
    ok(
      await this.sb
        .from('challenge_members')
        .delete()
        .eq('challenge_id', id)
        .eq('user_id', uid),
    )
  }

  async getRanking(
    challenge: Challenge,
    modalidade: Modalidade = 'checkin',
  ): Promise<RankingEntry[]> {
    const membros = ok(
      await this.sb
        .from('challenge_members')
        .select(
          'user_id, perfil:profiles(nome, avatar_url, turmas:profile_turmas(turma, papel_danca))',
        )
        .eq('challenge_id', challenge.id),
    ) as unknown as Array<{
      user_id: string
      perfil: {
        nome: string
        avatar_url: string | null
        turmas: TurmaMembro[] | null
      }
    }>
    if (membros.length === 0) return []

    const ids = membros.map((m) => m.user_id)
    const janelasPor = await this.janelasValidasPorMembro(challenge, ids)
    // A noite extra (Forró na Rep) vale em dobro no ranking — e só aqui:
    // `pontosNoDesafioDe` (chaves da trilha) conta as noites reais
    const emDobro = datasEmDobro(challenge)

    const pontos =
      modalidade === 'duplas'
        ? await this.pontosDeParcerias(challenge, ids, janelasPor, emDobro)
        : new Map(
            [...janelasPor].map(([uid, js]) => [uid, pontosDePresenca(js, emDobro)]),
          )

    return membros
      .map((m) => ({
        user_id: m.user_id,
        nome: m.perfil?.nome ?? 'Alguém',
        avatar_url: m.perfil?.avatar_url ?? null,
        turma: turmaLabel(m.perfil?.turmas ?? []),
        pontos: pontos.get(m.user_id) ?? 0,
      }))
      .sort((a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome))
  }

  /**
   * As noites que valeram para cada membro NESTE desafio.
   *
   * É a base das duas modalidades: presença conta quantas são; rodízio
   * usa como filtro, para uma dupla marcada fora do horário (ou fora do
   * local) não virar parceiro no ranking.
   */
  private async janelasValidasPorMembro(
    challenge: Challenge,
    ids: string[],
  ): Promise<Map<string, Set<string>>> {
    const inicio = new Date(`${challenge.data_inicio}T00:00:00`).toISOString()
    // O fim vai até a madrugada da última noite extra, que pode passar
    // da data_fim (a festa cruza a meia-noite)
    let fimMs = new Date(`${challenge.data_fim}T23:59:59`).getTime()
    for (const n of challenge.noites_extras ?? []) {
      const dia = new Date(`${n.data}T${n.hora_fim}:00`)
      if (n.hora_fim < n.hora_inicio) dia.setDate(dia.getDate() + 1)
      fimMs = Math.max(fimMs, dia.getTime())
    }
    const fim = new Date(fimMs).toISOString()
    // `presenca_anulada` fica de fora já na consulta: a revisão da
    // organização vence qualquer regra automática (migração 026).
    // Em lotes de ids (a lista viaja na URL) e página a página dentro
    // de cada lote (ver `todasAsLinhas`): um desafio de semestre inteiro
    // passa fácil das mil linhas.
    const checkins: Array<{ id: string; user_id: string; criado_em: string }> =
      []
    for (const lote of emLotes(ids, 100)) {
      checkins.push(
        ...(await todasAsLinhas<{
          id: string
          user_id: string
          criado_em: string
        }>((de, ate) =>
          this.sb
            .from('checkins')
            .select('id, user_id, criado_em')
            .gte('criado_em', inicio)
            .lte('criado_em', fim)
            .not('presenca_anulada', 'is', true)
            .in('user_id', lote)
            .order('id')
            .range(de, ate),
        )),
      )
    }

    // Desafio com trava de local: valem só os check-ins com veredito
    // registrado. Vem a lista de ids aprovados — nenhuma coordenada
    // trafega, que é o ponto do desenho (ver migração 008).
    // Tudo que é anterior a `desde` continua valendo: ligar a trava no
    // meio do desafio não pode zerar quem já compareceu (migração 009).
    const travaDesde = challenge.local?.desde
      ? new Date(challenge.local.desde).getTime()
      : null
    let aprovados: Set<string> | null = null
    if (challenge.local) {
      const rows = await todasAsLinhas<{ checkin_id: string }>((de, ate) =>
        this.sb
          .from('checkin_locais')
          .select('checkin_id')
          .eq('challenge_id', challenge.id)
          .order('checkin_id')
          .range(de, ate),
      )
      aprovados = new Set(rows.map((r) => r.checkin_id))
    }

    // A janela (dias + horário) é avaliada no fuso local do usuário e
    // cada dia vale no máximo 1 ponto, mesmo com várias fotos
    const datasPor = new Map<string, Date[]>()
    for (const c of checkins) {
      const anteriorATrava =
        travaDesde !== null && new Date(c.criado_em).getTime() < travaDesde
      if (aprovados && !anteriorATrava && !aprovados.has(c.id)) continue
      const lista = datasPor.get(c.user_id) ?? []
      lista.push(new Date(c.criado_em))
      datasPor.set(c.user_id, lista)
    }
    // Dias em que a aula foi cancelada não têm janela: não houve forró,
    // então ninguém pontua (migração 012). Dias em que o espaço abriu
    // mais cedo (migração 020) ganham o oposto: a janela adianta, e
    // check-ins feitos antes do horário normal passam a contar. As duas
    // tabelas são pequenas e o ranking é uma tela só — não vale cache.
    const [suspensos, aberturas] = await Promise.all([
      this.listFeriados()
        .then(diasSuspensos)
        .catch(() => new Set<string>()),
      this.listAberturas().then(mapaAberturas).catch(() => new Map()),
    ])

    const janelasPor = new Map<string, Set<string>>()
    for (const [uid, datas] of datasPor) {
      janelasPor.set(
        uid,
        janelasNoDesafio(datas, challenge, suspensos, aberturas),
      )
    }
    return janelasPor
  }

  /**
   * Parcerias: cada parceiro vira uma carta que vale pelo nível
   * alcançado no desafio — a regra está em `pontosDeParcerias`. Aqui
   * só busca as duplas confirmadas do período.
   */
  private async pontosDeParcerias(
    challenge: Challenge,
    ids: string[],
    janelasPor: Map<string, Set<string>>,
    emDobro: ReadonlySet<string> = new Set(),
  ): Promise<Map<string, number>> {
    // A dupla confirmada tem as duas linhas opostas, então olhar por
    // `de_user` já cobre a todos sem contar ninguém duas vezes.
    //
    // Página a página, obrigatoriamente: esta é a consulta que mais
    // cresce no app (duas linhas por dupla, várias duplas por pessoa
    // por noite), e foi ela que estourou o teto do PostgREST primeiro —
    // ver `todasAsLinhas`.
    const rows: Array<{ data: string; de_user: string; para_user: string }> =
      []
    for (const lote of emLotes(ids, 100)) {
      rows.push(
        ...(await todasAsLinhas<{
          data: string
          de_user: string
          para_user: string
        }>((de, ate) =>
          this.sb
            .from('duplas')
            .select('data, de_user, para_user')
            .eq('confirmada', true)
            .gte('data', challenge.data_inicio)
            .lte('data', challenge.data_fim)
            .in('de_user', lote)
            .order('id')
            .range(de, ate),
        )),
      )
    }

    return pontosDeParcerias(rows, janelasPor, emDobro)
  }

  // ---- Agenda ----

  async listEvents(): Promise<AgendaEvent[]> {
    const data = ok(
      await this.sb.from('events').select('*').order('criado_em'),
    ) as unknown as Array<Record<string, unknown>>
    return data.map((e) => ({
      id: e.id as string,
      titulo: e.titulo as string,
      descricao: e.descricao as string | null,
      turma: e.turma as string | null,
      dia_semana: e.dia_semana as number | null,
      data: e.data as string | null,
      hora: e.hora ? horaCurta(e.hora) : null,
      reposicao_de: (e.reposicao_de as string | null | undefined) ?? null,
    }))
  }

  async saveEvent(e: AgendaEventInput) {
    ok(
      await this.sb.from('events').insert({
        titulo: e.titulo,
        descricao: e.descricao || null,
        turma: e.turma,
        dia_semana: e.dia_semana,
        data: e.data,
        hora: e.hora,
      }),
    )
  }

  async deleteEvent(id: string) {
    ok(await this.sb.from('events').delete().eq('id', id))
  }

  async listFeriados(): Promise<Feriado[]> {
    const data = ok(
      await this.sb.from('feriados').select('*').order('data'),
    ) as unknown as Array<Record<string, unknown>>
    return data.map((f) => ({
      id: f.id as string,
      data: f.data as string,
      motivo: (f.motivo as string) ?? null,
      turma: (f.turma as string) ?? null,
      // Sem a migração 012 a coluna não existe: o cancelamento volta a
      // valer só como aviso na agenda, que era o comportamento antigo.
      suspende_desafios: f.suspende_desafios === true,
      // Sem a migração 037 todo cancelamento cancela aula, como antes
      cancela_aulas: f.cancela_aulas !== false,
    }))
  }

  async saveFeriado(f: FeriadoInput) {
    ok(
      await this.sb.from('feriados').insert({
        data: f.data,
        motivo: f.motivo.trim() || null,
        turma: f.turma,
        suspende_desafios: f.suspende_desafios,
        // Só manda a coluna quando precisa: sem a migração 037 o
        // cancelamento comum continua funcionando
        ...(f.cancela_aulas ? {} : { cancela_aulas: false }),
      }),
    )
    if (f.reposicao && f.turma) {
      // Sem a migração 036 a coluna não existe: o cancelamento já valeu,
      // e a mensagem diz o que faltou.
      const { error } = await this.sb.from('events').insert({
        titulo: `Reposição · ${f.turma}`,
        descricao: f.motivo.trim() || null,
        turma: f.turma,
        data: f.reposicao.data,
        hora: f.reposicao.hora || null,
        reposicao_de: f.data,
      })
      if (error) throw new Error('Aula cancelada, mas a reposição não foi salva: falta rodar a migração 036')
    }
  }

  async deleteFeriado(id: string) {
    const { data: f } = await this.sb.from('feriados').select('data, turma').eq('id', id).maybeSingle()
    ok(await this.sb.from('feriados').delete().eq('id', id))
    if (f?.turma) {
      // A reposição só existia por causa do cancelamento. Sem a coluna
      // (migração 036 não rodada) não há o que apagar: ignora o erro.
      await this.sb.from('events').delete().eq('turma', f.turma).eq('reposicao_de', f.data)
    }
  }

  async listAberturas(): Promise<AberturaAntecipada[]> {
    // Sem a migração 020 a tabela não existe — o app segue sem o
    // ajuste, que era o comportamento de sempre.
    const { data, error } = await this.sb
      .from('aberturas_antecipadas')
      .select('*')
      .order('data')
    if (error) return []
    return (data as unknown as Array<Record<string, unknown>>).map((a) => ({
      id: a.id as string,
      data: a.data as string,
      hora_abertura: horaCurta(a.hora_abertura),
      motivo: (a.motivo as string) ?? null,
    }))
  }

  async saveAbertura(a: AberturaAntecipadaInput) {
    ok(
      await this.sb.from('aberturas_antecipadas').insert({
        data: a.data,
        hora_abertura: a.hora_abertura,
        motivo: a.motivo.trim() || null,
      }),
    )
  }

  async deleteAbertura(id: string) {
    ok(await this.sb.from('aberturas_antecipadas').delete().eq('id', id))
  }

  async confirmacoesDe(datas: string[]): Promise<ConfirmacaoPresenca[]> {
    if (datas.length === 0) return []
    const data = ok(
      await this.sb
        .from('confirmacoes_presenca')
        .select('evento_id, data, user_id, perfil:profiles(nome, avatar_url)')
        .in('data', datas),
    ) as unknown as Array<{
      evento_id: string
      data: string
      user_id: string
      perfil: { nome: string; avatar_url: string | null } | null
    }>
    return data.map((c) => ({
      evento_id: c.evento_id,
      data: c.data,
      user_id: c.user_id,
      nome: c.perfil?.nome ?? 'Alguém',
      avatar_url: c.perfil?.avatar_url ?? null,
    }))
  }

  // ---- Notificações ----

  /**
   * Monta a lista a partir do que já existe no banco: reações e
   * comentários nas MINHAS fotos, e marcações de dupla apontando para
   * mim. Sem tabela própria, sem gatilhos, sem limpeza.
   *
   * Sem tabela própria também não há UM cursor: o resultado é o
   * intercalado de três fontes independentes. A paginação funciona
   * assim mesmo, pedindo a cada fonte suas `limite` mais recentes antes
   * do cursor e cortando o total no `limite` depois de juntar — o item
   * de posição N no resultado global sempre está entre os N mais
   * recentes de QUALQUER fonte que o tenha gerado, então buscar `limite`
   * de cada uma garante que a fatia final está correta, nunca faltando
   * nem duplicando um item.
   */
  async listNotificacoes(opcoes?: {
    limite?: number
    antesDe?: string
  }): Promise<Notificacao[]> {
    // 50 preserva o comportamento de antes de existir paginação: é o
    // que `contarNaoLidas` usa, e ali "não lida" é sobre tudo que
    // existe, não só a primeira página.
    const limite = opcoes?.limite ?? 50
    const antesDe = opcoes?.antesDe

    const uid = await this.requireUid()
    const meus = ok(
      await this.sb
        .from('checkins')
        .select('id, foto_url')
        .eq('user_id', uid)
        .order('criado_em', { ascending: false })
        .limit(100),
    ) as Array<{ id: string; foto_url: string | null }>
    const ids = meus.map((c) => c.id)
    // Miniatura na notificação: é o que diz DE QUAL foto se trata sem
    // precisar abrir nada. Vem daqui, e não do embed de reactions/
    // comments, porque nenhuma das duas tabelas guarda a foto.
    const fotoPor = new Map(meus.map((c) => [c.id, c.foto_url]))

    let reacoesQ = ids.length
      ? this.sb
          .from('reactions')
          .select(
            'checkin_id, user_id, tipo, criado_em, perfil:profiles!user_id(nome, avatar_url)',
          )
          .in('checkin_id', ids)
          .neq('user_id', uid)
      : null
    let comentariosQ = ids.length
      ? this.sb
          .from('comments')
          .select(
            'id, checkin_id, user_id, texto, criado_em, perfil:profiles!user_id(nome, avatar_url)',
          )
          .in('checkin_id', ids)
          .neq('user_id', uid)
      : null
    let duplasQ = this.sb
      .from('duplas')
      .select(
        'id, data, de_user, confirmada, criado_em, perfil:profiles!de_user(nome, avatar_url)',
      )
      .eq('para_user', uid)

    if (antesDe) {
      if (reacoesQ) reacoesQ = reacoesQ.lt('criado_em', antesDe)
      if (comentariosQ) comentariosQ = comentariosQ.lt('criado_em', antesDe)
      duplasQ = duplasQ.lt('criado_em', antesDe)
    }

    const [reacoes, comentarios, duplas, nivelamentos] = await Promise.all([
      reacoesQ
        ? reacoesQ
            .order('criado_em', { ascending: false })
            .limit(limite)
            .then((r) => (r.data ?? []) as unknown as ReacaoNotif[])
        : Promise.resolve([] as ReacaoNotif[]),
      comentariosQ
        ? comentariosQ
            .order('criado_em', { ascending: false })
            .limit(limite)
            .then((r) => (r.data ?? []) as unknown as ComentarioNotif[])
        : Promise.resolve([] as ComentarioNotif[]),
      duplasQ
        .order('criado_em', { ascending: false })
        .limit(limite)
        .then((r) => (r.data ?? []) as unknown as DuplaNotif[]),
      // Sem a migração 053 não há convite; o resto do painel continua
      this.listNivelamentos().catch(() => []),
    ])

    const itens: Notificacao[] = [
      ...reacoes.map((r) => ({
        id: `reacao:${r.checkin_id}:${r.user_id}`,
        tipo: 'reacao' as const,
        criado_em: r.criado_em,
        autor: {
          id: r.user_id,
          nome: r.perfil?.nome ?? 'Alguém',
          avatar_url: r.perfil?.avatar_url ?? null,
        },
        detalhe: r.tipo,
        checkin_id: r.checkin_id,
        foto_url: fotoPor.get(r.checkin_id) ?? null,
      })),
      ...comentarios.map((c) => ({
        id: `comentario:${c.id}`,
        tipo: 'comentario' as const,
        criado_em: c.criado_em,
        autor: {
          id: c.user_id,
          nome: c.perfil?.nome ?? 'Alguém',
          avatar_url: c.perfil?.avatar_url ?? null,
        },
        detalhe: c.texto,
        checkin_id: c.checkin_id,
        foto_url: fotoPor.get(c.checkin_id) ?? null,
      })),
      ...duplas.map((d) => ({
        id: `dupla:${d.id}`,
        tipo: 'dupla' as const,
        criado_em: d.criado_em,
        autor: {
          id: d.de_user,
          nome: d.perfil?.nome ?? 'Alguém',
          avatar_url: d.perfil?.avatar_url ?? null,
        },
        detalhe: null,
        checkin_id: null,
        data: d.data,
        pendente: !d.confirmada,
      })),
      ...avisosDeConvite(nivelamentos, toISODate(new Date())),
    ]
    // Cada fonte já veio limitada a `limite`; cortar de novo aqui é o
    // que descarta o excedente do merge e mantém a página no tamanho
    // certo — ver o comentário da função sobre por que isso é seguro.
    // Compacta ANTES de cortar: senão a repetição ocuparia vaga na
    // página e empurraria aviso de verdade para a página seguinte.
    return paginaDeAvisos(itens, { limite, antesDe })
  }

  async contarNaoLidas(): Promise<number> {
    const uid = await this.requireUid()
    const perfil = ok(
      await this.sb
        .from('profiles')
        .select('notificacoes_vistas_em')
        .eq('id', uid)
        .maybeSingle(),
    ) as { notificacoes_vistas_em: string | null } | null
    const desde = perfil?.notificacoes_vistas_em
    const itens = await this.listNotificacoes()
    // Pendência de confirmação conta sempre: é ação, não aviso
    return itens.filter(
      (n) => n.pendente || !desde || n.criado_em > desde,
    ).length
  }

  async marcarNotificacoesVistas() {
    const uid = await this.requireUid()
    const antes = ok(
      await this.sb
        .from('profiles')
        .select('notificacoes_vistas_em')
        .eq('id', uid)
        .maybeSingle(),
    ) as { notificacoes_vistas_em: string | null } | null
    ok(
      await this.sb
        .from('profiles')
        .update({ notificacoes_vistas_em: new Date().toISOString() })
        .eq('id', uid),
    )
    return antes?.notificacoes_vistas_em ?? null
  }

  // ---- Duplas de dança ----

  async presentesDaNoite(data: string): Promise<PresenteNoite[]> {
    await this.requireUid()
    const noite = limitesDaNoite(data)
    const checkins = ok(
      await this.sb
        .from('checkins')
        .select(
          'user_id, criado_em, autor:profiles!user_id(nome, avatar_url, turmas:profile_turmas(turma, papel_danca), cargos:profile_cargos(cargo))',
        )
        .gte('criado_em', noite.de.toISOString())
        .lte('criado_em', noite.ate.toISOString())
        .order('criado_em', { ascending: true }),
    ) as unknown as Array<{
      user_id: string
      criado_em: string
      autor: {
        nome: string
        avatar_url: string | null
        turmas: TurmaMembro[] | null
        cargos: Array<{ cargo: string }> | null
      } | null
    }>
    // Uma linha por pessoa, com a hora em que ela chegou (primeira foto)
    const porPessoa = new Map<string, PresenteNoite>()
    for (const c of checkins) {
      if (porPessoa.has(c.user_id)) continue
      porPessoa.set(c.user_id, {
        user_id: c.user_id,
        nome: c.autor?.nome ?? 'Alguém',
        avatar_url: c.autor?.avatar_url ?? null,
        turma: turmaLabel(c.autor?.turmas ?? []),
        cargos: (c.autor?.cargos ?? []).map((x) => x.cargo),
        chegou_em: c.criado_em,
      })
    }
    return [...porPessoa.values()].sort((a, b) =>
      b.chegou_em.localeCompare(a.chegou_em),
    )
  }

  async parceirosPossiveis(data: string): Promise<ParceiroPossivel[]> {
    const uid = await this.requireUid()
    // Noite de forró, não dia do calendário: quem chega às 23h e quem
    // chega à 1h estão na mesma noite e precisam poder se marcar.
    const noite = limitesDaNoite(data)
    const de = noite.de.toISOString()
    const ate = noite.ate.toISOString()
    const checkins = ok(
      await this.sb
        .from('checkins')
        .select(
          'user_id, autor:profiles!user_id(nome, avatar_url, turmas:profile_turmas(turma, papel_danca))',
        )
        .gte('criado_em', de)
        .lte('criado_em', ate),
    ) as unknown as Array<{
      user_id: string
      autor: {
        nome: string
        avatar_url: string | null
        turmas: TurmaMembro[] | null
      } | null
    }>

    // Sem check-in meu no dia, não existe candidato nenhum — é a mesma
    // regra que marcar_dupla exige na hora de gravar (migração 016),
    // só que aqui na hora de LISTAR. Sem isso, o botão de marcar dupla
    // aparecia para quem nem apareceu naquele dia: a marcação era
    // recusada ao confirmar, mas só depois de convidar para uma ação
    // que nunca ia dar certo.
    if (!checkins.some((c) => c.user_id === uid)) return []

    const minhas = ok(
      await this.sb
        .from('duplas')
        .select('para_user, confirmada')
        .eq('de_user', uid)
        .eq('data', data),
    ) as Array<{ para_user: string; confirmada: boolean }>
    const marcados = new Map(minhas.map((d) => [d.para_user, d.confirmada]))

    // Uma pessoa por mais de um check-in no dia vira uma linha só
    const porPessoa = new Map<string, ParceiroPossivel>()
    for (const c of checkins) {
      if (c.user_id === uid || porPessoa.has(c.user_id)) continue
      porPessoa.set(c.user_id, {
        user_id: c.user_id,
        nome: c.autor?.nome ?? 'Alguém',
        avatar_url: c.autor?.avatar_url ?? null,
        turma: turmaLabel(c.autor?.turmas ?? []),
        marcado: marcados.has(c.user_id),
        confirmada: marcados.get(c.user_id) === true,
      })
    }
    return [...porPessoa.values()].sort((a, b) =>
      a.nome.localeCompare(b.nome, 'pt-BR'),
    )
  }

  async marcarDupla(parceiroId: string, data: string) {
    ok(
      await this.sb.rpc('marcar_dupla', {
        p_parceiro: parceiroId,
        p_data: data,
      }),
    )
  }

  async desmarcarDupla(parceiroId: string, data: string) {
    const uid = await this.requireUid()
    // Apaga os dois sentidos: se eu tiro, a dupla deixa de existir —
    // manter só o lado do outro deixaria um "confirmada" mentiroso.
    ok(
      await this.sb
        .from('duplas')
        .delete()
        .eq('data', data)
        .or(
          `and(de_user.eq.${uid},para_user.eq.${parceiroId}),and(de_user.eq.${parceiroId},para_user.eq.${uid})`,
        ),
    )
  }

  async parceirosDe(
    userId: string,
    desde?: string,
    ate?: string,
  ): Promise<ParceiroDanca[]> {
    return agruparParceiros(await this.duplasConfirmadasDe(userId, desde, ate))
  }

  private async duplasConfirmadasDe(
    userId: string,
    desde?: string,
    ate?: string,
  ): Promise<LinhaParceiro[]> {
    // Só confirmadas contam. Como a dupla confirmada tem as duas
    // linhas, olhar por de_user já cobre tudo sem duplicar. Paginado:
    // quem roda muito o salão passa de 1000 noites-pessoa no histórico.
    return todasAsLinhas<LinhaParceiro>((inicio, fim) => {
      let consulta = this.sb
        .from('duplas')
        .select('data, para_user, perfil:profiles!para_user(nome, avatar_url)')
        .eq('de_user', userId)
        .eq('confirmada', true)
      // `desde` é ISO datetime, `duplas.data` é só a data — corta na
      // parte do dia para não excluir a própria noite do encerramento.
      if (desde) consulta = consulta.gte('data', desde.slice(0, 10))
      if (ate) consulta = consulta.lte('data', ate.slice(0, 10))
      return consulta.order('id').range(inicio, fim)
    })
  }

  // ---- Caça aos professores (migração 041) ----

  async definirPapelPrincipal(userId: string, papel: PapelDanca | null) {
    const eu = await this.getSessionUserId()
    // A RLS também barra, mas a mensagem clara sai antes de ir ao banco
    if (userId !== eu && (await this.getMyRole()) !== 'organizador') {
      throw new Error('Só a organização define a função de outra pessoa')
    }
    ok(
      await this.sb
        .from('profiles')
        .update({ papel_principal: papel })
        .eq('id', userId),
    )
  }

  // ---- Destaques do perfil (migração 042) ----

  async destaquesDe(userId: string) {
    // Consulta à parte, como `papelPrincipalDe`: sem a 042 a coluna não
    // existe, e o perfil continua valendo com os destaques automáticos
    const { data, error } = await this.sb
      .from('profiles')
      .select('destaques')
      .eq('id', userId)
      .maybeSingle()
    if (error) {
      console.warn('[perfil] destaques indisponíveis:', error)
      return undefined
    }
    return (data as { destaques?: string[] | null } | null)?.destaques ?? null
  }

  async definirDestaques(chaves: string[] | null) {
    const eu = await this.getSessionUserId()
    if (!eu) throw new Error('Entre na sua conta para escolher os destaques')
    ok(
      await this.sb
        .from('profiles')
        .update({ destaques: chaves ? chaves.slice(0, MAX_DESTAQUES) : null })
        .eq('id', eu),
    )
  }

  async duplasConfirmadasEntre(desde: string | null, ate: string) {
    // Paginado: um semestre de duplas passa folgado de 1000 linhas
    return todasAsLinhas<{ de_user: string; para_user: string }>((de, fim) => {
      let consulta = this.sb
        .from('duplas')
        .select('de_user, para_user')
        .eq('confirmada', true)
        .lte('data', ate.slice(0, 10))
      if (desde) consulta = consulta.gte('data', desde.slice(0, 10))
      return consulta.order('id').range(de, fim)
    })
  }

  async equipeDe(userId: string): Promise<CargoDoSemestre[]> {
    const { data, error } = await this.sb
      .from('equipe_semestres')
      .select('cargo, inicio, fim')
      .eq('user_id', userId)
    // Sem a migração 050 a tabela não existe: o perfil vale sem isso
    if (error) return []
    return ((data ?? []) as CargoDoSemestre[]).sort((a, b) => b.fim.localeCompare(a.fim))
  }

  async formaturasDe(userId: string): Promise<Formatura[]> {
    const { data, error } = await this.sb
      .from('formaturas')
      .select('turma, papel_danca, inicio, fim')
      .eq('user_id', userId)
    // Sem a migração 049 a tabela não existe: o perfil vale sem isso
    if (error) return []
    return ((data ?? []) as Formatura[]).sort((a, b) => b.fim.localeCompare(a.fim))
  }

  async cacaCongeladaDe(userId: string): Promise<CacaCongelada[]> {
    const { data, error } = await this.sb
      .from('caca_resultados')
      .select(
        'nivel, pegos, meta, total_equipe, semestre:caca_semestres(inicio, fim)',
      )
      .eq('user_id', userId)
    if (error) return []
    return (
      (data ?? []) as unknown as Array<{
        nivel: 1 | 2 | 3 | 4
        pegos: number
        meta: number
        total_equipe: number
        semestre: { inicio: string | null; fim: string } | null
      }>
    )
      .filter((r) => r.semestre)
      .map((r) => ({
        inicio: r.semestre!.inicio,
        fim: r.semestre!.fim,
        nivel: r.nivel,
        pegos: r.pegos,
        meta: r.meta,
        total_equipe: r.total_equipe,
      }))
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
    const { error } = await this.sb.rpc('guardar_caca_do_semestre', { p })
    if (error) throw new Error(error.message)
  }

  async listPassosTrilha(): Promise<PassoTrilha[]> {
    const { data, error } = await this.sb
      .from('trilha_passos')
      // '*': sem a coluna `professores_ids` (036 antiga) a trilha continua aparecendo
      .select('*')
      .order('nivel')
      .order('ordem')
    if (error) return [] // sem a migração 036
    return (data as Array<PassoTrilha & { criado_em?: string }>).map(({ criado_em: _, ...p }) => ({
      ...p,
      professores_ids: p.professores_ids ?? [],
      // Vídeo do Drive salvo antes conta como "sem vídeo" (só YouTube)
      video_frente: videoDoYoutube(p.video_frente),
      video_condutor: videoDoYoutube(p.video_condutor),
      video_conduzida: videoDoYoutube(p.video_conduzida),
    }))
  }

  async salvarPassoTrilha(p: PassoTrilhaInput) {
    const { id, ...campos } = p
    const linha = {
      ...campos,
      nome: campos.nome.trim(),
      dica: campos.dica?.trim() || null,
    }
    ok(
      id
        ? await this.sb.from('trilha_passos').update(linha).eq('id', id)
        : await this.sb.from('trilha_passos').insert(linha),
    )
  }

  async removerPassoTrilha(id: string) {
    ok(await this.sb.from('trilha_passos').delete().eq('id', id))
  }

  async listAulasSemVideo(): Promise<AulaSemVideo[]> {
    const { data, error } = await this.sb
      .from('trilha_aulas_sem_video')
      .select('id, nivel, ordem, nome, descricao')
      .order('nivel')
      .order('ordem')
    if (error) return [] // sem a migração 039
    return data as AulaSemVideo[]
  }

  async salvarAulaSemVideo(a: AulaSemVideoInput) {
    const { id, ...campos } = a
    const linha = { ...campos, nome: campos.nome.trim(), descricao: campos.descricao?.trim() || null }
    ok(
      id
        ? await this.sb.from('trilha_aulas_sem_video').update(linha).eq('id', id)
        : await this.sb.from('trilha_aulas_sem_video').insert(linha),
    )
  }

  async removerAulaSemVideo(id: string) {
    ok(await this.sb.from('trilha_aulas_sem_video').delete().eq('id', id))
  }

  async listPlanejamentos(): Promise<Planejamento[]> {
    const { data, error } = await this.sb
      .from('planejamentos')
      .select('id, nome, inicio, fim')
      .order('inicio')
    // Tabela que não existe: diz o que fazer em vez do erro cru do PostgREST
    if (error && ['PGRST205', '42P01'].includes(error.code))
      throw new Error('Falta rodar a migração 052 no Supabase.')
    return ok({ data, error }) as Planejamento[]
  }

  async listItensPlano(planejamentoId: string): Promise<ItemPlano[]> {
    // Um semestre cheio, com a escala toda, dá ~250 itens: longe dos 1000 do PostgREST
    return ok(
      await this.sb
        .from('planejamento_itens')
        .select('id, planejamento_id, tipo, ordem, dados')
        .eq('planejamento_id', planejamentoId),
    ) as ItemPlano[]
  }

  async criarPlanejamento(p: Omit<Planejamento, 'id'>, itens: ItemSolto[]): Promise<string> {
    const res = await this.sb
      .from('planejamentos')
      .insert({ ...p, nome: p.nome.trim() })
      .select('id')
      .single()
    if (res.error?.code === '23505') throw new Error('Já existe um planejamento com esse nome')
    const { id } = ok(res) as { id: string }
    if (itens.length) {
      const linhas: object[] = itens.map((i) => ({ ...i, planejamento_id: id }))
      const { error } = await this.sb.from('planejamento_itens').insert(linhas)
      if (error) {
        // Sem os itens seria um planejamento vazio com nome já ocupado
        await this.sb.from('planejamentos').delete().eq('id', id)
        throw new Error(traduz(error.message))
      }
    }
    return id
  }

  async salvarPlanejamento({ id, nome, inicio, fim }: Planejamento) {
    const res = await this.sb
      .from('planejamentos')
      .update({ nome: nome.trim(), inicio, fim })
      .eq('id', id)
    if (res.error?.code === '23505') throw new Error('Já existe um planejamento com esse nome')
    ok(res)
  }

  async removerPlanejamento(id: string) {
    ok(await this.sb.from('planejamentos').delete().eq('id', id))
  }

  async salvarItemPlano(item: ItemPlanoInput) {
    const { id, ...campos } = item
    const linha: object = campos
    ok(
      id
        ? await this.sb.from('planejamento_itens').update(linha).eq('id', id)
        : await this.sb.from('planejamento_itens').insert(linha),
    )
  }

  async removerItemPlano(id: string) {
    ok(await this.sb.from('planejamento_itens').delete().eq('dados->>turma_id', id))
    ok(await this.sb.from('planejamento_itens').delete().eq('id', id))
  }

  // ---- Dia do nivelamento (migração 053) ----

  /** Tudo do nivelamento passa por função: é ela que filtra quem vê o quê. */
  private async nivelamento<T = void>(funcao: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await this.sb.rpc(funcao, args)
    if (error?.code === 'PGRST202') throw new Error('Falta rodar a migração 053 no Supabase.')
    if (error) throw new Error(traduz(error.message))
    return data as T
  }

  async listNivelamentos() {
    return this.nivelamento<Nivelamento[]>('nivelamentos_ver')
  }

  async inscreverNivelamento(exameId: string, papel: PapelDanca) {
    await this.nivelamento('nivelamento_inscrever', { p_exame: exameId, p_papel: papel })
  }

  async desistirNivelamento(inscricaoId: string) {
    await this.nivelamento('nivelamento_desistir', { p_inscricao: inscricaoId })
  }

  async responderConvite(inscricaoId: string, vai: boolean) {
    await this.nivelamento('nivelamento_responder', { p_inscricao: inscricaoId, p_sim: vai })
  }

  async convidarExameFinal(exameId: string, userId: string, papel: PapelDanca | null) {
    await this.nivelamento('nivelamento_convidar', { p_exame: exameId, p_user: userId, p_papel: papel })
  }

  async resultadoNivelamento(inscricaoId: string) {
    return this.nivelamento<ResultadoNivelamento>('nivelamento_resultado', { p_inscricao: inscricaoId })
  }

  async nivelamentosDoPerfil(userId: string) {
    return this.nivelamento<NivelamentoPerfil[]>('nivelamentos_do_perfil', { p_user: userId })
  }

  async filaNivelamento(id: string) {
    return this.nivelamento<FilaNivelamento>('nivelamento_fila', { p_nivelamento: id })
  }

  async chamarNivelamento(exameId: string, inscricaoId?: string) {
    return this.nivelamento<string>('nivelamento_chamar', {
      p_exame: exameId,
      p_inscricao: inscricaoId ?? null,
    })
  }

  async moverNaFila(inscricaoId: string, acao: AcaoFila) {
    await this.nivelamento('nivelamento_mover', { p_inscricao: inscricaoId, p_acao: acao })
  }

  async adicionarNaFila(exameId: string, userId: string, papel: PapelDanca) {
    await this.nivelamento('nivelamento_adicionar', { p_exame: exameId, p_user: userId, p_papel: papel })
  }

  async minhasFichasNivelamento(id: string) {
    return this.nivelamento<MinhasFichas>('nivelamento_minhas_fichas', { p_nivelamento: id })
  }

  async salvarFichaNivelamento(
    inscricaoId: string,
    notas: Notas,
    observacao: string | null,
    enviar: boolean,
  ) {
    await this.nivelamento('nivelamento_salvar_ficha', {
      p_inscricao: inscricaoId,
      p_notas: notas,
      p_observacao: observacao,
      p_enviar: enviar,
    })
  }

  async decidirNivelamento(inscricaoId: string, veredito: Veredito) {
    await this.nivelamento('nivelamento_decidir', { p_inscricao: inscricaoId, p_veredito: veredito })
  }

  async disponivelNivelamento(id: string, disponivel: boolean) {
    await this.nivelamento('nivelamento_disponivel', { p_nivelamento: id, p_sim: disponivel })
  }

  async encerrarExame(exameId: string, encerrar: boolean) {
    await this.nivelamento('nivelamento_encerrar', { p_exame: exameId, p_sim: encerrar })
  }

  async salvarNivelamento(n: NivelamentoInput) {
    return this.nivelamento<string>('nivelamento_salvar', { p: n })
  }

  async removerNivelamento(id: string) {
    ok(await this.sb.from('nivelamentos').delete().eq('id', id))
  }

  async definirExaminador(exameId: string, userId: string, papeis: PapelDanca[]) {
    await this.nivelamento('nivelamento_examinador', { p_exame: exameId, p_user: userId, p_papeis: papeis })
  }

  async definirDupla(exameId: string, condutorId: string, conduzidoId: string, numero?: number) {
    await this.nivelamento('nivelamento_dupla', {
      p_exame: exameId, p_condutor: condutorId, p_conduzido: conduzidoId, p_numero: numero ?? null,
    })
  }

  async definirMesa(id: string, userIds: string[]) {
    ok(await this.sb.from('nivelamentos').update({ mesa: userIds }).eq('id', id))
  }

  async liberarNivelamento(id: string, liberar: boolean) {
    await this.nivelamento('nivelamento_liberar', { p_nivelamento: id, p_sim: liberar })
  }

  async definirTrilhaDaTurma(turma: string, nivel: NivelTrilha | null, inicio: string | null) {
    const { error } = await this.sb.rpc('definir_trilha_da_turma', {
      p_turma: turma,
      p_nivel: nivel,
      p_inicio: inicio,
    })
    if (error) throw new Error(traduz(error.message))
  }

  async minhasLiberacoes(): Promise<LiberacaoTrilha[]> {
    const uid = await this.requireUid()
    const { data, error } = await this.sb
      .from('trilha_liberacoes')
      .select('*')
      .eq('user_id', uid)
    if (error) return []
    // Antes da coluna `custo` (036 antiga), toda chave custava 1
    return (data as Array<Partial<LiberacaoTrilha>>).map((l) => ({
      passo_id: l.passo_id as string,
      criado_em: l.criado_em as string,
      custo: l.custo ?? 1,
    }))
  }

  async meuAcessoTrilha(): Promise<NivelTrilha | null> {
    const uid = await this.requireUid()
    const { data, error } = await this.sb.from('trilha_acesso').select('nivel').eq('user_id', uid).maybeSingle()
    // Sem a migração 040 a tabela não existe: todo mundo sem turma é Iniciante
    if (error) return null
    return ((data as { nivel: NivelTrilha } | null)?.nivel) ?? null
  }

  // ---- Desafio de ingresso (migração 043) ----

  async gerarSegredoIngresso(desafioId: string): Promise<string> {
    const { data, error } = await this.sb.rpc('gerar_segredo_ingresso', {
      p_desafio: desafioId,
    })
    if (error) throw new Error(traduz(error.message))
    return data as string
  }

  async statusSincronizacao(desafioId: string): Promise<StatusSincronizacao | null> {
    const { data, error } = await this.sb
      .from('ingresso_sincronizacoes')
      .select('em, resumo')
      .eq('challenge_id', desafioId)
      .maybeSingle()
    // Sem a migração 043 a tabela não existe: nunca sincronizou
    if (error || !data) return null
    const r = (data.resumo ?? {}) as Record<string, unknown>
    return {
      em: data.em as string,
      status: (r.status as StatusSincronizacao['status']) ?? 'ok',
      dentro: Number(r.dentro ?? 0),
      aguardando: Number(r.aguardando ?? 0),
      invalidos: (r.invalidos as StatusSincronizacao['invalidos']) ?? [],
      ambiguos: (r.ambiguos as StatusSincronizacao['ambiguos']) ?? [],
      repetidos: (r.repetidos as StatusSincronizacao['repetidos']) ?? [],
      linhas_planilha: r.linhas_planilha == null ? null : Number(r.linhas_planilha),
      removidos: Number(r.removidos ?? 0),
      remocoes_travadas: Number(r.remocoes_travadas ?? 0),
    }
  }

  async confirmarRemocoesIngresso(desafioId: string, esperado: number): Promise<number> {
    const { data, error } = await this.sb.rpc('confirmar_remocoes_ingresso', {
      p_desafio: desafioId,
      p_esperado: esperado,
    })
    if (error) throw new Error(traduz(error.message))
    return Number(data ?? 0)
  }

  async ingressosDoPerfil(userId: string): Promise<IngressoPerfil[]> {
    // Sem a migração 043 a função não existe: nenhum distintivo de ingresso
    const { data, error } = await this.sb
      .rpc('ingressos_do_perfil', { p_user: userId })
      .then(
        (r) => r,
        () => ({ data: null, error: { message: 'indisponível' } }),
      )
    if (error || !data) return []
    return (data as Array<Record<string, unknown>>).map((l) => ({
      desafio_id: l.desafio_id as string,
      titulo: l.titulo as string,
      estado: l.estado === 'presenca' ? 'presenca' : 'garantido',
      emoji: l.emoji as string,
      titulo_distintivo: l.titulo_distintivo as string,
      desde: (l.desde as string | null) ?? null,
      evento_data: String(l.evento_data ?? ''),
    }))
  }

  async presencasDoClube(desafioId: string): Promise<Set<string> | null> {
    // Página a página (o PostgREST corta em mil linhas sem avisar). Sem
    // a migração 043 (ou com a versão antiga dela) a função não existe:
    // null, e a tela conta pelo ranking.
    const linhas = await todasAsLinhas<{ user_id: string; presente: boolean }>((de, ate) =>
      this.sb
        .rpc('presencas_do_clube', { p_desafio: desafioId })
        .order('user_id')
        .range(de, ate),
    ).catch(() => null)
    if (!linhas) return null
    return new Set(linhas.filter((l) => l.presente).map((l) => l.user_id))
  }

  async marcarPresencaIngresso(
    desafioId: string,
    userId: string,
    esteve: boolean | null,
  ): Promise<void> {
    const { error } = await this.sb.rpc('marcar_presenca_ingresso', {
      p_desafio: desafioId,
      p_user: userId,
      p_esteve: esteve,
    })
    if (error) throw new Error(traduz(error.message))
  }

  async correcoesPresencaIngresso(desafioId: string): Promise<Map<string, boolean>> {
    // Sem a migração 043 a tabela não existe: nenhuma correção
    const linhas = await todasAsLinhas<{ user_id: string; esteve: boolean }>((de, ate) =>
      this.sb
        .from('ingresso_presencas')
        .select('user_id, esteve')
        .eq('challenge_id', desafioId)
        .order('user_id')
        .range(de, ate),
    ).catch(() => [])
    return new Map(linhas.map((l) => [l.user_id, l.esteve]))
  }

  async listAcessosTrilha(): Promise<Record<string, NivelTrilha>> {
    const data = await todasAsLinhas<{ user_id: string; nivel: NivelTrilha }>((de, ate) =>
      this.sb.from('trilha_acesso').select('user_id, nivel').order('user_id').range(de, ate),
    ).catch(() => [])
    return Object.fromEntries(data.map((l) => [l.user_id, l.nivel]))
  }

  async setAcessoTrilha(userId: string, nivel: NivelTrilha) {
    const r =
      nivel === 'iniciante'
        ? await this.sb.from('trilha_acesso').delete().eq('user_id', userId)
        : await this.sb
            .from('trilha_acesso')
            .upsert({ user_id: userId, nivel, atualizado_em: new Date().toISOString() })
    if (r.error) {
      throw new Error(
        /trilha_acesso/.test(r.error.message)
          ? 'Falta rodar a migração 040 no Supabase'
          : traduz(r.error.message),
      )
    }
  }

  async liberarPassoComChave(passoId: string, custo: number) {
    const { error } = await this.sb.rpc('liberar_passo_com_chave', { p_passo: passoId, p_custo: custo })
    if (error) throw new Error(traduz(error.message))
  }

  async pontosNoDesafioDe(challenge: Challenge, userId: string) {
    // Mesmo caminho do getRanking, só para uma pessoa
    const janelasPor = await this.janelasValidasPorMembro(challenge, [userId])
    const parcerias = await this.pontosDeParcerias(challenge, [userId], janelasPor)
    return {
      presenca: janelasPor.get(userId)?.size ?? 0,
      parcerias: parcerias.get(userId) ?? 0,
    }
  }

  async perfisResumo(ids: string[]): Promise<PerfilResumo[]> {
    if (ids.length === 0) return []
    const data = ok(await this.sb.from('profiles').select('id, nome, avatar_url').in('id', ids))
    return data as PerfilResumo[]
  }

  async regrasTrilha(): Promise<RegrasTrilha> {
    const { data, error } = await this.sb
      .from('trilha_regras')
      .select('*')
      .maybeSingle()
    if (error || !data) return { ...REGRAS_PADRAO } // sem a migração 036
    // Colunas ausentes (036 antiga) caem no padrão
    const r = data as Partial<RegrasTrilha>
    return {
      pontos_por_chave: r.pontos_por_chave ?? REGRAS_PADRAO.pontos_por_chave,
      peso_presenca: r.peso_presenca ?? REGRAS_PADRAO.peso_presenca,
      peso_parceria: r.peso_parceria ?? REGRAS_PADRAO.peso_parceria,
      preco_por_passo: r.preco_por_passo ?? REGRAS_PADRAO.preco_por_passo,
    }
  }

  async salvarRegrasTrilha(r: RegrasTrilha) {
    const { error } = await this.sb.rpc('salvar_regras_trilha', {
      p_pontos: r.pontos_por_chave,
      p_peso_presenca: r.peso_presenca,
      p_peso_parceria: r.peso_parceria,
      p_preco_por_passo: r.preco_por_passo,
    })
    if (error) throw new Error(traduz(error.message))
  }

  async confirmarPresenca(eventoId: string, data: string, vai: boolean) {
    const uid = await this.requireUid()
    if (vai) {
      ok(
        await this.sb.from('confirmacoes_presenca').upsert(
          { user_id: uid, evento_id: eventoId, data },
          { onConflict: 'user_id,evento_id,data' },
        ),
      )
    } else {
      ok(
        await this.sb
          .from('confirmacoes_presenca')
          .delete()
          .eq('user_id', uid)
          .eq('evento_id', eventoId)
          .eq('data', data),
      )
    }
  }

  // ---- Organizador ----

  async getAttendance(
    inicioISO: string,
    fimISO: string,
  ): Promise<AttendanceRow[]> {
    const inicio = new Date(`${inicioISO}T00:00:00`).toISOString()
    const fim = new Date(`${fimISO}T23:59:59`).toISOString()
    // Um semestre de check-ins passa das mil linhas com folga; sem
    // paginar, a frequência do painel só mostraria as semanas mais
    // recentes (ver `todasAsLinhas`). `id` desempata a ordem por data.
    const data = (await todasAsLinhas<Record<string, unknown>>((de, ate) =>
      this.sb
        .from('checkins')
        .select(
          'id, criado_em, foto_url, presenca_anulada, locais:checkin_locais(challenge_id), autor:profiles!user_id(nome, turmas:profile_turmas(turma, papel_danca))',
        )
        .gte('criado_em', inicio)
        .lte('criado_em', fim)
        .order('criado_em', { ascending: false })
        .order('id')
        .range(de, ate),
    )) as unknown as Array<{
      id: string
      criado_em: string
      foto_url: string
      presenca_anulada: boolean | null
      locais: Array<{ challenge_id: string }> | null
      autor: { nome: string; turmas: TurmaMembro[] | null } | null
    }>
    return data.map((c) => ({
      id: c.id,
      data: c.criado_em,
      nome: c.autor?.nome ?? 'Alguém',
      turma: turmaLabel(c.autor?.turmas ?? []) ?? '',
      foto_url: c.foto_url,
      locais: (c.locais ?? []).map((l) => l.challenge_id),
      presencaAnulada: c.presenca_anulada === true,
    }))
  }

  async anularPresenca(checkinId: string, anulada: boolean) {
    const { error } = await this.sb.rpc('anular_presenca', {
      p_checkin: checkinId,
      p_valor: anulada,
    })
    if (error) throw new Error(traduz(error.message))
  }

  async eventosDivulgacao(): Promise<EventoDivulgacao[]> {
    return todasAsLinhas<EventoDivulgacao>((de, ate) =>
      this.sb
        .from('divulgacao_eventos')
        .select('divulgacao, user_id, evento, criado_em')
        .order('id')
        .range(de, ate),
    )
  }

  async listReports(): Promise<Report[]> {
    const data = ok(
      await this.sb
        .from('reports')
        .select(
          `id, checkin_id, motivo, criado_em,
           denunciante:profiles!user_id(nome),
           checkin:checkins(foto_url, autor:profiles!user_id(nome))`,
        )
        .eq('resolvido', false)
        .order('criado_em', { ascending: false }),
    ) as unknown as Array<Record<string, unknown>>
    return data.map((r) => {
      const checkin = r.checkin as {
        foto_url: string
        autor: { nome: string } | null
      } | null
      return {
        id: r.id as string,
        checkin_id: r.checkin_id as string,
        motivo: r.motivo as string | null,
        criado_em: r.criado_em as string,
        foto_url: checkin?.foto_url ?? null,
        autor_nome: checkin?.autor?.nome ?? null,
        denunciante_nome:
          (r.denunciante as { nome: string } | null)?.nome ?? null,
      }
    })
  }

  async resolveReport(id: string, removerPost: boolean) {
    if (removerPost) {
      const { data } = await this.sb
        .from('reports')
        .select('checkin_id')
        .eq('id', id)
        .maybeSingle()
      if (data) await this.deleteCheckin(data.checkin_id)
    } else {
      ok(await this.sb.from('reports').update({ resolvido: true }).eq('id', id))
    }
  }

  async listAlunosCadastrados(): Promise<AlunoCadastrado[]> {
    // Lista de chamada grande (várias turmas, semestres acumulados)
    // passa das mil linhas — e uma chamada cortada matricularia só
    // parte da turma (ver `todasAsLinhas`).
    const data = (await todasAsLinhas<Record<string, unknown>>((de, ate) =>
      this.sb
        .from('alunos_cadastrados')
        .select('*')
        .order('nome')
        .order('id')
        .range(de, ate),
    )) as unknown as AlunoCadastrado[]
    return data
  }

  async saveAlunoCadastrado(a: {
    nome: string
    telefone: string
    turma: string
    papel_danca: PapelDanca | null
  }) {
    ok(
      await this.sb.from('alunos_cadastrados').insert({
        nome: a.nome.trim() || null,
        telefone: a.telefone.trim(),
        turma: a.turma,
        papel_danca: a.papel_danca,
      }),
    )
  }

  async deleteAlunoCadastrado(id: string) {
    ok(await this.sb.from('alunos_cadastrados').delete().eq('id', id))
  }

  async matricularAlunos(plano: PessoaMatricula[]) {
    const comConta = plano.filter((p) => p.userId)
    const semConta = plano.filter((p) => !p.userId)

    // ---- Quem já tem conta: troca as turmas do perfil ----
    // A planilha do semestre é a verdade: turma que sumiu do arquivo
    // precisa mesmo sumir. Mas GRAVA as turmas novas (upsert) ANTES de
    // apagar as velhas — mesmo bug do saveChallenge: matrícula processa
    // lotes de até 100 pessoas, cada upsert/delete é uma ida à rede
    // separada sem transação amarrando as duas, e "apaga tudo, insere
    // depois" deixava quem já tinha conta SEM TURMA NENHUMA se a rede
    // caísse no meio — até alguém rodar a matrícula de nascença, sem
    // aviso nenhum para o aluno. Nesta ordem, o pior cenário de uma
    // falha no meio do caminho é sobrar uma turma antiga a mais, nunca
    // faltar a nova.
    //
    // Diferente do desafio, aqui cada pessoa tem seu PRÓPRIO conjunto de
    // turmas novas — não dá para apagar "o que sobrou" com uma condição
    // só para o lote inteiro. Busca o que cada um tinha antes, upserta o
    // conjunto novo (chave é user_id+turma) e só apaga, por pessoa, o
    // que ficou de fora do novo conjunto dela.
    if (comConta.length > 0) {
      const idsComConta = comConta.map((p) => p.userId!)
      const existentes: { user_id: string; turma: string }[] = []
      for (const lote of emLotes(idsComConta, 100)) {
        existentes.push(
          ...(ok(
            await this.sb
              .from('profile_turmas')
              .select('user_id, turma')
              .in('user_id', lote),
          ) as { user_id: string; turma: string }[]),
        )
      }

      const vinculos = comConta.flatMap((p) =>
        p.turmasNovas
          .filter((t) => t.turma)
          .map((t) => ({
            user_id: p.userId!,
            turma: t.turma!,
            papel_danca: t.papel_danca,
          })),
      )
      if (vinculos.length > 0) {
        ok(
          await this.sb
            .from('profile_turmas')
            .upsert(vinculos, { onConflict: 'user_id,turma' }),
        )
      }

      const novasPorUsuario = new Map<string, Set<string>>()
      for (const v of vinculos) {
        if (!novasPorUsuario.has(v.user_id)) {
          novasPorUsuario.set(v.user_id, new Set())
        }
        novasPorUsuario.get(v.user_id)!.add(v.turma)
      }
      const sobrasPorUsuario = new Map<string, string[]>()
      for (const e of existentes) {
        if (novasPorUsuario.get(e.user_id)?.has(e.turma)) continue
        if (!sobrasPorUsuario.has(e.user_id)) sobrasPorUsuario.set(e.user_id, [])
        sobrasPorUsuario.get(e.user_id)!.push(e.turma)
      }
      for (const [userId, turmas] of sobrasPorUsuario) {
        ok(
          await this.sb
            .from('profile_turmas')
            .delete()
            .eq('user_id', userId)
            .in('turma', turmas),
        )
      }
    }

    // ---- Quem ainda não tem conta: troca a linha da chamada ----
    // Mesma ordem invertida, mas mais simples: cada linha nova é um
    // insert com id novo, sem relação nenhuma com os ids antigos — não
    // precisa diferença nenhuma, só gravar as novas antes de apagar as
    // velhas (que já são conhecidas por id).
    const linhas = semConta.flatMap((p) =>
      p.turmasNovas.map((t) => ({
        nome: p.nome,
        telefone: p.telefone.trim(),
        turma: t.turma,
        papel_danca: t.papel_danca,
      })),
    )
    if (linhas.length > 0) {
      ok(await this.sb.from('alunos_cadastrados').insert(linhas))
    }
    const idsVelhos = semConta.flatMap((p) => p.linhasChamada.map((l) => l.id))
    for (const lote of emLotes(idsVelhos, 100)) {
      ok(await this.sb.from('alunos_cadastrados').delete().in('id', lote))
    }

    return { perfis: comConta.length, chamada: semConta.length }
  }

  async limparChamadaComConta() {
    const [alunos, perfis] = await Promise.all([
      this.listAlunosCadastrados(),
      this.listProfiles(),
    ])
    const alvo = alunos.filter((a) =>
      perfis.some((p) => p.telefone && telefonesIguais(a.telefone, p.telefone)),
    )
    for (const lote of emLotes(alvo.map((a) => a.id), 100)) {
      ok(await this.sb.from('alunos_cadastrados').delete().in('id', lote))
    }
    return alvo.length
  }

  async semestreEncerrado() {
    // head + count: não traz linha nenhuma, só quer saber se existe
    const { count, error } = await this.sb
      .from('profile_turmas')
      .select('user_id', { count: 'exact', head: true })
    if (error) throw new Error(traduz(error.message))
    return (count ?? 0) === 0
  }

  async encerrarSemestre() {
    // Antes de apagar as matrículas: guarda o maior nível de cada um para
    // o acervo da trilha do semestre que vem (migração 040). Sem a
    // migração a função não existe, e o encerramento segue como antes.
    const { error: erroNiveis } = await this.sb.rpc('guardar_niveis_do_semestre')
    if (erroNiveis && !/guardar_niveis_do_semestre/.test(erroNiveis.message)) {
      throw new Error(traduz(erroNiveis.message))
    }
    // Formaturas (migração 049), também antes de apagar as matrículas:
    // cada uma vira o distintivo de formando. Sem a migração a função não
    // existe e o semestre fecha sem guardar; outro erro interrompe antes
    // de qualquer coisa ser apagada.
    const { error: erroFormandos } = await this.sb.rpc('guardar_formandos_do_semestre')
    if (erroFormandos && !/guardar_formandos_do_semestre/.test(erroFormandos.message)) {
      throw new Error(traduz(erroFormandos.message))
    }
    // Equipe do semestre (migração 050): foto dos cargos para o
    // distintivo da diretoria. Só premia — os cargos NÃO são removidos;
    // a troca de equipe segue à mão no painel. Sem a migração, segue.
    const { error: erroEquipe } = await this.sb.rpc('guardar_equipe_do_semestre')
    if (erroEquipe && !/guardar_equipe_do_semestre/.test(erroEquipe.message)) {
      throw new Error(traduz(erroEquipe.message))
    }
    // Caça aos professores (migração 041), também antes de apagar as
    // matrículas: o papel de quem tem turma vem dela. Sem a migração a
    // função não existe e o semestre fecha sem congelar; outro erro
    // interrompe antes de qualquer coisa ser apagada.
    try {
      await this.guardarCacaDoSemestre(await cacaParaCongelar(this))
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (!/guardar_caca_do_semestre/.test(msg)) throw new Error(traduz(msg))
    }
    const perfis = await this.listProfiles()
    const comTurma = perfis.filter((p) => p.turmas.length > 0)
    for (const lote of emLotes(comTurma.map((p) => p.id), 100)) {
      ok(await this.sb.from('profile_turmas').delete().in('user_id', lote))
    }

    // Quem dá aula também é zerado: a equipe do projeto tem rotatividade
    // alta de um semestre para o outro, e um vínculo de ensino que
    // sobrevive sozinho deixaria ex-professor vendo o feed da turma de
    // quem assumiu. Vem depois da matrícula, marcado na mão no painel.
    //
    // Se a migração 023 não estiver aplicada, `turmas_ensino` chega
    // sempre vazio (ver `ensinoPorUsuario`) e este laço não roda —
    // encerrar o semestre continua funcionando como antes.
    const comEnsino = perfis.filter((p) => p.turmas_ensino.length > 0)
    for (const lote of emLotes(comEnsino.map((p) => p.id), 100)) {
      ok(await this.sb.from('turma_professores').delete().in('user_id', lote))
    }
    // Ranking escondido para a cerimônia volta a aparecer: se ninguém
    // lembrou de revelar, o semestre acabou e não há mais suspense a
    // guardar. Sem a migração 048 a coluna não existe e segue sem isso.
    const { error: erroRanking } = await this.sb
      .from('challenges')
      .update({ ranking_oculto: false })
      .eq('ranking_oculto', true)
    if (erroRanking && !/ranking_oculto/.test(erroRanking.message)) {
      throw new Error(traduz(erroRanking.message))
    }

    // Fica registrado mesmo se ninguém tinha turma (comTurma vazio):
    // é o carimbo de quando o semestre virou, não uma contagem.
    const uid = await this.getSessionUserId()
    ok(
      await this.sb
        .from('semestres')
        .insert({ encerrado_por: uid }),
    )
    // Pessoas afetadas, não soma dos dois grupos: quem estuda numa turma
    // e dá aula em outra apareceria duas vezes na contagem que a tela
    // mostra ("N alunos ficaram sem turma").
    return new Set([...comTurma, ...comEnsino].map((p) => p.id)).size
  }

  async inicioSemestreAtual(): Promise<string | null> {
    const { data, error } = await this.sb
      .from('semestres')
      .select('encerrado_em')
      .order('encerrado_em', { ascending: false })
      .limit(1)
      .maybeSingle()
    // Sem a migração 017 a tabela não existe — cai no fallback de quem
    // chamou (data de criação da conta), sem quebrar a retrospectiva.
    if (error) return null
    return (data as { encerrado_em: string } | null)?.encerrado_em ?? null
  }

  async encerramentosDeSemestre(): Promise<string[]> {
    const { data, error } = await this.sb
      .from('semestres')
      .select('encerrado_em')
      .order('encerrado_em', { ascending: true })
    // Sem a migração 017: sem histórico, como em `inicioSemestreAtual`
    if (error) return []
    return (data as { encerrado_em: string }[]).map((s) => s.encerrado_em)
  }

  async listPerfisPublicos(): Promise<PerfilPublico[]> {
    // Colunas nomeadas de propósito: `*` traria o telefone junto, e a
    // busca é usada por qualquer aluno.
    const data = (await todasAsLinhas<Record<string, unknown>>((de, ate) =>
      this.sb
        .from('profiles')
        .select(
          'id, nome, avatar_url, criado_em, turmas:profile_turmas(turma, papel_danca), cargos:profile_cargos(cargo)',
        )
        .order('nome')
        .order('id')
        .range(de, ate),
    )) as unknown as Array<Record<string, unknown>>
    const [ensino, papeis] = await Promise.all([
      this.ensinoPorUsuario(),
      this.papelPrincipalPorUsuario(),
    ])
    return data.map((p) => {
      const {
        telefone: _semTelefone,
        email: _semEmail,
        ...publico
      } = this.mapProfile(p)
      return {
        ...publico,
        turmas_ensino: ensino.get(publico.id) ?? [],
        papel_principal: papeis ? (papeis.get(publico.id) ?? null) : undefined,
      }
    })
  }

  async listProfiles(): Promise<Profile[]> {
    const data = (await todasAsLinhas<Record<string, unknown>>((de, ate) =>
      this.sb
        .from('profiles')
        .select(SupabaseApi.PROFILE_SELECT)
        .order('nome')
        .order('id')
        .range(de, ate),
    )) as unknown as Array<Record<string, unknown>>
    const [ensino, papeis] = await Promise.all([
      this.ensinoPorUsuario(),
      this.papelPrincipalPorUsuario(),
    ])
    return data.map((p) => ({
      ...this.mapProfile(p),
      turmas_ensino: ensino.get(p.id as string) ?? [],
      papel_principal: papeis ? (papeis.get(p.id as string) ?? null) : undefined,
    }))
  }

  async addTurmaAluno(userId: string, turma: string, papel: PapelDanca | null) {
    ok(
      await this.sb
        .from('profile_turmas')
        .upsert(
          { user_id: userId, turma, papel_danca: papel },
          { onConflict: 'user_id,turma' },
        ),
    )
  }

  async removeTurmaAluno(userId: string, turma: string) {
    ok(
      await this.sb
        .from('profile_turmas')
        .delete()
        .eq('user_id', userId)
        .eq('turma', turma),
    )
  }

  async addTurmaEnsino(userId: string, turma: string) {
    ok(
      await this.sb
        .from('turma_professores')
        .upsert({ user_id: userId, turma }, { onConflict: 'user_id,turma' }),
    )
  }

  async removeTurmaEnsino(userId: string, turma: string) {
    ok(
      await this.sb
        .from('turma_professores')
        .delete()
        .eq('user_id', userId)
        .eq('turma', turma),
    )
  }

  // ---- Turmas do semestre ----

  async listTurmas(): Promise<Turma[]> {
    const data = ok(await this.sb.from('turmas').select('*').order('nome')) as Array<Record<string, unknown>>
    return data.map((t) => ({
      id: t.id as string,
      nome: t.nome as string,
      nivel: (t.nivel as NivelTrilha | null | undefined) ?? null,
      trilha_inicio: (t.trilha_inicio as string | null | undefined) ?? null,
    }))
  }

  async saveTurma(nome: string) {
    const limpo = nome.trim()
    if (!limpo) throw new Error('Nome da turma vazio')
    ok(await this.sb.from('turmas').insert({ nome: limpo }))
  }

  async deleteTurma(id: string) {
    ok(await this.sb.from('turmas').delete().eq('id', id))
  }

  // ---- Cargos do projeto ----

  async listCargos(): Promise<Cargo[]> {
    const data = ok(
      await this.sb.from('cargos').select('id, nome').order('ordem'),
    )
    return data as Cargo[]
  }

  async saveCargo(nome: string) {
    const limpo = nome.trim()
    if (!limpo) throw new Error('Nome do cargo vazio')
    ok(await this.sb.from('cargos').insert({ nome: limpo }))
  }

  async deleteCargo(id: string) {
    ok(await this.sb.from('cargos').delete().eq('id', id))
  }

  async listDJs(): Promise<PessoaDJ[]> {
    const data = ok(
      await this.sb
        .from('profile_cargos')
        .select('perfil:profiles!user_id(id, nome, avatar_url)')
        .eq('cargo', CARGO_DJ),
    ) as unknown as Array<{ perfil: PessoaDJ | null }>
    return data
      .map((r) => r.perfil)
      .filter((p): p is PessoaDJ => p !== null)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  }

  async addCargoAluno(userId: string, cargo: string) {
    ok(
      await this.sb
        .from('profile_cargos')
        .upsert({ user_id: userId, cargo }, { onConflict: 'user_id,cargo' }),
    )
  }

  async removeCargoAluno(userId: string, cargo: string) {
    ok(
      await this.sb
        .from('profile_cargos')
        .delete()
        .eq('user_id', userId)
        .eq('cargo', cargo),
    )
  }

  // ---- Distintivos personalizados ----

  async listDistintivos(): Promise<DistintivoDef[]> {
    const data = ok(
      await this.sb
        .from('distintivos')
        .select(
          'id, emoji, titulo, descricao, concedidos:distintivos_concedidos(count)',
        )
        .order('criado_em'),
    ) as unknown as Array<Record<string, unknown>>
    return data.map((d) => ({
      id: d.id as string,
      emoji: d.emoji as string,
      titulo: d.titulo as string,
      descricao: (d.descricao as string) ?? '',
      concedidos:
        (d.concedidos as Array<{ count: number }>)?.[0]?.count ?? 0,
    }))
  }

  async saveDistintivo(d: DistintivoDefInput) {
    const titulo = d.titulo.trim()
    if (!titulo) throw new Error('Título do distintivo vazio')
    if (!d.emoji.trim()) throw new Error('Escolha um emoji para o distintivo')
    const uid = await this.requireUid()
    ok(
      await this.sb.from('distintivos').insert({
        emoji: d.emoji.trim(),
        titulo,
        descricao: d.descricao.trim(),
        criado_por: uid,
      }),
    )
  }

  async deleteDistintivo(id: string) {
    ok(await this.sb.from('distintivos').delete().eq('id', id))
  }

  async listRecebedores(distintivoId: string): Promise<DistintivoRecebedor[]> {
    const data = ok(
      await this.sb
        .from('distintivos_concedidos')
        .select('user_id, concedido_em, perfil:profiles(nome)')
        .eq('distintivo_id', distintivoId)
        .order('concedido_em', { ascending: false }),
    ) as unknown as Array<{
      user_id: string
      concedido_em: string
      perfil: { nome: string } | null
    }>
    return data.map((r) => ({
      user_id: r.user_id,
      nome: r.perfil?.nome ?? 'Alguém',
      concedido_em: r.concedido_em,
    }))
  }

  async concederDistintivo(distintivoId: string, userIds: string[]) {
    if (userIds.length === 0) return
    ok(
      await this.sb.from('distintivos_concedidos').upsert(
        userIds.map((user_id) => ({ distintivo_id: distintivoId, user_id })),
        { onConflict: 'distintivo_id,user_id' },
      ),
    )
  }

  async revogarDistintivo(distintivoId: string, userId: string) {
    ok(
      await this.sb
        .from('distintivos_concedidos')
        .delete()
        .eq('distintivo_id', distintivoId)
        .eq('user_id', userId),
    )
  }

  async distintivosDe(userId: string): Promise<Badge[]> {
    const data = ok(
      await this.sb
        .from('distintivos_concedidos')
        .select('concedido_em, distintivo:distintivos(id, emoji, titulo, descricao)')
        .eq('user_id', userId),
    ) as unknown as Array<{ concedido_em: string; distintivo: DistintivoBasico | null }>
    return data
      .filter(
        (r): r is { concedido_em: string; distintivo: DistintivoBasico } =>
          r.distintivo !== null,
      )
      .map((r) => ({
        id: `custom-${r.distintivo.id}`,
        emoji: r.distintivo.emoji,
        titulo: r.distintivo.titulo,
        descricao: r.distintivo.descricao,
        alcancadoEm: r.concedido_em,
      }))
  }

  // ---- Push ----

  // ---- Modo DJ e pedidos de música ----

  /**
   * Chama uma Edge Function e traz para a tela a mensagem `{ erro }` que
   * ela devolveu — sem isso o aluno veria "Edge Function returned a
   * non-2xx status code".
   */
  private async invocar<T>(nome: string, corpo: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.sb.functions.invoke(nome, { body: corpo })
    if (error) {
      let mensagem = error.message
      const contexto = (error as { context?: Response }).context
      if (contexto && typeof contexto.json === 'function') {
        const j = (await contexto.json().catch(() => null)) as { erro?: string } | null
        if (j?.erro) mensagem = j.erro
      }
      throw new Error(mensagem)
    }
    return data as T
  }

  /** RPC sem retorno útil, com a mensagem do banco traduzida. */
  private async rpcSimples(nome: string, args?: Record<string, unknown>) {
    const { error } = await this.sb.rpc(nome, args)
    if (error) throw new Error(traduz(error.message))
  }

  async minhaConexaoDJ(): Promise<ConexaoDJ> {
    const { data, error } = await this.sb.rpc('minha_conexao_dj')
    if (error) throw new Error(traduz(error.message))
    return data as ConexaoDJ
  }

  async conectarSpotify(code: string, redirectUri: string) {
    const r = await this.invocar<{ resultado: ResultadoConexao }>('spotify-conectar', {
      code,
      redirect_uri: redirectUri,
    })
    return r.resultado
  }

  async desconectarSpotify() {
    await this.rpcSimples('desconectar_spotify')
  }

  async sessaoDJAberta(): Promise<SessaoDJ | null> {
    const data = ok(
      await this.sb
        .from('dj_sessoes')
        .select(
          // `*` e não a lista de colunas: assim `fecha_em` vem quando a
          // migração 034 já rodou, e a consulta não quebra quando não.
          '*, dj:profiles!dj_user_id(nome), pedido:pedidos_musica!tocando_pedido_id(perfil:profiles!user_id(nome, avatar_url))',
        )
        .is('fechada_em', null)
        .maybeSingle(),
    ) as unknown as {
      id: string
      dj_user_id: string
      noite: string
      aberta_em: string
      aviso: SessaoDJ['aviso']
      tocando_titulo: string | null
      tocando_artista: string | null
      tocando_capa: string | null
      tocando_pedido_id: string | null
      atualizado_em: string | null
      fecha_em?: string | null
      dj: { nome: string } | null
      pedido: { perfil: { nome: string; avatar_url: string | null } | null } | null
    } | null
    if (!data) return null
    // Venceu e o agendamento ainda não passou para fechar (até 15 s):
    // para quem olha, os pedidos já fecharam.
    if (data.fecha_em && new Date(data.fecha_em).getTime() <= Date.now()) return null
    return {
      id: data.id,
      dj_user_id: data.dj_user_id,
      fecha_em: data.fecha_em ?? null,
      dj_nome: data.dj?.nome ?? 'Alguém',
      noite: data.noite,
      aberta_em: data.aberta_em,
      aviso: data.aviso,
      tocando: data.tocando_titulo
        ? {
            titulo: data.tocando_titulo,
            artista: data.tocando_artista ?? '',
            capa_url: data.tocando_capa,
            pedido_id: data.tocando_pedido_id,
            pedido_por: data.pedido?.perfil?.nome ?? null,
            pedido_por_avatar: data.pedido?.perfil?.avatar_url ?? null,
          }
        : null,
      atualizado_em: data.atualizado_em,
    }
  }

  async ligarModoDJ(assumir: boolean): Promise<ResultadoLigarDJ> {
    const { data, error } = await this.sb.rpc('ligar_modo_dj', { p_assumir: assumir })
    if (error) throw new Error(traduz(error.message))
    return data as ResultadoLigarDJ
  }

  async desligarModoDJ() {
    await this.rpcSimples('desligar_modo_dj')
  }

  async programarFechamentoDJ(fechaEm: string | null) {
    await this.rpcSimples('programar_fechamento_dj', { p_fecha_em: fechaEm })
  }

  async cutucarLoopDJ() {
    // Não é crítico: se falhar, o cron passa no próximo minuto
    try {
      await this.invocar('dj-loop', {})
    } catch (e) {
      console.warn('[dj] o loop não respondeu agora', e)
    }
  }

  assinarSessaoDJ(cb: () => void) {
    const channel = this.sb
      .channel('dj-sessao')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dj_sessoes' }, cb)
      .subscribe()
    return () => {
      void this.sb.removeChannel(channel)
    }
  }

  async buscarMusicas(q: string) {
    const r = await this.invocar<{ faixas: FaixaSpotify[] }>('spotify-buscar', { q })
    return r.faixas
  }

  async playerAgora() {
    const r = await this.invocar<{ player: PlayerAgora | null }>('spotify-player', { acao: 'estado' })
    return r.player
  }

  async playSpotify() {
    await this.invocar('spotify-player', { acao: 'play' })
  }

  async pedirMusica(f: FaixaSpotify) {
    await this.rpcSimples('pedir_musica', {
      p_uri: f.uri,
      p_titulo: f.titulo,
      p_artista: f.artista,
      p_capa: f.capa_url,
      p_duracao: f.duracao_ms,
    })
  }

  async cancelarPedido(id: string) {
    await this.rpcSimples('cancelar_pedido', { p_id: id })
  }

  /** A noite da sessão aberta — é dela que a fila é. */
  private async noiteDaSessao(): Promise<string | null> {
    const d = ok(
      await this.sb.from('dj_sessoes').select('noite').is('fechada_em', null).maybeSingle(),
    ) as { noite: string } | null
    return d?.noite ?? null
  }

  async filaDaNoite(): Promise<PedidoNaFila[]> {
    const noite = await this.noiteDaSessao()
    if (!noite) return []
    const rows = ok(await this.sb.rpc('fila_da_noite', { p_noite: noite })) as Array<
      Omit<PedidoNaFila, 'uri' | 'status' | 'enviado_em'> & { track_uri: string; status: string }
    >
    return rows.map(({ track_uri, ...r }) => ({
      ...r,
      uri: track_uri,
      status: r.status as PedidoNaFila['status'],
      // A fila do rodízio só tem quem ainda espera a vez
      enviado_em: null,
    }))
  }

  async pedidosDaNoite(): Promise<PedidoMusica[]> {
    const noite = await this.noiteDaSessao()
    if (!noite) return []
    // Uma noite tem dezenas de pedidos, longe do teto de 1000 linhas
    const rows = ok(
      await this.sb
        .from('pedidos_musica')
        .select(
          'id, noite, user_id, track_uri, titulo, artista, capa_url, duracao_ms, pedido_em, status, enviado_em, perfil:profiles!user_id(nome, avatar_url)',
        )
        .eq('noite', noite)
        .neq('status', 'cancelado')
        .order('pedido_em'),
    ) as unknown as Array<{
      id: string
      noite: string
      user_id: string
      track_uri: string
      titulo: string
      artista: string
      capa_url: string | null
      duracao_ms: number
      pedido_em: string
      status: PedidoMusica['status']
      enviado_em: string | null
      perfil: { nome: string; avatar_url: string | null } | null
    }>
    return rows.map((r) => ({
      id: r.id,
      noite: r.noite,
      user_id: r.user_id,
      nome: r.perfil?.nome ?? 'Alguém',
      avatar_url: r.perfil?.avatar_url ?? null,
      uri: r.track_uri,
      titulo: r.titulo,
      artista: r.artista,
      capa_url: r.capa_url,
      duracao_ms: r.duracao_ms,
      pedido_em: r.pedido_em,
      status: r.status,
      enviado_em: r.enviado_em,
    }))
  }

  /**
   * Pedidos da pessoa que tocaram E cuja noite ainda vale: se a
   * organização anulou o check-in daquela noite, os pedidos dela saem
   * da conta junto (ver `noitesNaoAnuladas`).
   */
  private async tocadasQueContam(userId: string, desde?: string) {
    // Um semestre de pedidos de uma pessoa fica longe das 1000 linhas
    let consulta = this.sb
      .from('pedidos_musica')
      .select('noite, track_uri, titulo, artista, capa_url, tocou_em')
      .eq('user_id', userId)
      .eq('status', 'tocou')
    if (desde) consulta = consulta.gte('tocou_em', desde)
    const [rows, checkins] = await Promise.all([consulta, this.checkinsDe(userId)])
    const valem = noitesNaoAnuladas(checkins)
    return (ok(rows) as Array<{
      noite: string
      track_uri: string
      titulo: string
      artista: string
      capa_url: string | null
      tocou_em: string
    }>).filter((r) => valem.has(r.noite))
  }

  async musicasTocadasDesde(userId: string, desde: string): Promise<MusicaTocada[]> {
    return (await this.tocadasQueContam(userId, desde)).map(({ noite: _, track_uri, ...r }) => ({
      ...r,
      uri: track_uri,
    }))
  }

  async musicasTocadasDe(userId: string) {
    return (await this.tocadasQueContam(userId)).length
  }

  async savePushSubscription(sub: PushSubscriptionJSON) {
    const uid = await this.requireUid()
    if (!sub.endpoint) return
    ok(
      await this.sb.from('push_subscriptions').upsert(
        {
          endpoint: sub.endpoint,
          user_id: uid,
          subscription: sub,
        },
        { onConflict: 'endpoint' },
      ),
    )
  }
}
