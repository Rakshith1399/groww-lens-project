import { useState, useRef } from 'react'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

// ─── Constants ────────────────────────────────────────────────────────────────

const CAT_COLORS = {
  'Small Cap':        '#FF6B6B',
  'Mid Cap':          '#FFD93D',
  'Large Cap':        '#6BCB77',
  'Flexi/Multi Cap':  '#4D96FF',
  'ELSS (Tax Saving)':'#C77DFF',
  'Index Fund':       '#4ECDC4',
  'Debt':             '#95A5A6',
  'Liquid/Debt':      '#BDC3C7',
  'Hybrid':           '#F39C12',
  'International':    '#E74C3C',
  'Unknown':          '#555555',
}

const COLUMNS = [
  { key: 'transaction_date', label: 'Date' },
  { key: 'fund_name',        label: 'Fund' },
  { key: 'category',         label: 'Category' },
  { key: 'folio',            label: 'Folio' },
  { key: 'transaction_type', label: 'Type' },
  { key: 'amount_inr',       label: 'Amount (₹)' },
  { key: 'nav',              label: 'NAV' },
  { key: 'units',            label: 'Units' },
]

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmtINR = n => n != null
  ? `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  : '—'
const fmtNum = n => n != null
  ? Number(n).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
  : '—'
const fmtNAV = n => n != null
  ? Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
  : '—'

function renderCell(key, value) {
  if (key === 'amount_inr') return <span style={{ color: '#4D96FF', fontWeight: 600 }}>{fmtINR(value)}</span>
  if (key === 'nav')        return <span style={{ color: '#aaa' }}>{fmtNAV(value)}</span>
  if (key === 'units')      return <span style={{ color: '#aaa' }}>{fmtNum(value)}</span>
  if (key === 'fund_name')  return (
    <span style={{ color: '#ddd' }} title={value}>
      {value?.replace(/ Mutual Fund$/, '').replace(/ Fund$/, '')}
    </span>
  )
  if (key === 'category') {
    const color = CAT_COLORS[value] || '#555'
    return (
      <span style={{
        background: color + '22', color,
        border: `1px solid ${color}44`,
        borderRadius: 20, padding: '2px 10px',
        fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap',
      }}>
        {value}
      </span>
    )
  }
  return <span style={{ color: '#888' }}>{value || '—'}</span>
}

// ─── Upload Screen ────────────────────────────────────────────────────────────

function UploadScreen({ onSuccess }) {
  const [password, setPassword] = useState('')
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState('')
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef()

  const handleFile = async (file) => {
    if (!file || !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please upload a PDF file.')
      return
    }
    setLoading(true)
    setError('')

    const form = new FormData()
    form.append('file', file)
    form.append('password', password.trim().toUpperCase())

    try {
      const res  = await fetch(`${API_URL}/upload`, { method: 'POST', body: form })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Something went wrong.')
      onSuccess(data.transactions)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={s.page}>
      <div style={s.uploadCard}>
        <div style={s.logo}>GrowwLens</div>
        <p style={s.sub}>Upload your CAMS statement to analyse your portfolio</p>

        {/* Drop zone */}
        <div
          style={{
            ...s.dropzone,
            borderColor: dragging ? '#4D96FF' : '#1e1e3a',
            background:  dragging ? '#4D96FF11' : '#0a0a14',
          }}
          onClick={() => fileRef.current.click()}
          onDragOver={e  => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files[0]) }}
        >
          <input
            ref={fileRef} type="file" accept=".pdf"
            style={{ display: 'none' }}
            onChange={e => handleFile(e.target.files[0])}
          />
          <span style={{ fontSize: 32 }}>📄</span>
          <p style={{ color: '#aaa', margin: '10px 0 4px', fontSize: 14 }}>
            Drop your <strong style={{ color: '#4D96FF' }}>CAMS PDF</strong> here
          </p>
          <p style={{ color: '#444', fontSize: 12 }}>or click to browse</p>
        </div>

        <input
          style={s.input}
          type="text"
          placeholder="PDF password — your PAN e.g. ABCDE1234F  (leave blank if none)"
          value={password}
          onChange={e => setPassword(e.target.value)}
        />

        {loading && <div style={s.info}>⏳ Parsing PDF and fetching AMFI data… this takes 30–60 seconds</div>}
        {error   && <div style={s.error}>❌ {error}</div>}

        <p style={s.hint}>
          Get your statement at{' '}
          <a href="https://www.camsonline.com" target="_blank" rel="noreferrer" style={{ color: '#4D96FF' }}>
            camsonline.com
          </a>
          {' '}→ Statement → Detailed Statement → All Folios → Since Inception
        </p>
      </div>
    </div>
  )
}

// ─── Dashboard ────────────────────────────────────────────────────────────────

function Dashboard({ transactions, onReset }) {
  const [search,    setSearch]    = useState('')
  const [filterCat, setFilterCat] = useState('All')
  const [sortCol,   setSortCol]   = useState('transaction_date')
  const [sortDir,   setSortDir]   = useState('desc')

  const purchases = transactions.filter(t =>
    ['purchase', 'sip', 'systematic'].includes(t.transaction_type?.toLowerCase())
  )
  const totalInvested = purchases.reduce((s, t) => s + (t.amount_inr || 0), 0)
  const cats = ['All', ...Array.from(new Set(transactions.map(t => t.category))).sort()]

  const catSummary = Object.entries(
    purchases.reduce((acc, t) => {
      acc[t.category] = (acc[t.category] || 0) + t.amount_inr
      return acc
    }, {})
  ).sort((a, b) => b[1] - a[1])

  const filtered = transactions
    .filter(t => filterCat === 'All' || t.category === filterCat)
    .filter(t => !search || t.fund_name?.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => {
      const va = a[sortCol], vb = b[sortCol]
      if (va == null) return 1
      if (vb == null) return -1
      if (typeof va === 'string') return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va)
      return sortDir === 'asc' ? va - vb : vb - va
    })

  const handleSort = col => {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortCol(col); setSortDir('desc') }
  }

  return (
    <div style={s.dash}>

      {/* Nav */}
      <div style={s.nav}>
        <span style={s.logo}>GrowwLens</span>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span style={{ color: '#444', fontSize: 11 }}>
            {transactions.length} transactions · {fmtINR(totalInvested)} invested
          </span>
          <button onClick={onReset} style={s.resetBtn}>↩ New Upload</button>
        </div>
      </div>

      <div style={{ padding: '20px 24px' }}>

        {/* Category cards — click to filter */}
        <div style={s.catGrid}>
          {catSummary.map(([cat, total]) => {
            const color  = CAT_COLORS[cat] || '#555'
            const pct    = Math.round((total / totalInvested) * 100)
            const active = filterCat === cat
            return (
              <div
                key={cat}
                onClick={() => setFilterCat(active ? 'All' : cat)}
                style={{
                  ...s.catCard,
                  borderColor: active ? color : '#1a1a2e',
                  background:  active ? color + '15' : '#0e0e1a',
                }}
              >
                <div style={{ fontSize: 10, color, letterSpacing: 1, fontWeight: 600, marginBottom: 4 }}>{cat}</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#ddd', fontFamily: "'Syne',sans-serif" }}>{fmtINR(total)}</div>
                <div style={{ fontSize: 11, color: '#444', marginTop: 2 }}>{pct}% of portfolio</div>
                <div style={{ height: 3, background: '#1a1a2e', borderRadius: 2, marginTop: 8 }}>
                  <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 2 }} />
                </div>
              </div>
            )
          })}
        </div>

        {/* Filter bar */}
        <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            style={{ ...s.input, maxWidth: 260, margin: 0 }}
            placeholder="Search fund…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <select value={filterCat} onChange={e => setFilterCat(e.target.value)} style={s.select}>
            {cats.map(c => <option key={c}>{c}</option>)}
          </select>
          <span style={{ marginLeft: 'auto', color: '#444', fontSize: 11 }}>{filtered.length} rows</span>
        </div>

        {/* Table */}
        <div style={s.tableWrap}>
          <table style={s.table}>
            <thead>
              <tr style={{ borderBottom: '1px solid #1a1a2e' }}>
                {COLUMNS.map(({ key, label }) => (
                  <th key={key} onClick={() => handleSort(key)} style={s.th}>
                    {label}
                    <span style={{ color: sortCol === key ? '#4D96FF' : '#333', marginLeft: 4, fontSize: 10 }}>
                      {sortCol === key ? (sortDir === 'asc' ? '↑' : '↓') : '↕'}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={COLUMNS.length} style={{ ...s.td, textAlign: 'center', color: '#444', padding: 40 }}>
                    No transactions match your filter.
                  </td>
                </tr>
              )}
              {filtered.map((t, i) => (
                <tr key={i} style={{ borderBottom: '1px solid #0e0e16' }}>
                  {COLUMNS.map(({ key }) => (
                    <td
                      key={key}
                      style={{
                        ...s.td,
                        ...(key === 'fund_name'
                          ? { maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
                          : {}),
                      }}
                    >
                      {renderCell(key, t[key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

      </div>
    </div>
  )
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = {
  page:      { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#080810', padding: 24, fontFamily: "'DM Mono','Fira Code',monospace" },
  uploadCard:{ width: '100%', maxWidth: 480 },
  logo:      { fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 28, background: 'linear-gradient(135deg,#4D96FF,#C77DFF)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', marginBottom: 6 },
  sub:       { color: '#444', fontSize: 13, margin: '0 0 20px' },
  dropzone:  { border: '2px dashed', borderRadius: 14, padding: '36px 24px', textAlign: 'center', cursor: 'pointer', transition: 'all 0.2s', marginBottom: 12 },
  input:     { width: '100%', background: '#0e0e1a', color: '#aaa', border: '1px solid #1e1e3a', borderRadius: 10, padding: '10px 14px', fontFamily: "'DM Mono',monospace", fontSize: 12, boxSizing: 'border-box', marginBottom: 10, outline: 'none' },
  info:      { color: '#FFD93D', fontSize: 12, marginBottom: 10 },
  error:     { color: '#FF6B6B', fontSize: 12, marginBottom: 10 },
  hint:      { color: '#333', fontSize: 11, marginTop: 8, lineHeight: 1.7 },
  dash:      { minHeight: '100vh', background: '#080810', color: '#ddd', fontFamily: "'DM Mono','Fira Code',monospace" },
  nav:       { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', height: 54, borderBottom: '1px solid #111' },
  resetBtn:  { background: 'transparent', border: '1px solid #1e1e3a', color: '#666', borderRadius: 8, padding: '5px 12px', cursor: 'pointer', fontSize: 11, fontFamily: 'inherit' },
  catGrid:   { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: 10, marginBottom: 20 },
  catCard:   { border: '1px solid', borderRadius: 12, padding: 14, transition: 'all 0.15s', cursor: 'pointer' },
  select:    { background: '#0e0e1a', color: '#aaa', border: '1px solid #1a1a2e', borderRadius: 8, padding: '8px 12px', fontFamily: 'inherit', fontSize: 12, outline: 'none' },
  tableWrap: { background: '#0e0e1a', border: '1px solid #1a1a2e', borderRadius: 12, overflow: 'auto' },
  table:     { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
  th:        { padding: '10px 14px', textAlign: 'left', color: '#444', fontWeight: 500, letterSpacing: 1, fontSize: 10, whiteSpace: 'nowrap', cursor: 'pointer', userSelect: 'none' },
  td:        { padding: '10px 14px', whiteSpace: 'nowrap' },
}

// ─── Root ─────────────────────────────────────────────────────────────────────

export default function App() {
  const [transactions, setTransactions] = useState(null)
  return (
    <>
      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #080810; }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: #080810; }
        ::-webkit-scrollbar-thumb { background: #222; border-radius: 2px; }
        tbody tr:hover td { background: #ffffff04; }
        th:hover { color: #aaa !important; }
      `}</style>
      {transactions
        ? <Dashboard transactions={transactions} onReset={() => setTransactions(null)} />
        : <UploadScreen onSuccess={setTransactions} />
      }
    </>
  )
}
