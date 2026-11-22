import http from 'node:http'
import app from './app.js'
import config from './config/env.js'
import { attachPollSocket } from './realtime/pollSocket.js'
import { startPollCloser } from './jobs/pollCloser.js'
import { startClusterRetry } from './jobs/clusterRetry.js'

const server = http.createServer(app)

// Socket.io shares this HTTP server (live poll results)
attachPollSocket(server)

server.listen(config.port, () => {
  console.log(`EchoBoard server running on port ${config.port}`)

  // Scheduled jobs run inside this same process (poll opening and closing, clustering retry)
  startPollCloser()
  startClusterRetry()
})