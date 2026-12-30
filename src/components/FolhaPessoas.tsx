import { useCallback, useState, type ReactNode } from 'react'
import { Avatar } from './Avatar'
import { CampoBusca, Folha } from './ui'
import { combinaBusca } from '../lib/busca'
import { turmaLabel, type PerfilPublico } from '../lib/types'

/** Folha com busca para escolher uma pessoa de uma lista. */
export function FolhaPessoas<P extends PerfilPublico & { telefone?: string | null }>({
  aberta,
  titulo,
  pessoas,
  excluir = [],
  onEscolher,
  onFechar,
}: {
  aberta: boolean
  titulo: ReactNode
  pessoas: P[]
  /** Quem não aparece (já tem o cargo, já dá aula…). */
  excluir?: string[]
  onEscolher: (p: P) => void
  onFechar: () => void
}) {
  const [busca, setBusca] = useState('')
  const fechar = useCallback(() => {
    setBusca('')
    onFechar()
  }, [onFechar])
  const fora = new Set(excluir)
  const lista = pessoas
    .filter((p) => !fora.has(p.id) && combinaBusca(busca, [p.nome, p.telefone, ...p.cargos]))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    .slice(0, 60)
  return (
    <Folha aberta={aberta} onFechar={fechar} titulo={titulo} alta>
      <div className="sticky top-0 z-10 bg-sf px-4 pb-2">
        <CampoBusca
          placeholder="Buscar pessoa"
          aria-label="Buscar pessoa"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </div>
      <div className="px-3 pb-8">
        {lista.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              onEscolher(p)
              setBusca('')
            }}
            className="flex min-h-[58px] w-full items-center gap-3 border-b border-linha p-2 text-left text-ink"
          >
            <Avatar nome={p.nome} url={p.avatar_url} tamanho={42} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-base font-extrabold">{p.nome}</span>
              <span className="truncate text-[13px] text-ink3">
                {[p.cargos[0], turmaLabel(p.turmas)].filter(Boolean).join(' · ') || 'Sem turma'}
              </span>
            </span>
          </button>
        ))}
        {lista.length === 0 && (
          <p className="px-2 py-6 text-center text-[15px] text-ink3">Ninguém encontrado.</p>
        )}
      </div>
    </Folha>
  )
}
