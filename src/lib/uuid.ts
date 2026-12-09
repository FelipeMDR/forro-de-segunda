/**
 * UUID v4 que funciona também fora de contexto seguro.
 *
 * `crypto.randomUUID` só existe em https ou localhost: aberto no
 * celular pelo IP da rede local (http://192.168.x.x), o modo
 * demonstração quebrava ao montar os dados de exemplo e o upload da
 * foto do check-in falhava. `getRandomValues` existe em qualquer página.
 */
export function novoId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40 // versão 4
  b[8] = (b[8] & 0x3f) | 0x80 // variante RFC 4122
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
