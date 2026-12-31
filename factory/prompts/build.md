Implement the bounded plan now. Edit only source and test text under src/, test/, e2e/ and the two exact option examples described below. Never edit screenshots, generated outputs or tooling. Write the failing regression case first, then the smallest fix. Address confirmed review findings with reproductions and regression coverage. If blocked return STOP alone on line one and explain.

Start with exactly two metadata lines like these, then a blank line and the PR body in AGENTS.md order with opening outcome sentence, Closes reference only for a known issue number, Why, Evidence, Merge danger and Notes for reviewer. Give Before and After for each check. Distinguish source evidence from observed runs. Mark pending checks and counts explicitly, never invent results. Include door, breaking impact, blast radius, numbered choices, risks and where to start reading. End with Release: current, next or none (choose one) and a one-line reason.

Title: feat(input): show icon sizes under the preview
Options: showSizes

Use a lowercase scoped conventional title up to 72 characters, imperative verb and specific plugin outcome, letters, spaces and internal hyphens only in the subject. Name a concrete plugin feature such as the SVG, preview, icon, field or toolbar. Avoid generic verbs such as update or improve and never include issue references. List each new or changed user option key separated by comma and space, or Options: none for an ordinary fix or test. If a generated example already exists for the key, update it in place. Otherwise for each key insert these exact shapes, substituting the key, enabled literal, descriptive title, effect and default. Use simple English letters and spaces for prose. Use true, false, a number or a single quoted word for the enabled value. No commands, links, imports, callbacks or other edits to these two files.

In dev/studio/sanity.config.ts immediately before the icons field of inlineSvgTest add:

    defineField({
      name: 'showSizesExample',
      title: 'Show icon sizes',
      type: 'inlineSvg',
      options: {showSizes: true},
    }),

In README.md immediately before ## Preview add one paragraph on one line followed by a blank line:

`showSizes` lets editors compare icon sizes. Default is off. Example: `options: {showSizes: true}`.
