import { fmtDay, fmtTime, tzAbbr, type Me, type Status } from '../api'

/** Always visible in demo mode: nothing on screen is live. */
export default function ReplayBanner({ me, status }: { me: Me; status: Status | null }) {
  const r = status?.replay?.value
  const frac = r && r.total_minutes ? r.minutes_done / r.total_minutes : 0
  const done = Math.round(frac * 100)
  return (
    <div className="strip strip-replay" role="note" aria-label="Replay data notice">
      <span><strong>Replay, not live.</strong> Past prices from {me.dataset}, run through the real alert logic{r ? ` at ${r.speed}× speed` : ''}.
        Times are replayed market times.</span>
      {r && (
        <span className="strip-end num">
          {r.sim_ts && <span>{fmtDay(r.sim_ts, me.timezone)}, {fmtTime(r.sim_ts, me.timezone)} {tzAbbr(me.timezone)}</span>}
          <span className="progress" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={100}
            aria-label="Replay progress"><span style={{ width: `${frac * 100}%` }} /></span>
          <span>{r.finished ? 'finished' : `${done}%`}</span>
        </span>
      )}
    </div>
  )
}
