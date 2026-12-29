import type { ReactNode } from 'react'
import { Icone } from '../../../components/Icone'
import { CATEGORIAS, trilhasDoPlano, type AulaPlano, type Categoria, type DiaPlano, type ItemDe } from '../../../lib/planejamento'
import { usePlano } from './contexto'

// ------------------------------------------------------------------ Datas

const noDia = (iso: string) => new Date(`${iso}T12:00:00`)
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) =>
  noDia(iso).toLocaleDateString('pt-BR', o).replace(/\./g, '')

/** "seg, 8 de mar" */
export const diaCurto = (iso: string) => fmt(iso, { weekday: 'short', day: 'numeric', month: 'short' })
/** "8 de mar" */
export const diaMes = (iso: string) => fmt(iso, { day: 'numeric', month: 'short' })
/** "seg" */
export const semanaCurta = (iso: string) => fmt(iso, { weekday: 'short' })

/** "8 a 12 de mar", "16 de mar a 14 de mai" ou um dia só. */
export function periodo(de: string, ate: string): string {
  if (!ate || ate === de) return diaCurto(de)
  if (de.slice(0, 7) === ate.slice(0, 7)) return `${Number(de.slice(8))} a ${diaMes(ate)}`
  return `${diaMes(de)} a ${diaMes(ate)}`
}

// ------------------------------------------------------------------ Cores

/**
 * Cor por ordem da trilha no planejamento. Começa em verde e laranja
 * porque a planilha da diretoria já usava verde para o Iniciante 1 e
 * laranja para o Iniciante 2.
 */
const CORES_TRILHA = ['bg-verde-300', 'bg-brasa-300', 'bg-azul-300', 'bg-branco', 'bg-verde-500', 'bg-azul-500']

export function EtiquetaTrilha({ trilha, children }: { trilha: string; children?: ReactNode }) {
  const { itens } = usePlano()
  const i = Math.max(0, trilhasDoPlano(itens).indexOf(trilha))
  return (
    <span
      className={`inline-flex max-w-full items-center rounded-full border-[1.5px] border-preto px-2.5 py-1 text-xs font-extrabold leading-none text-preto ${CORES_TRILHA[i % CORES_TRILHA.length]}`}
    >
      <span className="truncate leading-tight">{children ?? trilha}</span>
    </span>
  )
}

export const COR_CATEGORIA: Record<Categoria, string> = {
  inscricao: 'bg-verde-300 text-preto',
  nivelamento: 'bg-verde-500 text-preto',
  feriado: 'bg-ink text-fundo',
  aviso: 'bg-sf2 text-ink',
  treinamento: 'bg-azul-500 text-preto',
  revisao: 'bg-azul-300 text-preto',
  reuniao: 'bg-marinho-500 text-branco',
  workshop: 'bg-brasa-300 text-preto',
  rep: 'bg-brasa-500 text-preto',
  outro: 'bg-sf2 text-ink',
}

// ----------------------------------------------------------------- Linhas

/** Uma aula: turma, número e tema. Toca para ver tudo. */
export function LinhaAula({
  aula,
  comData = false,
  semMotivo = false,
}: {
  aula: AulaPlano
  comData?: boolean
  /** O feriado já está escrito logo acima, no mesmo dia. */
  semMotivo?: boolean
}) {
  const { abrirAula } = usePlano()
  const semAula = aula.numero === null
  const nota = semAula ? !semMotivo && aula.motivo : aula.reposicaoDe && `Reposição de ${diaMes(aula.reposicaoDe)}`
  return (
    <button
      type="button"
      onClick={() => abrirAula(aula)}
      className="flex min-h-11 w-full min-w-0 flex-col items-start gap-1 rounded-xl px-2 py-1.5 text-left text-ink hover:bg-chip"
    >
      <span className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        {comData ? (
          <span className="text-[13px] font-extrabold text-ink2">{diaCurto(aula.data)}</span>
        ) : (
          <EtiquetaTrilha trilha={aula.turma.dados.trilha} />
        )}
        <span className={`text-[13px] font-extrabold ${semAula ? 'text-or-t' : 'text-ink3'}`}>
          {semAula ? 'Sem aula' : `Aula ${aula.numero}`}
        </span>
      </span>
      {!semAula && (
        <span
          className={`line-clamp-2 text-[15px] font-bold leading-snug lg:text-[13px] ${aula.conteudo ? '' : 'text-ink3'}`}
        >
          {aula.conteudo?.dados.conteudo || 'Tema a definir'}
        </span>
      )}
      {nota && <span className="text-[13px] font-bold leading-snug text-or-t">{nota}</span>}
      {comData && aula.escala?.dados.professores && !semAula && (
        <span className="text-[13px] leading-snug text-ink3">{aula.escala.dados.professores}</span>
      )}
    </button>
  )
}

/** Um evento, feriado ou aviso. Toca para editar. */
export function LinhaData({ item, comData = false }: { item: ItemDe<'data'>; comData?: boolean }) {
  const { editar } = usePlano()
  const d = item.dados
  return (
    <button
      type="button"
      onClick={() => editar(item)}
      className="flex min-h-11 w-full min-w-0 flex-col items-start gap-1 rounded-xl px-2 py-1.5 text-left text-ink hover:bg-chip"
    >
      <span className="flex w-full flex-wrap items-center gap-x-2 gap-y-1">
        <span className={`rounded-full px-2.5 py-1 text-xs font-extrabold leading-none ${COR_CATEGORIA[d.categoria]}`}>
          {CATEGORIAS[d.categoria]}
        </span>
        {comData && <span className="text-[13px] font-extrabold text-ink2">{periodo(d.de, d.ate)}</span>}
      </span>
      <span className="text-[15px] font-bold leading-snug lg:text-[13px]">{d.nome}</span>
      {(d.hora || d.local) && (
        <span className="text-[13px] leading-snug text-ink3">{[d.hora, d.local].filter(Boolean).join(' · ')}</span>
      )}
      {comData && d.publico && <span className="text-[13px] leading-snug text-ink3">{d.publico}</span>}
      {comData && d.detalhe && <span className="text-[13px] leading-snug text-ink3">{d.detalhe}</span>}
    </button>
  )
}

/** O dia à esquerda, o que acontece à direita. */
export function LinhaDia({ dia, hoje }: { dia: DiaPlano; hoje: boolean }) {
  return (
    <div className={`flex gap-2 border-t border-linha py-2 pl-3 pr-1.5 first:border-t-0 ${hoje ? 'bg-brasa-300/25' : ''}`}>
      <MarcaDia data={dia.data} hoje={hoje} />
      <div className="flex min-w-0 flex-1 flex-col">
        <ItensDoDia dia={dia} />
      </div>
    </div>
  )
}

export function MarcaDia({ data, hoje, naGrade = false }: { data: string; hoje: boolean; naGrade?: boolean }) {
  return (
    <span
      className={`flex w-11 shrink-0 flex-col items-center pt-1.5 leading-none ${hoje ? 'text-or-t' : ''} ${
        naGrade ? 'lg:w-full lg:flex-row lg:items-baseline lg:gap-1.5 lg:px-2 lg:pt-1' : ''
      }`}
    >
      <span className="text-[11px] font-bold uppercase text-ink3">{hoje ? 'hoje' : semanaCurta(data)}</span>
      <span className="text-[21px] font-extrabold">{Number(data.slice(8))}</span>
      <span className={`text-[11px] font-bold text-ink3 ${naGrade ? 'lg:hidden' : ''}`}>
        {fmt(data, { month: 'short' })}
      </span>
    </span>
  )
}

export function ItensDoDia({ dia }: { dia: DiaPlano }) {
  return (
    <>
      {dia.datas.map((d) => (
        <LinhaData key={d.id} item={d} />
      ))}
      {dia.aulas.map((a) => (
        <LinhaAula key={a.turma.id} aula={a} semMotivo={dia.datas.some((d) => d.dados.nome === a.motivo)} />
      ))}
    </>
  )
}

/** Cartão liso que agrupa linhas. */
export function Cartao({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`overflow-hidden rounded-[20px] border border-linha bg-sf ${className}`}>{children}</div>
}

/** "+ Nova data": o botão tracejado que o painel já usa para adicionar. */
export function BotaoAdicionar({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-ink3 text-[15px] font-extrabold text-ink"
    >
      <Icone nome="mais" tamanho={18} />
      {children}
    </button>
  )
}
