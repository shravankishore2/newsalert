import { useEffect, useState } from 'react'
import { boards, fmtDay, fmtTime, type ActionItem, type Me, type ResultCard } from '../api'
import { companyName } from '../news'
import { Move } from './Bits'
import Gauge from './Gauge'
import { Select } from './Pickers'

const KIND_LABEL: Record<string, string> = {
  dividend: 'Dividend', bonus: 'Bonus issue', split: 'Stock split', buyback: 'Buyback', 'record date': 'Record date',
}

function fmtCr(v: number | null | undefined) {
  if (v === null || v === undefined) return '—'
  return `₹${v.toLocaleString('en-IN', { maximumFractionDigits: v >= 100 ? 0 : 1 })} cr`
}
function fmtPctPlain(v: number | null | undefined) {
  return v === null || v === undefined ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`
}
function fmtNum(v: number | null | undefined, digits = 2) {
  return v === null || v === undefined ? '—' : v.toLocaleString('en-IN', { maximumFractionDigits: digits })
}

/** The unclipped number behind the dial (the dial itself stops at its ends). */
function measured(c: ResultCard): number | null {
  if (c.gauge.value === null) return null
  if (c.gauge.mode === 'expectations') return c.expectations?.eps_surprise_pct ?? c.expectations?.revenue_surprise_pct ?? c.gauge.value
  const r = c.reaction
  const v = r?.abn_close ?? r?.abn_1h ?? r?.abn_15m
  return v === null || v === undefined ? c.gauge.value : v * 100
}

function Sources({ c }: { c: ResultCard }) {
  return <>{c.sources.filter((s) => s.url).map((s, i) => (
    <a key={i} href={s.url ?? undefined} target="_blank" rel="noopener noreferrer nofollow">{s.source === 'nse' ? 'NSE filing' : 'BusinessLine'}</a>
  ))}</>
}

function Figures({ c }: { c: ResultCard }) {
  const e = c.expectations, f = c.figures
  if (e) return (
    <table className="data mini">
      <thead><tr><th></th><th>Expected</th><th>Actual</th><th>Surprise</th></tr></thead>
      <tbody className="num">
        {(e.eps_estimate != null || e.eps_actual != null) &&
          <tr><td>EPS (₹)</td><td>{fmtNum(e.eps_estimate)}</td><td>{fmtNum(e.eps_actual)}</td><td>{fmtPctPlain(e.eps_surprise_pct)}</td></tr>}
        {(e.revenue_estimate != null || e.revenue_actual != null) &&
          <tr><td>Revenue</td><td>{fmtNum(e.revenue_estimate, 0)}</td><td>{fmtNum(e.revenue_actual, 0)}</td><td>{fmtPctPlain(e.revenue_surprise_pct)}</td></tr>}
      </tbody>
    </table>
  )
  if (f) return (
    <table className="data mini">
      <thead><tr><th>{f.period ?? 'This quarter'}</th><th>Actual</th><th>On last year</th></tr></thead>
      <tbody className="num">
        {(f.revenue_cr != null || f.revenue_yoy_pct != null) && <tr><td>Revenue</td><td>{fmtCr(f.revenue_cr)}</td><td>{fmtPctPlain(f.revenue_yoy_pct)}</td></tr>}
        {(f.profit_cr != null || f.profit_yoy_pct != null) && <tr><td>Net profit</td><td>{fmtCr(f.profit_cr)}</td><td>{fmtPctPlain(f.profit_yoy_pct)}</td></tr>}
        {(f.eps != null || f.eps_yoy_pct != null) && <tr><td>EPS</td><td>{f.eps != null ? `₹${fmtNum(f.eps)}` : '—'}</td><td>{fmtPctPlain(f.eps_yoy_pct)}</td></tr>}
      </tbody>
    </table>
  )
  return null
}

function ResultView({ c, me }: { c: ResultCard; me: Me }) {
  const tz = me.timezone
  const rx = c.reaction
  const raw = measured(c)
  const v = raw !== null && Math.abs(raw) < 0.05 ? 0 : raw
  const caption = c.gauge.mode === 'expectations'
    ? `${(c.verdict ?? 'surprise').replace(/^./, (x) => x.toUpperCase())}, against estimates` : `Stock against ${me.index_name}`
  return (
    <article className={`result-item${v === null ? ' no-dial' : ''}`}>
      {v !== null && <Gauge value={v} min={c.gauge.min} max={c.gauge.max} display={v === 0 ? '0.0%' : fmtPctPlain(v)} label={caption} />}
      <div>
        <h3 className="who"><strong>{c.ticker}</strong> <span>{companyName(c.name, c.ticker)}</span></h3>
        {c.sources.some((s) => s.source !== 'nse') && <p className="title">{c.briefing}</p>}
        <Figures c={c} />
        {rx && v !== null && (
          <p className="result steps">{([['15 min', rx.abn_15m], ['1 hour', rx.abn_1h], ['Close', rx.abn_close]] as const)
            .filter(([, x]) => x !== null).map(([k, x]) => <span key={k}><span className="muted">{k}</span> <Move v={x} /></span>)}
            {(rx.provisional || rx.t0_rule === 'next open') && <span className="muted">{[rx.t0_rule === 'next open' && 'from the next open',
              rx.provisional && 'so far'].filter(Boolean).join(', ')}</span>}</p>
        )}
        <p className="prov">{fmtDay(c.first_alert_at, tz)}, {fmtTime(c.first_alert_at, tz)}. <Sources c={c} /></p>
      </div>
    </article>
  )
}

function Actions({ items, tz, title }: { items: ActionItem[]; tz: string; title: string }) {
  if (!items.length) return null
  const on = (d: string) => fmtDay(new Date(d + 'T12:00:00+05:30').getTime() / 1000, tz)
  return (
    <div className="table-scroll"><h3>{title}</h3><table className="data">
      <thead><tr><th>Date</th><th>Company</th><th>Action</th><th>Filed</th></tr></thead>
      <tbody>
        {items.map((a, i) => (
          <tr key={i}>
            <td className="num">{a.action_date ? on(a.action_date) : <span className="muted">Not stated</span>}</td>
            <td className="who"><strong>{a.ticker}</strong> <span>{companyName(a.name, a.ticker)}</span></td>
            <td>{KIND_LABEL[a.kind] ?? a.kind}</td>
            <td className="num">{a.url
              ? <a href={a.url} target="_blank" rel="noopener noreferrer nofollow">{fmtDay(a.filed_at, tz)}, {fmtTime(a.filed_at, tz)}</a>
              : <>{fmtDay(a.filed_at, tz)}, {fmtTime(a.filed_at, tz)}</>}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  )
}

export default function Board({ me }: { me: Me }) {
  const [results, setResults] = useState<{ items: ResultCard[]; expectations_configured: boolean } | null>(null)
  const [actions, setActions] = useState<ActionItem[] | null>(null)
  const [days, setDays] = useState(7)
  const [error, setError] = useState('')
  useEffect(() => {
    boards.results(days).then(setResults).catch((e) => setError(String(e)))
    boards.actions(30).then((r) => setActions(r.items)).catch((e) => setError(String(e)))
  }, [days])
  const tz = me.timezone
  // a company gets a full entry once there is something to show for it; the rest wait in a short list
  const ready = results?.items.filter((c) => c.gauge.value !== null || c.figures || c.expectations) ?? []
  const waiting = results?.items.filter((c) => !ready.includes(c)) ?? []
  const upcoming = (actions ?? []).filter((a) => a.upcoming).sort((a, b) => (a.action_date ?? '').localeCompare(b.action_date ?? ''))
  const past = (actions ?? []).filter((a) => !a.upcoming).sort((a, b) => b.filed_at - a.filed_at)

  return (
    <>
      <div className="page-head">
        <h1>Company results</h1>
        <Select id="b-days" label="Period" align="right" base="7" value={String(days)} onChange={(v) => setDays(Number(v))}
          options={[{ value: '1', label: 'Last day' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }]} />
      </div>
      {error && <p className="empty error">{error}</p>}
      {results && !results.expectations_configured && (
        <p className="page-note">Analyst estimates aren't connected (a Finnhub key would add them). Until then, figures are compared with the same
          quarter last year when BusinessLine states them, and the dial shows how the stock moved against {me.index_name}, which isn't a verdict on the results.</p>
      )}
      <section aria-label="Results">
        {!results && !error && <p className="muted">Loading…</p>}
        {results && results.items.length === 0 && <p className="empty">No companies reported results in this period.</p>}
        <div className="result-grid">{ready.map((c) => <ResultView key={`${c.ticker}-${c.date}`} c={c} me={me} />)}</div>
        {waiting.length > 0 && (
          <>
            <h2>Filed, price reaction still to come</h2>
            <ul className="waiting">
              {waiting.map((c) => (
                <li key={`${c.ticker}-${c.date}`}>
                  <span className="who"><strong>{c.ticker}</strong> <span>{companyName(c.name, c.ticker)}</span></span>
                  <span className="prov num">{fmtDay(c.first_alert_at, tz)}, {fmtTime(c.first_alert_at, tz)} <Sources c={c} /></span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section aria-labelledby="acts">
        <h2 id="acts">Dividends, splits and buybacks</h2>
        <p className="page-note">From NSE filings in the last 30 days, matched by rules. A date appears only when the filing states one.</p>
        {actions && actions.length === 0 && <p className="empty">No corporate actions filed in the last 30 days.</p>}
        <div className="action-grid">
          <Actions items={upcoming} tz={tz} title="Coming up" />
          <Actions items={past} tz={tz} title="Passed or no date given" />
        </div>
      </section>
    </>
  )
}
