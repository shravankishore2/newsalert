import { useEffect, useState } from 'react'
import Link from './Link'
import { fmtDay, fmtTime, money, pct, tzAbbr, type Me } from '../api'
import { moveShelf } from '../details'
import { companyName } from '../news'
import { Move } from './Bits'
import PriceChart from './PriceChart'

export default function AlertDetail({ me, id }: { me: Me; id: number }) {
  const [{ item: a }, setA] = useState(() => moveShelf.peek(id))
  const [error, setError] = useState('')

  // App renders this with key={id}, so each alert gets fresh state
  useEffect(() => { moveShelf.load(id).then((item) => setA({ item, full: true })).catch((e) => setError(String(e))) }, [id])

  const back = <Link className="back" to="/">All alerts</Link>
  if (error) return <>{back}<article className="detail" tabIndex={-1}><p className="error">{error}</p></article></>
  if (!a) return <>{back}<article className="detail" tabIndex={-1}><p className="muted">Loading…</p></article></>
  const tz = me.timezone
  const mins = Math.round((a.ts - a.ref_ts) / 60)
  const size = `${Math.abs(a.move * 100).toFixed(2)}%`

  return (
    <>{back}<article className="detail" tabIndex={-1}>
      <header className="detail-head">
        <p className="who"><strong>{a.symbol}</strong> <span>{[companyName(a.name, a.symbol), a.sector].filter(Boolean).join(', ')}</span></p>
        <h1>{a.direction > 0 ? 'Up' : 'Down'} <span className={a.direction > 0 ? 't-pos' : 't-neg'}>{size}</span> in {mins} minutes</h1>
        <p className="prov">Price alert, {fmtDay(a.ts, tz)} at {fmtTime(a.ts, tz)} {tzAbbr(tz)}{a.mode === 'demo' ? ' (replayed)' : ''}</p>
      </header>

      <dl className="facts num">
        <div><dt>Price at the alert</dt><dd>{money(a.price, me.currency)}</dd></div>
        <div><dt>{mins} minutes earlier</dt><dd>{money(a.ref_price, me.currency)}</dd></div>
        <div><dt>{me.index_name}, same window</dt><dd><Move v={a.index_move} /></dd></div>
        <div><dt>Correlation</dt><dd>{a.corr !== null ? a.corr.toFixed(2) : '—'}</dd></div>
        <div><dt>Beta</dt><dd>{a.beta !== null ? a.beta.toFixed(2) : '—'}</dd></div>
      </dl>

      <div className="split">
        <section aria-labelledby="ctx">
          <h2 id="ctx">{a.symbol} against {me.index_name}</h2>
          {!a.context ? <p className="muted filling">Loading the price chart…</p> : <PriceChart symbol={a.symbol} indexName={me.index_name} prices={a.context.prices} index={a.context.index}
            refTs={a.ref_ts} alertTs={a.ts} start={a.context.start} end={a.context.end} tz={tz} currency={me.currency} />}
        </section>
        <aside>
          <section aria-labelledby="why">
            <h2 id="why">Why it got through</h2>
            <dl className="checks">
              <dt>Big enough</dt>
              <dd>Moved {pct(a.move)} against the price {mins} minutes earlier; the threshold is ±{((me.params.move_threshold ?? 0) * 100).toFixed(1)}%.</dd>
              {a.reasons.ma && <><dt>Part of a trend</dt><dd>{a.reasons.ma.text}</dd></>}
              {a.reasons.corr && <><dt>Not just the market</dt><dd>{a.reasons.corr.text}</dd></>}
            </dl>
          </section>
          <section aria-labelledby="news">
            <h2 id="news">News at the time</h2>
            {a.news.length === 0 ? (
              <p className="secondary">{a.mode === 'demo' ? 'Replayed prices have no archived news to match.'
                : 'No NSE announcement or BusinessLine headline matched when this alert fired.'}</p>
            ) : (
              <ul className="calls">
                {a.news.map((n, i) => (
                  <li key={i}>
                    <a href={n.url ?? undefined} target="_blank" rel="noopener noreferrer nofollow">{n.headline}</a>
                    <p className="muted">{n.source}{n.published ? `, ${new Date(n.published).toLocaleString('en-GB', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' })}` : ''}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </article></>
  )
}
