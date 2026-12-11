/** Game time is an absolute number of minutes: day × 1440 + minute of day. Day 1 is a Monday. */
export const MIN_PER_DAY = 1440
export const OPEN = 8 * 60
export const CLOSE = 22 * 60
/** deliveries that would arrive after closing come next morning at this time */
export const MORNING_DELIVERY = 8 * 60 + 30

export const dayOf = (t: number) => Math.floor(t / MIN_PER_DAY)
export const minuteOf = (t: number) => t - dayOf(t) * MIN_PER_DAY
export const at = (day: number, minute: number) => day * MIN_PER_DAY + minute

export const DOW_NAMES = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
export const dowIndex = (day: number) => (((day - 1) % 7) + 7) % 7

export function clock(t: number): string {
  const m = minuteOf(t)
  const hh = Math.floor(m / 60)
  const mm = m % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function stamp(t: number): string {
  return `д.${dayOf(t)} ${clock(t)}`
}
