import { fmtDay, fmtTime, tzAbbr } from '../api'

type Props = { market?: { open: boolean; next_open?: string | null; now_ts?: number | null } | null; tz: string; replayed?: boolean }

/** "Market closed, opens Mon 21 Dec 09:15 IST" */
export default function Market({ market: m, tz, replayed = false }: Props) {
  if (!m) return <span className="market" />
  const next = m.next_open ? Date.parse(m.next_open) / 1000 : null
  const detail = m.open ? (m.now_ts ? `${fmtTime(m.now_ts, tz)} ${tzAbbr(tz)}` : '')
    : next ? `opens ${fmtDay(next, tz)}, ${fmtTime(next, tz)} ${tzAbbr(tz)}` : replayed ? 'between replayed sessions' : ''
  return (
    <span className={`market${m.open ? ' is-open' : ''}`}>
      <strong>Market {m.open ? 'open' : 'closed'}</strong>
      {detail && <span className="num">{detail}</span>}
    </span>
  )
}
