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
      secure: config.mail.port === 465,
      auth: config.mail.user ? { user: config.mail.user, pass: config.mail.pass } : undefined
    })
  }

  return transporter
}

export async function sendOtpEmail(to, code, expiryMinutes) {
  const transport = getTransporter()

  // Console fallback: no SMTP configured
  if (!transport) {
    console.log('')
    console.log('==================== EchoBoard OTP (console fallback) ====================')
    console.log(`  To:    ${to}`)
    console.log(`  Code:  ${code}   (valid for ${expiryMinutes} minutes)`)
    console.log('==========================================================================')
    console.log('')
    return { delivered: false, mode: 'console' }
  }

  await transport.sendMail({
    from: config.mail.from,
    to,
    subject: 'Your EchoBoard verification code',
    text: `Your EchoBoard verification code is ${code}. It expires in ${expiryMinutes} minutes. If you did not request this, you can ignore this email.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #faf7f0; color: #1f2d2b;">
        <h2 style="color: #0f766e; margin: 0 0 12px;">EchoBoard</h2>
        <p>Your verification code is:</p>
        <p style="font-size: 32px; letter-spacing: 8px; font-weight: bold; color: #134e4a; margin: 16px 0;">${code}</p>
        <p>It expires in ${expiryMinutes} minutes. If you did not request this, you can ignore this email.</p>
      </div>
    `
  })

  return { delivered: true, mode: 'smtp' }
}