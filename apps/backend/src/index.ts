import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import path from 'path'
import gameRoutes from './routes/games'
import authRoutes from './routes/auth'
import hypersnapRoutes from './routes/hypersnap'
import serviceRoutes from './routes/service'

dotenv.config()

const app = express()
const PORT = process.env.PORT || 4000

app.use(cors())
app.use(express.json())

// API Routes
app.use('/api/auth', authRoutes)
app.use('/api/games', gameRoutes)
app.use('/api/hypersnap', hypersnapRoutes)
app.use('/api/service', serviceRoutes)

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' })
})

// Serve frontend static files. dotfiles:'allow' — the miniapp manifest at
// /.well-known/farcaster.json is what Hypersnap clients fetch to verify and
// embed the app (manifest.webhookUrl points at the node's token webhook, so
// the clients handle notification opt-in end-to-end).
const frontendDist = path.join(__dirname, '../../frontend/dist')
app.use(express.static(frontendDist, { dotfiles: 'allow' }))

// SPA fallback — serve index.html for all non-API routes
app.get('*', (req, res) => {
  res.sendFile(path.join(frontendDist, 'index.html'))
})

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`)
})
