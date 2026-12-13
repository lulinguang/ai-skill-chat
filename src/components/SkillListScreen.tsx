import { memo } from 'react'
import { useChatStore } from '../store/chatStore'
import { Bot, Star, Snowflake, Flame, Camera, Music, Sun, Sword, Feather, Coffee, Brain, HeartPulse, Scale, Shield } from 'lucide-react'

const iconMap: Record<string, React.ComponentType<any>> = {
  Bot, Star, Snowflake, Flame, Camera, Music, Sun, Sword, Feather, Coffee, Brain, HeartPulse, Scale, Shield,
}

/** 每个角色的图标底色（淡色方块，还原游戏短信里列表项的观感） */
const iconTint: Record<string, string> = {
  general: 'bg-sky-100 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300',
  cyrene: 'bg-pink-100 text-pink-600 dark:bg-pink-500/15 dark:text-pink-300',
  xiadie: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300',
  firefly: 'bg-orange-100 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300',
  march7th: 'bg-cyan-100 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-300',
  kafuka: 'bg-violet-100 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300',
  sunday: 'bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
  baie: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-500/15 dark:text-yellow-300',
  danheng: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
  anaxa: 'bg-teal-100 text-teal-600 dark:bg-teal-500/15 dark:text-teal-300',
  himeko: 'bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-300',
  hyacine: 'bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300',
  caesar: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  saber: 'bg-blue-100 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300',
}

/**
 * 角色选择页（手机主界面）
 * 参照游戏短信的列表观感：一行一张方角卡片，左侧淡色图标方块，右侧名称 + 一行简介。
 */
export const SkillListScreen = memo(function SkillListScreen() {
  const { skills, setActiveSkill } = useChatStore()

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden game-scrollbar">
      <div className="mx-auto w-full max-w-2xl px-3 py-3 md:px-5 md:py-4">
        {skills.length === 0 ? (
          <p className="py-16 text-center text-[13px] text-game-faint">暂无可用角色</p>
        ) : (
          <ul className="space-y-2.5">
            {skills.map((skill) => {
              const IconComponent = iconMap[skill.icon] || Bot
              const tint = iconTint[skill.id] || iconTint.general
              return (
                <li key={skill.id}>
                  <button
                    onClick={() => setActiveSkill(skill.id)}
                    className="flex w-full items-start gap-3.5 rounded-[4px] border border-game-line/50 bg-game-shell px-3.5 py-3.5 text-left transition-colors hover:border-game-edge active:bg-game-panel dark:border-white/[0.06] dark:bg-surface-800/50 dark:hover:border-white/20"
                  >
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[3px] ${tint}`}>
                      <IconComponent size={20} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold leading-snug text-game-ink dark:text-white/90">
                        {skill.name}
                      </span>
                      <span className="mt-0.5 block text-[12.5px] leading-relaxed text-game-mute dark:text-white/40">
                        {skill.description}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        <p className="mt-6 pb-2 text-center text-[11px] tracking-widest text-game-faint/70 dark:text-white/[0.12] select-none">
          同轨 参与创作 · 2026
        </p>
      </div>
    </div>
  )
})
