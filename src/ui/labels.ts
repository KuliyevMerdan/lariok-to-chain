import type { OpType, Operation, Source } from '../engine/types'

export const OP_LABEL: Record<OpType, string> = {
  initial: 'Стартовый капитал',
  sale: 'Продажа',
  purchase: 'Поставка',
  expense: 'Расход',
  withdrawal: 'Владелец забрал',
  owner_deposit: 'Владелец вложил',
  capex: 'Развитие',
  price_change: 'Цена',
}

export const OP_TONE: Record<OpType, 'neutral' | 'ok' | 'bad' | 'warn' | 'auto' | 'adapt' | 'tomato'> = {
  initial: 'neutral',
  sale: 'ok',
  purchase: 'warn',
  expense: 'bad',
  withdrawal: 'adapt',
  owner_deposit: 'adapt',
  capex: 'tomato',
  price_change: 'neutral',
}

export function opLabel(op: Operation): string {
  if (op.type === 'expense') return op.kind === 'rent' ? 'Аренда' : 'Зарплата'
  if (op.type === 'capex') return op.kind === 'upgrade' ? 'Расширение' : 'Новый магазин'
  return OP_LABEL[op.type]
}

export const SOURCE_LABEL: Record<Source, string> = {
  player: 'Вы',
  auto: 'Автоматизация',
  customer: 'Покупатель',
  system: 'Система',
}
