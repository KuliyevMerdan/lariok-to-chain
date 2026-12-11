import { Bot, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { listedProducts } from '../../engine/demand'
import { addRule, deleteRule, onOrderUnits, ruleThresholds, rulesForStore, updateRule, type RuleInput } from '../../engine/engine'
import { initialThresholds } from '../../engine/forecast'
import { fmtNum } from '../../engine/money'
import { stamp } from '../../engine/time'
import type { Rule, Store } from '../../engine/types'
import { useGame } from '../../state/gameStore'
import { Alert, Badge, Button, Card, cx, Empty, Explain, Field, inputCls, Segmented, Toggle } from '../kit'

const NEW_RULE: RuleInput = { name: 'Дозаказ при низком остатке', storeId: 'all', productIds: 'all', mode: 'adaptive', reorderPoint: 10, orderUpTo: 40, enabled: true }

export function AutomationTab({ store }: { store: Store }) {
  const g = useGame()
  const s = g.state
  const [editing, setEditing] = useState<{ id: string | null; input: RuleInput } | null>(null)
  const [logFilter, setLogFilter] = useState<'all' | 'auto' | 'auto_skip'>('all')

  const log = s.autoLog.filter((e) => logFilter === 'all' || e.kind === logFilter).slice(-120).reverse()

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="Правила автозаказа"
        icon={<Bot size={17} className="text-auto" />}
        subtitle="Правило проверяет остатки после каждой продажи и утром. Если товара мало — само заказывает поставку."
        actions={
          <Button variant="auto" size="sm" icon={<Plus size={14} />} onClick={() => setEditing({ id: null, input: { ...NEW_RULE, name: s.rules.length ? `Правило ${s.rules.length + 1}` : NEW_RULE.name } })}>
            Новое правило
          </Button>
        }
      >
        <Explain tone="auto">
          <b>Условие:</b> остаток + уже заказанное ≤ <b>порог</b> → заказать до уровня <b>«заказать до»</b> (округляется до упаковок). Все товары одной проверки едут одной машиной, а товары,
          которые почти дошли до порога, докладываются «заодно», чтобы не платить за доставку дважды. Если денег или места мало, сначала заказывается то, что кончится раньше. Правило не тратит
          деньги, отложенные на вечернюю аренду и зарплату, и не заказывает по одной упаковке, когда денег впритык.
          <br />
          <b>Пороги:</b> «фиксированные» — числа, которые вы задали. «Адаптивные» — считаются из прогноза спроса (вкладка «Адаптация») и меняются по мере накопления продаж.
        </Explain>

        {editing && <RuleEditor key={editing.id ?? 'new'} id={editing.id} initial={editing.input} onClose={() => setEditing(null)} />}

        <div className="mt-3 flex flex-col gap-2">
          {s.rules.length === 0 && !editing && <Empty icon={<Bot size={26} />} title="Правил пока нет" hint="Создайте правило — и магазин начнёт сам следить за остатками." />}
          {s.rules.map((r) => (
            <RuleCard key={r.id} rule={r} onEdit={() => setEditing({ id: r.id, input: { name: r.name, storeId: r.storeId, productIds: r.productIds, mode: r.mode, reorderPoint: r.reorderPoint, orderUpTo: r.orderUpTo, enabled: r.enabled } })} />
          ))}
        </div>
      </Card>

      <Card title={`Что правила видят сейчас · ${store.name}`} subtitle="Пороги для каждого товара и что произойдёт при следующей проверке">
        <PreviewTable store={store} />
      </Card>

      <Card
        title="Журнал автоматизации"
        subtitle="Когда правило сработало, почему и что изменило. Пропуски тоже записываются."
        actions={
          <Segmented
            size="sm"
            value={logFilter}
            onChange={setLogFilter}
            options={[
              { value: 'all', label: 'Все' },
              { value: 'auto', label: 'Заказы' },
              { value: 'auto_skip', label: 'Пропуски' },
            ]}
          />
        }
      >
        {log.length === 0 ? (
          <Empty title="Записей пока нет" hint="Когда правило закажет товар или не сможет этого сделать, здесь появится запись." />
        ) : (
          <ul className="flex max-h-[420px] flex-col gap-1.5 overflow-auto pr-1 scrollbar-thin">
            {log.map((e) => (
              <li key={e.id} className={cx('rounded-xl border px-3 py-2 text-[13px]', e.kind === 'auto' ? 'border-auto/20 bg-auto-soft/40' : 'border-mustard/30 bg-mustard-soft/50')}>
                <div className="mb-0.5 flex items-center gap-2 text-[11px] text-muted">
                  <span className="num">{stamp(e.t)}</span>
                  <Badge tone={e.kind === 'auto' ? 'auto' : 'warn'}>{e.kind === 'auto' ? 'сработало' : 'пропуск'}</Badge>
                </div>
                {e.text}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function RuleCard({ rule, onEdit }: { rule: Rule; onEdit: () => void }) {
  const g = useGame()
  const s = g.state
  const storeName = rule.storeId === 'all' ? 'все точки' : (s.stores.find((x) => x.id === rule.storeId)?.name ?? '—')
  const products = rule.productIds === 'all' ? 'все товары' : listedProducts(s).filter((p) => (rule.productIds as string[]).includes(p.id)).map((p) => p.emoji).join(' ')
  const toggle = (enabled: boolean) => g.act((st) => updateRule(st, rule.id, { ...rule, enabled }))
  return (
    <div className={cx('flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2.5', rule.enabled ? 'border-auto/25 bg-white' : 'border-line bg-paper opacity-75')}>
      <Toggle checked={rule.enabled} onChange={toggle} label={<span className="sr-only">Включено</span>} />
      <div className="min-w-0 flex-1">
        <div className="font-bold">{rule.name}</div>
        <div className="text-[12px] text-muted">
          {storeName} · {products} · {rule.mode === 'adaptive' ? <span className="font-semibold text-adapt">адаптивные пороги</span> : `порог ${rule.reorderPoint} → до ${rule.orderUpTo} шт`}
        </div>
      </div>
      <Badge tone="auto">сработало {rule.fired} раз</Badge>
      <Button size="sm" variant="ghost" icon={<Pencil size={13} />} onClick={onEdit}>
        Изменить
      </Button>
      <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => g.act((st) => deleteRule(st, rule.id))} aria-label="Удалить правило" />
    </div>
  )
}

function RuleEditor({ id, initial, onClose }: { id: string | null; initial: RuleInput; onClose: () => void }) {
  const g = useGame()
  const s = g.state
  const [r, setR] = useState<RuleInput>(initial)
  const [err, setErr] = useState<string | null>(null)
  const products = listedProducts(s)
  const set = <K extends keyof RuleInput>(k: K, v: RuleInput[K]) => setR((x) => ({ ...x, [k]: v }))
  const toggleProduct = (pid: string) => {
    const cur = r.productIds === 'all' ? products.map((p) => p.id) : r.productIds
    const next = cur.includes(pid) ? cur.filter((x) => x !== pid) : [...cur, pid]
    set('productIds', next.length === products.length ? 'all' : next)
  }
  const save = () => {
    const res = g.act((st) => (id ? updateRule(st, id, r) : addRule(st, r)))
    if (res.ok) {
      g.toast(id ? 'Правило сохранено' : `Правило «${res.value.name}» создано и уже проверило остатки`, 'ok')
      onClose()
    } else setErr(res.error)
  }
  return (
    <div className="pop-in mt-3 rounded-2xl border-2 border-auto/30 bg-auto-soft/30 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Название">
          <input className={inputCls} value={r.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Где работает">
          <select className={inputCls} value={r.storeId} onChange={(e) => set('storeId', e.target.value)}>
            <option value="all">Все точки (и будущие)</option>
            {s.stores.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="mt-3">
        <div className="mb-1 text-[13px] font-semibold text-muted">Товары</div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => set('productIds', 'all')} className={cx('rounded-full border px-2.5 py-1 text-[12px] font-semibold', r.productIds === 'all' ? 'border-auto bg-auto text-white' : 'border-line bg-white')}>
            Все
          </button>
          {products.map((p) => {
            const on = r.productIds === 'all' || r.productIds.includes(p.id)
            return (
              <button key={p.id} type="button" onClick={() => toggleProduct(p.id)} className={cx('rounded-full border px-2.5 py-1 text-[12px] font-semibold', on ? 'border-auto/40 bg-auto-soft text-auto' : 'border-line bg-white text-muted')}>
                {p.emoji} {p.name}
              </button>
            )
          })}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Field label="Пороги">
          <Segmented
            value={r.mode}
            onChange={(v) => set('mode', v)}
            options={[
              { value: 'adaptive', label: 'Адаптивные (по прогнозу)' },
              { value: 'fixed', label: 'Фиксированные' },
            ]}
          />
        </Field>
        {r.mode === 'fixed' && (
          <>
            <Field label="Порог, шт" hint="остаток + в пути ≤ порога">
              <input className={cx(inputCls, 'num w-24')} type="number" min={0} value={r.reorderPoint} onChange={(e) => set('reorderPoint', Math.floor(Number(e.target.value)))} />
            </Field>
            <Field label="Заказать до, шт">
              <input className={cx(inputCls, 'num w-24')} type="number" min={1} value={r.orderUpTo} onChange={(e) => set('orderUpTo', Math.floor(Number(e.target.value)))} />
            </Field>
          </>
        )}
        {r.mode === 'adaptive' && (
          <p className="max-w-md text-[12px] text-muted">
            Порог = прогноз × {s.adaptation.params.safetyDays} дн + {s.adaptation.params.safetyMad} × отклонение; заказ до прогноз × {s.adaptation.params.coverDays} дн. Коэффициенты меняются во
            вкладке «Адаптация».
          </p>
        )}
      </div>
      {err && (
        <div className="mt-3">
          <Alert title={err} onClose={() => setErr(null)} />
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <Button variant="auto" onClick={save}>
          {id ? 'Сохранить' : 'Создать правило'}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Отмена
        </Button>
      </div>
    </div>
  )
}

function PreviewTable({ store }: { store: Store }) {
  const g = useGame()
  const s = g.state
  const rules = rulesForStore(s, store.id)
  const products = listedProducts(s)
  if (!rules.length) return <p className="text-[13px] text-muted">Для этой точки нет включённых правил.</p>
  return (
    <div className="-mx-4 overflow-x-auto scrollbar-thin">
      <table className="w-full min-w-[640px] text-[13px]">
        <thead>
          <tr className="border-y border-line bg-paper/70 text-left text-[11px] font-semibold text-muted uppercase">
            <th className="py-2 pl-4">Товар</th>
            <th>Правило</th>
            <th className="text-right">Остаток + в пути</th>
            <th className="text-right">Порог</th>
            <th className="text-right">Заказать до</th>
            <th className="text-right" title="Те же пороги по оценке поставщика, без обучения">
              Без обучения
            </th>
            <th className="pr-4 pl-3">Статус</th>
          </tr>
        </thead>
        <tbody>
          {products.map((p) => {
            const rule = rules.find((r) => r.productIds === 'all' || r.productIds.includes(p.id))
            if (!rule) return null
            const th = ruleThresholds(s, rule, store, p.id)
            const init = rule.mode === 'adaptive' ? initialThresholds(s, store, p.id) : null
            const stock = store.stock[p.id]?.qty ?? 0
            const on = onOrderUnits(s, store.id, p.id)
            const pos = stock + on
            const fire = pos <= th.reorderPoint
            return (
              <tr key={p.id} className="border-b border-line/60">
                <td className="py-1.5 pl-4">
                  {p.emoji} {p.name}
                </td>
                <td className="text-muted">{rule.name}</td>
                <td className="num text-right">
                  {stock}
                  {on > 0 && <span className="text-auto"> + {on}</span>}
                </td>
                <td className="num text-right font-semibold">{th.reorderPoint}</td>
                <td className="num text-right">{th.orderUpTo}</td>
                <td className="num text-right text-faint">{init ? `${init.reorderPoint} / ${init.orderUpTo}` : '—'}</td>
                <td className="pr-4 pl-3">
                  {fire ? <Badge tone="warn">ниже порога — закажет</Badge> : on > 0 ? <Badge tone="auto">ждёт поставку</Badge> : <Badge tone="ok">в норме</Badge>}
                  {Number.isFinite(th.forecast) && <span className="num ml-2 text-[11px] text-adapt">прогноз {fmtNum(th.forecast, 1)}/д</span>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
