import { lookup } from 'dns/promises'
import { isIP } from 'net'

// User-provided endpoints must not be usable as an SSRF path into localhost or private networks.
// This check runs at submission time and again immediately before each user-endpoint request.
export class EndpointSafetyError extends Error {}

function normalizeHost(host: string): string {
  return host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true
  const [a, b] = parts
  return a === 0
    || a === 10
    || a === 127
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 0)
    || (a === 192 && b === 168)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51)
    || (a === 203 && b === 0)
    || a >= 224
}

function isBlockedIp(ip: string): boolean {
  const kind = isIP(ip)
  if (kind === 4) return isBlockedIpv4(ip)
  if (kind !== 6) return true
  const normalized = ip.toLowerCase()
  return normalized === '::'
    || normalized === '::1'
    || normalized.startsWith('fc')
    || normalized.startsWith('fd')
    || normalized.startsWith('fe80:')
    || normalized.startsWith('::ffff:')
    || normalized.startsWith('2001:db8:')
}

async function assertPublicHost(hostname: string): Promise<void> {
  const host = normalizeHost(hostname)
  if (!host || host === 'localhost' || host.endsWith('.localhost')) {
    throw new EndpointSafetyError('不允许使用 localhost 或本地网络 API 地址')
  }
  if (isIP(host)) {
    if (isBlockedIp(host)) throw new EndpointSafetyError('不允许使用私网、回环或保留 IP 地址')
    return
  }

  let addresses: Array<{ address: string }>
  try {
    addresses = await lookup(host, { all: true, verbatim: true })
  } catch {
    throw new EndpointSafetyError('API 地址域名无法解析，请检查后重试')
  }
  if (addresses.length === 0 || addresses.some(({ address }) => isBlockedIp(address))) {
    throw new EndpointSafetyError('API 地址解析到私网、回环或保留地址，无法使用')
  }
}

export async function normalizeAndValidatePublicEndpoint(value: string): Promise<string> {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new EndpointSafetyError('API 地址格式无效')
  }
  if (url.protocol !== 'https:') throw new EndpointSafetyError('API 地址必须使用 HTTPS')
  if (url.username || url.password) throw new EndpointSafetyError('API 地址不能包含账号或密码')
  if (url.search || url.hash) throw new EndpointSafetyError('API 地址不能包含查询参数或片段')
  await assertPublicHost(url.hostname)
  return url.toString().replace(/\/+$/, '')
}

export async function assertPublicEndpointBaseUrl(value: string): Promise<void> {
  await normalizeAndValidatePublicEndpoint(value)
}
