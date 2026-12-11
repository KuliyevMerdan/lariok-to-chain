import { CheckCircle2, Circle, Flag, Lock, Store as StoreIcon, Trophy } from 'lucide-react'
import { DISTRICTS, GOAL, STAGES, UPGRADE } from '../../engine/catalog'
import { openStore, openStoreChecks, upgradeChecks, upgradeToShop, type Check } from '../../engine/engine'
import { fmtMoney } from '../../engine/money'
import type { StageId } from '../../engine/types'
import { useGame } from '../../state/gameStore'
import { Badge, Button, Card, cx } from '../kit'

export function GrowthTab({ onOpened }: { onOpened: (storeId: string) => void }) {
  const g = useGame()
  const s = g.state
  const up = upgradeChecks(s)

  const doUpgrade = () => {
    const r = g.act((st) => upgradeToShop(st))
    if (r.ok) g.toast('Ларёк стал магазином! Новые товары появились на «Складе» — закажите их или включите правило автозаказа.', 'ok')
    else g.toast(r.error, 'error')
  }
  const doOpen = (districtId: string) => {
    const r = g.act((st) => openStore(st, districtId))
    if (r.ok) {
      g.toast(`Открыт ${r.value.name}`, 'ok', 'Склад пустой: закажите товар или включите правило на все точки.')
      onOpened(r.value.id)
    } else g.toast(r.error, 'error')
  }

  const goalStores = Math.min(1, s.stores.length / GOAL.stores)
  const goalWallet = Math.min(1, Math.max(0, s.wallet) / GOAL.wallet)

  return (
    <div className="flex flex-col gap-4">
      <Card title="Путь: ларёк → магазин → сеть" icon={<Flag size={17} className="text-tomato" />}>
        <ol className="grid gap-3 md:grid-cols-3">
          {([1, 2, 3] as StageId[]).map((id) => {
            const done = s.stage > id
            const cur = s.stage === id
            return (
              <li key={id} className={cx('rounded-2xl border-2 p-3', cur ? 'border-tomato bg-tomato-soft/40' : done ? 'border-mint/40 bg-mint-soft/40' : 'border-line bg-paper/60')}>
                <div className="flex items-center gap-2">
                  <span className="text-2xl">{id === 1 ? '🏚️' : id === 2 ? '🏪' : '🏬'}</span>
                  <div>
                    <div className="text-[11px] font-semibold text-muted uppercase">Этап {id}</div>
                    <div className="font-extrabold">{STAGES[id].name}</div>
                  </div>
                  <span className="ml-auto">{done ? <Badge tone="ok">пройден</Badge> : cur ? <Badge tone="tomato">сейчас</Badge> : <Lock size={15} className="text-faint" />}</span>
                </div>
                <ul className="mt-2 list-disc pl-5 text-[13px] text-ink/80">
                  {STAGES[id].unlocks.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ol>
      </Card>

      {s.stage === 1 && (
        <Card title="Расширить ларёк до магазина" subtitle="Ремонт оплачивается из кассы. После расширения: больше покупателей, 14 товаров, склад на 1 200 шт, кассир продаёт сам.">
          <Checks checks={up.checks} />
          <Button className="mt-3" variant="primary" disabled={!up.ok} onClick={doUpgrade}>
            Расширить за {fmtMoney(UPGRADE.cost)}
          </Button>
        </Card>
      )}

      {s.stage >= 2 && (
        <Card title="Открыть новую точку" icon={<StoreIcon size={17} className="text-tomato" />} subtitle="В каждом районе свой спрос, аренда и поток людей. Касса и правила — общие на всю сеть.">
          <div className="grid gap-3 md:grid-cols-3">
            {DISTRICTS.filter((d) => d.id !== 'stop').map((d) => {
              const c = openStoreChecks(s, d.id)
              const opened = s.stores.find((x) => x.districtId === d.id)
              return (
                <div key={d.id} className={cx('flex flex-col rounded-2xl border p-3', opened ? 'border-mint/40 bg-mint-soft/30' : 'border-line bg-white')}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-extrabold">{d.name}</div>
                    {opened && <Badge tone="ok">открыт</Badge>}
                  </div>
                  <p className="mt-1 text-[13px] text-muted">{d.description}</p>
                  <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[12px]">
                    <dt className="text-muted">Открытие</dt>
                    <dd className="num text-right font-semibold">{fmtMoney(d.openCost)}</dd>
                    <dt className="text-muted">Аренда + з/п в день</dt>
                    <dd className="num text-right font-semibold">{fmtMoney(d.rentPerDay + d.salaryPerDay)}</dd>
                    <dt className="text-muted">Поток людей</dt>
                    <dd className="num text-right font-semibold">×{d.trafficScale}</dd>
                    <dt className="text-muted">Склад</dt>
                    <dd className="num text-right font-semibold">{d.capacity} шт</dd>
                  </dl>
                  {!opened && (
                    <>
                      <div className="mt-2 flex-1">
                        <Checks checks={c.checks.filter((x) => !x.ok)} compact />
                      </div>
                      <Button className="mt-2" variant="primary" size="sm" disabled={!c.ok} onClick={() => doOpen(d.id)}>
                        Открыть
                      </Button>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </Card>
      )}

      <Card title="Цель игры" icon={<Trophy size={17} className="text-mustard" />} subtitle={`Сеть из ${GOAL.stores} магазинов и ${fmtMoney(GOAL.wallet)} на вашем личном счёте`}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Progress label={`Магазинов: ${s.stores.length} из ${GOAL.stores}`} v={goalStores} />
          <Progress label={`Личные деньги: ${fmtMoney(s.wallet)} из ${fmtMoney(GOAL.wallet)}`} v={goalWallet} />
        </div>
        {s.goalReached && <p className="mt-2 font-bold text-mint">🏆 Цель достигнута! Можно продолжать играть.</p>}
        <p className="mt-2 text-[12px] text-muted">Личные деньги пополняются, только когда вы забираете их из кассы (кнопка «Забрать / вложить» вверху).</p>
      </Card>
    </div>
  )
}

function Checks({ checks, compact }: { checks: Check[]; compact?: boolean }) {
  if (compact && !checks.length) return <p className="text-[12px] font-semibold text-mint">Все условия выполнены</p>
  return (
    <ul className={cx('flex flex-col', compact ? 'gap-1 text-[12px]' : 'gap-1.5 text-[14px]')}>
      {checks.map((c) => (
        <li key={c.label} className="flex items-start gap-2">
          {c.ok ? <CheckCircle2 size={compact ? 14 : 17} className="mt-0.5 shrink-0 text-mint" /> : <Circle size={compact ? 14 : 17} className="mt-0.5 shrink-0 text-faint" />}
          <span>
            {c.label} <span className={cx('num', c.ok ? 'text-mint' : 'text-muted')}>· {c.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

function Progress({ label, v }: { label: string; v: number }) {
  return (
    <div>
      <div className="mb-1 text-[13px] font-semibold">{label}</div>
      <div className="h-3 overflow-hidden rounded-full bg-paper ring-1 ring-line">
        <div className="h-full rounded-full bg-gradient-to-r from-mustard to-tomato transition-all" style={{ width: `${v * 100}%` }} />
      </div>
    </div>
  )
}
