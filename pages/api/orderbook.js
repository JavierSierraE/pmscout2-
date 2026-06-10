// pages/api/orderbook.js
// Fetches live orderbook from Polymarket CLOB API for a given YES token.
// Buying NO = taking the other side of YES asks.

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()
  const { tokenId } = req.query
  if (!tokenId) return res.status(400).json({ error: 'Missing tokenId' })

  try {
    const r = await fetch(
      `https://clob.polymarket.com/book?token_id=${encodeURIComponent(tokenId)}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(6000),
      }
    )
    if (!r.ok) throw new Error(`CLOB ${r.status}`)
    const data = await r.json()

    const bids = (data.bids || []).map(o => ({ price: +o.price, size: +o.size }))
    const asks = (data.asks || []).map(o => ({ price: +o.price, size: +o.size }))

    // Best NO price = 1 − best ask on YES (cheapest YES ask = most expensive NO)
    const bestAsk     = asks.length ? asks[0].price : null
    const bestNO      = bestAsk !== null ? +(1 - bestAsk).toFixed(4) : null
    // Total USDC available to buy NO (= sum of YES ask sizes)
    const noLiquidity = asks.reduce((s, o) => s + o.size, 0)
    const hasLiquidity = asks.length > 0 && noLiquidity >= 5

    return res.status(200).json({
      bids, asks,
      midpoint:     data.mid_price ? +data.mid_price : null,
      bestNO,
      noLiquidity:  +noLiquidity.toFixed(2),
      hasLiquidity,
      spread: bids.length && asks.length
        ? +(asks[0].price - bids[0].price).toFixed(4)
        : null,
    })
  } catch (err) {
    console.error('orderbook error:', err.message)
    // Return mock book so UI degrades gracefully
    return res.status(200).json({
      bids:  [{ price: 0.04, size: 300 }, { price: 0.03, size: 600 }],
      asks:  [{ price: 0.05, size: 250 }, { price: 0.07, size: 500 }],
      midpoint: 0.045, bestNO: 0.95,
      noLiquidity: 750, hasLiquidity: true, spread: 0.01,
      mock: true,
    })
  }
}
