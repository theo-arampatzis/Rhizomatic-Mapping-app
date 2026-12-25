/** A safe web address, or null. Only http and https, so a link can never run code. */
export function webAddress(text: string): string | null {
  const t = text.trim()
  if (!t || /\s/.test(t)) return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^/]+:\d/.test(t) ? t : `https://${t}`)
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.') ? url.href : null
  } catch {
    return null
  }
}
