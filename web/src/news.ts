import type { NewsAlert } from './api'

type Impact = 'low' | 'medium' | 'high' | null
type Threadable = { id: number; created_at: number; event_type: string; stocks: { ticker: string; relation: string; strength: Impact; called: boolean }[] }
export type Tone = 'pos' | 'neg' | 'neu'

/** The company the news is about: first direct stock, else the first affected stock. */
export function primaryStock<S extends { relation: string }>(n: { stocks: S[] }): S | undefined {
  return n.stocks.find((s) => s.relation === 'direct') ?? n.stocks[0]
}

export function columnOf(n: { stocks: { relation: string; direction: 'up' | 'down' | null }[] }): Tone {
  const d = primaryStock(n)?.direction
  return d === 'up' ? 'pos' : d === 'down' ? 'neg' : 'neu'
}

/** A thread: alerts for the same headline company and event type within 60 minutes. */
export type Thread<T extends Threadable = NewsAlert> = { key: string; items: T[] }   // items newest first
const THREAD_WINDOW_S = 3600

export function threadNews<T extends Threadable>(news: T[]): Thread<T>[] {
  const sorted = [...news].sort((a, b) => b.created_at - a.created_at)
  const open = new Map<string, Thread<T>>()
  const out: Thread<T>[] = []
  for (const n of sorted) {
    const k = `${primaryStock(n)?.ticker ?? `id${n.id}`}|${n.event_type}`
    const t = open.get(k)
    // chain within the window: each older alert must be within 60 min of the thread's oldest so far
    if (t && t.items[t.items.length - 1].created_at - n.created_at <= THREAD_WINDOW_S) {
      t.items.push(n)
    } else {
      const nt = { key: `${k}|${n.id}`, items: [n] }
      open.set(k, nt)
      out.push(nt)
    }
  }
  return out
}

/** How strong the call on a stock is, 1 to 3; 0 for no call. */
export const callOf = (s: { strength: Impact; called: boolean }) => (s.called ? strengthOf(s.strength) : 0)

/** An alert's strongest call. One on its headline company counts for more than the same on another stock. */
function strongestCall(n: Threadable) {
  const p = primaryStock(n)
  return Math.max(0, ...n.stocks.map((s) => callOf(s) - (s === p ? 0 : 0.5)))
}

/** The alert a thread shows: the newest, unless an earlier one made a stronger call. A follow-up never hides a call. */
export const leadOf = <T extends Threadable>(th: Thread<T>): T =>
  th.items.reduce((best, n) => (strongestCall(n) > strongestCall(best) ? n : best))

/** Where an alert goes under "Strongest first": by impact, or by a call on another stock if that is stronger. */
export const rankOf = (n: Threadable) => Math.max(strengthOf(primaryStock(n)?.strength), strongestCall(n))

// --- wording ---------------------------------------------------------------------------

const EVENT: Record<string, string> = {
  results: 'Results', guidance: 'Guidance', 'merger/acquisition': 'Merger or acquisition',
  'order/contract win': 'Order or contract win', 'rating change': 'Rating change', 'regulatory action': 'Regulatory action',
  'fraud/legal': 'Fraud or legal case', 'management change': 'Management change', 'capital raise': 'Capital raise',
  'dividend/buyback': 'Dividend or buyback',
}
export const eventLabel = (type: string) => EVENT[type] ?? type.charAt(0).toUpperCase() + type.slice(1)

/** "Zen Technologies Ltd." -> "Zen Technologies"; nothing if it only repeats the ticker. */
export function companyName(name: string | undefined, ticker: string): string {
  const short = (name ?? '').replace(/,?\s+(Ltd\.?|Limited)$/i, '')
  return short.toUpperCase() === ticker.toUpperCase() ? '' : short
}

// Rule labels that only restate the event type.
const GENERIC_NSE_LABELS = new Set(['financial results', 'regulatory action/order', 'management change', 'order/contract win',
  'credit rating update', 'merger/acquisition filing', 'capital raise/allotment', 'fraud/default/legal filing',
  'dividend/buyback', 'guidance/outlook', 'other filing'])

/** What happened, in one line: the BusinessLine headline, or the kind of NSE filing. */
export function titleOf(n: NewsAlert): string {
  if (n.source !== 'nse') return n.headline ?? eventLabel(n.event_type)
  const t = primaryStock(n)?.ticker
  const raw = n.headline ?? ''
  const label = t && raw.startsWith(`${t}: `) ? raw.slice(t.length + 2) : raw
  return !label || GENERIC_NSE_LABELS.has(label.toLowerCase()) ? eventLabel(n.event_type) : label
}

// --- ordering ---------------------------------------------------------------------------

export type Sort = 'new' | 'strong'
export const SORTS: { value: Sort; label: string }[] = [{ value: 'new', label: 'Newest first' }, { value: 'strong', label: 'Strongest first' }]
export const strengthOf = (s: Impact | undefined) => (s ? { low: 1, medium: 2, high: 3 }[s] : 0)
