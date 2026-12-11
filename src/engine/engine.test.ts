import { describe, expect, it } from 'vitest'
import { PRODUCT_BY_ID, UPGRADE, rub } from './catalog'
import {
  acceptDelivery,
  addRule,
  advanceTo,
  createGame,
  deposit,
  fastForward,
  finishDay,
  freeCash,
  onOrderUnits,
  openStore,
  placeOrder,
  sellManual,
  setPrice,
  startNextDay,
  upgradeChecks,
  upgradeToShop,
  withdraw,
} from './engine'
import { adaptiveThresholds, getForecast, resetAdaptation } from './forecast'
import { computePnL, reconcile } from './reports'
import { at, dayOf } from './time'
import type { GameState } from './types'

function startedGame(seed = 42): GameState {
  const s = createGame(seed)
  const res = acceptDelivery(s, 1)
  if (!res.ok) throw new Error(res.error)
  return s
}

function expectReconciled(s: GameState) {
  const failed = reconcile(s).filter((c) => !c.ok)
  expect(failed).toEqual([])
}

function opsHash(s: GameState) {
  return JSON.stringify(s.ops)
}

describe('accounting basics', () => {
  it('a delivery increases stock and decreases cash by exactly its cost', () => {
    const s = createGame(1)
    const cashBefore = s.cash
    const d = s.deliveries[0]
    const goods = d.lines.reduce((a, l) => a + l.qty * l.unitCost, 0)
    const res = acceptDelivery(s, d.id)
    expect(res.ok).toBe(true)
    expect(s.cash).toBe(cashBefore - goods - d.fee)
    for (const l of d.lines) expect(s.stores[0].stock[l.productId].qty).toBe(l.qty)
    expectReconciled(s)
  })

  it('a sale decreases stock and increases cash', () => {
    const s = startedGame()
    const cash = s.cash
    const res = sellManual(s, 's1', 'water', 3)
    expect(res.ok).toBe(true)
    expect(s.stores[0].stock.water.qty).toBe(21)
    expect(s.cash).toBe(cash + 3 * PRODUCT_BY_ID.water.refPrice)
    expectReconciled(s)
  })

  it('cannot sell goods that are not in stock', () => {
    const s = startedGame()
    const opsBefore = s.ops.length
    const res = sellManual(s, 's1', 'water', 25)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toMatch(/на складе 24/)
    expect(s.ops.length).toBe(opsBefore)
    expect(s.stores[0].stock.water.qty).toBe(24)
  })

  it('customers never take more than the stock: lost demand is recorded instead', () => {
    const s = createGame(7) // first delivery NOT accepted → empty shelves
    advanceTo(s, at(1, 14 * 60))
    const st = s.daily[1].s1
    expect(st.customers).toBeGreaterThan(0)
    expect(st.revenue).toBe(0)
    expect(st.lostCustomers).toBe(st.customers)
    expect(Object.values(st.products).reduce((a, p) => a + p.lost, 0)).toBeGreaterThan(0)
    for (const item of Object.values(s.stores[0].stock)) expect(item.qty).toBe(0)
  })

  it('rejects an order when free cash is not enough and explains the shortfall', () => {
    const s = startedGame()
    const res = placeOrder(s, 's1', [{ productId: 'icecream', qty: 200 }])
    // 200 units do not fit into a 240-unit kiosk that already holds 128
    expect(res.ok).toBe(false)
    const big = createGame(3)
    big.stores[0].capacity = 10_000
    const res2 = placeOrder(big, 's1', [{ productId: 'icecream', qty: 400 }])
    expect(res2.ok).toBe(false)
    if (!res2.ok) expect(res2.error).toMatch(/Не хватает/)
  })

  it('money reserved for deliveries on the way cannot be spent twice', () => {
    const s = startedGame()
    const free = freeCash(s)
    const r1 = placeOrder(s, 's1', [{ productId: 'water', qty: 48 }])
    expect(r1.ok).toBe(true)
    expect(freeCash(s)).toBe(free - 48 * PRODUCT_BY_ID.water.buyPrice - s.stores[0].deliveryFee)
    const w = withdraw(s, free) // more than what is left after the reservation
    expect(w.ok).toBe(false)
  })

  it('orders respect pack sizes', () => {
    const s = startedGame()
    const res = placeOrder(s, 's1', [{ productId: 'water', qty: 5 }])
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toMatch(/упаковками по 12/)
  })

  it('owner money is kept separate from business cash', () => {
    const s = startedGame()
    const cash = s.cash
    expect(withdraw(s, rub(1000)).ok).toBe(true)
    expect(s.cash).toBe(cash - rub(1000))
    expect(s.wallet).toBe(rub(1000))
    expect(deposit(s, rub(400)).ok).toBe(true)
    expect(s.wallet).toBe(rub(600))
    expect(s.cash).toBe(cash - rub(600))
    const pnl = computePnL(s, { fromDay: 1, toDay: 1 })
    expect(pnl.withdrawals).toBe(rub(1000))
    expect(pnl.deposits).toBe(rub(400))
    // owner's money does not change the business profit
    expect(pnl.profit).toBe(pnl.revenue - pnl.cogs - pnl.opex)
    expectReconciled(s)
  })

  it('a price change is journaled and affects new sales only', () => {
    const s = startedGame()
    sellManual(s, 's1', 'soda', 1)
    expect(setPrice(s, 's1', 'soda', rub(80)).ok).toBe(true)
    sellManual(s, 's1', 'soda', 1)
    const sales = s.ops.filter((o) => o.type === 'sale')
    expect(sales[0].lines[0].unitPrice).toBe(rub(65))
    expect(sales[1].lines[0].unitPrice).toBe(rub(80))
    expect(s.ops.some((o) => o.type === 'price_change' && o.priceChange?.to === rub(80))).toBe(true)
  })
})

describe('time and deliveries', () => {
  it('a delivery arrives after the lead time and waits for acceptance', () => {
    const s = startedGame()
    const r = placeOrder(s, 's1', [{ productId: 'gum', qty: 20 }])
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.value.arrivesAt).toBe(s.t + 120)
    advanceTo(s, s.t + 119)
    expect(r.value.status).toBe('in_transit')
    advanceTo(s, s.t + 1)
    expect(r.value.status).toBe('arrived')
    const before = s.stores[0].stock.gum.qty
    expect(acceptDelivery(s, r.value.id).ok).toBe(true)
    expect(s.stores[0].stock.gum.qty).toBe(before + 20)
  })

  it('partial acceptance takes whole packs for the money available', () => {
    const s = startedGame()
    s.stores[0].capacity = 100_000
    placeOrder(s, 's1', [{ productId: 'water', qty: 120 }])
    const d = s.deliveries[s.deliveries.length - 1]
    advanceTo(s, d.arrivesAt)
    // money leaves the till (e.g. the owner took it): now the delivery cannot be paid in full
    s.cash = rub(1000)
    s.ops[s.ops.length - 1].cashAfter // keep TS happy about usage
    const full = acceptDelivery(s, d.id)
    expect(full.ok).toBe(false)
    const part = acceptDelivery(s, d.id, { partial: true })
    expect(part.ok).toBe(true)
    if (part.ok) expect(part.value.lines[0].qty % 12).toBe(0)
    expect(d.status).toBe('partial')
  })

  it('closing the day charges rent and moves to the next morning', () => {
    const s = startedGame()
    finishDay(s)
    expect(s.phase).toBe('closed')
    expect(s.ops.some((o) => o.type === 'expense' && o.kind === 'rent' && o.day === 1)).toBe(true)
    startNextDay(s)
    expect(dayOf(s.t)).toBe(2)
    expect(s.phase).toBe('open')
  })

  it('is deterministic for the same seed and actions', () => {
    const a = startedGame(99)
    const b = startedGame(99)
    fastForward(a, 5)
    fastForward(b, 5)
    expect(opsHash(a)).toBe(opsHash(b))
  })
})

describe('large flow of operations', () => {
  it('30 days with automation reconcile exactly, with no negative stock', () => {
    const s = startedGame(2024)
    addRule(s, { name: 'Автозаказ', storeId: 'all', productIds: 'all', mode: 'adaptive', reorderPoint: 0, orderUpTo: 0, enabled: true })
    const r = fastForward(s, 30)
    expect(r.ops).toBeGreaterThan(1500)
    expectReconciled(s)
    for (const store of s.stores) for (const item of Object.values(store.stock)) expect(item.qty).toBeGreaterThanOrEqual(0)
    // the journal is chronological
    for (let i = 1; i < s.ops.length; i++) expect(s.ops[i].t).toBeGreaterThanOrEqual(s.ops[i - 1].t)
  })

  it('the cash flow of any period closes', () => {
    const s = startedGame(5)
    addRule(s, { name: 'Автозаказ', storeId: 'all', productIds: 'all', mode: 'adaptive', reorderPoint: 0, orderUpTo: 0, enabled: true })
    fastForward(s, 12)
    withdraw(s, rub(500))
    for (const [from, to] of [[1, 1], [3, 7], [1, 12]]) {
      const p = computePnL(s, { fromDay: from, toDay: to })
      expect(p.cashFlowOk).toBe(true)
      expect(p.profit).toBe(p.revenue - p.cogs - p.rent - p.salary - p.delivery)
    }
  })
})

describe('automation', () => {
  it('fixed rule orders up to the target when stock + on order falls to the threshold', () => {
    const s = startedGame()
    const res = addRule(s, { name: 'Вода', storeId: 's1', productIds: ['water'], mode: 'fixed', reorderPoint: 30, orderUpTo: 60, enabled: true })
    expect(res.ok).toBe(true)
    // stock 24 ≤ 30 → order 36 (3 packs of 12) right away
    expect(onOrderUnits(s, 's1', 'water')).toBe(36)
    const auto = s.deliveries.filter((d) => d.source === 'auto')
    expect(auto).toHaveLength(1)
    // no duplicate order while the first one is on the way
    sellManual(s, 's1', 'water', 5)
    advanceTo(s, s.t + 30)
    expect(s.deliveries.filter((d) => d.source === 'auto' && d.lines.some((l) => l.productId === 'water'))).toHaveLength(1)
    expect(s.autoLog.some((e) => e.kind === 'auto')).toBe(true)
  })

  it('automated purchases are marked as automatic in the journal', () => {
    const s = startedGame()
    addRule(s, { name: 'Всё', storeId: 'all', productIds: 'all', mode: 'adaptive', reorderPoint: 0, orderUpTo: 0, enabled: true })
    fastForward(s, 3)
    const autoPurchases = s.ops.filter((o) => o.type === 'purchase' && o.source === 'auto')
    expect(autoPurchases.length).toBeGreaterThan(0)
    expect(autoPurchases.every((o) => o.ruleId)).toBe(true)
  })
})

describe('adaptation (demand forecast)', () => {
  it('learns the hidden local taste: ice cream sells more than the supplier expects, gum less', () => {
    const s = startedGame(11)
    addRule(s, { name: 'Всё', storeId: 'all', productIds: 'all', mode: 'adaptive', reorderPoint: 0, orderUpTo: 0, enabled: true })
    fastForward(s, 14)
    const ice = getForecast(s, 's1', 'icecream')!
    const gum = getForecast(s, 's1', 'gum')!
    expect(ice.base / ice.initial).toBeGreaterThan(1.25)
    expect(gum.base / gum.initial).toBeLessThan(0.8)
    expect(ice.history.length).toBe(14)
  })

  it('changes future thresholds but never touches past operations; reset restores the estimate', () => {
    const s = startedGame(12)
    fastForward(s, 7)
    const before = opsHash(s)
    const thLearned = adaptiveThresholds(s, s.stores[0], 'icecream')
    resetAdaptation(s)
    expect(opsHash(s)).toBe(before)
    const f = getForecast(s, 's1', 'icecream')!
    expect(f.base).toBe(f.initial)
    expect(f.history).toHaveLength(0)
    const thReset = adaptiveThresholds(s, s.stores[0], 'icecream')
    expect(thReset.reorderPoint).not.toBe(thLearned.reorderPoint)
  })

  it('manual one-off sales are not treated as regular demand', () => {
    const a = startedGame(13)
    const b = startedGame(13)
    sellManual(b, 's1', 'water', 20)
    // same customers, same randomness: only the manual sale differs
    finishDay(a)
    finishDay(b)
    const fa = getForecast(a, 's1', 'water')!
    const fb = getForecast(b, 's1', 'water')!
    // b had less stock for regular customers, so its demand (sold + lost) is the same
    expect(fb.base).toBeCloseTo(fa.base, 6)
  })
})

describe('progression', () => {
  it('kiosk → shop requires days, revenue and money; then unlocks products', () => {
    const s = startedGame(21)
    expect(upgradeChecks(s).ok).toBe(false)
    expect(upgradeToShop(s).ok).toBe(false)
    addRule(s, { name: 'Всё', storeId: 'all', productIds: 'all', mode: 'adaptive', reorderPoint: 0, orderUpTo: 0, enabled: true })
    let guard = 0
    while (!upgradeChecks(s).ok && guard++ < 40) fastForward(s, 1)
    expect(upgradeChecks(s).ok).toBe(true)
    const cash = s.cash
    expect(upgradeToShop(s).ok).toBe(true)
    expect(s.cash).toBe(cash - UPGRADE.cost)
    expect(s.stage).toBe(2)
    expect(s.stores[0].prices.coffee).toBeDefined()
    expectReconciled(s)
  })

  it('a chain keeps separate stock and journal per store and still reconciles', () => {
    const s = startedGame(31)
    addRule(s, { name: 'Всё', storeId: 'all', productIds: 'all', mode: 'adaptive', reorderPoint: 0, orderUpTo: 0, enabled: true })
    let guard = 0
    while (!upgradeChecks(s).ok && guard++ < 40) fastForward(s, 1)
    upgradeToShop(s)
    guard = 0
    while (s.stores.length < 2 && guard++ < 60) {
      fastForward(s, 1)
      openStore(s, 'sleep')
    }
    expect(s.stores.length).toBe(2)
    expect(s.stage).toBe(3)
    fastForward(s, 5)
    const s2ops = s.ops.filter((o) => o.storeId === 's2' && o.type === 'sale')
    expect(s2ops.length).toBeGreaterThan(0)
    expectReconciled(s)
  })
})

describe('full game arc', () => {
  it('with an adaptive rule the business grows from a kiosk to 4 stores without bankruptcy', () => {
    const s = startedGame(777)
    addRule(s, { name: 'Всё', storeId: 'all', productIds: 'all', mode: 'adaptive', reorderPoint: 0, orderUpTo: 0, enabled: true })
    let upgradedOn = 0
    for (let day = 1; day <= 50 && s.stores.length < 4; day++) {
      fastForward(s, 1)
      if (s.stage === 1 && upgradeChecks(s).ok) {
        upgradeToShop(s)
        upgradedOn = day
      }
      for (const d of ['sleep', 'station', 'center']) openStore(s, d)
    }
    expect(s.gameOver).toBe(false)
    expect(upgradedOn).toBeGreaterThan(3)
    expect(upgradedOn).toBeLessThan(16)
    expect(s.stores).toHaveLength(4)
    expectReconciled(s)
  })
})
