/** Dial from a loss on the left to a gain on the right, filled from zero (top) to the value, with the
 *  number itself in the middle. Colour repeats what the sign and the words already say. */
type Props = { value: number; min: number; max: number; display: string; label: string }

const R = 62, CX = 76, CY = 74
function at(frac: number, r = R) {
  const a = Math.PI * (1 - frac)          // 0 -> left, 0.5 -> top, 1 -> right
  return `${(CX + r * Math.cos(a)).toFixed(2)},${(CY - r * Math.sin(a)).toFixed(2)}`
}
const arc = (f0: number, f1: number) => `M${at(f0)} A${R},${R} 0 0 1 ${at(f1)}`

export default function Gauge({ value, min, max, display, label }: Props) {
  const f = Math.max(0, Math.min(1, (value - min) / (max - min)))
  const zero = (0 - min) / (max - min)
  return (
    <figure className={`gauge t-${value > 0 ? 'pos' : value < 0 ? 'neg' : 'neu'}`}>
      <svg viewBox="0 0 152 94" role="img" aria-label={`${label}: ${display}`}>
        <path className="g-track" d={arc(0, 1)} />
        {f !== zero && <path className="g-fill" d={arc(Math.min(zero, f), Math.max(zero, f))} />}
        <path className="g-zero" d={`M${at(zero, R - 9)} L${at(zero, R + 9)}`} />
        <text className="g-num" x={CX} y={CY - 4} textAnchor="middle">{display}</text>
        <text className="g-end" x={CX - R} y={92} textAnchor="middle">{`−${Math.abs(min)}`}</text>
        <text className="g-end" x={CX + R} y={92} textAnchor="middle">{`+${max}`}</text>
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  )
}
