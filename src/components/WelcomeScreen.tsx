import { memo } from 'react'
import { useChatStore } from '../store/chatStore'
import { Bot, Star, Snowflake, Flame, Camera, Music, Sun, Sword, Feather, Coffee, Brain, HeartPulse, Scale, Shield, MessageCircle } from 'lucide-react'

const iconMap: Record<string, React.ComponentType<any>> = {
  Bot,
  Star,
  Snowflake,
  Flame,
  Camera,
  Music,
  Sun,
  Sword,
  Feather,
  Coffee,
  Brain,
  HeartPulse,
  Scale,
  Shield,
}

const cardStyles: Record<string, { bg: string; glow: string; accent: string; iconBg: string }> = {
  general: {
    bg: 'from-sky-500/10 via-sky-400/5 to-blue-500/5',
    glow: 'shadow-[0_0_40px_rgba(56,189,248,0.06)] group-hover:shadow-[0_0_60px_rgba(56,189,248,0.12)]',
    accent: 'group-hover:border-sky-400/25',
    iconBg: 'bg-sky-500/10 text-sky-400 ring-sky-500/20',
  },
  cyrene: {
    bg: 'from-pink-500/10 via-rose-400/5 to-fuchsia-500/5',
    glow: 'shadow-[0_0_40px_rgba(236,72,153,0.06)] group-hover:shadow-[0_0_60px_rgba(236,72,153,0.12)]',
    accent: 'group-hover:border-pink-400/25',
    iconBg: 'bg-pink-500/10 text-pink-400 ring-pink-500/20',
  },
  xiadie: {
    bg: 'from-indigo-500/10 via-purple-400/5 to-violet-500/5',
    glow: 'shadow-[0_0_40px_rgba(139,92,246,0.06)] group-hover:shadow-[0_0_60px_rgba(139,92,246,0.12)]',
    accent: 'group-hover:border-purple-400/25',
    iconBg: 'bg-purple-500/10 text-purple-400 ring-purple-500/20',
  },
  firefly: {
    bg: 'from-orange-500/10 via-amber-400/5 to-red-500/5',
    glow: 'shadow-[0_0_40px_rgba(251,146,60,0.06)] group-hover:shadow-[0_0_60px_rgba(251,146,60,0.12)]',
    accent: 'group-hover:border-orange-400/25',
    iconBg: 'bg-orange-500/10 text-orange-400 ring-orange-500/20',
  },
  march7th: {
    bg: 'from-cyan-500/10 via-sky-400/5 to-teal-500/5',
    glow: 'shadow-[0_0_40px_rgba(6,182,212,0.06)] group-hover:shadow-[0_0_60px_rgba(6,182,212,0.12)]',
    accent: 'group-hover:border-cyan-400/25',
    iconBg: 'bg-cyan-500/10 text-cyan-400 ring-cyan-500/20',
  },
  kafuka: {
    bg: 'from-violet-500/10 via-purple-400/5 to-fuchsia-500/5',
    glow: 'shadow-[0_0_40px_rgba(168,85,247,0.06)] group-hover:shadow-[0_0_60px_rgba(168,85,247,0.12)]',
    accent: 'group-hover:border-violet-400/25',
    iconBg: 'bg-violet-500/10 text-violet-400 ring-violet-500/20',
  },
  sunday: {
    bg: 'from-amber-500/10 via-yellow-400/5 to-orange-500/5',
    glow: 'shadow-[0_0_40px_rgba(234,179,8,0.06)] group-hover:shadow-[0_0_60px_rgba(234,179,8,0.12)]',
    accent: 'group-hover:border-amber-400/25',
    iconBg: 'bg-amber-500/10 text-amber-400 ring-amber-500/20',
  },
  baie: {
    bg: 'from-amber-500/10 via-yellow-400/5 to-amber-600/5',
    glow: 'shadow-[0_0_40px_rgba(245,158,11,0.06)] group-hover:shadow-[0_0_60px_rgba(245,158,11,0.12)]',
    accent: 'group-hover:border-amber-400/30',
    iconBg: 'bg-amber-500/10 text-amber-400 ring-amber-500/20',
  },
  danheng: {
    bg: 'from-emerald-500/10 via-teal-400/5 to-green-600/5',
    glow: 'shadow-[0_0_40px_rgba(16,185,129,0.06)] group-hover:shadow-[0_0_60px_rgba(16,185,129,0.12)]',
    accent: 'group-hover:border-emerald-400/25',
    iconBg: 'bg-emerald-500/10 text-emerald-400 ring-emerald-500/20',
  },
  anaxa: {
    bg: 'from-teal-500/10 via-cyan-400/5 to-emerald-500/5',
    glow: 'shadow-[0_0_40px_rgba(45,212,191,0.06)] group-hover:shadow-[0_0_60px_rgba(45,212,191,0.12)]',
    accent: 'group-hover:border-teal-400/25',
    iconBg: 'bg-teal-500/10 text-teal-400 ring-teal-500/20',
  },
  himeko: {
    bg: 'from-red-500/10 via-orange-400/5 to-rose-500/5',
    glow: 'shadow-[0_0_40px_rgba(248,113,113,0.06)] group-hover:shadow-[0_0_60px_rgba(248,113,113,0.12)]',
    accent: 'group-hover:border-red-400/25',
    iconBg: 'bg-red-500/10 text-red-400 ring-red-500/20',
  },
  caesar: {
    bg: 'from-sky-500/10 via-blue-400/5 to-cyan-500/5',
    glow: 'shadow-[0_0_40px_rgba(56,189,248,0.06)] group-hover:shadow-[0_0_60px_rgba(56,189,248,0.12)]',
    accent: 'group-hover:border-sky-400/25',
    iconBg: 'bg-sky-500/10 text-sky-400 ring-sky-500/20',
  },
  saber: {
    bg: 'from-blue-500/10 via-cyan-400/5 to-slate-500/5',
    glow: 'shadow-[0_0_40px_rgba(59,130,246,0.06)] group-hover:shadow-[0_0_60px_rgba(59,130,246,0.12)]',
    accent: 'group-hover:border-blue-400/25',
    iconBg: 'bg-blue-500/10 text-blue-400 ring-blue-500/20',
  },
}

export const WelcomeScreen = memo(function WelcomeScreen() {
  const { skills, setActiveSkill } = useChatStore()

  return (
    <div className="h-full flex flex-col items-center justify-center px-4 pt-8 md:pt-0 animate-fade-slide-in">
      <div className="relative mb-8 md:mb-10">
        <div className="absolute inset-0 bg-gradient-to-br from-sky-400/10 via-blue-500/5 to-indigo-400/10 rounded-full blur-3xl animate-pulse" />
        <div className="relative z-10 w-16 h-16 md:w-20 md:h-20 rounded-2xl bg-gray-100 dark:bg-white/[0.03] border border-gray-200 dark:border-white/[0.06] flex items-center justify-center backdrop-blur-sm">
          <MessageCircle size={32} className="text-sky-400/60 md:size-10" />
        </div>
      </div>

      <h2 className="font-display text-2xl md:text-3xl text-gray-800 dark:text-white/85 mb-2 font-semibold tracking-tight">
        开始一段对话
      </h2>
      <p className="text-gray-500 dark:text-white/30 text-sm md:text-[15px] mb-8 md:mb-12 font-body text-center max-w-md leading-relaxed">
        选择一个技能，开始你的 AI 角色对话之旅
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4 max-w-3xl w-full">
        {skills.map((skill) => {
          const IconComponent = iconMap[skill.icon] || Bot
          const style = cardStyles[skill.id] || cardStyles.general

          return (
            <button
              key={skill.id}
              onClick={() => setActiveSkill(skill.id)}
              className={`group relative overflow-hidden rounded-2xl border border-gray-200 dark:border-white/[0.05] bg-white dark:bg-surface-800/40 backdrop-blur-md p-5 md:p-6 text-left transition-all duration-500 active:scale-[0.97] ${style.glow} ${style.accent} hover:-translate-y-0.5`}
            >
              <div className={`absolute inset-0 bg-gradient-to-br ${style.bg} opacity-40 group-hover:opacity-100 transition-opacity duration-500`} />
              <div className="relative z-10 space-y-3">
                <div className={`w-11 h-11 rounded-xl ${style.iconBg} ring-1 flex items-center justify-center transition-all duration-300 group-hover:scale-110 group-hover:ring-2`}>
                  <IconComponent size={22} />
                </div>
                <div>
                  <h3 className="text-gray-800 dark:text-white/85 font-semibold text-[15px] mb-1 group-hover:text-gray-900 dark:group-hover:text-white transition-colors">
                    {skill.name}
                  </h3>
                  <p className="text-gray-500 dark:text-white/25 text-[13px] leading-snug group-hover:text-gray-600 dark:group-hover:text-white/45 transition-colors">
                    {skill.description}
                  </p>
                </div>
              </div>
            </button>
          )
        })}
      </div>

      <p className="mt-10 md:mt-14 text-gray-300 dark:text-white/[0.10] text-[11px] tracking-widest font-body select-none">
        同轨 参与创作 · 2026
      </p>
    </div>
  )
})
