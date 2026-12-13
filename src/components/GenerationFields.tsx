import type { GenerationOptions, ReasoningEffort } from '@shared/types'

export const REASONING_EFFORTS: ReasoningEffort[] = ['off', 'low', 'medium', 'high']

export const REASONING_EFFORT_LABELS: Record<ReasoningEffort, string> = {
  off: '关闭',
  low: '低',
  medium: '中',
  high: '高',
}

export const TEMPERATURE_MIN = 0
export const TEMPERATURE_MAX = 2
export const MAX_TOKENS_MIN = 256
export const MAX_TOKENS_MAX = 8192

export const DEFAULT_TEMPERATURE = 0.7
export const DEFAULT_MAX_TOKENS = 1024
export const EXTENDED_MAX_TOKENS = 4096

interface Props {
  value: GenerationOptions
  onChange: (next: GenerationOptions) => void
  /** 端点当前声明的输出模式，用于显示「未自定义时的默认上限」 */
  outputMode?: 'standard' | 'extended'
  /** 是否显示输出模式切换（用户端点才有这个开关） */
  showOutputMode?: boolean
  onOutputModeChange?: (mode: 'standard' | 'extended') => void
  disabled?: boolean
}

/**
 * 思考强度 / 温度 / 输出上限 三个参数的可复用表单。
 * 站方端点（管理控制台）与用户自带端点（/settings）共用，保证两边一致的取值范围与说明。
 */
export function GenerationFields({
  value,
  onChange,
  outputMode = 'standard',
  showOutputMode = false,
  onOutputModeChange,
  disabled = false,
}: Props) {
  const effort: ReasoningEffort = value.reasoningEffort || 'off'
  const defaultMaxTokens = outputMode === 'extended' ? EXTENDED_MAX_TOKENS : DEFAULT_MAX_TOKENS

  const inputCls = 'w-full rounded-[3px] border border-game-line bg-game-canvas/40 px-2.5 py-2 text-xs text-game-ink outline-none transition-colors focus:border-game-edge disabled:opacity-50'
  const labelCls = 'mb-1.5 block text-[11px] text-game-mute'

  return (
    <div className="space-y-4">
      {/* 思考强度 */}
      <div>
        <label className={labelCls}>思考强度</label>
        <div className="flex flex-wrap gap-1.5">
          {REASONING_EFFORTS.map((item) => (
            <button
              key={item}
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...value, reasoningEffort: item })}
              className={`rounded-[3px] border px-3 py-1.5 text-[11px] transition-colors disabled:opacity-50 ${
                effort === item
                  ? 'border-game-selfEdge bg-game-self/50 text-game-ink'
                  : 'border-game-line text-game-mute hover:border-game-edge hover:text-game-ink'
              }`}
            >
              {REASONING_EFFORT_LABELS[item]}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[10px] leading-relaxed text-game-faint">
          映射为上游的 <code className="font-mono">reasoning_effort</code>。<strong>不是所有模型都支持</strong>，
          不支持时可能报 400 或被忽略；不确定就选「关闭」，此时不会发送该参数。
        </p>
      </div>

      {/* 温度 */}
      <div>
        <div className="flex items-center justify-between">
          <label className={labelCls}>温度（随机性）</label>
          <span className="text-[11px] tabular-nums text-game-ink/80">
            {value.temperature ?? DEFAULT_TEMPERATURE}
            {value.temperature === undefined && <span className="ml-1 text-game-faint">（默认）</span>}
          </span>
        </div>
        <input
          type="range"
          min={TEMPERATURE_MIN}
          max={TEMPERATURE_MAX}
          step={0.05}
          disabled={disabled}
          value={value.temperature ?? DEFAULT_TEMPERATURE}
          onChange={(e) => onChange({ ...value, temperature: Number(e.target.value) })}
          className="w-full accent-game-accent disabled:opacity-50"
        />
        <div className="mt-1 flex items-center gap-2">
          <input
            type="number"
            min={TEMPERATURE_MIN}
            max={TEMPERATURE_MAX}
            step={0.05}
            disabled={disabled}
            value={value.temperature ?? DEFAULT_TEMPERATURE}
            onChange={(e) => {
              const next = Number(e.target.value)
              if (!Number.isFinite(next)) return
              onChange({ ...value, temperature: Math.min(TEMPERATURE_MAX, Math.max(TEMPERATURE_MIN, next)) })
            }}
            className={`${inputCls} w-24`}
          />
          <span className="text-[10px] text-game-faint">越低越稳定，越高越发散（0 ~ 2）</span>
        </div>
      </div>

      {/* 输出上限 */}
      <div>
        <div className="flex items-center justify-between">
          <label className={labelCls}>输出上限（max_tokens）</label>
          <span className="text-[11px] tabular-nums text-game-ink/80">
            {value.maxTokens ?? defaultMaxTokens}
            {value.maxTokens === undefined && <span className="ml-1 text-game-faint">（默认）</span>}
          </span>
        </div>
        <input
          type="range"
          min={MAX_TOKENS_MIN}
          max={MAX_TOKENS_MAX}
          step={128}
          disabled={disabled}
          value={value.maxTokens ?? defaultMaxTokens}
          onChange={(e) => onChange({ ...value, maxTokens: Number(e.target.value) })}
          className="w-full accent-game-accent disabled:opacity-50"
        />
        <div className="mt-1 flex items-center gap-2">
          <input
            type="number"
            min={MAX_TOKENS_MIN}
            max={MAX_TOKENS_MAX}
            step={128}
            disabled={disabled}
            value={value.maxTokens ?? defaultMaxTokens}
            onChange={(e) => {
              const next = Math.round(Number(e.target.value))
              if (!Number.isFinite(next)) return
              onChange({ ...value, maxTokens: Math.min(MAX_TOKENS_MAX, Math.max(MAX_TOKENS_MIN, next)) })
            }}
            className={`${inputCls} w-24`}
          />
          <span className="text-[10px] text-game-faint">
            单次回复长度上限（{MAX_TOKENS_MIN} ~ {MAX_TOKENS_MAX}）
          </span>
        </div>
      </div>

      {/* 输出模式（仅用户端点） */}
      {showOutputMode && (
        <div>
          <label className={labelCls}>输出模式</label>
          <div className="flex gap-1.5">
            {(['standard', 'extended'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                disabled={disabled}
                onClick={() => onOutputModeChange?.(mode)}
                className={`rounded-[3px] border px-3 py-1.5 text-[11px] transition-colors disabled:opacity-50 ${
                  outputMode === mode
                    ? 'border-game-selfEdge bg-game-self/50 text-game-ink'
                    : 'border-game-line text-game-mute hover:border-game-edge hover:text-game-ink'
                }`}
              >
                {mode === 'standard' ? `标准（${DEFAULT_MAX_TOKENS}）` : `扩展（${EXTENDED_MAX_TOKENS}）`}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[10px] leading-relaxed text-game-faint">
            扩展模式只影响默认输出上限；上面填了具体数值时以填写值为准。
          </p>
        </div>
      )}
    </div>
  )
}
