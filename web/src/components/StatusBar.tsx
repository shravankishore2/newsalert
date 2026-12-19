import { useEffect, useRef, useState } from 'react'
import { ago, fmtTime, tzAbbr, type Me, type Status } from '../api'
import type { Conn } from '../stream'

type Level = 'good' | 'warn' | 'bad' | 'idle'
type Check = { label: string; level: Level; value: string; detail?: string }

function checks(me: Me, status: Status | null, conn: Conn): Check[] {
  const tz = me.timezone
  const now = status?.server_time ?? 0
  const demo = me.mode === 'demo'
  const out: Check[] = []

  const c = status?.cycle
  out.push(!c ? { label: 'Last price cycle', level: 'idle', value: 'None yet' } : {
    label: 'Last price cycle', level: c.value.error ? 'bad' : c.value.failed ? 'warn' : 'good',
    value: demo && c.value.sim_ts ? `${fmtTime(c.value.sim_ts, tz)} ${tzAbbr(tz)} (replayed)` : ago(now - c.value.at),
    detail: c.value.error ? c.value.error
      : `${c.value.ok} prices${c.value.failed ? `, ${c.value.failed} missing` : ''}${c.value.alerts ? `, ${c.value.alerts} alert(s)` : ''}`,
  })

  const t = status?.token?.value
  if (!t) out.push({ label: 'Dhan token', level: 'idle', value: 'Unknown' })
  else if (t.state === 'not used') out.push({ label: 'Dhan token', level: 'idle', value: 'Not used', detail: 'Demo replays stored data' })
  else if (t.state === 'valid' && t.expires_at) {
    const left = (Date.parse(t.expires_at) / 1000 - now) / 3600
    out.push({ label: 'Dhan token', level: left < 2 ? 'warn' : 'good', value: `Valid, ${left.toFixed(1)} h left`,
      detail: t.auto_refresh ? 'Auto-refresh via TOTP' : 'Pasted token: no auto-refresh' })
  } else out.push({ label: 'Dhan token', level: 'bad', value: t.state === 'error' ? 'Error' : 'Missing', detail: t.error ?? undefined })

  const nv = status?.news?.value
  if (!nv) out.push({ label: 'News feeds', level: 'idle', value: 'Service not seen yet', detail: 'Start `newsalert news`' })
  else if (nv.replay) {
    out.push({ label: 'News (replayed)', level: 'idle',
      value: `${status?.replay?.value?.news_archive?.emitted ?? 0} of ${nv.archived_alerts ?? 0} archived`, detail: nv.note })
  } else {
    const entries = Object.entries(nv.feeds ?? {})
    const bad = entries.filter(([, v]) => v.ok === false)
    const stale = nv.last_poll_at ? now - nv.last_poll_at > 900 : true
    out.push({ label: 'News feeds', level: bad.length === entries.length && entries.length ? 'bad' : bad.length || stale ? 'warn' : 'good',
      value: nv.last_poll_at ? `Polled ${ago(now - nv.last_poll_at)}` : 'Not polled yet',
      detail: [bad.length ? `${bad.length}/${entries.length} feeds failing: ${bad.map(([k]) => k).join(', ')}` : `${entries.length} feeds ok`,
        `${nv.alerts_today ?? 0} alerts today`].join('. ') })
    const g = nv.gemini
    if (!nv.gemini_configured) out.push({ label: 'Gemini', level: 'warn', value: 'Key not set', detail: 'BusinessLine headlines stay pending' })
    else out.push({
      label: 'Gemini quota', level: g?.paused_until || nv.last_error ? 'warn' : 'good',
      value: g ? `${g.used_today}/${g.daily_cap} requests today` : '—',
      detail: [g?.paused_until ? `Paused until ${fmtTime(g.paused_until, tz)} ${tzAbbr(tz)}` : '',
        nv.pending ? `${nv.pending} headline(s) waiting` : '', nv.last_error ? `Last error: ${nv.last_error}` : ''].filter(Boolean).join('. ') || undefined,
    })
  }

  out.push({ label: 'Push channel', level: conn === 'open' ? 'good' : 'warn',
    value: conn === 'open' ? 'Connected' : conn === 'connecting' ? 'Connecting…' : 'Reconnecting…' })
  return out
}

/** One button that says whether the system is healthy; the details open under it. */
export default function StatusBar({ me, status, conn }: { me: Me; status: Status | null; conn: Conn }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const list = checks(me, status, conn)
  const worst: Level = list.some((c) => c.level === 'bad') ? 'bad' : list.some((c) => c.level === 'warn') ? 'warn' : 'good'
  const bad = list.filter((c) => c.level === 'bad').length
  const n = list.filter((c) => c.level === 'bad' || c.level === 'warn').length
  const health = worst === 'good' ? 'all OK' : `${n} ${bad ? 'problem' : 'warning'}${n > 1 ? 's' : ''}`
  const text = conn === 'open' ? <span className="health"><span className="wide-only">{me.mode === 'demo' ? 'Replay' : 'Live'}, </span>{health}</span> : conn === 'connecting' ? 'Connecting…' : 'Reconnecting…'

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey) }
  }, [open])

  return (
    <div className="sys" ref={wrap}>
      <button type="button" className={`mast-btn sys-btn is-${worst}`} aria-expanded={open} aria-controls="sys-pop"
        onClick={() => setOpen((v) => !v)}>{text}</button>
      {open && (
        <div id="sys-pop" className="sys-pop" role="dialog" aria-label="System details">
          <dl>
            {list.map((c) => (
              <div key={c.label} className={`is-${c.level}`}>
                <dt>{c.label}</dt>
                <dd>{(c.level === 'warn' || c.level === 'bad') && <span className="sys-flag">{c.level === 'bad' ? 'Problem' : 'Warning'}</span>}
                  <span className="sys-value">{c.value}</span>{c.detail && <span className="sys-detail">{c.detail}</span>}</dd>
              </div>
            ))}
          </dl>
          <p className="sys-detail">{me.dataset}</p>
        </div>
      )}
    </div>
  )
}
