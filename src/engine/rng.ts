import type { GameState } from './types'

/**
 * Seeded PRNG (mulberry32). Its state lives inside GameState, so a saved game
 * continues the same random sequence and tests are reproducible.
 */
export function rand(s: { rng: number }): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function randInt(s: GameState, min: number, max: number): number {
  return min + Math.floor(rand(s) * (max - min + 1))
}

/** standard normal via Box–Muller */
export function randNormal(s: GameState): number {
  const u = Math.max(rand(s), 1e-12)
  const v = rand(s)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

export function poisson(s: GameState, lambda: number): number {
  if (lambda <= 0) return 0
  if (lambda > 40) {
    return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * randNormal(s)))
  }
  const l = Math.exp(-lambda)
  let k = 0
  let p = 1
  do {
    k++
    p *= rand(s)
  } while (p > l)
  return k - 1
}

export function pickWeighted<T>(s: GameState, items: T[], weights: number[]): number {
  const total = weights.reduce((a, b) => a + b, 0)
  if (total <= 0) return -1
  let r = rand(s) * total
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]
    if (r <= 0) return i
  }
  return items.length - 1
}
