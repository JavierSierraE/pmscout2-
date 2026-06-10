// pages/index.js — Polymarket Football Scout (v2, clean rewrite)
import { useState, useEffect, useCallback, useRef } from 'react'
import Head from 'next/head'

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmt  = n  => Number(n || 0).toLocaleString('es-ES')
const pct  = p  => (parseFloat(p || 0) * 100).toFixed(1) + '¢'
const mono = s  => <span style={{ fontFamily: 'JetBrains Mono, monospace' }}>{s}</span>

function getImpossibleOutcomes(homeScore, awayScore, outcomes) {
  return (outcomes || []).filter(o => {
    if (!o.name || o.name.toLowerCase() === 'other') return false
    const parts = o.name.split('-')
    if (parts.length !== 2) return false
    const h = parseInt(parts[0], 10)
    const a = parseInt(parts[1], 10)
    if (isNaN(h) || isNaN(a)) return false
    if (h === 0 && a === 0) return false   // always exclude 0-0 per spec
    return h < homeScore || a < awayScore  // impossible: would need goals to disappear
  })
}

// ── Orderbook detail modal ────────────────────────────────────────────────────
function BookModal({ outcome, marketUrl, onClose }) {
  const [book, setBook] = useState(null)
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    if (!outcome?.tokenId) { setBusy(false); return }
    fetch(`/api/orderbook?tokenId=${encodeURIComponent(outcome.tokenId)}`)
      .then(r => r.json())
      .then(d => { setBook(d); setBusy(false) })
      .catch(() => setBusy(false))
  }, [outcome])

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr">
          <div>
            <div className="modal-title">Libro de órdenes</div>
            <div className="modal-sub">
              Resultado imposible: <b style={{ color: '#f87171', fontFamily: 'JetBrains Mono, monospace' }}>{outcome?.name}</b>
            </div>
          </div>
          <button className="close-btn" onClick={onClose}>✕</button>
        </div>

        {busy && <div className="modal-loading">Consultando Polymarket…</div>}

        {book && !busy && (
          <>
            <div className={`liq-banner ${book.hasLiquidity ? 'liq-yes' : 'liq-no'}`}>
              {book.hasLiquidity
                ? `✅  HAY LIQUIDEZ — $${fmt(book.noLiquidity)} USDC disponibles para comprar NO`
                : '⛔  SIN LIQUIDEZ — No hay órdenes para comprar NO ahora mismo'}
            </div>

            {/* Key metrics */}
            <div className="metrics">
              {[
                { label: 'Precio NO',  value: book.bestNO      ? `$${book.bestNO}`                        : '—', green: true },
                { label: 'Precio YES', value: book.midpoint    ? `$${book.midpoint.toFixed(3)}`            : '—' },
                { label: 'Spread',     value: book.spread      ? `$${book.spread}`                        : '—' },
                { label: 'Liq. NO',    value: book.noLiquidity ? `$${fmt(book.noLiquidity)} USDC`         : '—' },
              ].map(m => (
                <div key={m.label} className="metric">
                  <div className="metric-lbl">{m.label}</div>
                  <div className={`metric-val ${m.green ? 'c-green' : ''}`}>{m.value}</div>
                </div>
              ))}
            </div>

            {/* Order sides */}
            <div className="book-cols">
              <div>
                <div className="book-side-lbl c-green">BIDS — compra YES</div>
                {book.bids?.length
                  ? book.bids.slice(0, 6).map((b, i) => (
                    <div key={i} className="book-row">
                      <span className="c-green">${b.price.toFixed(3)}</span>
                      <span className="c-dim">{b.size.toFixed(0)} USDC</span>
                    </div>
                  ))
                  : <div className="book-empty">Sin órdenes</div>}
              </div>
              <div>
                <div className="book-side-lbl c-red">ASKS — venta YES (tu NO)</div>
                {book.asks?.length
                  ? book.asks.slice(0, 6).map((a, i) => (
                    <div key={i} className="book-row">
                      <span className="c-red">${a.price.toFixed(3)}</span>
                      <span className="c-dim">{a.size.toFixed(0)} USDC</span>
                    </div>
                  ))
                  : <div className="book-empty">Sin órdenes</div>}
              </div>
            </div>
            <div className="book-note">
              Comprar NO = tomar el lado contrario a YES. Cada orden en <em>Asks</em> es liquidez disponible para que compres NO.
            </div>
          </>
        )}

        <a href={marketUrl || 'https://polymarket.com'} target="_blank" rel="noopener noreferrer" className="pm-btn">
          Abrir en Polymarket →
        </a>
      </div>
    </div>
  )
}

// ── Scanner panel (one market) ────────────────────────────────────────────────
function MarketScanner({ market }) {
  const [home,     setHome]     = useState(0)
  const [away,     setAway]     = useState(0)
  const [scanning, setScanning] = useState(false)
  const [results,  setResults]  = useState(null)   // null = not scanned yet
  const [modalOut, setModalOut] = useState(null)
  const prevScore = useRef({ home: 0, away: 0 })

  const impossible = getImpossibleOutcomes(home, away, market.outcomes)

  // Auto-clear results when score changes
  useEffect(() => {
    if (prevScore.current.home !== home || prevScore.current.away !== away) {
      setResults(null)
      prevScore.current = { home, away }
    }
  }, [home, away])

  const scan = useCallback(async () => {
    if (!impossible.length || scanning) return
    setScanning(true)
    setResults(null)

    const rows = []
    for (const outcome of impossible) {
      if (!outcome.tokenId) {
        rows.push({ outcome, book: null, err: 'Sin token' })
        continue
      }
      try {
        const r = await fetch(`/api/orderbook?tokenId=${encodeURIComponent(outcome.tokenId)}`)
        rows.push({ outcome, book: await r.json() })
      } catch (e) {
        rows.push({ outcome, book: null, err: e.message })
      }
      // small pause to avoid hammering the API
      await new Promise(r => setTimeout(r, 250))
    }
    setResults(rows)
    setScanning(false)
  }, [impossible, scanning])

  const withLiq    = (results || []).filter(r => r.book?.hasLiquidity)
  const withoutLiq = (results || []).filter(r => r.book && !r.book.hasLiquidity)
  const withErr    = (results || []).filter(r => r.err)

  return (
    <div className="scanner-card">
      {/* Market header */}
      <div className="sc-head">
        <div className="sc-question">{market.question}</div>
        <div className="sc-meta">
          <span className="sc-vol">Vol: ${fmt(market.volume)}</span>
          <span className="sc-liq">Liq: ${fmt(market.liquidity)}</span>
          <a href={market.url} target="_blank" rel="noopener noreferrer" className="sc-link">Polymarket ↗</a>
        </div>
      </div>

      {/* Score input */}
      <div className="sc-score-row">
        <div className="sc-team-block">
          <div className="sc-team-name">{market.homeTeam || 'Local'}</div>
          <div className="sc-ctrl">
            <button className="sc-btn-num" onClick={() => setHome(h => Math.max(0, h - 1))}>−</button>
            <span className="sc-num">{home}</span>
            <button className="sc-btn-num" onClick={() => setHome(h => h + 1)}>+</button>
          </div>
        </div>
        <div className="sc-dash">–</div>
        <div className="sc-team-block">
          <div className="sc-team-name">{market.awayTeam || 'Visitante'}</div>
          <div className="sc-ctrl">
            <button className="sc-btn-num" onClick={() => setAway(a => Math.max(0, a - 1))}>−</button>
            <span className="sc-num">{away}</span>
            <button className="sc-btn-num" onClick={() => setAway(a => a + 1)}>+</button>
          </div>
        </div>
      </div>

      {/* Impossible preview */}
      {(home > 0 || away > 0) && (
        <div className="sc-impossible-row">
          {impossible.length > 0 ? (
            <>
              <span className="sc-imp-label">Imposibles ({impossible.length}):</span>
              {impossible.map(o => (
                <span key={o.name} className="sc-imp-tag">{o.name}</span>
              ))}
            </>
          ) : (
            <span className="sc-imp-none">Sin resultados imposibles con este marcador</span>
          )}
        </div>
      )}

      {/* Scan button */}
      {(home > 0 || away > 0) && impossible.length > 0 && (
        <button
          className={`sc-scan-btn ${scanning ? 'sc-scan-busy' : ''}`}
          onClick={scan}
          disabled={scanning}
        >
          {scanning
            ? `Escaneando ${impossible.length} libro${impossible.length > 1 ? 's' : ''} de órdenes…`
            : `Escanear NO en ${impossible.length} resultado${impossible.length > 1 ? 's' : ''} imposible${impossible.length > 1 ? 's' : ''}`}
        </button>
      )}

      {/* Results */}
      {results && !scanning && (
        <div className="sc-results">
          <div className="sc-results-hdr">
            <span className="sc-results-title">Resultados del escaneo</span>
            <span className={withLiq.length > 0 ? 'c-green' : 'c-dim'} style={{ fontSize: 13 }}>
              {withLiq.length > 0
                ? `✅ ${withLiq.length} con liquidez para NO`
                : '⛔ Ninguno tiene liquidez para NO'}
            </span>
          </div>

          {/* With liquidity */}
          {withLiq.length > 0 && (
            <div className="sc-group">
              <div className="sc-group-lbl c-green">✅ CON LIQUIDEZ — Puedes comprar NO</div>
              {withLiq.map(({ outcome, book }) => (
                <div key={outcome.name} className="sc-result-row sc-result-yes">
                  <div className="scr-score">{outcome.name}</div>
                  <div className="scr-info">
                    <div className="scr-no-price">NO <b className="c-green">${book.bestNO ?? '—'}</b></div>
                    <div className="scr-liq c-dim">${fmt(book.noLiquidity)} USDC</div>
                  </div>
                  <button
                    className="scr-detail-btn"
                    onClick={() => setModalOut({ outcome, market })}
                  >
                    Ver libro →
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Without liquidity */}
          {withoutLiq.length > 0 && (
            <div className="sc-group">
              <div className="sc-group-lbl c-dim">⛔ SIN LIQUIDEZ</div>
              {withoutLiq.map(({ outcome }) => (
                <div key={outcome.name} className="sc-result-row sc-result-no">
                  <div className="scr-score c-dim">{outcome.name}</div>
                  <div className="c-dim" style={{ fontSize: 12 }}>Sin órdenes disponibles</div>
                  <button
                    className="scr-detail-btn scr-detail-dim"
                    onClick={() => setModalOut({ outcome, market })}
                  >
                    Ver libro →
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Errors */}
          {withErr.length > 0 && (
            <div className="sc-group">
              <div className="sc-group-lbl" style={{ color: '#f87171' }}>Error al consultar</div>
              {withErr.map(({ outcome, err }) => (
                <div key={outcome.name} className="sc-result-row sc-result-no">
                  <div className="scr-score c-dim">{outcome.name}</div>
                  <div style={{ fontSize: 12, color: '#f87171' }}>{err}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Book modal */}
      {modalOut && (
        <BookModal
          outcome={modalOut.outcome}
          marketUrl={market.url}
          onClose={() => setModalOut(null)}
        />
      )}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function Home() {
  const [markets,   setMarkets]   = useState([])
  const [loading,   setLoading]   = useState(true)
  const [isMock,    setIsMock]    = useState(false)
  const [lastFetch, setLastFetch] = useState(null)
  const [search,    setSearch]    = useState('')
  const [expanded,  setExpanded]  = useState({})   // marketId -> bool

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const r    = await fetch('/api/markets')
      const data = await r.json()
      setMarkets(data.markets || [])
      setIsMock(!!data.mock)
      setLastFetch(Date.now())
      // Auto-expand first market
      if (data.markets?.length > 0) {
        setExpanded(e => Object.keys(e).length === 0 ? { [data.markets[0].id]: true } : e)
      }
    } catch (e) {
      console.error(e)
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const toggle = id => setExpanded(e => ({ ...e, [id]: !e[id] }))

  const filtered = markets.filter(m =>
    !search.trim() ||
    m.question.toLowerCase().includes(search.toLowerCase()) ||
    m.homeTeam.toLowerCase().includes(search.toLowerCase()) ||
    m.awayTeam.toLowerCase().includes(search.toLowerCase())
  )

  const fmtDate = iso => {
    if (!iso) return ''
    const d = new Date(iso)
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }) +
           ' ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  }

  return (
    <>
      <Head>
        <title>Polymarket Football Scout</title>
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet" />
      </Head>

      {/* ── Header ── */}
      <header className="hdr">
        <div className="hdr-inner">
          <div className="logo">
            <span className="logo-icon">⚽</span>
            <span>Polymarket<span className="logo-accent">Scout</span></span>
          </div>
          <div className="hdr-right">
            {isMock && <span className="badge-demo">DEMO</span>}
            <span className="hdr-count">{markets.length} mercados hoy</span>
            <button className="refresh-btn" onClick={load} disabled={loading}>
              {loading ? '…' : '↻'}
            </button>
          </div>
        </div>
      </header>

      <main className="main">

        {/* ── Intro ── */}
        <div className="intro">
          <h1 className="intro-title">Marcadores imposibles en Polymarket</h1>
          <p className="intro-desc">
            Selecciona un partido, introduce el marcador actual y escanea qué resultados exactos
            ya son imposibles y tienen liquidez para comprar NO en el libro de órdenes.
          </p>
        </div>

        {/* ── Search ── */}
        <div className="search-row">
          <input
            className="search-input"
            placeholder="Buscar partido o equipo…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          {lastFetch && (
            <span className="last-fetch">
              Actualizado {new Date(lastFetch).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
        </div>

        {/* ── Market list ── */}
        {loading ? (
          <div className="state-loading">
            <div className="spinner" />
            <div>Cargando mercados de Polymarket…</div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="state-empty">
            {markets.length === 0
              ? 'No se encontraron mercados de resultado exacto para hoy en Polymarket.'
              : `Sin resultados para "${search}"`}
          </div>
        ) : (
          <div className="market-list">
            {filtered.map(market => (
              <div key={market.id} className="market-item">
                {/* Accordion header */}
                <button
                  className={`market-toggle ${expanded[market.id] ? 'market-toggle-open' : ''}`}
                  onClick={() => toggle(market.id)}
                >
                  <div className="mt-left">
                    <div className="mt-question">{market.question}</div>
                    <div className="mt-meta">
                      <span className="mt-teams">
                        {market.homeTeam && market.awayTeam
                          ? `${market.homeTeam} vs ${market.awayTeam}`
                          : ''}
                      </span>
                      {market.endDate && (
                        <span className="mt-date">hasta {fmtDate(market.endDate)}</span>
                      )}
                      <span className="mt-outcomes">{market.outcomes.length} resultados</span>
                    </div>
                  </div>
                  <div className="mt-right">
                    <div className="mt-vol">${fmt(market.volume)}</div>
                    <div className="mt-chevron">{expanded[market.id] ? '▲' : '▼'}</div>
                  </div>
                </button>

                {/* Scanner (only rendered when expanded) */}
                {expanded[market.id] && (
                  <div className="market-body">
                    <MarketScanner key={market.id} market={market} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      <style>{`
        /* ── Base ── */
        .c-green { color: #4ade80; }
        .c-red   { color: #f87171; }
        .c-dim   { color: #64748b; }
        .c-yellow{ color: #fbbf24; }

        /* ── Header ── */
        .hdr { position: sticky; top: 0; z-index: 80; background: rgba(5,8,15,.95); backdrop-filter: blur(12px); border-bottom: 1px solid #0f172a; }
        .hdr-inner { max-width: 900px; margin: 0 auto; height: 54px; padding: 0 20px; display: flex; align-items: center; justify-content: space-between; }
        .logo { display: flex; align-items: center; gap: 8px; font-size: 17px; font-weight: 700; letter-spacing: -.02em; }
        .logo-icon { font-size: 20px; }
        .logo-accent { color: #4ade80; }
        .hdr-right { display: flex; align-items: center; gap: 12px; }
        .badge-demo { font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 4px; background: rgba(251,191,36,.15); color: #fbbf24; border: 1px solid rgba(251,191,36,.3); letter-spacing: .08em; }
        .hdr-count { font-size: 12px; color: #475569; }
        .refresh-btn { width: 30px; height: 30px; border-radius: 8px; background: rgba(255,255,255,.05); color: #94a3b8; font-size: 16px; display: flex; align-items: center; justify-content: center; transition: background .15s; }
        .refresh-btn:hover { background: rgba(255,255,255,.1); }
        .refresh-btn:disabled { opacity: .4; cursor: default; }

        /* ── Main ── */
        .main { max-width: 900px; margin: 0 auto; padding: 32px 20px 80px; }

        /* ── Intro ── */
        .intro { margin-bottom: 28px; }
        .intro-title { font-size: 22px; font-weight: 700; color: #f1f5f9; margin-bottom: 8px; letter-spacing: -.02em; }
        .intro-desc  { font-size: 14px; color: #64748b; line-height: 1.6; max-width: 620px; }

        /* ── Search ── */
        .search-row { display: flex; align-items: center; gap: 16px; margin-bottom: 20px; }
        .search-input { flex: 1; background: #0c1322; border: 1px solid #1e293b; border-radius: 10px; padding: 10px 16px; font-size: 14px; color: #e2e8f0; outline: none; transition: border-color .15s; }
        .search-input:focus { border-color: rgba(74,222,128,.4); }
        .search-input::placeholder { color: #334155; }
        .last-fetch { font-size: 11px; color: #334155; white-space: nowrap; font-family: 'JetBrains Mono', monospace; }

        /* ── States ── */
        .state-loading { display: flex; align-items: center; gap: 12px; padding: 60px 0; color: #475569; font-size: 14px; justify-content: center; }
        .spinner { width: 20px; height: 20px; border: 2px solid #1e293b; border-top-color: #4ade80; border-radius: 50%; animation: spin .8s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg) } }
        .state-empty { padding: 60px 0; text-align: center; color: #475569; font-size: 14px; }

        /* ── Market accordion ── */
        .market-list { display: flex; flex-direction: column; gap: 8px; }
        .market-item { background: #0c1322; border: 1px solid #1e293b; border-radius: 14px; overflow: hidden; transition: border-color .15s; }
        .market-item:has(.market-toggle-open) { border-color: rgba(74,222,128,.25); }
        .market-toggle { width: 100%; display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 16px 20px; text-align: left; color: inherit; transition: background .15s; }
        .market-toggle:hover { background: rgba(255,255,255,.02); }
        .mt-left { flex: 1; min-width: 0; }
        .mt-question { font-size: 14px; font-weight: 600; color: #e2e8f0; line-height: 1.4; margin-bottom: 6px; }
        .mt-meta { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
        .mt-teams { font-size: 12px; color: #94a3b8; }
        .mt-date  { font-size: 11px; color: #475569; }
        .mt-outcomes { font-size: 11px; color: #334155; }
        .mt-right { display: flex; align-items: center; gap: 12px; flex-shrink: 0; }
        .mt-vol { font-size: 12px; color: #475569; font-family: 'JetBrains Mono', monospace; }
        .mt-chevron { font-size: 10px; color: #475569; width: 16px; text-align: center; }
        .market-body { border-top: 1px solid #1e293b; }

        /* ── Scanner card ── */
        .scanner-card { padding: 20px; }
        .sc-head { margin-bottom: 16px; }
        .sc-question { font-size: 13px; color: #94a3b8; margin-bottom: 6px; }
        .sc-meta { display: flex; gap: 14px; align-items: center; }
        .sc-vol,.sc-liq { font-size: 12px; color: #475569; font-family: 'JetBrains Mono', monospace; }
        .sc-link { font-size: 12px; color: #4ade80; font-weight: 600; margin-left: auto; }
        .sc-link:hover { text-decoration: underline; }

        /* Score input */
        .sc-score-row { display: flex; align-items: center; justify-content: center; gap: 24px; background: #080e1c; border: 1px solid #1e293b; border-radius: 12px; padding: 20px; margin-bottom: 14px; }
        .sc-team-block { display: flex; flex-direction: column; align-items: center; gap: 10px; flex: 1; max-width: 180px; }
        .sc-team-name { font-size: 13px; color: #94a3b8; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 100%; }
        .sc-ctrl { display: flex; align-items: center; gap: 14px; }
        .sc-btn-num { width: 36px; height: 36px; border-radius: 8px; background: #111827; border: 1px solid #1e293b; color: #e2e8f0; font-size: 20px; line-height: 1; display: flex; align-items: center; justify-content: center; transition: all .15s; }
        .sc-btn-num:hover { background: #1e293b; border-color: #334155; }
        .sc-num { font-size: 36px; font-weight: 700; font-family: 'JetBrains Mono', monospace; color: #f1f5f9; min-width: 32px; text-align: center; }
        .sc-dash { font-size: 28px; color: #334155; font-weight: 300; flex-shrink: 0; }

        /* Impossible tags */
        .sc-impossible-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 14px; background: rgba(248,113,113,.05); border: 1px solid rgba(248,113,113,.12); border-radius: 8px; margin-bottom: 14px; }
        .sc-imp-label { font-size: 11px; color: #64748b; flex-shrink: 0; }
        .sc-imp-tag { font-size: 13px; font-weight: 700; font-family: 'JetBrains Mono', monospace; color: #fca5a5; background: rgba(248,113,113,.12); border: 1px solid rgba(248,113,113,.25); border-radius: 6px; padding: 2px 8px; }
        .sc-imp-none { font-size: 12px; color: #475569; }

        /* Scan button */
        .sc-scan-btn { width: 100%; padding: 13px; background: rgba(74,222,128,.12); border: 1px solid rgba(74,222,128,.35); border-radius: 10px; color: #4ade80; font-size: 14px; font-weight: 700; transition: all .15s; margin-bottom: 16px; letter-spacing: .01em; }
        .sc-scan-btn:hover:not(:disabled) { background: rgba(74,222,128,.2); }
        .sc-scan-btn:disabled { opacity: .5; cursor: not-allowed; }
        .sc-scan-busy { animation: pulse .8s ease-in-out infinite; }
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.5} }

        /* Results */
        .sc-results { border-top: 1px solid #1e293b; padding-top: 16px; }
        .sc-results-hdr { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
        .sc-results-title { font-size: 13px; font-weight: 700; color: #94a3b8; }
        .sc-group { margin-bottom: 14px; }
        .sc-group-lbl { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .1em; margin-bottom: 8px; }
        .sc-result-row { display: flex; align-items: center; gap: 14px; padding: 11px 14px; border-radius: 10px; margin-bottom: 6px; }
        .sc-result-yes { background: rgba(74,222,128,.06); border: 1px solid rgba(74,222,128,.18); }
        .sc-result-no  { background: rgba(255,255,255,.02); border: 1px solid #1e293b; }
        .scr-score { font-size: 18px; font-weight: 700; font-family: 'JetBrains Mono', monospace; color: #f1f5f9; min-width: 52px; }
        .scr-info  { flex: 1; display: flex; flex-direction: column; gap: 2px; }
        .scr-no-price { font-size: 14px; color: #e2e8f0; }
        .scr-liq   { font-size: 11px; }
        .scr-detail-btn { background: rgba(74,222,128,.1); border: 1px solid rgba(74,222,128,.3); color: #4ade80; border-radius: 8px; padding: 7px 13px; font-size: 12px; font-weight: 600; flex-shrink: 0; transition: background .15s; }
        .scr-detail-btn:hover { background: rgba(74,222,128,.2); }
        .scr-detail-dim { background: rgba(255,255,255,.03); border-color: #1e293b; color: #475569; }
        .scr-detail-dim:hover { background: rgba(255,255,255,.06); }

        /* ── Orderbook modal ── */
        .overlay { position: fixed; inset: 0; background: rgba(0,0,0,.8); backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; z-index: 200; padding: 16px; }
        .modal { background: #0c1322; border: 1px solid #1e293b; border-radius: 18px; padding: 26px; width: 100%; max-width: 440px; max-height: 90vh; overflow-y: auto; }
        .modal-hdr { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
        .modal-title { font-size: 16px; font-weight: 700; color: #f1f5f9; }
        .modal-sub { font-size: 13px; color: #64748b; margin-top: 4px; }
        .close-btn { background: rgba(255,255,255,.06); border: none; color: #94a3b8; width: 30px; height: 30px; border-radius: 7px; font-size: 13px; cursor: pointer; }
        .modal-loading { text-align: center; padding: 40px 0; color: #475569; font-size: 13px; }
        .liq-banner { border: 1px solid; border-radius: 10px; padding: 12px 15px; font-size: 13px; font-weight: 600; margin-bottom: 18px; line-height: 1.4; }
        .liq-yes { background: rgba(74,222,128,.08); border-color: rgba(74,222,128,.3); color: #4ade80; }
        .liq-no  { background: rgba(248,113,113,.08); border-color: rgba(248,113,113,.3); color: #f87171; }
        .metrics { display: grid; grid-template-columns: repeat(4,1fr); gap: 6px; margin-bottom: 16px; }
        .metric { background: rgba(255,255,255,.03); border-radius: 8px; padding: 9px; text-align: center; }
        .metric-lbl { font-size: 9px; color: #475569; text-transform: uppercase; letter-spacing: .08em; margin-bottom: 4px; }
        .metric-val { font-size: 14px; font-weight: 700; font-family: 'JetBrains Mono', monospace; color: #e2e8f0; }
        .book-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 12px; }
        .book-side-lbl { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .09em; margin-bottom: 7px; }
        .book-row { display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 5px; font-family: 'JetBrains Mono', monospace; }
        .book-empty { font-size: 12px; color: #334155; font-style: italic; }
        .book-note { font-size: 11px; color: #475569; line-height: 1.55; background: rgba(255,255,255,.02); border-radius: 7px; padding: 9px 12px; margin-bottom: 16px; }
        .pm-btn { display: block; text-align: center; background: rgba(74,222,128,.1); border: 1px solid rgba(74,222,128,.3); border-radius: 9px; padding: 12px; color: #4ade80; font-weight: 600; font-size: 14px; transition: background .15s; }
        .pm-btn:hover { background: rgba(74,222,128,.18); }

        /* Responsive */
        @media (max-width: 600px) {
          .intro-title { font-size: 18px; }
          .metrics { grid-template-columns: repeat(2,1fr); }
          .sc-score-row { padding: 14px; gap: 12px; }
          .sc-num { font-size: 28px; }
          .hdr-count { display: none; }
        }
      `}</style>
    </>
  )
}
