import { useEffect, useMemo, useState } from 'react'
import { ago, fmtDuration, fmtTime, pct } from '../api'
import { guestApi, type GuestMeta, type GuestNews, type GuestStatus, type GuestStock } from '../guest'
import { columnOf, eventLabel, primaryStock, SORTS, strengthOf, threadNews, type Sort, type Thread } from '../news'
import { closeOnLeave } from '../stream'
import { Move } from './Bits'
import Card from './Card'
import Columns, { type Row } from './Columns'
import Market from './Market'
import { Select } from './Pickers'
import ThemeToggle from './ThemeToggle'

const REPO = 'https://github.com/shravankishore2/newsalert'

/** What happened to the price since the alert, as %: the event study once it has run, else live. */
function outcome(s: GuestStock | undefined, index: string) {
  if (!s) return null
  const done = ([['by the close', s.ret_close, s.abn_close], ['after an hour', s.ret_1h, s.abn_1h],
    ['after 15 min', s.ret_15m, s.abn_15m]] as const).find(([, r]) => r !== null)
  if (done) return <span key="o"><Move v={done[1]} /> {done[0]}{done[2] !== null && `, ${pct(done[2])} vs ${index}`}</span>
  return s.move_since_alert !== null ? <span key="o"><Move v={s.move_since_alert} /> since the alert</span> : null
}

/** How the news was read, in our own words (never the headline or the model's free text). */
function how(n: GuestNews) {
  const after = n.latency_s !== null && n.latency_s >= 0 ? `, ${fmtDuration(n.latency_s)} after publication` : ''
  return n.classifier === 'rules' ? `Read from the type of filing${after}`
    : `Gemini read the headline${n.confidence !== null ? `, ${Math.round(n.confidence * 100)}% sure` : ''}${after}`
}

function GuestCard({ th, meta, fresh }: { th: Thread<GuestNews>; meta: GuestMeta; fresh: boolean }) {
  const n = th.items[0]
  const p = primaryStock(n)
  const quiet = columnOf(n) === 'neu'
  const older = th.items.length - 1
  const done = outcome(p, meta.index_name)
  const moves = [...(done ? [done] : []),
    ...n.linked_price_moves.map((x) => <span key={`${x.symbol}-${x.minutes_after}`}><Move v={x.move} /> move {Math.round(x.minutes_after)} min later</span>)]
  return (
    <Card time={fmtTime(n.created_at, meta.timezone)} stock={p} quiet={quiet} fresh={fresh} title={eventLabel(n.event_type)}
      others={n.stocks.filter((s) => s !== p)} moves={moves.length ? moves : null}
      note={quiet && n.classifier === 'rules' ? null : <>{how(n)}{older > 0 && `. ${older} earlier update${older > 1 ? 's' : ''} within the hour`}</>}
      source={n.url ? <a href={n.url} target="_blank" rel="noopener noreferrer">Read at {n.source_name}</a>
        : n.classifier === 'rules' ? 'NSE filing' : n.source_name} />
  )
}

export default function GuestApp() {
  const [meta, setMeta] = useState<GuestMeta | null>(null)
  const [status, setStatus] = useState<GuestStatus | null>(null)
  const [news, setNews] = useState<GuestNews[] | null>(null)
  const [pushed, setPushed] = useState<GuestNews[]>([])
  const [more, setMore] = useState(false)
  const [eventType, setEventType] = useState('')
  const [sort, setSort] = useState<Sort>('new')
  const [error, setError] = useState('')
  const [live, setLive] = useState(false)

  useEffect(() => {
    document.title = 'QuantRadar, live demo'
    guestApi.meta().then((m) => { setMeta(m); setStatus(m.status) }, (e) => setError(String(e.message ?? e)))
  }, [])

  useEffect(() => {
    if (!meta) return
    let cancelled = false
    guestApi.news({ event_type: eventType, limit: 80 }).then((r) => {
      if (!cancelled) { setNews(r.items); setMore(r.more) }
    }, (e) => !cancelled && setError(String(e.message ?? e)))
    return () => { cancelled = true }
  }, [meta, eventType])

  useEffect(() => {
    if (!meta) return
    const es = new EventSource(guestApi.streamUrl())
    es.onopen = () => setLive(true)
    es.onerror = () => setLive(false)
    es.addEventListener('status', (e) => setStatus(JSON.parse((e as MessageEvent).data)))
    es.addEventListener('news', (e) => {
      const n = JSON.parse((e as MessageEvent).data) as GuestNews
      setPushed((p) => [n, ...p.filter((x) => x.id !== n.id)].slice(0, 300))
    })
    return closeOnLeave(es)
  }, [meta])

  const baseMax = useMemo(() => Math.max(0, ...(news ?? []).map((n) => n.id)), [news])
  const fresh = useMemo(() => pushed.filter((n) => n.id > baseMax && (!eventType || n.event_type === eventType)),
    [pushed, baseMax, eventType])
  const all = useMemo(() => [...fresh, ...(news ?? [])].sort((a, b) => b.created_at - a.created_at), [fresh, news])
  const freshIds = useMemo(() => new Set(fresh.map((n) => n.id)), [fresh])

  if (error) return <main className="gate"><div><p className="brand"><img src="/favicon.svg" alt="" width="28" height="28" />QuantRadar</p><p>{error}</p></div></main>
  if (!meta) return <div className="gate" aria-busy="true" />

  const rows: Row[] = threadNews(all).map((th) => ({
    key: th.key, t: th.items[0].created_at, tone: columnOf(th.items[0]), alerts: th.items.length,
    strength: strengthOf(primaryStock(th.items[0])?.strength), node: <GuestCard th={th} meta={meta} fresh={th.items.some((x) => freshIds.has(x.id))} />,
  }))
  const loadMore = async () => {
    const last = news?.[news.length - 1]
    if (!last) return
    const r = await guestApi.news({ event_type: eventType, before_id: last.id, limit: 80 })
    setNews((cur) => [...(cur ?? []), ...r.items])
    setMore(r.more)
  }
  const nv = status?.news

  return (
    <div className="app">
      <header className="mast">
        <span className="brand"><img src="/favicon.svg" alt="" width="24" height="24" />QuantRadar</span>
        <Market market={status?.market} tz={meta.timezone} />
        <div className="mast-end">
          <a className="mast-btn" href={REPO} target="_blank" rel="noopener noreferrer"><span>Code<span className="wide-only"> on GitHub</span></span></a>
          <ThemeToggle />
        </div>
      </header>
      <main className="main">
        <div className="intro">
          <h1>Which way will the news move the stock?</h1>
          <p>QuantRadar watches NSE filings and BusinessLine headlines as they come out, works out which Nifty 500 company each
            one affects, and says up or down when the impact is high. Once the session closes, it checks its calls against the price.</p>
          <p className="muted" role="note">{meta.banner}</p>
        </div>
        <div className="toolbar">
          <p className="pulse">
            {live ? <strong>Live</strong> : <strong className="is-off">Connecting…</strong>}
            {nv?.alerts_today != null && <span className="num">{nv.alerts_today} alert{nv.alerts_today === 1 ? '' : 's'} today</span>}
            {nv?.last_poll_at != null && status && <span className="num">feeds checked {ago(status.server_time - nv.last_poll_at)}</span>}
            {nv && nv.feeds_ok < nv.feeds && <span>{nv.feeds - nv.feeds_ok} of {nv.feeds} feeds down</span>}
          </p>
          <div className="filters">
            <Select id="g-event" label="Event" align="right" value={eventType} onChange={setEventType}
              options={[{ value: '', label: 'All events' }, ...meta.event_types.map((s) => ({ value: s, label: eventLabel(s) }))]} />
            <Select id="g-sort" label="Sort" align="right" value={sort} options={SORTS} onChange={(v) => setSort(v as Sort)} />
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{fresh.length > 0 && `${fresh.length} new alert${fresh.length > 1 ? 's' : ''}`}</p>
        {news && all.length === 0
          ? <p className="empty">{eventType ? 'No alerts of this kind yet.' : 'No news alerts yet. They appear here as soon as a filing or article is classified.'}</p>
          : <Columns rows={rows} tz={meta.timezone} loading={news === null} sort={sort} />}
        {more && <div className="more"><button className="btn" onClick={loadMore}>Load older alerts</button></div>}
      </main>
    </div>
  )
}
