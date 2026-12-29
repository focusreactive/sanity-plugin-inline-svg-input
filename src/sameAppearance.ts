const maximumSide = 512

function isolatedImage(markup: string) {
  const image = new Image()
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup)
  return image
}

function prepareImage(markup: string) {
  const drawing = new DOMParser().parseFromString(markup, 'image/svg+xml')
  const root = drawing.documentElement
  if (root.tagName !== 'svg' || drawing.querySelector('parsererror')) throw new Error('Invalid SVG')
  // An inline SVG can inherit its namespace, but the standalone image decoder requires it.
  if (!root.hasAttribute('xmlns')) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')

  // Canvas only sees one frame. Check timing separately and compare the underlying
  // artwork so a fade starting at zero opacity cannot hide a change.
  const motion: string[] = []
  const images = [isolatedImage(root.outerHTML)]
  for (const element of root.querySelectorAll(
    'animate,animateMotion,animateTransform,animateColor,set,discard',
  )) {
    motion.push(element.outerHTML)
    element.remove()
  }
  if (motion.length) images.push(isolatedImage(root.outerHTML))
  for (const element of drawing.querySelectorAll('style,[style]')) {
    const style =
      element.localName === 'style' ? element.textContent : element.getAttribute('style')
    if (style && /animation|keyframes/i.test(style)) motion.push(style)
  }
  return {images, motion: JSON.stringify(motion)}
}

function pixels(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  const scale = maximumSide / Math.max(image.naturalWidth, image.naturalHeight)
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas unavailable')
  // Supersample before comparing so rounding a curve cannot move an entire
  // antialiasing sample across an edge at the comparison resolution.
  const detail = document.createElement('canvas')
  detail.width = canvas.width * 4
  detail.height = canvas.height * 4
  const renderer = detail.getContext('2d')
  if (!renderer) throw new Error('Canvas unavailable')
  renderer.drawImage(image, 0, 0, detail.width, detail.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(detail, 0, 0, canvas.width, canvas.height)
  detail.width = 0
  return context.getImageData(0, 0, canvas.width, canvas.height).data
}

function matchingPixels(original: Uint8ClampedArray, candidate: Uint8ClampedArray) {
  // Path rewrites can shift antialiased edges slightly. Bound both the largest
  // single change and the total error relative to painted area.
  let coverage = 0
  let difference = 0
  for (let offset = 0; offset < original.length; offset += 4) {
    const alpha = original[offset + 3]
    const otherAlpha = candidate[offset + 3]
    coverage += alpha
    let change = Math.abs(alpha - otherAlpha)
    for (let channel = offset; channel < offset + 3; channel++) {
      change = Math.max(
        change,
        Math.abs(original[channel] * alpha - candidate[channel] * otherAlpha) / 255,
      )
    }
    if (change > 32) return false
    difference += change
  }
  return difference <= coverage * 0.001
}

export async function sameAppearance(original: string, candidate: string): Promise<boolean> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    const before = prepareImage(original)
    const after = prepareImage(candidate)
    if (before.motion !== after.motion || before.images.length !== after.images.length) return false
    const decoded = await Promise.race([
      Promise.all([...before.images, ...after.images].map((image) => image.decode())),
      new Promise<false>((resolve) => {
        timeout = setTimeout(() => resolve(false), 3000)
      }),
    ])
    if (!decoded) return false
    return before.images.every((image, index) => {
      const other = after.images[index]
      return (
        image.naturalWidth > 0 &&
        image.naturalHeight > 0 &&
        image.naturalWidth === other.naturalWidth &&
        image.naturalHeight === other.naturalHeight &&
        matchingPixels(pixels(image), pixels(other))
      )
    })
  } catch {
    return false
  } finally {
    clearTimeout(timeout)
  }
}
