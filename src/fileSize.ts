export const warningThreshold = 100 * 1024

function formatAmount(value: number) {
  return value > 0 && value < 0.1 ? '<0.1' : String(Math.round(value * 10) / 10)
}

export function formatSize(bytes: number) {
  return bytes >= 999_950
    ? `${formatAmount(bytes / 1_000_000)} MB`
    : `${formatAmount(bytes / 1000)} KB`
}

export function formatComparison(original: number, optimized: number) {
  const saved = original - optimized
  const percentage = formatAmount((saved * 100) / original)
  const savings = percentage === '100' && optimized > 0 ? '>99.9' : percentage
  const size = formatSize(optimized)
  // A small saving can round to the same size, and "0.2 KB instead of 0.2 KB" says nothing.
  const change = size === formatSize(original) ? size : `${size} instead of ${formatSize(original)}`
  return `${change}, ${savings}% smaller (${formatSize(saved)} less)`
}
