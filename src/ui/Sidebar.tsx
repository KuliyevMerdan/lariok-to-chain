import { CheckCircle2, Circle, ListChecks } from 'lucide-react'
import { useState } from 'react'
import { stamp } from '../engine/time'
import type { EventKind, QuestId } from '../engine/types'
import { useGame } from '../state/gameStore'
import { cx, Segmented } from './kit'

export type TabId = 'products' | 'deliveries' | 'ops' | 'reports' | 'auto' | 'adapt' | 'growth'

/** The reviewer's check scenario as an in-game checklist. */
export const QUESTS: { id: QuestId; title: string; hint: string; tab?: TabId }[] = [
  { id: 'accept', title: 'Принять поставку', hint: 'Утром у ларька ждёт машина — нажмите «Принять поставку».', tab: 'deliveries' },
  { id: 'sale', title: 'Совершить продажу', hint: 'Запустите время ▶ — покупатели придут сами — или продайте вручную на «Складе».', tab: 'products' },
  { id: 'order', title: 'Заказать товар', hint: 'Соберите заказ на «Складе»: машина приедет через 2 часа.', tab: 'products' },
  { id: 'price', title: 'Изменить цену', hint: 'Дороже — больше маржа, но меньше покупают.', tab: 'products' },
  { id: 'rule', title: 'Настроить автозаказ', hint: 'Правило само дозаказывает товар при низком остатке.', tab: 'auto' },
  { id: 'fastforward', title: 'Сгенерировать много операций', hint: 'Кнопки «+7 д» / «+30 д» вверху.' },
  { id: 'reconcile', title: 'Сверить итоги с журналом', hint: '«Отчёты» → «Сверить сейчас».', tab: 'reports' },
  { id: 'withdraw', title: 'Забрать деньги себе', hint: 'Кнопка «Забрать / вложить» вверху.' },
  { id: 'upgrade', title: 'Расширить ларёк до магазина', hint: 'Условия во вкладке «Развитие».', tab: 'growth' },
  { id: 'chain', title: 'Открыть вторую точку', hint: 'Сеть магазинов в разных районах.', tab: 'growth' },
]

const KIND_STYLE: Partial<Record<EventKind, string>> = {
  sale: 'border-l-mint',
  lost: 'border-l-bad',
  delivery: 'border-l-mustard',
  auto: 'border-l-auto',
  auto_skip: 'border-l-mustard',
  stage: 'border-l-tomato bg-tomato-soft/40',
  day: 'border-l-ink',
  warn: 'border-l-bad bg-bad-soft/40',
  money: 'border-l-adapt',
  adapt: 'border-l-adapt',
  info: 'border-l-line-strong',
}

type FeedFilter = 'important' | 'all'

export function Sidebar({ onTab }: { onTab: (t: TabId) => void }) {
  const g = useGame()
  const s = g.state
  const [filter, setFilter] = useState<FeedFilter>('important')
  const done = QUESTS.filter((q) => s.quests[q.id]).length
  const events = s.events.filter((e) => filter === 'all' || (e.kind !== 'sale' && e.kind !== 'lost')).slice(-80).reverse()

  return (
    <aside className="flex flex-col gap-4">
      <section className="card px-4 py-3.5">
        <h3 className="flex items-center gap-2 text-[15px] font-extrabold">
          <ListChecks size={17} className="text-tomato" /> Задания
          <span className="num ml-auto text-[12px] font-semibold text-muted">
            {done}/{QUESTS.length}
          </span>
        </h3>
        <div className="mt-2 mb-2 h-1.5 overflow-hidden rounded-full bg-paper">
          <div className="h-full rounded-full bg-mint transition-all" style={{ width: `${(done / QUESTS.length) * 100}%` }} />
        </div>
        <ul className="flex flex-col gap-0.5">
          {QUESTS.map((q) => {
            const ok = !!s.quests[q.id]
            return (
              <li key={q.id}>
                <button
                  type="button"
                  disabled={!q.tab}
                  onClick={() => q.tab && onTab(q.tab)}
                  className={cx('flex w-full items-start gap-2 rounded-lg px-1.5 py-1 text-left text-[13px]', q.tab && 'hover:bg-paper', ok && 'opacity-60')}
                >
                  {ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-mint" /> : <Circle size={16} className="mt-0.5 shrink-0 text-faint" />}
                  <span>
                    <span className={cx('font-semibold', ok && 'line-through')}>{q.title}</span>
                    {!ok && <span className="block text-[12px] text-muted">{q.hint}</span>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="card flex min-h-0 flex-col px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-extrabold">Лента событий</h3>
          <Segmented
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'important', label: 'Главное' },
              { value: 'all', label: 'Все' },
            ]}
          />
        </div>
        <ul className="mt-2 flex max-h-[520px] flex-col gap-1 overflow-auto pr-1 scrollbar-thin" aria-live="polite">
          {events.length === 0 && <li className="py-4 text-center text-[13px] text-muted">Пока тихо</li>}
          {events.map((e) => (
            <li key={e.id} className={cx('rounded-r-lg border-l-[3px] px-2 py-1 text-[12.5px] leading-snug', KIND_STYLE[e.kind] ?? 'border-l-line')}>
              <span className="num mr-1.5 text-[11px] text-faint">{stamp(e.t)}</span>
              {e.text}
            </li>
          ))}
        </ul>
      </section>
    </aside>
  )
}
