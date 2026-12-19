import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { moveShelf, newsShelf } from './details'
import { grow, linkTo } from './grow'

export type Route = { page: 'feed' } | { page: 'alert'; id: number } | { page: 'news'; id: number } | { page: 'results' } | { page: 'performance' }

function parse(hash: string): Route {
  const m = hash.match(/^#\/alerts\/(\d+)/)
  if (m) return { page: 'alert', id: Number(m[1]) }
  const n = hash.match(/^#\/news\/(\d+)/)
  if (n) return { page: 'news', id: Number(n[1]) }
  if (hash.startsWith('#/results')) return { page: 'results' }
  if (hash.startsWith('#/performance')) return { page: 'performance' }
  return { page: 'feed' }
}

const articleHref = (r: Route) => (r.page === 'news' ? `#/news/${r.id}` : r.page === 'alert' ? `#/alerts/${r.id}` : null)

/** Starts fetching the article a link leads to, so it's usually there by the time the click lands. */
export function preload(href: string): Promise<unknown> {
  const r = parse(href)
  return (r.page === 'news' ? newsShelf.load(r.id) : r.page === 'alert' ? moveShelf.load(r.id) : Promise.resolve()).catch(() => undefined)
}

const WAIT_MS = 120                               // how long a click may wait for the article before it opens without it
const tops = new Map<Route['page'], number>()     // how far down each page was when it was left
let byLink = false

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(location.hash))
  useEffect(() => {
    let now = parse(location.hash)
    let swiped = false
    history.scrollRestoration = 'manual'          // the browser would jump before the old page has been left
    const onPop = (e: PopStateEvent) => { swiped = e.hasUAVisualTransition }
    const onHash = async () => {
      const asked = location.hash
      const next = parse(asked)
      const opens = articleHref(next), closes = articleHref(now)
      const link = byLink, already = swiped
      byLink = swiped = false
      if (opens) await Promise.race([preload(opens), new Promise((r) => setTimeout(r, WAIT_MS))])
      if (location.hash !== asked) return
      tops.set(now.page, scrollY)
      const top = !opens && (closes || !link) ? tops.get(next.page) ?? 0 : 0
      const change = () => {
        flushSync(() => setRoute(next))
        scrollTo({ top })
        // keyboard and screen-reader users land where the eye does
        const target = opens ? document.querySelector<HTMLElement>('.detail') : closes ? linkTo(closes) : null
        target?.focus({ preventScroll: true })
      }
      now = next
      if (already) change()                       // the phone's own swipe-back has just animated it
      else grow({ opens, closes }, change)
    }
    addEventListener('popstate', onPop)
    addEventListener('hashchange', onHash)
    return () => { removeEventListener('popstate', onPop); removeEventListener('hashchange', onHash) }
  }, [])
  return route
}

/** Programmatic navigation through the app's router (hash-based, so deep links and reloads work). */
export function navigate(to: string) {
  const target = to.startsWith('#') ? to : `#${to}`
  if (location.hash === target) { scrollTo({ top: 0 }); return }
  byLink = true
  location.hash = target
}
