const UNITS: [number, string][] = [
  [1e16, '京'],
  [1e12, '兆'],
  [1e8, '億'],
  [1e4, '万'],
]

export function fmt(n: number, digits = 0): string {
  if (!Number.isFinite(n)) return '∞'
  const sign = n < 0 ? '-' : ''
  const a = Math.abs(n)
  for (const [v, u] of UNITS) {
    if (a >= v) {
      const x = a / v
      return `${sign}${x.toFixed(x >= 1000 ? 0 : x >= 100 ? 1 : 2)}${u}`
    }
  }
  if (digits > 0 && a < 100) return `${sign}${a.toFixed(digits)}`
  return `${sign}${Math.floor(a).toLocaleString('ja-JP')}`
}

export function fmtRate(n: number) {
  if (Math.abs(n) < 0.05) return '±0'
  return `${n > 0 ? '+' : ''}${fmt(n, 1)}/s`
}

export function fmtTime(sec: number) {
  const s = Math.floor(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h > 0 ? `${h}時間${m}分${r}秒` : `${m}分${r}秒`
}
