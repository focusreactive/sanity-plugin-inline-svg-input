import {SvgThumbnail} from '../../src/InlineSvgPreviewItem'

export function iconMedia(value?: string) {
  return function IconThumbnail() {
    return value ? <SvgThumbnail icon={value} /> : null
  }
}
