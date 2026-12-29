import { beforeEach, describe, expect, it } from 'vitest'
import { doTipo, type ItemPlanoInput } from '../../src/lib/planejamento'

/** Planejamento do semestre no modo demonstração (migração 052). */

function instalarLocalStorage() {
  const dados = new Map<string, string>()
  globalThis.localStorage = {
    getItem: (k: string) => dados.get(k) ?? null,
    setItem: (k: string, v: string) => void dados.set(k, String(v)),
    removeItem: (k: string) => void dados.delete(k),
    clear: () => dados.clear(),
    key: (i: number) => [...dados.keys()][i] ?? null,
    get length() {
      return dados.size
    },
  } as Storage
}

describe('DemoApi — planejamento', () => {
  beforeEach(instalarLocalStorage)

  async function novaApi() {
    const { DemoApi } = await import('../../src/lib/demoApi')
    return new DemoApi()
  }
  const periodo = { nome: ' 2027.2 ', inicio: '2027-08-02', fim: '2027-12-10' }

  it('vem com um exemplo, e ele sobrevive a recarregar a página', async () => {
    const [plano] = await (await novaApi()).listPlanejamentos()
    const itens = await (await novaApi()).listItensPlano(plano.id)
    expect(doTipo(itens, 'turma').length).toBeGreaterThan(0)
    expect(await (await novaApi()).listPlanejamentos()).toHaveLength(1)
  })

  it('cria, renomeia e exclui, sem deixar nome repetido', async () => {
    const api = await novaApi()
    const [exemplo] = await api.listPlanejamentos()
    const id = await api.criarPlanejamento(periodo, [
      { tipo: 'pendencia', ordem: 1, dados: { titulo: 'Local', texto: '', feita: false } },
    ])
    expect((await api.listPlanejamentos()).map((p) => p.nome)).toContain('2027.2')
    expect(await api.listItensPlano(id)).toHaveLength(1)
    await expect(api.criarPlanejamento(periodo, [])).rejects.toThrow('Já existe')
    await expect(api.salvarPlanejamento({ ...exemplo, nome: '2027.2' })).rejects.toThrow('Já existe')

    await api.removerPlanejamento(id)
    expect(await api.listPlanejamentos()).toHaveLength(1)
    expect(await api.listItensPlano(id)).toEqual([])
  })

  it('salva item novo e muda um que já existe', async () => {
    const api = await novaApi()
    const [plano] = await api.listPlanejamentos()
    const novo: ItemPlanoInput = {
      planejamento_id: plano.id, tipo: 'pendencia', ordem: 999, dados: { titulo: 'Som', texto: '', feita: false },
    }
    await api.salvarItemPlano(novo)
    const achar = async () =>
      doTipo(await api.listItensPlano(plano.id), 'pendencia').filter((p) => p.dados.titulo === 'Som')
    const [salvo] = await achar()
    await api.salvarItemPlano({ ...salvo, dados: { ...salvo.dados, feita: true } })
    expect((await achar()).map((p) => p.dados.feita)).toEqual([true])
  })

  it('tirar uma turma leva as trocas e a escala dela, e só dela', async () => {
    const api = await novaApi()
    const [plano] = await api.listPlanejamentos()
    const [a, b] = doTipo(await api.listItensPlano(plano.id), 'turma')
    for (const t of [a, b]) {
      await api.salvarItemPlano({
        planejamento_id: plano.id, tipo: 'escala', ordem: 1,
        dados: { turma_id: t.id, data: '2027-03-02', professores: 'Ana', monitores: '' },
      })
    }
    await api.removerItemPlano(a.id)
    const itens = await api.listItensPlano(plano.id)
    expect(itens.some((i) => i.id === a.id)).toBe(false)
    expect(itens.some((i) => 'turma_id' in i.dados && i.dados.turma_id === a.id)).toBe(false)
    expect(doTipo(itens, 'escala').some((e) => e.dados.turma_id === b.id)).toBe(true)
  })
})
