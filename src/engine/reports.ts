import { PRODUCT_BY_ID } from './catalog'
import { fmtMoney } from './money'
import type { GameState, Kop, Operation } from './types'

/**
 * Profit for a period:
 *   revenue − cost of goods sold = gross profit
 *   gross profit − (rent + salaries + delivery fees) = profit
 *
 * NOT part of profit (but part of the cash flow):
 *   buying goods (it becomes inventory; its cost hits profit only when the goods are sold),
 *   capital spending on growth (renovation, opening stores),
 *   money the owner took out or put in — the owner's money is never mixed with the business result.
 */
export interface PnL {
  fromDay: number
  toDay: number
  storeId?: string
  revenue: Kop
  cogs: Kop
  gross: Kop
  rent: Kop
  salary: Kop
  delivery: Kop
  opex: Kop
  profit: Kop
  goodsPurchased: Kop
  capex: Kop
  withdrawals: Kop
  deposits: Kop
  initial: Kop
  sales: number
  units: number
  /** company cash before the period (only without a store filter) */
  cashStart: Kop | null
  cashEnd: Kop | null
  /** Σ cash changes of the period */
  cashDelta: Kop
  /** true when cashStart + all inflows − all outflows equals the cash after the last operation */
  cashFlowOk: boolean | null
}

export function lowerBoundDay(ops: Operation[], day: number): number {
  let lo = 0
  let hi = ops.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (ops[mid].day < day) lo = mid + 1
    else hi = mid
  }
  return lo
}

function emptyPnL(fromDay: number, toDay: number, storeId?: string): PnL {
  return {
    fromDay, toDay, storeId,
    revenue: 0, cogs: 0, gross: 0, rent: 0, salary: 0, delivery: 0, opex: 0, profit: 0,
    goodsPurchased: 0, capex: 0, withdrawals: 0, deposits: 0, initial: 0,
    sales: 0, units: 0, cashStart: null, cashEnd: null, cashDelta: 0, cashFlowOk: null,
  }
}

function addOpToPnL(r: PnL, op: Operation) {
  r.cashDelta += op.cashDelta
  switch (op.type) {
    case 'sale':
      r.sales++
      for (const l of op.lines) {
        r.revenue += l.amount
        r.cogs += l.cogs ?? 0
        r.units += -l.qty
      }
      break
    case 'purchase':
      for (const l of op.lines) r.goodsPurchased += l.amount
      r.delivery += op.fee ?? 0
      break
    case 'expense':
      if (op.kind === 'rent') r.rent += -op.cashDelta
      else r.salary += -op.cashDelta
      break
    case 'capex':
      r.capex += -op.cashDelta
      break
    case 'withdrawal':
      r.withdrawals += -op.cashDelta
      break
    case 'owner_deposit':
      r.deposits += op.cashDelta
      break
    case 'initial':
      r.initial += op.cashDelta
      break
  }
}

function finishPnL(r: PnL) {
  r.gross = r.revenue - r.cogs
  r.opex = r.rent + r.salary + r.delivery
  r.profit = r.gross - r.opex
}

export function computePnL(s: GameState, q: { fromDay: number; toDay: number; storeId?: string }): PnL {
  const r = emptyPnL(q.fromDay, q.toDay, q.storeId)
  const start = lowerBoundDay(s.ops, q.fromDay)
  let last: Operation | undefined
  for (let i = start; i < s.ops.length; i++) {
    const op = s.ops[i]
    if (op.day > q.toDay) break
    if (q.storeId && op.storeId !== q.storeId) continue
    addOpToPnL(r, op)
    last = op
  }
  finishPnL(r)
  if (!q.storeId) {
    r.cashStart = start > 0 ? s.ops[start - 1].cashAfter : 0
    r.cashEnd = r.cashStart + r.cashDelta
    const flow = r.initial + r.revenue - r.goodsPurchased - r.delivery - r.rent - r.salary - r.capex - r.withdrawals + r.deposits
    r.cashFlowOk = flow === r.cashDelta && (last ? last.cashAfter === r.cashEnd : true)
  }
  return r
}

export interface DayPoint {
  day: number
  revenue: Kop
  profit: Kop
  cashEnd: Kop
}

/** one pass over the journal: revenue and profit per day */
export function dailySeries(s: GameState, storeId?: string): DayPoint[] {
  const byDay = new Map<number, PnL>()
  let cash = 0
  const cashByDay = new Map<number, number>()
  for (const op of s.ops) {
    cash = op.cashAfter
    cashByDay.set(op.day, cash)
    if (op.day < 1) continue
    if (storeId && op.storeId !== storeId) continue
    let r = byDay.get(op.day)
    if (!r) byDay.set(op.day, (r = emptyPnL(op.day, op.day, storeId)))
    addOpToPnL(r, op)
  }
  const out: DayPoint[] = []
  const lastDay = Math.max(1, ...Array.from(byDay.keys()))
  let runningCash = 0
  for (let d = 1; d <= lastDay; d++) {
    const r = byDay.get(d) ?? emptyPnL(d, d)
    finishPnL(r)
    runningCash = cashByDay.get(d) ?? runningCash
    out.push({ day: d, revenue: r.revenue, profit: r.profit, cashEnd: runningCash })
  }
  return out
}

export interface ReconCheck {
  id: string
  title: string
  ok: boolean
  expected: string
  actual: string
  explain: string
}

/**
 * Reconciliation: everything the game shows as a "current value" is recomputed from the
 * journal of operations and compared. The journal is the single source of truth.
 */
export function reconcile(s: GameState): ReconCheck[] {
  const checks: ReconCheck[] = []
  let cashSum = 0
  let walletSum = 0
  let brokenLinks = 0
  let prevCash = 0
  let prevWallet = 0
  const stockSum: Record<string, Record<string, number>> = {}
  const invCost: Record<string, number> = {}
  let saleRevenue = 0

  for (const op of s.ops) {
    cashSum += op.cashDelta
    walletSum += op.walletDelta
    if (prevCash + op.cashDelta !== op.cashAfter || prevWallet + op.walletDelta !== op.walletAfter) brokenLinks++
    prevCash = op.cashAfter
    prevWallet = op.walletAfter
    if (!op.storeId) continue
    const st = (stockSum[op.storeId] ??= {})
    for (const l of op.lines) {
      st[l.productId] = (st[l.productId] ?? 0) + l.qty
      if (op.type === 'purchase') invCost[op.storeId] = (invCost[op.storeId] ?? 0) + l.amount
      if (op.type === 'sale') {
        invCost[op.storeId] = (invCost[op.storeId] ?? 0) - (l.cogs ?? 0)
        saleRevenue += l.amount
      }
    }
  }

  checks.push({
    id: 'cash',
    title: 'Деньги бизнеса = сумма всех операций',
    ok: cashSum === s.cash,
    expected: fmtMoney(cashSum),
    actual: fmtMoney(s.cash),
    explain: `Сложили изменения кассы по ${s.ops.length} операциям и сравнили с кассой в шапке.`,
  })
  checks.push({
    id: 'wallet',
    title: 'Личные деньги владельца = сумма снятий и взносов',
    ok: walletSum === s.wallet,
    expected: fmtMoney(walletSum),
    actual: fmtMoney(s.wallet),
    explain: 'Личные деньги меняются только операциями «Владелец забрал» и «Владелец вложил» — отдельно от кассы.',
  })
  checks.push({
    id: 'chain',
    title: 'Цепочка «касса до → касса после» не разорвана',
    ok: brokenLinks === 0,
    expected: '0 разрывов',
    actual: `${brokenLinks} разрывов`,
    explain: 'У каждой операции касса после = касса после предыдущей + изменение.',
  })

  let stockPositions = 0
  let stockMismatch = 0
  let negative = 0
  const mismatchNames: string[] = []
  for (const store of s.stores) {
    for (const pid of Object.keys(store.stock)) {
      stockPositions++
      const fromJournal = stockSum[store.id]?.[pid] ?? 0
      const actual = store.stock[pid].qty
      if (actual < 0) negative++
      if (fromJournal !== actual) {
        stockMismatch++
        if (mismatchNames.length < 3) mismatchNames.push(`${PRODUCT_BY_ID[pid]?.name}: ${fromJournal} ≠ ${actual}`)
      }
    }
  }
  checks.push({
    id: 'stock',
    title: 'Остатки = поставки − продажи по каждому товару',
    ok: stockMismatch === 0 && negative === 0,
    expected: `${stockPositions} позиций сходятся`,
    actual: stockMismatch || negative ? `${stockMismatch} расхождений, ${negative} отрицательных. ${mismatchNames.join('; ')}` : `${stockPositions} позиций сходятся`,
    explain: 'Для каждого магазина и товара сложили количество из всех поставок и продаж.',
  })

  let invMismatch = 0
  let invTotal = 0
  let invJournal = 0
  for (const store of s.stores) {
    const actual = Object.values(store.stock).reduce((a, x) => a + x.cost, 0)
    const fromJournal = invCost[store.id] ?? 0
    invTotal += actual
    invJournal += fromJournal
    if (actual !== fromJournal) invMismatch++
  }
  checks.push({
    id: 'inventory',
    title: 'Стоимость запасов = закупки − себестоимость продаж',
    ok: invMismatch === 0,
    expected: fmtMoney(invJournal),
    actual: fmtMoney(invTotal),
    explain: 'Себестоимость считается по средней цене закупки: продажа списывает долю стоимости остатка.',
  })

  let statsRevenue = 0
  for (const day in s.daily) for (const st in s.daily[day]) statsRevenue += s.daily[day][st].revenue
  checks.push({
    id: 'reports',
    title: 'Выручка в отчётах = сумма продаж в журнале',
    ok: statsRevenue === saleRevenue,
    expected: fmtMoney(saleRevenue),
    actual: fmtMoney(statsRevenue),
    explain: 'Дневная статистика (для графиков и прогноза) сверена с операциями продаж.',
  })

  const lastDay = s.ops.length ? s.ops[s.ops.length - 1].day : 0
  const all = computePnL(s, { fromDay: 0, toDay: lastDay })
  const flow = all.initial + all.revenue - all.goodsPurchased - all.delivery - all.rent - all.salary - all.capex - all.withdrawals + all.deposits
  checks.push({
    id: 'flow',
    title: 'Движение денег по статьям сходится с кассой',
    ok: flow === s.cash,
    expected: fmtMoney(flow),
    actual: fmtMoney(s.cash),
    explain: 'Стартовый капитал + продажи − закупки − доставка − аренда − зарплата − развитие − снятия владельцем + взносы владельца.',
  })
  return checks
}

export interface ProductSummary {
  sold: number
  lost: number
  manual: number
}

/** sold / lost units of a product in a store over the last `days` days including today */
export function productWindow(s: GameState, storeId: string, productId: string, today: number, days: number): ProductSummary {
  const r: ProductSummary = { sold: 0, lost: 0, manual: 0 }
  for (let d = Math.max(1, today - days + 1); d <= today; d++) {
    const ps = s.daily[d]?.[storeId]?.products[productId]
    if (!ps) continue
    r.sold += ps.sold
    r.lost += ps.lost
    r.manual += ps.manual
  }
  return r
}
