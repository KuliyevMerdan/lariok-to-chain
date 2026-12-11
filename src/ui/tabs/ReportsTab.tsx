import { BarChart3, CheckCircle2, CircleX, Scale } from 'lucide-react'
import { useMemo, useState } from 'react'
import { markQuest } from '../../engine/engine'
import { fmtMoney, fmtNum } from '../../engine/money'
import { computePnL, dailySeries, reconcile, type DayPoint, type PnL, type ReconCheck } from '../../engine/reports'
import { dayOf } from '../../engine/time'
import { useGame } from '../../state/gameStore'
import { Alert, Button, Card, cx, Explain, inputCls, Money, Segmented } from '../kit'

type Period = 'today' | 'yesterday' | '7' | '30' | 'all' | 'custom'

export function ReportsTab() {
  const g = useGame()
  const s = g.state
  const today = dayOf(s.t)
  const [period, setPeriod] = useState<Period>('7')
  const [storeId, setStoreId] = useState('all')
  const [from, setFrom] = useState('1')
  const [to, setTo] = useState(String(today))
  const [checks, setChecks] = useState<{ at: number; list: ReconCheck[]; ms: number } | null>(null)

  const range = (() => {
    switch (period) {
      case 'today':
        return [today, today]
      case 'yesterday':
        return [today - 1, today - 1]
      case '7':
        return [Math.max(1, today - 6), today]
      case '30':
        return [Math.max(1, today - 29), today]
      case 'all':
        return [0, today]
      case 'custom':
        return [Number(from) || 0, Number(to) || today]
    }
  })() as [number, number]

  const len = s.ops.length
  const pnl = useMemo(() => computePnL(s, { fromDay: range[0], toDay: range[1], storeId: storeId === 'all' ? undefined : storeId }), [len, range[0], range[1], storeId])
  const series = useMemo(() => dailySeries(s, storeId === 'all' ? undefined : storeId), [len, storeId])
  const perStore = useMemo(
    () => (s.stores.length > 1 ? s.stores.map((st) => ({ st, p: computePnL(s, { fromDay: range[0], toDay: range[1], storeId: st.id }) })) : []),
    [len, range[0], range[1], s.stores.length],
  )

  const runReconcile = () => {
    const t0 = performance.now()
    const list = reconcile(s)
    const ms = Math.round(performance.now() - t0)
    g.act((st) => markQuest(st, 'reconcile'))
    setChecks({ at: s.ops.length, list, ms })
  }

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="Прибыль и движение денег"
        icon={<BarChart3 size={17} className="text-tomato" />}
        subtitle="Всё считается по журналу операций за выбранный период."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {s.stores.length > 1 && (
              <select className={cx(inputCls, 'h-8 text-[13px]')} value={storeId} onChange={(e) => setStoreId(e.target.value)} aria-label="Магазин">
                <option value="all">Вся сеть</option>
                {s.stores.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        }
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Segmented
            size="sm"
            value={period}
            onChange={setPeriod}
            options={[
              { value: 'today', label: 'Сегодня' },
              { value: 'yesterday', label: 'Вчера' },
              { value: '7', label: '7 дней' },
              { value: '30', label: '30 дней' },
              { value: 'all', label: 'Всё время' },
              { value: 'custom', label: 'Период' },
            ]}
          />
          {period === 'custom' && (
            <div className="flex items-center gap-1 text-[13px]">
              дни
              <input className={cx(inputCls, 'num h-8 w-16')} value={from} inputMode="numeric" onChange={(e) => setFrom(e.target.value.replace(/\D/g, ''))} aria-label="С дня" />–
              <input className={cx(inputCls, 'num h-8 w-16')} value={to} inputMode="numeric" onChange={(e) => setTo(e.target.value.replace(/\D/g, ''))} aria-label="По день" />
            </div>
          )}
          <span className="text-[12px] text-muted">
            {range[0] === range[1] ? `день ${range[0]}` : `дни ${range[0]}–${range[1]}`}
            {range[1] === today && s.phase === 'open' ? ' (сегодняшний день ещё идёт)' : ''}
          </span>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <PnLTable p={pnl} />
          <CashFlow p={pnl} storeFiltered={storeId !== 'all'} />
        </div>
      </Card>

      <Card title="По дням" subtitle="Выручка (столбцы), прибыль (линия) и касса на конец дня">
        <DailyChart points={series.slice(-30)} showCash={storeId === 'all'} />
      </Card>

      {perStore.length > 0 && (
        <Card title="Сравнение магазинов" subtitle="За выбранный период. Расходы на развитие (открытие, ремонт) в прибыль не входят.">
          <div className="-mx-4 overflow-x-auto scrollbar-thin">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead>
                <tr className="border-y border-line bg-paper/70 text-left text-[11px] font-semibold text-muted uppercase">
                  <th className="py-2 pl-4">Магазин</th>
                  <th className="text-right">Продаж</th>
                  <th className="text-right">Выручка</th>
                  <th className="text-right">Валовая</th>
                  <th className="text-right">Аренда+з/п+доставка</th>
                  <th className="pr-4 text-right">Прибыль</th>
                </tr>
              </thead>
              <tbody>
                {perStore.map(({ st, p }) => (
                  <tr key={st.id} className="border-b border-line/60">
                    <td className="py-1.5 pl-4 font-semibold">{st.name}</td>
                    <td className="num text-right">{fmtNum(p.sales)}</td>
                    <td className="num text-right">{fmtMoney(p.revenue)}</td>
                    <td className="num text-right">{fmtMoney(p.gross)}</td>
                    <td className="num text-right text-bad">−{fmtMoney(p.opex)}</td>
                    <td className="pr-4 text-right">
                      <Money k={p.profit} colored className="font-bold" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card
        title="Сверка итогов с журналом"
        icon={<Scale size={17} className="text-tomato" />}
        subtitle="Пересчитывает кассу, личные деньги, остатки и отчёты из записей операций и сравнивает с тем, что показывает игра."
        actions={
          <Button variant="primary" size="sm" onClick={runReconcile}>
            Сверить сейчас
          </Button>
        }
      >
        {!checks ? (
          <Explain>Нажмите «Сверить сейчас». Лучше сделать это после перемотки на +7 или +30 дней, когда в журнале тысячи операций.</Explain>
        ) : (
          <div className="flex flex-col gap-2">
            <Alert
              tone={checks.list.every((c) => c.ok) ? 'ok' : 'bad'}
              title={checks.list.every((c) => c.ok) ? `Всё сходится: ${checks.list.length} проверок по ${fmtNum(checks.at)} операциям` : 'Есть расхождения'}
              hint={`Пересчёт занял ${checks.ms} мс${checks.at !== s.ops.length ? ` · с тех пор добавилось ${s.ops.length - checks.at} операций — сверьте ещё раз` : ''}`}
            />
            <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
              {checks.list.map((c) => (
                <li key={c.id} className="flex items-start gap-2.5 px-3 py-2 text-[13px]">
                  {c.ok ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-mint" /> : <CircleX size={17} className="mt-0.5 shrink-0 text-bad" />}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{c.title}</div>
                    <div className="text-muted">{c.explain}</div>
                    <div className="num mt-0.5 text-[12px]">
                      по журналу: <b>{c.expected}</b> · в игре: <b className={c.ok ? '' : 'text-bad'}>{c.actual}</b>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <Card title="Как считаются деньги">
        <div className="grid gap-3 text-[13px] leading-relaxed md:grid-cols-3">
          <Explain>
            <b>Прибыль периода</b> = выручка − себестоимость проданного − аренда − зарплата − доставка. Себестоимость — по средней цене закупки остатка. Закупка товара, ремонт, открытие
            магазинов и деньги владельца в прибыль не входят: они меняют кассу, но не результат торговли.
          </Explain>
          <Explain>
            <b>Если денег не хватает.</b> Заказ нельзя оформить дороже свободных денег (касса минус оплата поставок в пути). Поставку можно принять частично. Аренду и зарплату вечером
            списывают всегда: недостачу докладывают из ваших личных денег, а если и их нет — касса уходит в минус.
          </Explain>
          <Explain>
            <b>Долг и банкротство.</b> Пока касса в минусе, заказы и снятие денег заблокированы, покупатели продолжают платить. Если касса в минусе на конец 3 дней подряд — банкротство,
            игру придётся начать заново.
          </Explain>
        </div>
      </Card>
    </div>
  )
}

function Line({ label, k, strong, sub, neg }: { label: React.ReactNode; k: number; strong?: boolean; sub?: boolean; neg?: boolean }) {
  return (
    <div className={cx('flex items-baseline justify-between gap-3 py-1', strong && 'border-t border-line pt-1.5 font-extrabold', sub && 'pl-3 text-muted')}>
      <span>{label}</span>
      <Money k={neg ? -k : k} colored={strong} className={cx(!strong && neg && k !== 0 && 'text-bad')} />
    </div>
  )
}

function PnLTable({ p }: { p: PnL }) {
  return (
    <div className="rounded-xl border border-line px-3 py-2 text-[14px]">
      <h4 className="mb-1 text-[12px] font-bold text-muted uppercase">Прибыль</h4>
      <Line label={`Выручка (${fmtNum(p.sales)} продаж, ${fmtNum(p.units)} шт)`} k={p.revenue} />
      <Line label="Себестоимость проданного" k={p.cogs} neg />
      <Line label="Валовая прибыль" k={p.gross} strong />
      <Line label="Аренда" k={p.rent} neg sub />
      <Line label="Зарплата" k={p.salary} neg sub />
      <Line label="Доставка поставок" k={p.delivery} neg sub />
      <Line label="Прибыль периода" k={p.profit} strong />
      {p.revenue > 0 && <div className="mt-1 text-right text-[12px] text-muted">рентабельность {Math.round((p.profit / p.revenue) * 100)}%</div>}
    </div>
  )
}

function CashFlow({ p, storeFiltered }: { p: PnL; storeFiltered: boolean }) {
  return (
    <div className="rounded-xl border border-line px-3 py-2 text-[14px]">
      <h4 className="mb-1 text-[12px] font-bold text-muted uppercase">Касса</h4>
      {p.cashStart !== null && <Line label="Касса на начало" k={p.cashStart} />}
      {p.initial > 0 && <Line label="+ стартовый капитал" k={p.initial} sub />}
      <Line label="+ выручка" k={p.revenue} sub />
      <Line label="− закупка товара" k={p.goodsPurchased} neg sub />
      <Line label="− доставка" k={p.delivery} neg sub />
      <Line label="− аренда и зарплата" k={p.rent + p.salary} neg sub />
      <Line label="− развитие (ремонт, открытие)" k={p.capex} neg sub />
      <Line label="− вы забрали себе" k={p.withdrawals} neg sub />
      <Line label="+ вы вложили" k={p.deposits} sub />
      {p.cashEnd !== null ? <Line label="Касса на конец" k={p.cashEnd} strong /> : <Line label="Изменение кассы" k={p.cashDelta} strong />}
      {p.cashFlowOk !== null && (
        <div className={cx('mt-1 flex items-center justify-end gap-1 text-[12px] font-semibold', p.cashFlowOk ? 'text-mint' : 'text-bad')}>
          {p.cashFlowOk ? <CheckCircle2 size={13} /> : <CircleX size={13} />}
          {p.cashFlowOk ? 'Начало + приходы − расходы = кассе после последней операции' : 'Движение денег не сходится'}
        </div>
      )}
      {storeFiltered && <div className="mt-1 text-[12px] text-muted">Касса общая на всю сеть, поэтому для одной точки показано только изменение.</div>}
    </div>
  )
}

function DailyChart({ points, showCash }: { points: DayPoint[]; showCash: boolean }) {
  const [hover, setHover] = useState<number | null>(null)
  if (points.length === 0) return <p className="text-[13px] text-muted">Данные появятся после первого дня.</p>
  const W = 720
  const H = 220
  const pad = { l: 56, r: showCash ? 56 : 12, t: 12, b: 26 }
  // left axis: revenue and profit; right axis: cash (much larger numbers)
  const max = Math.max(1, ...points.map((p) => p.revenue))
  const min = Math.min(0, ...points.map((p) => p.profit))
  const cMax = Math.max(1, ...points.map((p) => p.cashEnd))
  const cMin = Math.min(0, ...points.map((p) => p.cashEnd))
  const plotH = H - pad.t - pad.b
  const y = (v: number) => pad.t + ((max - v) / (max - min)) * plotH
  const yc = (v: number) => pad.t + ((cMax - v) / (cMax - cMin)) * plotH
  const bw = (W - pad.l - pad.r) / points.length
  const x = (i: number) => pad.l + i * bw + bw / 2
  const ticks = [min, min + (max - min) / 2, max]
  const cTicks = [cMin, cMin + (cMax - cMin) / 2, cMax]
  const path = (pts: [number, number][]) => pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ')
  const h = hover !== null ? points[hover] : null
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-4 text-[12px] text-muted">
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-2.5 rounded-sm bg-mustard" /> выручка
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-0.5 w-4 bg-mint" /> прибыль
        </span>
        {showCash && (
          <span className="flex items-center gap-1.5">
            <i className="inline-block h-0.5 w-4 border-t-2 border-dashed border-auto" /> касса на конец дня (правая ось)
          </span>
        )}
        {h && (
          <span className="num ml-auto font-semibold text-ink">
            День {h.day}: выручка {fmtMoney(h.revenue)} · прибыль {fmtMoney(h.profit)}
            {showCash ? ` · касса ${fmtMoney(h.cashEnd)}` : ''}
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="График выручки и прибыли по дням" onMouseLeave={() => setHover(null)}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e8dfcf" strokeDasharray="3 4" />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#7a6c5d">
              {fmtNum(Math.round(t / 100))}
            </text>
          </g>
        ))}
        {showCash &&
          cTicks.map((t, i) => (
            <text key={i} x={W - pad.r + 6} y={yc(t) + 4} fontSize="10" fill="#2f6feb">
              {fmtNum(Math.round(t / 100))}
            </text>
          ))}
        {min < 0 && <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="#a89a89" />}
        {points.map((p, i) => (
          <g key={p.day} onMouseEnter={() => setHover(i)}>
            <rect x={pad.l + i * bw} y={pad.t} width={bw} height={plotH} fill={hover === i ? '#00000008' : 'transparent'} />
            <rect x={x(i) - bw * 0.32} y={y(p.revenue)} width={bw * 0.64} height={Math.max(0, y(0) - y(p.revenue))} rx="2" fill="#f2a93b" opacity={hover === null || hover === i ? 0.85 : 0.5} />
            {(points.length <= 15 || i % Math.ceil(points.length / 15) === 0) && (
              <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill="#7a6c5d">
                {p.day}
              </text>
            )}
          </g>
        ))}
        <path d={path(points.map((p, i) => [x(i), y(p.profit)]))} fill="none" stroke="#1f8a70" strokeWidth="2.5" strokeLinejoin="round" />
        {showCash && <path d={path(points.map((p, i) => [x(i), yc(p.cashEnd)]))} fill="none" stroke="#2f6feb" strokeWidth="2" strokeDasharray="5 4" />}
      </svg>
      <p className="text-[11px] text-faint">Оси — рубли. Показаны последние 30 дней. Наведите на день, чтобы увидеть цифры.</p>
    </div>
  )
}
