import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { ErrorState } from '../../../components/ErrorState'
import { Spinner } from '../../../components/Spinner'
import { Cabecalho } from '../../../components/ui'
import { useAuth } from '../../../context/AuthContext'
import { useToast } from '../../../context/ToastContext'
import { toISODate } from '../../../lib/dates'
import { useLembrado } from '../../../lib/memoriaTelas'
import {
  aulasDoPlano,
  doTipo,
  planoPadrao,
  type AulaPlano,
  type DadosPlano,
  type ItemPlano,
  type ItemPlanoInput,
  type Planejamento,
  type TipoItem,
} from '../../../lib/planejamento'
import { FolhaAula } from './FolhaAula'
import { FolhaItem, VAZIO } from './form'

/**
 * O planejamento aberto, para todas as telas de /organizador/planejamento.
 * As folhas de ver a aula e de editar moram aqui, uma vez só: qualquer
 * linha de qualquer tela abre a mesma coisa do mesmo jeito.
 */
interface DadosPlanejamento {
  planos: Planejamento[]
  /** null = nenhum planejamento criado ainda. */
  plano: Planejamento | null
  itens: ItemPlano[]
  aulas: AulaPlano[]
  hoje: string
  escolher: (id: string) => void
  recarregarPlanos: (abrir?: string) => Promise<void>
  /** Abre a folha de edição de um item que já existe. */
  editar: (item: ItemPlanoInput) => void
  /** Abre a folha com um item novo, já com o que se sabe dele. */
  adicionar: <T extends TipoItem>(tipo: T, dados?: Partial<DadosPlano[T]>) => void
  abrirAula: (a: AulaPlano) => void
  salvar: (item: ItemPlanoInput) => Promise<void>
}

const Ctx = createContext<DadosPlanejamento | null>(null)

export function usePlano(): DadosPlanejamento {
  const v = useContext(Ctx)
  if (!v) throw new Error('usePlano fora do planejamento')
  return v
}

const chaveDaAula = (a: AulaPlano) => `${a.turma.id}|${a.data}`

export function PlanejamentoLayout() {
  const { api } = useAuth()
  const toast = useToast()
  const [planos, setPlanos] = useLembrado<Planejamento[] | null>('plano:lista', null)
  const [escolhido, setEscolhido] = useLembrado<string | null>('plano:escolhido', null)
  const hoje = toISODate(new Date())
  const plano = planos?.find((p) => p.id === escolhido) ?? planoPadrao(planos ?? [], hoje)
  const id = plano?.id ?? null
  const [itens, setItens] = useLembrado<ItemPlano[] | null>(`plano:itens:${id}`, null)
  const [erro, setErro] = useState<string | null>(null)
  const [editando, setEditando] = useState<ItemPlanoInput | null>(null)
  const [aulaAberta, setAulaAberta] = useState<string | null>(null)

  const recarregarPlanos = useCallback(
    async (abrir?: string) => {
      setPlanos(await api.listPlanejamentos())
      if (abrir) setEscolhido(abrir)
    },
    [api, setPlanos, setEscolhido],
  )
  const recarregarItens = useCallback(async () => {
    if (id) setItens(await api.listItensPlano(id))
  }, [api, id, setItens])

  const carregar = useCallback(() => {
    setErro(null)
    void recarregarPlanos()
      .then(recarregarItens)
      .catch((e) => setErro((e as Error).message))
  }, [recarregarPlanos, recarregarItens])
  useEffect(carregar, [carregar])

  const aulas = useMemo(() => aulasDoPlano(itens ?? []), [itens])

  const salvar = useCallback(
    async (item: ItemPlanoInput) => {
      await api.salvarItemPlano(item)
      await recarregarItens()
    },
    [api, recarregarItens],
  )
  const adicionar = useCallback<DadosPlanejamento['adicionar']>(
    (tipo, dados) => {
      if (!id) return
      const ultima = Math.max(0, ...doTipo(itens ?? [], tipo).map((i) => i.ordem))
      setEditando({
        planejamento_id: id,
        tipo,
        ordem: ultima + 1,
        dados: { ...VAZIO[tipo], ...dados },
      } as unknown as ItemPlanoInput)
    },
    [id, itens],
  )

  const valor = useMemo<DadosPlanejamento>(
    () => ({
      planos: planos ?? [],
      plano,
      itens: itens ?? [],
      aulas,
      hoje,
      escolher: setEscolhido,
      recarregarPlanos,
      editar: setEditando,
      adicionar,
      abrirAula: (a) => setAulaAberta(chaveDaAula(a)),
      salvar,
    }),
    [planos, plano, itens, aulas, hoje, setEscolhido, recarregarPlanos, adicionar, salvar],
  )

  if (!planos || (plano && !itens)) {
    if (!erro) return <Spinner />
    return (
      <>
        <Cabecalho titulo="Planejamento" sobretitulo="Organização" fallback="/organizador" />
        <div className="px-4 pt-4">
          <ErrorState erro={erro} onRetry={carregar} />
        </div>
      </>
    )
  }

  return (
    <Ctx.Provider value={valor}>
      <Outlet />
      <FolhaAula
        // Procura de novo a cada mudança: se a troca tirou a aula deste dia, a folha fecha
        aula={editando ? null : (aulas.find((a) => chaveDaAula(a) === aulaAberta) ?? null)}
        onFechar={() => setAulaAberta(null)}
      />
      <FolhaItem
        item={editando}
        itens={itens ?? []}
        onSalvar={async (i) => {
          await salvar(i)
          setEditando(null)
          toast('Salvo')
        }}
        onRemover={async (itemId) => {
          await api.removerItemPlano(itemId)
          await recarregarItens()
          setEditando(null)
          toast('Excluído')
        }}
        onFechar={() => setEditando(null)}
      />
    </Ctx.Provider>
  )
}
