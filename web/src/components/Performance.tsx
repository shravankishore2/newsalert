import { useEffect, useState, type ReactNode } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { api, fmtDay, fmtDuration, SOURCE_LABEL, type Me, type NewsPerformance, type ResultSection, type Tally } from '../api'
import { companyName, eventLabel } from '../news'
import Link from './Link'

const FEW = 10             // under this many calls a rate says nothing
const ENOUGH = 30          // the event study's own bar for judging a group
const ENOUGH_DAYS = 10
const WHEN: Record<string, string> = { '15m': 'After 15 minutes', '1h': 'After an hour', close: 'By the close' }
const IMPACT = ['high', 'medium', 'low']
const whole = (x: number) => `${Math.round(x * 100)}%`
const count = (n: number) => n.toLocaleString('en-IN')

type Loaded = { news: NewsPerformance | null; sections: ResultSection[] }
let kept: Loaded | null = null        // shown at once on coming back, then refreshed

/** "2026-06-30 09:15 IST to ..." or a list of days -> "30 Jun to 25 Sep 2026" */
function span(text: string | null | undefined) {
  const d = [...new Set((text ?? '').match(/\d{4}-\d{2}-\d{2}/g))].map((x) => new Date(`${x}T12:00:00Z`))
  if (!d.length) return ''
  const f = (x: Date, year: boolean) => x.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) })
  const a = d[0], b = d[d.length - 1]
  return a === b ? f(a, true) : `${f(a, a.getUTCFullYear() !== b.getUTCFullYear())} to ${f(b, true)}`
}

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' })

function verdict(t: Tally, days: number) {
  if (t.n < ENOUGH) return `Too few to judge: it takes at least ${ENOUGH}.`
  // Calls made on one day rise and fall together, so a few days are fewer answers than they look
  if (days < ENOUGH_DAYS) return `Too early to judge: it takes at least ${ENOUGH_DAYS} trading days.`
  if (t.ci_low! > 0.5) return 'That beats a coin flip.'
  if (t.ci_high! < 0.5) return 'That is worse than a coin flip.'
  return 'So far that is no different from flipping a coin.'
}

/** The one number a section is about, in words. */
function Headline({ rate, children }: { rate: string; children: ReactNode }) {
  return <div className="headline"><strong className="num">{rate}</strong><p>{children}</p></div>
}

/** Where the rate sits between never and always, against a coin flip. */
function Scale({ t }: { t: Tally }) {
  const at = whole(t.right / t.n)
  return (
    <div className="scale num" role="img" aria-label={`${at} right. The true rate is probably between ${whole(t.ci_low!)} and ${whole(t.ci_high!)}. A coin flip is 50%.`}>
      <div className="scale-line">
        <span className="scale-band" style={{ left: whole(t.ci_low!), right: `${100 - Math.round(t.ci_high! * 100)}%` }} />
        <span className="scale-coin" /><span className="scale-dot" style={{ left: at }} />
      </div>
      <div className="scale-ends"><span>0%, always wrong</span><span>50%, a coin flip</span><span>100%, always right</span></div>
    </div>
  )
}

type BarRow = { key: string; label: string; n: number; right: number }
function Bars({ rows, coin = false }: { rows: BarRow[]; coin?: boolean }) {
  return (
    <ul className={`bars${coin ? ' coin' : ''}`}>
      {rows.map((r) => (
        <li key={r.key} className={r.n < FEW ? 'few' : undefined}>
          <span>{r.label}</span>
          <span className="bar" aria-hidden="true"><span style={{ width: r.n ? `${(r.right / r.n) * 100}%` : 0 }} /></span>
          <span className="bars-n num">{r.n >= FEW && <strong>{whole(r.right / r.n)}</strong>} {r.n ? `${count(r.right)} of ${count(r.n)}` : 'none yet'}</span>
        </li>
      ))}
    </ul>
  )
}

export function NewsCalls({ p, me }: { p: NewsPerformance; me: Me }) {
  const t = p.overall
  const waiting = p.waiting > 0 ? ` ${count(p.waiting)} more ${p.waiting === 1 ? 'is' : 'are'} waiting for a market close.` : ''
  const rows = (g: NewsPerformance['by_event'], label: (k: string) => string) => g.map((x) => ({ ...x, label: label(x.key) }))
  return (
    <section className="perf" aria-labelledby="p-news">
      <h2 id="p-news">News calls</h2>
      {t.n > 0 ? <>
        <Headline rate={whole(t.right / t.n)}>of our high-impact calls were right: {count(t.right)} of {count(t.n)}. <b>We picked high impact because
          it did best here, so this alone proves nothing.</b></Headline>
        <Scale t={t} />
      </> : <p className="page-note">No high-impact call has been scored yet. Each is scored once the market has closed on the first day it could be acted
        on.{waiting}</p>}
      <p className="page-note">Only high-impact news gets an up or down call. {p.before.n > 0 && `Until ${day(p.since.day)} every impact got one, and ${
        whole(p.before.right / p.before.n)} of those ${count(p.before.n)} calls were right. `}The real test is the calls since {day(p.since.day)}: {p.since.n
          ? <>{count(p.since.right)} of {count(p.since.n)} right so far. <b>{verdict(p.since, p.since.days)}</b></> : 'none scored yet.'}</p>
      {t.n > 0 && <p className="page-note">When we say up, the stock has to do better than {me.index_name} from the alert to the close; when we say down,
        worse. The shaded part is where the true rate probably lies: more calls will narrow it. Counted over {p.days} trading day{p.days === 1 ? '' : 's'}
        , {span(`${p.first_day} ${p.last_day}`)}.{p.repeats > 0 ? ` ${count(p.repeats)} repeat${p.repeats === 1 ? '' : 's'} of a story already counted ${p.repeats === 1 ? 'is' : 'are'} left out.` : ''}{waiting}</p>}

      {p.by_strength.length > 0 && <>
        <div className="perf-split">
          <div>
            <h3>By impact</h3>
            <Bars coin rows={[...p.by_strength].sort((a, b) => IMPACT.indexOf(a.key) - IMPACT.indexOf(b.key))
              .map((x) => ({ ...x, label: `${eventLabel(x.key)}${x.called ? '' : ', no longer called'}` }))} />
            {t.n > 0 && <><h3>High impact, by how long you wait</h3>
              <Bars coin rows={rows(p.by_time, (k) => WHEN[k])} /></>}
          </div>
          {t.n > 0 && <div>
            <h3>High impact, by kind of news</h3>
            <Bars coin rows={rows(p.by_event, eventLabel)} />
          </div>}
        </div>
        <p className="muted">The mark in each bar is a coin flip. Grey bars have fewer than {FEW} calls, too few to mean anything.</p>
      </>}

      {p.latest.length > 0 && <>
        <h3>The latest scored calls</h3>
        <ul className="judged">
          {p.latest.map((c) => (
            <li key={`${c.id}-${c.ticker}`}>
              <span className={`verdict${c.right ? '' : ' is-wrong'}`}>
                <svg viewBox="0 0 12 12" aria-hidden="true"><path d={c.right ? 'm2 6.5 2.7 2.7L10 3.5' : 'm3 3 6 6m0-6-6 6'} /></svg>{c.right ? 'Right' : 'Wrong'}</span>
              <span className="who"><Link to={`/news/${c.id}`} className="stretched">{c.ticker}</Link> <span>{companyName(c.name, c.ticker)}</span></span>
              <span className="judged-why">{eventLabel(c.event_type)}. We said {c.direction}; it {c.move > 0 ? 'beat' : 'trailed'} {me.index_name} by {Math.abs(c.move * 100).toFixed(2)}%.</span>
              <time className="num muted">{fmtDay(c.created_at, me.timezone)}</time>
            </li>
          ))}
        </ul>
      </>}
    </section>
  )
}

/** Replayed price alerts, turned round so that longer bars are better, as everywhere on this page. */
function held(s: ResultSection) {
  const sent = s.false_alert_rows.find((r) => r.variant !== 'Without filters'), b = s.blocked
  if (!sent) return null
  return {
    sent, rate: whole(1 - sent.false / sent.n),
    rows: [{ key: 'sent', label: 'Moves we alert on', n: sent.n, right: sent.n - sent.false },
      ...(b ? [{ key: 'blocked', label: 'Moves the filters block', n: b.n, right: b.n - b.false }] : [])],
    proven: !!b && b.ci_low > sent.ci_high,
  }
}

function PriceAlerts({ sections }: { sections: ResultSection[] }) {
  const [main, ...others] = sections.flatMap((s) => { const h = held(s); return h ? [{ s, ...h }] : [] })
  if (!main) return null
  return (
    <section className="perf" aria-labelledby="p-price">
      <h2 id="p-price">Price alerts</h2>
      <Headline rate={main.rate}>of the sharp moves we alert on held: {count(main.sent.n - main.sent.false)} of {count(main.sent.n)}.{' '}
        {main.proven && <b>What the filters block gives way more often, so they are doing their job.</b>}</Headline>
      <p className="page-note">A move holds if, over the next 30 minutes, the stock never gives back more than half of it. These come from replaying past
        prices through the same code, not from live alerts.</p>
      <div className="perf-split">
        {[main, ...others].map(({ s, rows }) => (
          <div key={s.key}>
            <h3>{s.title.replace(/, index .*\)/, ')')}</h3>
            <Bars rows={rows} />
            <p className="muted">{s.trading_days && `${s.trading_days} trading days, `}{span(s.date_range)}.</p>
          </div>
        ))}
      </div>
    </section>
  )
}

/** The generated report, for anyone who wants the tables. Without scored calls its news part is only a method. */
function Report({ s }: { s: ResultSection }) {
  const bare = s.key === 'news' && s.markdown.includes('no evaluated alerts yet')
  const body = bare ? s.markdown.match(/### Method\n[\s\S]*?(?=\n### |$)/)?.[0] ?? '' : s.markdown.replace(/^## .+\n/, '')
  return (
    <details><summary>{bare ? 'How news calls are scored' : `Full report: ${s.title}`}</summary>
      <div className="prose"><Markdown remarkPlugins={[remarkGfm]}>{body.replace('### Method\n', '')}</Markdown></div></details>
  )
}

export default function Performance({ me }: { me: Me }) {
  const [data, setData] = useState(kept)
  const [error, setError] = useState('')
  useEffect(() => {
    Promise.all([api.performance(), api.results()])
      .then(([p, r]) => { kept = { news: p.news, sections: r.sections }; setData(kept) }, (e) => setError(String(e)))
  }, [])

  if (error && !data) return <p className="empty error">{error}</p>
  if (!data) return <p className="muted">Loading…</p>
  return (
    <>
      <div className="page-head"><h1>Model performance</h1></div>
      {data.news && <NewsCalls p={data.news} me={me} />}
      <PriceAlerts sections={data.sections} />
      {!!data.news?.speed.length && (
        <section className="perf" aria-labelledby="p-speed">
          <h2 id="p-speed">How fast alerts arrive</h2>
          <dl className="facts num">
            {data.news.speed.map((x) => (
              <div key={x.source}><dt>{SOURCE_LABEL[x.source] ?? x.source}</dt><dd>{fmtDuration(x.half_s)}</dd>
                <dd className="facts-note">typical; 19 in 20 within {fmtDuration(x.most_s)}</dd></div>
            ))}
          </dl>
          <p className="page-note">Counted from the moment the source published it.</p>
        </section>
      )}
      <section className="perf" aria-labelledby="p-how">
        <h2 id="p-how">Method and full numbers</h2>
        {data.sections.map((s) => <Report key={s.key} s={s} />)}
      </section>
    </>
  )
}
