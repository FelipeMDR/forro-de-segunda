import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DemoApi } from '../../src/lib/demoApi'
import { aprovados, duplasDe, semDecisao, type Notas } from '../../src/lib/nivelamento'

// O modo demo usa o localStorage e lê a foto, que o Node não tem
beforeEach(() => {
  const mapa = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mapa.get(k) ?? null,
    setItem: (k: string, v: string) => void mapa.set(k, v),
    removeItem: (k: string) => void mapa.delete(k),
  })
  vi.stubGlobal('FileReader', class {
    result = 'data:,'
    onload = () => {}
    readAsDataURL() {
      queueMicrotask(() => this.onload())
    }
  })
  return () => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

const entrar = (api: DemoApi, fim: string) => api.signInTelefone(`11 98888-000${fim}`, 'forro123')
const MARIA = '1'
const ANA = '3'
const PEDRO = '4'
const deHoje = async (api: DemoApi) => (await api.listNivelamentos())[0]

describe('nivelamento no demo', () => {
  it('aluno se inscreve, entra na fila com a foto e só vê o resultado depois de liberado', async () => {
    const api = new DemoApi()
    await entrar(api, PEDRO)
    let n = await deHoje(api)
    const [ini1, ini2, av] = n.exames
    await api.inscreverNivelamento(ini1.id, 'Conduzido(a)')
    await expect(api.inscreverNivelamento(av.id, 'Conduzido(a)')).rejects.toThrow('por convite')
    await api.inscreverNivelamento(ini2.id, 'Conduzido(a)')
    await api.desistirNivelamento((await deHoje(api)).inscricoes[1].id)

    await api.createCheckin(new Blob(['x'], { type: 'image/jpeg' }), '')
    n = await deHoje(api)
    expect(n.inscricoes).toMatchObject([{ situacao: 'na_fila', na_frente: 3 }])
    const minha = n.inscricoes[0].id
    await expect(api.filaNivelamento(n.id)).rejects.toThrow('mesa')

    // A Ana chama direto pelo nome; sorteia até ela cair na banca
    await entrar(api, ANA)
    const notas = (await api.minhasFichasNivelamento(n.id)).exames[0].ficha.conceitos.reduce<Notas>(
      (r, c) => ({ ...r, [c.id]: 2 }), {},
    )
    for (;;) {
      await api.chamarNivelamento(ini1.id, minha)
      if ((await api.minhasFichasNivelamento(n.id)).avaliacoes.length) break
      await api.moverNaFila(minha, 'voltar')
    }
    const [conceito] = Object.keys(notas)
    await expect(api.salvarFichaNivelamento(minha, { [conceito]: 3 }, null, true)).rejects.toThrow('Falta')
    await api.salvarFichaNivelamento(minha, notas, 'Muito bem', true)
    await api.decidirNivelamento(minha, 'conversa')
    expect(semDecisao(await api.filaNivelamento(n.id))).toHaveLength(1)
    await expect(api.liberarNivelamento(n.id, true)).rejects.toThrow('falta decidir')
    await api.decidirNivelamento(minha, 'aprovado')

    await entrar(api, PEDRO)
    expect((await deHoje(api)).inscricoes[0]).toMatchObject({ situacao: 'avaliado', veredito: null })
    await expect(api.resultadoNivelamento(minha)).rejects.toThrow('disponível')

    await entrar(api, ANA)
    await api.liberarNivelamento(n.id, true)
    expect(aprovados(await api.filaNivelamento(n.id)).map((a) => a.nome)).toEqual(['Pedro Baião'])
    await entrar(api, PEDRO)
    const r = await api.resultadoNivelamento(minha)
    expect(r).toMatchObject({ veredito: 'aprovado', nivel: 'ini1' })
    expect(r.fichas).toHaveLength(2)
    expect(r.ficha.corte).toBeUndefined()
  })

  it('banca de todos: só abre as notas quando todos enviam; fictícios terminam sozinhos', async () => {
    const api = new DemoApi()
    await entrar(api, ANA)
    const n = await deHoje(api)
    const [ini1, ini2, av] = n.exames

    // Com a Ana em pausa, sobra a dupla fictícia, que atende o condutor
    await api.disponivelNivelamento(n.id, false)
    const outro = await api.chamarNivelamento(ini1.id)
    const doOutro = async () => (await api.filaNivelamento(n.id)).exames[0].inscricoes.find((i) => i.id === outro)!
    expect((await doOutro()).banca).toMatchObject([
      { nome: 'Lurdes Ciranda', funcao: 'dancando' }, { nome: 'Zé Triângulo', funcao: 'de_fora' },
    ])
    await expect(api.encerrarExame(ini1.id, true)).rejects.toThrow('sendo avaliada')
    vi.useFakeTimers({ now: Date.now() + 60_000 })
    expect((await doOutro()).situacao).toBe('avaliado')
    await api.disponivelNivelamento(n.id, true)

    // Um exame por vez, até chegar no final
    await expect(api.chamarNivelamento(av.id)).rejects.toThrow('anterior ainda não acabou')
    await api.encerrarExame(ini1.id, true)
    await expect(api.encerrarExame(av.id, true)).rejects.toThrow('ainda não começou')
    await api.encerrarExame(ini2.id, true)
    await expect(api.chamarNivelamento(ini1.id)).rejects.toThrow('já acabou')
    expect((await deHoje(api)).exames.map((e) => e.etapa)).toEqual(['acabou', 'acabou', 'agora'])

    const id = await api.chamarNivelamento(av.id)
    const minhas = await api.minhasFichasNivelamento(n.id)
    expect(minhas.agora).toBe('av')
    let a = minhas.avaliacoes[0]
    expect(a.fichas).toHaveLength(3)
    expect(a.fichas.filter((f) => f.notas === null)).toHaveLength(2)
    const conceitos = minhas.exames.find((e) => e.id === av.id)!.ficha.conceitos
    await api.salvarFichaNivelamento(id, Object.fromEntries(conceitos.map((c) => [c.id, 3])), null, true)
    a = (await api.minhasFichasNivelamento(n.id)).avaliacoes[0]
    expect(a.fichas.every((f) => f.notas)).toBe(true)
  })

  it('exame final: o convite chega nos avisos, a pessoa responde e a organização acompanha', async () => {
    const api = new DemoApi()
    await entrar(api, ANA)
    const n = await deHoje(api)
    const final = n.exames[2]
    const pedro = (await api.listPerfisPublicos()).find((p) => p.nome === 'Pedro Baião')!
    const resposta = async () =>
      (await api.filaNivelamento(n.id)).exames[2].inscricoes.find((i) => i.user_id === pedro.id)?.situacao
    await api.convidarExameFinal(final.id, pedro.id, 'Conduzido(a)')
    await expect(api.convidarExameFinal(final.id, pedro.id, 'Conduzido(a)')).rejects.toThrow('já foi convidada')
    expect(await resposta()).toBe('convidado')

    await entrar(api, PEDRO)
    await expect(api.convidarExameFinal(final.id, pedro.id, null)).rejects.toThrow('organização')
    const antes = await api.contarNaoLidas()
    const [aviso] = await api.listNotificacoes({ limite: 1 })
    expect(aviso).toMatchObject({ tipo: 'convite', pendente: true, autor: { nome: 'Ana Xote' }, detalhe: '11:00' })
    await api.marcarNotificacoesVistas()
    expect(await api.contarNaoLidas()).toBeGreaterThan(0) // sem resposta, o número continua
    await api.responderConvite(aviso.inscricao_id!, true)
    expect(await api.contarNaoLidas()).toBeLessThan(antes)
    await expect(api.desistirNivelamento(aviso.inscricao_id!)).rejects.toThrow('cancelada')
    await api.responderConvite(aviso.inscricao_id!, false)
    expect((await api.listNotificacoes()).some((x) => x.tipo === 'convite')).toBe(false)

    await entrar(api, ANA)
    expect(await resposta()).toBe('recusou')
    await api.convidarExameFinal(final.id, pedro.id, 'Condutor(a)')
    await api.convidarExameFinal(final.id, pedro.id, null)
    expect(await resposta()).toBeUndefined()

    // A Maria não respondeu, mas apareceu
    await entrar(api, MARIA)
    expect((await deHoje(api)).inscricoes).toMatchObject([{ situacao: 'convidado' }])
    await api.createCheckin(new Blob(['x'], { type: 'image/jpeg' }), '')
    expect((await deHoje(api)).inscricoes).toMatchObject([{ situacao: 'na_fila', na_frente: 1 }])
  })

  it('a organização monta outro, escolhe examinador e mesa, e apaga', async () => {
    const api = new DemoApi()
    await entrar(api, ANA)
    const [atual] = await api.listNivelamentos()
    const { ficha } = (await api.minhasFichasNivelamento(atual.id)).exames[0]
    const base = { nome: ' Maio ', data: '2030-05-01', inscricoes_de: '2030-04-20', inscricoes_ate: '2030-04-28' }
    const id = await api.salvarNivelamento({ ...base, exames: [{ nivel: 'ini1', hora: '09:00', banca: 'um', ficha }] })
    const { exames } = await api.filaNivelamento(id)
    const pedro = (await api.listPerfisPublicos()).find((p) => p.nome === 'Pedro Baião')!
    await api.definirExaminador(exames[0].id, pedro.id, ['Condutor(a)'])
    await api.definirMesa(id, [pedro.id])
    expect((await api.listPerfisPublicos()).find((p) => p.id === pedro.id)!.cargos).toContain('Examinador(a)')
    await entrar(api, PEDRO)
    expect((await api.listNivelamentos())[0]).toMatchObject({ nome: 'Maio', sou_mesa: true, examino: true })
    await expect(api.removerNivelamento(id)).rejects.toThrow('organização')
    await entrar(api, ANA)
    await api.removerNivelamento(id)
    expect((await api.listNivelamentos()).some((n) => n.id === id)).toBe(false)
  })
  it('duplas fixas: a chamada não mistura, e trocar uma pessoa deixa a outra sem dupla', async () => {
    const api = new DemoApi()
    await entrar(api, ANA)
    const n = await deHoje(api)
    const [ini1] = n.exames
    const exame = async () => (await api.filaNivelamento(n.id)).exames[0]
    const nomes = async () =>
      duplasDe((await exame()).examinadores).map((d) => [d.numero, d.condutor.nome, d.conduzido.nome])
    expect(await nomes()).toEqual([[1, 'Ana Xote', 'Rita Zabumba'], [2, 'Zé Triângulo', 'Lurdes Ciranda']])
    for (let i = 0; i < 20; i++) {
      const id = await api.chamarNivelamento(ini1.id)
      const banca = (await exame()).inscricoes.find((x) => x.id === id)!.banca.map((b) => b.nome).sort()
      expect([['Ana Xote', 'Rita Zabumba'], ['Lurdes Ciranda', 'Zé Triângulo']]).toContainEqual(banca)
      await api.moverNaFila(id, 'voltar')
    }
    const { examinadores } = await exame()
    const id = (nome: string) => examinadores.find((x) => x.nome === nome)!.user_id
    const pedro = (await api.listPerfisPublicos()).find((p) => p.nome === 'Pedro Baião')!
    await api.definirDupla(ini1.id, id('Ana Xote'), pedro.id, 1)
    expect(await nomes()).toEqual([[1, 'Ana Xote', 'Pedro Baião'], [2, 'Zé Triângulo', 'Lurdes Ciranda']])
    expect((await exame()).examinadores.find((x) => x.nome === 'Rita Zabumba')!.dupla).toBeNull()
    expect((await api.minhasFichasNivelamento(n.id)).exames[0]).toMatchObject({
      parceiro: { nome: 'Pedro Baião', disponivel: true }, sem_dupla: false,
    })
    await api.definirExaminador(ini1.id, pedro.id, [])
    expect((await api.minhasFichasNivelamento(n.id)).exames[0]).toMatchObject({ parceiro: null, sem_dupla: true })
    await api.definirDupla(ini1.id, id('Ana Xote'), id('Rita Zabumba'))
    expect(await nomes()).toEqual([[1, 'Ana Xote', 'Rita Zabumba'], [2, 'Zé Triângulo', 'Lurdes Ciranda']])
  })
})
