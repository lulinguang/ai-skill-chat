import nodemailer from 'nodemailer'

let transporter: nodemailer.Transporter | null = null

function getTransporter(): nodemailer.Transporter {
  if (transporter) return transporter
  const host = process.env.SMTP_HOST || 'smtp.qq.com'
  const port = parseInt(process.env.SMTP_PORT || '465', 10)
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASS

  if (!user || !pass) {
    throw new Error('SMTP 未配置：请在 .env 中设置 SMTP_USER 和 SMTP_PASS')
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  })
  return transporter
}

export function isMailConfigured(): boolean {
  return !!(process.env.SMTP_USER && process.env.SMTP_PASS)
}

export async function sendVerificationCode(toEmail: string, code: string): Promise<void> {
  const transport = getTransporter()
  const fromAddr = process.env.SMTP_FROM || process.env.SMTP_USER || ''
  const appName = 'AI Skill Chat'

  await transport.sendMail({
    from: `${appName} <${fromAddr}>`,
    to: toEmail,
    subject: `[${appName}] 登录验证码 ${code}`,
    text: `您的登录验证码是：${code}\n\n验证码 5 分钟内有效，请勿告知他人。\n\n如果不是您本人操作，请忽略此邮件。`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 32px;">
        <h2 style="color: #1e293b; margin: 0 0 16px;">AI Skill Chat 登录验证码</h2>
        <p style="color: #64748b; font-size: 14px; line-height: 1.6;">您正在登录 AI Skill Chat，验证码为：</p>
        <div style="margin: 24px 0; text-align: center;">
          <span style="display: inline-block; padding: 16px 32px; background: linear-gradient(135deg, #f59e0b, #f97316); color: #fff; font-size: 32px; font-weight: 700; letter-spacing: 8px; border-radius: 12px;">${code}</span>
        </div>
        <p style="color: #94a3b8; font-size: 12px; line-height: 1.6;">验证码 5 分钟内有效，请勿告知他人。如果不是您本人操作，请忽略此邮件。</p>
      </div>
    `,
  })
}
