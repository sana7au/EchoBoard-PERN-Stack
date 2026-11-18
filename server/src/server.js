import http from 'node:http'
import app from './app.js'
import config from './config/env.js'
import { startPollCloser } from './jobs/pollCloser.js'

// An explicit HTTP server so Socket.io can attach to it in H15
const server = http.createServer(app)

server.listen(config.port, () => {
  console.log(`EchoBoard server running on port ${config.port}`)

  // Scheduled jobs run inside this same process (poll opening and closing)
  startPollCloser()
})