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

const APP_NAME = process.env.MAIL_APP_NAME || 'AI Skill Chat'

/**
 * 仅显示发件人名称，不显示真实邮箱地址。
 * SMTP_FROM 用于隐藏真实发件地址：
 *   - 未设置 SMTP_FROM，或与 SMTP_USER 相同：发件地址 = SMTP_USER（真实地址会出现在邮件里）
 *   - SMTP_FROM 填写了「别名」等不同地址：发件地址显示为它，真实地址不出现在 From 中，
 *     此时真实地址作为 Reply-To，保证用户回复仍能到达
 * SMTP_FROM_NAME 可自定义发件人显示名。
 *
 * 注意：SMTP 协议要求 From 必须是一个真实存在的邮箱地址，无法做到"完全不显示地址"；
 * 想让发件地址看起来完全自定义（如 no-reply@你的域名），需要自有域名 + 支持该域名的企业邮箱，
 * 并配置 SPF/DKIM，否则邮件容易被判为垃圾邮件。
 */
function resolveSender(): { from: string; replyTo?: string } {
  const realAddress = (process.env.SMTP_USER || '').trim()
  const configuredFrom = (process.env.SMTP_FROM || '').trim()
  const displayName = (process.env.SMTP_FROM_NAME || APP_NAME).trim()
  const usingAlias = !!configuredFrom && configuredFrom.toLowerCase() !== realAddress.toLowerCase()

  const fromAddress = usingAlias ? configuredFrom : realAddress
  return {
    from: `${displayName} <${fromAddress}>`,
    // 使用别名发信时，把真实邮箱放到 Reply-To，避免用户回复无人接收
    // 只有真实地址是合法邮箱时才设置 Reply-To（Resend 的 SMTP_USER 是 'resend'，不是邮箱）
    replyTo: usingAlias && realAddress.includes('@') ? realAddress : undefined,
  }
}

export async function sendVerificationCode(toEmail: string, code: string): Promise<void> {
  const transport = getTransporter()
  const { from, replyTo } = resolveSender()

  await transport.sendMail({
    from,
    ...(replyTo ? { replyTo } : {}),
    to: toEmail,
    subject: `[${APP_NAME}] 登录验证码 ${code}`,
    text: `您的登录验证码是：${code}\n\n验证码 5 分钟内有效，请勿告知他人。\n\n如果不是您本人操作，请忽略此邮件。`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 32px;">
        <h2 style="color: #1e293b; margin: 0 0 16px;">${APP_NAME} 登录验证码</h2>
        <p style="color: #64748b; font-size: 14px; line-height: 1.6;">您正在登录 ${APP_NAME}，验证码为：</p>
        <div style="margin: 24px 0; text-align: center;">
          <span style="display: inline-block; padding: 16px 32px; background: linear-gradient(135deg, #f59e0b, #f97316); color: #fff; font-size: 32px; font-weight: 700; letter-spacing: 8px; border-radius: 12px;">${code}</span>
        </div>
        <p style="color: #94a3b8; font-size: 12px; line-height: 1.6;">验证码 5 分钟内有效，请勿告知他人。如果不是您本人操作，请忽略此邮件。</p>
        <p style="color: #cbd5e1; font-size: 11px; line-height: 1.6; margin-top: 20px;">本邮件由系统自动发出，请勿直接回复。</p>
      </div>
    `,
  })
}
