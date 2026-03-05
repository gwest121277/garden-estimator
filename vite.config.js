import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const serpApiKey = (env.SERPAPI_API_KEY || env.VITE_SERPAPI_API_KEY || '').trim()
  const pricingLocation = (env.PRICING_LOCATION || 'Lincoln, California, United States').trim()

  return {
    plugins: [
      react(),
      {
        name: 'local-serpapi-price-endpoint',
        configureServer(server) {
          server.middlewares.use('/api/serp-price', async (req, res) => {
            try {
              if (!serpApiKey) {
                res.statusCode = 400
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ error: 'Missing SERPAPI_API_KEY' }))
                return
              }

              const reqUrl = new URL(req.url || '', 'http://localhost')
              const query = reqUrl.searchParams.get('query') || ''
              if (!query) {
                res.statusCode = 400
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ error: 'Missing query' }))
                return
              }

              const endpoint = `https://serpapi.com/search.json?engine=google_shopping&q=${encodeURIComponent(query)}&location=${encodeURIComponent(pricingLocation)}&hl=en&gl=us&api_key=${encodeURIComponent(serpApiKey)}`
              const response = await fetch(endpoint)
              const payload = await response.json()

              if (!response.ok) {
                res.statusCode = response.status
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ error: payload?.error || 'SerpAPI request failed' }))
                return
              }

              const results = Array.isArray(payload?.shopping_results) ? payload.shopping_results : []
              const queryLower = query.toLowerCase()

              const wants2x6 = queryLower.includes('2x6')
              const wants2x4 = queryLower.includes('2x4')
              const wantsRedwood = queryLower.includes('redwood')
              const wantsDouglas = queryLower.includes('douglas')
              const wantsKilnDried = queryLower.includes('kiln')
              const wantsNumber2 = queryLower.includes('#2') || queryLower.includes('no. 2') || queryLower.includes('number 2')

              const parsedCandidates = results
                .map((item) => {
                  const title = String(item?.title || '').toLowerCase()
                  const normalizedTitle = title
                    .replace(/×/g, 'x')
                    .replace(/\s+/g, ' ')
                    .trim()
                  const source = String(item?.source || '').toLowerCase()
                  const extracted = item?.extracted_price
                  const parsed = typeof extracted === 'number'
                    ? extracted
                    : Number.parseFloat(String(item?.price || '').replace(/[^0-9.]/g, ''))

                  if (!Number.isFinite(parsed)) {
                    return null
                  }

                  const has2x6 = /\b2\s*(?:-?\s*in(?:ch(?:es)?)?)?\s*x\s*6\s*(?:-?\s*in(?:ch(?:es)?)?)?\b|\b2x6\b/.test(normalizedTitle)
                  const has2x4 = /\b2\s*(?:-?\s*in(?:ch(?:es)?)?)?\s*x\s*4\s*(?:-?\s*in(?:ch(?:es)?)?)?\b|\b2x4\b/.test(normalizedTitle)
                  const has8ft = /\b8\s*(?:-?\s*ft|\s*foot|\s*feet|')\b|\bx\s*8\b/.test(normalizedTitle)
                  const has10ft = /\b10\s*(?:-?\s*ft|\s*foot|\s*feet|')\b|\bx\s*10\b/.test(normalizedTitle)
                  const hasThinBoard = /\b5\s*\/\s*8\b|\b3\s*\/\s*4\b|\b1\s*\/\s*2\b/.test(normalizedTitle)
                  const hasRedwood = normalizedTitle.includes('redwood')
                  const hasDouglasOrFir = normalizedTitle.includes('douglas') || /\bfir\b/.test(normalizedTitle)

                  if (wantsRedwood && !hasRedwood) {
                    return null
                  }
                  if (wantsDouglas && hasRedwood) {
                    return null
                  }

                  let score = 0
                  if (source.includes('lowes') || source.includes('lowe\'s')) score += 10
                  if (wants2x6) {
                    if (has2x6) score += 8
                    if (has2x4) score -= 8
                  }
                  if (wants2x4) {
                    if (has2x4) score += 8
                    if (has2x6) score -= 8
                  }
                  if (has8ft) score += 6
                  if (has10ft) score -= 10
                  if (hasThinBoard) score -= 8
                  if (wantsRedwood && hasRedwood) score += 4
                  if (wantsDouglas && hasDouglasOrFir) score += 4
                  if (wantsKilnDried && title.includes('kiln')) score += 3
                  if (wantsNumber2 && (title.includes('#2') || title.includes('no. 2') || title.includes('number 2') || title.includes('2 better') || title.includes('2&better'))) score += 2

                  return {
                    item,
                    parsed,
                    score,
                    position: Number(item?.position) || 999,
                  }
                })
                .filter(Boolean)

              parsedCandidates.sort((a, b) => {
                if (b.score !== a.score) return b.score - a.score
                return a.position - b.position
              })

              const best = parsedCandidates[0]
              const parsedPrice = best ? best.parsed : null

              res.statusCode = 200
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ price: Number.isFinite(parsedPrice) ? parsedPrice : null }))
            } catch {
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Local API error while fetching price' }))
            }
          })
        },
      },
    ],
    envPrefix: ['VITE_', 'SERPAPI_'],
  }
})
