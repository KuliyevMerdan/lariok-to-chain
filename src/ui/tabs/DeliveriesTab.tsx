import { Truck } from 'lucide-react'
import { useState } from 'react'
import { PRODUCT_BY_ID } from '../../engine/catalog'
import { acceptDelivery, deliveryTotal, setAutoAccept } from '../../engine/engine'
import { fmtMoney } from '../../engine/money'
import { clock, dayOf, stamp } from '../../engine/time'
import type { Delivery, Store } from '../../engine/types'
import { useGame } from '../../state/gameStore'
import { Alert, Badge, Button, Card, Empty, Explain, Money, Toggle } from '../kit'
import { SOURCE_LABEL } from '../labels'

const STATUS: Record<Delivery['status'], { label: string; tone: 'auto' | 'warn' | 'ok' | 'bad' | 'neutral' }> = {
  in_transit: { label: 'В пути', tone: 'auto' },
  arrived: { label: 'Ждёт приёмки', tone: 'warn' },
  accepted: { label: 'Принята', tone: 'ok' },
  partial: { label: 'Принята частично', tone: 'bad' },
  returned: { label: 'Возвращена', tone: 'neutral' },
}

export function DeliveriesTab({ store, onOpenOp }: { store: Store; onOpenOp: (opId: number) => void }) {
  const g = useGame()
  const s = g.state
  const [errors, setErrors] = useState<Record<number, { error: string; hint?: string }>>({})
  const mine = s.deliveries.filter((d) => d.storeId === store.id)
  const active = mine.filter((d) => d.status === 'in_transit' || d.status === 'arrived').sort((a, b) => a.arrivesAt - b.arrivesAt)
  const history = mine.filter((d) => d.status !== 'in_transit' && d.status !== 'arrived').slice(-40).reverse()

  const accept = (d: Delivery, partial: boolean) => {
    const res = g.act((st) => acceptDelivery(st, d.id, { partial }))
    if (res.ok) {
      setErrors((e) => ({ ...e, [d.id]: undefined as never }))
      g.toast(`Поставка №${d.id} принята: +${res.value.lines.reduce((a, l) => a + l.qty, 0)} шт, ${fmtMoney(res.value.cashDelta)}`, 'ok')
    } else setErrors((e) => ({ ...e, [d.id]: { error: res.error, hint: res.hint } }))
  }

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="Поставки"
        icon={<Truck size={17} className="text-tomato" />}
        subtitle={store.name}
        actions={<Toggle checked={store.autoAccept} onChange={(v) => g.act((st) => setAutoAccept(st, store.id, v))} label="Автоприёмка" />}
      >
        <Explain>
          Заказ ничего не списывает, но <b>откладывает деньги</b>: их нельзя потратить на другой заказ или забрать себе. Машина приезжает через 2 игровых часа (после 20:00 — утром).
          В момент <b>приёмки</b> одна операция увеличивает остатки и уменьшает кассу. Если денег на оплату не хватает, можно принять часть поставки целыми упаковками — остальное вернётся поставщику. При перемотке
          времени поставки принимаются автоматически.
        </Explain>

        <h4 className="mt-4 mb-2 text-[13px] font-bold text-muted uppercase">Активные</h4>
        {active.length === 0 ? (
          <Empty icon={<Truck size={26} />} title="Активных поставок нет" hint="Соберите заказ во вкладке «Склад» или настройте правило автозаказа." />
        ) : (
          <div className="flex flex-col gap-2">
            {active.map((d) => {
              const total = deliveryTotal(d)
              const short = s.cash < total
              return (
                <div key={d.id} className="rounded-xl border border-line bg-white px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="num">№{d.id}</b>
                    <Badge tone={STATUS[d.status].tone}>{STATUS[d.status].label}</Badge>
                    <Badge tone={d.source === 'auto' ? 'auto' : 'neutral'}>{d.source === 'system' ? 'Стартовая' : SOURCE_LABEL[d.source]}</Badge>
                    <span className="text-[12px] text-muted">
                      заказ {stamp(d.orderedAt)} · {d.status === 'in_transit' ? `приедет ${dayOf(d.arrivesAt) === dayOf(s.t) ? '' : `д.${dayOf(d.arrivesAt)} `}в ${clock(d.arrivesAt)}` : 'стоит у входа'}
                    </span>
                    <span className="ml-auto text-right">
                      <Money k={total} className="font-bold" />
                      <span className="block text-[11px] text-muted">вкл. доставку {fmtMoney(d.fee)}</span>
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5 text-[13px]">
                    {d.lines.map((l) => (
                      <span key={l.productId} className="num rounded-lg bg-paper px-2 py-0.5">
                        {PRODUCT_BY_ID[l.productId].emoji} {PRODUCT_BY_ID[l.productId].name} × {l.qty}
                      </span>
                    ))}
                  </div>
                  {d.status === 'arrived' && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="primary" onClick={() => accept(d, false)}>
                        Принять и оплатить
                      </Button>
                      {short && (
                        <Button size="sm" onClick={() => accept(d, true)} title="Принять столько упаковок, сколько позволяет касса">
                          Принять частично
                        </Button>
                      )}
                      {short && <span className="text-[12px] font-semibold text-bad">В кассе {fmtMoney(s.cash)} — не хватает {fmtMoney(total - Math.max(0, s.cash))}</span>}
                    </div>
                  )}
                  {errors[d.id] && (
                    <div className="mt-2">
                      <Alert title={errors[d.id].error} hint={errors[d.id].hint} />
                    </div>
                  )}
                  {d.note && d.source === 'auto' && <div className="mt-1 text-[12px] text-auto">{d.note}</div>}
                </div>
              )
            })}
          </div>
        )}

        <h4 className="mt-5 mb-2 text-[13px] font-bold text-muted uppercase">История</h4>
        {history.length === 0 ? (
          <p className="text-[13px] text-muted">Принятых поставок пока нет.</p>
        ) : (
          <div className="-mx-4 overflow-x-auto scrollbar-thin">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead>
                <tr className="border-y border-line bg-paper/70 text-left text-[11px] font-semibold text-muted uppercase">
                  <th className="py-2 pl-4">№</th>
                  <th>Заказ</th>
                  <th>Кто</th>
                  <th>Товары</th>
                  <th className="text-right">Сумма</th>
                  <th className="pr-4 pl-2">Статус</th>
                </tr>
              </thead>
              <tbody>
                {history.map((d) => (
                  <tr key={d.id} className="border-b border-line/60">
                    <td className="num py-1.5 pl-4 font-semibold">{d.id}</td>
                    <td className="num text-muted">{stamp(d.orderedAt)}</td>
                    <td>{d.source === 'auto' ? <Badge tone="auto">Автоматизация</Badge> : d.source === 'system' ? 'Стартовая' : 'Вы'}</td>
                    <td className="max-w-[260px] truncate">{d.lines.map((l) => `${PRODUCT_BY_ID[l.productId].emoji}×${l.qty}`).join(' ')}</td>
                    <td className="num text-right">{fmtMoney(deliveryTotal(d))}</td>
                    <td className="pr-4 pl-2">
                      <Badge tone={STATUS[d.status].tone}>{STATUS[d.status].label}</Badge>
                      {d.opId && (
                        <button type="button" className="ml-2 text-[12px] font-semibold text-tomato hover:underline" onClick={() => onOpenOp(d.opId!)}>
                          операция #{d.opId}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
