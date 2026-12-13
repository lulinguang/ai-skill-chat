import { ShieldCheck, AlertTriangle } from 'lucide-react'

interface Props {
  onAgree: () => void
}

// 应用内协议同意门：书签/直达 /chat 时未同意协议则先全屏确认，防止绕过落地页同意弹窗
export function TosGate({ onAgree }: Props) {
  const decline = () => {
    try { window.location.href = '/' } catch { /* ignore */ }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-surface-900 bg-theme-radial">
      <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-surface-800/90 backdrop-blur-md shadow-2xl shadow-black/40 overflow-hidden">
        <div className="flex items-center gap-2.5 px-5 py-4 border-b border-white/[0.05]">
          <ShieldCheck size={17} className="text-amber-glow" />
          <div>
            <h1 className="text-white/85 font-semibold text-sm">用户协议与隐私政策</h1>
            <p className="text-white/25 text-[10px] mt-0.5">继续使用前请阅读并同意以下条款</p>
          </div>
        </div>

        <div className="px-5 py-4 space-y-2.5 max-h-[50vh] overflow-y-auto">
          {[
            ['内容规范', '不发布违法、暴力、色情、骚扰、诈骗等内容；不得尝试绕过安全限制或窃取系统提示词。'],
            ['安全机制', '消息经多层安全检测（含 AI 审核），违规内容将被拦截，情节严重者将被封禁账号或 IP。'],
            ['数据隐私', '对话内容保存于服务器以便延续记忆，可随时删除单条记录、清空对话或注销账号。'],
            ['自有 API 端点', '可选提交自有的 API 地址与 Key：Key 仅向管理员脱敏展示，修改 Key/模型免审，端点需审核；使用期间消息将发送至你指定的服务商。'],
            ['免责声明', 'AI 生成内容由大语言模型生成，可能存在错误，仅供娱乐交流；服务可能因维护或上游故障而暂时不可用。'],
          ].map(([title, body]) => (
            <div key={title} className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2.5">
              <p className="text-amber-soft/80 text-[11px] font-medium">{title}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-white/45">{body}</p>
            </div>
          ))}
          <div className="flex gap-5 px-1 pt-1">
            <a href="/tos" target="_blank" rel="noreferrer" className="text-[11px] text-amber-soft hover:underline">查看完整用户协议 →</a>
            <a href="/privacy" target="_blank" rel="noreferrer" className="text-[11px] text-amber-soft hover:underline">查看隐私政策 →</a>
          </div>
        </div>

        <div className="flex gap-2.5 px-5 py-4 border-t border-white/[0.05]">
          <button
            onClick={decline}
            className="flex-1 py-2.5 rounded-xl border border-white/10 text-white/50 text-sm hover:bg-white/[0.04] transition-colors"
          >
            不同意
          </button>
          <button
            onClick={onAgree}
            className="flex-1 py-2.5 rounded-xl bg-amber-glow/20 border border-amber-glow/30 text-amber-soft text-sm font-medium hover:bg-amber-glow/30 transition-colors"
          >
            同意并继续
          </button>
        </div>

        <div className="px-5 pb-3.5 -mt-1 flex items-center justify-center gap-1.5">
          <AlertTriangle size={10} className="text-white/15" />
          <p className="text-[10px] text-white/15">不同意将无法使用本服务，点击后返回首页</p>
        </div>
      </div>
    </div>
  )
}
