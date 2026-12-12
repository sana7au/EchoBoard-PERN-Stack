import nodemailer from 'nodemailer'
import config from '../config/env.js'

let transporter = null

function getTransporter() {
  if (!config.mail.host) {
    return null
  }

  if (!transporter) {
      transporter = nodemailer.createTransport({
      host: config.mail.host,
      port: config.mail.port,
      // Port 465 starts encrypted. Port 587 starts plain and upgrades with STARTTLS (nodemailer does this itself).
      secure: config.mail.port === 465,
      auth: config.mail.user ? { user: config.mail.user, pass: config.mail.pass } : undefined,
      // A blocked port or a wrong host fails in seconds instead of hanging the sign-up request
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000
    })
  }

  return transporter
}

function parseFrom(from) {
  const match = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(from)
  return match ? { name: match[1].trim() || 'EchoBoard', email: match[2].trim() } : { name: 'EchoBoard', email: from.trim() }
}

async function deliver(transport, { to, subject, text, html }) {
  if (config.mail.brevoKey) {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': config.mail.brevoKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: parseFrom(config.mail.from), to: [{ email: to }], subject, textContent: text, htmlContent: html })
    })

    if (!response.ok) throw new Error(`Brevo API error ${response.status}`)
    return
  }

  await transport.sendMail({ from: config.mail.from, to, subject, text, html })
}

// Checks the SMTP settings without sending anything: connects and logs in.
// Used by `npm run mail:check`. Returns { configured, ok, message, code }.
export async function verifyMailer() {
  const transport = getTransporter()

  if (!transport) {
    return {
      configured: false,
      ok: false,
      message: 'SMTP_HOST is empty, so OTP codes are printed in the server terminal (console fallback).'
    }
  }

  try {
    await transport.verify()
    return { configured: true, ok: true, message: 'Connected and logged in to the SMTP server.' }
  } catch (error) {
    return { configured: true, ok: false, message: error.message, code: error.code }
  }
}

// purpose: 'register' (verify an email) or 'reset' (reset a password)
export async function sendOtpEmail(to, code, expiryMinutes, purpose = 'register') {
  const transport = getTransporter()
  const reset = purpose === 'reset'

  // Console fallback: no SMTP configured
  if (!transport && !config.mail.brevoKey) {
    console.log('')
    console.log(
      reset
        ? '============ EchoBoard PASSWORD RESET code (console fallback) ============'
        : '==================== EchoBoard OTP (console fallback) ===================='
    )
    console.log(`  To:    ${to}`)
    console.log(`  Code:  ${code}   (valid for ${expiryMinutes} minutes)`)
    console.log('==========================================================================')
    console.log('')
    return { delivered: false, mode: 'console' }
  }

  const subject = reset ? 'Your EchoBoard password reset code' : 'Your EchoBoard verification code'
  const lead = reset ? 'Your password reset code is' : 'Your verification code is'
  const ignore = reset
    ? 'If you did not ask to reset your password, you can ignore this email. Your password stays the same.'
    : 'If you did not request this, you can ignore this email.'

  await deliver(transport, { 
    to, 
    subject,
    text: `${lead} ${code}. It expires in ${expiryMinutes} minutes. ${ignore}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #faf7f0; color: #1f2d2b;">
        <h2 style="color: #0f766e; margin: 0 0 12px;">EchoBoard</h2>
        <p>${lead}:</p>
        <p style="font-size: 32px; letter-spacing: 8px; font-weight: bold; color: #134e4a; margin: 16px 0;">${code}</p>
        <p>It expires in ${expiryMinutes} minutes. ${ignore}</p>
      </div>
    `
  })

  return { delivered: true, mode: 'smtp' }
}

// Tells the owner of the mailbox that the password was just changed (so a change they did not make is noticed)
export async function sendPasswordChangedEmail(to) {
  const transport = getTransporter()

  if (!transport && !config.mail.brevoKey) {
    console.log('')
    console.log(`  EchoBoard notice (console fallback): the password of ${to} was just changed.`)
    console.log('')
    return { delivered: false, mode: 'console' }
  }

  const text =
    'The password of your EchoBoard account was just changed, and you were logged out on your other devices. ' +
    'If this was not you, reset your password again right away.'

  await deliver(transport, { 
    to, 
    subject: 'Your EchoBoard password was changed',
    text,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #faf7f0; color: #1f2d2b;">
        <h2 style="color: #0f766e; margin: 0 0 12px;">EchoBoard</h2>
        <p>${text}</p>
      </div>
    `
  })

  return { delivered: true, mode: 'smtp' }
}