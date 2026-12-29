import {SvgThumbnail} from '../../src/InlineSvgPreviewItem'

export function iconMedia(value: string) {
  return function IconThumbnail() {
    return <SvgThumbnail icon={value} />
  }
}
