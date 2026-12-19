import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { companyName } from '../news'

export type Option = { value: string; label: string }

/** Keeps the highlighted row in view while arrowing through a long list. */
function useActiveRow(active: number) {
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => { list.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' }) }, [active])
  return list
}

/** A dropdown that follows the ARIA select-only combobox pattern: arrows, Home/End, type to jump, Enter, Escape.
 *  `base` is the resting choice (the first option unless told otherwise); anything else is drawn as set. */
export function Select({ id, label, value, options, onChange, base = options[0].value, align = 'left', className = '' }: {
  id: string; label: string; value: string; options: Option[]; onChange: (v: string) => void
  base?: string; align?: 'left' | 'right'; className?: string
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const typed = useRef({ text: '', at: 0 })
  const list = useActiveRow(open ? active : -1)
  const current = Math.max(0, options.findIndex((o) => o.value === value))

  const show = () => { setActive(current); setOpen(true) }
  const pick = (i: number) => { onChange(options[i].value); setOpen(false) }

  function onKeyDown(e: KeyboardEvent) {
    const last = options.length - 1
    const go = (i: number) => { e.preventDefault(); if (open) setActive(Math.max(0, Math.min(last, i))); else show() }
    if (e.key === 'ArrowDown') go(active + 1)
    else if (e.key === 'ArrowUp') go(active - 1)
    else if (e.key === 'Home' && open) go(0)
    else if (e.key === 'End' && open) go(last)
    else if (e.key === 'Escape' && open) { e.preventDefault(); setOpen(false) }
    else if ((e.key === 'Enter' || e.key === ' ') && open) { e.preventDefault(); pick(active) }
    else if (e.key === 'Tab' && open) pick(active)
    else if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const t = typed.current
      t.text = e.timeStamp - t.at < 700 ? t.text + e.key.toLowerCase() : e.key.toLowerCase()
      t.at = e.timeStamp
      const hit = options.findIndex((o) => o.label.toLowerCase().startsWith(t.text))
      if (hit >= 0) { setActive(hit); setOpen(true) }
    }
  }

  return (
    <div className={`pick ${className}`}>
      <button type="button" id={id} className={`ctl pick-btn${value !== base ? ' is-set' : ''}`} role="combobox" aria-label={label}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={(e) => { e.currentTarget.focus(); if (open) setOpen(false); else show() }}
        onKeyDown={onKeyDown} onBlur={() => setOpen(false)}>
        <span>{options[current]?.label}</span>
        <svg className="chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="m2.5 4.5 3.5 3.5 3.5-3.5" /></svg>
      </button>
      {open && (
        <ul ref={list} id={`${id}-list`} className={`menu menu-${align}`} role="listbox" aria-label={label}
          onPointerDown={(e) => e.preventDefault()}>
          {options.map((o, i) => (
            <li key={o.value} id={`${id}-${i}`} role="option" aria-selected={i === current} data-active={i === active || undefined}
              onPointerMove={() => setActive(i)} onClick={() => pick(i)}>
              <span>{o.label}</span>
              {i === current && <svg className="tick" viewBox="0 0 12 12" aria-hidden="true"><path d="m2 6.5 2.7 2.7L10 3.5" /></svg>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export type Query = { q: string; symbol: string }
const MAX_HITS = 7

/** Best matches first: the ticker itself, then tickers and company names that start with it, then words inside the name. */
function findCompanies(names: Record<string, string>, text: string) {
  const t = text.trim().toLowerCase()
  if (!t) return []
  const rank = (symbol: string, name: string) => {
    const s = symbol.toLowerCase(), n = name.toLowerCase()
    return s === t ? 0 : s.startsWith(t) ? 1 : n.startsWith(t) ? 2 : n.includes(` ${t}`) ? 3 : -1
  }
  return Object.entries(names).map(([symbol, name]) => ({ symbol, name, r: rank(symbol, name) })).filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.symbol.length - b.symbol.length || a.symbol.localeCompare(b.symbol)).slice(0, MAX_HITS)
}

/** Free-text search that suggests companies as you type. Picking one shows exactly that company; typing alone
 *  searches tickers, names and headlines. */
export function CompanySearch({ id, names, placeholder, onChange }: {
  id: string; names: Record<string, string>; placeholder: string; onChange: (v: Query) => void
}) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const input = useRef<HTMLInputElement>(null)
  const timer = useRef(0)
  const list = useActiveRow(active)
  const hits = useMemo(() => findCompanies(names, text), [names, text])
  const showing = open && hits.length > 0
  useEffect(() => () => clearTimeout(timer.current), [])

  function send(v: Query, wait = 0) {
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => onChange(v), wait)
  }
  function type(v: string) {
    setText(v); setActive(-1); setOpen(true)
    send({ q: v.trim(), symbol: '' }, 300)
  }
  function pick(symbol: string) {
    setText(symbol); setActive(-1); setOpen(false)
    send({ q: '', symbol })
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') { if (showing) setOpen(false); else if (text) type('') }
    else if (e.key === 'Enter') { if (showing && active >= 0) pick(hits[active].symbol); else setOpen(false) }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) {
      e.preventDefault()
      setOpen(true)
      setActive((i) => e.key === 'ArrowDown' ? (i + 1) % hits.length : (i <= 0 ? hits.length : i) - 1)
    }
  }

  return (
    <div className="pick search">
      <svg className="lens" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3.5 3.5" /></svg>
      <input ref={input} id={id} className="ctl" type="text" enterKeyHint="search" autoComplete="off" spellCheck={false}
        role="combobox" aria-label={`Search: ${placeholder}`} aria-autocomplete="list" aria-expanded={showing} aria-controls={`${id}-list`}
        aria-activedescendant={showing && active >= 0 ? `${id}-${active}` : undefined} placeholder={placeholder}
        value={text} onChange={(e) => type(e.target.value)} onKeyDown={onKeyDown} onBlur={() => setOpen(false)} />
      {text && (
        <button type="button" className="wipe" aria-label="Clear search" onClick={() => { type(''); setOpen(false); input.current?.focus() }}>
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2.5 2.5 7 7m0-7-7 7" /></svg>
        </button>
      )}
      {showing && (
        <ul ref={list} id={`${id}-list`} className="menu menu-left" role="listbox" aria-label="Companies" onPointerDown={(e) => e.preventDefault()}>
          {hits.map((h, i) => (
            <li key={h.symbol} id={`${id}-${i}`} role="option" aria-selected={i === active} data-active={i === active || undefined}
              onPointerMove={() => setActive(i)} onClick={() => pick(h.symbol)}>
              <span><strong className="tk">{h.symbol}</strong> <span className="muted">{companyName(h.name, h.symbol)}</span></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
