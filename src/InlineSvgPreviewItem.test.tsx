import {cleanup, render, screen} from '@testing-library/react'
import {afterEach, describe, expect, it} from 'vitest'

import {fixture} from '../test/fixture'
import {InlineSvgPreviewComponent} from './InlineSvgPreviewComponent'
import {InlineSvgPreviewItem} from './InlineSvgPreviewItem'

afterEach(cleanup)

describe('InlineSvgPreviewComponent', () => {
  it('renders nothing without a value', () => {
    const {container} = render(<InlineSvgPreviewComponent />)
    expect(container.innerHTML).toBe('')
  })

  it('renders the value sanitized and passes className and style through', () => {
    const {container} = render(
      <InlineSvgPreviewComponent
        value={fixture('unsafe/hostile.svg')}
        className="icon"
        style={{width: 24}}
      />,
    )
    const wrapper = container.firstElementChild as HTMLElement
    expect(wrapper.classList.contains('icon')).toBe(true)
    expect(wrapper.style.width).toBe('24px')
    expect(wrapper.querySelector('svg circle')).not.toBeNull()
    expect(wrapper.querySelector('script')).toBeNull()
  })
})

describe('InlineSvgPreviewItem', () => {
  it('shows the icon, title and subtitle', () => {
    const {container} = render(
      <InlineSvgPreviewItem icon={fixture('logo.svg')} title="Logo" subtitle="Header" />,
    )
    expect(screen.getByText('Logo')).not.toBeNull()
    expect(screen.getByText('Header')).not.toBeNull()
    expect(container.querySelector('svg')).not.toBeNull()
  })

  it('falls back to Untitled and an empty icon slot', () => {
    const {container} = render(<InlineSvgPreviewItem icon={null} />)
    expect(screen.getByText('Untitled')).not.toBeNull()
    expect(container.querySelector('svg')).toBeNull()
  })

  it('explains that only string titles are supported', () => {
    render(<InlineSvgPreviewItem title={<b>Logo</b>} />)
    expect(screen.getByText(/supports only string values/)).not.toBeNull()
  })
})
