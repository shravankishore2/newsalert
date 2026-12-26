import { useEffect, useMemo, useState } from 'react'
import { api, fmtTime, type Alert, type Me, type NewsAlert, type NewsStock } from '../api'
import { moveShelf, newsShelf } from '../details'
import { columnOf, companyName, eventLabel, leadOf, primaryStock, rankOf, SORTS, threadNews, titleOf, type Sort, type Thread } from '../news'
import { Mark, Move } from './Bits'
import Card from './Card'
import Columns, { type Row } from './Columns'
import Feed from './Feed'
import Link from './Link'
import { CompanySearch, Select } from './Pickers'
import { useUnderline } from '../underline'

type Layer = 'news' | 'both' | 'price'
type Filters = { sector: string; event_type: string; q: string; symbol: string }
const EMPTY: Filters = { sector: '', event_type: '', q: '', symbol: '' }

const LAYER_KEY = 'quantradar.layer'
function initialLayer(): Layer {
  try {
    const v = localStorage.getItem(LAYER_KEY)
    return v === 'both' || v === 'price' ? v : 'news'
  } catch { return 'news' }
}

function newsMatches(n: NewsAlert, f: Filters) {
  if (f.event_type && n.event_type !== f.event_type) return false
  if (f.sector && !n.stocks.some((s) => s.sector === f.sector)) return false
  if (f.symbol && !n.stocks.some((s) => s.ticker === f.symbol)) return false
  if (f.q) {
    const q = f.q.toLowerCase()
    const hay = [n.headline ?? '', n.summary ?? '', ...n.stocks.flatMap((s) => [s.ticker, s.name])].join(' ').toLowerCase()
    if (!hay.includes(q)) return false
  }
  return true
}

function priceMatches(a: Alert, f: Filters) {
  if (f.sector && a.sector !== f.sector) return false
  if (f.symbol && a.symbol !== f.symbol) return false
  if (f.q && ![a.symbol, a.name].join(' ').toLowerCase().includes(f.q.toLowerCase())) return false
  return true
}

/** How the stock did against the index since the alert, at the longest horizon measured so far. */
function outcome(s: NewsStock | undefined): [string, number] | null {
  if (!s) return null
  if (s.abn_close !== null) return ['by the close', s.abn_close]
  if (s.abn_1h !== null) return ['after an hour', s.abn_1h]
  return s.abn_15m !== null ? ['after 15 min', s.abn_15m] : null
}

function NewsCard({ thread, me, fresh }: { thread: Thread; me: Me; fresh: boolean }) {
  const [open, setOpen] = useState(false)
  const n = leadOf(thread)
  const tz = me.timezone
  const p = primaryStock(n)
  const quiet = columnOf(n) === 'neu'
  const done = outcome(p)
  const rest = thread.items.filter((t) => t !== n)
  const moves = [
    ...(done && !quiet ? [<span key="o"><Move v={done[1]} /> vs {me.index_name} {done[0]}</span>] : []),
    ...n.linked_price_alerts.map((x) => <span key={x.id}><Move v={x.move} /> move {Math.round(x.minutes_after)} min later</span>),
  ]
  return (
    <Card time={fmtTime(n.created_at, tz)} stock={p} quiet={quiet} fresh={fresh}
      title={<Link to={`/news/${n.id}`} className="stretched">{titleOf(n)}</Link>}
      summary={quiet ? null : n.summary ?? (n.classifier === 'gemini' && p?.called ? p.reason : null)}
      others={n.stocks.filter((s) => s.ticker !== p?.ticker)} moves={moves.length ? moves : null}
      source={n.source === 'nse' ? 'NSE filing' : 'BusinessLine'}>
      {rest.length > 0 && (
        <div className="thread above">
          <button type="button" className="text-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? 'Hide' : 'Show'} {rest.length} other update{rest.length > 1 ? 's' : ''}
          </button>
          {open && (
            <ol>
              {rest.map((t) => (
                <li key={t.id}><time className="num">{fmtTime(t.created_at, tz)}</time> {primaryStock(t)?.called && <><Mark tone={columnOf(t)} />
                  <span className="sr-only">Expected {primaryStock(t)?.direction}: </span></>}<Link to={`/news/${t.id}`}>{titleOf(t)}</Link></li>
              ))}
            </ol>
          )}
        </div>
      )}
    </Card>
  )
}

function PriceCard({ a, me }: { a: Alert; me: Me }) {
  return (
    <Card time={fmtTime(a.ts, me.timezone)} source="Price move"
      stock={{ ticker: a.symbol, name: a.name, relation: 'direct', direction: a.move > 0 ? 'up' : 'down', strength: null, called: false }}
      title={<Link to={`/alerts/${a.id}`} className="stretched">
        {a.move > 0 ? 'Up' : 'Down'} {Math.abs(a.move * 100).toFixed(2)}% in {Math.round((a.ts - a.ref_ts) / 60)} min</Link>}
      moves={a.linked_news.length > 0 ? <span>{Math.round(a.linked_news[0].minutes_after)} min after news on the stock</span> : null} />
  )
}

export default function NewsFeed({ me, pushedNews, pushedPrice }: { me: Me; pushedNews: NewsAlert[]; pushedPrice: Alert[] }) {
  const [layer, setLayerState] = useState<Layer>(initialLayer)
  const setLayer = (l: Layer) => { setLayerState(l); try { localStorage.setItem(LAYER_KEY, l) } catch { /* ignore */ } }
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const [cleared, setCleared] = useState(0)          // remounts the search box, which owns its text
  const [sort, setSort] = useState<Sort>('new')
  const [news, setNews] = useState<NewsAlert[]>([])
  const [price, setPrice] = useState<Alert[]>([])
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [base, setBase] = useState({ news: 0, price: 0 })

  useEffect(() => {
    if (layer === 'price') return
    let cancelled = false
    setLoading(true)
    setError('')
    const q = { sector: filters.sector, q: filters.q, symbol: filters.symbol, limit: 80 }
    Promise.all([
      api.news({ ...q, event_type: filters.event_type }),
      layer === 'both' && !filters.event_type ? api.alerts(q) : Promise.resolve({ items: [] as Alert[], more: false }),
    ]).then(([n, p]) => {
      if (cancelled) return
      setNews(n.items)
      setPrice(p.items)
      setMore(n.more)
      setBase({
        news: Math.max(0, ...n.items.map((x) => x.id), ...pushedNews.map((x) => x.id)),
        price: Math.max(0, ...p.items.map((x) => x.id), ...pushedPrice.map((x) => x.id)),
      })
    }).catch((e) => !cancelled && setError(String(e))).finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, layer])

  useEffect(() => { newsShelf.put(news); newsShelf.put(pushedNews); moveShelf.put(price); moveShelf.put(pushedPrice) }, [news, pushedNews, price, pushedPrice])

  const liveNews = useMemo(() => pushedNews.filter((n) => n.id > base.news && newsMatches(n, filters)), [pushedNews, base, filters])
  const livePrice = useMemo(() => layer === 'both' && !filters.event_type
    ? pushedPrice.filter((a) => a.id > base.price && priceMatches(a, filters)) : [], [pushedPrice, base, filters, layer])
  const freshIds = useMemo(() => new Set(liveNews.map((n) => n.id)), [liveNews])

  const rows: Row[] = useMemo(() => {
    const seenN = new Set<number>(), seenP = new Set<number>()
    const allNews: NewsAlert[] = []
    for (const n of [...liveNews, ...news]) if (!seenN.has(n.id)) { seenN.add(n.id); allNews.push(n) }
    const out: Row[] = threadNews(allNews).map((th) => {
      const n = leadOf(th)
      return { key: th.key, t: n.created_at, tone: columnOf(n), alerts: th.items.length, strength: rankOf(n),
        node: <NewsCard thread={th} me={me} fresh={th.items.some((x) => freshIds.has(x.id))} /> }
    })
    for (const a of [...livePrice, ...price]) if (!seenP.has(a.id)) {
      seenP.add(a.id)
      out.push({ key: `p${a.id}`, t: a.ts, tone: a.direction > 0 ? 'pos' : 'neg', alerts: 0, strength: 0, node: <PriceCard a={a} me={me} /> })
    }
    return out.sort((x, y) => y.t - x.t)
  }, [liveNews, news, livePrice, price, freshIds, me])

  async function loadMore() {
    const last = news[news.length - 1]
    if (!last) return
    const r = await api.news({ ...filters, before_id: last.id, limit: 80 })
    setNews((cur) => [...cur, ...r.items])
    setMore(r.more)
  }

  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))
  const active = filters.sector || filters.event_type || filters.q || filters.symbol

  const row = useUnderline<HTMLDivElement>('views', layer)
  const views = (
    <div ref={row} className="views slides" role="group" aria-label="What to show">
      {([['news', 'News'], ['price', 'Price moves'], ['both', 'Both']] as const).map(([k, label]) => (
        <button key={k} type="button" data-bold={label} aria-pressed={layer === k} onClick={() => setLayer(k)}>{label}</button>
      ))}
    </div>
  )
  if (layer === 'price') return <><h1 className="sr-only">Price moves</h1><Feed me={me} pushed={pushedPrice} views={views} /></>

  return (
    <>
      <h1 className="sr-only">News alerts</h1>
      <div className="toolbar">
        {views}
        <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
          <CompanySearch key={cleared} id="n-q" names={me.names} placeholder="Company, ticker or headline" onChange={set} />
          <Select id="n-sector" label="Sector" value={filters.sector} onChange={(sector) => set({ sector })}
            options={[{ value: '', label: 'All sectors' }, ...me.sectors.map((s) => ({ value: s, label: s }))]} />
          <Select id="n-event" label="Event" align="right" value={filters.event_type} onChange={(event_type) => set({ event_type })}
            options={[{ value: '', label: 'All events' }, ...me.event_types.map((s) => ({ value: s, label: eventLabel(s) }))]} />
        </form>
        <Select id="n-sort" label="Sort" align="right" className="sort" value={sort} options={SORTS} onChange={(v) => setSort(v as Sort)} />
      </div>
      {active && <p className="active-filters">
        Filtered by {[filters.symbol && companyName(me.names[filters.symbol], filters.symbol) || filters.symbol, filters.q && `“${filters.q}”`, filters.sector, filters.event_type && eventLabel(filters.event_type)].filter(Boolean).join(', ')}.{' '}
        <button type="button" className="text-btn" onClick={() => { setFilters(EMPTY); setCleared((n) => n + 1) }}>Clear filters</button></p>}
      <p className="sr-only" aria-live="polite">{liveNews.length > 0 && `${liveNews.length} new alert${liveNews.length > 1 ? 's' : ''}`}</p>
      {layer === 'both' && filters.event_type && <p className="muted">Price moves are hidden while an event filter is set.</p>}
      {error ? <p className="empty error">{error}</p>
        : !loading && rows.length === 0 ? (
          <p className="empty">{active ? 'No alerts match this search.'
            : 'No news alerts yet. They appear here as soon as a filing or headline is classified.'}</p>
        ) : <Columns rows={rows} tz={me.timezone} loading={loading} sort={sort} moves={layer === 'both' && !filters.event_type} />}
      {more && <div className="more"><button className="btn" onClick={loadMore}>Load older alerts</button></div>}
    </>
  )
}
