# Sanity Plugin Inline SVG Input [![npm version](https://badge.fury.io/js/@focus-reactive%2Fsanity-plugin-inline-svg-input.svg)](https://badge.fury.io/js/@focus-reactive%2Fsanity-plugin-inline-svg-input) [![Sanity Exchange](https://img.shields.io/badge/sanity-exchange-green)](https://www.sanity.io/exchange/inline-svg-input)

**Sanity Studio v6 and v7** plugin to upload and preview inline SVGs.

- [Simple and easy to use](#usage)
- Safe SVG sanitization with [dompurify](https://github.com/cure53/DOMPurify)
- [SVG preview in arrays](#within-arrays)
- [Customizable preview component](#custom-preview-component)

![preview](https://raw.githubusercontent.com/focusreactive/sanity-plugin-inline-svg-input/main/docs/preview.gif)

## Compatibility

| Plugin  | Sanity Studio | React     | Module format |
| ------- | ------------- | --------- | ------------- |
| `2.x`   | v6.27+ and v7 | 19.2.2+   | ESM only      |
| `1.3.1` | v3, v4 and v5 | 18 and 19 | ESM and CJS   |

Projects on Studio v3, v4 or v5 stay on `1.3.1`:

```sh
npm install @focus-reactive/sanity-plugin-inline-svg-input@1.3.1
```

### Upgrading from 1.x to 2.0

Stored values and the public API are the same, so there is no content migration and no code change. Before you upgrade, your project needs:

- Sanity Studio 6.27 or newer, React 19.2.2 or newer, `styled-components` 6.1.15 or newer, and Node.js 22.12 or newer.
- `import` instead of `require()` wherever it loads this package, because 2.0 has no CommonJS build.

Studio v7 itself asks for more: React 19.3.1, `styled-components` 6.7 and Node.js 22.21 or newer.

For a Next.js Server Component on Node.js, import the component from `@focus-reactive/sanity-plugin-inline-svg-input/preview`. This entry works without Sanity or styled-components installed. The original package entry still works in Studio.

## Installation

```sh
npm install @focus-reactive/sanity-plugin-inline-svg-input
```

```sh
yarn add @focus-reactive/sanity-plugin-inline-svg-input
```

```sh
pnpm add @focus-reactive/sanity-plugin-inline-svg-input
```

## Usage

1. Add it as a plugin in `sanity.config.ts` (or .js):

```ts
import {inlineSvgInput} from '@focus-reactive/sanity-plugin-inline-svg-input'
import {defineConfig} from 'sanity'

export default defineConfig({
  // ...
  plugins: [inlineSvgInput()],
})
```

2. Use the `inlineSvg` type in your schema types:

```ts
// ...
{
  fields: [
    // ...
    {
      name: 'svgIcon',
      title: 'SVG Icon',
      type: 'inlineSvg',
    },
  ]
}
```

Choose a file, drop it on the field or focus the field and paste SVG markup. Invalid replacements leave the previous value intact. Existing strings need no migration.

One bar above the picture holds every tool. The picture shows the drawing large and at 16, 24 and 32 px. Under it stand the UTF-8 size and the dimensions when available (falling back to the viewBox), and any question the field asks. In a narrow field the tools move into the **…** menu. Above 102.4 KB the field says that the file can slow down your site, because every query that selects the field carries the full text.

| Tool                 | Shown with           | What it does                                               |
| -------------------- | -------------------- | ---------------------------------------------------------- |
| **Play**, **Stop**   | `playback: true`     | plays the file's own animation                             |
| Three backgrounds    | always               | show the drawing on Auto, Light or Dark                    |
| **Edit**             | `edit: true`         | changes the accessible title and the colors                |
| **Edit code**        | `editCode: true`     | changes the SVG source                                     |
| **Match text color** | `currentColor: true` | lets a one-color icon take the color of the text around it |
| **Trim**             | always               | cuts the empty space around the drawing                    |
| **Reduce file size** | `optimize: true`     | offers a smaller copy that looks the same                  |

Every option is off by default. **Match text color** and **Play** appear only for files they work on. **Edit code** opens every file, so that you can remove what blocks it. Any other tool that can't change the current file is switched off and says why.

After a tool has changed the file, **Restore original** puts the previous file back. It is available while the field stays open and the new value hasn't changed.

### Check an icon against different backgrounds

Studio shares the large preview and sample background across users and computers in the same dataset. Reopen the field to see another editor's choice. Applying an edit, optimization or repair copies the selected light or dark background to the new SVG. The original keeps its choice. Uploading, dropping or pasting a replacement loads its own setting. Read-only fields load the shared choice and keep changes local until you leave the field.

Choosing **Light** or **Dark** immediately saves one private document per exact SVG with type `inlineSvgBackground` and ID `inlineSvgBackground.<SHA-256 of the SVG text>`. **Auto** deletes that preference and restores automatic contrast. The setting survives removing the SVG. Roles need read, create, update and delete access to these documents for full sharing. If saving fails, the preview still changes locally and the field offers **Try again**. The SVG string, content document and published page stay unchanged.

Studio checks the visible edges of the drawing against the current background and adds contrast where needed. Choose **Light** or **Dark** to override it, or **Auto** to switch back. Thumbnails can enlarge sparse drawings and thicken fine lines. Check the 16, 24 and 32 px samples on the picture to judge the original at those sizes. Site styles may differ.

### Trim empty space

**Trim** cuts the canvas down to the painted pixels, including paths and strokes. It keeps the margin the drawing has on its tightest side, up to a tenth of its size. If the file sets a width and height, they take the new shape inside the old size. The field warns when most of the canvas is empty, because such a drawing looks tiny on a site.

A file without a viewBox may not resize on a site. **Make it resize** adds one from the file's pixel dimensions.

Both show a preview first. Look at the small sizes and choose **Apply** or **Cancel**. Previewing alone never updates a document. Studio skips automatic contrast, trimming and repairs for animation or when it can't measure the drawing. It also refuses to trim files where a new canvas could cut or move something: live text, pictures from other servers, sizes in CSS or percent, and reused symbols without a size.

### Play an animated SVG

```ts
defineField({
  name: 'loader',
  type: 'inlineSvg',
  options: {playback: true},
})
```

The field shows a still picture and plays the animation already in the file, CSS keyframes or SVG animation elements, only after a click on **Play**. It plays inside an isolated image, so the file's styles can't reach the Studio, no script runs and nothing loads from another server. The stored value never changes.

Playback stays off when the editor's computer is set to reduce motion. An animation that needs a script, a click or a hover can't play. In both cases the field says so. If the Studio's content security policy blocks `data:` images, the still picture stays. With playback on, the preview leaves out links to other servers and SVG files embedded as pictures.

### Reduce the file size and match the text color

```ts
defineField({
  name: 'icon',
  type: 'inlineSvg',
  options: {optimize: true, currentColor: true},
})
```

**Reduce file size** loads the optimizer on demand. Static files use SVGO's default preset with safeguards for IDs, classes, the viewBox, accessible names and license comments. If the result differs, Studio retries with fewer changes. Animated files get conservative whitespace cleanup. The saved file can still animate as an image even when sanitization removes animation attributes from the inline preview.

Studio offers a smaller copy only if the browser can compare both drawings and their pixels match within a small tolerance. The check samples up to 512 pixels per side. It cannot cover every animation frame, zoom level or site stylesheet. Review the preview and byte counts, then choose **Apply** or **Cancel**.

**Match text color** replaces a simple icon's single solid paint with `currentColor`. The icon then inherits the page's text color. The field offers it only for artwork in one solid color, without gradients or CSS. Both actions save plain SVG strings.

### Edit an existing SVG

Set `options: {edit: true}` on an `inlineSvg` field for **Edit**. Editors can change the accessible title and replace a color wherever it appears in a fill, stroke or gradient stop. The picker recognizes three or six digit hex colors and black, white, red, green and blue. Applying a visual edit can normalize XML formatting.

Enable `editCode: true` separately in the same options for **Edit code**. The preview updates as you type. **Apply** saves the source string and **Cancel** discards the draft.

Both editors require well-formed static SVG and block scripts, styles, animation and links. They check path commands, radii and viewBox dimensions. Check the preview before applying because these checks don't cover every SVG attribute. Replace unsupported files using the normal upload control.

### Share an SVG across documents

Replace `inlineSvgInput()` with `inlineSvgInput({sharedSvg: true})` in your Studio plugins. Add a new field such as `{name: 'logo', type: 'svgReference'}` to your page schema. Existing `inlineSvg` fields still store strings.

In Studio, create an **SVG asset** (`svgAsset`), give it a title, upload the artwork and publish it. Select it in the logo field. The reference is strong, so Sanity prevents deletion while the asset is in use. Publish new artwork once and every page gets it on the next fresh query.

```groq
*[_type == "page"]{title, "logo": logo->artwork}
```

The query returns the original SVG text. On a Node.js server, pass it through the preview component to sanitize it before rendering.

```tsx
import {InlineSvgPreviewComponent} from '@focus-reactive/sanity-plugin-inline-svg-input/preview'

export function PageLogo({logo}: {logo: string | null}) {
  return logo ? <InlineSvgPreviewComponent value={logo} /> : null
}
```

The field, `InlineSvgPreviewItem` and the shared thumbnails keep the IDs of every drawing apart, so two logos can use the same name for a gradient, a mask or a clip path. `InlineSvgPreviewComponent` scopes gradient, title and description IDs to each copy, including on the server. Masks, clip paths and filters need names of their own there. Give independent React roots distinct `identifierPrefix` values and reuse each prefix during hydration. Use ordinary local references such as `url(#logo-gradient)`. Embedded styles require browser support for CSS `@scope`. Ordinary class rules are scoped, but global at-rules, CSS ID selectors and escaped references are outside this support.

## Preview

The sections below describe how to preview your SVG within arrays, objects or your own custom preview component.

### Within arrays

Sanity offers a convenient way to preview arrays out of the box, but it only allows the use of the `image` type in `media`.
To provide same functionality for SVGs, we provide a ready-to-use preview component that mimics the default array preview.

![preview](https://raw.githubusercontent.com/focusreactive/sanity-plugin-inline-svg-input/main/docs/preview-list.jpg)

To preview your SVG in arrays, use the `InlineSvgPreviewItem` component.\
It accepts the following props:

- `icon` [string] - inline SVG
- `title` [string] - the title of the item
- `subtitle` [string] - the subtitle of the item

`iconsList` in the example below is an array of objects with `icon`, `title` and `subtitle` fields.
To use them in preview the same way as the default array preview,
only what you need is to replace default preview component with `InlineSvgPreviewItem`.

```tsx
import {InlineSvgPreviewItem} from '@focus-reactive/sanity-plugin-inline-svg-input'
import {defineType} from 'sanity'

const IconsListItem = defineType({
  type: 'object',
  name: 'iconsListItem',
  fields: [
    {
      name: 'icon',
      type: 'inlineSvg',
    },
    {
      name: 'title',
      type: 'string',
    },
    {
      name: 'subtitle',
      type: 'string',
    },
  ],
  preview: {
    select: {
      icon: 'icon',
      title: 'title',
      subtitle: 'subtitle',
    },
  },
  components: {
    preview: ({icon, title, subtitle}) => {
      return <InlineSvgPreviewItem icon={icon} title={title} subtitle={subtitle} />
    },
  },
})

const IconsList = defineType({
  name: 'iconsList',
  type: 'array',
  of: [{type: IconsListItem.name}],
})
```

### Custom preview component

If you need more customization or want to build your own preview component using SVG icons,
you can use the `InlineSvgPreviewComponent`.

`InlineSvgPreviewComponent` is the smallest building block of the plugin the only purpose of which is to sanitize and render SVG.\
It accepts the following props:

- `value` [string] - inline SVG

```tsx
import {InlineSvgPreviewComponent} from '@focus-reactive/sanity-plugin-inline-svg-input/preview'

export const PreviewComponent = ({value}) => {
  return (
    // ...
    <InlineSvgPreviewComponent value={value} />
    // ...
  )
}
```

To customize the preview component, you can either:

- Pass `className` or `style` props
- Extend default styles with `styled-components`

```tsx
import {InlineSvgPreviewComponent} from '@focus-reactive/sanity-plugin-inline-svg-input/preview'
import styled from 'styled-components'

const StyledInlineSvg = styled(InlineSvgPreviewComponent)`
  // ...
`
```

## Development, testing and publishing

The plugin is built on the [@sanity/plugin-kit](https://github.com/sanity-io/plugins/tree/main/packages/%40sanity/plugin-kit) template. The tooling needs Node 24 and pnpm.

```sh
pnpm install
pnpm lint          # oxlint
pnpm test          # unit and component tests
pnpm build         # verify the package and build dist/
pnpm test:e2e      # Playwright, see e2e/README.md
pnpm shots         # screenshots at 1440 and 420 wide, light and dark
```

`pnpm dev:harness` serves a page that renders the input without a Studio. `pnpm link-watch` links the plugin into a local Studio and rebuilds on change. `AGENTS.md` has the full list of commands and the rules for contributors and agents.

Publish the file that pnpm packs, not the folder:

```sh
pnpm build
pnpm pack
npm publish ./focus-reactive-sanity-plugin-inline-svg-input-<version>.tgz
```

`npm publish` on the folder ignores `publishConfig.exports`, so the package would point at `src/index.ts`, which is not in it.

## Credits

This project was created at **FocusReactive** - the [Sanity Partner Agency](https://www.sanity.io/agency-partners/focusreactive). We specialize in helping clients beat the competition and accelerate business growth. With a deep expertise in headless CMS, NextJS, and eCommerce, we deliver cutting-edge solutions that prioritize your business goals.

### Our Expertise

- **Content-Centric Websites**: We have a deep experience building extendable, SEO optimized content and marketing websites with advanced CMS integrations and analytics.
- **Headless eCommerce**: Our next-generation, content-rich, and performant online eCommerce websites come with end-to-end integrations to power your digital business.
- **Headless CMS Consulting**: We offer multi-channel CMS development, modeling, customization, and support to help you manage your content seamlessly across various platforms.
- **Web Performance**: Our experts can audit, transform the architecture, and optimize your website to meet the 100 SCORE Core Web Vitals for exceptional web performance.

If you're looking for expertise in headless CMS, NextJS, or eCommerce, get in touch with **FocusReactive** today. Visit our website at [focusreactive.com](https://focusreactive.com/) to learn more about how we can help you accelerate your business growth.

[![FocusReactive](https://raw.githubusercontent.com/focusreactive/sanity-plugin-inline-svg-input/main/docs/FR-logo-long.png)](https://focusreactive.com/sanity-expert-agency/)
---

_This project is licensed under the MIT License. © 2023 FocusReactive._
