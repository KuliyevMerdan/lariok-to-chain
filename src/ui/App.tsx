import { BarChart3, Bot, Brain, Flag, Package, ScrollText, Truck } from 'lucide-react'
import { Component, useCallback, useEffect, useState, type ReactNode } from 'react'
import { openStoreChecks, stockUnits, upgradeChecks } from '../engine/engine'
import { DISTRICTS } from '../engine/catalog'
import { fmtMoney } from '../engine/money'
import { dayOf } from '../engine/time'
import { game, useGame } from '../state/gameStore'
import { clearGame } from '../state/storage'
import { Button, cx } from './kit'
import { DaySummaryModal, GameOverModal, MoneyModal, NewGameModal, VictoryModal } from './Modals'
import { Scene } from './Scene'
import { Sidebar, type TabId } from './Sidebar'
import { AdaptationTab } from './tabs/AdaptationTab'
import { AutomationTab } from './tabs/AutomationTab'
import { DeliveriesTab } from './tabs/DeliveriesTab'
import { GrowthTab } from './tabs/GrowthTab'
import { OperationsTab } from './tabs/OperationsTab'
import { ProductsTab } from './tabs/ProductsTab'
import { ReportsTab } from './tabs/ReportsTab'
import { TopBar } from './TopBar'

export function App() {
  return (
    <ErrorBoundary>
      <Game />
    </ErrorBoundary>
  )
}

function Game() {
  const g = useGame()
  if (!g.ready) return <Loading />
  return <Main />
}

function Main() {
  const g = useGame()
  const s = g.state
  const [tab, setTab] = useState<TabId>('products')
  const [storeId, setStoreId] = useState(s.stores[0].id)
  const [focusOp, setFocusOp] = useState<number | null>(null)
  const [money, setMoney] = useState(false)
  const [newGame, setNewGame] = useState(false)
  const [summarySeen, setSummarySeen] = useState<number | null>(null)
  const [gameOverSeen, setGameOverSeen] = useState<number | null>(null)
  const [victorySeen, setVictorySeen] = useState(() => localStorage.getItem(`lariok-victory-${s.seed}`) === '1')

  const store = s.stores.find((x) => x.id === storeId) ?? s.stores[0]
  const closed = s.phase === 'closed'
  const showSummary = closed && !s.gameOver && s.lastSummary && s.lastSummary.day === dayOf(s.t) && summarySeen !== s.lastSummary.day
  const arrived = s.deliveries.filter((d) => d.status === 'arrived').length
  const canGrow = upgradeChecks(s).ok || (s.stage >= 2 && DISTRICTS.some((d) => openStoreChecks(s, d.id).ok))

  useEffect(() => {
    if (!s.stores.some((x) => x.id === storeId)) setStoreId(s.stores[0].id)
  }, [s.stores, storeId])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.code !== 'Space' || /INPUT|TEXTAREA|SELECT|BUTTON/.test(el.tagName)) return
      e.preventDefault()
      if (game.state.phase === 'open' && !game.state.gameOver) game.setSpeed(game.speed === 0 ? 1 : 0)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  const openOp = useCallback((id: number) => {
    setFocusOp(id)
    setTab('ops')
  }, [])
  const focusDone = useCallback(() => setFocusOp(null), [])

  const nextDay = () => {
    if (s.lastSummary) setSummarySeen(s.lastSummary.day)
    g.nextDay()
  }

  const tabs: { id: TabId; label: string; icon: ReactNode; badge?: number }[] = [
    { id: 'products', label: 'Склад', icon: <Package size={15} /> },
    { id: 'deliveries', label: 'Поставки', icon: <Truck size={15} />, badge: arrived },
    { id: 'ops', label: 'Операции', icon: <ScrollText size={15} /> },
    { id: 'reports', label: 'Отчёты', icon: <BarChart3 size={15} /> },
    { id: 'auto', label: 'Автоматизация', icon: <Bot size={15} /> },
    { id: 'adapt', label: 'Адаптация', icon: <Brain size={15} /> },
    { id: 'growth', label: 'Развитие', icon: <Flag size={15} />, badge: canGrow ? 1 : 0 },
  ]

  return (
    <div className="min-h-screen pb-10">
      <TopBar onMoney={() => setMoney(true)} onNewGame={() => setNewGame(true)} />
      <div className="mx-auto grid max-w-[1440px] gap-4 px-3 pt-4 sm:px-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <main className="flex min-w-0 flex-col gap-4">
          {s.stores.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin" role="tablist" aria-label="Точки сети">
              {s.stores.map((st) => {
                const today = s.daily[dayOf(s.t)]?.[st.id]
                const waiting = s.deliveries.some((d) => d.storeId === st.id && d.status === 'arrived')
                return (
                  <button
                    key={st.id}
                    type="button"
                    role="tab"
                    aria-selected={st.id === store.id}
                    onClick={() => setStoreId(st.id)}
                    className={cx(
                      'shrink-0 rounded-2xl border px-3 py-2 text-left transition',
                      st.id === store.id ? 'border-tomato bg-card shadow-sm ring-2 ring-tomato/20' : 'border-line bg-card/60 hover:bg-card',
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[13px] font-bold">
                      {st.name}
                      {waiting && <span className="h-2 w-2 rounded-full bg-tomato" title="Ждёт приёмки поставка" />}
                    </div>
                    <div className="num text-[11px] text-muted">
                      сегодня {fmtMoney(today?.revenue ?? 0)} · склад {stockUnits(st)}/{st.capacity}
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          <Scene store={store} />

          {closed && !s.gameOver && (
            <div className="card flex flex-wrap items-center justify-between gap-3 border-ink/10 bg-[#1d2742] px-4 py-3 text-white">
              <div>
                <div className="font-bold">🌙 Магазин закрыт до утра</div>
                <div className="text-[13px] opacity-80">Аренда и зарплата списаны, прогноз спроса обновлён. Изучите отчёты или откройте следующий день.</div>
              </div>
              <Button variant="primary" onClick={nextDay}>
                ☀️ Открыть день {dayOf(s.t) + 1}
              </Button>
            </div>
          )}

          <nav className="sticky top-0 z-30 -mx-3 overflow-x-auto bg-paper/90 px-3 py-1 backdrop-blur scrollbar-thin sm:static sm:mx-0 sm:bg-transparent sm:px-0 sm:py-0 sm:backdrop-blur-none" aria-label="Разделы">
            <div className="flex gap-1 rounded-2xl border border-line bg-card p-1" role="tablist">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={cx(
                    'relative flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition',
                    tab === t.id ? 'bg-ink text-white' : 'text-muted hover:bg-paper hover:text-ink',
                  )}
                >
                  {t.icon}
                  {t.label}
                  {!!t.badge && (
                    <span className="num ml-0.5 rounded-full bg-tomato px-1.5 text-[11px] text-white" title={t.id === 'growth' ? 'Можно расширяться' : undefined}>
                      {t.id === 'growth' ? '!' : t.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </nav>

          <div className="min-w-0">
            {tab === 'products' && <ProductsTab store={store} />}
            {tab === 'deliveries' && <DeliveriesTab store={store} onOpenOp={openOp} />}
            {tab === 'ops' && <OperationsTab focusOpId={focusOp} onFocusDone={focusDone} />}
            {tab === 'reports' && <ReportsTab />}
            {tab === 'auto' && <AutomationTab store={store} />}
            {tab === 'adapt' && <AdaptationTab store={store} />}
            {tab === 'growth' && <GrowthTab onOpened={setStoreId} />}
          </div>
        </main>
        <Sidebar onTab={setTab} />
      </div>

      <Toasts />
      {money && <MoneyModal onClose={() => setMoney(false)} />}
      {newGame && <NewGameModal onClose={() => setNewGame(false)} />}
      {showSummary && s.lastSummary && <DaySummaryModal sum={s.lastSummary} onClose={() => setSummarySeen(s.lastSummary!.day)} onNext={nextDay} />}
      {s.gameOver && gameOverSeen !== s.seed && <GameOverModal onClose={() => setGameOverSeen(s.seed)} />}
      {s.goalReached && !victorySeen && !s.gameOver && (
        <VictoryModal
          onClose={() => {
            localStorage.setItem(`lariok-victory-${s.seed}`, '1')
            setVictorySeen(true)
          }}
        />
      )}
    </div>
  )
}

function Toasts() {
  const g = useGame()
  return (
    <div className="pointer-events-none fixed right-3 bottom-3 left-3 z-[60] flex flex-col items-end gap-2 sm:left-auto sm:w-[380px]" aria-live="polite">
      {g.toasts.map((t) => (
        <div
          key={t.id}
          role={t.tone === 'error' ? 'alert' : 'status'}
          className={cx(
            'pop-in pointer-events-auto w-full rounded-2xl border px-3.5 py-2.5 text-[13px] shadow-lg',
            t.tone === 'ok' && 'border-mint/30 bg-white',
            t.tone === 'error' && 'border-bad/40 bg-bad-soft text-bad',
            t.tone === 'info' && 'border-line bg-white',
          )}
          onClick={() => g.dismissToast(t.id)}
        >
          <div className="font-semibold">{t.text}</div>
          {t.hint && <div className="mt-0.5 opacity-80">{t.hint}</div>}
        </div>
      ))}
    </div>
  )
}

function Loading() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-muted" role="status">
      <div className="text-5xl">🏪</div>
      <div className="text-[15px] font-semibold">Открываем ларёк…</div>
      <div className="h-1.5 w-40 overflow-hidden rounded-full bg-line">
        <div className="h-full w-1/2 animate-pulse rounded-full bg-tomato" />
      </div>
      <span className="text-[12px]">Загружаем сохранённую игру из браузера</span>
    </div>
  )
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="card max-w-md p-5">
          <h1 className="text-lg font-extrabold">Что-то сломалось</h1>
          <p className="mt-2 text-[14px] text-muted">Интерфейс упал с ошибкой. Сохранённая игра не тронута — попробуйте перезагрузить страницу.</p>
          <pre className="mt-3 max-h-40 overflow-auto rounded-xl bg-paper p-2 text-[12px] whitespace-pre-wrap">{this.state.error.message}</pre>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => location.reload()}>
              Перезагрузить
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                await clearGame().catch(() => undefined)
                location.reload()
              }}
            >
              Удалить сохранение и начать заново
            </Button>
          </div>
        </div>
      </div>
    )
  }
}
