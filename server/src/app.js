import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import sequelize from './db/sequelize.js'
import config from './config/env.js'
import authRouter from './routes/auth.js'
import testRouter from './routes/test.js'
import postsRouter from './routes/posts.js'
import mapRouter from './routes/map.js'
import pollsRouter from './routes/polls.js'
import issuesRouter from './routes/issues.js'
import notificationsRouter from './routes/notifications.js'
import analyticsRouter from './routes/analytics.js'
import staffRouter from './routes/staff.js'
import { authLimiter } from './middleware/rateLimit.js'
import { notFound, errorHandler } from './middleware/errors.js'
import adminRouter from './routes/admin.js'
import homeRouter from './routes/home.js'
import staffPollsRouter from './routes/staffPolls.js'
import meRouter from './routes/me.js'
import staffExportPdfRouter from './routes/staffExportPdf.js'
import searchRouter from './routes/search.js'

const app = express()

// Security headers
app.use(helmet())

// CORS whitelist: only the origins listed in CLIENT_ORIGIN
app.use(
  cors({
    origin(origin, callback) {
      // No Origin header means PowerShell, curl or server to server calls
      if (!origin || config.clientOrigins.includes(origin)) {
        return callback(null, true)
      }

      const error = new Error('Origin not allowed')
      error.code = 'CORS_BLOCKED'
      return callback(error)
    },
    // The CSV export tells the page how many posts it contains and how many were left out
    exposedHeaders: [
      'Content-Disposition',
      'X-Export-Rows',
      'X-Export-Hidden',
      'X-Export-Truncated',
      'X-Export-Min-Group',
      'X-Export-Limit'
    ]
  })
)

app.use(express.json({ limit: '100kb' }))

// Health check route
app.get('/api/health', async (req, res) => {
  try {
    const result = await sequelize.authenticate()

    res.status(200).json({
      status: 'success',
      message: 'EchoBoard server is running',
      database: 'connected',
      time: new Date().toISOString()
    })
  } catch (error) {
    console.error('Database connection error:', error.message)

    res.status(500).json({
      status: 'error',
      message: 'Database connection failed',
      database: 'disconnected'
    })
  }
})

// Routes
app.use('/api/auth', authLimiter, authRouter)
app.use('/api/home', homeRouter)
app.use('/api/search', searchRouter)
app.use('/api/me', meRouter)
app.use('/api/posts', postsRouter)
app.use('/api/polls', pollsRouter)
app.use('/api/issues', issuesRouter)
app.use('/api/notifications', notificationsRouter)
app.use('/api/staff/analytics', analyticsRouter)
app.use('/api/staff/polls', staffPollsRouter)
app.use('/api/staff', staffExportPdfRouter)
app.use('/api/staff', adminRouter)
app.use('/api/staff', staffRouter)
app.use('/api', mapRouter)

// Temporary guard test routes (removed in H40, never mounted in production)
if (config.nodeEnv !== 'production') {
  app.use('/api/test', testRouter)
}

// Unknown API routes and all errors use the standard error shape
app.use('/api', notFound)
app.use(errorHandler)

export default app