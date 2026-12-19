import { useState, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { growTheme } from '../grow'

type Theme = 'light' | 'dark'
const KEY = 'qr-theme'

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))
  const next: Theme = theme === 'dark' ? 'light' : 'dark'
  const toggle = (e: MouseEvent<HTMLButtonElement>) => growTheme(e.currentTarget, () => {
    document.documentElement.dataset.theme = next
    try { localStorage.setItem(KEY, next) } catch { /* ignore */ }
    flushSync(() => setTheme(next))
  })
  return (
    <button type="button" className="mast-btn" onClick={toggle} title={`Switch to the ${next} theme`}>
      {next === 'dark' ? 'Dark' : 'Light'}<span className="sr-only"> theme</span>
    </button>
  )
}
