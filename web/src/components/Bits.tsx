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

/** Expected direction and impact in one mark: shape says which way, how many are filled says how strongly. */
export function Signal({ direction, strength }: { direction: Dir; strength: Strength }) {
  const tone = toneOf(direction)
  const n = strength ? LEVEL[strength] : 0
  const way = direction ? `Expected ${direction}` : 'No direction called'
  return (
    <span className={`signal t-${tone}`} title={`${way}${strength ? `, ${strength} impact` : ''}`}>
      <svg viewBox="0 0 34 10" aria-hidden="true">
        {[0, 1, 2].map((i) => <path key={i} d={SHAPE[tone]} transform={`translate(${i * 12} 0)`} className={i < n ? 'on' : 'off'} />)}
      </svg>
      <span className="sr-only">{way}. </span>
      {strength && <span className="signal-word">{strength[0].toUpperCase() + strength.slice(1)} impact</span>}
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
