import type { ReactNode } from 'react'
import { BotaoAcao, BotaoSuave, Folha } from '../../../components/ui'
import { conceitosDoFoco, doTipo, type AulaPlano } from '../../../lib/planejamento'
import { usePlano } from './contexto'
import { diaCurto, diaMes, EtiquetaTrilha } from './pecas'

function Bloco({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-t border-linha pt-3">
      <span className="text-[13px] font-extrabold text-ink3">{rotulo}</span>
      {children}
    </div>
  )
}

/** Tudo de uma aula, e as três coisas que se muda nela: tema, equipe e data. */
export function FolhaAula({ aula, onFechar }: { aula: AulaPlano | null; onFechar: () => void }) {
  const { itens, editar, adicionar } = usePlano()
  if (!aula) return null
  const { turma, conteudo, escala } = aula
  const t = turma.dados
  const foco = conteudo?.dados.foco ?? ''
  const conceitos = conceitosDoFoco(foco, t.trilha, itens)
  const troca = doTipo(itens, 'troca').find(
    (x) => x.dados.turma_id === turma.id && [x.dados.sem_aula, x.dados.repoe_em].includes(aula.data),
  )
  const trocarData = () => (troca ? editar(troca) : adicionar('troca', { turma_id: turma.id, sem_aula: aula.data }))
  const vago = <span className="text-[15px] text-ink3">A definir</span>

  return (
    <Folha aberta onFechar={onFechar}>
      <div className="flex flex-col gap-3 px-5 pb-8 pt-2">
        <div className="flex flex-wrap items-center gap-2">
          <EtiquetaTrilha trilha={t.trilha}>{t.nome}</EtiquetaTrilha>
          <span className="text-[13px] font-extrabold text-ink3">
            {aula.numero ? `Aula ${aula.numero} de ${t.aulas}` : 'Sem aula neste dia'}
          </span>
        </div>
        <h2 className="m-0 text-[22px] font-extrabold leading-tight tracking-[-.02em]">
          {aula.numero ? conteudo?.dados.conteudo || 'Tema a definir' : aula.motivo}
        </h2>
        <p className="m-0 text-[15px] leading-snug text-ink2">
          {[diaCurto(aula.data), t.hora, t.local].filter(Boolean).join(' · ')}
          {aula.reposicaoDe && <b className="block text-or-t">Reposição de {diaMes(aula.reposicaoDe)}</b>}
        </p>

        {aula.numero ? (
          <>
            {foco && (
              <Bloco rotulo="Foco">
                <span className="text-base font-bold">{foco}</span>
                {conceitos.map((c) => (
                  <span key={c.id} className="text-[13px] leading-snug text-ink2">
                    <b className="text-ink">{c.dados.nome}:</b> {c.dados.descricao}
                  </span>
                ))}
              </Bloco>
            )}
            {conteudo?.dados.aquecimento && (
              <Bloco rotulo="Aquecimento">
                <span className="text-[15px]">{conteudo.dados.aquecimento}</span>
              </Bloco>
            )}
            <Bloco rotulo="Professores">
              {escala?.dados.professores ? <span className="text-base font-bold">{escala.dados.professores}</span> : vago}
            </Bloco>
            <Bloco rotulo="Monitores">
              {escala?.dados.monitores ? <span className="text-[15px]">{escala.dados.monitores}</span> : vago}
            </Bloco>
            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <BotaoSuave
                onClick={() =>
                  conteudo ? editar(conteudo) : adicionar('conteudo', { trilha: t.trilha, numero: aula.numero! })
                }
              >
                Mudar tema
              </BotaoSuave>
              <BotaoSuave
                onClick={() => (escala ? editar(escala) : adicionar('escala', { turma_id: turma.id, data: aula.data }))}
              >
                Escalar equipe
              </BotaoSuave>
              <BotaoSuave className="col-span-2" onClick={trocarData}>
                {troca ? 'Mudar a troca de data' : 'Trocar a data desta aula'}
              </BotaoSuave>
            </div>
          </>
        ) : (
          <BotaoAcao tamanho="m" sombra={false} onClick={trocarData}>
            {troca ? 'Mudar a troca de data' : 'Marcar reposição'}
          </BotaoAcao>
        )}
      </div>
    </Folha>
  )
}
