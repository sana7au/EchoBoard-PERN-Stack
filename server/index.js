import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import pool from './config/db.js'

dotenv.config()

const app = express()

app.use(cors())
app.use(express.json())

// Health Check Route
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

// Start Server
const PORT = process.env.PORT || 5000

app.listen(PORT, () => {
  console.log(`EchoBoard server running on port ${PORT}`)
})