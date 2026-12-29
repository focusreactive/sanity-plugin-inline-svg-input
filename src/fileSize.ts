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
  return `Original ${formatSize(original)}, optimized ${formatSize(optimized)} (saved ${formatSize(saved)}, ${percentage === '100' && optimized > 0 ? '>99.9' : percentage}%)`
}
