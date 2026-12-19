import { api, type Alert, type AlertDetail, type NewsAlert, type NewsDetail } from './api'

const FRESH_MS = 30_000

/** An alert's page opens at once with what the list already knows, and fills in when the rest arrives. */
function shelf<Listed extends { id: number }, Full extends Listed>(get: (id: number) => Promise<Full>) {
  const listed = new Map<number, Listed>()
  const full = new Map<number, { at: number; promise: Promise<Full>; value?: Full }>()
  return {
    put(items: Listed[]) { for (const x of items) listed.set(x.id, x) },
    peek(id: number): { item: Listed | Full | null; full: boolean } {
      const value = full.get(id)?.value
      return { item: value ?? listed.get(id) ?? null, full: !!value }
    },
    load(id: number): Promise<Full> {
      const had = full.get(id)
      if (had && Date.now() - had.at < FRESH_MS) return had.promise
      const entry: { at: number; promise: Promise<Full>; value?: Full } = { at: Date.now(), promise: get(id), value: had?.value }
      entry.promise.then((v) => { entry.value = v }, () => full.delete(id))
      full.set(id, entry)
      return entry.promise
    },
  }
}

export const newsShelf = shelf<NewsAlert, NewsDetail>(api.newsItem)
export const moveShelf = shelf<Alert & Partial<AlertDetail>, AlertDetail>(api.alert)
