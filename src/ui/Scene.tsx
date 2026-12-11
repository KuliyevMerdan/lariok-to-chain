import { Truck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PRODUCT_BY_ID, WEATHER_INFO } from '../engine/catalog'
import { dayWeather, listedProducts } from '../engine/demand'
import { acceptDelivery, deliveryTotal } from '../engine/engine'
import { forecastToday } from '../engine/forecast'
import { fmtMoney } from '../engine/money'
import { clock, dayOf, DOW_NAMES, dowIndex } from '../engine/time'
import type { CustomerVisual, Store, Weather } from '../engine/types'
import { game, useGame } from '../state/gameStore'
import { Badge, Button, cx } from './kit'

interface Walker {
  id: number
  side: 'left' | 'right'
  door: number
  shirt: string
  skin: string
  v: CustomerVisual
  dur: number
}

const SHIRTS = ['#e4572e', '#2f6feb', '#1f8a70', '#f2a93b', '#7b5cd6', '#d94f8a', '#3a3a3a', '#5aa9e6']
const SKINS = ['#f5d0b5', '#e8b796', '#c98f6b', '#8d5a3b', '#f1c9a5']
const MAX_WALKERS = 6

const SKY: Record<Weather | 'night', [string, string]> = {
  hot: ['#ffd27a', '#fff4d8'],
  normal: ['#bcd8ea', '#eef4f6'],
  rain: ['#8da2b4', '#cfd8df'],
  night: ['#1d2742', '#3b4a6b'],
}

const FACADE: Record<string, { wall: string; trim: string; awning: [string, string] }> = {
  stop: { wall: '#f4e3c3', trim: '#c9772f', awning: ['#e4572e', '#fff4e6'] },
  sleep: { wall: '#dfe9d8', trim: '#4f8a5b', awning: ['#1f8a70', '#f2fbf6'] },
  station: { wall: '#e3e0f2', trim: '#5b54a6', awning: ['#2f6feb', '#eef3ff'] },
  center: { wall: '#ece6dc', trim: '#3a3a3a', awning: ['#2a2118', '#f2a93b'] },
}

let walkerSeq = 1

export function Scene({ store }: { store: Store }) {
  const g = useGame()
  const s = g.state
  const [walkers, setWalkers] = useState<Walker[]>([])
  const storeRef = useRef(store.id)
  storeRef.current = store.id

  useEffect(() => {
    let raf = 0
    const loop = () => {
      const vs = game.drainVisuals()
      if (vs.length) {
        const speed = game.speed || 1
        const dur = speed >= 10 ? 2.4 : speed >= 3 ? 3.2 : 4.6
        const fresh: Walker[] = []
        for (const v of vs) {
          if (v.kind !== 'customer' || v.storeId !== storeRef.current) continue
          fresh.push({
            id: walkerSeq++,
            side: Math.random() < 0.5 ? 'left' : 'right',
            door: 36 + Math.random() * 28,
            shirt: SHIRTS[Math.floor(Math.random() * SHIRTS.length)],
            skin: SKINS[Math.floor(Math.random() * SKINS.length)],
            v,
            dur,
          })
        }
        if (fresh.length) {
          setWalkers((w) => [...w, ...fresh].slice(-MAX_WALKERS))
          for (const f of fresh) setTimeout(() => setWalkers((w) => w.filter((x) => x.id !== f.id)), f.dur * 1000 + 100)
        }
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  useEffect(() => setWalkers([]), [store.id])

  const day = dayOf(s.t)
  const weather = dayWeather(s, day)
  const night = s.phase === 'closed'
  const sky = SKY[night ? 'night' : weather]
  const facade = FACADE[store.districtId] ?? FACADE.stop
  const stats = s.daily[day]?.[store.id]
  const waiting = s.deliveries.filter((d) => d.storeId === store.id && d.status === 'arrived')
  const inTransit = s.deliveries.filter((d) => d.storeId === store.id && d.status === 'in_transit')
  const products = listedProducts(s)
  const isKiosk = store.kind === 'kiosk'

  const accept = (id: number, partial = false) => {
    const res = g.act((st) => acceptDelivery(st, id, { partial }))
    if (res.ok) g.toast(`Поставка принята: +${res.value.lines.reduce((a, l) => a + l.qty, 0)} шт, ${fmtMoney(res.value.cashDelta)}`, 'ok')
    else g.toast(res.error, 'error', res.hint)
  }

  return (
    <div className="card relative overflow-hidden p-0">
      <div className="relative h-[230px] sm:h-[270px]">
        <svg viewBox="0 0 960 300" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 h-full w-full" aria-hidden>
          <defs>
            <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={sky[0]} />
              <stop offset="1" stopColor={sky[1]} />
            </linearGradient>
            <pattern id="awning" width="40" height="40" patternUnits="userSpaceOnUse">
              <rect width="20" height="40" fill={facade.awning[0]} />
              <rect x="20" width="20" height="40" fill={facade.awning[1]} />
            </pattern>
          </defs>
          <rect width="960" height="300" fill="url(#sky)" />
          {/* sun / moon / clouds */}
          {night ? (
            <g>
              <circle cx="820" cy="60" r="22" fill="#f6efd2" />
              <circle cx="830" cy="54" r="20" fill={sky[0]} />
              {[120, 260, 420, 610, 700, 900].map((x, i) => (
                <circle key={x} cx={x} cy={30 + ((i * 37) % 60)} r="1.6" fill="#fff" opacity="0.8" />
              ))}
            </g>
          ) : weather === 'hot' ? (
            <circle cx="820" cy="62" r="34" fill="#ffb627" opacity="0.9" />
          ) : (
            <g fill={weather === 'rain' ? '#7d8d9b' : '#ffffff'} opacity={weather === 'rain' ? 0.9 : 0.85}>
              <ellipse cx="180" cy="62" rx="60" ry="18" />
              <ellipse cx="220" cy="50" rx="42" ry="20" />
              <ellipse cx="760" cy="76" rx="70" ry="20" />
              <ellipse cx="805" cy="62" rx="44" ry="20" />
            </g>
          )}
          {/* far city */}
          <g fill={night ? '#2a3555' : '#d9cfbf'} opacity="0.75">
            <rect x="20" y="120" width="70" height="120" />
            <rect x="100" y="95" width="55" height="145" />
            <rect x="760" y="105" width="60" height="135" />
            <rect x="830" y="130" width="90" height="110" />
            <rect x="925" y="90" width="40" height="150" />
          </g>
          {/* ground */}
          <rect y="238" width="960" height="62" fill={night ? '#3d3b45' : '#d8c9ae'} />
          <rect y="238" width="960" height="5" fill={night ? '#4a4852' : '#cbb994'} />
          {Array.from({ length: 24 }).map((_, i) => (
            <rect key={i} x={i * 42} y="262" width="2" height="38" fill={night ? '#35333c' : '#cdbd9f'} />
          ))}
          {/* park tree + bus stop for the first location */}
          {store.districtId === 'stop' && (
            <g>
              <rect x="128" y="170" width="10" height="70" fill="#7a5537" />
              <circle cx="133" cy="160" r="34" fill={night ? '#2f4a3a' : '#5d9b5a'} />
              <circle cx="110" cy="176" r="22" fill={night ? '#2f4a3a' : '#6aab66'} />
              <rect x="230" y="150" width="4" height="90" fill="#555" />
              <rect x="214" y="140" width="36" height="22" rx="4" fill="#2f6feb" />
              <text x="232" y="156" textAnchor="middle" fontSize="12" fill="#fff" fontWeight="700">
                А
              </text>
            </g>
          )}
          {isKiosk ? <Kiosk facade={facade} night={night} /> : <Shop facade={facade} night={night} name={store.name} />}
          <Shelves store={store} isKiosk={isKiosk} />
          {night && <rect width="960" height="300" fill="#0e1428" opacity="0.28" />}
        </svg>

        {weather === 'rain' && !night && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-60">
            {Array.from({ length: 36 }).map((_, i) => (
              <span
                key={i}
                className="rain-drop absolute h-3 w-px bg-[#5d7286]"
                style={{ left: `${(i * 97) % 100}%`, top: `${(i * 53) % 90}%`, animationDelay: `${(i % 6) * 0.1}s` }}
              />
            ))}
          </div>
        )}

        {/* customers */}
        {walkers.map((w) => (
          <div
            key={w.id}
            className="walker"
            style={{
              animationName: w.side === 'left' ? 'walk-left' : 'walk-right',
              animationDuration: `${w.dur}s`,
              ['--door' as string]: `${w.door}%`,
              ['--dur' as string]: `${w.dur}s`,
            }}
          >
            <div className="bubble flex items-center gap-0.5 rounded-xl border border-line bg-white px-1.5 py-0.5 text-[15px] shadow-md">
              {w.v.items.map((it, i) => (
                <span key={i} className={cx('relative', !it.ok && 'opacity-40 grayscale')}>
                  {it.emoji}
                  {!it.ok && <span className="absolute inset-0 flex items-center justify-center text-[13px] font-black text-bad">✕</span>}
                </span>
              ))}
              {w.v.amount === 0 && <span className="ml-0.5">😞</span>}
            </div>
            {w.v.amount > 0 && <div className="coin num text-[12px] font-extrabold text-mint">+{fmtMoney(w.v.amount)}</div>}
            <Person shirt={w.shirt} skin={w.skin} flip={w.side === 'right'} />
          </div>
        ))}

        {/* truck waiting for acceptance */}
        {waiting.length > 0 && (
          <div className="truck-in absolute right-[3%] bottom-[8%] flex flex-col items-end gap-2">
            <Button variant="primary" size="sm" className="pulse" onClick={() => accept(waiting[0].id)} icon={<Truck size={15} />}>
              Принять поставку №{waiting[0].id} · {fmtMoney(deliveryTotal(waiting[0]))}
            </Button>
            {s.cash < deliveryTotal(waiting[0]) && (
              <Button size="sm" onClick={() => accept(waiting[0].id, true)}>
                Принять частично
              </Button>
            )}
            <TruckIcon />
          </div>
        )}

        {/* HUD */}
        <div className="absolute inset-x-2.5 top-2.5 flex flex-wrap items-start justify-between gap-1.5 text-[12px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="num rounded-full bg-white/90 px-2.5 py-1 font-bold shadow-sm">
              {night ? '🌙 Закрыто' : `🕐 ${clock(s.t)}`}
              <span className="hidden sm:inline">
                {' '}
                · {DOW_NAMES[dowIndex(day)]} · {WEATHER_INFO[weather].emoji} {WEATHER_INFO[weather].name}
              </span>
            </span>
            {inTransit.length > 0 && (
              <span className="rounded-full bg-white/90 px-2.5 py-1 font-semibold text-auto shadow-sm" title="Поставки в пути">
                🚚 {inTransit.length}
                <span className="hidden sm:inline"> в пути · ближайшая в {clock(Math.min(...inTransit.map((d) => d.arrivesAt)))}</span>
              </span>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-1.5">
            <span className="num rounded-full bg-white/90 px-2.5 py-1 font-bold text-mint shadow-sm">
              <span className="hidden sm:inline">Сегодня </span>
              {fmtMoney(stats?.revenue ?? 0, { sign: true })}
            </span>
            <span className="num rounded-full bg-white/90 px-2.5 py-1 font-semibold shadow-sm" title="Покупателей сегодня">
              👥 {stats?.customers ?? 0}
            </span>
            {(stats?.lostCustomers ?? 0) > 0 && (
              <span className="num rounded-full bg-white/90 px-2.5 py-1 font-semibold text-bad shadow-sm" title="Ушли без покупки: нужного товара не было">
                😞 {stats?.lostCustomers}
              </span>
            )}
          </div>
        </div>
        {s.phase === 'open' && game.speed === 0 && !s.gameOver && (
          <div className="absolute bottom-3 left-3">
            <Badge tone="warn">⏸ Пауза — нажмите ▶ вверху</Badge>
          </div>
        )}
      </div>
      <Legend store={store} products={products.length} />
    </div>
  )
}

function Legend({ store, products }: { store: Store; products: number }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-paper/60 px-4 py-2 text-[12px] text-muted">
      <span className="font-semibold text-ink">{store.name}</span>
      <span>{products} товаров на витрине</span>
      <span className="flex items-center gap-1">
        <i className="inline-block h-2 w-2 rounded-full bg-mint" /> запаса на день+
      </span>
      <span className="flex items-center gap-1">
        <i className="inline-block h-2 w-2 rounded-full bg-mustard" /> мало
      </span>
      <span className="flex items-center gap-1">
        <i className="inline-block h-2 w-2 rounded-full bg-bad" /> почти нет / нет
      </span>
    </div>
  )
}

function Person({ shirt, skin, flip }: { shirt: string; skin: string; flip: boolean }) {
  return (
    <div className="person relative mx-auto h-[58px] w-[34px]" style={{ transform: flip ? 'scaleX(-1)' : undefined }}>
      <div className="absolute top-0 left-1/2 h-[15px] w-[15px] -translate-x-1/2 rounded-full" style={{ background: skin }} />
      <div className="absolute top-[14px] left-1/2 h-[24px] w-[22px] -translate-x-1/2 rounded-t-[10px] rounded-b-[4px]" style={{ background: shirt }} />
      <div className="absolute top-[37px] left-[10px] h-[20px] w-[6px] rounded-b bg-[#33302c]" />
      <div className="absolute top-[37px] left-[18px] h-[20px] w-[6px] rounded-b bg-[#33302c]" />
    </div>
  )
}

function TruckIcon() {
  return (
    <svg width="150" height="70" viewBox="0 0 150 70" aria-hidden>
      <rect x="2" y="8" width="92" height="44" rx="5" fill="#fffdf8" stroke="#2a2118" strokeWidth="2.5" />
      <text x="48" y="36" textAnchor="middle" fontSize="13" fontWeight="800" fill="#e4572e">
        ПОСТАВКА
      </text>
      <path d="M94 20 h28 l18 18 v14 h-46 z" fill="#f2a93b" stroke="#2a2118" strokeWidth="2.5" />
      <rect x="104" y="25" width="16" height="12" rx="2" fill="#cfe6f5" />
      <circle cx="26" cy="56" r="9" fill="#2a2118" />
      <circle cx="26" cy="56" r="3.5" fill="#ddd" />
      <circle cx="118" cy="56" r="9" fill="#2a2118" />
      <circle cx="118" cy="56" r="3.5" fill="#ddd" />
    </svg>
  )
}

function Kiosk({ facade, night }: { facade: (typeof FACADE)[string]; night: boolean }) {
  return (
    <g>
      <rect x="370" y="110" width="220" height="130" rx="6" fill={facade.wall} stroke="#2a2118" strokeWidth="3" />
      {/* awning with scallops */}
      <rect x="356" y="92" width="248" height="34" fill="url(#awning)" stroke="#2a2118" strokeWidth="3" />
      {Array.from({ length: 8 }).map((_, i) => (
        <path key={i} d={`M${356 + i * 31} 126 q15.5 16 31 0`} fill={i % 2 ? facade.awning[1] : facade.awning[0]} stroke="#2a2118" strokeWidth="2" />
      ))}
      <rect x="388" y="58" width="184" height="30" rx="8" fill="#2a2118" />
      <text x="480" y="79" textAnchor="middle" fontSize="16" fontWeight="800" fill="#f2a93b" letterSpacing="1">
        ЛАРЁК «У ПАРКА»
      </text>
      {/* window */}
      <rect x="392" y="140" width="176" height="66" rx="4" fill={night ? '#ffe9a8' : '#e8f3f8'} stroke="#2a2118" strokeWidth="2.5" />
      <rect x="384" y="204" width="192" height="10" rx="3" fill={facade.trim} stroke="#2a2118" strokeWidth="2" />
      {night && (
        <g>
          <rect x="428" y="168" width="104" height="24" rx="5" fill="#c0392b" />
          <text x="480" y="185" textAnchor="middle" fontSize="13" fontWeight="800" fill="#fff">
            ЗАКРЫТО
          </text>
        </g>
      )}
    </g>
  )
}

function Shop({ facade, night, name }: { facade: (typeof FACADE)[string]; night: boolean; name: string }) {
  const label = name.replace(/^Магазин\s*/, '').toUpperCase()
  return (
    <g>
      <rect x="290" y="96" width="380" height="144" fill={facade.wall} stroke="#2a2118" strokeWidth="3" />
      <rect x="290" y="60" width="380" height="40" fill="#2a2118" />
      <text x="480" y="87" textAnchor="middle" fontSize="17" fontWeight="800" fill="#f2a93b" letterSpacing="1">
        МАГАЗИН {label.length > 22 ? label.slice(0, 21) + '…' : label}
      </text>
      <rect x="282" y="100" width="396" height="22" fill="url(#awning)" stroke="#2a2118" strokeWidth="2.5" />
      {Array.from({ length: 13 }).map((_, i) => (
        <path key={i} d={`M${282 + i * 30.5} 122 q15.2 12 30.5 0`} fill={i % 2 ? facade.awning[1] : facade.awning[0]} stroke="#2a2118" strokeWidth="1.8" />
      ))}
      {/* windows */}
      <rect x="306" y="136" width="140" height="80" rx="3" fill={night ? '#ffe9a8' : '#e8f3f8'} stroke="#2a2118" strokeWidth="2.5" />
      <rect x="514" y="136" width="140" height="80" rx="3" fill={night ? '#ffe9a8' : '#e8f3f8'} stroke="#2a2118" strokeWidth="2.5" />
      {/* door */}
      <rect x="456" y="140" width="48" height="100" rx="3" fill={night ? '#5a4632' : facade.trim} stroke="#2a2118" strokeWidth="2.5" />
      <circle cx="496" cy="192" r="3" fill="#f2a93b" />
      {night && (
        <g>
          <rect x="452" y="150" width="56" height="20" rx="4" fill="#c0392b" />
          <text x="480" y="164" textAnchor="middle" fontSize="10" fontWeight="800" fill="#fff">
            ЗАКРЫТО
          </text>
        </g>
      )}
    </g>
  )
}

/** product emojis in the window with a colored bar: how many days of stock are left */
function Shelves({ store, isKiosk }: { store: Store; isKiosk: boolean }) {
  const s = game.state
  const products = listedProducts(s)
  const slots: { x: number; y: number }[] = []
  if (isKiosk) {
    products.forEach((_, i) => slots.push({ x: 412 + (i % 6) * 27.5, y: 172 }))
  } else {
    products.forEach((_, i) => {
      const left = i < 7
      const j = left ? i : i - 7
      slots.push({ x: (left ? 322 : 530) + (j % 4) * 33, y: 160 + Math.floor(j / 4) * 34 })
    })
  }
  return (
    <g>
      {products.map((p, i) => {
        const slot = slots[i]
        if (!slot) return null
        const qty = store.stock[p.id]?.qty ?? 0
        const f = Math.max(1, forecastToday(s, store, p.id))
        const ratio = qty / f
        const color = qty === 0 ? '#c0392b' : ratio < 0.4 ? '#c0392b' : ratio < 1 ? '#f2a93b' : '#1f8a70'
        const width = Math.min(1, ratio) * 22
        return (
          <g key={p.id} opacity={qty === 0 ? 0.35 : 1}>
            <text x={slot.x} y={slot.y} textAnchor="middle" fontSize={isKiosk ? 20 : 18}>
              {PRODUCT_BY_ID[p.id].emoji}
            </text>
            <rect x={slot.x - 11} y={slot.y + 5} width="22" height="4" rx="2" fill="#00000018" />
            <rect x={slot.x - 11} y={slot.y + 5} width={Math.max(qty > 0 ? 3 : 0, width)} height="4" rx="2" fill={color} />
          </g>
        )
      })}
    </g>
  )
}
