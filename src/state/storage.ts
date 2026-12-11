import { lowerBoundDay } from '../engine/reports'
import type { GameState, Operation } from '../engine/types'

/**
 * Persistence in the browser's IndexedDB (database "lariok-to-chain", object store "kv"):
 *   meta      — the whole game state except the journal
 *   ops:<day> — operations of one game day
 * The journal is append-only, so a save rewrites only the days that got new operations.
 */
const DB_NAME = 'lariok-to-chain'
const STORE = 'kv'
const META = 'meta'

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  return dbPromise
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

export function toMeta(s: GameState): Omit<GameState, 'ops' | 'visuals' | 'fast'> {
  const { ops: _ops, visuals: _v, fast: _f, ...meta } = s
  return meta
}

/** Writes meta and the op chunks of every day that has operations after `fromIndex`. */
export async function saveGame(s: GameState, fromIndex: number): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  const kv = tx.objectStore(STORE)
  kv.put(toMeta(s), META)
  const days = new Set<number>()
  for (let i = Math.max(0, fromIndex); i < s.ops.length; i++) days.add(s.ops[i].day)
  for (const day of days) {
    const a = lowerBoundDay(s.ops, day)
    const b = lowerBoundDay(s.ops, day + 1)
    kv.put(s.ops.slice(a, b), `ops:${day}`)
  }
  await done(tx)
}

export async function loadGame(): Promise<GameState | null> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readonly')
  const kv = tx.objectStore(STORE)
  const metaReq = kv.get(META)
  const chunks: { day: number; ops: Operation[] }[] = []
  const cursorReq = kv.openCursor()
  cursorReq.onsuccess = () => {
    const c = cursorReq.result
    if (!c) return
    const key = String(c.key)
    if (key.startsWith('ops:')) chunks.push({ day: Number(key.slice(4)), ops: c.value as Operation[] })
    c.continue()
  }
  await done(tx)
  const meta = metaReq.result as Omit<GameState, 'ops'> | undefined
  if (!meta || meta.version !== 1) return null
  chunks.sort((a, b) => a.day - b.day)
  const ops = chunks.flatMap((c) => c.ops)
  return { ...meta, ops, visuals: [] }
}

export async function clearGame(): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).clear()
  await done(tx)
}
