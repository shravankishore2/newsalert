import { useEffect, useState } from 'react'
import Link from './Link'
import { fmtDay, fmtDuration, fmtTime, tzAbbr, type Me } from '../api'
import { newsShelf } from '../details'
import { companyName, eventLabel, primaryStock, titleOf } from '../news'
import { Move, Signal } from './Bits'
import PriceChart from './PriceChart'

export default function NewsDetail({ me, id }: { me: Me; id: number }) {
  const [{ item: n, full }, setN] = useState(() => newsShelf.peek(id))
  const [error, setError] = useState('')
  // App renders this with key={id}, so each alert gets fresh state
  useEffect(() => { newsShelf.load(id).then((item) => setN({ item, full: true })).catch((e) => setError(String(e))) }, [id])

  const back = <Link className="back" to="/">All alerts</Link>
  if (error) return <>{back}<article className="detail" tabIndex={-1}><p className="error">{error}</p></article></>
  if (!n) return <>{back}<article className="detail" tabIndex={-1}><p className="muted">Loading…</p></article></>
  const tz = me.timezone
  const p = primaryStock(n)
  const filing = n.source === 'nse'
  const evaluated = n.stocks.some((s) => s.evaluated_at)

  return (
    <>{back}<article className="detail" tabIndex={-1}>
      <header className="detail-head">
        {p && <p className="who"><strong>{p.ticker}</strong> <span>{[companyName(p.name, p.ticker), p.sector].filter(Boolean).join(', ')}</span></p>}
        <h1>{titleOf(n)}</h1>
        {n.summary && <p className="lede">{n.summary}</p>}
        <p className="prov">
          {filing ? 'NSE filing' : `${eventLabel(n.event_type)}, BusinessLine`}
          {n.published_at ? `, published ${fmtDay(n.published_at, tz)} at ${fmtTime(n.published_at, tz)} ${tzAbbr(tz)}` : ', publication time unknown'}
          {n.latency_s !== null && n.latency_s >= 0 && `, alerted ${fmtDuration(n.latency_s)} later`}
          {n.mode === 'demo' && ' (replayed)'}.{' '}
          {n.url && <a href={n.url} target="_blank" rel="noopener noreferrer nofollow">{filing ? 'Open the filing on NSE' : 'Read it on BusinessLine'}</a>}
        </p>
      </header>

      <div className="split">
        {!full ? <p className="muted filling">Loading the price chart…</p> : <div>
          {'context' in n && n.context && (
            <section aria-labelledby="ctx">
              <h2 id="ctx">{n.context.symbol} against {me.index_name}</h2>
              <PriceChart symbol={n.context.symbol} indexName={me.index_name} prices={n.context.prices} index={n.context.index}
                refTs={n.context.marker} alertTs={n.context.marker} start={n.context.start} end={n.context.end}
                tz={tz} currency={me.currency} markers={[{ ts: n.context.marker, label: 'News alert' }]} baseLabel="the news alert" />
            </section>
          )}
          <section aria-labelledby="ev">
            <h2 id="ev">What happened next</h2>
            {!evaluated ? (
              <p className="secondary">Measured after the session closes: the stock's return minus {me.index_name}'s, 15 minutes and an hour after
                the alert and at the close. News from outside market hours is measured from the next open.</p>
            ) : (
              <div className="table-scroll"><table className="data">
                <caption className="sr-only">Return minus {me.index_name}</caption>
                <thead><tr><th>Minus {me.index_name}</th><th>15 min</th><th>1 hour</th><th>Close</th><th>Our call</th></tr></thead>
                <tbody>
                  {n.stocks.map((s) => (
                    <tr key={`${s.ticker}-${s.relation}-ev`}>
                      <td><strong className="tk">{s.ticker}</strong>
                        <span className="sub">{s.t0 ? `from ${fmtTime(s.t0, tz)}, ${s.t0_rule}` : s.eval_note ?? 'Not measured'}</span></td>
                      <td><Move v={s.abn_15m} /></td><td><Move v={s.abn_1h} /></td><td><Move v={s.abn_close} /></td>
                      <td>{!s.called ? 'No call' : !s.abn_close ? '—' : (s.direction === 'up') === (s.abn_close > 0) ? 'Right' : 'Wrong'}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </section>
        </div>}

        <aside>
          <section aria-labelledby="cls">
            <h2 id="cls">The call</h2>
            <ul className="calls">
              {n.stocks.map((s) => (
                <li key={`${s.ticker}-${s.relation}`}>
                  <div className="who-row"><strong className="tk">{s.ticker}</strong><Signal {...s} /></div>
                  <p>{s.direction === 'up' ? 'Positive for the stock' : s.direction === 'down' ? 'Negative for the stock' : 'Neither clearly positive nor negative'}{s.relation !== 'direct' ? `, as a ${s.relation}` : ''}.{!s.called && ' No call.'}
                    {n.classifier === 'gemini' && s.reason ? ` ${s.reason}` : ''}</p>
                </li>
              ))}
            </ul>
            {n.stocks.some((s) => s.direction && s.strength !== 'high') && <p className="secondary">{n.stocks.some((s) => s.direction && !s.called)
              ? `Only high-impact headlines get an up or down call${filing ? ', never filings' : ''}. On the rest we were `
              : 'We have since stopped calling medium and low impact, where we were '}
              <Link to="/performance">no better than a coin flip</Link>.</p>}
            <p className="secondary">{n.classifier === 'gemini'
              ? <>Gemini read the headline and feed summary{n.confidence !== null ? `, and was ${Math.round(n.confidence * 100)}% sure` : ''}.</>
              : <>Local rules matched the filing's subject. NSE text is never stored or sent to a model, and it counts as positive or negative only
                where the type of filing makes that clear.</>}</p>
          </section>
          {n.linked_price_alerts.length > 0 && (
            <section aria-labelledby="lk">
              <h2 id="lk">Price moves within the hour</h2>
              <ul className="calls">
                {n.linked_price_alerts.map((x) => (
                  <li key={x.id}><Link to={`/alerts/${x.id}`}>{x.symbol}</Link> <Move v={x.move} />, {Math.round(x.minutes_after)} min
                    after the alert</li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </article></>
  )
}
