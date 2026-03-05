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
                  const source = String(item?.source || '').toLowerCase()
                  const extracted = item?.extracted_price
                  const parsed = typeof extracted === 'number'
                    ? extracted
                    : Number.parseFloat(String(item?.price || '').replace(/[^0-9.]/g, ''))

                  if (!Number.isFinite(parsed)) {
                    return null
                  }

                  let score = 0
                  if (source.includes('lowes') || source.includes('lowe\'s')) score += 6
                  if (wants2x6 && (title.includes('2x6') || title.includes('2 in x 6') || title.includes('2" x 6"'))) score += 5
                  if (wants2x4 && (title.includes('2x4') || title.includes('2 in x 4') || title.includes('2" x 4"'))) score += 5
                  if (title.includes('8') || title.includes('8 ft') || title.includes('8\'')) score += 2
                  if (wantsRedwood && title.includes('redwood')) score += 2
                  if (wantsDouglas && (title.includes('douglas') || title.includes('fir'))) score += 2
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
