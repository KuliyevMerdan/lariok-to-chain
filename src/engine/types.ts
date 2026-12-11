/**
 * Domain model. All money is stored as integer kopecks (1 ₽ = 100) so that
 * totals always reconcile exactly; the UI formats them as rubles.
 */
export type Kop = number

export type StageId = 1 | 2 | 3
export type StoreKind = 'kiosk' | 'shop'
export type Weather = 'hot' | 'normal' | 'rain'

export interface Product {
  id: string
  name: string
  emoji: string
  category: string
  /** supplier price per unit */
  buyPrice: Kop
  /** recommended retail price; demand is calibrated at this price */
  refPrice: Kop
  /** units per day at a store with trafficScale = 1, at refPrice, normal weather, weekday */
  baseDemand: number
  /** price elasticity: demand × (refPrice / price) ^ elasticity */
  elasticity: number
  /** supplier sells in packs of this size */
  packSize: number
  /** stage at which the product becomes available */
  stage: StageId
  /** known weather multipliers (missing = 1) */
  weather: Partial<Record<Weather, number>>
  /** hidden slow trend, not known to the forecaster */
  trend?: { perDay: number; min: number; max: number }
}

export interface District {
  id: string
  name: string
  description: string
  /** known demand tendencies of the district, used in the supplier's estimate */
  profile: Partial<Record<string, number>>
  trafficScale: number
  rentPerDay: Kop
  salaryPerDay: Kop
  openCost: Kop
  capacity: number
}

export interface StockItem {
  qty: number
  /** total purchase cost of the units on hand (moving-average costing) */
  cost: Kop
}

export interface Store {
  id: string
  name: string
  kind: StoreKind
  districtId: string
  openedAt: number
  /** time of the last format change (kiosk → shop); that day is skipped by the forecaster */
  formatChangedAt: number
  rentPerDay: Kop
  salaryPerDay: Kop
  capacity: number
  trafficScale: number
  deliveryFee: Kop
  leadMinutes: number
  prices: Record<string, Kop>
  stock: Record<string, StockItem>
  /** hidden local taste multiplier per product — the thing adaptation has to learn */
  taste: Record<string, number>
  autoAccept: boolean
}

export type Source = 'player' | 'auto' | 'customer' | 'system'

export interface DeliveryLine {
  productId: string
  qty: number
  unitCost: Kop
}

export type DeliveryStatus = 'in_transit' | 'arrived' | 'accepted' | 'partial' | 'returned'

export interface Delivery {
  id: number
  storeId: string
  lines: DeliveryLine[]
  fee: Kop
  orderedAt: number
  arrivesAt: number
  status: DeliveryStatus
  source: Source
  ruleId?: string
  opId?: number
  note: string
}

export type OpType =
  | 'initial'
  | 'sale'
  | 'purchase'
  | 'expense'
  | 'withdrawal'
  | 'owner_deposit'
  | 'capex'
  | 'price_change'

export type OpKind = 'rent' | 'salary' | 'upgrade' | 'open_store'

export interface OpLine {
  productId: string
  /** signed stock change: + for purchase, − for sale */
  qty: number
  /** sale price or purchase cost per unit */
  unitPrice: Kop
  /** |qty| × unitPrice */
  amount: Kop
  /** cost of goods sold (sales only) */
  cogs?: Kop
  stockBefore: number
  stockAfter: number
}

export interface Operation {
  id: number
  t: number
  day: number
  storeId: string | null
  type: OpType
  source: Source
  kind?: OpKind
  ruleId?: string
  deliveryId?: number
  lines: OpLine[]
  /** delivery fee included in a purchase */
  fee?: Kop
  priceChange?: { productId: string; from: Kop; to: Kop }
  /** change of the business cash */
  cashDelta: Kop
  /** change of the owner's personal money */
  walletDelta: Kop
  cashAfter: Kop
  walletAfter: Kop
  note: string
}

export interface ProductDayStats {
  /** units bought by regular customers */
  sold: number
  /** units customers wanted but the store did not have */
  lost: number
  /** units sold manually at the till (one-off, not used as regular demand) */
  manual: number
  /** Σ price factor over customer arrivals, to average the price effect over the day */
  priceFSum: number
  priceFN: number
}

export interface StoreDayStats {
  customers: number
  lostCustomers: number
  revenue: Kop
  cogs: Kop
  units: number
  products: Record<string, ProductDayStats>
}

export interface DayMeta {
  weather: Weather
}

export interface ForecastHistoryItem {
  day: number
  sold: number
  lost: number
  /** known multiplier of the day: weekday × weather × price */
  factor: number
  /** demand / factor — comparable across days */
  normalized: number
  before: number
  after: number
  skipped?: string
}

export interface ForecastEntry {
  /** supplier's estimate at the start (units/day at factor 1) */
  initial: number
  /** learned baseline demand (units/day at factor 1) */
  base: number
  /** mean absolute deviation of the normalized demand */
  mad: number
  n: number
  history: ForecastHistoryItem[]
}

export interface AdaptParams {
  /** smoothing factor: share of the newest day in the estimate */
  alpha: number
  /** reorder point = forecast × safetyDays + safetyMad × deviation */
  safetyDays: number
  safetyMad: number
  /** order up to forecast × coverDays */
  coverDays: number
}

export interface AdaptLogItem {
  day: number
  storeId: string
  productId: string
  before: number
  after: number
  demand: number
  factor: number
}

export interface AdaptationState {
  params: AdaptParams
  byStore: Record<string, Record<string, ForecastEntry>>
  log: AdaptLogItem[]
  resets: number[]
}

export type RuleMode = 'fixed' | 'adaptive'

export interface Rule {
  id: string
  name: string
  enabled: boolean
  /** store id or 'all' */
  storeId: string
  /** product ids or 'all' */
  productIds: 'all' | string[]
  mode: RuleMode
  reorderPoint: number
  orderUpTo: number
  createdAt: number
  fired: number
}

export type EventKind =
  | 'sale'
  | 'lost'
  | 'delivery'
  | 'auto'
  | 'auto_skip'
  | 'stage'
  | 'day'
  | 'warn'
  | 'info'
  | 'money'
  | 'adapt'

export interface GameEvent {
  id: number
  t: number
  kind: EventKind
  storeId?: string
  text: string
  opId?: number
  ruleId?: string
}

export interface PlannedCustomer {
  t: number
  storeId: string
}

export interface DaySummary {
  day: number
  revenue: Kop
  cogs: Kop
  expenses: Kop
  profit: Kop
  customers: number
  lostCustomers: number
  lostUnits: number
  adaptChanges: number
  autoOrders: number
  cashEnd: Kop
}

export type QuestId =
  | 'accept'
  | 'sale'
  | 'order'
  | 'price'
  | 'rule'
  | 'fastforward'
  | 'reconcile'
  | 'withdraw'
  | 'upgrade'
  | 'chain'

export interface CustomerVisual {
  kind: 'customer'
  storeId: string
  items: { emoji: string; ok: boolean }[]
  amount: Kop
}

export interface TruckVisual {
  kind: 'truck'
  storeId: string
}

export type Visual = CustomerVisual | TruckVisual

export interface GameState {
  version: 1
  seed: number
  rng: number
  t: number
  phase: 'open' | 'closed'
  stage: StageId
  cash: Kop
  wallet: Kop
  stores: Store[]
  deliveries: Delivery[]
  ops: Operation[]
  nextOpId: number
  nextDeliveryId: number
  nextEventId: number
  nextRuleId: number
  daily: Record<number, Record<string, StoreDayStats>>
  days: Record<number, DayMeta>
  adaptation: AdaptationState
  rules: Rule[]
  events: GameEvent[]
  autoLog: GameEvent[]
  plan: PlannedCustomer[]
  planIdx: number
  quests: Partial<Record<QuestId, boolean>>
  debtDays: number
  gameOver: boolean
  goalReached: boolean
  lastSummary: DaySummary | null
  /** throttle for "automation could not order" messages */
  autoSkipKeys: string[]
  /** transient, not saved: visual effects for the scene */
  visuals?: Visual[]
  /** transient, not saved: fast-forward mode suppresses per-customer feed noise */
  fast?: boolean
}

export type Result<T = undefined> =
  | { ok: true; value: T }
  | { ok: false; error: string; hint?: string; maxQty?: number }
