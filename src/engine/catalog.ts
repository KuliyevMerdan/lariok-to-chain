import type { AdaptParams, District, Kop, Product, StageId, Weather } from './types'

export const rub = (r: number): Kop => Math.round(r * 100)

export const PRODUCTS: Product[] = [
  // ── Stage 1: kiosk ───────────────────────────────────────────────
  { id: 'water', name: 'Вода 0,5 л', emoji: '💧', category: 'Напитки', buyPrice: rub(22), refPrice: rub(40), baseDemand: 14, elasticity: 1.6, packSize: 12, stage: 1, weather: { hot: 1.5, rain: 0.8 } },
  { id: 'soda', name: 'Газировка', emoji: '🥤', category: 'Напитки', buyPrice: rub(38), refPrice: rub(65), baseDemand: 10, elasticity: 1.4, packSize: 12, stage: 1, weather: { hot: 1.4, rain: 0.8 } },
  { id: 'chips', name: 'Чипсы', emoji: '🥔', category: 'Снеки', buyPrice: rub(55), refPrice: rub(95), baseDemand: 8, elasticity: 1.3, packSize: 10, stage: 1, weather: { rain: 0.9 }, trend: { perDay: -0.01, min: 0.7, max: 1 } },
  { id: 'choco', name: 'Шоколад', emoji: '🍫', category: 'Снеки', buyPrice: rub(45), refPrice: rub(80), baseDemand: 9, elasticity: 1.2, packSize: 20, stage: 1, weather: { hot: 0.8 } },
  { id: 'gum', name: 'Жвачка', emoji: '🍬', category: 'Снеки', buyPrice: rub(20), refPrice: rub(39), baseDemand: 7, elasticity: 1.0, packSize: 20, stage: 1, weather: {} },
  { id: 'icecream', name: 'Мороженое', emoji: '🍦', category: 'Холодное', buyPrice: rub(40), refPrice: rub(75), baseDemand: 10, elasticity: 1.5, packSize: 10, stage: 1, weather: { hot: 1.8, rain: 0.4 } },
  // ── Stage 2: shop ────────────────────────────────────────────────
  { id: 'bread', name: 'Хлеб', emoji: '🍞', category: 'Продукты', buyPrice: rub(30), refPrice: rub(50), baseDemand: 14, elasticity: 0.8, packSize: 10, stage: 2, weather: {} },
  { id: 'milk', name: 'Молоко 1 л', emoji: '🥛', category: 'Продукты', buyPrice: rub(60), refPrice: rub(95), baseDemand: 10, elasticity: 0.9, packSize: 12, stage: 2, weather: {} },
  { id: 'coffee', name: 'Кофе с собой', emoji: '☕', category: 'Напитки', buyPrice: rub(35), refPrice: rub(120), baseDemand: 11, elasticity: 1.1, packSize: 50, stage: 2, weather: { hot: 0.8, rain: 1.35 } },
  { id: 'sandwich', name: 'Сэндвич', emoji: '🥪', category: 'Готовая еда', buyPrice: rub(90), refPrice: rub(160), baseDemand: 6, elasticity: 1.2, packSize: 8, stage: 2, weather: {} },
  { id: 'eggs', name: 'Яйца, 10 шт', emoji: '🥚', category: 'Продукты', buyPrice: rub(90), refPrice: rub(135), baseDemand: 5, elasticity: 0.7, packSize: 10, stage: 2, weather: {} },
  { id: 'energy', name: 'Энергетик', emoji: '⚡', category: 'Напитки', buyPrice: rub(70), refPrice: rub(125), baseDemand: 5, elasticity: 1.3, packSize: 12, stage: 2, weather: { hot: 1.2 }, trend: { perDay: 0.02, min: 1, max: 1.8 } },
  { id: 'cheese', name: 'Сыр 200 г', emoji: '🧀', category: 'Продукты', buyPrice: rub(180), refPrice: rub(290), baseDemand: 3, elasticity: 1.0, packSize: 6, stage: 2, weather: {} },
  { id: 'apples', name: 'Яблоки 1 кг', emoji: '🍎', category: 'Продукты', buyPrice: rub(85), refPrice: rub(140), baseDemand: 5, elasticity: 1.0, packSize: 10, stage: 2, weather: { rain: 0.9 } },
]

export const PRODUCT_BY_ID: Record<string, Product> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]))

export const CATEGORIES = Array.from(new Set(PRODUCTS.map((p) => p.category)))

/** The starting district. New stores open in the other three (stage 3). */
export const DISTRICTS: District[] = [
  {
    id: 'stop',
    name: 'Остановка у парка',
    description: 'Ваш первый ларёк. Люди ждут автобус и идут в парк.',
    profile: {},
    trafficScale: 1.4,
    rentPerDay: rub(300),
    salaryPerDay: 0,
    openCost: 0,
    capacity: 240,
  },
  {
    id: 'sleep',
    name: 'Спальный район',
    description: 'Берут хлеб, молоко, яйца. Кофе — редко.',
    profile: { bread: 1.5, milk: 1.5, eggs: 1.6, cheese: 1.3, apples: 1.3, coffee: 0.6, energy: 0.7, icecream: 0.8 },
    trafficScale: 2.0,
    rentPerDay: rub(1400),
    salaryPerDay: rub(1500),
    openCost: rub(50000),
    capacity: 1200,
  },
  {
    id: 'station',
    name: 'У вокзала',
    description: 'Большой поток: вода, газировка, снеки в дорогу.',
    profile: { water: 1.7, soda: 1.5, chips: 1.5, sandwich: 1.4, gum: 1.4, cheese: 0.4, eggs: 0.3, milk: 0.6 },
    trafficScale: 2.6,
    rentPerDay: rub(2200),
    salaryPerDay: rub(1700),
    openCost: rub(65000),
    capacity: 1200,
  },
  {
    id: 'center',
    name: 'Деловой центр',
    description: 'Офисы: кофе, сэндвичи, энергетики. Дорогая аренда.',
    profile: { coffee: 1.8, sandwich: 1.6, energy: 1.4, bread: 0.6, eggs: 0.5, milk: 0.6, cheese: 0.8 },
    trafficScale: 2.3,
    rentPerDay: rub(2800),
    salaryPerDay: rub(1800),
    openCost: rub(80000),
    capacity: 1000,
  },
]

export const DISTRICT_BY_ID: Record<string, District> = Object.fromEntries(DISTRICTS.map((d) => [d.id, d]))

export const KIOSK = { leadMinutes: 120, deliveryFee: rub(150) }

/** automation does not place budget-limited orders smaller than this many delivery fees */
export const MIN_ORDER_FEES = 5

export const SHOP_FORMAT = {
  capacity: 1200,
  trafficScale: 2.0,
  rentPerDay: rub(1200),
  salaryPerDay: rub(1500),
  deliveryFee: rub(300),
  leadMinutes: 120,
}

export const START_CASH = rub(12000)

/** Kiosk → shop */
export const UPGRADE = { cost: rub(15000), workingCapital: rub(10000), minDaysWorked: 3, minRevenue: rub(25000) }
/** Shop → chain (opening the second store) */
export const CHAIN = { minRevenue: rub(150000), maxStores: 4, workingCapital: rub(20000) }
/** Final goal shown to the player */
export const GOAL = { stores: 4, wallet: rub(300000) }

export const STAGES: Record<StageId, { name: string; short: string; unlocks: string[] }> = {
  1: {
    name: 'Ларёк',
    short: 'Ларёк',
    unlocks: ['6 товаров, склад на 240 шт', 'Вы сами принимаете поставки и ставите цены', 'Правила автозаказа'],
  },
  2: {
    name: 'Магазин',
    short: 'Магазин',
    unlocks: ['+8 товаров: хлеб, молоко, кофе, сэндвичи…', 'Склад на 1 200 шт и больше покупателей', 'Кассир: продажи без вашего участия (зарплата 1 500 ₽/день)'],
  },
  3: {
    name: 'Торговая сеть',
    short: 'Сеть',
    unlocks: ['Новые точки в трёх районах со своим спросом', 'Правила автоматизации на всю сеть', 'Сравнение магазинов в отчётах'],
  },
}

export const WEATHER_INFO: Record<Weather, { name: string; emoji: string; hint: string }> = {
  hot: { name: 'Жара', emoji: '☀️', hint: 'Вода, газировка и мороженое уходят быстрее' },
  normal: { name: 'Облачно', emoji: '⛅', hint: 'Обычный день' },
  rain: { name: 'Дождь', emoji: '🌧️', hint: 'Меньше прохожих, но больше кофе' },
}

/** Weekday factor, Monday first */
export const DOW_FACTOR = [1.0, 0.95, 0.95, 1.0, 1.1, 1.25, 1.15]

/** Hourly customer flow weights from 8:00 to 21:00 */
export const HOUR_WEIGHTS = [0.8, 1.0, 0.8, 0.9, 1.3, 1.3, 0.9, 0.8, 0.9, 1.2, 1.4, 1.2, 0.8, 0.5]

export const DEFAULT_ADAPT_PARAMS: AdaptParams = {
  alpha: 0.3,
  safetyDays: 0.6,
  safetyMad: 1.0,
  coverDays: 2,
}

/**
 * Hidden local tastes of the first kiosk. Fixed (not random) so a reviewer can
 * verify that the forecaster learns them: e.g. the park next door makes ice cream
 * sell ~1.6× more than the supplier expects, and gum ~0.6×.
 */
export const FIRST_KIOSK_TASTE: Record<string, number> = {
  water: 1.0,
  soda: 1.15,
  chips: 0.8,
  choco: 1.0,
  gum: 0.6,
  icecream: 1.6,
}

/** First delivery waiting at the kiosk on day 1 */
export const FIRST_DELIVERY: Record<string, number> = {
  water: 24,
  soda: 24,
  chips: 20,
  choco: 20,
  gum: 20,
  icecream: 20,
}
