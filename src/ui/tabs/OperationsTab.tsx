import { ArrowDownRight, ArrowUpRight, ScrollText, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { PRODUCT_BY_ID } from '../../engine/catalog'
import { fmtMoney, fmtNum } from '../../engine/money'
import { stamp } from '../../engine/time'
import type { Operation, OpType, Source } from '../../engine/types'
import { useGame } from '../../state/gameStore'
import { Badge, Button, Card, cx, Empty, inputCls, Modal, Money } from '../kit'
import { OP_LABEL, OP_TONE, opLabel, SOURCE_LABEL } from '../labels'

const ROW = 46
const VIEW_H = 520

interface Filters {
  q: string
  type: OpType | 'all'
  storeId: string
  source: Source | 'all'
  productId: string
  fromDay: string
  toDay: string
}

const EMPTY: Filters = { q: '', type: 'all', storeId: 'all', source: 'all', productId: 'all', fromDay: '', toDay: '' }

const selectCls = cx(inputCls, 'min-w-0 flex-[1_1_150px] pr-7')

export function OperationsTab({ focusOpId, onFocusDone }: { focusOpId: number | null; onFocusDone: () => void }) {
  const g = useGame()
  const s = g.state
  const [f, setF] = useState<Filters>(EMPTY)
  const [newestFirst, setNewestFirst] = useState(true)
  const [scroll, setScroll] = useState(0)
  const [open, setOpen] = useState<Operation | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (focusOpId == null) return
    const op = s.ops.find((o) => o.id === focusOpId)
    if (op) setOpen(op)
    onFocusDone()
  }, [focusOpId, onFocusDone, s.ops])

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => {
    setF((x) => ({ ...x, [k]: v }))
    setScroll(0)
    if (boxRef.current) boxRef.current.scrollTop = 0
  }

  const len = s.ops.length
  const filtered = useMemo(() => {
    const q = f.q.trim().toLowerCase()
    const from = f.fromDay === '' ? -Infinity : Number(f.fromDay)
    const to = f.toDay === '' ? Infinity : Number(f.toDay)
    const out: Operation[] = []
    for (const op of s.ops) {
      if (op.day < from || op.day > to) continue
      if (f.type !== 'all' && op.type !== f.type) continue
      if (f.source !== 'all' && op.source !== f.source) continue
      if (f.storeId !== 'all' && (f.storeId === 'none' ? op.storeId !== null : op.storeId !== f.storeId)) continue
      if (f.productId !== 'all' && !op.lines.some((l) => l.productId === f.productId) && op.priceChange?.productId !== f.productId) continue
      if (q) {
        const hay = `#${op.id} ${op.note} ${opLabel(op)} ${op.lines.map((l) => PRODUCT_BY_ID[l.productId]?.name).join(' ')}`.toLowerCase()
        if (!hay.includes(q)) continue
      }
      out.push(op)
    }
    return out
    // s.ops is appended in place: its length is the change signal
  }, [len, f])

  const totals = useMemo(() => {
    let cash = 0
    let wallet = 0
    let unitsIn = 0
    let unitsOut = 0
    let revenue = 0
    for (const op of filtered) {
      cash += op.cashDelta
      wallet += op.walletDelta
      if (op.type === 'sale') revenue += op.cashDelta
      for (const l of op.lines) {
        if (l.qty > 0) unitsIn += l.qty
        else unitsOut -= l.qty
      }
    }
    return { cash, wallet, unitsIn, unitsOut, revenue }
  }, [filtered])

  const n = filtered.length
  const first = Math.max(0, Math.floor(scroll / ROW) - 6)
  const last = Math.min(n, Math.ceil((scroll + VIEW_H) / ROW) + 6)
  const at = (i: number) => (newestFirst ? filtered[n - 1 - i] : filtered[i])
  const active = JSON.stringify(f) !== JSON.stringify(EMPTY)
  const days = len ? s.ops[len - 1].day : 0

  return (
    <Card
      title="Журнал операций"
      icon={<ScrollText size={17} className="text-tomato" />}
      subtitle="Каждая продажа, поставка, расход и движение денег владельца. Остатки и касса — это сумма этих записей."
      actions={
        <div className="text-right text-[12px] text-muted">
          всего <b className="num text-ink">{fmtNum(len)}</b> операций за {days} дн
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-[2_1_220px]">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-faint" />
          <input className={cx(inputCls, 'w-full pl-8')} placeholder="Поиск: №, товар, примечание" value={f.q} onChange={(e) => set('q', e.target.value)} aria-label="Поиск по операциям" />
        </div>
        <select className={selectCls} value={f.type} onChange={(e) => set('type', e.target.value as Filters['type'])} aria-label="Тип операции">
          <option value="all">Все типы</option>
          {(Object.keys(OP_LABEL) as OpType[]).map((t) => (
            <option key={t} value={t}>
              {OP_LABEL[t]}
            </option>
          ))}
        </select>
        <select className={selectCls} value={f.storeId} onChange={(e) => set('storeId', e.target.value)} aria-label="Магазин">
          <option value="all">Все точки</option>
          {s.stores.map((st) => (
            <option key={st.id} value={st.id}>
              {st.name}
            </option>
          ))}
          <option value="none">Без точки (деньги владельца)</option>
        </select>
        <select className={selectCls} value={f.source} onChange={(e) => set('source', e.target.value as Filters['source'])} aria-label="Кто выполнил">
          <option value="all">Кто угодно</option>
          {(Object.keys(SOURCE_LABEL) as Source[]).map((x) => (
            <option key={x} value={x}>
              {SOURCE_LABEL[x]}
            </option>
          ))}
        </select>
        <select className={selectCls} value={f.productId} onChange={(e) => set('productId', e.target.value)} aria-label="Товар">
          <option value="all">Любой товар</option>
          {Object.values(PRODUCT_BY_ID)
            .filter((p) => p.stage <= Math.min(2, s.stage))
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.emoji} {p.name}
              </option>
            ))}
        </select>
        <div className="flex flex-none items-center gap-1">
          <input className={cx(inputCls, 'num w-16')} placeholder="с дня" inputMode="numeric" value={f.fromDay} onChange={(e) => set('fromDay', e.target.value.replace(/\D/g, ''))} aria-label="С дня" />
          <span className="text-faint">–</span>
          <input className={cx(inputCls, 'num w-16')} placeholder="по" inputMode="numeric" value={f.toDay} onChange={(e) => set('toDay', e.target.value.replace(/\D/g, ''))} aria-label="По день" />
        </div>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="text-muted">
          Найдено <b className="num text-ink">{fmtNum(n)}</b>
        </span>
        {active && (
          <Button size="sm" variant="ghost" icon={<X size={13} />} onClick={() => setF(EMPTY)}>
            Сбросить фильтры
          </Button>
        )}
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant={newestFirst ? 'secondary' : 'ghost'} onClick={() => setNewestFirst(true)}>
            Сначала новые
          </Button>
          <Button size="sm" variant={!newestFirst ? 'secondary' : 'ghost'} onClick={() => setNewestFirst(false)}>
            Сначала старые
          </Button>
        </div>
      </div>

      {n === 0 ? (
        <Empty icon={<ScrollText size={26} />} title={len ? 'Под фильтр ничего не подходит' : 'Операций пока нет'} hint={len ? 'Ослабьте фильтры или сбросьте их.' : 'Примите первую поставку — появится первая запись.'} />
      ) : (
        <div className="-mx-4 border-y border-line">
          <div ref={boxRef} className="overflow-auto scrollbar-thin" style={{ height: Math.min(VIEW_H, n * ROW + 34) }} onScroll={(e) => setScroll(e.currentTarget.scrollTop)}>
            <div className="min-w-[880px]">
              <div className="sticky top-0 z-10 grid h-[34px] grid-cols-[64px_92px_150px_130px_1fr_110px_110px_108px] items-center gap-2 border-b border-line bg-paper px-4 text-[11px] font-semibold text-muted uppercase">
                <span>№</span>
                <span>Время</span>
                <span>Тип</span>
                <span>Точка</span>
                <span>Товары и изменение остатка</span>
                <span className="text-right">Касса</span>
                <span className="text-right">Касса после</span>
                <span className="text-right">Ваши деньги</span>
              </div>
              <div className="relative" style={{ height: n * ROW }}>
                {Array.from({ length: last - first }, (_, k) => {
                  const i = first + k
                  const op = at(i)
                  return <OpRow key={op.id} op={op} top={i * ROW} onOpen={() => setOpen(op)} />
                })}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 bg-paper/70 px-4 py-2 text-[12px] sm:grid-cols-5">
            <span>
              Итого по фильтру: <b className="num">{fmtNum(n)}</b> оп.
            </span>
            <span>
              Касса: <Money k={totals.cash} sign colored className="font-bold" />
            </span>
            <span>
              Ваши деньги: <Money k={totals.wallet} sign colored className="font-bold" />
            </span>
            <span className="num">
              Товар: <span className="text-mint">+{fmtNum(totals.unitsIn)}</span> / <span className="text-bad">−{fmtNum(totals.unitsOut)}</span> шт
            </span>
            <span>
              Выручка: <Money k={totals.revenue} className="font-bold" />
            </span>
          </div>
        </div>
      )}
      {!active && n > 0 && (
        <p className="mt-2 text-[12px] text-muted">
          Без фильтров сумма колонки «Касса» = текущей кассе <Money k={s.cash} className="font-semibold text-ink" />
          {totals.cash === s.cash ? ' ✓' : ' ✗ — расхождение!'}. Подробная сверка — во вкладке «Отчёты».
        </p>
      )}

      {open && <OpDetails op={open} onClose={() => setOpen(null)} />}
    </Card>
  )
}

function storeShort(name: string | undefined) {
  return name ? name.replace(/^(Ларёк|Магазин)\s*/, '').replace(/[«»]/g, '') : '—'
}

function OpRow({ op, top, onOpen }: { op: Operation; top: number; onOpen: () => void }) {
  const g = useGame()
  const store = op.storeId ? g.state.stores.find((x) => x.id === op.storeId) : undefined
  return (
    <button
      type="button"
      onClick={onOpen}
      className="absolute inset-x-0 grid grid-cols-[64px_92px_150px_130px_1fr_110px_110px_108px] items-center gap-2 border-b border-line/60 px-4 text-left text-[13px] hover:bg-tomato-soft/40 focus-visible:bg-tomato-soft/60 focus-visible:outline-none"
      style={{ top, height: ROW }}
    >
      <span className="num text-faint">#{op.id}</span>
      <span className="num text-muted">{stamp(op.t)}</span>
      <span className="flex min-w-0 items-center gap-1">
        <Badge tone={OP_TONE[op.type]}>{opLabel(op)}</Badge>
        {op.source === 'auto' && (
          <Badge tone="auto" title="Создано правилом автоматизации">
            авто
          </Badge>
        )}
      </span>
      <span className="truncate text-muted">{storeShort(store?.name)}</span>
      <span className="min-w-0 truncate">
        {op.lines.length > 0 ? (
          op.lines.map((l, i) => (
            <span key={i} className="num mr-2 whitespace-nowrap">
              {PRODUCT_BY_ID[l.productId]?.emoji}
              <span className={l.qty > 0 ? 'text-mint' : 'text-bad'}>
                {l.qty > 0 ? '+' : ''}
                {l.qty}
              </span>
              <span className="text-faint">
                {' '}
                ({l.stockBefore}→{l.stockAfter})
              </span>
            </span>
          ))
        ) : op.priceChange ? (
          <span className="num">
            {PRODUCT_BY_ID[op.priceChange.productId]?.emoji} {fmtMoney(op.priceChange.from)} → {fmtMoney(op.priceChange.to)}
          </span>
        ) : (
          <span className="text-muted">{op.note}</span>
        )}
      </span>
      <Money k={op.cashDelta} sign colored className="text-right font-semibold" />
      <Money k={op.cashAfter} className={cx('text-right', op.cashAfter < 0 ? 'text-bad' : 'text-muted')} />
      <span className="text-right">{op.walletDelta ? <Money k={op.walletDelta} sign className="font-semibold text-adapt" /> : <span className="text-faint">—</span>}</span>
    </button>
  )
}

function OpDetails({ op, onClose }: { op: Operation; onClose: () => void }) {
  const g = useGame()
  const s = g.state
  const store = op.storeId ? s.stores.find((x) => x.id === op.storeId) : undefined
  const rule = op.ruleId ? s.rules.find((r) => r.id === op.ruleId) : undefined
  const goods = op.lines.reduce((a, l) => a + l.amount, 0)
  const cogs = op.lines.reduce((a, l) => a + (l.cogs ?? 0), 0)
  return (
    <Modal title={`Операция #${op.id} · ${opLabel(op)}`} onClose={onClose} wide>
      <div className="flex flex-col gap-4 text-[14px]">
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          <Info label="Когда">{stamp(op.t)}</Info>
          <Info label="Точка">{store?.name ?? 'Без точки'}</Info>
          <Info label="Кто">{SOURCE_LABEL[op.source]}</Info>
          <Info label="Тип">
            <Badge tone={OP_TONE[op.type]}>{opLabel(op)}</Badge>
          </Info>
        </div>
        <p className="rounded-xl bg-paper px-3 py-2 text-[13px]">{op.note}</p>
        {rule && (
          <p className="text-[13px] text-auto">
            Создана правилом «{rule.name}» ({rule.mode === 'adaptive' ? 'адаптивные пороги' : `порог ${rule.reorderPoint}, до ${rule.orderUpTo}`}).
          </p>
        )}
        {op.deliveryId && <p className="text-[13px] text-muted">Поставка №{op.deliveryId}</p>}

        {op.lines.length > 0 && (
          <div>
            <h4 className="mb-1.5 text-[12px] font-bold text-muted uppercase">Как изменились остатки</h4>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-[13px]">
                <thead>
                  <tr className="border-b border-line text-left text-[11px] text-muted uppercase">
                    <th className="py-1.5">Товар</th>
                    <th className="text-right">Кол-во</th>
                    <th className="text-right">Цена</th>
                    <th className="text-right">Сумма</th>
                    {op.type === 'sale' && <th className="text-right">Себест.</th>}
                    <th className="text-right">Остаток</th>
                  </tr>
                </thead>
                <tbody>
                  {op.lines.map((l, i) => (
                    <tr key={i} className="border-b border-line/60">
                      <td className="py-1.5">
                        {PRODUCT_BY_ID[l.productId]?.emoji} {PRODUCT_BY_ID[l.productId]?.name}
                      </td>
                      <td className={cx('num text-right font-semibold', l.qty > 0 ? 'text-mint' : 'text-bad')}>
                        {l.qty > 0 ? '+' : ''}
                        {l.qty}
                      </td>
                      <td className="num text-right">{fmtMoney(l.unitPrice)}</td>
                      <td className="num text-right">{fmtMoney(l.amount)}</td>
                      {op.type === 'sale' && <td className="num text-right text-muted">{fmtMoney(l.cogs ?? 0)}</td>}
                      <td className="num text-right">
                        {l.stockBefore} → <b>{l.stockAfter}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div>
          <h4 className="mb-1.5 text-[12px] font-bold text-muted uppercase">Как изменились деньги</h4>
          <div className="grid gap-2 sm:grid-cols-2">
            <MoneyMove label="Касса бизнеса" before={op.cashAfter - op.cashDelta} delta={op.cashDelta} after={op.cashAfter} />
            <MoneyMove label="Ваши личные деньги" before={op.walletAfter - op.walletDelta} delta={op.walletDelta} after={op.walletAfter} />
          </div>
          {op.type === 'purchase' && (
            <p className="mt-2 text-[12px] text-muted">
              Товар {fmtMoney(goods)}
              {op.fee ? ` + доставка ${fmtMoney(op.fee)}` : ''}. Закупка не уменьшает прибыль сразу: товар стал запасом, его себестоимость попадёт в расходы, когда его продадут. Доставка — расход периода.
            </p>
          )}
          {op.type === 'sale' && (
            <p className="mt-2 text-[12px] text-muted">
              Валовая прибыль операции: {fmtMoney(op.cashDelta)} − себестоимость {fmtMoney(cogs)} = <b>{fmtMoney(op.cashDelta - cogs)}</b>
            </p>
          )}
        </div>
      </div>
    </Modal>
  )
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11px] font-semibold text-muted uppercase">{label}</div>
      <div className="font-semibold">{children}</div>
    </div>
  )
}

function MoneyMove({ label, before, delta, after }: { label: string; before: number; delta: number; after: number }) {
  return (
    <div className="rounded-xl border border-line px-3 py-2">
      <div className="text-[12px] text-muted">{label}</div>
      {delta === 0 ? (
        <div className="num font-semibold text-muted">не изменились · {fmtMoney(after)}</div>
      ) : (
      <div className="num flex flex-wrap items-center gap-1.5 font-semibold">
        <span>{fmtMoney(before)}</span>
        {delta >= 0 ? <ArrowUpRight size={15} className="text-mint" /> : <ArrowDownRight size={15} className="text-bad" />}
        <Money k={delta} sign colored />
        <span className="text-faint">=</span>
        <span className={after < 0 ? 'text-bad' : ''}>{fmtMoney(after)}</span>
      </div>
      )}
    </div>
  )
}
