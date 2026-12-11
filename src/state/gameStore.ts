import { useSyncExternalStore } from 'react'
import { advanceTo, createGame, startNextDay } from '../engine/engine'
import type { GameState, Visual } from '../engine/types'
import { clearGame, loadGame, saveGame } from './storage'

export type Speed = 0 | 1 | 3 | 10
/** real milliseconds per game minute at 1× (a 14-hour day ≈ 100 s) */
export const MS_PER_GAME_MINUTE = 120
const UI_FRAME_MS = 120
const SAVE_DELAY_MS = 800

export interface Toast {
  id: number
  text: string
  tone: 'ok' | 'error' | 'info'
  hint?: string
}

/**
 * Holds the mutable game state, drives the real-time loop and saves to IndexedDB.
 * React subscribes to a version counter (useSyncExternalStore).
 */
class GameStore {
  state: GameState = createGame(1)
  ready = false
  speed: Speed = 0
  version = 0
  toasts: Toast[] = []
  saveError: string | null = null

  private listeners = new Set<() => void>()
  private savedOps = 0
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private saving = false
  private lastFrame = 0
  private lastUi = 0
  private acc = 0
  private nextToastId = 1
  private dirtyUi = false

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getVersion = () => this.version

  private emit() {
    this.version++
    this.listeners.forEach((f) => f())
  }

  async init() {
    try {
      const loaded = await loadGame()
      if (loaded) {
        this.state = loaded
        this.savedOps = loaded.ops.length
      } else {
        this.state = createGame()
        this.savedOps = 0
        this.scheduleSave()
      }
    } catch (e) {
      this.saveError = 'Хранилище браузера недоступно — прогресс не сохранится'
      this.state = createGame()
    }
    this.ready = true
    this.emit()
    this.lastFrame = performance.now()
    requestAnimationFrame(this.frame)
    window.addEventListener('pagehide', () => void this.saveNow())
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void this.saveNow()
    })
  }

  /** Run a state change, re-render and schedule a save. */
  act<T>(fn: (s: GameState) => T): T {
    const r = fn(this.state)
    this.emit()
    this.scheduleSave()
    return r
  }

  setSpeed(speed: Speed) {
    this.speed = speed
    this.acc = 0
    this.emit()
  }

  nextDay() {
    this.act((s) => startNextDay(s))
  }

  toast(text: string, tone: Toast['tone'] = 'info', hint?: string) {
    const t: Toast = { id: this.nextToastId++, text, tone, hint }
    this.toasts = [...this.toasts.slice(-3), t]
    this.emit()
    setTimeout(() => {
      this.toasts = this.toasts.filter((x) => x.id !== t.id)
      this.emit()
    }, tone === 'error' ? 7000 : 4000)
  }

  dismissToast(id: number) {
    this.toasts = this.toasts.filter((x) => x.id !== id)
    this.emit()
  }

  async newGame(seed?: number) {
    this.speed = 0
    this.state = createGame(seed)
    this.savedOps = 0
    try {
      await clearGame()
    } catch {
      /* ignore */
    }
    this.emit()
    await this.saveNow()
  }

  /** visual effects produced by the engine since the last call */
  drainVisuals(): Visual[] {
    const v = this.state.visuals ?? []
    this.state.visuals = []
    return v
  }

  private frame = (now: number) => {
    const dt = Math.min(250, now - this.lastFrame)
    this.lastFrame = now
    const s = this.state
    if (this.speed > 0 && s.phase === 'open' && !s.gameOver) {
      this.acc += (dt * this.speed) / MS_PER_GAME_MINUTE
      const whole = Math.floor(this.acc)
      if (whole >= 1) {
        this.acc -= whole
        advanceTo(s, s.t + whole)
        this.dirtyUi = true
        // advanceTo may close the day (TS keeps the earlier narrowing of s.phase)
        if ((s.phase as GameState['phase']) === 'closed') {
          this.speed = 0
          this.scheduleSave()
        }
      }
    }
    if (this.dirtyUi && now - this.lastUi > UI_FRAME_MS) {
      this.lastUi = now
      this.dirtyUi = false
      this.emit()
      this.scheduleSave()
    }
    requestAnimationFrame(this.frame)
  }

  private scheduleSave() {
    if (this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      void this.saveNow()
    }, SAVE_DELAY_MS)
  }

  async saveNow() {
    if (this.saving) {
      this.scheduleSave()
      return
    }
    this.saving = true
    const from = this.savedOps
    // ops appended while the save is in flight are re-written next time (writes are idempotent)
    const upto = this.state.ops.length
    try {
      await saveGame(this.state, from)
      this.savedOps = upto
      this.saveError = null
    } catch (e) {
      this.saveError = 'Не удалось сохранить прогресс в браузере'
    } finally {
      this.saving = false
    }
  }
}

export const game = new GameStore()

export function useGame(): GameStore {
  useSyncExternalStore(game.subscribe, game.getVersion)
  return game
}
