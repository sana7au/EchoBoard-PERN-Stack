import express from 'express'
import cors from 'cors'
import pool from './db/pool.js'
import config from './config/env.js'
import authRouter from './routes/auth.js'

const app = express()

app.use(cors({ origin: config.clientOrigin }))
app.use(express.json())

// Health check route
app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW()')

    res.status(200).json({
      status: 'success',
      message: 'EchoBoard server is running',
      database: 'connected',
      time: result.rows[0].now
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
app.use('/api/auth', authRouter)

// Unknown API routes return the standard error shape
app.use('/api', (req, res) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Route not found' }
  })
})

// Last-resort error handler (always JSON)
app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error)
  }

  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON.' }
    })
  }

  console.error('Unhandled error:', error.message)
  return res.status(500).json({
    error: { code: 'SERVER_ERROR', message: 'Something went wrong on the server.' }
  })
})

export default app