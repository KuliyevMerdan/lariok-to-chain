import { Minus, PackagePlus, Plus, Search, ShoppingBag, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CATEGORIES } from '../../engine/catalog'
import { listedProducts, priceFactor } from '../../engine/demand'
import { onOrderUnits, placeOrder, quoteOrder, sellManual, setPrice, stockUnits } from '../../engine/engine'
import { forecastToday } from '../../engine/forecast'
import { fmtMoney, fmtNum } from '../../engine/money'
import { productWindow } from '../../engine/reports'
import { dayOf } from '../../engine/time'
import type { Product, Store } from '../../engine/types'
import { useGame } from '../../state/gameStore'
import { Alert, Badge, Button, Card, cx, Empty, inputCls, Money, Segmented, Toggle } from '../kit'

const parseRub = (v: string) => Math.round(Number(v.replace(',', '.').replace(/\s/g, '')) * 100)

export function ProductsTab({ store }: { store: Store }) {
  const g = useGame()
  const s = g.state
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const [lowOnly, setLowOnly] = useState(false)
  const [cart, setCart] = useState<Record<string, number>>({})
  const [orderMsg, setOrderMsg] = useState<{ tone: 'bad' | 'ok'; title: string; hint?: string } | null>(null)
  const [sellFor, setSellFor] = useState<string | null>(null)

  useEffect(() => {
    setCart({})
    setOrderMsg(null)
    setSellFor(null)
  }, [store.id])

  const day = dayOf(s.t)
  const all = listedProducts(s)
  const rows = all
    .map((p) => {
      const item = store.stock[p.id] ?? { qty: 0, cost: 0 }
      const price = store.prices[p.id] ?? p.refPrice
      const forecast = forecastToday(s, store, p.id)
      const w7 = productWindow(s, store.id, p.id, day, 7)
      const today = s.daily[day]?.[store.id]?.products[p.id]
      return {
        p,
        qty: item.qty,
        avgCost: item.qty ? item.cost / item.qty : p.buyPrice,
        onOrder: onOrderUnits(s, store.id, p.id),
        price,
        forecast,
        cover: forecast > 0 ? item.qty / forecast : Infinity,
        soldToday: (today?.sold ?? 0) + (today?.manual ?? 0),
        sold7: w7.sold + w7.manual,
        lost7: w7.lost,
        pf: priceFactor(p, price),
      }
    })
    .filter((r) => (cat === 'all' || r.p.category === cat) && (!q || r.p.name.toLowerCase().includes(q.toLowerCase())) && (!lowOnly || r.cover < 1))

  const lines = Object.entries(cart)
    .filter(([, n]) => n > 0)
    .map(([productId, qty]) => ({ productId, qty }))
  const quote = quoteOrder(s, store.id, lines)
  const fixedToday = s.phase === 'open' ? s.stores.reduce((a, x) => a + x.rentPerDay + x.salaryPerDay, 0) : 0
  const used = stockUnits(store)
  const onOrderAll = onOrderUnits(s, store.id)

  const setQty = (pid: string, qty: number) => setCart((c) => ({ ...c, [pid]: Math.max(0, qty) }))

  const suggest = () => {
    const next: Record<string, number> = {}
    const cover = s.adaptation.params.coverDays
    for (const p of all) {
      const pos = (store.stock[p.id]?.qty ?? 0) + onOrderUnits(s, store.id, p.id)
      const need = Math.ceil(forecastToday(s, store, p.id) * cover) - pos
      if (need > 0) next[p.id] = Math.ceil(need / p.packSize) * p.packSize
    }
    setCart(next)
    setOrderMsg(null)
  }

  const submit = () => {
    const res = g.act((st) => placeOrder(st, store.id, lines))
    if (res.ok) {
      setCart({})
      setOrderMsg({ tone: 'ok', title: `Заказ №${res.value.id} оформлен: ${quote.units} шт на ${fmtMoney(quote.total)}`, hint: 'Машина приедет через 2 игровых часа (после 20:00 — утром). Деньги спишутся при приёмке.' })
    } else setOrderMsg({ tone: 'bad', title: res.error, hint: res.hint })
  }

  const overRoom = quote.units > quote.roomLeft
  const overCash = quote.total > quote.free

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="Склад и цены"
        icon={<ShoppingBag size={17} className="text-tomato" />}
        subtitle="Остатки, прогноз спроса и цены по каждому товару. Заказ у поставщика собирается внизу и приезжает одной машиной."
      >
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <CapacityBar used={used} onOrder={onOrderAll} cart={quote.units} capacity={store.capacity} />
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-faint" />
            <input className={cx(inputCls, 'w-48 pl-8')} placeholder="Поиск товара" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Поиск товара" />
          </div>
          <Segmented
            size="sm"
            value={cat}
            onChange={setCat}
            options={[{ value: 'all', label: 'Все' }, ...CATEGORIES.filter((c) => all.some((p) => p.category === c)).map((c) => ({ value: c, label: c }))]}
          />
          <Toggle checked={lowOnly} onChange={setLowOnly} label="Хватит меньше чем на день" />
        </div>

        {rows.length === 0 ? (
          <Empty title="Ничего не найдено" hint="Измените поиск или фильтры." />
        ) : (
          <div className="-mx-4 overflow-x-auto scrollbar-thin">
            <table className="w-full min-w-[900px] text-[13px]">
              <thead>
                <tr className="border-y border-line bg-paper/70 text-left text-[11px] font-semibold tracking-wide text-muted uppercase">
                  <th className="py-2 pr-2 pl-4">Товар</th>
                  <th className="px-2 text-right">Остаток</th>
                  <th className="px-2 text-right" title="Заказано, ещё не принято">
                    В пути
                  </th>
                  <th className="px-2 text-right" title="Прогноз адаптивной модели на сегодня">
                    Прогноз
                  </th>
                  <th className="px-2 text-right">Продано сег. / 7 дн</th>
                  <th className="px-2 text-right" title="Покупатели хотели, но товара не было">
                    Упущено 7 дн
                  </th>
                  <th className="px-2">Закупка → цена</th>
                  <th className="px-2">В заказ</th>
                  <th className="pr-4 pl-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <ProductRow
                    key={r.p.id}
                    r={r}
                    inCart={cart[r.p.id] ?? 0}
                    onQty={(n) => setQty(r.p.id, n)}
                    selling={sellFor === r.p.id}
                    onSellToggle={() => setSellFor(sellFor === r.p.id ? null : r.p.id)}
                    store={store}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className={cx('card z-20 flex flex-col gap-2 border-line-strong px-4 py-3', lines.length > 0 && 'sticky bottom-3 shadow-lg')}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2 font-extrabold">
            <PackagePlus size={17} className="text-tomato" /> Заказ поставщику
          </div>
          <div className="num text-[13px] text-muted">
            {lines.length} поз. · {quote.units} шт · товар <Money k={quote.goods} /> + доставка <Money k={quote.fee} /> ={' '}
            <Money k={quote.total} className="font-bold text-ink" /> · свободно <Money k={quote.free} className={overCash ? 'font-bold text-bad' : ''} />
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" icon={<Sparkles size={14} className="text-adapt" />} onClick={suggest} title={`Дозаказать до ${s.adaptation.params.coverDays} дней запаса по прогнозу спроса`}>
              Подставить по прогнозу
            </Button>
            <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} disabled={!lines.length} onClick={() => setCart({})}>
              Очистить
            </Button>
            <Button size="sm" variant="primary" disabled={!lines.length || s.gameOver} onClick={submit}>
              Заказать
            </Button>
          </div>
        </div>
        {lines.length > 0 && overRoom && <Alert tone="warn" title={`Не поместится: на складе свободно ${Math.max(0, quote.roomLeft)} шт с учётом поставок в пути`} />}
        {lines.length > 0 && !overRoom && overCash && (
          <Alert tone="warn" title={`Не хватает ${fmtMoney(quote.total - quote.free)} свободных денег`} hint="Деньги, отложенные на поставки в пути, тратить нельзя. Уменьшите заказ или дождитесь выручки." />
        )}
        {lines.length > 0 && !overCash && !overRoom && quote.total > quote.free - fixedToday && fixedToday > 0 && (
          <Alert tone="warn" title={`После заказа может не хватить на вечернюю аренду и зарплату (${fmtMoney(fixedToday)})`} hint="Если касса уйдёт в минус, недостачу доложат из ваших личных денег." />
        )}
        {orderMsg && <Alert tone={orderMsg.tone} title={orderMsg.title} hint={orderMsg.hint} onClose={() => setOrderMsg(null)} />}
      </div>
    </div>
  )
}

function CapacityBar({ used, onOrder, cart, capacity }: { used: number; onOrder: number; cart: number; capacity: number }) {
  const pct = (n: number) => `${Math.min(100, (n / capacity) * 100)}%`
  return (
    <div className="flex min-w-[260px] flex-1 flex-col gap-1">
      <div className="flex justify-between text-[12px] text-muted">
        <span>
          Склад: <b className="num text-ink">{used}</b> на полках + <b className="num text-auto">{onOrder}</b> в пути
          {cart > 0 && (
            <>
              {' '}
              + <b className="num text-tomato">{cart}</b> в заказе
            </>
          )}
        </span>
        <span className="num">вместимость {capacity} шт</span>
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-paper ring-1 ring-line">
        <div className="bg-mint" style={{ width: pct(used) }} />
        <div className="bg-auto/70" style={{ width: pct(onOrder) }} />
        <div className="bg-tomato/70" style={{ width: pct(cart) }} />
      </div>
    </div>
  )
}

interface Row {
  p: Product
  qty: number
  avgCost: number
  onOrder: number
  price: number
  forecast: number
  cover: number
  soldToday: number
  sold7: number
  lost7: number
  pf: number
}

function ProductRow({ r, inCart, onQty, selling, onSellToggle, store }: { r: Row; inCart: number; onQty: (n: number) => void; selling: boolean; onSellToggle: () => void; store: Store }) {
  const coverTone = r.qty === 0 ? 'text-bad' : r.cover < 0.4 ? 'text-bad' : r.cover < 1 ? 'text-[#b07514]' : 'text-mint'
  return (
    <>
      <tr className="border-b border-line/70 align-middle hover:bg-paper/50">
        <td className="py-2 pr-2 pl-4">
          <div className="flex items-center gap-2">
            <span className="text-xl">{r.p.emoji}</span>
            <div>
              <div className="font-semibold">{r.p.name}</div>
              <div className="text-[11px] text-faint">
                {r.p.category} · упаковка {r.p.packSize} шт
              </div>
            </div>
          </div>
        </td>
        <td className="num px-2 text-right">
          <div className="text-[15px] font-bold">{r.qty}</div>
          <div className={cx('text-[11px] font-semibold', coverTone)}>{r.qty === 0 ? 'нет в наличии' : Number.isFinite(r.cover) ? `хватит на ${fmtNum(r.cover, 1)} дн` : '—'}</div>
        </td>
        <td className="num px-2 text-right text-auto">{r.onOrder || '—'}</td>
        <td className="num px-2 text-right">
          <span className="font-semibold text-adapt">{fmtNum(r.forecast, 1)}</span>
          <span className="text-[11px] text-faint"> /день</span>
        </td>
        <td className="num px-2 text-right">
          {r.soldToday} / {r.sold7}
        </td>
        <td className={cx('num px-2 text-right', r.lost7 > 0 ? 'font-semibold text-bad' : 'text-faint')}>{r.lost7 || '—'}</td>
        <td className="px-2">
          <PriceEditor store={store} p={r.p} price={r.price} avgCost={r.avgCost} pf={r.pf} />
        </td>
        <td className="px-2">
          <div className="flex items-center gap-1">
            <button type="button" aria-label={`Меньше ${r.p.name}`} className="flex h-7 w-7 items-center justify-center rounded-lg border border-line text-muted hover:bg-paper disabled:opacity-40" disabled={inCart <= 0} onClick={() => onQty(inCart - r.p.packSize)}>
              <Minus size={13} />
            </button>
            <span className={cx('num w-10 text-center font-bold', inCart > 0 ? 'text-tomato' : 'text-faint')}>{inCart}</span>
            <button type="button" aria-label={`Больше ${r.p.name}`} className="flex h-7 w-7 items-center justify-center rounded-lg border border-line text-muted hover:bg-paper" onClick={() => onQty(inCart + r.p.packSize)}>
              <Plus size={13} />
            </button>
          </div>
        </td>
        <td className="pr-4 pl-2 text-right">
          <Button size="sm" variant={selling ? 'secondary' : 'ghost'} onClick={onSellToggle} title="Продать на кассе вручную">
            Продать
          </Button>
        </td>
      </tr>
      {selling && (
        <tr className="border-b border-line bg-paper/60">
          <td colSpan={9} className="px-4 py-2.5">
            <ManualSale store={store} p={r.p} stock={r.qty} price={r.price} onDone={onSellToggle} />
          </td>
        </tr>
      )}
    </>
  )
}

function PriceEditor({ store, p, price, avgCost, pf }: { store: Store; p: Product; price: number; avgCost: number; pf: number }) {
  const g = useGame()
  const [val, setVal] = useState(String(price / 100))
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => setVal(String(price / 100)), [price])
  const commit = () => {
    const k = parseRub(val)
    if (!Number.isFinite(k)) {
      setErr('Введите число')
      return
    }
    const res = g.act((s) => setPrice(s, store.id, p.id, k))
    if (!res.ok) {
      setErr(res.error)
      setVal(String(price / 100))
    } else setErr(null)
  }
  const margin = price > 0 ? (price - avgCost) / price : 0
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-1.5">
        <span className="num text-[12px] text-faint">{fmtMoney(p.buyPrice)} →</span>
        <input
          className={cx(inputCls, 'num h-7 w-[72px] px-1.5 text-right font-semibold')}
          value={val}
          inputMode="decimal"
          aria-label={`Цена ${p.name}, ₽`}
          onChange={(e) => setVal(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <span className="text-[12px] text-faint">₽</span>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Badge tone={margin < 0 ? 'bad' : margin < 0.2 ? 'warn' : 'neutral'} title="Наценка от средней себестоимости остатка">
          маржа {Math.round(margin * 100)}%
        </Badge>
        <Badge tone={pf < 0.85 ? 'bad' : pf > 1.15 ? 'ok' : 'neutral'} title={`Рекомендованная цена ${fmtMoney(p.refPrice)}. Чем дороже, тем меньше покупают.`}>
          спрос ×{fmtNum(pf, 2)}
        </Badge>
      </div>
      {err && <div className="text-[11px] font-semibold text-bad">{err}</div>}
    </div>
  )
}

function ManualSale({ store, p, stock, price, onDone }: { store: Store; p: Product; stock: number; price: number; onDone: () => void }) {
  const g = useGame()
  const [qty, setQty] = useState('1')
  const [msg, setMsg] = useState<{ title: string; hint?: string } | null>(null)
  const sell = () => {
    const n = Number(qty)
    const res = g.act((s) => sellManual(s, store.id, p.id, n))
    if (res.ok) {
      g.toast(`Продано ${p.emoji}×${n}: ${fmtMoney(res.value.cashDelta, { sign: true })}. Остаток ${res.value.lines[0].stockAfter} шт`, 'ok')
      onDone()
    } else setMsg({ title: res.error, hint: res.hint })
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px]">
      <span className="font-semibold">
        Продажа на кассе: {p.emoji} {p.name}
      </span>
      <span className="text-muted">
        на складе <b className="num text-ink">{stock}</b> шт по {fmtMoney(price)}
      </span>
      <input className={cx(inputCls, 'num h-8 w-20 text-right')} type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} aria-label="Количество" />
      <span className="text-muted">шт = {fmtMoney((Number(qty) || 0) * price)}</span>
      <Button size="sm" variant="mint" onClick={sell}>
        Продать
      </Button>
      <span className="text-[12px] text-faint">Разовая продажа не учитывается в прогнозе спроса.</span>
      {msg && (
        <div className="w-full">
          <Alert title={msg.title} hint={msg.hint} onClose={() => setMsg(null)} />
        </div>
      )}
    </div>
  )
}

