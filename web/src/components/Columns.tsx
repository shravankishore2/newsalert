import { useState, type CSSProperties, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { dayKey, fmtDay } from '../api'
import type { Sort, Tone } from '../news'
import { growColumns } from '../grow'
import { useUnderline } from '../underline'
import { Mark } from './Bits'

export type Row = { key: string; t: number; tone: Tone; alerts: number; strength: number; node: ReactNode }
const TITLES: Record<Tone, string> = { pos: 'Positive', neg: 'Negative', neu: 'Neutral' }
const NOTES: Record<Tone, string> = {
  pos: 'News read as likely to lift the share price. We now say “up” only on high-impact headlines, never on filings.',
  neg: 'News read as likely to push the share price down. We now say “down” only on high-impact headlines, never on filings.',
  neu: 'News with no clear direction for the share price.',
}
const NOTES_WITH_MOVES: Record<Tone, string> = {
  ...NOTES,
  pos: 'News read as likely to lift the share price, and sharp rises in price. We now say “up” only on high-impact headlines, never on filings.',
  neg: 'News read as likely to push the share price down, and sharp falls in price. We now say “down” only on high-impact headlines, never on filings.',
}
const TONES = ['pos', 'neg', 'neu'] as const
const SHUT_KEY = 'quantradar.collapsed'
const FIRST = 12           // how many a column shows before "Show more"
const FEW = 3              // not worth a button

function dayName(ts: number, tz: string) {
  const now = Date.now() / 1000, k = dayKey(ts, tz)
  return k === dayKey(now, tz) ? 'Today' : k === dayKey(now - 86400, tz) ? 'Yesterday' : fmtDay(ts, tz)
}

/** Newest day first; inside a day by strength of the call. Done before the column is cut short, so a strong call is never the one left out. */
function strongest(rows: Row[], tz: string) {
  return rows.map((r) => ({ r, day: dayKey(r.t, tz) }))
    .sort((a, b) => b.day.localeCompare(a.day) || b.r.strength - a.r.strength || b.r.t - a.r.t).map((x) => x.r)
}

/** Rows under a heading per day, in the order given. */
export function DayList({ rows, tz, empty }: { rows: Row[]; tz: string; empty: string }) {
  if (!rows.length) return <p className="col-empty">{empty}</p>
  const days = new Map<string, Row[]>()
  for (const r of rows) {
    const k = dayKey(r.t, tz)
    days.set(k, [...(days.get(k) ?? []), r])
  }
  return [...days].map(([k, list]) => (
    <section key={k} className="day" aria-label={dayName(list[0].t, tz)}>
      <h3 className="day-name">{dayName(list[0].t, tz)}</h3>
      <ol>
        {list.map((r) => <li key={r.key}>{r.node}</li>)}
      </ol>
    </section>
  ))
}

/** Positive and negative side by side, with everything that is neither in a narrower third column.
 *  Each folds into a thin rail that keeps its count. On phones the three become tabs. `moves`: price moves are mixed in. */
export default function Columns({ rows, tz, loading, sort, moves = false }: { rows: Row[]; tz: string; loading: boolean; sort: Sort; moves?: boolean }) {
  const [tab, setTab] = useState<Tone>('pos')
  const [all, setAll] = useState<Record<Tone, boolean>>({ pos: false, neg: false, neu: false })
  const [shut, setShut] = useState<Tone[]>(() => {
    try { return TONES.filter((k) => (localStorage.getItem(SHUT_KEY) ?? '').split(' ').includes(k)) } catch { return [] }
  })
  const row = useUnderline<HTMLDivElement>('tones', tab)
  function toggle(k: Tone) {
    const next = shut.includes(k) ? shut.filter((x) => x !== k) : [...shut, k]
    try { localStorage.setItem(SHUT_KEY, next.join(' ')) } catch { /* ignore */ }
    growColumns(() => {
      flushSync(() => setShut(next))
      document.getElementById(`fold-${k}`)?.focus({ preventScroll: true })
    })
  }
  // the button goes away once pressed, so keyboard focus moves on to the first entry it revealed
  function showRest(k: Tone, body: HTMLElement | null) {
    flushSync(() => setAll((a) => ({ ...a, [k]: true })))
    const li = body?.querySelectorAll<HTMLElement>('.day > ol > li')[FIRST]
    if (li) { li.tabIndex = -1; li.focus({ preventScroll: true }) }
  }
  const of = (k: Tone) => rows.filter((r) => r.tone === k)
  // a thread of 3 updates counts 3; blank, not 0, until the first load is in
  const count = (k: Tone) => (loading && !rows.length ? '' : of(k).reduce((n, r) => n + r.alerts, 0))

  return (
    <>
      <div ref={row} className="tabs slides" data-tone={tab} role="tablist" aria-label="Positive, negative or neither">
        {TONES.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`t-${k}`} onClick={() => setTab(k)}>
            <Mark tone={k} />{TITLES[k]} <span className="count num">{count(k)}</span>
          </button>
        ))}
      </div>
      <div className="columns" data-tab={tab} aria-busy={loading}
        style={{ '--cols': TONES.map((k) => (shut.includes(k) ? '46px' : `minmax(0, ${k === 'neu' ? 9 : 12}fr)`)).join(' ') } as CSSProperties}>
        {TONES.map((k) => {
          const list = sort === 'strong' ? strongest(of(k), tz) : of(k)
          const rest = all[k] || list.length <= FIRST + FEW ? 0 : list.length - FIRST
          return (
            <section key={k} className={`col col-${k}${shut.includes(k) ? ' is-shut' : ''}`} aria-labelledby={`h-${k}`}>
              <h2 id={`h-${k}`} className={`col-head t-${k}`}>
                <Mark tone={k} /><span className="col-title">{TITLES[k]}</span> <span className="count num">{count(k)}</span>
                <button type="button" id={`fold-${k}`} className="text-btn col-toggle" aria-expanded={!shut.includes(k)} aria-controls={`c-${k}`}
                  title={`${shut.includes(k) ? 'Show' : 'Hide'} the ${TITLES[k].toLowerCase()} column`} onClick={() => toggle(k)}>
                  {shut.includes(k) ? 'Show' : 'Hide'}<span className="sr-only"> {TITLES[k]}</span></button>
              </h2>
              <div id={`c-${k}`} className="col-body">
                <p className="col-note">{(moves ? NOTES_WITH_MOVES : NOTES)[k]}</p>
                <DayList rows={rest > 0 ? list.slice(0, FIRST) : list} tz={tz} empty={loading ? 'Loading…' : 'None.'} />
                {rest > 0 && <button type="button" className="btn show-rest" onClick={(e) => showRest(k, e.currentTarget.parentElement)}>Show {rest} more</button>}
              </div>
            </section>
          )
        })}
      </div>
    </>
  )
}
