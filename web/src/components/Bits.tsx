import { pct } from '../api'
import type { Tone } from '../news'

type Dir = 'up' | 'down' | null
type Strength = 'low' | 'medium' | 'high' | null
const LEVEL = { low: 1, medium: 2, high: 3 } as const

const SHAPE: Record<Tone, string> = {
  pos: 'M5 1.2 9.4 8.8H.6Z', neg: 'M5 8.8.6 1.2h8.8Z', neu: 'M1 4h8v2H1Z',
}
const toneOf = (d: Dir): Tone => (d === 'up' ? 'pos' : d === 'down' ? 'neg' : 'neu')

export function Mark({ tone }: { tone: Tone }) {
  return <svg className={`mark t-${tone}`} viewBox="0 0 10 10" aria-hidden="true"><path d={SHAPE[tone]} /></svg>
}

/** Impact, and the call if there is one: triangles point the way we expect the price to go, dashes mean no call. */
export function Signal({ direction, strength, called }: { direction: Dir; strength: Strength; called: boolean }) {
  if (!strength) return null
  const tone = called ? toneOf(direction) : 'neu'
  const n = LEVEL[strength]
  return (
    <span className={`signal t-${tone}`}>
      <svg viewBox="0 0 34 10" aria-hidden="true">
        {[0, 1, 2].map((i) => <path key={i} d={SHAPE[tone]} transform={`translate(${i * 12} 0)`} className={i < n ? 'on' : 'off'} />)}
      </svg>
      <span className="signal-word">{called ? <><b>Expected {direction}</b>, {strength} impact</> : `${strength[0].toUpperCase() + strength.slice(1)} impact`}</span>
    </span>
  )
}

/** A signed % move, coloured by its sign. */
export function Move({ v, digits = 2 }: { v: number | null | undefined; digits?: number }) {
  // a move that rounds to zero has no direction, so it gets no sign and no colour
  const shown = v !== null && v !== undefined && Math.abs(v * 100) < 0.5 * 10 ** -digits ? 0 : v
  const cls = !shown ? '' : shown > 0 ? ' t-pos' : ' t-neg'
  return <span className={`move num${cls}`}>{shown === 0 ? `${(0).toFixed(digits)}%` : pct(shown, digits)}</span>
}
