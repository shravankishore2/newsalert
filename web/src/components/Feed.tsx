import { useEffect, useMemo, useState } from 'react'
import { api, fmtTime, pct, type Alert, type Me } from '../api'
import { moveShelf } from '../details'
import { companyName } from '../news'
import { Move } from './Bits'
import { DayList, type Row } from './Columns'
import Link from './Link'
import { CompanySearch, Select } from './Pickers'

type Filters = { sector: string; direction: '' | 'up' | 'down'; q: string; symbol: string }
const EMPTY: Filters = { sector: '', direction: '', q: '', symbol: '' }

function matches(a: Alert, f: Filters) {
  if (f.sector && a.sector !== f.sector) return false
  if (f.symbol && a.symbol !== f.symbol) return false
  if (f.direction && (a.direction > 0 ? 'up' : 'down') !== f.direction) return false
  if (f.q) {
    const q = f.q.toLowerCase()
    const hay = [a.symbol, a.name, ...a.news.map((n) => n.headline)].join(' ').toLowerCase()
    if (!hay.includes(q)) return false
  }
  return true
}

/** Why the move got through the filters, from the stored numbers. */
function why(a: Alert, indexName: string) {
  const r = a.reasons
  const parts: string[] = []
  if (r.corr) parts.push(a.residual !== null
    ? `${pct(a.residual)} without ${indexName}'s share.`
    : `Moves independently of ${indexName} (${pct(a.index_move)}).`)
  if (r.ma) parts.push(`Trend agrees (${pct(r.ma.fast_move as number)}).`)
  return parts.join(' ') || 'Filters were off.'
}

/** The price-moves list (its view tabs are passed in so all three views share one toolbar). */
export default function Feed({ me, pushed, views }: { me: Me; pushed: Alert[]; views: React.ReactNode }) {
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const [cleared, setCleared] = useState(0)          // remounts the search box, which owns its text
  const [items, setItems] = useState<Alert[]>([])
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [baseline, setBaseline] = useState(0) // highest id known when the current filter was applied

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    api.alerts({ ...filters, limit: 50 }).then((r) => {
      if (cancelled) return
      setItems(r.items)
      setMore(r.more)
      setBaseline(Math.max(0, ...r.items.map((a) => a.id), ...pushed.map((a) => a.id)))
    }).catch((e) => !cancelled && setError(String(e))).finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters])

  useEffect(() => moveShelf.put(items), [items])

  // alerts pushed after the list was loaded, matching the current filters, go on top
  const live = useMemo(() => pushed.filter((a) => a.id > baseline && matches(a, filters)), [pushed, filters, baseline])
  const fresh = useMemo(() => new Set(live.map((a) => a.id)), [live])
  const shown = useMemo(() => {
    const seen = new Set<number>()
    return [...live, ...items].filter((a) => (seen.has(a.id) ? false : (seen.add(a.id), true)))
  }, [live, items])

  async function loadMore() {
    const last = items[items.length - 1]
    if (!last) return
    const r = await api.alerts({ ...filters, before_id: last.id, limit: 50 })
    setItems((cur) => [...cur, ...r.items])
    setMore(r.more)
  }

  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))
  const active = filters.sector || filters.direction || filters.q || filters.symbol
  const tz = me.timezone
  const rows: Row[] = shown.map((a) => ({
    key: `p${a.id}`, t: a.ts, tone: a.direction > 0 ? 'pos' : 'neg', alerts: 1, strength: 0, node: (
      <article className={`pm${fresh.has(a.id) ? ' fresh' : ''}`}>
        <time className="num">{fmtTime(a.ts, tz)}</time>
        <h3 className="who"><Link to={`/alerts/${a.id}`} className="stretched">{a.symbol}</Link> <span>{companyName(a.name, a.symbol)}</span></h3>
        <span className="pm-move"><Move v={a.move} /> <span className="muted">in {Math.round((a.ts - a.ref_ts) / 60)} min</span></span>
        <p className="pm-why">{why(a, me.index_name)}</p>
        <span className="pm-news">{a.linked_news.length > 0 &&
          <Link className="above" to={`/news/${a.linked_news[0].news_alert_id}`}>{Math.round(a.linked_news[0].minutes_after)} min after news</Link>}</span>
      </article>
    ),
  }))

  return (
    <>
      <div className="toolbar">
        {views}
        <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
          <CompanySearch key={cleared} id="f-q" names={me.names} placeholder="Company or ticker" onChange={set} />
          <Select id="f-sector" label="Sector" value={filters.sector} onChange={(sector) => set({ sector })}
            options={[{ value: '', label: 'All sectors' }, ...me.sectors.map((s) => ({ value: s, label: s }))]} />
          <Select id="f-dir" label="Direction" align="right" value={filters.direction} onChange={(v) => set({ direction: v as Filters['direction'] })}
            options={[{ value: '', label: 'Up and down' }, { value: 'up', label: 'Up only' }, { value: 'down', label: 'Down only' }]} />
          {active && <button type="button" className="text-btn" onClick={() => { setFilters(EMPTY); setCleared((n) => n + 1) }}>Clear</button>}
        </form>
      </div>
      {error ? <p className="empty error">{error}</p>
        : <div className="pm-list"><DayList rows={rows} tz={tz} empty={loading ? 'Loading…' : active ? 'No price moves match these filters.'
          : 'No price moves yet. They appear here as soon as one passes the filters.'} /></div>}
      {more && <div className="more"><button className="btn" onClick={loadMore}>Load older moves</button></div>}
    </>
  )
}
