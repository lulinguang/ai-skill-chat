import { X, Sparkles } from 'lucide-react'

interface Props {
  isOpen: boolean
  onClose: () => void
}

const changelog = [
  {
    version: 'v2.1',
    date: '2026-12-10',
    changes: [
      '论坛与角色广场全新改版：顶部频道横幅、最新/最热切换、搜索框、右侧最热排行、移动端悬浮发帖',
      '帖子卡片显示头像、昵称、UID 与摘要，新增阅读数（打开详情自动累计）',
      '全站支持深浅色切换：论坛、角色广场、登录页跟随主题，深色模式下不再出现白底输入框',
      '新增个人资料：可自定义昵称并上传头像（PNG / JPG / WebP，不超过 1MB），侧边栏、论坛顶栏与帖子卡片同步显示',
      '修复自动生成的用户代号偶尔出现 undefined',
      '优化角色卡排版：增加内边距、边框与投影，内容不再紧贴卡片边缘',
    ],
  },
  {
    version: 'v2.0',
    date: '2026-07-20',
    changes: [
      '新增 AI 群聊：登录用户可将 2 至 4 名现有角色加入同一私有群聊，群聊记录与私聊独立保存',
      '群聊支持多角色依次流式回复，每条消息显示对应角色名称与头像，并沿用各自独立的角色设定',
      '优化群聊发言调度：每轮至少两名角色参与，三人及以上群聊会随机加入第三名角色；点名角色优先回应',
      '支持在群聊侧边栏创建、切换和删除群聊，账号注销时同步清理群聊数据',
      '聊天新增图片输入：支持向多模态模型发送单张 JPEG 图片，提升压缩质量与尺寸上限，保留更多图像细节',
      '限制 AI 发送图片：角色仅以文字和 Markdown 格式回复，避免图片内容干扰对话体验',
    ],
  },
  {
    version: 'v1.9',
    date: '2026-07-17',
    changes: [
      '新增长期记忆系统：角色会从对话中提炼稳定的称呼、偏好、重要经历与共同约定，并在后续聊天中自然记得',
      '新增共同回忆面板：登录用户可查看、手动整理或删除不希望角色保留的记忆',
      '新增关系时间线：按时间展示共同回忆与角色历次心情变化，让互动过程可回看',
      '新增角色日记：基于最近互动和共同回忆，角色可写下不直接说出口的第一人称独白',
      '新增聊天场景模式：支持列车、雨夜、咖啡馆、观星台四种场景，角色会在自然相关时带入环境氛围',
      '自定义角色新增结构化编辑：可分别填写性格、背景、说话方式、与用户关系；高级 System Prompt 仍可继续使用',
      '心情升级为消息级存储：每条角色回复分别保存自己的心情与强度，关系时间线与历史上下文更准确',
      '账号注销同步清理长期记忆和角色日记云端数据',
    ],
  },
  {
    version: 'v1.8',
    date: '2026-07-04',
    changes: [
      '新增心情胶囊系统：角色对话后会显示当前心情（思恋/愉悦/沉思等 12 种），由独立 AI 推断，不受角色设定干扰',
      '心情数据云端持久化：刷新页面或切换角色后自动恢复上次心情，不再丢失',
      '修复流式输出光标停顿：done 事件立即结束 loading，光标不再在末尾停留 2-6 秒',
      '修复历史加载不滚动到最新：打开聊天自动定位到最近回复，多重 RAF 兜底 markdown 异步渲染',
      '修复自定义角色手机端无法使用：未登录用户可正常创建角色并对话（systemPrompt 由前端传入）',
      '修复自定义角色云端被空数组覆盖：用户登录态变化时禁止重复触发 syncToCloud，避免读到中间态 localStorage 把云端清空',
      '修复 chatStore 与 CustomCharacterModal 循环依赖：内联读取 localStorage，避免运行时 undefined',
      'Markdown 渲染组件懒加载（React.lazy + Suspense），首屏体积减少约 36KB gzip',
      'PWA 新增离线兜底页 offline.html，断网时不再白屏',
      '优雅关闭超时延长至 60 秒，适配 45 秒长 AI 请求',
      'LocalTunnel 健康检查：每 60 秒 HEAD 请求探活，断线自动重连',
      '对话保存阈值降低：非空消息即持久化，避免短回复在断流时丢失',
    ],
  },
  {
    version: 'v1.7',
    date: '2026-07-02',
    changes: [
      '前端性能优化：消息气泡、公告、欢迎页、输入框组件 memo 化，减少不必要重渲染',
      '流式渲染节流优化：30ms 节流刷新，降低高频 chunk 更新对主线程的压力',
      'ChatArea 订阅拆分：按字段 selector 订阅，避免稳定状态变化触发整树重渲染',
      '修复 stop.bat 无法运行：路径含空格/括号时 for /f 解析失败，改用 usebackq',
      '修复并发槽下溢：AI 请求 releaseSlot 加下界保护，防止计数变负数导致并发限制失效',
      '未定义 /api/* 路由返回 JSON：避免前端 fetch 解析 HTML 失败',
      'Service Worker 缓存版本升级，清理旧版本残留',
    ],
  },
  {
    version: 'v1.6',
    date: '2026-07-01',
    changes: [
      '验证码尝试次数限制：同一验证码错误 5 次自动作废，需重新获取',
      '登录态过期自动提示：JWT 失效后弹窗提醒重新登录，不再静默失败',
      '多设备登录互斥：同一邮箱在新设备登录后，旧设备自动下线',
      '新增自助注销账号：可一键删除账号及全部云端数据，需二次确认',
      '隐私政策更新：补充验证码尝试限制、多设备互踢、自助注销说明',
    ],
  },
  {
    version: 'v1.5',
    date: '2026-06-27',
    changes: [
      '新增邮箱验证码登录系统（QQ SMTP），支持云端对话同步',
      '新增访客模式，未登录可正常使用，数据仅存本地',
      '登录用户对话记录与自定义角色跨设备云端同步',
      '登录用户 AI 可记忆完整历史对话（最近 20 条）',
      '修复流式中断时残缺回复污染云端历史的问题',
      '新增隐私政策页面（/privacy），详细说明数据收集与使用',
      '用户协议第 5 章数据与隐私条款同步更新',
      '介绍页新增"登录·云端同步"入口',
    ],
  },
  {
    version: 'v1.4',
    date: '2026-06-26',
    changes: [
      '新增介绍页面（promo page），"立即体验"按钮跳转聊天界面',
      '全面适配移动端响应式，介绍页各区块自动折叠',
      '侧边栏署名更新：llg与同轨联合出品，感谢往昔项目组',
      '更新日志面板上线，侧边栏一键查看所有版本变更',
      '删除弃用的外部跳转链接',
      '年份标识统一更新为 2026',
    ],
  },
  {
    version: 'v1.3',
    date: '2026-06-25',
    changes: [
      '新增流式输出（打字机效果，逐字呈现 AI 回复）',
      '新增深色/亮色主题切换，自动跟随系统偏好',
      '新增重新生成按钮，不满意换一条回复',
      '新增 PWA 支持，手机浏览器可添加至桌面',
      '新增 Token 用量统计，侧边栏实时显示',
      '新增自定义角色功能，完全本地存储',
      '适配 iPhone 全面屏安全区域，修复刘海/灵动岛遮挡问题',
      '适配 iPhone 底部横条区域，输入框不再被遮挡',
      '修复“说来听听”“聊一聊”等正常对话误判问题',
      '强化 AI 审核提示词，防御 Prompt 注入攻击',
      '加固角色 Prompt，增加反注入硬性指令',
    ],
  },
  {
    version: 'v1.2',
    date: '2026-06-24',
    changes: [
      '新增角色“丹恒”——星穹列车护卫，持明龙尊蜕生转世',
      '新增角色“白厄”——负世之黄金裔，翁法罗斯救世主',
      '新增角色“星期日”——前橡木家系家主，折翼列车旅人',
      '优化违规词检测，降低正常对话误判率',
      '新增 HSTS 安全响应头（严格传输安全）',
      'DNS 预解析 & 预连接优化，页面加载提速',
    ],
  },
  {
    version: 'v1.1',
    date: '2026-06-23',
    changes: [
      '新增角色“卡芙卡”——星核猎手，优雅从容的危险猎手',
      '新增骚扰拦截层（harassmentShield），拦截恋爱/暧昧/性暗示',
      '新增内容审核面板，可视化违规记录与封禁管理',
      '新增违规 IP 自动追踪与累计封禁机制',
      '新增公告栏，管理员可发布全站公告',
      '修复“亲爱的用户”“爱上学习”等正常表达误判',
    ],
  },
  {
    version: 'v1.0',
    date: '2026-06-22',
    changes: [
      '初始版本发布',
      '通用助手 + 昔涟 + 遐蝶 + 流萤 + 三月七 五大角色',
      '技能切换与对话历史缓存',
      'Markdown 渲染支持',
      'localtunnel 隧道一体化部署，固定 URL',
      '自适应移动端布局',
      '管理员密码 + API Key 加密存储',
      '动态主题色系统（每个角色独立配色）',
    ],
  },
]

export function ChangelogModal({ isOpen, onClose }: Props) {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white dark:bg-surface-800 rounded-2xl border border-gray-200 dark:border-white/[0.06] shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-white/[0.04]">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-amber-glow" />
            <h2 className="text-gray-800 dark:text-white/85 font-semibold text-sm">更新日志</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-white/[0.06] text-gray-400 dark:text-white/25 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {changelog.map((entry) => (
            <div key={entry.version}>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="px-2 py-0.5 rounded-md bg-amber-glow/10 border border-amber-glow/15 text-amber-soft text-[11px] font-mono font-medium">
                  {entry.version}
                </span>
                <span className="text-gray-400 dark:text-white/20 text-[11px]">{entry.date}</span>
              </div>
              <ul className="space-y-1.5">
                {entry.changes.map((change, i) => (
                  <li key={i} className="flex items-start gap-2 text-[13px] text-gray-600 dark:text-white/60">
                    <span className="mt-1.5 w-1 h-1 rounded-full bg-amber-glow/40 flex-shrink-0" />
                    <span>{change}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="p-4 border-t border-gray-200 dark:border-white/[0.04] text-center">
          <p className="text-gray-400 dark:text-white/15 text-[10px]">
            同轨 ❤️ 出品 — 每次更新，都是我们一起写的代码
          </p>
        </div>
      </div>
    </div>
  )
}
