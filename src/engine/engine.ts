import {
  CHAIN,
  DEFAULT_ADAPT_PARAMS,
  DISTRICT_BY_ID,
  FIRST_DELIVERY,
  FIRST_KIOSK_TASTE,
  GOAL,
  HOUR_WEIGHTS,
  KIOSK,
  MIN_ORDER_FEES,
  PRODUCT_BY_ID,
  SHOP_FORMAT,
  STAGES,
  START_CASH,
  UPGRADE,
  WEATHER_INFO,
} from './catalog'
import { listedProducts, priceFactor, trueDemand } from './demand'
import { adaptiveThresholds, ensureForecasts, updateForecasts } from './forecast'
import { fmtMoney } from './money'
import { computePnL } from './reports'
import { pickWeighted, poisson, rand, randInt, randNormal } from './rng'
import { at, CLOSE, dayOf, DOW_NAMES, dowIndex, minuteOf, MORNING_DELIVERY, OPEN } from './time'
import type {
  Delivery,
  EventKind,
  GameEvent,
  GameState,
  OpLine,
  Operation,
  PlannedCustomer,
  Product,
  ProductDayStats,
  QuestId,
  Result,
  Rule,
  Source,
  Store,
  StoreDayStats,
  Visual,
  Weather,
} from './types'

const EVENT_LIMIT = 400
const AUTOLOG_LIMIT = 300
const VISUAL_LIMIT = 60
/** average units per customer: basket 1/2/3 items (72/23/5 %), 10 % of items taken ×2 */
const AVG_UNITS_PER_CUSTOMER = 1.463

const ok = <T>(value: T): Result<T> => ({ ok: true, value })
const fail = (error: string, hint?: string, maxQty?: number): Result<never> => ({ ok: false, error, hint, maxQty })

// ─── creation ───────────────────────────────────────────────────────────────

export function createGame(seed = Math.floor(Math.random() * 2 ** 31)): GameState {
  const s: GameState = {
    version: 1,
    seed,
    rng: seed,
    t: at(1, OPEN),
    phase: 'open',
    stage: 1,
    cash: 0,
    wallet: 0,
    stores: [],
    deliveries: [],
    ops: [],
    nextOpId: 1,
    nextDeliveryId: 1,
    nextEventId: 1,
    nextRuleId: 1,
    daily: {},
    days: { 1: { weather: 'normal' } },
    adaptation: { params: { ...DEFAULT_ADAPT_PARAMS }, byStore: {}, log: [], resets: [] },
    rules: [],
    events: [],
    autoLog: [],
    plan: [],
    planIdx: 0,
    quests: {},
    debtDays: 0,
    gameOver: false,
    goalReached: false,
    lastSummary: null,
    autoSkipKeys: [],
    visuals: [],
  }

  const d = DISTRICT_BY_ID.stop
  const kiosk: Store = {
    id: 's1',
    name: 'Ларёк «У парка»',
    kind: 'kiosk',
    districtId: d.id,
    openedAt: s.t,
    formatChangedAt: 0,
    rentPerDay: d.rentPerDay,
    salaryPerDay: 0,
    capacity: d.capacity,
    trafficScale: d.trafficScale,
    deliveryFee: KIOSK.deliveryFee,
    leadMinutes: KIOSK.leadMinutes,
    prices: {},
    stock: {},
    taste: { ...FIRST_KIOSK_TASTE },
    autoAccept: false,
  }
  initAssortment(s, kiosk)
  s.stores.push(kiosk)

  addOp(s, { storeId: null, type: 'initial', source: 'system', lines: [], cashDelta: START_CASH, walletDelta: 0, note: 'Стартовый капитал бизнеса' })

  s.deliveries.push({
    id: s.nextDeliveryId++,
    storeId: kiosk.id,
    lines: Object.entries(FIRST_DELIVERY).map(([productId, qty]) => ({ productId, qty, unitCost: PRODUCT_BY_ID[productId].buyPrice })),
    fee: kiosk.deliveryFee,
    orderedAt: at(0, 20 * 60),
    arrivesAt: s.t,
    status: 'arrived',
    source: 'system',
    note: 'Первая партия, заказанная накануне открытия',
  })

  ensureForecasts(s)
  planDay(s, 1)
  pushEvent(s, 'info', 'День 1. У ларька стоит машина с первой партией — примите поставку и запустите время ▶')
  return s
}

function initAssortment(s: GameState, store: Store) {
  for (const p of listedProducts(s)) {
    store.prices[p.id] ??= p.refPrice
    store.stock[p.id] ??= { qty: 0, cost: 0 }
  }
}

// ─── helpers ────────────────────────────────────────────────────────────────

export function findStore(s: GameState, id: string): Store | undefined {
  return s.stores.find((x) => x.id === id)
}

export function stockUnits(store: Store): number {
  let n = 0
  for (const k in store.stock) n += store.stock[k].qty
  return n
}

const PENDING = new Set(['in_transit', 'arrived'])

export function deliveryTotal(d: Delivery): number {
  return d.lines.reduce((a, l) => a + l.qty * l.unitCost, 0) + d.fee
}

export function onOrderUnits(s: GameState, storeId: string, productId?: string): number {
  let n = 0
  for (const d of s.deliveries) {
    if (d.storeId !== storeId || !PENDING.has(d.status)) continue
    for (const l of d.lines) if (!productId || l.productId === productId) n += l.qty
  }
  return n
}

/** money already promised to suppliers for deliveries that are on the way or waiting for acceptance */
export function committedCash(s: GameState): number {
  let n = 0
  for (const d of s.deliveries) if (PENDING.has(d.status)) n += deliveryTotal(d)
  return n
}

export function freeCash(s: GameState): number {
  return s.cash - committedCash(s)
}

export function totalRevenue(s: GameState): number {
  let n = 0
  for (const day in s.daily) for (const st in s.daily[day]) n += s.daily[day][st].revenue
  return n
}

export function daysWorked(s: GameState): number {
  return dayOf(s.t) - 1 + (s.phase === 'closed' ? 1 : 0)
}

function addOp(s: GameState, o: Omit<Operation, 'id' | 't' | 'day' | 'cashAfter' | 'walletAfter'>): Operation {
  s.cash += o.cashDelta
  s.wallet += o.walletDelta
  const op: Operation = { ...o, id: s.nextOpId++, t: s.t, day: dayOf(s.t), cashAfter: s.cash, walletAfter: s.wallet }
  s.ops.push(op)
  return op
}

export function pushEvent(s: GameState, kind: EventKind, text: string, extra: Partial<GameEvent> = {}): GameEvent {
  const e: GameEvent = { id: s.nextEventId++, t: s.t, kind, text, ...extra }
  s.events.push(e)
  if (s.events.length > EVENT_LIMIT) s.events.splice(0, s.events.length - EVENT_LIMIT)
  return e
}

function pushAutoLog(s: GameState, kind: EventKind, text: string, extra: Partial<GameEvent> = {}) {
  const e: GameEvent = { id: s.nextEventId++, t: s.t, kind, text, ...extra }
  s.autoLog.push(e)
  if (s.autoLog.length > AUTOLOG_LIMIT) s.autoLog.splice(0, s.autoLog.length - AUTOLOG_LIMIT)
}

function emitVisual(s: GameState, v: Visual) {
  if (s.fast) return
  const list = (s.visuals ??= [])
  list.push(v)
  if (list.length > VISUAL_LIMIT) list.splice(0, list.length - VISUAL_LIMIT)
}

function quest(s: GameState, id: QuestId) {
  s.quests[id] = true
}

export function markQuest(s: GameState, id: QuestId) {
  quest(s, id)
}

export function storeStats(s: GameState, storeId: string, day = dayOf(s.t)): StoreDayStats {
  const d = (s.daily[day] ??= {})
  return (d[storeId] ??= { customers: 0, lostCustomers: 0, revenue: 0, cogs: 0, units: 0, products: {} })
}

function productStats(st: StoreDayStats, productId: string): ProductDayStats {
  return (st.products[productId] ??= { sold: 0, lost: 0, manual: 0, priceFSum: 0, priceFN: 0 })
}

function shortName(store: Store) {
  return store.name.replace(/^(Ларёк|Магазин)\s*/, '')
}

// ─── customers ──────────────────────────────────────────────────────────────

function planStore(s: GameState, store: Store, day: number, afterT: number): PlannedCustomer[] {
  const listed = listedProducts(s)
  const units = listed.reduce((a, p) => a + trueDemand(s, store, p, day), 0)
  const n = poisson(s, units / AVG_UNITS_PER_CUSTOMER)
  const out: PlannedCustomer[] = []
  for (let i = 0; i < n; i++) {
    const hour = pickWeighted(s, HOUR_WEIGHTS, HOUR_WEIGHTS)
    const t = at(day, OPEN + hour * 60 + randInt(s, 0, 59))
    if (t > afterT) out.push({ t, storeId: store.id })
  }
  return out
}

function planDay(s: GameState, day: number) {
  const all: PlannedCustomer[] = []
  for (const store of s.stores) all.push(...planStore(s, store, day, at(day, OPEN) - 1))
  all.sort((a, b) => a.t - b.t)
  s.plan = all
  s.planIdx = 0
}

/** re-plan the rest of today for one store (after it opened or changed format) */
function replanStore(s: GameState, store: Store) {
  if (s.phase !== 'open') return
  const rest = s.plan.slice(s.planIdx).filter((c) => c.storeId !== store.id)
  rest.push(...planStore(s, store, dayOf(s.t), s.t))
  rest.sort((a, b) => a.t - b.t)
  s.plan = rest
  s.planIdx = 0
}

function processCustomer(s: GameState, c: PlannedCustomer) {
  const store = findStore(s, c.storeId)
  if (!store) return
  const day = dayOf(s.t)
  const listed = listedProducts(s)
  const st = storeStats(s, store.id, day)
  st.customers++

  // remember the price effect each customer saw, so the forecaster can normalize by price
  for (const p of listed) {
    const ps = productStats(st, p.id)
    ps.priceFSum += priceFactor(p, store.prices[p.id] ?? p.refPrice)
    ps.priceFN++
  }

  const weights = listed.map((p) => trueDemand(s, store, p, day))
  const r = rand(s)
  const k = r < 0.72 ? 1 : r < 0.95 ? 2 : 3
  const chosen: Product[] = []
  for (let i = 0; i < k; i++) {
    const idx = pickWeighted(s, listed, weights)
    if (idx < 0) break
    chosen.push(listed[idx])
    weights[idx] = 0
  }

  const sale: { productId: string; qty: number; unitPrice: number }[] = []
  const items: { emoji: string; ok: boolean }[] = []
  const missing: string[] = []
  for (const p of chosen) {
    const want = rand(s) < 0.1 ? 2 : 1
    const have = store.stock[p.id]?.qty ?? 0
    const sell = Math.min(want, have)
    const ps = productStats(st, p.id)
    if (sell > 0) {
      sale.push({ productId: p.id, qty: sell, unitPrice: store.prices[p.id] ?? p.refPrice })
      ps.sold += sell
    }
    if (want > sell) {
      ps.lost += want - sell
      missing.push(`${p.emoji} ${p.name}`)
    }
    items.push({ emoji: p.emoji, ok: sell > 0 })
  }

  let amount = 0
  if (sale.length) {
    const op = recordSale(s, store, sale, 'customer', 'Покупатель')
    amount = op.cashDelta
    quest(s, 'sale')
    if (!s.fast) {
      const what = op.lines.map((l) => `${PRODUCT_BY_ID[l.productId].emoji}×${-l.qty}`).join(' ')
      pushEvent(s, 'sale', `${shortName(store)}: ${what} ${fmtMoney(amount, { sign: true })}${missing.length ? ` · не нашёл ${missing.join(', ')}` : ''}`, { storeId: store.id, opId: op.id })
    }
    runAutomation(s, store)
  } else {
    st.lostCustomers++
    if (!s.fast) pushEvent(s, 'lost', `${shortName(store)}: покупатель ушёл ни с чем — нет ${missing.join(', ')}`, { storeId: store.id })
  }
  emitVisual(s, { kind: 'customer', storeId: store.id, items, amount })
}

function recordSale(
  s: GameState,
  store: Store,
  lines: { productId: string; qty: number; unitPrice: number }[],
  source: Source,
  note: string,
): Operation {
  const st = storeStats(s, store.id)
  const opLines: OpLine[] = lines.map((l) => {
    const item = store.stock[l.productId]
    const before = item.qty
    if (l.qty > before) throw new Error(`oversell ${l.productId}`)
    // moving-average cost: the sold share of the total cost of units on hand
    const cogs = l.qty === before ? item.cost : Math.round((item.cost * l.qty) / before)
    item.qty -= l.qty
    item.cost -= cogs
    const amount = l.qty * l.unitPrice
    st.revenue += amount
    st.cogs += cogs
    st.units += l.qty
    return { productId: l.productId, qty: -l.qty, unitPrice: l.unitPrice, amount, cogs, stockBefore: before, stockAfter: item.qty }
  })
  const total = opLines.reduce((a, l) => a + l.amount, 0)
  return addOp(s, { storeId: store.id, type: 'sale', source, lines: opLines, cashDelta: total, walletDelta: 0, note })
}

// ─── time ───────────────────────────────────────────────────────────────────

function nextArrivalTime(s: GameState): number {
  let n = Infinity
  for (const d of s.deliveries) if (d.status === 'in_transit' && d.arrivesAt < n) n = d.arrivesAt
  return n
}

/** Advance the open day up to `target` (absolute minutes), processing events in time order. */
export function advanceTo(s: GameState, target: number): void {
  while (s.phase === 'open' && !s.gameOver) {
    const close = at(dayOf(s.t), CLOSE)
    const nextCustomer = s.plan[s.planIdx]?.t ?? Infinity
    const nextArrival = nextArrivalTime(s)
    const next = Math.min(nextCustomer, nextArrival, close)
    if (next > target) {
      s.t = Math.max(s.t, Math.min(target, close))
      return
    }
    s.t = Math.max(s.t, next)
    if (nextArrival <= next) processArrivals(s)
    else if (nextCustomer <= next) processCustomer(s, s.plan[s.planIdx++])
    else closeDay(s)
  }
}

function processArrivals(s: GameState) {
  for (const d of s.deliveries) {
    if (d.status !== 'in_transit' || d.arrivesAt > s.t) continue
    d.status = 'arrived'
    const store = findStore(s, d.storeId)
    if (!store) continue
    emitVisual(s, { kind: 'truck', storeId: store.id })
    if (s.fast || store.autoAccept) {
      const res = acceptDelivery(s, d.id, { partial: true, auto: true })
      if (!res.ok) pushEvent(s, 'warn', `Поставка №${d.id} ждёт: ${res.error}`, { storeId: store.id })
    } else if (!s.fast) {
      pushEvent(s, 'delivery', `${shortName(store)}: приехала поставка №${d.id} на ${fmtMoney(deliveryTotal(d))} — примите её`, { storeId: store.id })
    }
  }
}

function rollWeather(s: GameState): Weather {
  const r = rand(s)
  return r < 0.25 ? 'hot' : r < 0.8 ? 'normal' : 'rain'
}

function closeDay(s: GameState) {
  const day = dayOf(s.t)
  s.t = at(day, CLOSE)
  for (const store of s.stores) {
    if (store.openedAt > s.t) continue
    payMandatory(s, store, 'rent', store.rentPerDay, `Аренда за день ${day}`)
    if (store.salaryPerDay > 0) payMandatory(s, store, 'salary', store.salaryPerDay, `Зарплата кассира за день ${day}`)
  }

  const adaptChanges = updateForecasts(s, day)
  const pnl = computePnL(s, { fromDay: day, toDay: day })
  const stats = Object.values(s.daily[day] ?? {})
  s.lastSummary = {
    day,
    revenue: pnl.revenue,
    cogs: pnl.cogs,
    expenses: pnl.opex,
    profit: pnl.profit,
    customers: stats.reduce((a, x) => a + x.customers, 0),
    lostCustomers: stats.reduce((a, x) => a + x.lostCustomers, 0),
    lostUnits: stats.reduce((a, x) => a + Object.values(x.products).reduce((b, p) => b + p.lost, 0), 0),
    adaptChanges,
    autoOrders: s.deliveries.filter((d) => d.source === 'auto' && dayOf(d.orderedAt) === day).length,
    cashEnd: s.cash,
  }
  if (adaptChanges > 0) pushEvent(s, 'adapt', `Прогноз спроса уточнён по ${adaptChanges} товарам — пороги автозаказа на завтра пересчитаны`)

  if (s.cash < 0) {
    s.debtDays++
    pushEvent(s, 'warn', `Касса в минусе (${fmtMoney(s.cash)}). Дней в долгу: ${s.debtDays} из 3 — затем банкротство.`)
    if (s.debtDays >= 3) {
      s.gameOver = true
      pushEvent(s, 'warn', 'Банкротство: три дня подряд касса в минусе. Начните новую игру.')
    }
  } else s.debtDays = 0

  s.phase = 'closed'
  s.autoSkipKeys = []
  pushEvent(s, 'day', `День ${day} закрыт: выручка ${fmtMoney(pnl.revenue)}, прибыль ${fmtMoney(pnl.profit)}`)
}

function payMandatory(s: GameState, store: Store, kind: 'rent' | 'salary', amount: number, note: string) {
  if (s.cash < amount) {
    const shortfall = amount - Math.max(s.cash, 0)
    const fromWallet = Math.min(s.wallet, shortfall)
    if (fromWallet > 0) {
      addOp(s, { storeId: null, type: 'owner_deposit', source: 'system', lines: [], cashDelta: fromWallet, walletDelta: -fromWallet, note: `Не хватало на ${kind === 'rent' ? 'аренду' : 'зарплату'} — доложено из личных денег` })
      pushEvent(s, 'warn', `В кассе не хватило на ${kind === 'rent' ? 'аренду' : 'зарплату'}: ${fmtMoney(fromWallet)} взято из ваших личных денег`)
    }
  }
  addOp(s, { storeId: store.id, type: 'expense', kind, source: 'system', lines: [], cashDelta: -amount, walletDelta: 0, note })
}

export function startNextDay(s: GameState): void {
  if (s.phase !== 'closed' || s.gameOver) return
  const day = dayOf(s.t) + 1
  s.t = at(day, OPEN)
  s.phase = 'open'
  s.days[day] = { weather: rollWeather(s) }
  planDay(s, day)
  for (const store of s.stores) {
    if (store.autoAccept) for (const d of s.deliveries) if (d.storeId === store.id && d.status === 'arrived') acceptDelivery(s, d.id, { partial: true, auto: true })
  }
  for (const store of s.stores) runAutomation(s, store)
  const w = WEATHER_INFO[s.days[day].weather]
  pushEvent(s, 'day', `День ${day}, ${DOW_NAMES[dowIndex(day)]}. ${w.emoji} ${w.name}: ${w.hint.toLowerCase()}`)
}

/** Finish the current day without animation (deliveries are accepted automatically). */
export function finishDay(s: GameState): void {
  if (s.phase !== 'open') return
  s.fast = true
  try {
    acceptAllArrived(s)
    advanceTo(s, at(dayOf(s.t), CLOSE))
  } finally {
    s.fast = false
  }
}

/** Generate a large flow of operations: simulate `days` full days and open the next one. */
export function fastForward(s: GameState, days: number): { ops: number; fromDay: number; toDay: number } {
  const opsBefore = s.ops.length
  const fromDay = dayOf(s.t) + (s.phase === 'closed' ? 1 : 0)
  s.fast = true
  try {
    acceptAllArrived(s)
    for (let i = 0; i < days && !s.gameOver; i++) {
      if (s.phase === 'closed') startNextDay(s)
      acceptAllArrived(s)
      advanceTo(s, at(dayOf(s.t), CLOSE))
    }
    if (s.phase === 'closed' && !s.gameOver) startNextDay(s)
  } finally {
    s.fast = false
  }
  quest(s, 'fastforward')
  const toDay = fromDay + days - 1
  pushEvent(s, 'info', `Перемотка: дни ${fromDay}–${toDay}, создано ${s.ops.length - opsBefore} операций`)
  return { ops: s.ops.length - opsBefore, fromDay, toDay }
}

function acceptAllArrived(s: GameState) {
  for (const d of s.deliveries) if (d.status === 'arrived') acceptDelivery(s, d.id, { partial: true, auto: true })
}

// ─── player actions ─────────────────────────────────────────────────────────

function arrivalTime(t: number, lead: number): number {
  const arr = t + lead
  if (dayOf(arr) !== dayOf(t) || minuteOf(arr) >= CLOSE || minuteOf(t) < OPEN) return at(dayOf(t) + 1, MORNING_DELIVERY)
  return arr
}

export interface OrderQuote {
  goods: number
  fee: number
  total: number
  units: number
  free: number
  roomLeft: number
}

export function quoteOrder(s: GameState, storeId: string, lines: { productId: string; qty: number }[]): OrderQuote {
  const store = findStore(s, storeId)!
  const goods = lines.reduce((a, l) => a + l.qty * (PRODUCT_BY_ID[l.productId]?.buyPrice ?? 0), 0)
  const units = lines.reduce((a, l) => a + l.qty, 0)
  const fee = units > 0 ? store.deliveryFee : 0
  return {
    goods,
    fee,
    total: goods + fee,
    units,
    free: freeCash(s),
    roomLeft: store.capacity - stockUnits(store) - onOrderUnits(s, storeId),
  }
}

export function placeOrder(
  s: GameState,
  storeId: string,
  req: { productId: string; qty: number }[],
  source: Source = 'player',
  ruleId?: string,
  note?: string,
): Result<Delivery> {
  if (s.gameOver) return fail('Игра окончена')
  const store = findStore(s, storeId)
  if (!store) return fail('Магазин не найден')
  const listed = new Set(listedProducts(s).map((p) => p.id))
  const lines = req.filter((l) => l.qty > 0)
  if (!lines.length) return fail('Укажите количество хотя бы для одного товара')
  for (const l of lines) {
    const p = PRODUCT_BY_ID[l.productId]
    if (!p || !listed.has(p.id)) return fail(`Товар «${p?.name ?? l.productId}» откроется на следующем этапе`)
    if (!Number.isInteger(l.qty) || l.qty % p.packSize !== 0) return fail(`${p.name}: поставщик продаёт упаковками по ${p.packSize} шт`)
  }
  const q = quoteOrder(s, storeId, lines)
  if (q.units > q.roomLeft) {
    return fail(
      `Не поместится на склад: свободно ${Math.max(0, q.roomLeft)} из ${store.capacity} шт с учётом поставок в пути, а в заказе ${q.units} шт`,
      'Уменьшите заказ или дождитесь продаж.',
    )
  }
  if (s.cash < 0) return fail('Касса в минусе: заказы недоступны, пока долг не погашен', 'Продавайте остатки или вложите личные деньги.')
  if (q.total > q.free) {
    const committed = committedCash(s)
    return fail(
      `Не хватает ${fmtMoney(q.total - q.free)}: заказ стоит ${fmtMoney(q.total)} (товар ${fmtMoney(q.goods)} + доставка ${fmtMoney(q.fee)}), а свободно ${fmtMoney(q.free)}`,
      committed > 0
        ? `Свободно = касса ${fmtMoney(s.cash)} − ${fmtMoney(committed)}, отложенные на оплату поставок в пути. Уменьшите заказ, дождитесь продаж или вложите личные деньги.`
        : 'Уменьшите заказ, дождитесь продаж или вложите личные деньги.',
    )
  }
  const d: Delivery = {
    id: s.nextDeliveryId++,
    storeId,
    lines: lines.map((l) => ({ productId: l.productId, qty: l.qty, unitCost: PRODUCT_BY_ID[l.productId].buyPrice })),
    fee: store.deliveryFee,
    orderedAt: s.t,
    arrivesAt: arrivalTime(s.t, store.leadMinutes),
    status: 'in_transit',
    source,
    ruleId,
    note: note ?? (source === 'auto' ? 'Автозаказ' : 'Заказ поставщику'),
  }
  s.deliveries.push(d)
  if (source === 'player') {
    quest(s, 'order')
    pushEvent(s, 'delivery', `${shortName(store)}: заказ №${d.id} на ${fmtMoney(q.total)} (${q.units} шт), привезут в ${fmtArrival(d.arrivesAt, s.t)}`, { storeId })
  }
  return ok(d)
}

function fmtArrival(t: number, now: number) {
  const m = minuteOf(t)
  const hh = String(Math.floor(m / 60)).padStart(2, '0')
  const mm = String(m % 60).padStart(2, '0')
  return dayOf(t) === dayOf(now) ? `${hh}:${mm}` : `${hh}:${mm} завтра`
}

/**
 * Accepting a delivery is the moment the goods are paid for: stock goes up and cash goes down
 * in one operation. If cash is short, a partial acceptance takes whole packs for the money
 * available and returns the rest to the supplier.
 */
export function acceptDelivery(s: GameState, id: number, opts: { partial?: boolean; auto?: boolean } = {}): Result<Operation> {
  const d = s.deliveries.find((x) => x.id === id)
  if (!d) return fail('Поставка не найдена')
  if (d.status !== 'arrived') return fail(d.status === 'in_transit' ? 'Поставка ещё в пути' : 'Поставка уже обработана')
  const store = findStore(s, d.storeId)
  if (!store) return fail('Магазин не найден')

  const total = deliveryTotal(d)
  let lines = d.lines
  let partial = false
  if (s.cash < total) {
    if (!opts.partial) {
      return fail(
        `Не хватает ${fmtMoney(total - Math.max(0, s.cash))} для оплаты поставки (${fmtMoney(total)}), в кассе ${fmtMoney(s.cash)}`,
        'Можно принять часть поставки на имеющиеся деньги — остальное вернётся поставщику. Или дождитесь продаж / вложите личные деньги.',
      )
    }
    let budget = s.cash - d.fee
    if (budget <= 0) return fail(`Денег не хватает даже на доставку (${fmtMoney(d.fee)})`)
    lines = []
    for (const l of d.lines) {
      const pack = PRODUCT_BY_ID[l.productId].packSize
      const packs = Math.min(l.qty / pack, Math.floor(budget / (l.unitCost * pack)))
      if (packs > 0) {
        lines.push({ ...l, qty: packs * pack })
        budget -= packs * pack * l.unitCost
      }
    }
    if (!lines.length) return fail('Денег не хватает ни на одну упаковку')
    partial = true
  }

  const opLines: OpLine[] = lines.map((l) => {
    const item = (store.stock[l.productId] ??= { qty: 0, cost: 0 })
    const before = item.qty
    item.qty += l.qty
    item.cost += l.qty * l.unitCost
    return { productId: l.productId, qty: l.qty, unitPrice: l.unitCost, amount: l.qty * l.unitCost, stockBefore: before, stockAfter: item.qty }
  })
  const goods = opLines.reduce((a, l) => a + l.amount, 0)
  const how = opts.auto ? 'автоприёмка' : 'принята вручную'
  const op = addOp(s, {
    storeId: store.id,
    type: 'purchase',
    source: d.source,
    ruleId: d.ruleId,
    deliveryId: d.id,
    lines: opLines,
    fee: d.fee,
    cashDelta: -(goods + d.fee),
    walletDelta: 0,
    note: `Поставка №${d.id} (${how})${partial ? ', частично: остальное возвращено поставщику' : ''}`,
  })
  d.status = partial ? 'partial' : 'accepted'
  d.opId = op.id
  if (!opts.auto) quest(s, 'accept')
  else if (d.source === 'system') quest(s, 'accept')
  if (!s.fast || partial) {
    pushEvent(s, partial ? 'warn' : 'delivery', `${shortName(store)}: поставка №${d.id} принята${partial ? ' частично' : ''}: +${opLines.reduce((a, l) => a + l.qty, 0)} шт, ${fmtMoney(op.cashDelta)}`, { storeId: store.id, opId: op.id })
  }
  return ok(op)
}

export function setPrice(s: GameState, storeId: string, productId: string, price: number): Result<Operation | null> {
  const store = findStore(s, storeId)
  const p = PRODUCT_BY_ID[productId]
  if (!store || !p) return fail('Товар не найден')
  if (!Number.isInteger(price) || price < 100) return fail('Цена должна быть не меньше 1 ₽')
  if (price > p.refPrice * 5) return fail(`Слишком дорого: максимум ${fmtMoney(p.refPrice * 5)}`)
  const from = store.prices[productId] ?? p.refPrice
  if (from === price) return ok(null)
  store.prices[productId] = price
  const op = addOp(s, {
    storeId,
    type: 'price_change',
    source: 'player',
    lines: [],
    priceChange: { productId, from, to: price },
    cashDelta: 0,
    walletDelta: 0,
    note: `${p.name}: цена ${fmtMoney(from)} → ${fmtMoney(price)}`,
  })
  quest(s, 'price')
  return ok(op)
}

export function sellManual(s: GameState, storeId: string, productId: string, qty: number, unitPrice?: number): Result<Operation> {
  const store = findStore(s, storeId)
  const p = PRODUCT_BY_ID[productId]
  if (!store || !p) return fail('Товар не найден')
  if (!Number.isInteger(qty) || qty <= 0) return fail('Количество должно быть целым и больше нуля')
  const have = store.stock[productId]?.qty ?? 0
  if (qty > have) {
    return fail(`Нельзя продать ${qty} шт: на складе ${have} шт. Товар, которого нет, продать невозможно.`, have > 0 ? `Максимум сейчас — ${have} шт.` : 'Сначала закажите и примите поставку.', have)
  }
  const price = unitPrice ?? store.prices[productId] ?? p.refPrice
  if (!Number.isInteger(price) || price < 100) return fail('Цена должна быть не меньше 1 ₽')
  const op = recordSale(s, store, [{ productId, qty, unitPrice: price }], 'player', 'Продажа на кассе вручную (разовая, не учитывается в прогнозе спроса)')
  productStats(storeStats(s, store.id), productId).manual += qty
  quest(s, 'sale')
  pushEvent(s, 'sale', `${shortName(store)}: продано вручную ${p.emoji}×${qty} ${fmtMoney(op.cashDelta, { sign: true })}`, { storeId, opId: op.id })
  return ok(op)
}

export function withdraw(s: GameState, amount: number): Result<Operation> {
  if (!Number.isInteger(amount) || amount <= 0) return fail('Укажите сумму больше нуля')
  if (s.cash < 0) return fail('Касса в минусе — забирать деньги нельзя')
  const free = freeCash(s)
  if (amount > free) {
    return fail(
      `Можно забрать не больше ${fmtMoney(Math.max(0, free))}`,
      committedCash(s) > 0 ? `${fmtMoney(committedCash(s))} отложено на оплату поставок в пути.` : undefined,
    )
  }
  const op = addOp(s, { storeId: null, type: 'withdrawal', source: 'player', lines: [], cashDelta: -amount, walletDelta: amount, note: 'Владелец забрал деньги себе' })
  quest(s, 'withdraw')
  pushEvent(s, 'money', `Вы забрали себе ${fmtMoney(amount)}. Личные деньги: ${fmtMoney(s.wallet)}`, { opId: op.id })
  checkGoal(s)
  return ok(op)
}

export function deposit(s: GameState, amount: number): Result<Operation> {
  if (!Number.isInteger(amount) || amount <= 0) return fail('Укажите сумму больше нуля')
  if (amount > s.wallet) return fail(`Личных денег только ${fmtMoney(s.wallet)}`)
  const op = addOp(s, { storeId: null, type: 'owner_deposit', source: 'player', lines: [], cashDelta: amount, walletDelta: -amount, note: 'Владелец вложил личные деньги в бизнес' })
  pushEvent(s, 'money', `Вы вложили в бизнес ${fmtMoney(amount)}`, { opId: op.id })
  return ok(op)
}

export function setAutoAccept(s: GameState, storeId: string, value: boolean) {
  const store = findStore(s, storeId)
  if (!store) return
  store.autoAccept = value
  if (value) for (const d of s.deliveries) if (d.storeId === storeId && d.status === 'arrived') acceptDelivery(s, d.id, { partial: true, auto: true })
}

// ─── automation ─────────────────────────────────────────────────────────────

export function ruleThresholds(s: GameState, rule: Rule, store: Store, productId: string) {
  if (rule.mode === 'adaptive') return adaptiveThresholds(s, store, productId)
  return { forecast: NaN, reorderPoint: rule.reorderPoint, orderUpTo: rule.orderUpTo }
}

export function rulesForStore(s: GameState, storeId: string): Rule[] {
  return s.rules.filter((r) => r.enabled && (r.storeId === 'all' || r.storeId === storeId))
}

/**
 * "Reorder when low" rule: if stock + units on the way ≤ reorder point, order up to the
 * target level (rounded up to packs). Items of one check are combined into one delivery
 * to pay the delivery fee once. With little money or space the most urgent items go first.
 */
export function runAutomation(s: GameState, store: Store): void {
  if (s.gameOver || s.cash < 0) return
  const rules = rulesForStore(s, store.id)
  if (!rules.length) return
  const listed = listedProducts(s)
  const seen = new Set<string>()
  type Cand = { p: Product; rule: Rule; stock: number; onOrder: number; R: number; S: number; F: number; qty: number; urgency: number; companion: boolean }
  const triggered: Cand[] = []
  const near: Cand[] = []

  for (const rule of rules) {
    const scope = rule.productIds === 'all' ? listed : listed.filter((p) => (rule.productIds as string[]).includes(p.id))
    for (const p of scope) {
      if (seen.has(p.id)) continue
      seen.add(p.id)
      const stock = store.stock[p.id]?.qty ?? 0
      const onOrder = onOrderUnits(s, store.id, p.id)
      const th = ruleThresholds(s, rule, store, p.id)
      const position = stock + onOrder
      if (th.orderUpTo <= position) continue
      const qty = Math.ceil((th.orderUpTo - position) / p.packSize) * p.packSize
      const daily = Number.isFinite(th.forecast) && th.forecast > 0 ? th.forecast : Math.max(1, th.reorderPoint)
      const c: Cand = { p, rule, stock, onOrder, R: th.reorderPoint, S: th.orderUpTo, F: th.forecast, qty, urgency: position / daily, companion: false }
      if (position <= th.reorderPoint) triggered.push(c)
      // "on the way" top-up: items already halfway down to their threshold join the same delivery
      else if (position <= th.reorderPoint + (th.orderUpTo - th.reorderPoint) / 2) near.push({ ...c, companion: true })
    }
  }
  if (!triggered.length) return
  const cands = [...triggered.sort((a, b) => a.urgency - b.urgency), ...near.sort((a, b) => a.urgency - b.urgency)]

  let room = store.capacity - stockUnits(store) - onOrderUnits(s, store.id)
  // never spend the money set aside for today's rent and salaries
  const reserve = s.phase === 'open' ? s.stores.reduce((a, x) => a + x.rentPerDay + x.salaryPerDay, 0) : 0
  let budget = freeCash(s) - reserve - store.deliveryFee
  const lines: { productId: string; qty: number }[] = []
  const notes: string[] = []
  const usedRules = new Set<Rule>()
  let cashLimited = false
  for (const c of cands) {
    const pack = c.p.packSize
    const byRoom = Math.floor(Math.max(0, room) / pack) * pack
    const byCash = Math.floor(Math.max(0, budget) / (c.p.buyPrice * pack)) * pack
    const q = Math.min(c.qty, byRoom, byCash)
    if (byCash < c.qty && byCash <= byRoom) cashLimited = true
    const why = byRoom < c.qty && byRoom <= byCash ? 'не хватает места на складе' : 'не хватает свободных денег (с учётом резерва на аренду и зарплату)'
    if (q <= 0) {
      if (c.companion) continue
      const key = `${dayOf(s.t)}:${store.id}:${c.p.id}`
      if (!s.autoSkipKeys.includes(key)) {
        s.autoSkipKeys.push(key)
        pushAutoLog(s, 'auto_skip', `${shortName(store)} · правило «${c.rule.name}»: ${c.p.emoji} ${c.p.name} — остаток ${c.stock} ≤ порог ${c.R}, но заказ не сделан: ${why}`, { storeId: store.id, ruleId: c.rule.id })
      }
      continue
    }
    lines.push({ productId: c.p.id, qty: q })
    if (!c.companion) usedRules.add(c.rule)
    room -= q
    budget -= q * c.p.buyPrice
    const basis = c.rule.mode === 'adaptive' ? ` (прогноз ${c.F.toFixed(1)} шт/день)` : ''
    const cond = c.companion ? `заодно: остаток ${c.stock}${c.onOrder ? ` + в пути ${c.onOrder}` : ''} близок к порогу ${c.R}` : `остаток ${c.stock}${c.onOrder ? ` + в пути ${c.onOrder}` : ''} ≤ порог ${c.R}`
    notes.push(`${c.p.emoji} ${c.p.name}: ${cond}${basis} → заказ ${q} шт до ${c.S}${q < c.qty ? ` (вместо ${c.qty}: ${why})` : ''}`)
  }
  // companions alone never trigger a delivery
  if (!lines.length || !usedRules.size) return
  // short of money: do not buy one pack at a time — the delivery fee would eat the markup
  const goods = lines.reduce((a, l) => a + l.qty * PRODUCT_BY_ID[l.productId].buyPrice, 0)
  const minOrder = store.deliveryFee * MIN_ORDER_FEES
  if (cashLimited && goods < minOrder) {
    const key = `${dayOf(s.t)}:${store.id}:min`
    if (!s.autoSkipKeys.includes(key)) {
      s.autoSkipKeys.push(key)
      pushAutoLog(s, 'auto_skip', `${shortName(store)}: денег хватает только на заказ ${fmtMoney(goods)} — это меньше ${fmtMoney(minOrder)} (${MIN_ORDER_FEES} × доставка). Правило ждёт выручки, чтобы доставка не съела наценку.`, { storeId: store.id })
    }
    return
  }
  const ruleNames = Array.from(usedRules).map((r) => `«${r.name}»`).join(', ')
  const res = placeOrder(s, store.id, lines, 'auto', Array.from(usedRules)[0].id, `Автозаказ по правилу ${ruleNames}`)
  if (res.ok) {
    usedRules.forEach((r) => r.fired++)
    const d = res.value
    const text = `${shortName(store)} · правило ${ruleNames} сработало: заказ №${d.id} на ${fmtMoney(deliveryTotal(d))}. ${notes.join('; ')}`
    pushAutoLog(s, 'auto', text, { storeId: store.id, ruleId: d.ruleId })
    if (!s.fast) pushEvent(s, 'auto', `${shortName(store)}: автозаказ №${d.id} на ${fmtMoney(deliveryTotal(d))} (${lines.length} поз.)`, { storeId: store.id, ruleId: d.ruleId })
  } else {
    pushAutoLog(s, 'auto_skip', `${shortName(store)} · правило ${ruleNames}: заказ отклонён — ${res.error}`, { storeId: store.id })
  }
}

export type RuleInput = Pick<Rule, 'name' | 'storeId' | 'productIds' | 'mode' | 'reorderPoint' | 'orderUpTo' | 'enabled'>

function validateRule(s: GameState, r: RuleInput): string | null {
  if (!r.name.trim()) return 'Дайте правилу название'
  if (r.storeId !== 'all' && !findStore(s, r.storeId)) return 'Выберите магазин'
  if (r.productIds !== 'all' && r.productIds.length === 0) return 'Выберите хотя бы один товар'
  if (r.mode === 'fixed') {
    if (!Number.isInteger(r.reorderPoint) || r.reorderPoint < 0) return 'Порог — целое число от 0'
    if (!Number.isInteger(r.orderUpTo) || r.orderUpTo <= r.reorderPoint) return '«Заказать до» должно быть больше порога'
  }
  return null
}

export function addRule(s: GameState, input: RuleInput): Result<Rule> {
  const err = validateRule(s, input)
  if (err) return fail(err)
  const rule: Rule = { ...input, name: input.name.trim(), id: `r${s.nextRuleId++}`, createdAt: s.t, fired: 0 }
  s.rules.push(rule)
  quest(s, 'rule')
  pushEvent(s, 'auto', `Создано правило «${rule.name}»`, { ruleId: rule.id })
  for (const store of s.stores) runAutomation(s, store)
  return ok(rule)
}

export function updateRule(s: GameState, id: string, input: RuleInput): Result<Rule> {
  const rule = s.rules.find((r) => r.id === id)
  if (!rule) return fail('Правило не найдено')
  const err = validateRule(s, input)
  if (err) return fail(err)
  Object.assign(rule, input, { name: input.name.trim() })
  for (const store of s.stores) runAutomation(s, store)
  return ok(rule)
}

export function deleteRule(s: GameState, id: string) {
  s.rules = s.rules.filter((r) => r.id !== id)
}

// ─── progression ────────────────────────────────────────────────────────────

export interface Check {
  label: string
  ok: boolean
  detail: string
}

export function upgradeChecks(s: GameState): { ok: boolean; checks: Check[] } {
  const revenue = totalRevenue(s)
  const free = freeCash(s)
  const worked = daysWorked(s)
  const checks: Check[] = [
    { label: `Проработать ${UPGRADE.minDaysWorked} полных дня`, ok: worked >= UPGRADE.minDaysWorked, detail: `${worked} из ${UPGRADE.minDaysWorked}` },
    { label: `Выручка с начала игры ${fmtMoney(UPGRADE.minRevenue)}`, ok: revenue >= UPGRADE.minRevenue, detail: `${fmtMoney(revenue)} из ${fmtMoney(UPGRADE.minRevenue)}` },
    {
      label: `Свободно ${fmtMoney(UPGRADE.cost + UPGRADE.workingCapital)}: ремонт ${fmtMoney(UPGRADE.cost)} + ${fmtMoney(UPGRADE.workingCapital)} на закупку новых товаров`,
      ok: free >= UPGRADE.cost + UPGRADE.workingCapital,
      detail: `свободно ${fmtMoney(free)}`,
    },
  ]
  return { ok: s.stage === 1 && !s.gameOver && checks.every((c) => c.ok), checks }
}

export function upgradeToShop(s: GameState): Result<Store> {
  const { ok: can, checks } = upgradeChecks(s)
  if (!can) return fail(`Пока нельзя: ${checks.filter((c) => !c.ok).map((c) => c.label.toLowerCase()).join('; ')}`)
  const store = s.stores[0]
  const ratio = SHOP_FORMAT.trafficScale / store.trafficScale
  addOp(s, { storeId: store.id, type: 'capex', kind: 'upgrade', source: 'player', lines: [], cashDelta: -UPGRADE.cost, walletDelta: 0, note: 'Ремонт и расширение: ларёк → магазин' })
  Object.assign(store, {
    kind: 'shop',
    name: 'Магазин «У парка»',
    capacity: SHOP_FORMAT.capacity,
    trafficScale: SHOP_FORMAT.trafficScale,
    rentPerDay: SHOP_FORMAT.rentPerDay,
    salaryPerDay: SHOP_FORMAT.salaryPerDay,
    deliveryFee: SHOP_FORMAT.deliveryFee,
    leadMinutes: SHOP_FORMAT.leadMinutes,
    formatChangedAt: s.t,
    autoAccept: true,
  } satisfies Partial<Store>)
  s.stage = 2
  // more customers is a known structural change: scale learned forecasts, keep the learned local taste
  for (const f of Object.values(s.adaptation.byStore[store.id] ?? {})) {
    f.base *= ratio
    f.initial *= ratio
    f.mad *= ratio
  }
  initAssortment(s, store)
  for (const p of listedProducts(s)) store.taste[p.id] ??= randomTaste(s)
  ensureForecasts(s)
  replanStore(s, store)
  quest(s, 'upgrade')
  pushEvent(s, 'stage', `🎉 Ларёк стал магазином! Новые товары, склад на ${store.capacity} шт, кассир продаёт сам.`)
  return ok(store)
}

export function openStoreChecks(s: GameState, districtId: string): { ok: boolean; checks: Check[] } {
  const d = DISTRICT_BY_ID[districtId]
  const revenue = totalRevenue(s)
  const free = freeCash(s)
  const used = s.stores.some((x) => x.districtId === districtId)
  const checks: Check[] = [
    { label: 'Этап «Магазин» пройден', ok: s.stage >= 2, detail: STAGES[s.stage].name },
    { label: `Не больше ${CHAIN.maxStores} точек`, ok: s.stores.length < CHAIN.maxStores, detail: `${s.stores.length} из ${CHAIN.maxStores}` },
    { label: 'В этом районе ещё нет вашего магазина', ok: !used, detail: used ? 'уже открыт' : 'свободно' },
  ]
  if (s.stage < 3) checks.push({ label: `Выручка с начала игры ${fmtMoney(CHAIN.minRevenue)}`, ok: revenue >= CHAIN.minRevenue, detail: `${fmtMoney(revenue)} из ${fmtMoney(CHAIN.minRevenue)}` })
  const need = (d?.openCost ?? 0) + CHAIN.workingCapital
  checks.push({
    label: `Свободно ${fmtMoney(need)}: открытие ${fmtMoney(d?.openCost ?? 0)} + ${fmtMoney(CHAIN.workingCapital)} на первую закупку`,
    ok: !!d && free >= need,
    detail: `свободно ${fmtMoney(free)}`,
  })
  return { ok: !!d && !s.gameOver && checks.every((c) => c.ok), checks }
}

function randomTaste(s: GameState): number {
  return Math.min(1.8, Math.max(0.55, Math.exp(0.3 * randNormal(s))))
}

export function openStore(s: GameState, districtId: string): Result<Store> {
  const { ok: can, checks } = openStoreChecks(s, districtId)
  if (!can) return fail(`Пока нельзя: ${checks.filter((c) => !c.ok).map((c) => c.label.toLowerCase()).join('; ')}`)
  const d = DISTRICT_BY_ID[districtId]
  const store: Store = {
    id: `s${s.stores.length + 1}`,
    name: `Магазин «${d.name}»`,
    kind: 'shop',
    districtId,
    openedAt: s.t,
    formatChangedAt: s.t,
    rentPerDay: d.rentPerDay,
    salaryPerDay: d.salaryPerDay,
    capacity: d.capacity,
    trafficScale: d.trafficScale,
    deliveryFee: SHOP_FORMAT.deliveryFee,
    leadMinutes: SHOP_FORMAT.leadMinutes,
    prices: {},
    stock: {},
    taste: {},
    autoAccept: true,
  }
  for (const p of listedProducts(s)) store.taste[p.id] = randomTaste(s)
  initAssortment(s, store)
  s.stores.push(store)
  addOp(s, { storeId: store.id, type: 'capex', kind: 'open_store', source: 'player', lines: [], cashDelta: -d.openCost, walletDelta: 0, note: `Открытие магазина: ${d.name}` })
  s.stage = 3
  ensureForecasts(s)
  replanStore(s, store)
  quest(s, 'chain')
  pushEvent(s, 'stage', `🏪 Открыт ${store.name}. Склад пустой — закажите товар или настройте правило на всю сеть.`, { storeId: store.id })
  checkGoal(s)
  return ok(store)
}

function checkGoal(s: GameState) {
  if (!s.goalReached && s.stores.length >= GOAL.stores && s.wallet >= GOAL.wallet) {
    s.goalReached = true
    pushEvent(s, 'stage', `🏆 Цель достигнута: сеть из ${GOAL.stores} магазинов и ${fmtMoney(s.wallet)} личных денег!`)
  }
}
