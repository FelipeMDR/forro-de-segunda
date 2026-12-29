import { useEffect, useId, useState } from 'react'
import { BotaoAcao, ChipEscolha, Confirmar, Folha } from '../../../components/ui'
import { useToast } from '../../../context/ToastContext'
import { CATEGORIAS, doTipo, trilhasDoPlano, type DadosPlano, type ItemPlano, type ItemPlanoInput, type TipoItem } from '../../../lib/planejamento'
import { DIAS_ABREV } from '../../../lib/types'
import { Campo } from '../contexto'

/**
 * Um formulário só para tudo o que se edita no planejamento. Cada tipo de
 * item diz quais campos tem; a folha desenha, valida e salva. Tipo novo é
 * uma entrada nesta tabela, não uma tela.
 */
interface CampoDef {
  chave: string
  rotulo: string
  /** texto (padrão), area, data, numero, dias, turma, trilha, categoria */
  tipo?: 'texto' | 'area' | 'data' | 'numero' | 'dias' | 'turma' | 'trilha' | 'categoria'
  obrigatorio?: boolean
  exemplo?: string
  dica?: string
  /** Divide a linha com o campo vizinho. */
  meio?: boolean
}

const FORMULARIOS: Record<TipoItem, { nome: string; novo: string; dica?: string; campos: CampoDef[] }> = {
  turma: {
    nome: 'Turma',
    novo: 'Nova turma',
    dica: 'As aulas se ajustam sozinhas: feriados são pulados até completar o número de aulas.',
    campos: [
      { chave: 'nome', rotulo: 'Nome da turma', obrigatorio: true, exemplo: 'Ex.: Iniciante 1 (terça)' },
      { chave: 'trilha', rotulo: 'Conteúdo de', tipo: 'trilha', obrigatorio: true, dica: 'Turmas com o mesmo conteúdo dão as mesmas aulas.' },
      { chave: 'dias', rotulo: 'Dias de aula', tipo: 'dias', obrigatorio: true },
      { chave: 'inicio', rotulo: 'Começa em', tipo: 'data', obrigatorio: true, meio: true },
      { chave: 'aulas', rotulo: 'Nº de aulas', tipo: 'numero', obrigatorio: true, meio: true },
      { chave: 'hora', rotulo: 'Horário', exemplo: '19h às 21h', meio: true },
      { chave: 'etapa', rotulo: 'Etapa', exemplo: '1º ciclo', meio: true },
      { chave: 'local', rotulo: 'Local' },
    ],
  },
  conteudo: {
    nome: 'Tema da aula',
    novo: 'Novo tema de aula',
    dica: 'Vale para todas as turmas com este conteúdo, na aula de mesmo número.',
    campos: [
      { chave: 'conteudo', rotulo: 'O que vai ser ensinado', tipo: 'area', obrigatorio: true },
      { chave: 'foco', rotulo: 'Foco', exemplo: 'Ex.: Marcação e Ritmo', dica: 'Conceitos citados aqui aparecem explicados na aula.' },
      { chave: 'aquecimento', rotulo: 'Aquecimento' },
      { chave: 'trilha', rotulo: 'Conteúdo de', tipo: 'trilha', obrigatorio: true, meio: true },
      { chave: 'numero', rotulo: 'Aula nº', tipo: 'numero', obrigatorio: true, meio: true },
    ],
  },
  data: {
    nome: 'Data',
    novo: 'Nova data',
    campos: [
      { chave: 'nome', rotulo: 'O que acontece', obrigatorio: true },
      { chave: 'categoria', rotulo: 'Tipo', tipo: 'categoria', dica: 'Feriado tira a aula do dia. Os outros só aparecem no calendário.' },
      { chave: 'de', rotulo: 'Dia', tipo: 'data', obrigatorio: true, meio: true },
      { chave: 'ate', rotulo: 'Até (se durar mais)', tipo: 'data', meio: true },
      { chave: 'hora', rotulo: 'Horário', exemplo: '14h às 16h', meio: true },
      { chave: 'publico', rotulo: 'Para quem', meio: true },
      { chave: 'local', rotulo: 'Local' },
      { chave: 'detalhe', rotulo: 'Detalhes', tipo: 'area' },
    ],
  },
  troca: {
    nome: 'Aula em data diferente',
    novo: 'Trocar a data de uma aula',
    dica: 'Sem data de reposição, a aula passa para a próxima semana e as seguintes andam junto.',
    campos: [
      { chave: 'turma_id', rotulo: 'Turma', tipo: 'turma', obrigatorio: true },
      { chave: 'sem_aula', rotulo: 'Não tem aula em', tipo: 'data', obrigatorio: true, meio: true },
      { chave: 'repoe_em', rotulo: 'Repõe em', tipo: 'data', meio: true },
      { chave: 'motivo', rotulo: 'Motivo', exemplo: 'Ex.: Salão ocupado' },
    ],
  },
  escala: {
    nome: 'Equipe da aula',
    novo: 'Equipe da aula',
    dica: 'Escreva “A confirmar” antes de um nome para ele virar pendência.',
    campos: [
      { chave: 'professores', rotulo: 'Professores', exemplo: 'Ex.: Ana + João' },
      { chave: 'monitores', rotulo: 'Monitores', exemplo: 'Ex.: Bia, Caio' },
    ],
  },
  conceito: {
    nome: 'Conceito',
    novo: 'Novo conceito',
    campos: [
      { chave: 'nome', rotulo: 'Conceito', obrigatorio: true },
      { chave: 'descricao', rotulo: 'O que significa', tipo: 'area' },
      { chave: 'trilha', rotulo: 'Turma', tipo: 'trilha', obrigatorio: true, meio: true },
      { chave: 'grupo', rotulo: 'Grupo', exemplo: 'Deslocamento', meio: true },
    ],
  },
  horario: {
    nome: 'Horário do dia',
    novo: 'Novo horário',
    campos: [
      { chave: 'nome', rotulo: 'O que acontece', obrigatorio: true },
      { chave: 'inicio', rotulo: 'Início', exemplo: '09h00', obrigatorio: true, meio: true },
      { chave: 'fim', rotulo: 'Fim', exemplo: '10h30', meio: true },
      { chave: 'publico', rotulo: 'Para quem' },
      { chave: 'responsaveis', rotulo: 'Responsáveis' },
    ],
  },
  regra: {
    nome: 'Regra',
    novo: 'Nova regra',
    campos: [
      { chave: 'titulo', rotulo: 'Título', obrigatorio: true },
      { chave: 'texto', rotulo: 'Texto', tipo: 'area' },
    ],
  },
  corte: {
    nome: 'Regra de aprovação',
    novo: 'Nova regra de aprovação',
    dica: 'Em quantos conceitos cada nota reprova ou leva para conversa.',
    campos: [
      { chave: 'trilha', rotulo: 'Turma', tipo: 'trilha', obrigatorio: true },
      { chave: 'reprova', rotulo: 'Reprova com 1 estrela em (ou mais)', exemplo: '4' },
      { chave: 'conversa', rotulo: 'Conversa com 1 estrela em', exemplo: '2 ou 3' },
      { chave: 'conversa2', rotulo: 'Conversa com 2 estrelas em (ou mais)', exemplo: '9' },
      { chave: 'faixa', rotulo: 'Faixa equivalente' },
    ],
  },
  pendencia: {
    nome: 'Pendência',
    novo: 'Nova pendência',
    campos: [
      { chave: 'titulo', rotulo: 'O que falta', obrigatorio: true },
      { chave: 'texto', rotulo: 'Detalhes', tipo: 'area' },
    ],
  },
}

export const VAZIO: { [T in TipoItem]: DadosPlano[T] } = {
  turma: { nome: '', trilha: '', etapa: '', dias: [], hora: '', local: '', inicio: '', aulas: 8 },
  conteudo: { trilha: '', numero: 1, conteudo: '', foco: '', aquecimento: '' },
  data: { nome: '', categoria: 'outro', de: '', ate: '', hora: '', local: '', publico: '', detalhe: '' },
  troca: { turma_id: '', sem_aula: '', repoe_em: '', motivo: '' },
  escala: { turma_id: '', data: '', professores: '', monitores: '' },
  conceito: { trilha: '', grupo: '', nome: '', descricao: '' },
  horario: { inicio: '', fim: '', nome: '', publico: '', responsaveis: '' },
  regra: { secao: 'avaliacao', titulo: '', texto: '' },
  corte: { trilha: '', faixa: '', reprova: '', conversa: '', conversa2: '' },
  pendencia: { titulo: '', texto: '', feita: false },
}

type Valores = Record<string, unknown>

/** O primeiro problema do formulário, em português; null se está bom. */
function problema(tipo: TipoItem, v: Valores): string | null {
  for (const c of FORMULARIOS[tipo].campos) {
    const valor = v[c.chave]
    const vazio = Array.isArray(valor) ? valor.length === 0 : c.tipo === 'numero' ? !(Number(valor) >= 1) : !String(valor ?? '').trim()
    if (c.obrigatorio && vazio) return `Preencha “${c.rotulo}”`
  }
  if (tipo === 'data' && v.ate && String(v.ate) < String(v.de)) return 'O último dia vem antes do primeiro'
  if (tipo === 'troca' && v.repoe_em === v.sem_aula) return 'A reposição precisa ser em outro dia'
  return null
}

export function FolhaItem({
  item,
  itens,
  onSalvar,
  onRemover,
  onFechar,
}: {
  item: ItemPlanoInput | null
  itens: ItemPlano[]
  onSalvar: (i: ItemPlanoInput) => Promise<void>
  onRemover: (id: string) => Promise<void>
  onFechar: () => void
}) {
  const toast = useToast()
  const [valores, setValores] = useState<Valores>({})
  const [ocupado, setOcupado] = useState(false)
  const [removendo, setRemovendo] = useState(false)
  const lista = useId()
  useEffect(() => {
    if (item) setValores({ ...item.dados })
  }, [item])
  if (!item) return null
  const form = FORMULARIOS[item.tipo]
  const mudar = (chave: string, valor: unknown) => setValores((v) => ({ ...v, [chave]: valor }))

  const tentar = async (acao: () => Promise<void>) => {
    setOcupado(true)
    try {
      await acao()
    } catch (e) {
      toast((e as Error).message, 'erro')
    } finally {
      setOcupado(false)
    }
  }
  const salvar = () => {
    const erro = problema(item.tipo, valores)
    if (erro) return toast(erro, 'erro')
    const dados = Object.fromEntries(
      Object.entries(valores).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]),
    )
    void tentar(() => onSalvar({ ...item, dados } as unknown as ItemPlanoInput))
  }

  const campo = (c: CampoDef) => {
    const texto = String(valores[c.chave] ?? '')
    const comum = {
      className: 'input',
      'aria-label': c.rotulo,
      placeholder: c.exemplo,
      value: texto,
      onChange: (e: { target: { value: string } }) => mudar(c.chave, e.target.value),
    }
    switch (c.tipo) {
      case 'area':
        return <textarea {...comum} className="input min-h-[96px] py-2.5" />
      case 'data':
        return <input {...comum} type="date" />
      case 'numero':
        return <input {...comum} type="number" min={1} onChange={(e) => mudar(c.chave, Number(e.target.value))} />
      case 'trilha':
        return (
          <>
            <input {...comum} list={lista} />
            <datalist id={lista}>
              {trilhasDoPlano(itens).map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </>
        )
      case 'turma':
        return (
          <select {...comum}>
            <option value="">Escolha a turma</option>
            {doTipo(itens, 'turma').map((t) => (
              <option key={t.id} value={t.id}>
                {t.dados.nome}
              </option>
            ))}
          </select>
        )
      case 'categoria':
        return (
          <select {...comum}>
            {Object.entries(CATEGORIAS).map(([k, nome]) => (
              <option key={k} value={k}>
                {nome}
              </option>
            ))}
          </select>
        )
      case 'dias': {
        const dias = (valores[c.chave] as number[] | undefined) ?? []
        return (
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <ChipEscolha
                key={d}
                ativo={dias.includes(d)}
                onClick={() => mudar(c.chave, dias.includes(d) ? dias.filter((x) => x !== d) : [...dias, d].sort())}
              >
                {DIAS_ABREV[d]}
              </ChipEscolha>
            ))}
          </div>
        )
      }
      default:
        return <input {...comum} />
    }
  }

  return (
    <>
      <Folha
        aberta
        onFechar={onFechar}
        titulo={item.id ? form.nome : form.novo}
        rodape={
          <div className="flex gap-2.5">
            {item.id && (
              <button
                type="button"
                disabled={ocupado}
                onClick={() => setRemovendo(true)}
                className="h-12 rounded-2xl px-4 text-[15px] font-extrabold text-or-t"
              >
                Excluir
              </button>
            )}
            <BotaoAcao tamanho="m" sombra={false} className="flex-1" disabled={ocupado} onClick={salvar}>
              {ocupado ? 'Salvando…' : 'Salvar'}
            </BotaoAcao>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-3.5 px-5 pb-5">
          {form.dica && <p className="col-span-2 text-[13px] leading-snug text-ink2">{form.dica}</p>}
          {form.campos.map((c) => (
            <div key={c.chave} className={c.meio ? 'min-w-0' : 'col-span-2'}>
              <Campo rotulo={c.rotulo} dica={c.dica}>
                {campo(c)}
              </Campo>
            </div>
          ))}
        </div>
      </Folha>
      <Confirmar
        aberto={removendo}
        titulo={`Excluir ${form.nome.toLowerCase()}?`}
        texto={item.tipo === 'turma' ? 'As trocas de data e a escala dela saem junto.' : 'Isso vale para toda a organização.'}
        ok="Excluir"
        ocupado={ocupado}
        onOk={() =>
          void tentar(async () => {
            await onRemover(item.id!)
            setRemovendo(false)
          })
        }
        onVoltar={() => setRemovendo(false)}
      />
    </>
  )
}
