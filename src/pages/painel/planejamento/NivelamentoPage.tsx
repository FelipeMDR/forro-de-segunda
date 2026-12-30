import { useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Cabecalho, CartaoAtalho, ChipEscolha, RotuloSecao, Segmentado, Tela } from '../../../components/ui'
import { doTipo, trilhasDoPlano, type DadosPlano } from '../../../lib/planejamento'
import { Dica } from '../contexto'
import { usePlano } from './contexto'
import { BotaoAdicionar, Cartao, EtiquetaTrilha, LinhaData } from './pecas'

type Aba = 'dia' | 'ficha' | 'conceitos' | 'inscricoes'

const LINHA = 'flex w-full flex-col rounded-xl px-2.5 py-2 text-left text-ink hover:bg-chip'

function Regras({ secao, novo }: { secao: DadosPlano['regra']['secao']; novo: string }) {
  const { itens, editar, adicionar } = usePlano()
  const regras = doTipo(itens, 'regra').filter((r) => r.dados.secao === secao)
  return (
    <>
      {regras.length > 0 && (
        <Cartao className="flex flex-col gap-1 p-1.5">
          {regras.map((r) => (
            <button key={r.id} type="button" onClick={() => editar(r)} className={LINHA}>
              <span className="text-base font-extrabold leading-snug">{r.dados.titulo}</span>
              <span className="whitespace-pre-line text-[15px] leading-relaxed text-ink2">{r.dados.texto}</span>
            </button>
          ))}
        </Cartao>
      )}
      <BotaoAdicionar onClick={() => adicionar('regra', { secao })}>{novo}</BotaoAdicionar>
    </>
  )
}

function Dia() {
  const { itens, editar, adicionar } = usePlano()
  const dias = doTipo(itens, 'data')
    .filter((d) => d.dados.categoria === 'nivelamento')
    .sort((a, b) => a.dados.de.localeCompare(b.dados.de))
  const horarios = doTipo(itens, 'horario').sort((a, b) => a.dados.inicio.localeCompare(b.dados.inicio))
  return (
    <>
      <section className="flex flex-col gap-2">
        <RotuloSecao>Datas</RotuloSecao>
        {dias.length > 0 && (
          <Cartao className="flex flex-col gap-1 p-1.5">
            {dias.map((d) => (
              <LinhaData key={d.id} item={d} comData />
            ))}
          </Cartao>
        )}
        <BotaoAdicionar onClick={() => adicionar('data', { categoria: 'nivelamento', nome: 'Nivelamento' })}>
          Nova data de nivelamento
        </BotaoAdicionar>
      </section>
      <section className="flex flex-col gap-2">
        <RotuloSecao>Programação do dia</RotuloSecao>
        {horarios.length > 0 && (
          <Cartao className="flex flex-col gap-1 p-1.5">
            {horarios.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => editar(h)}
                className="flex w-full gap-3 rounded-xl px-2.5 py-2 text-left text-ink hover:bg-chip"
              >
                <span className="flex w-14 shrink-0 flex-col leading-tight">
                  <span className="text-[15px] font-extrabold">{h.dados.inicio}</span>
                  <span className="text-[13px] text-ink3">{h.dados.fim}</span>
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-base font-extrabold leading-snug">{h.dados.nome}</span>
                  {h.dados.publico && <span className="text-[13px] leading-snug text-ink3">{h.dados.publico}</span>}
                  <span className={`text-[13px] font-bold ${h.dados.responsaveis ? 'text-ink2' : 'text-or-t'}`}>
                    {h.dados.responsaveis || 'Sem responsável'}
                  </span>
                </span>
              </button>
            ))}
          </Cartao>
        )}
        <BotaoAdicionar onClick={() => adicionar('horario')}>Novo horário</BotaoAdicionar>
      </section>
    </>
  )
}

const emConceitos = (n: string) => `${n} ${n === '1' ? 'conceito' : 'conceitos'}`
const ouMais = (n: string) => `${emConceitos(n)} ou mais`

function Ficha() {
  const { itens, editar, adicionar } = usePlano()
  const conceitos = doTipo(itens, 'conceito')
  return (
    <>
      <section className="flex flex-col gap-2">
        <RotuloSecao>O que cada nota quer dizer</RotuloSecao>
        <Regras secao="estrelas" novo="Nova nota" />
      </section>
      <section className="flex flex-col gap-2">
        <RotuloSecao>Quem passa em cada turma</RotuloSecao>
        <div className="grid gap-2.5 lg:grid-cols-2">
          {doTipo(itens, 'corte').map((c) => {
            const d = c.dados
            const conversa = [
              d.conversa && `1 estrela em ${emConceitos(d.conversa)}`,
              d.conversa2 && `2 estrelas em ${ouMais(d.conversa2)}`,
            ].filter(Boolean)
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => editar(c)}
                className="flex flex-col items-start gap-2.5 rounded-[20px] border border-linha bg-sf p-4 text-left text-ink"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <EtiquetaTrilha trilha={d.trilha} />
                  <span className="text-[13px] font-extrabold text-ink3">
                    {conceitos.filter((x) => x.dados.trilha === d.trilha).length} conceitos
                  </span>
                </span>
                <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[15px] leading-snug">
                  {d.reprova && (
                    <>
                      <dt className="font-extrabold text-or-t">Reprova</dt>
                      <dd className="m-0">1 estrela em {ouMais(d.reprova)}</dd>
                    </>
                  )}
                  {conversa.length > 0 && (
                    <>
                      <dt className="font-extrabold text-bl-t">Conversa</dt>
                      <dd className="m-0">
                        {conversa.map((c) => (
                          <span key={c as string} className="block">
                            {c}
                          </span>
                        ))}
                      </dd>
                    </>
                  )}
                  <dt className="font-extrabold text-gr-t">Passa</dt>
                  <dd className="m-0">Fora desses casos</dd>
                </dl>
                {d.faixa && <span className="text-[13px] text-ink3">Faixa: {d.faixa}</span>}
              </button>
            )
          })}
        </div>
        <BotaoAdicionar onClick={() => adicionar('corte')}>Nova regra de aprovação</BotaoAdicionar>
      </section>
      <section className="flex flex-col gap-2">
        <RotuloSecao>Como a avaliação funciona</RotuloSecao>
        <Regras secao="avaliacao" novo="Nova regra" />
      </section>
    </>
  )
}

function Conceitos() {
  const { itens, editar, adicionar } = usePlano()
  const todos = doTipo(itens, 'conceito')
  const trilhas = trilhasDoPlano(itens).filter((t) => todos.some((c) => c.dados.trilha === t))
  const [escolhida, setTrilha] = useState<string | null>(null)
  const trilha = escolhida ?? trilhas[0]
  const daTrilha = todos.filter((c) => c.dados.trilha === trilha)
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {trilhas.map((t) => (
          <ChipEscolha key={t} ativo={t === trilha} onClick={() => setTrilha(t)}>
            {t}
          </ChipEscolha>
        ))}
      </div>
      {daTrilha.length === 0 && <Dica>Cadastre o que cada turma trabalha e o que observar no nivelamento.</Dica>}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2">
        {[...new Set(daTrilha.map((c) => c.dados.grupo))].map((g) => (
          <section key={g} className="flex flex-col gap-2">
            {g && <RotuloSecao>{g}</RotuloSecao>}
            <Cartao className="flex flex-col gap-1 p-1.5">
              {daTrilha
                .filter((c) => c.dados.grupo === g)
                .map((c) => (
                  <button key={c.id} type="button" onClick={() => editar(c)} className={LINHA}>
                    <span className="text-base font-extrabold leading-snug">{c.dados.nome}</span>
                    <span className="text-[15px] leading-snug text-ink2">{c.dados.descricao}</span>
                  </button>
                ))}
            </Cartao>
          </section>
        ))}
      </div>
      <BotaoAdicionar onClick={() => adicionar('conceito', { trilha: trilha ?? '' })}>Novo conceito</BotaoAdicionar>
    </>
  )
}

export function NivelamentoPage() {
  const { plano } = usePlano()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const aba = (params.get('aba') as Aba | null) ?? 'dia'
  if (!plano) return <Navigate to="/organizador/planejamento" replace />
  return (
    <Tela>
      <Cabecalho titulo="Nivelamento" sobretitulo={`Planejamento ${plano.nome}`} fallback="/organizador/planejamento" />
      <div className="flex flex-col gap-5 px-4 pt-2 lg:mx-auto lg:max-w-3xl">
        <Segmentado
          valor={aba}
          onChange={(v) => setParams({ aba: v }, { replace: true })}
          opcoes={[
            { valor: 'dia', rotulo: 'Dia' },
            { valor: 'ficha', rotulo: 'Ficha' },
            { valor: 'conceitos', rotulo: 'Conceitos' },
            { valor: 'inscricoes', rotulo: 'Inscrições' },
          ]}
        />
        {aba === 'dia' && (
          <CartaoAtalho
            icone="estrela"
            cor="#9BC22D"
            titulo="Abrir o nivelamento no app"
            descricao="Inscrições, examinadores, fila e resultado, com a ficha daqui"
            onClick={() => navigate('/organizador/nivelamento')}
          />
        )}
        {aba === 'dia' && <Dia />}
        {aba === 'ficha' && <Ficha />}
        {aba === 'conceitos' && <Conceitos />}
        {aba === 'inscricoes' && (
          <section className="flex flex-col gap-2">
            <RotuloSecao>Regras das inscrições</RotuloSecao>
            <Regras secao="inscricoes" novo="Nova regra" />
          </section>
        )}
      </div>
    </Tela>
  )
}
