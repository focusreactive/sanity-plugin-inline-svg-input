# Glossary

The words this plugin's code, issues and pull requests use. When a term here fits, use it instead of a synonym.

## The content

**Inline SVG**
SVG markup kept as text inside a document, as opposed to an SVG file stored as a Sanity asset and referenced by URL. A frontend renders it straight into the page, so CSS can reach inside it (for example `currentColor`).

**Stored value**
What the `inlineSvg` field saves in the document: a plain string holding the uploaded file's text exactly as it was read, including anything unsafe in it. Nothing is sanitized or optimized before it is saved. Avoid: "the asset", "the image".

**Sanitize**
Pass markup through DOMPurify (`sanitizeSvg` in `src/svg.ts`) to strip scripts, event handlers, `javascript:` links and `foreignObject`. It happens only when markup is rendered, never when it is stored, so every renderer has to do it.

**Hostile SVG**
An SVG file built to run code when rendered: `<script>`, `onload`, `javascript:` hrefs, an `<iframe>` inside `foreignObject`. `test/fixtures/unsafe/hostile.svg` is the one the tests use.

## The plugin

**Plugin**
`inlineSvgInput()`, the Studio plugin a project adds to `sanity.config.ts`. It registers the schema type and nothing else.

**Schema type**
`inlineSvg`: a `string` type whose input component is the inline SVG input. Projects use it as a field type, alone or inside arrays and objects.

**Input**
`InlineSvgInput` in `src/InlineSvgInput.tsx`: the field editors see in the Studio form. It uploads a file, shows the sanitized preview on a checkerboard under a bar of tools, and removes the value after a confirm.

**Bar**
The row of tools above the picture, `src/SvgToolbar.tsx`. Tools that do not fit go into its menu. A tool that cannot change the current file is switched off and names the reason.

**Still, playback**
The still is the picture without any animation. Playback shows the file's own animation in an isolated image after a click on Play, and only in a field with `playback: true`.

**Trim**
Cutting the canvas of an SVG to its painted pixels plus a margin, by a new viewBox. The drawing itself does not change.

**Preview item**
`InlineSvgPreviewItem`: a component for a schema type's `components.preview`, shaped like the Studio's default array row, with the SVG where the media thumbnail would be.

**Preview component**
`InlineSvgPreviewComponent`: a plain React component that renders a stored value, sanitized, inside a `div`. It is exported for frontends as well as the Studio. It needs a DOM, so it fails in a server render.

**Patch**
How the input tells the Studio form to change the value: `set(markup)` on upload, `unset()` on remove. Both act on the field itself, never on a nested path.

## Development

**Studio**
A running Sanity Studio: the editing app the plugin lives in. `dev/studio` is the one this repo uses for real-Studio tests. It needs a Sanity project and a signed-in user.

**Harness**
`dev/harness`: a Vite page that renders the input and both preview components inside Sanity UI v4 cards, with no Studio and no login. Playwright's `harness` project runs against it.

**Test project**
A Sanity project kept only for this repo's real-Studio tests, never a production one. See `e2e/README.md`.
