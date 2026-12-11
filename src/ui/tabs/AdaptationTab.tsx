import { Brain, RotateCcw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { DEFAULT_ADAPT_PARAMS, PRODUCT_BY_ID } from '../../engine/catalog'
import { listedProducts } from '../../engine/demand'
import { ADAPT_LIMITS, adaptiveThresholds, forecastToday, getForecast, initialThresholds, resetAdaptation, setAdaptParams } from '../../engine/forecast'
import { fmtNum } from '../../engine/money'
import { stamp } from '../../engine/time'
import type { AdaptParams, ForecastEntry, Store } from '../../engine/types'
import { useGame } from '../../state/gameStore'
import { Alert, Badge, Button, Card, cx, Empty, Explain, inputCls, Modal } from '../kit'

export function AdaptationTab({ store }: { store: Store }) {
  const g = useGame()
  const s = g.state
  const products = listedProducts(s)
  const [sel, setSel] = useState<string>(products[0]?.id ?? 'water')
  const [confirm, setConfirm] = useState<null | 'forecasts' | 'all'>(null)

  const rows = products.map((p) => {
    const f = getForecast(s, store.id, p.id)
    const init = initialThresholds(s, store, p.id)
    const adapt = adaptiveThresholds(s, store, p.id)
    const change = f && f.initial > 0 ? f.base / f.initial - 1 : 0
    return { p, f, init, adapt, change, today: forecastToday(s, store, p.id) }
  })
  const learned = rows.filter((r) => r.f && r.f.n > 0)
  const changed = rows.filter((r) => Math.abs(r.change) >= 0.1)
  const selRow = rows.find((r) => r.p.id === sel) ?? rows[0]
  const lastReset = s.adaptation.resets.at(-1)

  const doReset = (all: boolean) => {
    g.act((st) => resetAdaptation(st, { params: all }))
    g.toast(all ? 'Обучение и параметры сброшены к начальным' : 'Прогнозы сброшены к оценке поставщика. Журнал операций не изменился.', 'info')
    setConfirm(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="Адаптация: прогноз спроса"
        icon={<Brain size={17} className="text-adapt" />}
        subtitle={`${store.name} · каждый вечер модель уточняет, сколько чего покупают именно здесь`}
        actions={
          <Button size="sm" variant="danger" icon={<RotateCcw size={14} />} onClick={() => setConfirm('forecasts')}>
            Сбросить обучение
          </Button>
        }
      >
        <Explain tone="adapt">
          <b>Что учится.</b> На старте поставщик даёт оценку спроса по каждому товару для района. Но у каждой точки свой вкус (у парка любят мороженое и почти не берут жвачку), а спрос на
          некоторые товары медленно растёт или падает. Модель этого не знает и узнаёт из данных.
          <br />
          <b>Сигналы.</b> За день: продано покупателям + сколько хотели купить, но товара не было (упущенный спрос). Число делится на известные факторы дня — день недели, погоду и влияние цены, —
          чтобы дни были сравнимы. Ручные продажи на кассе, неполные дни (открытие точки, переезд в магазин) не учитываются.
          <br />
          <b>Правило обновления.</b> база ← база + α × (спрос дня − база), α = {s.adaptation.params.alpha}. Так же считается среднее отклонение — запас на случай всплеска.
          <br />
          <b>На что влияет.</b> Только на будущие решения: пороги правил с режимом «адаптивные», кнопку «Подставить по прогнозу» в заказе и подсветку полок. Прошлые операции не меняются.
          Параметры и выученные значения хранятся вместе с игрой в IndexedDB браузера.
        </Explain>

        <div className="mt-3 flex flex-wrap gap-2 text-[12px]">
          <Badge tone="adapt">обучено по {learned.length} из {rows.length} товаров</Badge>
          <Badge tone={changed.length ? 'tomato' : 'neutral'}>отличается от оценки поставщика на 10%+: {changed.length}</Badge>
          <Badge>записей об изменениях: {s.adaptation.log.length}</Badge>
          {lastReset !== undefined && <Badge tone="warn">последний сброс: {stamp(lastReset)}</Badge>}
        </div>

        <div className="-mx-4 mt-3 overflow-x-auto scrollbar-thin">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead>
              <tr className="border-y border-line bg-paper/70 text-left text-[11px] font-semibold text-muted uppercase">
                <th className="py-2 pl-4">Товар</th>
                <th className="text-right" title="Шт в обычный будний день при рекомендованной цене">
                  Оценка поставщика
                </th>
                <th className="text-right">Выучено</th>
                <th className="text-right">Изменение</th>
                <th className="text-right" title="Среднее отклонение спроса дня от базы">
                  Разброс
                </th>
                <th className="text-right">Дней данных</th>
                <th className="text-right">Прогноз сегодня</th>
                <th className="pr-4 text-right" title="Порог / заказать до: без обучения → сейчас">
                  Пороги правила
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.p.id} onClick={() => setSel(r.p.id)} className={cx('cursor-pointer border-b border-line/60 hover:bg-adapt-soft/30', sel === r.p.id && 'bg-adapt-soft/50')}>
                  <td className="py-1.5 pl-4 font-semibold">
                    {r.p.emoji} {r.p.name}
                  </td>
                  <td className="num text-right text-muted">{fmtNum(r.f?.initial ?? 0, 1)}</td>
                  <td className="num text-right font-bold text-adapt">{fmtNum(r.f?.base ?? 0, 1)}</td>
                  <td className="text-right">
                    <ChangeBadge v={r.change} n={r.f?.n ?? 0} />
                  </td>
                  <td className="num text-right text-muted">±{fmtNum(r.f?.mad ?? 0, 1)}</td>
                  <td className="num text-right">{r.f?.n ?? 0}</td>
                  <td className="num text-right">{fmtNum(r.today, 1)}</td>
                  <td className="num pr-4 text-right">
                    <span className="text-faint">
                      {r.init.reorderPoint}/{r.init.orderUpTo}
                    </span>{' '}
                    →{' '}
                    <b className={r.adapt.reorderPoint !== r.init.reorderPoint ? 'text-adapt' : ''}>
                      {r.adapt.reorderPoint}/{r.adapt.orderUpTo}
                    </b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-1.5 text-[12px] text-muted">Нажмите на строку, чтобы увидеть историю обучения товара.</p>
      </Card>

      {selRow?.f && <HistoryCard name={`${selRow.p.emoji} ${selRow.p.name}`} f={selRow.f} />}

      <div className="grid gap-4 lg:grid-cols-2">
        <ParamsCard onResetAll={() => setConfirm('all')} />
        <Card title="Журнал изменений" subtitle="Вечерние обновления, где прогноз сдвинулся больше чем на 5%">
          <ChangeLog storeId={store.id} />
        </Card>
      </div>

      {confirm && (
        <Modal title={confirm === 'all' ? 'Сбросить обучение и параметры?' : 'Сбросить обучение?'} onClose={() => setConfirm(null)}>
          <p className="text-[14px] leading-relaxed">
            Прогнозы всех точек вернутся к оценке поставщика{confirm === 'all' ? ', коэффициенты — к значениям по умолчанию' : ''}. Адаптивные правила начнут заказывать по начальным
            порогам. <b>Журнал операций, касса и остатки не изменятся.</b>
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Отмена
            </Button>
            <Button variant="danger" onClick={() => doReset(confirm === 'all')}>
              Сбросить
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function ChangeBadge({ v, n }: { v: number; n: number }) {
  if (n === 0) return <span className="text-[12px] text-faint">нет данных</span>
  const pct = Math.round(v * 100)
  return <Badge tone={Math.abs(pct) < 10 ? 'neutral' : pct > 0 ? 'ok' : 'bad'}>{pct > 0 ? `+${pct}` : pct}%</Badge>
}

function HistoryCard({ name, f }: { name: string; f: ForecastEntry }) {
  const h = f.history
  return (
    <Card title={`История обучения · ${name}`} subtitle={`Оценка поставщика ${fmtNum(f.initial, 1)} → сейчас ${fmtNum(f.base, 1)} шт/день (при обычных условиях)`}>
      {h.length === 0 ? (
        <Empty title="Данных пока нет" hint="Первое обновление будет вечером, после закрытия." />
      ) : (
        <>
          <HistoryChart f={f} />
          <div className="-mx-4 mt-3 max-h-[260px] overflow-auto scrollbar-thin">
            <table className="w-full min-w-[620px] text-[12px]">
              <thead className="sticky top-0 bg-paper">
                <tr className="border-y border-line text-left text-[11px] font-semibold text-muted uppercase">
                  <th className="py-1.5 pl-4">День</th>
                  <th className="text-right">Продано</th>
                  <th className="text-right">Упущено</th>
                  <th className="text-right" title="День недели × погода × цена">
                    Фактор дня
                  </th>
                  <th className="text-right">Спрос / фактор</th>
                  <th className="pr-4 text-right">База: было → стало</th>
                </tr>
              </thead>
              <tbody>
                {[...h].reverse().map((x) => (
                  <tr key={x.day} className="border-b border-line/50">
                    <td className="num py-1 pl-4">{x.day}</td>
                    <td className="num text-right">{x.sold}</td>
                    <td className={cx('num text-right', x.lost ? 'font-semibold text-bad' : 'text-faint')}>{x.lost || '—'}</td>
                    <td className="num text-right">×{fmtNum(x.factor, 2)}</td>
                    <td className="num text-right">{fmtNum(x.normalized, 1)}</td>
                    <td className="num pr-4 text-right">
                      {x.skipped ? (
                        <span className="text-faint">пропущен: {x.skipped}</span>
                      ) : (
                        <>
                          {fmtNum(x.before, 1)} → <b className="text-adapt">{fmtNum(x.after, 1)}</b>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  )
}

function HistoryChart({ f }: { f: ForecastEntry }) {
  const h = f.history
  const W = 720
  const H = 180
  const pad = { l: 36, r: 10, t: 10, b: 22 }
  const vals = h.flatMap((x) => [x.normalized, x.after, x.before]).concat(f.initial)
  const max = Math.max(1, ...vals) * 1.1
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b)
  const step = (W - pad.l - pad.r) / Math.max(1, h.length)
  const x = (i: number) => pad.l + step * i + step / 2
  const path = h.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.after).toFixed(1)}`).join(' ')
  return (
    <div>
      <div className="mb-1 flex flex-wrap gap-4 text-[12px] text-muted">
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-2.5 rounded-full bg-mustard" /> спрос дня (приведён к обычным условиям)
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-0.5 w-4 bg-adapt" /> выученная база
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-0.5 w-4 border-t-2 border-dashed border-faint" /> оценка поставщика
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="История спроса и прогноза">
        {[0, max / 2, max].map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e8dfcf" strokeDasharray="3 4" />
            <text x={pad.l - 5} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#7a6c5d">
              {fmtNum(t, 0)}
            </text>
          </g>
        ))}
        <line x1={pad.l} x2={W - pad.r} y1={y(f.initial)} y2={y(f.initial)} stroke="#a89a89" strokeWidth="1.5" strokeDasharray="6 5" />
        <path d={path} fill="none" stroke="#7b5cd6" strokeWidth="2.5" strokeLinejoin="round" />
        {h.map((p, i) => (
          <g key={p.day}>
            {!p.skipped && <circle cx={x(i)} cy={y(p.normalized)} r="3.5" fill="#f2a93b" stroke="#fff" strokeWidth="1" />}
            {(h.length <= 15 || i % Math.ceil(h.length / 15) === 0) && (
              <text x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="#7a6c5d">
                {p.day}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  )
}

function ParamsCard({ onResetAll }: { onResetAll: () => void }) {
  const g = useGame()
  const s = g.state
  const [draft, setDraft] = useState<Record<keyof AdaptParams, string>>(() => toDraft(s.adaptation.params))
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null)
  const paramsKey = JSON.stringify(s.adaptation.params)
  useEffect(() => setDraft(toDraft(s.adaptation.params)), [paramsKey])

  const save = () => {
    const next = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, Number(v.replace(',', '.'))])) as unknown as AdaptParams
    const res = g.act((st) => setAdaptParams(st, next))
    setMsg(res.ok ? { tone: 'ok', text: 'Параметры сохранены. Выученные прогнозы не сброшены, пороги пересчитаны.' } : { tone: 'bad', text: res.error })
  }
  const isDefault = paramsKey === JSON.stringify(DEFAULT_ADAPT_PARAMS)
  return (
    <Card title="Параметры адаптации" subtitle="Сохраняются вместе с игрой">
      <div className="flex flex-col gap-3">
        {(Object.keys(ADAPT_LIMITS) as (keyof AdaptParams)[]).map((k) => {
          const lim = ADAPT_LIMITS[k]
          return (
            <label key={k} className="grid grid-cols-[1fr_88px] items-center gap-x-3 gap-y-0.5 text-[13px]">
              <span className="font-semibold">{lim.label}</span>
              <input
                className={cx(inputCls, 'num row-span-2 text-right')}
                type="number"
                step={lim.step}
                min={lim.min}
                max={lim.max}
                value={draft[k]}
                onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
              />
              <span className="text-[12px] text-muted">
                {lim.hint} По умолчанию {DEFAULT_ADAPT_PARAMS[k]}.
              </span>
            </label>
          )
        })}
        {msg && <Alert tone={msg.tone} title={msg.text} onClose={() => setMsg(null)} />}
        <div className="flex flex-wrap gap-2">
          <Button variant="adapt" onClick={save}>
            Сохранить
          </Button>
          <Button variant="ghost" onClick={() => setDraft(toDraft(DEFAULT_ADAPT_PARAMS))} disabled={isDefault && JSON.stringify(draft) === JSON.stringify(toDraft(DEFAULT_ADAPT_PARAMS))}>
            Подставить значения по умолчанию
          </Button>
          <Button variant="ghost" className="ml-auto text-bad" onClick={onResetAll}>
            Сбросить всё
          </Button>
        </div>
      </div>
    </Card>
  )
}

function toDraft(p: AdaptParams): Record<keyof AdaptParams, string> {
  return { alpha: String(p.alpha), safetyDays: String(p.safetyDays), safetyMad: String(p.safetyMad), coverDays: String(p.coverDays) }
}

function ChangeLog({ storeId }: { storeId: string }) {
  const g = useGame()
  const s = g.state
  const items = s.adaptation.log.filter((x) => x.storeId === storeId).slice(-80).reverse()
  if (!items.length) return <Empty title="Изменений пока нет" hint="Появятся после первых закрытых дней." />
  return (
    <ul className="flex max-h-[380px] flex-col divide-y divide-line overflow-auto text-[13px] scrollbar-thin">
      {items.map((x, i) => {
        const p = PRODUCT_BY_ID[x.productId]
        const up = x.after > x.before
        return (
          <li key={i} className="flex items-center gap-2 py-1.5">
            <span className="num w-12 text-[12px] text-muted">день {x.day}</span>
            <span className="min-w-0 flex-1 truncate">
              {p?.emoji} {p?.name}
            </span>
            <span className="num text-[12px] text-muted">
              спрос {fmtNum(x.demand, 1)} / ×{fmtNum(x.factor, 2)}
            </span>
            <span className={cx('num font-semibold', up ? 'text-mint' : 'text-bad')}>
              {fmtNum(x.before, 1)} → {fmtNum(x.after, 1)}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
