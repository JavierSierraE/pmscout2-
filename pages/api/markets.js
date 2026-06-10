// pages/api/markets.js
// Fetches today's football Exact Score markets from Polymarket Gamma API.
// No API key required — Polymarket is fully public.

const GAMMA = 'https://gamma-api.polymarket.com'

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()
  try {
    const markets = await fetchTodaysFootballMarkets()
    return res.status(200).json({ markets, ok: true })
  } catch (err) {
    console.error('markets error:', err.message)
    return res.status(200).json({ markets: MOCK_MARKETS, ok: false, mock: true })
  }
}

async function fetchTodaysFootballMarkets() {
  const today = new Date()
  // Look at a 3-day window (yesterday → tomorrow) to catch markets that
  // started yesterday and end tonight, or start today and end tomorrow.
  const from = new Date(today); from.setDate(from.getDate() - 1)
  const to   = new Date(today); to.setDate(to.getDate() + 2)

  const seen    = new Set()
  const markets = []

  // Multiple search strategies to maximise recall
  const queries = [
    `${GAMMA}/markets?active=true&closed=false&limit=200&tag_slug=soccer`,
    `${GAMMA}/markets?active=true&closed=false&limit=200&tag_slug=sports&_search=soccer+score`,
    `${GAMMA}/markets?active=true&closed=false&limit=200&_search=exact+score`,
    `${GAMMA}/markets?active=true&closed=false&limit=200&_search=correct+score`,
    `${GAMMA}/markets?active=true&closed=false&limit=200&_search=final+score+soccer`,
    `${GAMMA}/markets?active=true&closed=false&limit=200&_search=football+score`,
  ]

  for (const url of queries) {
    try {
      const r = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      })
      if (!r.ok) continue
      const data = await r.json()
      const items = Array.isArray(data) ? data : (data.markets || data.data || [])

      for (const m of items) {
        if (!m.id || seen.has(m.id)) continue
        if (!isExactScoreMarket(m)) continue
        // Filter to markets ending within our window
        if (m.endDateIso) {
          const end = new Date(m.endDateIso)
          if (end < from || end > to) continue
        }
        seen.add(m.id)
        markets.push(shapeMarket(m))
      }
    } catch (e) {
      console.warn('query failed', e.message)
    }
  }

  // Sort by end date ascending (earliest ending first — most urgent)
  markets.sort((a, b) => new Date(a.endDate) - new Date(b.endDate))
  return markets
}

function isExactScoreMarket(m) {
  const q = (m.question || '').toLowerCase()
  const hasScore = q.includes('exact score') || q.includes('correct score') ||
                   q.includes('resultado exacto') || q.includes('final score') ||
                   q.includes('score exactly') || q.includes('scorecast')
  const isSoccer = q.includes('soccer') || q.includes('football') || q.includes('fútbol') ||
                   q.includes(' fc ') || q.includes(' vs ') || q.includes(' united') ||
                   q.includes(' city') || q.includes(' madrid') || q.includes(' milan') ||
                   q.includes('premier') || q.includes('bundesliga') || q.includes('serie a') ||
                   q.includes('champions') || q.includes('laliga') || q.includes('la liga') ||
                   q.includes('ligue 1') || q.includes('mls') || q.includes('copa')
  return hasScore && isSoccer
}

function shapeMarket(m) {
  let outcomes = []
  try {
    const names    = JSON.parse(m.outcomes      || '[]')
    const prices   = JSON.parse(m.outcomePrices || '[]')
    const tokenIds = JSON.parse(m.clobTokenIds  || '[]')
    outcomes = names.map((name, i) => ({
      name,
      price:   parseFloat(prices[i])  || 0,
      tokenId: tokenIds[i]            || null,
    }))
  } catch (_) {}

  // Try to extract team names from question like "Team A vs Team B - Exact Score"
  const vsMatch = (m.question || '').match(/^(.+?)\s+vs\.?\s+(.+?)[\s\-–—]/i)
  const homeTeam = vsMatch ? vsMatch[1].trim() : ''
  const awayTeam = vsMatch ? vsMatch[2].trim() : ''

  return {
    id:        m.id,
    slug:      m.slug || m.id,
    question:  m.question || '',
    homeTeam,
    awayTeam,
    endDate:   m.endDateIso || m.endDate || '',
    outcomes,
    volume:    parseFloat(m.volume)    || 0,
    liquidity: parseFloat(m.liquidity) || 0,
    url:       `https://polymarket.com/event/${m.slug || m.id}`,
  }
}

// ── Mock data (used if Polymarket API is unreachable) ────────────────────────
const MOCK_MARKETS = [
  {
    id: 'mock-1', slug: 'mock-rm-atm',
    question: 'Real Madrid vs Atletico Madrid - Exact Score (La Liga)',
    homeTeam: 'Real Madrid', awayTeam: 'Atletico Madrid',
    endDate: new Date().toISOString(),
    volume: 52000, liquidity: 14000,
    url: 'https://polymarket.com',
    outcomes: [
      { name: '0-0', price: 0.05, tokenId: 't00' },
      { name: '1-0', price: 0.14, tokenId: 't10' },
      { name: '0-1', price: 0.09, tokenId: 't01' },
      { name: '1-1', price: 0.10, tokenId: 't11' },
      { name: '2-0', price: 0.11, tokenId: 't20' },
      { name: '2-1', price: 0.12, tokenId: 't21' },
      { name: '0-2', price: 0.06, tokenId: 't02' },
      { name: '1-2', price: 0.07, tokenId: 't12' },
      { name: '2-2', price: 0.05, tokenId: 't22' },
      { name: '3-0', price: 0.04, tokenId: 't30' },
      { name: '3-1', price: 0.05, tokenId: 't31' },
      { name: '0-3', price: 0.03, tokenId: 't03' },
      { name: 'Other', price: 0.09, tokenId: 'tOth' },
    ],
  },
  {
    id: 'mock-2', slug: 'mock-mci-ars',
    question: 'Manchester City vs Arsenal - Correct Score (Premier League)',
    homeTeam: 'Manchester City', awayTeam: 'Arsenal',
    endDate: new Date().toISOString(),
    volume: 41000, liquidity: 11000,
    url: 'https://polymarket.com',
    outcomes: [
      { name: '0-0', price: 0.06, tokenId: 'u00' },
      { name: '1-0', price: 0.13, tokenId: 'u10' },
      { name: '0-1', price: 0.08, tokenId: 'u01' },
      { name: '1-1', price: 0.10, tokenId: 'u11' },
      { name: '2-1', price: 0.14, tokenId: 'u21' },
      { name: '1-2', price: 0.07, tokenId: 'u12' },
      { name: '2-0', price: 0.11, tokenId: 'u20' },
      { name: '2-2', price: 0.06, tokenId: 'u22' },
      { name: '3-1', price: 0.05, tokenId: 'u31' },
      { name: 'Other', price: 0.20, tokenId: 'uOth' },
    ],
  },
]
