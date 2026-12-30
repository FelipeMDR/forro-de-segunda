import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ErrorState } from '../../components/ErrorState'
import { Estrelas, ListaBanca } from '../../components/nivelamento'
import { Spinner } from '../../components/Spinner'
import { Cabecalho, RotuloSecao, Tela } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import {
  defExame,
  nomeExame,
  notaDoMeio,
  porGrupo,
  VEREDITO,
  type ResultadoNivelamento,
} from '../../lib/nivelamento'
import { diaCurto } from '../painel/planejamento/pecas'

function recado(r: ResultadoNivelamento): { titulo: string; texto: string } {
  const { de, para } = defExame(r.nivel)
  if (r.veredito === 'aprovado')
    return {
      titulo: 'Você passou!',
      texto: r.nivel === 'av' ? 'Aprovado(a) no exame final.' : `Seu próximo nível é o ${para}.`,
    }
  return {
    titulo: 'Ainda não foi desta vez',
    texto: `Você continua no ${de}. Os conceitos com menos estrelas são por onde começar.`,
  }
}

/** A ficha avaliada, para a própria pessoa e para quem avaliou. */
export function ResultadoPage() {
  const { id = '' } = useParams()
  const { api, userId } = useAuth()
  const [r, setR] = useState<ResultadoNivelamento | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const carregar = useCallback(() => {
    setErro(null)
    api
      .resultadoNivelamento(id)
      .then(setR)
      .catch((e) => setErro((e as Error).message))
  }, [api, id])
  useEffect(carregar, [carregar])

  const meu = r?.aluno.user_id === userId
  const passou = r?.veredito === 'aprovado'
  const notas = r ? notaDoMeio(r.fichas, r.ficha.conceitos) : {}
  // Na dupla a observação é uma só, guardada nas duas linhas
  const observacoes = r
    ? (r.banca === 'todos' ? r.fichas : r.fichas.slice(0, 1)).filter((f) => f.observacao?.trim())
    : []

  return (
    <Tela>
      <Cabecalho titulo={meu || !r ? 'Minha avaliação' : r.aluno.nome} fallback="/perfil" />
      {erro ? (
        <div className="px-4 pt-4">
          <ErrorState erro={erro} onRetry={carregar} />
        </div>
      ) : !r ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-5 px-4 pt-2">
          <div
            className={`flex flex-col gap-1 rounded-[26px] p-5 ${
              passou
                ? 'border-2 border-preto bg-verde-500 text-preto shadow-[0_5px_0_#000507]'
                : 'border border-linha bg-sf text-ink'
            }`}
          >
            <span className={`text-sm font-extrabold ${passou ? '' : 'text-or-t'}`}>{nomeExame(r.nivel)}</span>
            <span className="text-[30px] font-extrabold leading-[1.05] tracking-[-.02em]">
              {meu ? recado(r).titulo : VEREDITO[r.veredito]}
            </span>
            <span className={`text-[15px] leading-snug ${passou ? 'font-semibold' : 'text-ink2'}`}>
              {meu ? recado(r).texto : `Avaliado(a) como ${r.papel_danca.toLowerCase()}.`}
            </span>
            <span className={`pt-1 text-[13px] ${passou ? 'font-semibold' : 'text-ink3'}`}>
              {r.nome} · {diaCurto(r.data)}
            </span>
          </div>

          {observacoes.length > 0 && (
            <section className="flex flex-col gap-2">
              <RotuloSecao>Observações</RotuloSecao>
              {observacoes.map((f) => (
                <div key={f.user_id} className="flex flex-col gap-1 rounded-[20px] border border-linha bg-sf p-4">
                  <span className="whitespace-pre-line text-base leading-relaxed">{f.observacao}</span>
                  {r.banca === 'todos' && <span className="text-[13px] text-ink3">{f.nome}</span>}
                </div>
              ))}
            </section>
          )}

          <section className="flex flex-col gap-2">
            <RotuloSecao>{meu ? 'Sua ficha' : 'Ficha'}</RotuloSecao>
            {r.fichas.length > 1 && r.banca === 'todos' && (
              <p className="px-1 text-[13px] leading-relaxed text-ink3">
                Cada conceito mostra a nota do meio entre {r.fichas.length} examinadores.
              </p>
            )}
            {porGrupo(r.ficha.conceitos).map(({ grupo, conceitos }) => (
              <div key={grupo} className="flex flex-col rounded-[20px] border border-linha bg-sf px-4 py-1">
                {grupo && <span className="pt-3 text-[13px] font-extrabold text-bl-t">{grupo}</span>}
                {conceitos.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-3 border-b border-linha py-3 last:border-none"
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-base font-extrabold leading-tight">{c.nome}</span>
                      <span className="text-[13px] leading-snug text-ink3">{c.descricao}</span>
                    </span>
                    <Estrelas nota={notas[c.id]} />
                  </div>
                ))}
              </div>
            ))}
            {r.ficha.estrelas.length > 0 && (
              <dl className="flex flex-col gap-1.5 px-1 pt-1 text-[13px] leading-snug text-ink3">
                {r.ficha.estrelas.map((e) => (
                  <div key={e.titulo}>
                    <dt className="inline font-extrabold text-ink2">{e.titulo}: </dt>
                    <dd className="inline">{e.texto}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <RotuloSecao>Quem avaliou</RotuloSecao>
            <div className="rounded-[20px] border border-linha bg-sf px-4 py-2">
              <ListaBanca banca={r.fichas} />
            </div>
            {meu && (
              <p className="px-1 text-[13px] leading-relaxed text-ink3">
                Ficou com dúvida em algum conceito? Procure quem avaliou você para conversar.
              </p>
            )}
          </section>
        </div>
      )}
    </Tela>
  )
}
