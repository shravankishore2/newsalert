// What the dashboard says about calls: the real components, rendered to HTML. Run with `npm test`.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

// the little of a browser the components look for before their effects run
globalThis.document = {}
let layer = null
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (k === 'quantradar.layer' ? layer : null), setItem() {} } })

const vite = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
after(() => vite.close())
const load = (name) => vite.ssrLoadModule(`/src/${name}`)
const [news, { newsShelf }, { default: NewsFeed }, { GuestCard }, { NewsCalls }, { default: NewsDetail }, { default: Columns }, { default: Card }] = await Promise.all(
  ['news.ts', 'details.ts', 'components/NewsFeed.tsx', 'components/GuestApp.tsx', 'components/Performance.tsx', 'components/NewsDetail.tsx',
    'components/Columns.tsx', 'components/Card.tsx'].map(load))

const html = (type, props) => renderToStaticMarkup(h(type, props))
const text = (type, props) => html(type, props).replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'").replace(/\s+/g, ' ')

const NOW = Date.now() / 1000
const me = { mode: 'live', index_name: 'NIFTY 50', currency: '₹', timezone: 'Asia/Kolkata', params: {}, sectors: [], symbols: [], names: {}, event_types: [] }
const stock = (over) => ({ ticker: 'ALPHA', name: 'Alpha Ltd.', sector: '', relation: 'direct', direction: 'up', strength: 'high', called: true, reason: null, t0: null,
  t0_rule: null, eval_note: null, evaluated_at: null, move_since_alert: null, ret_15m: null, ret_1h: null, ret_close: null, abn_15m: null, abn_1h: null, abn_close: null, ...over })
const uncalled = (over) => stock({ strength: 'medium', called: false, ...over })
let ids = 0
const alert = (stocks, over) => ({ id: ++ids, created_at: NOW, published_at: null, latency_s: null, mode: 'live', source: 'businessline', source_name: 'BusinessLine',
  url: null, event_type: 'order/contract win', classifier: 'gemini', confidence: 0.8, headline: `Headline ${ids}`, summary: null, reasoning: '', stocks,
  linked_price_alerts: [], linked_price_moves: [], ...over })

const tally = (right, n) => ({ n, right, ci_low: n ? Math.max(0, right / n - 0.1) : null, ci_high: n ? Math.min(1, right / n + 0.1) : null })
const performance = (over) => ({ waiting: 0, repeats: 0, days: 51, first_day: '2026-09-28', last_day: '2026-12-18', overall: tally(59, 103),
  since: { day: '2026-12-19', days: 0, ...tally(0, 0) }, before: tally(760, 1620), by_time: [], by_event: [], by_strength: [], latest: [], speed: [], ...over })

function detail(stocks, over) {
  const n = alert(stocks, over)
  newsShelf.put([n])
  return text(NewsDetail, { me, id: n.id })
}

test('1: a lower-impact follow-up does not hide an earlier call, on the dashboard or the guest page', () => {
  const call = alert([stock()], { created_at: NOW - 600 })
  for (const strength of ['medium', 'low']) {
    const later = alert([uncalled({ strength })])
    const feed = text(NewsFeed, { me, pushedNews: [later, call], pushedPrice: [] })
    assert.match(feed, /Expected up, high impact/)
    assert.match(feed, /Show 1 other update/)
    const [thread, ...others] = news.threadNews([later, call])
    assert.equal(others.length, 0)
    assert.equal(news.rankOf(news.leadOf(thread)), 3)                    // and it sorts as the call it is
    assert.match(text(GuestCard, { th: thread, meta: { timezone: 'Asia/Kolkata', index_name: 'NIFTY 50' }, fresh: false }), /Expected up, high impact/)
  }
})

test('3: the headline rate is labelled high impact, and only calls since the switch get a verdict', () => {
  const none = text(NewsCalls, { me, p: performance() })
  assert.match(none, /57%of our high-impact calls were right: 59 of 103/)
  assert.match(none, /none scored yet/)
  const verdicts = /beats a coin flip|worse than a coin flip|no different from flipping|(few|early) to judge/i
  assert.doesNotMatch(none, verdicts)
  assert.match(text(NewsCalls, { me, p: performance({ since: { day: '2026-12-19', days: 12, ...tally(40, 50) } }) }), /40 of 50 right so far\. That beats a coin flip/)
})

test('4: up and down are described as the expected price direction, never as good or bad news', () => {
  const up = detail([uncalled()]), down = detail([uncalled({ direction: 'down' })])
  assert.match(up, /Read as likely to lift the share price\. No call\./)
  assert.match(down, /Read as likely to push the share price down\. No call\./)
  const columns = text(Columns, { rows: [], tz: 'Asia/Kolkata', loading: false, sort: 'new' })
  assert.match(columns, /likely to lift the share price/)
  for (const page of [up, down, columns]) assert.doesNotMatch(page, /good news|bad news|(positive|negative) for the/i)
})

test('5: a card without a call shows no reason', () => {
  assert.match(text(NewsFeed, { me, pushedNews: [alert([stock({ reason: 'Big order' })])], pushedPrice: [] }), /Big order/)
  assert.doesNotMatch(text(NewsFeed, { me, pushedNews: [alert([uncalled({ reason: 'Big order' })])], pushedPrice: [] }), /Big order/)
  assert.doesNotMatch(detail([uncalled({ reason: 'Big order' })]), /Big order/)
})

test('6 and 9: "Both" says price moves are mixed in, and every view says filings are never called', () => {
  layer = 'both'
  const both = text(NewsFeed, { me, pushedNews: [], pushedPrice: [] })
  layer = null
  const only = text(NewsFeed, { me, pushedNews: [], pushedPrice: [] })
  // with nothing loaded the feed still shows its columns, so the notes are there
  assert.match(both, /sharp rises in price.*sharp falls in price/)
  assert.doesNotMatch(only, /sharp (rises|falls)/)
  for (const page of [both, only]) assert.equal(page.match(/only on high-impact headlines, never on filings/g)?.length, 2)
})

test('11: medium and low are shown even when no high-impact call has been scored', () => {
  const by_strength = [{ key: 'medium', called: false, ...tally(20, 50) }, { key: 'low', called: false, ...tally(30, 60) }]
  const page = text(NewsCalls, { me, p: performance({ overall: tally(0, 0), by_strength }) })
  assert.match(page, /No high-impact call has been scored yet/)
  assert.match(page, /Medium, no longer called40% 20 of 50/)
  assert.match(page, /Low, no longer called50% 30 of 60/)
  assert.doesNotMatch(text(NewsCalls, { me, p: performance({ overall: tally(0, 0) }) }), /By impact/)
})

test('12: the coin-flip line needs a stock with a direction and no call', () => {
  assert.match(detail([uncalled()]), /no better than a coin flip/)
  assert.match(detail([stock(), uncalled({ ticker: 'BETA', relation: 'competitor' })]), /no better than a coin flip/)
  assert.doesNotMatch(detail([uncalled({ direction: null })]), /coin flip/)                     // neutral
  assert.doesNotMatch(detail([stock()]), /coin flip/)
  assert.doesNotMatch(detail([stock({ strength: 'medium' })]), /coin flip/)                     // called before the switch
})

test('13: every other stock with a call is listed and named to screen readers, wherever it comes', () => {
  const card = (others) => text(Card, { time: '10:00', stock: stock(), title: 'T', source: 'S', others })
  const quiet = ['Q1', 'Q2', 'Q3', 'Q4'].map((ticker) => uncalled({ ticker, relation: 'sector peer' }))
  const called = ['C1', 'C2', 'C3', 'C4'].map((ticker) => stock({ ticker, relation: 'competitor', direction: 'down' }))
  assert.match(card([...quiet, called[0]]), /Also C1, expected downQ1Q2and 2 more/)
  assert.match(card([...quiet, ...called]), /Also C1, expected downC2, expected downC3, expected downC4, expected downand 4 more/)
  assert.match(card(quiet.slice(0, 2)), /Also Q1Q2/)
})
