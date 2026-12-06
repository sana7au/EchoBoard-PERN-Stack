import config from '../config/env.js'
import { sendOtpEmail, verifyMailer } from '../utils/mailer.js'

// Checks the email setup and sends one real test email.
//   npm run mail:check -- you@gmail.com
// 1) connects and logs in to the SMTP server   2) sends an OTP style email to the address you give.
// The test code is made up (123456) and is not saved anywhere, so it does not open any account.

const HELP = {
  EAUTH:
    'The server refused the login. For Gmail: turn on 2-Step Verification, create an App Password and put those 16 letters in SMTP_PASS (not your normal password).',
  ESOCKET: 'Could not reach the server. Check SMTP_HOST and SMTP_PORT, your internet and your firewall or antivirus.',
  ETIMEDOUT: 'The connection timed out. Some networks block ports 587 and 465. Try the other port or another network.',
  ECONNECTION: 'The connection failed. Check SMTP_HOST and SMTP_PORT.',
  EDNS: 'The host name was not found. Check SMTP_HOST for typing mistakes.'
}

async function main() {
  const to = (process.argv[2] || '').trim()

  console.log('')
  console.log('EchoBoard email check')
  console.log('---------------------')
  console.log(`SMTP_HOST : ${config.mail.host || '(empty)'}`)
  console.log(`SMTP_PORT : ${config.mail.port}${config.mail.port === 465 ? ' (SSL)' : ' (STARTTLS)'}`)
  console.log(`SMTP_USER : ${config.mail.user || '(empty)'}`)
  console.log(`SMTP_PASS : ${config.mail.pass ? `set (${config.mail.pass.length} characters)` : '(empty)'}`)
  console.log(`MAIL_FROM : ${config.mail.from}`)
  console.log('')

  const check = await verifyMailer()

  if (!check.configured) {
    console.log(`Not configured: ${check.message}`)
    process.exitCode = 1
    return
  }

  if (!check.ok) {
    console.log(`FAILED to connect: ${check.message}`)
    if (check.code && HELP[check.code]) console.log(`Hint: ${HELP[check.code]}`)
    process.exitCode = 1
    return
  }

  console.log(`OK: ${check.message}`)

  if (!to) {
    console.log('')
    console.log('No address given, so no email was sent. To send a test email run:')
    console.log('  npm run mail:check -- you@example.com')
    return
  }

  try {
    await sendOtpEmail(to, '123456', config.otp.expiryMinutes)
    console.log(`OK: test email sent to ${to}. Check the inbox (and the spam folder).`)
  } catch (error) {
    console.log(`FAILED to send: ${error.message}`)
    if (error.code && HELP[error.code]) console.log(`Hint: ${HELP[error.code]}`)
    process.exitCode = 1
  }
}

main().then(() => process.exit(process.exitCode || 0))