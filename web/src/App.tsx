import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router'
import { authFetch, clearAuth } from './api'

// ── Types ──────────────────────────────────────────────
interface Feed {
  id: number
  url: string
  name: string
  tags: string[]
  freqs: number[]   // minutes: 15 | 30 | 60 | 120 | 360 | 720 | 1440
  active: boolean
  addedAt: number
}

const FREQ_FULL: Record<number, string> = {
  15: '每 15 分鐘', 30: '每 30 分鐘', 60: '每 1 小時',
  120: '每 2 小時', 360: '每 6 小時', 720: '每 12 小時', 1440: '每天'
}
const FREQ_OPTIONS = [15, 30, 60, 120, 360, 720, 1440]
const MONTHS = ['一月','二月','三月','四月','五月','六月','七月','八月','九月','十月','十一月','十二月']

// ── FeedItem type ─────────────────────────────────────
interface FeedItem {
  id: number
  feedId: number
  feedName: string
  feedUrl: string
  title: string
  summary: string
  link: string
  publishedAt: number
  tags: string[]
}

function isValidUrl(s: string) { try { new URL(s); return true } catch { return false } }

// ── API ↔ Frontend type converters ────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function apiFeedToFeed(f: any): Feed {
  return {
    id: f.id,
    url: f.url,
    name: f.name,
    tags: f.tags ? String(f.tags).split(',').filter(Boolean) : [],
    freqs: f.freqs ? String(f.freqs).split(',').map(Number).filter(Boolean) : [],
    active: f.active,
    addedAt: new Date(f.created_at).getTime(),
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function apiItemToItem(item: any, feedsById: Map<number, Feed>): FeedItem {
  const feed = feedsById.get(item.feed_id) ?? item.feed
  return {
    id: item.id,
    feedId: item.feed_id,
    feedName: feed?.name ?? '',
    feedUrl: feed?.url ?? '',
    title: item.title ?? '',
    summary: item.summary ?? '',
    link: item.link ?? '',
    publishedAt: new Date(item.published_at).getTime(),
    tags: feed?.tags ?? [],
  }
}


// ── Tag input ──────────────────────────────────────────
function TagInput({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const [val, setVal] = useState('')
  const add = () => {
    const t = val.trim()
    if (t && !tags.includes(t)) onChange([...tags, t])
    setVal('')
  }
  return (
    <div>
      <div className="flex gap-2">
        <input value={val} onChange={e => setVal(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() }}}
          placeholder="輸入標籤後按 Enter 或加號"
          className="flex-1 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl py-2.5 px-4 text-sm focus:border-[#0ea5e9] focus:bg-white transition-colors outline-none" />
        <button type="button" onClick={add}
          className="px-4 py-2.5 bg-[#e0f2fe] text-[#0ea5e9] font-bold text-sm rounded-xl hover:bg-[#0ea5e9] hover:text-white transition-colors">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
        </button>
      </div>
      <div className="flex flex-wrap gap-2 mt-2 min-h-[28px]">
        {tags.map((t, i) => (
          <span key={t} className="inline-flex items-center gap-1 bg-[#e0f2fe] text-[#0ea5e9] text-xs font-semibold px-2.5 py-1 rounded-full">
            {t}
            <button onClick={() => onChange(tags.filter((_, j) => j !== i))} className="ml-0.5 hover:text-[#0284c7]">&times;</button>
          </span>
        ))}
      </div>
    </div>
  )
}

// ── FreqPicker ─────────────────────────────────────────
function FreqPicker({ selected, onChange }: { selected: number[]; onChange: (f: number[]) => void }) {
  const toggle = (min: number) => {
    onChange(selected.includes(min) ? selected.filter(x => x !== min) : [...selected, min])
  }
  return (
    <div className="flex flex-wrap gap-2">
      {FREQ_OPTIONS.map(min => (
        <button key={min} type="button" onClick={() => toggle(min)}
          className={`freq-chip ${selected.includes(min) ? 'selected' : ''}`}>
          {FREQ_FULL[min]}
        </button>
      ))}
    </div>
  )
}

// ── Toggle switch ──────────────────────────────────────
function Toggle({ active, onChange }: { active: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!active)}
      className={`relative w-12 h-6 rounded-full transition-colors ${active ? 'bg-[#0ea5e9]' : 'bg-slate-200'}`}>
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${active ? 'translate-x-6' : 'translate-x-0'}`}/>
    </button>
  )
}

// ── FeedModal (shared add/edit) ────────────────────────
interface FeedForm { url: string; name: string; tags: string[]; freqs: number[]; active: boolean }
const emptyForm = (): FeedForm => ({ url: '', name: '', tags: [], freqs: [60], active: true })

function FeedModal({ open, title, form, onFormChange, onSubmit, onClose, submitting, apiError }: {
  open: boolean; title: string; form: FeedForm
  onFormChange: (f: FeedForm) => void; onSubmit: () => void; onClose: () => void
  submitting?: boolean; apiError?: string | null
}) {
  const [errors, setErrors] = useState<Record<string, string>>({})

  const validate = () => {
    const e: Record<string, string> = {}
    if (!form.url || !isValidUrl(form.url)) e.url = '請輸入有效的 URL'
    if (!form.name.trim()) e.name = '請輸入名稱'
    if (!form.freqs.length) e.freqs = '請選擇至少一個頻率'
    setErrors(e)
    return !Object.keys(e).length
  }

  const handleSubmit = () => { if (validate()) onSubmit() }

  // Clear errors on form change
  useEffect(() => { setErrors({}) }, [form])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className={`bg-white rounded-2xl shadow-2xl w-full max-w-lg transition-all duration-200 ${open ? 'scale-100 opacity-100' : 'scale-95 opacity-0'}`}
        onClick={e => e.stopPropagation()}>
        <div className="px-6 py-4 border-b border-[#e2e8f0] flex items-center justify-between">
          <h3 className="font-bold text-slate-800">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[#f8fafc] text-[#94a3b8] hover:text-slate-700 transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          {apiError && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-2 text-sm text-red-600">{apiError}</div>
          )}
          {/* URL */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">RSS Feed URL <span className="text-red-400">*</span></label>
            <input type="url" value={form.url} onChange={e => onFormChange({...form, url: e.target.value})}
              placeholder="https://example.com/feed.xml"
              className={`w-full bg-[#f8fafc] border rounded-xl py-2.5 px-4 text-sm focus:bg-white transition-colors outline-none ${errors.url ? 'border-red-300 focus:border-red-400' : 'border-[#e2e8f0] focus:border-[#0ea5e9]'}`}/>
            {errors.url && <p className="text-xs text-red-400 mt-1">{errors.url}</p>}
          </div>
          {/* Name */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">名稱 <span className="text-red-400">*</span></label>
            <input type="text" value={form.name} onChange={e => onFormChange({...form, name: e.target.value})}
              placeholder="例：The Verge, 科技新報…"
              className={`w-full bg-[#f8fafc] border rounded-xl py-2.5 px-4 text-sm focus:bg-white transition-colors outline-none ${errors.name ? 'border-red-300 focus:border-red-400' : 'border-[#e2e8f0] focus:border-[#0ea5e9]'}`}/>
            {errors.name && <p className="text-xs text-red-400 mt-1">{errors.name}</p>}
          </div>
          {/* Tags */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">分類標籤</label>
            <TagInput tags={form.tags} onChange={tags => onFormChange({...form, tags})}/>
          </div>
          {/* Freqs */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">
              抓取頻率 <span className="text-xs font-normal text-[#94a3b8]">（可多選）</span>
            </label>
            <FreqPicker selected={form.freqs} onChange={freqs => onFormChange({...form, freqs})}/>
            {errors.freqs && <p className="text-xs text-red-400 mt-1">{errors.freqs}</p>}
          </div>
          {/* Active */}
          <div className="flex items-center justify-between pt-1">
            <div>
              <p className="text-sm font-semibold text-slate-700">啟用訂閱</p>
              <p className="text-xs text-[#94a3b8]">停用後暫停自動抓取</p>
            </div>
            <Toggle active={form.active} onChange={active => onFormChange({...form, active})}/>
          </div>
        </div>
        <div className="px-6 py-4 border-t border-[#e2e8f0] flex justify-end gap-3">
          <button onClick={onClose} disabled={submitting}
            className="px-4 py-2 text-sm font-semibold text-slate-600 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl hover:bg-white transition-colors disabled:opacity-50">
            取消
          </button>
          <button onClick={handleSubmit} disabled={submitting}
            className="px-5 py-2 text-sm font-bold bg-[#0ea5e9] text-white rounded-xl hover:bg-[#0284c7] transition-colors disabled:opacity-60">
            {submitting ? '處理中…' : title === '新增 RSS 訂閱' ? '新增訂閱' : '儲存變更'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── DeleteConfirmModal ─────────────────────────────────
function DeleteModal({ feed, onConfirm, onClose, submitting }: { feed: Feed | null; onConfirm: () => void; onClose: () => void; submitting?: boolean }) {
  if (!feed) return null
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 text-center" onClick={e => e.stopPropagation()}>
        <div className="w-12 h-12 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <svg className="w-6 h-6 text-red-400" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path d="M3 6h18M19 6l-1 14H6L5 6M10 11v6M14 11v6M9 6V4h6v2"/>
          </svg>
        </div>
        <h3 className="font-bold text-slate-800 mb-1">確定要刪除？</h3>
        <p className="text-sm text-[#94a3b8] mb-5">「{feed.name}」將被永久移除，相關文章也會一併刪除</p>
        <div className="flex gap-3 justify-center">
          <button onClick={onClose} disabled={submitting}
            className="px-5 py-2 text-sm font-semibold text-slate-600 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl hover:bg-white transition-colors disabled:opacity-50">
            取消
          </button>
          <button onClick={onConfirm} disabled={submitting}
            className="px-5 py-2 text-sm font-bold bg-red-500 text-white rounded-xl hover:bg-red-600 transition-colors disabled:opacity-60">
            {submitting ? '刪除中…' : '刪除'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Calendar ───────────────────────────────────────────
function toDateStr(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function Calendar({ items, filterDate, onFilterDate }: {
  items: FeedItem[]
  filterDate: string | null
  onFilterDate: (d: string | null) => void
}) {
  const [{ year, month }, setCal] = useState(() => {
    const n = new Date()
    return { year: n.getFullYear(), month: n.getMonth() }
  })
  const today = new Date()
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const prev = () => setCal(c => c.month === 0 ? { year: c.year - 1, month: 11 } : { year: c.year, month: c.month - 1 })
  const next = () => setCal(c => c.month === 11 ? { year: c.year + 1, month: 0 } : { year: c.year, month: c.month + 1 })
  const goToday = () => {
    setCal({ year: today.getFullYear(), month: today.getMonth() })
    onFilterDate(null)
  }

  // Days in current month view that have at least one article
  const daysWithItems = new Set(
    items
      .filter(it => {
        const d = new Date(it.publishedAt)
        return d.getFullYear() === year && d.getMonth() === month
      })
      .map(it => new Date(it.publishedAt).getDate())
  )

  const days = Array(firstDay).fill(null).concat(Array.from({ length: daysInMonth }, (_, i) => i + 1))

  const handleDayClick = (d: number) => {
    const str = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    onFilterDate(filterDate === str ? null : str)
  }

  return (
    <div className="bg-white rounded-2xl border border-[#e2e8f0] overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#e2e8f0] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button onClick={prev} className="p-1.5 rounded-lg hover:bg-[#f8fafc] transition-colors text-[#94a3b8] hover:text-slate-700">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>
          </button>
          <h2 className="text-sm font-bold text-slate-800 w-28 text-center">{year} 年 {MONTHS[month]}</h2>
          <button onClick={next} className="p-1.5 rounded-lg hover:bg-[#f8fafc] transition-colors text-[#94a3b8] hover:text-slate-700">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>
          </button>
        </div>
        <button onClick={goToday} className="text-xs font-semibold text-[#0ea5e9] border border-[#0ea5e9]/30 px-2.5 py-1 rounded-lg hover:bg-[#e0f2fe] transition-colors">今天</button>
      </div>
      {/* Day headers */}
      <div className="grid grid-cols-7 border-b border-[#e2e8f0]">
        {['日','一','二','三','四','五','六'].map((d, i) => (
          <div key={d} className={`py-1.5 text-center text-xs font-bold ${i === 0 ? 'text-red-400' : i === 6 ? 'text-blue-400' : 'text-[#94a3b8]'}`}>{d}</div>
        ))}
      </div>
      {/* Grid */}
      <div className="grid grid-cols-7">
        {days.map((d, i) => {
          const col = i % 7
          const isToday = d !== null && today.getFullYear() === year && today.getMonth() === month && d === today.getDate()
          const isLastRow = i >= days.length - 7
          const hasItems = d !== null && daysWithItems.has(d)
          const dateStr = d !== null ? `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}` : ''
          const isSelected = d !== null && filterDate === dateStr
          return (
            <div key={i} className={`cal-day border-[#e2e8f0] p-0.5 ${col !== 6 ? 'border-r' : ''} ${!isLastRow ? 'border-b' : ''}`}>
              {d !== null && (
                <button
                  onClick={() => handleDayClick(d)}
                  className={`w-full flex flex-col items-center py-0.5 rounded-lg transition-colors ${
                    isSelected
                      ? 'bg-[#0ea5e9]'
                      : hasItems
                      ? 'hover:bg-[#e0f2fe] cursor-pointer'
                      : 'hover:bg-[#f8fafc] cursor-pointer'
                  }`}
                >
                  <span className={`text-xs font-semibold leading-none ${
                    isSelected
                      ? 'text-white'
                      : isToday
                      ? 'text-[#0ea5e9]'
                      : col === 0
                      ? 'text-red-400'
                      : col === 6
                      ? 'text-[#0ea5e9]'
                      : 'text-slate-600'
                  }`}>{d}</span>
                  {/* Article dot */}
                  <span className={`w-1 h-1 rounded-full mt-0.5 ${
                    hasItems
                      ? isSelected ? 'bg-white/80' : isToday ? 'bg-[#0ea5e9]' : 'bg-[#0ea5e9]/60'
                      : 'invisible'
                  }`}/>
                </button>
              )}
            </div>
          )
        })}
      </div>
      {/* Footer */}
      <div className="px-4 py-2.5 border-t border-[#e2e8f0] flex items-center justify-between min-h-[36px]">
        {filterDate ? (
          <>
            <span className="text-xs text-slate-600 font-semibold">
              {filterDate.replace(/^(\d+)-(\d+)-(\d+)$/, '$1/$2/$3')}
            </span>
            <button onClick={() => onFilterDate(null)}
              className="text-xs text-[#94a3b8] hover:text-[#0ea5e9] transition-colors flex items-center gap-1">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>
              清除
            </button>
          </>
        ) : (
          <span className="text-xs text-[#94a3b8]">點擊日期可篩選文章</span>
        )}
      </div>
    </div>
  )
}

// ── FeedItemCard ────────────────────────────────────────
function timeAgo(ts: number) {
  const diff = Date.now() - ts
  const m = Math.floor(diff / 60_000)
  if (m < 60) return `${m} 分鐘前`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} 小時前`
  return `${Math.floor(h / 24)} 天前`
}

function FeedItemCard({ item }: { item: FeedItem }) {
  let host = ''
  try { host = new URL(item.feedUrl).hostname } catch { /* noop */ }
  return (
    <a href={item.link} target="_blank" rel="noopener noreferrer"
      className="feed-card card-enter block bg-white rounded-2xl border border-[#e2e8f0] p-5 hover:border-[#bae6fd] group">
      {/* Source row */}
      <div className="flex items-center gap-2 mb-3">
        <div className="w-5 h-5 rounded bg-[#e0f2fe] flex items-center justify-center overflow-hidden shrink-0">
          <img src={`https://www.google.com/s2/favicons?domain=${host}&sz=16`} className="w-4 h-4"
            onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} alt="" />
        </div>
        <span className="text-xs font-semibold text-[#0ea5e9]">{item.feedName}</span>
        <span className="text-xs text-[#94a3b8] ml-auto">{timeAgo(item.publishedAt)}</span>
      </div>
      {/* Title */}
      <h3 className="font-bold text-[#0f172a] leading-snug mb-2 group-hover:text-[#0ea5e9] transition-colors line-clamp-2">
        {item.title}
      </h3>
      {/* Summary */}
      <p className="text-sm text-[#475569] leading-relaxed line-clamp-2 mb-3">{item.summary}</p>
      {/* Tags */}
      {item.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {item.tags.map(t => (
            <span key={t} className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#f1f5f9] text-[#64748b]">{t}</span>
          ))}
        </div>
      )}
    </a>
  )
}

// ── Main App ───────────────────────────────────────────
export default function App() {
  const navigate = useNavigate()
  const auth = JSON.parse(localStorage.getItem('rss_auth') ?? '{}') as { email?: string; name?: string; token?: string }

  async function handleLogout() {
    try {
      await authFetch('/api/auth/logout', { method: 'POST' })
    } catch {
      // ignore network errors on logout
    }
    clearAuth()
    navigate('/login')
  }

  const [feeds, setFeeds] = useState<Feed[]>([])
  const [items, setItems] = useState<FeedItem[]>([])
  const [loading, setLoading] = useState(true)
  const [apiError, setApiError] = useState<string | null>(null)
  const [filterTag, setFilterTag] = useState<string | null>(null)
  const [filterDate, setFilterDate] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'date' | 'source'>('date')

  // Modals
  const [addOpen, setAddOpen] = useState(false)
  const [addForm, setAddForm] = useState<FeedForm>(emptyForm())
  const [editFeed, setEditFeed] = useState<Feed | null>(null)
  const [editForm, setEditForm] = useState<FeedForm>(emptyForm())
  const [deleteFeed, setDeleteFeed] = useState<Feed | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // Load feeds and items from API on mount
  useEffect(() => {
    async function loadData() {
      setLoading(true)
      setApiError(null)
      try {
        const [feedsRes, itemsRes] = await Promise.all([
          authFetch('/api/feeds'),
          authFetch('/api/items?size=100'),
        ])
        if (feedsRes.status === 401 || itemsRes.status === 401) {
          clearAuth(); navigate('/login'); return
        }
        if (!feedsRes.ok || !itemsRes.ok) throw new Error('載入失敗，請重新整理')
        const feedsData = await feedsRes.json()
        const itemsData = await itemsRes.json()
        const parsedFeeds: Feed[] = (feedsData ?? []).map(apiFeedToFeed)
        const feedsById = new Map(parsedFeeds.map(f => [f.id, f]))
        setFeeds(parsedFeeds)
        setItems((itemsData ?? []).map((it: unknown) => apiItemToItem(it, feedsById)))
      } catch (e) {
        setApiError((e as Error).message)
      } finally {
        setLoading(false)
      }
    }
    loadData()
  }, [])

  // Derived state
  const allTags = [...new Set(feeds.flatMap(f => f.tags))].sort()
  const activeCount = feeds.filter(f => f.active).length
  const activeFeedIds = new Set(feeds.filter(f => f.active).map(f => f.id))

  // Feed items from active feeds only
  const visibleItems = items
    .filter(item => {
      if (!activeFeedIds.has(item.feedId)) return false
      if (filterTag && !item.tags.includes(filterTag)) return false
      if (filterDate && toDateStr(item.publishedAt) !== filterDate) return false
      if (search) {
        const q = search.toLowerCase()
        if (!item.title.toLowerCase().includes(q) && !item.feedName.toLowerCase().includes(q)) return false
      }
      return true
    })
    .sort((a, b) => sort === 'source'
      ? a.feedName.localeCompare(b.feedName, 'zh-TW')
      : b.publishedAt - a.publishedAt
    )

  // Add
  const handleAddOpen = () => { setAddForm(emptyForm()); setFormError(null); setAddOpen(true) }
  const handleAddSubmit = async () => {
    setSubmitting(true)
    setFormError(null)
    try {
      const res = await authFetch('/api/feeds', {
        method: 'POST',
        body: JSON.stringify({ url: addForm.url, name: addForm.name, tags: addForm.tags, freqs: addForm.freqs, active: addForm.active }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error ?? '新增失敗')
      }
      const newFeed = apiFeedToFeed(await res.json())
      setFeeds(prev => [...prev, newFeed])
      setAddOpen(false)
    } catch (e) {
      setFormError((e as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  // Edit
  const handleEditOpen = (feed: Feed) => {
    setEditFeed(feed)
    setEditForm({ url: feed.url, name: feed.name, tags: feed.tags, freqs: feed.freqs, active: feed.active })
    setFormError(null)
  }
  const handleEditSubmit = async () => {
    if (!editFeed) return
    setSubmitting(true)
    setFormError(null)
    try {
      const res = await authFetch(`/api/feeds/${editFeed.id}`, {
        method: 'PUT',
        body: JSON.stringify({ url: editForm.url, name: editForm.name, tags: editForm.tags, freqs: editForm.freqs, active: editForm.active }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error ?? '儲存失敗')
      }
      const updated = apiFeedToFeed(await res.json())
      setFeeds(prev => prev.map(f => f.id === editFeed.id ? updated : f))
      // Update items with new feed info
      setItems(prev => prev.map(it => it.feedId === updated.id ? { ...it, feedName: updated.name, feedUrl: updated.url, tags: updated.tags } : it))
      setEditFeed(null)
    } catch (e) {
      setFormError((e as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  // Delete
  const handleDeleteConfirm = async () => {
    if (!deleteFeed) return
    setSubmitting(true)
    try {
      const res = await authFetch(`/api/feeds/${deleteFeed.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('刪除失敗')
      setFeeds(prev => prev.filter(f => f.id !== deleteFeed.id))
      setItems(prev => prev.filter(it => it.feedId !== deleteFeed.id))
      setDeleteFeed(null)
    } catch {
      // ignore, close anyway
      setDeleteFeed(null)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#f8fafc]">
      {/* ── Navbar ── */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-[#e2e8f0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-3 h-14">
          <a href="#" className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 bg-[#0ea5e9] rounded-lg flex items-center justify-center">
              <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24">
                <path d="M6.18 15.64a2.18 2.18 0 0 1 2.18 2.18C8.36 19.01 7.38 20 6.18 20C4.98 20 4 19.01 4 17.82a2.18 2.18 0 0 1 2.18-2.18M4 4.44A15.56 15.56 0 0 1 19.56 20h-2.83A12.73 12.73 0 0 0 4 7.27V4.44m0 5.66a9.9 9.9 0 0 1 9.9 9.9h-2.83A7.07 7.07 0 0 0 4 12.93V10.1z"/>
              </svg>
            </div>
            <span className="font-black text-lg tracking-tight">RSSFlow</span>
          </a>
          <div className="flex-1"/>
          <button onClick={handleAddOpen}
            className="flex items-center gap-2 text-sm font-bold bg-[#0ea5e9] text-white px-4 py-1.5 rounded-xl hover:bg-[#0284c7] transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
            新增訂閱
          </button>
          {/* User info + logout */}
          <div className="flex items-center gap-2 pl-3 border-l border-[#e2e8f0]">
            <div className="w-8 h-8 rounded-full bg-[#e0f2fe] flex items-center justify-center text-[#0ea5e9] font-bold text-sm">
              {(auth.name ?? auth.email ?? '?')[0].toUpperCase()}
            </div>
            <span className="hidden sm:block text-sm text-[#475569] max-w-[120px] truncate">
              {auth.name ?? auth.email}
            </span>
            <button onClick={handleLogout} title="登出"
              className="ml-1 p-1.5 rounded-lg text-[#94a3b8] hover:text-[#0ea5e9] hover:bg-[#e0f2fe] transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M18 15l3-3m0 0l-3-3m3 3H9"/>
              </svg>
            </button>
          </div>
        </div>
      </header>

      {/* ── API error banner ── */}
      {apiError && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-2 text-sm text-red-600 text-center">
          {apiError}
          <button className="ml-3 underline" onClick={() => window.location.reload()}>重新載入</button>
        </div>
      )}

      {/* ── 3-column layout ── */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex gap-6 xl:gap-8">

          {/* ── Left Sidebar ── */}
          <aside className="hidden lg:flex flex-col gap-4 w-52 xl:w-60 shrink-0 sticky top-20 h-fit">
            {/* Stats */}
            <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4 space-y-3">
              <p className="text-xs font-bold text-[#94a3b8] uppercase tracking-widest">總覽</p>
              <div className="flex justify-between items-center text-sm">
                <span className="text-slate-600">訂閱來源</span>
                <span className="font-bold text-slate-800">{feeds.length}</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-slate-600">啟用中</span>
                <span className="font-bold text-[#0ea5e9]">{activeCount}</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-slate-600">分類數</span>
                <span className="font-bold text-slate-800">{allTags.length}</span>
              </div>
            </div>

            {/* Tag filter */}
            <div className="bg-white rounded-2xl border border-[#e2e8f0] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#e2e8f0] flex items-center justify-between">
                <p className="text-xs font-bold text-[#94a3b8] uppercase tracking-widest">分類篩選</p>
                <button onClick={() => setFilterTag(null)} className="text-xs text-[#94a3b8] hover:text-[#0ea5e9] transition-colors">清除</button>
              </div>
              <div className="p-3 flex flex-wrap gap-2">
                {allTags.length === 0
                  ? <span className="text-xs text-[#94a3b8]">尚無分類</span>
                  : allTags.map(t => (
                    <button key={t} onClick={() => setFilterTag(filterTag === t ? null : t)}
                      className={`text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors ${
                        filterTag === t
                          ? 'bg-[#0ea5e9] text-white border-[#0ea5e9]'
                          : 'bg-[#f8fafc] text-slate-600 border-[#e2e8f0] hover:border-[#0ea5e9] hover:text-[#0ea5e9]'
                      }`}>{t}</button>
                  ))
                }
              </div>
            </div>
          </aside>

          {/* ── Middle: Feed Items ── */}
          <div className="flex-1 min-w-0 space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h3 className="font-bold text-slate-800">
                  {filterDate
                    ? filterDate.replace(/^(\d+)-(\d+)-(\d+)$/, '$1/$2/$3') + ' 的文章'
                    : '最新文章'}
                </h3>
                <p className="text-sm text-[#94a3b8] mt-0.5">
                  共 {visibleItems.length} 篇
                  {filterDate
                    ? <> · <button onClick={() => setFilterDate(null)} className="underline hover:text-[#0ea5e9]">清除日期篩選</button></>
                    : <> · {activeCount} 個啟用來源</>
                  }
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative">
                  <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#94a3b8]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
                  </svg>
                  <input value={search} onChange={e => setSearch(e.target.value)}
                    placeholder="搜尋標題或來源…"
                    className="bg-white border border-[#e2e8f0] rounded-xl py-2 pl-9 pr-4 text-sm focus:border-[#0ea5e9] transition-colors outline-none w-44"/>
                </div>
                <select value={sort} onChange={e => setSort(e.target.value as typeof sort)}
                  className="bg-white border border-[#e2e8f0] rounded-xl py-2 px-3 text-sm focus:border-[#0ea5e9] transition-colors text-slate-600 outline-none">
                  <option value="date">最新優先</option>
                  <option value="source">來源排序</option>
                </select>
              </div>
            </div>

            {/* Items */}
            <div className="space-y-3">
              {loading ? (
                <div className="bg-white rounded-2xl border border-[#e2e8f0] p-12 text-center animate-pulse">
                  <div className="w-14 h-14 bg-[#e0f2fe] rounded-2xl mx-auto mb-4"/>
                  <div className="h-4 bg-[#e0f2fe] rounded w-40 mx-auto mb-2"/>
                  <div className="h-3 bg-[#f1f5f9] rounded w-56 mx-auto"/>
                </div>
              ) : visibleItems.length === 0 ? (
                <div className="bg-white rounded-2xl border border-dashed border-[#e2e8f0] p-12 text-center">
                  <div className="w-14 h-14 bg-[#e0f2fe] rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <svg className="w-7 h-7 text-[#0ea5e9]" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M6.18 15.64a2.18 2.18 0 0 1 2.18 2.18C8.36 19.01 7.38 20 6.18 20C4.98 20 4 19.01 4 17.82a2.18 2.18 0 0 1 2.18-2.18M4 4.44A15.56 15.56 0 0 1 19.56 20h-2.83A12.73 12.73 0 0 0 4 7.27V4.44m0 5.66a9.9 9.9 0 0 1 9.9 9.9h-2.83A7.07 7.07 0 0 0 4 12.93V10.1z"/>
                    </svg>
                  </div>
                  <p className="font-bold text-slate-700 mb-1">
                    {feeds.length === 0 ? '尚未訂閱任何 RSS 來源' : '沒有符合條件的文章'}
                  </p>
                  <p className="text-sm text-[#94a3b8] mb-4">
                    {feeds.length === 0 ? '點擊右上角「新增訂閱」開始追蹤你喜歡的內容' : '試試清除篩選條件'}
                  </p>
                  {feeds.length === 0 && (
                    <button onClick={handleAddOpen}
                      className="inline-flex items-center gap-2 text-sm font-bold bg-[#0ea5e9] text-white px-5 py-2 rounded-xl hover:bg-[#0284c7] transition-colors">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
                      新增第一個訂閱
                    </button>
                  )}
                </div>
              ) : visibleItems.map((item, i) => (
                <div key={item.id} style={{ animationDelay: `${i * 40}ms` }}>
                  <FeedItemCard item={item} />
                </div>
              ))}
            </div>
          </div>

          {/* ── Right Sidebar: Calendar + Feed List ── */}
          <aside className="hidden xl:flex flex-col gap-4 w-64 shrink-0 sticky top-20 h-fit">
            {/* Calendar */}
            <Calendar items={items} filterDate={filterDate} onFilterDate={setFilterDate}/>

            {/* Subscribed feeds list */}
            <div className="bg-white rounded-2xl border border-[#e2e8f0] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#e2e8f0] flex items-center justify-between">
                <p className="text-xs font-bold text-[#94a3b8] uppercase tracking-widest">已訂閱清單</p>
                <button onClick={handleAddOpen}
                  className="flex items-center gap-1 text-xs font-semibold text-[#0ea5e9] hover:text-[#0284c7] transition-colors">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
                  新增
                </button>
              </div>
              <div className="divide-y divide-[#f1f5f9] max-h-80 overflow-y-auto">
                {loading ? (
                  <p className="text-xs text-[#94a3b8] p-4 text-center animate-pulse">載入中…</p>
                ) : feeds.length === 0 ? (
                  <p className="text-xs text-[#94a3b8] p-4">尚無訂閱</p>
                ) : feeds.map(f => (
                  <div key={f.id} className="group flex items-center gap-2 px-3 py-2.5 hover:bg-[#f8fafc] transition-colors">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${f.active ? 'bg-emerald-400' : 'bg-slate-300'}`}/>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-700 truncate">{f.name}</p>
                      {f.tags.length > 0 && (
                        <p className="text-xs text-[#94a3b8] truncate">{f.tags.join(' · ')}</p>
                      )}
                    </div>
                    {/* Edit / Delete icons – visible on hover */}
                    <div className="flex gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={() => handleEditOpen(f)} title="編輯"
                        className="p-1 rounded-lg text-[#94a3b8] hover:text-[#0ea5e9] hover:bg-[#e0f2fe] transition-colors">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                        </svg>
                      </button>
                      <button onClick={() => setDeleteFeed(f)} title="刪除"
                        className="p-1 rounded-lg text-[#94a3b8] hover:text-red-500 hover:bg-red-50 transition-colors">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                          <path d="M3 6h18M19 6l-1 14H6L5 6M10 11v6M14 11v6M9 6V4h6v2"/>
                        </svg>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </aside>

        </div>
      </div>

      {/* ── Modals ── */}
      <FeedModal open={addOpen} title="新增 RSS 訂閱"
        form={addForm} onFormChange={setAddForm}
        onSubmit={handleAddSubmit} onClose={() => setAddOpen(false)}
        submitting={submitting} apiError={formError}/>

      <FeedModal open={editFeed !== null} title="編輯訂閱"
        form={editForm} onFormChange={setEditForm}
        onSubmit={handleEditSubmit} onClose={() => setEditFeed(null)}
        submitting={submitting} apiError={formError}/>

      <DeleteModal feed={deleteFeed}
        onConfirm={handleDeleteConfirm} onClose={() => setDeleteFeed(null)}
        submitting={submitting}/>
    </div>
  )
}
