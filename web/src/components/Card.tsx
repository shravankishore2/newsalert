import type { ReactNode } from 'react'
import type { Tone } from '../news'
import { companyName } from '../news'
import { Mark, Signal } from './Bits'

type Stock = { ticker: string; name?: string; relation: string; direction: 'up' | 'down' | null; strength: 'low' | 'medium' | 'high' | null }
const toneOf = (d: Stock['direction']): Tone => (d === 'up' ? 'pos' : d === 'down' ? 'neg' : 'neu')
const MAX_OTHERS = 3

/** One alert. The order is fixed so the eye learns it: who and when, what happened, what the price did, then how
 *  strong the call is and where it came from. Everything else (timing, confidence, reasons) is on the alert's own page. */
export default function Card({ time, stock, title, summary, others = [], moves, note, source, quiet = false, fresh = false, children }: {
  time: string; stock: Stock | undefined; title: ReactNode; summary?: string | null; others?: Stock[]; moves?: ReactNode
  note?: ReactNode; source: ReactNode; quiet?: boolean; fresh?: boolean; children?: ReactNode
}) {
  const name = stock ? companyName(stock.name, stock.ticker) : ''
  const hidden = others.length - MAX_OTHERS
  return (
    <article className={`card${quiet ? ' quiet' : ''}${fresh ? ' fresh' : ''}`}>
      <div className="card-top">
        <p className="who" title={name || undefined}><strong>{stock?.ticker ?? 'Market'}</strong> <span>{name}</span></p>
        <time className="num">{time}</time>
      </div>
      <h3 className="title">{title}</h3>
      {summary && <p className="summary">{summary}</p>}
      {moves && <p className="moves">{moves}</p>}
      {note && <p className="note">{note}</p>}
      {others.length > 0 && (
        <p className="also">Also {others.slice(0, MAX_OTHERS).map((s) => (
          <span key={`${s.ticker}-${s.relation}`} title={s.relation}><Mark tone={toneOf(s.direction)} />{s.ticker}</span>
        ))}{hidden > 0 && `and ${hidden} more`}</p>
      )}
      <div className="card-foot">
        {!quiet && <Signal direction={stock?.direction ?? null} strength={stock?.strength ?? null} />}
        <span className="src">{source}</span>
      </div>
      {children}
    </article>
  )
}
