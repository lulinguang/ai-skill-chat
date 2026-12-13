/**
 * 让 AI 知道「现在是几点」。
 * 以北京时间（Asia/Shanghai）为准，输出成一句自然语言，随时段变化。
 */

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']

function periodOf(hour: number): string {
  if (hour < 5) return '深夜'
  if (hour < 8) return '清晨'
  if (hour < 11) return '上午'
  if (hour < 13) return '中午'
  if (hour < 17) return '下午'
  if (hour < 19) return '傍晚'
  if (hour < 23) return '晚上'
  return '深夜'
}

/** 返回可直接拼进 systemPrompt 的时间上下文 */
export function formatTimeContext(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now)

  const get = (type: string) => parts.find((part) => part.type === type)?.value || ''
  const year = get('year')
  const month = get('month')
  const day = get('day')
  let hour = get('hour')
  const minute = get('minute')
  // Intl 在部分实现里 24:00 表示午夜
  if (hour === '24') hour = '00'

  const weekday = WEEKDAYS[now.getDay()]
  // getDay 用本地时区，这里用上海时区的日期重算一次星期，避免服务器时区不同导致偏差
  const shanghaiDate = new Date(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now) + 'T12:00:00+08:00')
  const weekdayText = WEEKDAYS[shanghaiDate.getDay()] || weekday

  return `【当前时间】${year}年${month}月${day}日 ${weekdayText} ${hour}:${minute}（${periodOf(Number(hour))}）\n` +
    '你可以自然地参考当前时间（例如问候、提到今天/今晚/这么晚还没睡），但不要机械复述这一行，也不要编造具体的钟点。\n\n'
}
