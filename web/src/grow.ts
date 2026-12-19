// Things grow out of what was pressed: an article out of its card (and back into it), a column out of its rail, the
// dark theme out of its button. The browser's View Transitions do the moving; this file only tells them which boxes
// before and after are the same thing. Timing and easing are in index.css, by the kind of change (data-grow).
// Where the browser can't, or the device asks for less motion, the page just changes.

const root = document.documentElement
let running: ViewTransition | null = null

function unname() {
  document.querySelectorAll<HTMLElement>('[style*="view-transition-name"]').forEach((el) => { el.style.viewTransitionName = '' })
  delete root.dataset.grow
}

/** Runs `change` between two pictures of the page. `mark` names what moves: once before, once after. */
function play(kind: 'open' | 'close' | 'columns' | 'theme', mark: (after: boolean) => void, change: () => void) {
  running?.skipTransition()
  running = null
  unname()
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change()
  mark(false)
  root.dataset.grow = kind
  const t = document.startViewTransition(() => {
    if (running === t) unname()
    change()
    if (running !== t) return                        // something else was asked for meanwhile
    root.dataset.grow = kind
    mark(true)
  })
  running = t
  t.ready.catch(() => { /* skipped, or the tab is in the background: the page has changed all the same */ })
  t.finished.finally(() => { if (running === t) { running = null; unname() } })
}

// --- card to article -----------------------------------------------------------------------

const BOX = '.card, .pm, li'
const PARTS = [['.who', 'opened-who'], ['h1, .title', 'opened-title']] as const

const onScreen = (el: Element) => {
  const r = el.getBoundingClientRect()
  return r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(el).visibility === 'visible'
}

/** The link to `href` that can be seen right now. */
export const linkTo = (href: string) =>
  [...document.querySelectorAll<HTMLElement>(`.main a[href="${href}"]`)].find(onScreen) ?? null
const article = () => document.querySelector<HTMLElement>('.detail')

function name(box: HTMLElement, parts: readonly (readonly [string, string])[]) {
  box.style.viewTransitionName = 'opened'
  for (const [part, as] of parts) box.querySelector<HTMLElement>(part)!.style.viewTransitionName = as
  const mast = document.querySelector<HTMLElement>('.mast')
  if (mast && onScreen(mast)) mast.style.viewTransitionName = 'mast'
}

/** Swaps the page as a growing card: `opens` is the article being opened, `closes` the one being left. */
export function grow({ opens, closes }: { opens: string | null; closes: string | null }, change: () => void) {
  const from = opens ? linkTo(opens)?.closest<HTMLElement>(BOX) : closes ? article() : null
  if (!from) return change()
  // the company and headline travel by themselves only if the small box has them too (an "earlier update" doesn't)
  const small = opens ? from : document.querySelector(`.parked a[href="${closes}"]`)?.closest(BOX)
  const parts = PARTS.filter(([part]) => small?.querySelector(part) && (opens || from.querySelector(part)))
  play(opens ? 'open' : 'close', (after) => {
    if (!after) return name(from, parts)
    const to = opens ? article() : linkTo(closes!)?.closest<HTMLElement>(BOX)
    if (to) name(to, parts.filter(([part]) => to.querySelector(part)))
  }, change)
}

// --- columns and theme -----------------------------------------------------------------------

/** Folds or unfolds a column: each one slides and widens as a whole. */
export function growColumns(change: () => void) {
  play('columns', () => document.querySelectorAll<HTMLElement>('.col').forEach((el, i) => {
    if (onScreen(el)) el.style.viewTransitionName = `col-${i}`
  }), change)
}

/** The dark theme spreads from the button over the page, and draws back into it. */
export function growTheme(button: HTMLElement, change: () => void) {
  const b = button.getBoundingClientRect()
  const x = b.x + b.width / 2, y = b.y + b.height / 2
  root.style.setProperty('--from', `${x}px ${y}px`)
  root.style.setProperty('--reach', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`)
  play('theme', () => {}, change)
}
