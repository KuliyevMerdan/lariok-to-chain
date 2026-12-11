import type { Kop } from './types'

const nf0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })
const nf2 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 123456 kopecks → "1 234,56 ₽"; whole rubles are shown without decimals. */
export function fmtMoney(k: Kop, opts: { sign?: boolean } = {}): string {
  const abs = Math.abs(k) / 100
  const body = Number.isInteger(abs) ? nf0.format(abs) : nf2.format(abs)
  const sign = k < 0 ? '−' : opts.sign && k > 0 ? '+' : ''
  return `${sign}${body} ₽`
}

export function fmtNum(n: number, digits = 0): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n)
}
