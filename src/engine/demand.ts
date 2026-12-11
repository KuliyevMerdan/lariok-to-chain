import { DISTRICT_BY_ID, DOW_FACTOR, PRODUCTS } from './catalog'
import { dowIndex } from './time'
import type { GameState, Product, Store, Weather } from './types'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Products the business can sell at the current stage. */
export function listedProducts(state: GameState): Product[] {
  const maxStage = Math.min(state.stage, 2)
  return PRODUCTS.filter((p) => p.stage <= maxStage)
}

export function priceFactor(p: Product, price: number): number {
  if (price <= 0) return 2.5
  return clamp((p.refPrice / price) ** p.elasticity, 0.05, 2.5)
}

export function weatherFactor(p: Product, w: Weather): number {
  return p.weather[w] ?? 1
}

/** Hidden slow trend (the forecaster does not know it and must catch up). */
export function trendFactor(p: Product, day: number): number {
  if (!p.trend) return 1
  return clamp(1 + p.trend.perDay * (day - 1), p.trend.min, p.trend.max)
}

export function dayWeather(state: GameState, day: number): Weather {
  return state.days[day]?.weather ?? 'normal'
}

/** Multiplier that everyone knows in advance: weekday × weather × price. */
export function knownFactor(state: GameState, store: Store, p: Product, day: number): number {
  return (
    DOW_FACTOR[dowIndex(day)] *
    weatherFactor(p, dayWeather(state, day)) *
    priceFactor(p, store.prices[p.id] ?? p.refPrice)
  )
}

export function districtProfile(store: Store, p: Product): number {
  return DISTRICT_BY_ID[store.districtId]?.profile[p.id] ?? 1
}

/** What the supplier expects a store to sell per day at factor 1 — the starting forecast. */
export function supplierEstimate(store: Store, p: Product): number {
  return p.baseDemand * store.trafficScale * districtProfile(store, p)
}

/** The real expected demand (units/day) used by the simulation. Includes hidden taste and trend. */
export function trueDemand(state: GameState, store: Store, p: Product, day: number): number {
  return supplierEstimate(store, p) * (store.taste[p.id] ?? 1) * trendFactor(p, day) * knownFactor(state, store, p, day)
}
