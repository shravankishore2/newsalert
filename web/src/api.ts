// Typed access to the FastAPI backend. All calls send the session cookie (same origin).

export type Reason = { passed: boolean; text: string; [k: string]: unknown }

export type NewsItem = { headline: string; source: string; url: string | null; published: string | null }

export type Alert = {
  id: number
  mode: 'live' | 'demo'
  symbol: string
  name: string
  sector: string
  ts: number
  direction: 1 | -1
  move: number
  ref_ts: number
  ref_price: number
  price: number
  index_move: number | null
  corr: number | null
  beta: number | null
  residual: number | null
  latency_ms: number | null
  news: NewsItem[]
  reasons: { ma?: Reason; corr?: Reason }
  linked_news: { news_alert_id: number; event_type: string; headline: string | null; source: string; minutes_after: number }[]
}

export type NewsStock = {
  ticker: string
  name: string
  sector: string
  relation: 'direct' | 'competitor' | 'supplier' | 'customer' | 'sector peer'
  direction: 'up' | 'down' | null
  strength: 'low' | 'medium' | 'high' | null
  called: boolean                    // we said up or down: since 19 Dec 2026 for high impact only. `direction` alone is no call
  reason: string | null              // Gemini's; left out where there was no call
  t0: number | null
  t0_rule: string | null
  abn_15m: number | null
  abn_1h: number | null
  abn_close: number | null
  evaluated_at: number | null
  eval_note: string | null
}

export type NewsAlert = {
  id: number
  item_id: number
  summary: string | null
  mode: 'live' | 'demo'
  created_at: number
  published_at: number | null
  source: 'nse' | 'businessline'
  event_type: string
  confidence: number | null
  headline: string | null
  url: string | null
  classifier: 'rules' | 'gemini'
  latency_s: number | null
  stocks: NewsStock[]
  linked_price_alerts: { id: number; symbol: string; move: number; ts: number; direction: 1 | -1; minutes_after: number }[]
}

export type NewsDetail = NewsAlert & {
  context?: { symbol: string; start: number; end: number; marker: number; prices: [number, number][]; index: [number, number][] }
}

export type AlertDetail = Alert & {
  context: { start: number; end: number; prices: [number, number][]; index: [number, number][] }
}

export type Me = {
  mode: 'live' | 'demo'
  dataset: string
  index_name: string
  currency: string
  timezone: string
  params: Record<string, number>
  sectors: string[]
  symbols: string[]
  names: Record<string, string>      // ticker -> company name
  event_types: string[]
}

type Stamped<T> = { value: T; updated_at: number } | null

export type Status = {
  mode: 'live' | 'demo'
  dataset: string
  server_time: number
  market: { open: boolean; now_ts: number | null; simulated: boolean; next_open?: string | null; timezone: string }
  cycle: Stamped<{ at: number; sim_ts?: number; ok: number; failed: number; alerts: number; error: string | null }>
  token: Stamped<{ state: string; expires_at?: string | null; auto_refresh?: boolean; error?: string | null; note?: string }>
  feeds: Stamped<Record<string, { ok: boolean | null; error: string | null; items?: number; last_ok_at?: number; note?: string }>>
  replay: Stamped<{ dataset: string; sim_ts: number | null; market_open: boolean; speed: number;
    minutes_done: number; total_minutes: number; alerts: number; finished: boolean;
    news_archive?: { alerts: number; emitted: number; days: string[] } }>
  news: Stamped<{
    replay?: boolean; archived_alerts?: number; note?: string
    last_poll_at?: number | null
    feeds?: Record<string, { ok?: boolean; error?: string | null; last_ok_at?: number; new?: number; items?: number }>
    items_today?: number; pending?: number; unclassified?: number; alerts_today?: number
    gemini_configured?: boolean
    gemini?: { model: string; used_today: number; daily_cap: number; paused_until: number | null; last_quota: Record<string, string> | null } | null
    last_error?: string | null
  }>
}

export type ResultRow = { variant: string; alerts: number; evaluable: number; false: number; n: number;
  rate: number; ci_low: number; ci_high: number }
export type ResultSection = { key: string; title: string; markdown: string; false_alert_rows: ResultRow[];
  date_range: string | null; trading_days: number | null; has_numbers: boolean
  blocked: { false: number; n: number; ci_low: number; ci_high: number } | null }

/** How many calls were right, with the range the true rate probably lies in (0 to 1). */
export type Tally = { n: number; right: number; ci_low: number | null; ci_high: number | null }
type Group = Tally & { key: string }
export type NewsPerformance = {
  waiting: number; repeats: number; days: number; first_day: string | null; last_day: string | null
  overall: Tally; since: Tally & { day: string; days: number }; before: Tally; by_time: Group[]; by_event: Group[]; by_strength: (Group & { called: boolean })[]
  latest: { id: number; ticker: string; name: string; event_type: string; direction: 'up' | 'down'; created_at: number; move: number; right: boolean }[]
  speed: { source: string; n: number; half_s: number; most_s: number }[]
}

export class Unauthorized extends Error {}

async function get<T>(path: string): Promise<T> {
  const r = await fetch(path, { credentials: 'same-origin' })
  if (r.status === 401) throw new Unauthorized()
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`)
  return r.json() as Promise<T>
}

export const api = {
  me: () => get<Me>('/api/me'),
  status: () => get<Status>('/api/status'),
  results: () => get<{ sections: ResultSection[] }>('/api/results'),
  performance: () => get<{ news: NewsPerformance | null }>('/api/performance'),
  alert: (id: number) => get<AlertDetail>(`/api/alerts/${id}`),
  newsItem: (id: number) => get<NewsDetail>(`/api/news/${id}`),
  news: (q: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') p.set(k, String(v))
    return get<{ items: NewsAlert[]; more: boolean }>(`/api/news?${p}`)
  },
  alerts: (q: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') p.set(k, String(v))
    return get<{ items: Alert[]; more: boolean }>(`/api/alerts?${p}`)
  },
  async login(password: string): Promise<{ ok: true } | { ok: false; error: string }> {
    const r = await fetch('/api/login', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
    })
    if (r.status === 204) return { ok: true }
    const body = await r.json().catch(() => ({}))
    if (r.status === 429) return { ok: false, error: `Too many attempts. Try again in ${body.retry_after ?? 60} s.` }
    return { ok: false, error: 'Wrong password.' }
  },
  logout: () => fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }),
}

// --- formatting ------------------------------------------------------------------------

export const pct = (x: number | null | undefined, digits = 2) =>
  x === null || x === undefined ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x * 100).toFixed(digits)}%`

export const money = (x: number, currency: string) =>
  `${currency}${x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export function fmtTime(ts: number, tz: string, withDate = false) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, hour: '2-digit', minute: '2-digit',
    ...(withDate ? { day: '2-digit', month: 'short', year: 'numeric' } : {}),
  }).format(new Date(ts * 1000))
}

export function tzAbbr(tz: string) {
  return tz === 'Asia/Kolkata' ? 'IST' : tz === 'America/New_York' ? 'ET' : tz
}

export function ago(seconds: number) {
  if (seconds < 0) seconds = 0
  if (seconds < 60) return `${Math.round(seconds)} s ago`
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`
  return `${(seconds / 3600).toFixed(1)} h ago`
}

export function fmtDate(ts: number, tz: string) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(ts * 1000))
}

/** The calendar day in the market's time zone, for grouping ("2026-12-19"). */
export function dayKey(ts: number, tz: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts * 1000))
}

/** "Sat 19 Dec" (the year is added only when it isn't this one). */
export function fmtDay(ts: number, tz: string) {
  const d = new Date(ts * 1000)
  const thisYear = dayKey(ts, tz).slice(0, 4) === dayKey(Date.now() / 1000, tz).slice(0, 4)
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short',
    ...(thisYear ? {} : { year: 'numeric' }) }).format(d).replace(',', '')
}

export const SOURCE_LABEL: Record<string, string> = { nse: 'NSE filing', businessline: 'BusinessLine' }

export function fmtDuration(s: number | null | undefined) {
  if (s === null || s === undefined) return '—'
  if (s < 0) return 'before publication'
  if (s < 90) return `${Math.round(s)} s`
  if (s < 5400) return `${Math.round(s / 60)} min`
  return `${(s / 3600).toFixed(1)} h`
}

// --- company boards ------------------------------------------------------------------------

export type ResultCard = {
  ticker: string; name: string; sector: string; date: string; first_alert_at: number
  sources: { source: string; headline: string | null; url: string | null; at: number; classifier: string }[]
  briefing: string
  figures: { period?: string | null; revenue_cr?: number | null; revenue_yoy_pct?: number | null; profit_cr?: number | null;
    profit_yoy_pct?: number | null; eps?: number | null; eps_yoy_pct?: number | null } | null
  expectations: { report_date: string; eps_estimate: number | null; eps_actual: number | null; revenue_estimate: number | null;
    revenue_actual: number | null; eps_surprise_pct: number | null; revenue_surprise_pct: number | null } | null
  reaction: { abn_15m: number | null; abn_1h: number | null; abn_close: number | null; t0_rule: string | null;
    provisional: boolean; note?: string | null } | null
  basis: 'expectations' | 'yoy' | 'reaction'
  basis_label: string
  verdict: string | null
  gauge: { mode: 'expectations' | 'reaction'; value: number | null; min: number; max: number; unit: string; label: string }
}

export type ActionItem = { ticker: string; name: string; sector: string; kind: string; action_date: string | null;
  label: string; url: string | null; filed_at: number; upcoming: boolean }

export const boards = {
  results: (days = 7) => get<{ items: ResultCard[]; expectations_configured: boolean }>(`/api/board/results?days=${days}`),
  actions: (days = 30) => get<{ items: ActionItem[] }>(`/api/board/actions?days=${days}`),
}
