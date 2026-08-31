export const TOS_AGREED_KEY = 'tos-accepted-v2'

export function hasAcceptedTerms(): boolean {
  try {
    return localStorage.getItem(TOS_AGREED_KEY) === '1'
  } catch {
    return false
  }
}

export function setTermsAccepted(accepted: boolean): void {
  try {
    if (accepted) localStorage.setItem(TOS_AGREED_KEY, '1')
    else localStorage.removeItem(TOS_AGREED_KEY)
  } catch { /* localStorage unavailable */ }
}
