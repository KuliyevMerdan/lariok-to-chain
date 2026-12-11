import { useState } from 'react'
import { START_CASH } from '../engine/catalog'
import { committedCash, deposit, freeCash, withdraw } from '../engine/engine'
import { fmtMoney } from '../engine/money'
import type { DaySummary } from '../engine/types'
import { useGame } from '../state/gameStore'
import { Alert, Button, cx, inputCls, Modal, Money, Segmented } from './kit'

export function DaySummaryModal({ sum, onClose, onNext }: { sum: DaySummary; onClose: () => void; onNext: () => void }) {
  return (
    <Modal title={`День ${sum.day} закрыт`} onClose={onClose}>
      <div className="flex flex-col gap-3 text-[14px]">
        <div className="grid grid-cols-2 gap-2">
          <Tile label="Выручка" value={<Money k={sum.revenue} />} />
          <Tile label="Прибыль дня" value={<Money k={sum.profit} colored />} />
          <Tile label="Покупателей" value={sum.customers} />
          <Tile label="Касса на вечер" value={<Money k={sum.cashEnd} className={sum.cashEnd < 0 ? 'text-bad' : ''} />} />
        </div>
        <div className="rounded-xl bg-paper px-3 py-2 text-[13px] leading-relaxed">
          Выручка <Money k={sum.revenue} /> − себестоимость <Money k={sum.cogs} /> − аренда, зарплата и доставка <Money k={sum.expenses} /> = <b>прибыль <Money k={sum.profit} /></b>
        </div>
        {sum.lostCustomers > 0 && (
          <Alert tone="warn" title={`${sum.lostCustomers} покупателей ушли без покупки, упущено ${sum.lostUnits} шт`} hint="Не хватило товара на полке. Закажите больше или настройте автозаказ." />
        )}
        {sum.autoOrders > 0 && <Alert tone="info" title={`Автоматизация сделала ${sum.autoOrders} заказ(ов)`} hint="Подробности — во вкладке «Автоматизация»." />}
        {sum.adaptChanges > 0 && (
          <div className="rounded-xl border border-adapt/20 bg-adapt-soft/60 px-3 py-2 text-[13px] text-adapt">
            <b>Адаптация:</b> прогноз спроса уточнён по {sum.adaptChanges} товар(ам). Завтра по нему посчитаются пороги адаптивных правил и подсказка «Подставить по прогнозу».
          </div>
        )}
        <div className="mt-1 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Посмотреть отчёты
          </Button>
          <Button variant="primary" onClick={onNext}>
            ☀️ Открыть день {sum.day + 1}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function Tile({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line px-3 py-2">
      <div className="text-[11px] font-semibold text-muted uppercase">{label}</div>
      <div className="num text-lg font-extrabold">{value}</div>
    </div>
  )
}

export function MoneyModal({ onClose }: { onClose: () => void }) {
  const g = useGame()
  const s = g.state
  const [mode, setMode] = useState<'withdraw' | 'deposit'>('withdraw')
  const [val, setVal] = useState('')
  const [err, setErr] = useState<{ error: string; hint?: string } | null>(null)
  const free = freeCash(s)
  const max = mode === 'withdraw' ? Math.max(0, free) : s.wallet
  const fixedToday = s.phase === 'open' ? s.stores.reduce((a, x) => a + x.rentPerDay + x.salaryPerDay, 0) : 0
  const submit = () => {
    const k = Math.round(Number(val.replace(',', '.').replace(/\s/g, '')) * 100)
    const res = g.act((st) => (mode === 'withdraw' ? withdraw(st, k) : deposit(st, k)))
    if (res.ok) {
      g.toast(mode === 'withdraw' ? `Вы забрали ${fmtMoney(k)}. Это не расход бизнеса и не влияет на прибыль.` : `Вы вложили ${fmtMoney(k)} в кассу`, 'ok')
      onClose()
    } else setErr({ error: res.error, hint: res.hint })
  }
  return (
    <Modal title="Деньги владельца" onClose={onClose}>
      <div className="flex flex-col gap-3 text-[14px]">
        <p className="text-[13px] leading-relaxed text-muted">
          Касса бизнеса и ваши личные деньги учитываются отдельно. Снятие не уменьшает прибыль — это не расход, а распределение заработанного. Отложенные на поставки в пути деньги забрать нельзя.
        </p>
        <div className="grid grid-cols-3 gap-2 text-center text-[12px]">
          <div className="rounded-xl bg-paper px-2 py-2">
            касса
            <Money k={s.cash} className="block text-[15px] font-bold" />
          </div>
          <div className="rounded-xl bg-paper px-2 py-2">
            отложено
            <Money k={committedCash(s)} className="block text-[15px] font-bold text-auto" />
          </div>
          <div className="rounded-xl bg-adapt-soft px-2 py-2 text-adapt">
            ваши деньги
            <Money k={s.wallet} className="block text-[15px] font-bold" />
          </div>
        </div>
        <Segmented
          value={mode}
          onChange={(m) => {
            setMode(m)
            setErr(null)
          }}
          options={[
            { value: 'withdraw', label: 'Забрать себе' },
            { value: 'deposit', label: 'Вложить в бизнес' },
          ]}
        />
        <div className="flex items-center gap-2">
          <input
            className={cx(inputCls, 'num flex-1 text-right text-base')}
            inputMode="decimal"
            placeholder="0"
            value={val}
            autoFocus
            onChange={(e) => setVal(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            aria-label="Сумма, ₽"
          />
          <span>₽</span>
          <Button size="sm" variant="ghost" onClick={() => setVal(String(Math.floor(max / 100)))}>
            Макс. {fmtMoney(Math.floor(max / 100) * 100)}
          </Button>
        </div>
        {mode === 'withdraw' && fixedToday > 0 && (
          <p className="text-[12px] text-muted">
            Вечером спишут аренду и зарплату: {fmtMoney(fixedToday)}. Если в кассе не хватит, недостачу возьмут из ваших личных денег.
          </p>
        )}
        {err && <Alert title={err.error} hint={err.hint} onClose={() => setErr(null)} />}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Отмена
          </Button>
          <Button variant={mode === 'withdraw' ? 'adapt' : 'mint'} onClick={submit}>
            {mode === 'withdraw' ? 'Забрать' : 'Вложить'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export function NewGameModal({ onClose }: { onClose: () => void }) {
  const g = useGame()
  return (
    <Modal title="Начать заново?" onClose={onClose}>
      <p className="text-[14px] leading-relaxed">
        Текущая игра, журнал операций, правила и выученные прогнозы будут удалены из браузера. Начнётся новый ларёк с {fmtMoney(START_CASH)} в кассе.
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Отмена
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            void g.newGame()
            onClose()
          }}
        >
          Начать новую игру
        </Button>
      </div>
    </Modal>
  )
}

export function GameOverModal({ onClose }: { onClose: () => void }) {
  const g = useGame()
  const s = g.state
  return (
    <Modal title="Банкротство" onClose={onClose}>
      <p className="text-[14px] leading-relaxed">
        Касса была в минусе три вечера подряд ({fmtMoney(s.cash)}), и личных денег не хватило, чтобы закрыть долг. Журнал операций сохранён — его можно изучить в «Операциях» и «Отчётах».
      </p>
      <p className="mt-2 text-[13px] text-muted">Совет: не тратьте всю кассу на закупку — правила автозаказа оставляют резерв на аренду и зарплату.</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Изучить журнал
        </Button>
        <Button variant="primary" onClick={() => void g.newGame()}>
          Начать заново
        </Button>
      </div>
    </Modal>
  )
}

export function VictoryModal({ onClose }: { onClose: () => void }) {
  const g = useGame()
  const s = g.state
  return (
    <Modal title="🏆 Цель достигнута!" onClose={onClose}>
      <p className="text-[14px] leading-relaxed">
        От ларька у остановки — до сети из {s.stores.length} магазинов. На вашем счёте {fmtMoney(s.wallet)}. Игра продолжается: можно расти дальше и экспериментировать с правилами.
      </p>
      <div className="mt-4 flex justify-end">
        <Button variant="primary" onClick={onClose}>
          Продолжить
        </Button>
      </div>
    </Modal>
  )
}
