import { useCallback, useEffect, useState } from 'react'
import { api, Unauthorized, type Alert, type Me, type NewsAlert } from './api'
import { useRoute } from './route'
import { useStream } from './stream'
import { useUnderline } from './underline'
import Login from './components/Login'
import ReplayBanner from './components/ReplayBanner'
import StatusBar from './components/StatusBar'
import NewsFeed from './components/NewsFeed'
import NewsDetail from './components/NewsDetail'
import AlertDetail from './components/AlertDetail'
import Performance from './components/Performance'
import Board from './components/Board'
import Link from './components/Link'
import Market from './components/Market'
import ThemeToggle from './components/ThemeToggle'

type Auth = 'checking' | 'out' | 'in'

export default function App() {
  const [auth, setAuth] = useState<Auth>('checking')
  const [me, setMe] = useState<Me | null>(null)
  const [pushed, setPushed] = useState<Alert[]>([])
  const [pushedNews, setPushedNews] = useState<NewsAlert[]>([])
  const route = useRoute()

  const loadMe = useCallback(() => api.me().then(
    (m) => { setMe(m); setAuth('in') },
    (e) => { if (e instanceof Unauthorized) setAuth('out'); else throw e },
  ), [])

  // Session check on mount; state is set only when the request settles.
  useEffect(() => { void api.me().then(
    (m) => { setMe(m); setAuth('in') },
    (e) => { if (e instanceof Unauthorized) setAuth('out'); else throw e },
  ) }, [])

  const onAlert = useCallback((a: Alert) => setPushed((p) => [a, ...p].slice(0, 500)), [])
  const onNews = useCallback((n: NewsAlert) => setPushedNews((p) => [n, ...p].slice(0, 500)), [])
  const onAuthLost = useCallback(() => { setAuth('out'); setMe(null) }, [])
  const { status, conn } = useStream(auth === 'in', onAlert, onNews, onAuthLost)

  const tab = route.page === 'results' || route.page === 'performance' ? route.page : 'alerts'
  const row = useUnderline<HTMLElement>('nav', `${auth} ${tab}`)

  if (auth === 'checking') return <div className="gate" aria-busy="true" />
  if (auth === 'out' || !me) return <Login onDone={loadMe} />

  const nav = (href: string, label: string, current: boolean) => (
    <Link to={href} aria-current={current ? 'page' : undefined} bold={label}>{label}</Link>
  )

  return (
    <div className="app">
      <header className="mast">
        <Link to="#/" className="brand"><img src="/favicon.svg" alt="" width="24" height="24" />QuantRadar</Link>
        <nav ref={row} className="nav slides" aria-label="Main">
          {nav('#/', 'Alerts', tab === 'alerts')}
          {nav('#/results', 'Results', tab === 'results')}
          {nav('#/performance', 'Model performance', tab === 'performance')}
        </nav>
        <Market market={status?.market} tz={me.timezone} replayed={me.mode === 'demo'} />
        <div className="mast-end">
          <StatusBar me={me} status={status} conn={conn} />
          <ThemeToggle />
          <button type="button" className="mast-btn" onClick={async () => { await api.logout(); onAuthLost() }}>Log out</button>
        </div>
      </header>
      {me.mode === 'demo' && <ReplayBanner me={me} status={status} />}
      <main className="main">
        {/* the list stays in place behind an open article: closing it returns to the same card, filters and scroll */}
        {(route.page === 'feed' || route.page === 'news' || route.page === 'alert') && (
          <div className={route.page === 'feed' ? undefined : 'parked'}><NewsFeed me={me} pushedNews={pushedNews} pushedPrice={pushed} /></div>
        )}
        {route.page === 'news' && <NewsDetail key={`n${route.id}`} me={me} id={route.id} />}
        {route.page === 'alert' && <AlertDetail key={route.id} me={me} id={route.id} />}
        {route.page === 'results' && <Board me={me} />}
        {route.page === 'performance' && <Performance me={me} />}
      </main>
    </div>
  )
}
