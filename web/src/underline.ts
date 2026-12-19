import { useLayoutEffect, useRef } from 'react'

const left = new Map<string, [number, number]>()      // where each underline was last, so it carries on if its row is redrawn

/** One underline for a row of tabs, which slides to the current one (drawn by `.slides::after` in index.css).
 *  The edge in front moves first and the other catches up. */
export function useUnderline<T extends HTMLElement>(id: string, current: string) {
  const row = useRef<T>(null)
  useLayoutEffect(() => {
    const el = row.current
    if (!el) return
    const put = ([from, to]: [number, number], way: string) => {
      el.dataset.way = way
      el.style.setProperty('--l', `${from}px`)
      el.style.setProperty('--r', `${el.clientWidth - to}px`)
    }
    const find = (): [number, number] | null => {
      const on = el.querySelector<HTMLElement>('[aria-current], [aria-pressed="true"], [aria-selected="true"]')
      return on?.offsetWidth ? [on.offsetLeft, on.offsetLeft + on.offsetWidth] : null
    }
    const was = left.get(id), now = find()
    if (was && now && was[0] !== now[0]) {
      put(was, 'none')
      void el.offsetWidth                              // draw it at the old tab first
      put(now, now[0] > was[0] ? 'right' : 'left')
    } else if (now) put(now, 'none')
    if (now) left.set(id, now)
    // fonts arriving or the window changing move the tabs: follow at once. If nothing has moved, leave a slide alone.
    let width = el.clientWidth
    const watch = new ResizeObserver(() => {
      const at = find(), last = left.get(id)
      if (!at || (last && at[0] === last[0] && at[1] === last[1] && el.clientWidth === width)) return
      width = el.clientWidth
      put(at, 'none')
      left.set(id, at)
    })
    watch.observe(el)
    for (const tab of el.children) watch.observe(tab)
    return () => watch.disconnect()
  }, [id, current])
  return row
}
