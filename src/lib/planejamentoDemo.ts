import { mondayOf, toISODate } from './dates'
import type { DadosPlano, ItemPlano, ItemSolto, Planejamento, TipoItem } from './planejamento'
import { somaDias } from './trilha'
import { novoId } from './uuid'

/**
 * Planejamento de exemplo do modo demonstração, em volta da semana de hoje.
 *
 * TUDO INVENTADO, de propósito: este arquivo vai no JavaScript público do
 * app. O planejamento de verdade (nomes da equipe, critérios de avaliação)
 * mora só no banco, que só a organização lê.
 */
export function planejamentoDemo(agora: Date): { plano: Planejamento; itens: ItemPlano[] } {
  const base = toISODate(mondayOf(agora))
  /** Dia `d` (0 = segunda) da semana `s`, contada a partir da atual. */
  const dia = (s: number, d: number) => somaDias(base, s * 7 + d)
  const plano: Planejamento = { id: novoId(), nome: 'Semestre demo', inicio: dia(-5, 0), fim: dia(6, 6) }

  const itens: ItemPlano[] = []
  const novo = <T extends TipoItem>(tipo: T, dados: DadosPlano[T]) => {
    const solto = { tipo, ordem: itens.length + 1, dados } as unknown as ItemSolto
    const item = { ...solto, id: novoId(), planejamento_id: plano.id } as ItemPlano
    itens.push(item)
    return item.id
  }
  const data = (
    nome: string,
    categoria: DadosPlano['data']['categoria'],
    de: string,
    resto: Partial<DadosPlano['data']> = {},
  ) => novo('data', { nome, categoria, de, ate: '', hora: '', local: '', publico: '', detalhe: '', ...resto })

  const fixo = { hora: '19h às 21h', local: 'Salão do Espaço Livre' }
  const turma = (nome: string, trilha: string, etapa: string, d: number, semana: number, aulas = 8) =>
    novo('turma', { nome, trilha, etapa, dias: [d], inicio: dia(semana, (d + 6) % 7), aulas, ...fixo })
  const ini1 = turma('Iniciante 01 (terça)', 'Iniciante 01', '1º ciclo', 2, -4)
  const ini2 = turma('Iniciante 02 (quarta)', 'Iniciante 02', '1º ciclo', 3, -4)
  const inter = turma('Intermediário', 'Intermediário', 'Semestre', 4, -4, 10)
  const av = turma('Avançado', 'Avançado', 'Semestre', 1, -3, 9)

  const temas: Record<string, [conteudo: string, foco: string][]> = {
    'Iniciante 01': [
      ['Base e abraço', 'Ritmo'], ['Giro simples', 'Marcação'], ['Caminhada', 'Contato'],
      ['Giro junto', 'Contato'], ['Chuveirinho', 'Marcação'], ['Músicas lentas e rápidas', 'Ritmo'],
      ['Combos', 'Ritmo e Marcação'], ['Feedback', ''],
    ],
    'Iniciante 02': [
      ['Costas com costas', 'Troca de lado'], ['Giro invertido', 'Marcação'], ['Paulista', 'Contato'],
      ['Facão', 'Contato'], ['Manivela', 'Troca de lado'], ['Pan-americano', 'Ritmo'],
      ['Combos', 'Troca de lado'], ['Feedback', ''],
    ],
    Intermediário: [
      ['Revisão do nível anterior', 'Marcação'], ['Sacada', 'Contato'], ['Quarta base', 'Troca de lado'],
      ['Borboleta', 'Condução'], ['Sete pisadas', 'Ritmo'], ['Trava', 'Condução'],
      ['Inversão', 'Troca de lado'], ['A definir', ''], ['A definir', ''], ['Feedback', ''],
    ],
    Avançado: [
      ['Variações de ritmo', 'Ritmo'], ['Musicalidade', 'Expressão'], ['Repique', 'Ritmo'],
      ['Leque', 'Condução'], ['Arrasta-pé', 'Expressão'], ['Quartas avançadas', 'Troca de lado'],
      ['Dança circular', 'Contato'], ['Improviso', 'Expressão'], ['Feedback', ''],
    ],
  }
  for (const [trilha, lista] of Object.entries(temas))
    lista.forEach(([conteudo, foco], i) =>
      novo('conteudo', { trilha, numero: i + 1, conteudo, foco, aquecimento: i % 2 ? '' : 'Andando pelo salão' }),
    )

  const equipe = [
    ['Maria Bonita + Luiz Xote', 'Chico Baião'],
    ['Rosa Fulô + Zé Triângulo', 'A confirmar: Ana Xaxado'],
    ['Dona Sanfona + João Zabumba', 'Chico Baião, Ana Xaxado'],
  ]
  for (const [turma_id, d] of [[av, 0], [ini1, 1], [ini2, 2], [inter, 3]] as const)
    for (const s of [0, 1]) {
      const [professores, monitores] = equipe[(d + s) % 3]
      novo('escala', { turma_id, data: dia(s, d), professores, monitores })
    }

  data('Inscrições', 'inscricao', dia(-5, 0), { ate: dia(-5, 4), publico: 'Todas as turmas' })
  data('Dia de nivelamento', 'nivelamento', dia(-5, 6), { local: 'Ginásio', publico: 'Todas as turmas' })
  data('Treinamento de didática', 'treinamento', dia(-5, 2), { ...fixo, publico: 'Equipe de ensino' })
  data('Feriado municipal', 'feriado', dia(-2, 2))
  data('Reunião de alinhamento', 'reuniao', dia(0, 6), { hora: '19h', local: 'Online', publico: 'Equipe' })
  data('Treinamento de condução', 'treinamento', dia(1, 5), { hora: '14h às 16h', local: fixo.local, publico: 'Equipe de ensino' })
  data('Semana de provas', 'aviso', dia(2, 0), { ate: dia(2, 4) })
  data('Inscrições do 2º ciclo', 'inscricao', dia(4, 0), { ate: dia(4, 4), publico: 'Iniciantes' })
  data('Nivelamento do 2º ciclo', 'nivelamento', dia(4, 6), { local: 'Ginásio', publico: 'Iniciantes' })
  data('Workshop', 'workshop', dia(5, 5), { hora: '14h às 17h', local: 'A definir', publico: 'Todas as turmas', detalhe: 'Professor convidado a definir' })
  data('Forró na Rep', 'rep', dia(5, 5), { hora: '22h', local: 'A definir', publico: 'Todos' })
  novo('troca', { turma_id: inter, sem_aula: dia(1, 3), repoe_em: dia(1, 4), motivo: 'Salão ocupado' })

  for (const [trilha, grupo, nome, descricao] of [
    ['Iniciante 01', 'Base', 'Ritmo', 'Manter as pisadas no tempo da música'],
    ['Iniciante 01', 'Base', 'Marcação', 'Transferir o peso com clareza'],
    ['Iniciante 01', 'Base', 'Contato', 'Abraço confortável para os dois'],
    ['Iniciante 02', 'Base', 'Contato', 'Manter o abraço durante os giros'],
    ['Iniciante 02', 'Deslocamento', 'Troca de lado', 'Abrir e ocupar os espaços'],
    ['Intermediário', 'Condução', 'Condução', 'Convidar no tempo certo, sem força'],
    ['Avançado', 'Musicalidade', 'Expressão', 'Dançar o que a música pede'],
    ['Avançado', 'Musicalidade', 'Improviso', 'Sair do combinado sem perder o par'],
    ['Avançado', 'Condução', 'Deslocamento', 'Usar o salão inteiro com conforto'],
  ])
    novo('conceito', { trilha, grupo, nome, descricao })

  for (const [inicio, fim, nome, publico, responsaveis] of [
    ['09h00', '10h30', 'Nivelamento dos iniciantes', 'Quem quer entrar no Iniciante', 'Maria Bonita'],
    ['10h30', '12h00', 'Nivelamento do Intermediário', 'Candidatos ao Intermediário', ''],
    ['12h00', '13h00', 'Listas e resultado', 'Equipe', 'Dona Sanfona'],
  ])
    novo('horario', { inicio, fim, nome, publico, responsaveis })

  novo('regra', { secao: 'inscricoes', titulo: 'Quem está em dúvida', texto: 'Pode se inscrever em dois níveis e fica no que o nivelamento indicar.' })
  novo('regra', { secao: 'estrelas', titulo: '3 estrelas', texto: 'Fez bem o que a turma pede.' })
  novo('regra', { secao: 'estrelas', titulo: '2 estrelas', texto: 'Precisa treinar mais.' })
  novo('regra', { secao: 'estrelas', titulo: '1 estrela', texto: 'Ainda não consegue fazer.' })
  novo('regra', { secao: 'avaliacao', titulo: 'Como funciona', texto: 'Exemplo de texto: aqui fica a explicação da avaliação.' })
  novo('corte', { trilha: 'Iniciante 01', faixa: '', reprova: '2', conversa: '1', conversa2: '3' })
  novo('corte', { trilha: 'Avançado', faixa: '', reprova: '2', conversa: '1', conversa2: '2' })
  novo('corte', { trilha: 'Iniciante 02', faixa: '', reprova: '3', conversa: '2', conversa2: '3' })
  novo('pendencia', { titulo: 'Som da festa', texto: 'Ver quem leva a caixa.', feita: false })
  novo('pendencia', { titulo: 'Reservar o salão', texto: 'Confirmado de segunda a quinta.', feita: true })
  return { plano, itens }
}
