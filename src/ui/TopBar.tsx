import { ChevronsRight, FastForward, HandCoins, Pause, Play, RotateCcw, SkipForward } from 'lucide-react'
import { useState } from 'react'
import { STAGES, WEATHER_INFO } from '../engine/catalog'
import { dayWeather } from '../engine/demand'
import { addRule, committedCash, fastForward, finishDay, freeCash } from '../engine/engine'
import { fmtMoney } from '../engine/money'
import { clock, dayOf, DOW_NAMES, dowIndex } from '../engine/time'
import { useGame, type Speed } from '../state/gameStore'
import { Button, cx, Modal, Money } from './kit'

export function TopBar({ onMoney, onNewGame }: { onMoney: () => void; onNewGame: () => void }) {
  const g = useGame()
  const s = g.state
  const day = dayOf(s.t)
  const w = WEATHER_INFO[dayWeather(s, day)]
  const [busy, setBusy] = useState(false)
  const [askRule, setAskRule] = useState<number | null>(null)
  const closed = s.phase === 'closed'
  const hasRule = s.rules.some((r) => r.enabled)

  const requestSkip = (days: number) => {
    if (!hasRule) setAskRule(days)
    else skip(days)
  }

  const createRuleAndSkip = (days: number) => {
    const r = g.act((st) => addRule(st, { name: 'Дозаказ по прогнозу', storeId: 'all', productIds: 'all', mode: 'adaptive', reorderPoint: 0, orderUpTo: 0, enabled: true }))
    if (r.ok) g.toast('Создано правило «Дозаказ по прогнозу» на все точки и товары', 'ok')
    skip(days)
  }

  const skip = (days: number | 'day') => {
    setBusy(true)
    // let the button show its state before a long synchronous simulation
    setTimeout(() => {
      const t0 = performance.now()
      if (days === 'day') {
        g.act((st) => finishDay(st))
      } else {
        const r = g.act((st) => fastForward(st, days))
        g.toast(`Сгенерировано ${r.ops.toLocaleString('ru-RU')} операций за дни ${r.fromDay}–${r.toDay} (${Math.round(performance.now() - t0)} мс). Сверка — во вкладке «Отчёты».`, 'ok')
      }
      setBusy(false)
    }, 16)
  }

  const speeds: { v: Speed; label: React.ReactNode; title: string }[] = [
    { v: 0, label: <Pause size={15} />, title: 'Пауза' },
    { v: 1, label: <Play size={15} />, title: 'Обычная скорость: день ≈ 100 секунд' },
    { v: 3, label: <FastForward size={15} />, title: 'Быстро ×3' },
    { v: 10, label: <ChevronsRight size={16} />, title: 'Очень быстро ×10' },
  ]

  return (
    <header className="relative z-40 border-b border-line bg-paper/90 backdrop-blur sm:sticky sm:top-0">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 sm:px-5">
        <div className="flex items-center gap-2">
          <span className="text-2xl" aria-hidden>
            🏪
          </span>
          <div className="leading-tight">
            <div className="text-[17px] font-black tracking-tight">Ларёк → Сеть</div>
            <div className="text-[11px] font-semibold text-muted">
              Этап {s.stage}/3 · {STAGES[s.stage].name}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="num rounded-xl border border-line bg-card px-3 py-1.5 text-[13px] font-bold">
            День {day} · {DOW_NAMES[dowIndex(day)]} · {closed ? 'закрыто' : clock(s.t)} · <span title={w.hint}>{w.emoji}</span>
          </div>
          <div className="inline-flex rounded-xl border border-line bg-card p-0.5" role="group" aria-label="Скорость времени">
            {speeds.map((sp) => (
              <button
                key={sp.v}
                type="button"
                title={sp.title}
                aria-label={sp.title}
                aria-pressed={g.speed === sp.v}
                disabled={closed || s.gameOver}
                onClick={() => g.setSpeed(sp.v)}
                className={cx(
                  'flex h-8 w-9 items-center justify-center rounded-[10px] transition disabled:opacity-40',
                  g.speed === sp.v ? (sp.v === 0 ? 'bg-ink text-white' : 'bg-tomato text-white') : 'text-muted hover:bg-paper hover:text-ink',
                )}
              >
                {sp.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="Перемотка">
            <Button size="sm" variant="ghost" disabled={busy || closed || s.gameOver} onClick={() => skip('day')} icon={<SkipForward size={14} />} title="Досчитать текущий день без анимации">
              До вечера
            </Button>
            {[1, 7, 30].map((n) => (
              <Button key={n} size="sm" variant="secondary" disabled={busy || s.gameOver} onClick={() => requestSkip(n)} title={`Сгенерировать ${n} игровых дней операций (поставки принимаются автоматически)`}>
                +{n} д
              </Button>
            ))}
          </div>
        </div>

        <div className="ml-auto flex items-center gap-3">
          <div className="text-right leading-tight" title={`Свободно = касса − ${fmtMoney(committedCash(s))}, отложенные на оплату поставок в пути`}>
            <div className="text-[11px] font-semibold text-muted uppercase">Касса бизнеса</div>
            <Money k={s.cash} className={cx('text-[17px] font-black', s.cash < 0 && 'text-bad')} />
            <div className="text-[11px] text-muted">
              свободно <Money k={freeCash(s)} />
            </div>
          </div>
          <div className="h-9 w-px bg-line" />
          <div className="text-right leading-tight">
            <div className="text-[11px] font-semibold text-muted uppercase">Ваши деньги</div>
            <Money k={s.wallet} className="text-[17px] font-black text-adapt" />
            <div className="text-[11px] text-muted">отдельно от кассы</div>
          </div>
          <Button size="sm" variant="secondary" onClick={onMoney} icon={<HandCoins size={15} />} title="Забрать деньги себе или вложить в бизнес">
            <span className="hidden sm:inline">Забрать / вложить</span>
          </Button>
          <Button size="sm" variant="ghost" onClick={onNewGame} title="Новая игра" aria-label="Новая игра" icon={<RotateCcw size={15} />} />
        </div>
      </div>
      {s.gameOver && (
        <div className="flex flex-wrap items-center justify-center gap-3 bg-bad px-4 py-1.5 text-center text-[13px] font-semibold text-white">
          Банкротство: игра остановлена, журнал и отчёты доступны для изучения.
          <button type="button" className="rounded-lg bg-white/20 px-2 py-0.5 hover:bg-white/30" onClick={onNewGame}>
            Начать заново
          </button>
        </div>
      )}
      {s.debtDays > 0 && !s.gameOver && (
        <div className="bg-bad px-4 py-1.5 text-center text-[13px] font-semibold text-white">
          Касса в минусе: заказы и снятие денег недоступны. Дней в долгу: {s.debtDays} из 3, после этого — банкротство.
        </div>
      )}
      {g.saveError && <div className="bg-mustard-soft px-4 py-1 text-center text-[12px] text-[#8a5a10]">{g.saveError}</div>}
      {askRule !== null && (
        <Modal title={`Перемотать ${askRule} дн без автозаказа?`} onClose={() => setAskRule(null)}>
          <p className="text-[14px] leading-relaxed">
            При перемотке поставки принимаются сами, но <b>заказывать товар некому</b>: правил автозаказа нет. Когда полки опустеют, покупатели будут уходить, а аренда — списываться.
          </p>
          <p className="mt-2 text-[13px] text-muted">Можно создать правило «Дозаказ по прогнозу» на все товары и точки — его потом легко изменить во вкладке «Автоматизация».</p>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                const d = askRule
                setAskRule(null)
                skip(d)
              }}
            >
              Перемотать как есть
            </Button>
            <Button
              variant="auto"
              onClick={() => {
                const d = askRule
                setAskRule(null)
                createRuleAndSkip(d)
              }}
            >
              Создать правило и перемотать
            </Button>
          </div>
        </Modal>
      )}
      {busy && (
        <div className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden">
          <div className="h-full w-1/3 animate-pulse bg-tomato" />
        </div>
      )}
    </header>
  )
}
