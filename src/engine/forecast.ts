import { DEFAULT_ADAPT_PARAMS, DOW_FACTOR, PRODUCT_BY_ID } from './catalog'
import { dayWeather, knownFactor, listedProducts, priceFactor, supplierEstimate, weatherFactor } from './demand'
import { at, dayOf, dowIndex, OPEN } from './time'
import type { AdaptParams, ForecastEntry, GameState, Product, Store } from './types'

/**
 * Adaptation = demand forecasting per store and product.
 *
 * Every evening the observed demand of the day (units sold to customers + units
 * customers asked for but did not get) is divided by the factor that is known in
 * advance (weekday × weather × price effect), and the normalized value updates
 * the baseline with exponential smoothing:
 *
 *   base ← base + α · (demand / factor − base)
 *
 * The baseline only affects FUTURE decisions: adaptive reorder thresholds and
 * order suggestions. Completed operations are never touched.
 */

const HISTORY_LIMIT = 30
const LOG_LIMIT = 400

export function makeForecast(store: Store, p: Product): ForecastEntry {
  const initial = supplierEstimate(store, p)
  return { initial, base: initial, mad: initial * 0.3, n: 0, history: [] }
}

export function ensureForecasts(state: GameState): void {
  for (const store of state.stores) {
    const map = (state.adaptation.byStore[store.id] ??= {})
    for (const p of listedProducts(state)) {
      map[p.id] ??= makeForecast(store, p)
    }
  }
}

export function getForecast(state: GameState, storeId: string, productId: string): ForecastEntry | undefined {
  return state.adaptation.byStore[storeId]?.[productId]
}

/** Forecast of today's demand in units: learned baseline × today's known factor. */
export function forecastToday(state: GameState, store: Store, productId: string): number {
  const f = getForecast(state, store.id, productId)
  const p = PRODUCT_BY_ID[productId]
  if (!f || !p) return 0
  return f.base * knownFactor(state, store, p, dayOf(state.t))
}

export interface Thresholds {
  forecast: number
  reorderPoint: number
  orderUpTo: number
}

export function adaptiveThresholds(state: GameState, store: Store, productId: string): Thresholds {
  const { safetyDays, safetyMad, coverDays } = state.adaptation.params
  const p = PRODUCT_BY_ID[productId]
  const f = getForecast(state, store.id, productId)
  const forecast = forecastToday(state, store, productId)
  const factor = p ? knownFactor(state, store, p, dayOf(state.t)) : 1
  const deviation = (f?.mad ?? 0) * factor
  const reorderPoint = Math.ceil(forecast * safetyDays + safetyMad * deviation)
  const orderUpTo = Math.max(reorderPoint + (p?.packSize ?? 1), Math.ceil(forecast * coverDays))
  return { forecast, reorderPoint, orderUpTo }
}

/** Thresholds the same rule would have with the supplier's initial estimate (to show what adaptation changed). */
export function initialThresholds(state: GameState, store: Store, productId: string): Thresholds {
  const p = PRODUCT_BY_ID[productId]
  const f = getForecast(state, store.id, productId)
  if (!p || !f) return { forecast: 0, reorderPoint: 0, orderUpTo: 0 }
  const { safetyDays, safetyMad, coverDays } = state.adaptation.params
  const factor = knownFactor(state, store, p, dayOf(state.t))
  const forecast = f.initial * factor
  const reorderPoint = Math.ceil(forecast * safetyDays + safetyMad * f.initial * 0.3 * factor)
  const orderUpTo = Math.max(reorderPoint + p.packSize, Math.ceil(forecast * coverDays))
  return { forecast, reorderPoint, orderUpTo }
}

/** Evening update. Returns the number of products whose baseline moved by more than 5 %. */
export function updateForecasts(state: GameState, day: number): number {
  const { alpha } = state.adaptation.params
  const dayStart = at(day, OPEN)
  let changes = 0
  for (const store of state.stores) {
    const stats = state.daily[day]?.[store.id]
    const map = (state.adaptation.byStore[store.id] ??= {})
    let skipped: string | undefined
    if (store.openedAt > dayStart) skipped = 'магазин открыт в течение дня — неполные данные'
    else if (store.formatChangedAt > dayStart && dayOf(store.formatChangedAt) === day) skipped = 'смена формата в этот день — данные не сравнимы'

    for (const p of listedProducts(state)) {
      const f = (map[p.id] ??= makeForecast(store, p))
      const ps = stats?.products[p.id]
      const sold = ps?.sold ?? 0
      const lost = ps?.lost ?? 0
      const demand = sold + lost
      const priceF =
        ps && ps.priceFN > 0 ? ps.priceFSum / ps.priceFN : priceFactor(p, store.prices[p.id] ?? p.refPrice)
      const factor = DOW_FACTOR[dowIndex(day)] * weatherFactor(p, dayWeather(state, day)) * priceF
      const normalized = factor > 0 ? demand / factor : 0
      const before = f.base
      if (skipped || !ps) {
        pushHistory(f, { day, sold, lost, factor, normalized, before, after: before, skipped: skipped ?? 'нет данных' })
        continue
      }
      const err = normalized - f.base
      f.base = Math.max(0.1, f.base + alpha * err)
      f.mad = f.mad + alpha * (Math.abs(err) - f.mad)
      f.n += 1
      pushHistory(f, { day, sold, lost, factor, normalized, before, after: f.base })
      if (before > 0 && Math.abs(f.base - before) / before > 0.05) {
        changes++
        state.adaptation.log.push({ day, storeId: store.id, productId: p.id, before, after: f.base, demand, factor })
      }
    }
  }
  if (state.adaptation.log.length > LOG_LIMIT) {
    state.adaptation.log.splice(0, state.adaptation.log.length - LOG_LIMIT)
  }
  return changes
}

function pushHistory(f: ForecastEntry, item: ForecastEntry['history'][number]) {
  f.history.push(item)
  if (f.history.length > HISTORY_LIMIT) f.history.splice(0, f.history.length - HISTORY_LIMIT)
}

/** Resets learned forecasts to the supplier's estimates. Operations are not modified. */
export function resetAdaptation(state: GameState, opts: { params?: boolean } = {}): void {
  state.adaptation.byStore = {}
  state.adaptation.log = []
  state.adaptation.resets.push(state.t)
  if (opts.params) state.adaptation.params = { ...DEFAULT_ADAPT_PARAMS }
  ensureForecasts(state)
}

export const ADAPT_LIMITS: Record<keyof AdaptParams, { min: number; max: number; step: number; label: string; hint: string }> = {
  alpha: { min: 0.05, max: 0.8, step: 0.05, label: 'Скорость обучения α', hint: 'Доля нового дня в оценке. Больше — быстрее реагирует, но сильнее шумит.' },
  safetyDays: { min: 0, max: 3, step: 0.1, label: 'Порог, дней спроса', hint: 'Точка заказа = прогноз × это число + запас на разброс.' },
  safetyMad: { min: 0, max: 3, step: 0.1, label: 'Запас на разброс, × отклонение', hint: 'Сколько средних отклонений спроса держать сверху.' },
  coverDays: { min: 0.5, max: 7, step: 0.5, label: 'Заказывать до, дней спроса', hint: 'Уровень, до которого правило дозаказывает товар.' },
}

/** Validates and applies new adaptation parameters; learned forecasts are kept. */
export function setAdaptParams(state: GameState, next: AdaptParams): { ok: true } | { ok: false; error: string } {
  for (const key of Object.keys(ADAPT_LIMITS) as (keyof AdaptParams)[]) {
    const v = next[key]
    const lim = ADAPT_LIMITS[key]
    if (!Number.isFinite(v) || v < lim.min || v > lim.max) return { ok: false, error: `${lim.label}: от ${lim.min} до ${lim.max}` }
  }
  state.adaptation.params = { ...next }
  return { ok: true }
}
