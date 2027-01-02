# How to create a theme

A theme is a package of **roles, CSS and optional slots**, validated against contract v2 and installed in the repository. It changes colors, type, space, shape, motion and the look of every public hook without touching the core. The contract is ADR 0005 (`docs/adr/0005-theme-contract.md`); this guide is the path through it. The testing side (visual regression and axe) is `docs/theme-testing.md`.

What a theme can change, in order of preference (ADR 0005, section 5):

1. **Roles** in `theme.json`: colors per mode, shadows, space, radius, sizes, motion and the type scale.
2. **Layout variants**: structure chosen per region from a closed list. The core implements two for every region (see "Layout").
3. **Public hooks**: `myc-*` classes and `data-*` attributes listed in `app/theme/hooks.json`, styled from `theme.css`.
4. **Slots**: what CSS cannot express (logo, hero, divider and so on), as SVG files the core draws, or as a Vue component for what files cannot do. They are optional; the core has defaults.

The reference of roles, layout variants, hooks, slots and slot APIs is generated from the contract and the TSDoc of the core: [reference/](reference/README.md). What each contract version added or broke: [contract-changelog.md](contract-changelog.md).

Components read roles only. Primitive colors (`--mirla`, `--chillon`) belong to a theme package and to `app/assets/css/settings/`; `npm run lint` fails on them anywhere else.

## 1. Start a theme

The quickest start is `npm run theme:new -- my-theme [--name "My theme"]`: it copies the starter theme (below) to `themes/my-theme/` and renames its id, name and `starter-*` classes, in its drawing too. It declares contract 2.6, which the drawing needs. To support an older core, delete `slots/ThemeEmptyState.svg` and `slots/empty-state.css`, run `npm run theme:check -- my-theme --json` and declare the version `contract.used` reports. The `create-theme` skill (`.claude/skills/create-theme/`) is the short version of this guide for agents.

The starter theme, `themes/starter/`, is a complete, commented example (two modes, the five second layout variants, one serif web font with its fallback, a neutral `ThemeMark` component, a `ThemeEmptyState` drawn with an SVG file, messages, and a `theme.css` that styles a few hooks). The `usage` of each token and the `note` of each group explain the choices.

By hand, `cp -r themes/starter themes/my-theme`, then set `id` to the folder name and rename the `starter-*` classes of `slots/` (the component, the drawing and the CSS) to your id (own attributes are `data-<id>-*`; the starter has none). If you change the font, regenerate or hand-tune `font-fallbacks.css`. The smallest valid theme is the minimal fixture (one mode, system fonts, no files to serve), if you would rather build up than trim down:

```bash
cp -r test/fixtures/themes/minimal themes/my-theme
```

Then edit `themes/my-theme/theme.json`:

- `id` must equal the folder name and be 1 to 64 characters: lowercase letters and digits in groups separated by single hyphens, `^[a-z0-9]+(-[a-z0-9]+)*$` (`my-theme`, not `--x`, `x-` or `Mine`; the build fails otherwise). `myc` and `micelio` are reserved for the core (ADR 0005, amendment of 2026-10-08): a theme's own `<id>-*` classes must not be confusable with the core's.
- `$schema` points to `../../../../themes/theme.schema.json` in the fixture; inside `themes/` change it to `../theme.schema.json`. The schema gives autocomplete and is generated from `modules/theme/contract.ts` (`npm run theme:schema`).
- `"contract": "2.0"` is required: `N` (meaning `N.0`) or `"N.M"` of the major the core implements. Declare the lowest minor that covers what the theme uses: a newer minor than the core's fails the build, and so does a lower one than the theme uses. Another major fails too, and a theme that declares 1 gets a message that points to the [upgrade notes](#upgrade-notes). What each minor added is in the [contract changelog](contract-changelog.md).
- `name` is optional.
- `version` and `license` are optional for a theme that stays on your site and required to pack it; see [Versions and licenses](#versions-and-licenses).

To start from Bogotá instead, copy the package `npm run theme:pull` installed (`cp -r .micelio/themes/bogota themes/my-theme`; its source is in [micelio-themes](https://github.com/bogd3v/micelio-themes)). It is the opposite of the starter (square, neon, bar and grid layouts, two web fonts: Archivo for display and sans, JetBrains Mono). Rename its own classes and attributes: slots and CSS use the `bogota-*` classes and `data-bogota-*` attributes, and a theme may only use `data-<its id>-*` for attributes of its own (see "theme.css"). It is under the AGPL, and the starter is MIT-0: a theme made from `bogota` keeps the AGPL.

Select the theme at build time; only installed themes can be selected:

```bash
NUXT_PUBLIC_THEME=my-theme npm run dev
NUXT_PUBLIC_THEME=my-theme npm run build
```

`themes/` is scanned, then the themes `npm run theme:pull` installed in `.micelio/themes/`, then every directory in `MICELIO_THEME_DIRS` (separated like `PATH`). A directory in that list may be a theme itself or hold theme folders. Two themes with the same `id` fail the build.

## 2. The package

```
themes/my-theme/
  theme.json          contract, id, version, license, modes, roles, type, layout, fonts, images, slots
  theme.css           hand-written CSS for the public hooks (optional)
  sections.css       CSS for the page sections (optional, loaded only by pages that have sections)
  fonts.css           the @font-face rules (optional)
  font-fallbacks.css  size-adjusted fallback faces (optional)
  fonts/              woff2 files and license texts
  images/             images the CSS and slots use
  i18n/               <locale>.json, messages under the theme.* namespace
  slots/              <SlotName>.vue or its declarative .svg files, and any number of *.css and *.ts
  templates/          optional, makes the package a code package
  README.md, LICENSE  optional
```

## 3. `theme.json`

### Modes

```json
"modes": [
  { "id": "day", "scheme": "light", "name": "Day" },
  { "id": "night", "scheme": "dark", "name": "Night" }
]
```

Between 1 and 6 modes (the inline init script must stay under 2 KB). The first is the default. `id` matches `^[\w-]+$`, goes into `data-theme` on `<html>` and into the `micelio-theme` storage key; `scheme` (`light` or `dark`) is what core CSS selects on (`data-scheme`).

### Role groups

`color`, `shadow`, `spacing`, `radius`, `size`, `motion` and `type` are all required, each with every role of `REQUIRED_ROLES` (`modules/theme/roles.mjs`). Only `link-soft` (color) and `glow-link` (shadow) are optional, with core defaults. A missing role fails with `misses the role "<name>" in "<group>"`.

Every role, its purpose, its core default (when optional) and its contrast rules are in [reference/roles.md](reference/roles.md), generated from the contract.

Each group has the shape `{ "tokens": [ { "name": "...", "value": ... } ] }`; `note` is also accepted on the group, and `usage` on a token.

**Per-mode values.** In `color` and `shadow` a `value` is either one string or an object with one value per mode id, and no mode may be missing or extra:

```json
{ "name": "surface", "value": { "day": "#f3e9df", "night": "#0a0c10" } }
```

The other groups take a single string.

**Responsive values.** `at` works on `spacing`, `radius`, `size` and `motion` tokens and gives values from a min-width up:

```json
{ "name": "space-inline", "value": "20px", "at": { "768px": "max(clamp(24px, 8vw, 120px), calc((100% - {container}) / 2))" } }
```

**Value rules.** A value may not contain `;`, `{`, `}` (except `{name}` references), `<`, `>`, `@`, `!`, a backslash, a backtick, a comment, or `url(`, `image-set(`, `src(` and similar. Quotes are only for font stacks. `color-mix()` and `oklch()` are fine.

**Extra color tokens (primitives).** Any other name in `color` or `shadow` is a primitive of the theme. Reference it from a value as `{name}`, which becomes `var(--name)`:

```json
{ "name": "chillon", "value": "#c9302c" },
{ "name": "accent", "value": "{chillon}" }
```

Primitives may be used in the theme's own CSS and slots, never in the core.

**Extra contrast checks.** A color token may add rules on top of the built-in table:

```json
{ "name": "ink-faint", "value": "#8a7b6d", "contrast": [{ "on": "surface", "min": 4.5 }] }
```

`contrast` is allowed on color tokens only; `min` goes from 1 to 21 and is checked in every mode.

### Type

```json
"type": {
  "families": { "display": "Archivo, sans-serif", "sans": "system-ui, sans-serif", "mono": "JetBrains Mono, monospace" },
  "groups": [
    { "family": "display", "styles": [
      { "name": "display-xl", "fontSize": "72px", "lineHeight": "76px", "fontWeight": 300, "letterSpacing": "-0.02em" }
    ] }
  ]
}
```

`families` needs `display`, `sans` and `mono`. The scale needs every step, and each generates `--text-<step>` (a `font` shorthand) and `--tracking-<step>`; the steps are in [reference/roles.md](reference/roles.md). A group's `family` must be one of `families`.

### Versions and licenses

```json
"version": "1.2.0",
"license": "MIT"
```

- `version` is the theme's own semantic version (not the contract's): `MAJOR.MINOR.PATCH` with an optional pre-release (`1.0.0-rc.1`), no leading zeros, no build metadata (`+…`), at most 128 characters. Raise it when you publish a change.
- `license` is one [SPDX license id](https://spdx.org/licenses/) such as `MIT`, `MIT-0`, `Apache-2.0`, `CC-BY-SA-4.0` or `AGPL-3.0-only` (the list the validator knows is `SPDX_LICENSE_IDS` in `modules/theme/constants.ts`), not an expression like `MIT OR Apache-2.0`. A proprietary or custom license is `LicenseRef-<name>` with letters, digits, `.` and `-` (`LicenseRef-Acme-1.0`); the [theme exception](../../LICENSE-EXCEPTION.md) allows it for a theme that keeps to the contract. Say the same in the theme's `LICENSE` file.
- Both are optional while the theme is only installed in your site, but a malformed value fails the build. Packing a theme (`npm run theme:pack`, below) needs both, and says which one is missing. `npm run theme:new` copies the starter's `0.1.0` and `MIT-0`: change them to your own.

### Layout

```json
"layout": { "header": "bar", "home": "showcase", "postList": "grid", "article": "aside", "footer": "columns" }
```

The regions and the variants the core implements for each, with what each one renders and the hooks that exist only in it, are in [reference/layout.md](reference/layout.md). Naming any other variant (a typo) fails validation with the list of known ones. An omitted region uses the first variant (the default).

The core styles every variant from your roles, and your own rules for variants you do not use are optional. But `/_theme` shows every variant and CI captures them, so review them. With `MICELIO_SPECIMEN=1` the page renders the variants your theme does not use next to the active one. The core scopes each variant's CSS by `data-layout`. In `theme.css` select the hook together with the variant (`.myc-header[data-layout="centered"] .myc-nav-link`) when a rule is meant for one of them. Some variants remove features of the page, not only restyle it; the descriptions in [reference/layout.md](reference/layout.md) say which.

### Fonts

```json
"fonts": [
  { "family": "Archivo", "file": "archivo-latin-var.woff2", "preload": true }
]
```

`theme.json` only lists the files and marks the ones to preload (`<link rel="preload">` is generated from `preload: true`). It does not declare the faces. For that:

- **`fonts.css`** holds the `@font-face` rules. `src` must be `url("/fonts/<file>")`: the theme's `fonts/` is served from its store entry at `/_t/<digest>/fonts/`, where the compiler rewrites the URL (woff, woff2 and txt files only). Use `font-display: swap`.
- **`font-fallbacks.css`** holds a `"<Family> Fallback"` face per family, with `size-adjust`, built from a local system font. The starter's is generated by `scripts/perf/font-fallbacks.py` (`--theme starter`); `bogota` keeps its own in `micelio-themes`.
- The production check `scripts/perf/fouc.mjs` fails a page when a preloaded font has no `@font-face`, or no `"<family> Fallback"` face with `size-adjust`, or when the init script is not inline in `<head>` before the first stylesheet.
- Files must match `.woff2` in `theme.json`; subset to the scripts the site uses. A change in `fonts/` needs a dev server restart.

`theme:check` budgets apply to every theme: more than 2 font families is an error; font files over 100 KB in total warn; over 150.8 KB is an error. `bogota` is 35.5 KB (subset to the glyphs English and Spanish need and to the weights it uses).

### Images

```json
"images": { "favicon": "favicon.svg", "ogImage": "og.png", "profile": "me.png" }
```

All three are optional files of `images/` (png, jpg, webp, avif, gif or svg). The core uses them only when Strapi has nothing: the favicon and the default share image of the site settings win over `favicon` and `ogImage`, and `profile` is the picture of the about profile block when the content has no photo. Images are served at `/theme/images/`; a listed file that does not exist fails validation. In a slot, write an image's URL whole inside a quoted string or attribute (`'/theme/images/hero.jpg'`, `src="/theme/images/bird.png"`): when an image is built for another theme, the build rewrites that prefix to `/theme/<id>/images/`, and a URL assembled at runtime (`'/theme/' + 'images/…'`) would point at the wrong theme's images.

### Properties of the core a theme sees

Two custom properties of the core are part of what a theme author works with, and both were renamed from their former BogDev prefix before any theme package was published (ADR 0005, amendment of 2026-10-08):

- `--myc-header-h`: the height of the header. The core sets it for each header variant, and anchors, sticky sidebars and the account menu offset themselves by it; read it in your own sticky or anchored rules instead of hard-coding a height.
- `--myc-read`: the reading progress of an article, from 0 to 1, set inline on `.myc-progress`. The core moves `.myc-progress-track` by it, which a `ThemeProgressMarker` component renders itself and the core renders around a declarative marker, so the marker follows the progress with no code of its own.

The other `--myc-*` properties are internal and can change in any release.

### Slots

```json
"slots": { "ThemeDivider": { "island": true } }
```

The slots are a closed list; each one's purpose, props and core default are in [reference/slots.md](reference/slots.md). Fill one with files, a **declarative slot**, or with a component, `slots/<Name>.vue`, never both; with neither, the core default in `app/theme/defaults/` renders. A `.vue` or `.svg` file in `slots/` with another name fails validation.

Start with files. A theme whose slots are all declarative and that has no `templates/` is data-only: a creator of any tier may publish it ([ADR 0008](../adr/0008-theme-registry.md)), and it activates without a rebuild on any image whose core implements 2.6 ([ADR 0009](../adr/0009-theme-delivery-at-runtime.md), section 4). One component makes the package a code theme.

#### Declarative slots

A theme that uses one declares `"contract": "2.6"`.

| Slot | Files | What the core does |
| --- | --- | --- |
| `ThemeMark` | `slots/ThemeMark.svg`, and `mark` in `theme.json` | Draws the symbol, writes the site name, or both |
| `ThemeHero` | `slots/ThemeHero.svg`, and `slots/ThemeHero.compact.svg` | Draws the compact file where the page asks for the compact form, or the first one when there is none |
| `ThemeDivider` | `slots/ThemeDivider.svg` | Draws it |
| `ThemeEmptyState` | `slots/ThemeEmptyState.svg` | Draws it before the text of the empty state |
| `ThemeIllustration` | `slots/ThemeIllustration/<n>.svg` | Picks one for each category |
| `ThemeProgressMarker` | `slots/ThemeProgressMarker.svg`, or `slots/ThemeProgressMarker.css` alone | Draws the file, or an empty `myc-progress-marker` that the CSS draws, in a lane that follows the reading progress |
| `ThemeSupportArt` | `slots/ThemeSupportArt.svg`, with `viewBox="0 0 120 100"` | Draws it on the grid of the cup |

A slot still needs a component when it has text of its own to translate, interaction or JavaScript, a `picture` with several sources, or markup that must wrap the content of `ThemeEmptyState`.

**What a drawing may hold** is an allowlist (`SLOT_SVG_ELEMENTS` and `SLOT_SVG_ATTRIBUTES` in `modules/theme/slot-svg.ts`), and anything else fails the check:

- Elements: one root `svg`, `g`, `defs`, `symbol`, `use`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `linearGradient`, `radialGradient`, `stop`, `clipPath`, `mask`, `pattern`, `title` and `desc`.
- Attributes: geometry (`viewBox`, `d`, `x`, `width`, `transform`…), presentation (`fill`, `stroke`, `opacity`, `stroke-width`…), `id`, `class`, `role` and `aria-*`. `href` goes on `use` only, and it and `url()` point at an `#id` of the same file.
- Not accepted, among the rest: `text`, `style` (the element and the attribute), `script`, `image`, `a`, `foreignObject`, `filter`, animation elements, `on*` attributes, entities and a doctype.
- At most 8 KiB per file and 32 KiB per theme.

This `slots/ThemeEmptyState.svg` passes:

<!-- test/themeGuide.test.ts reads the two drawings below and the message -->
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" width="96" height="64" fill="none" stroke="currentColor" stroke-width="2">
  <rect class="my-theme-empty-tray" x="8" y="28" width="80" height="28" rx="4"/>
  <path d="M8 40H34L40 48H56L62 40H88"/>
  <circle class="my-theme-empty-dot" cx="48" cy="14" r="5"/>
</svg>
```

This one fails, because of its `style` attribute:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64">
  <rect x="8" y="28" width="80" height="28" style="fill: var(--accent)"/>
</svg>
```

```
slots/ThemeEmptyState.svg:2: the attribute style is not on the list of a declarative slot
```

**Color it with roles.** An attribute cannot hold `var()`. Write `currentColor` for the main color and put a class on each part that takes another one; a file in `slots/` gives both their roles:

```css
/* slots/empty-state.css */
.my-theme-empty-tray {
    fill: var(--surface-raised);
}

.my-theme-empty-dot {
    fill: var(--accent);
    stroke: none;
}

[data-slot="ThemeEmptyState"] > svg {
    color: var(--ink-muted);
}
```

The wrapper the core puts around a drawing carries `data-slot` and the parameters of the slot: `data-context` and `--myc-slot-size` on `ThemeMark`, `data-compact` on `ThemeHero`, `data-placement` on `ThemeDivider`, and `data-category`, `data-index`, `--myc-slot-size` and `--myc-slot-color` (the category's color) on `ThemeIllustration`. `ThemeEmptyState` gets `--empty-accent` where the page has one. The drawing is `aria-hidden`.

**Animate it with CSS**, never in the file, and only for people who have not asked for less motion:

```css
@media (prefers-reduced-motion: no-preference) {
    .my-theme-empty-dot {
        animation: my-theme-float var(--duration-slow) var(--ease-standard) infinite alternate;
    }
}

@keyframes my-theme-float {
    to { transform: translateY(-4px); }
}
```

**`mark`** says what a declarative `ThemeMark` shows: `"symbol"`, `"name"` or `"both"`. With a drawing and no `mark` it is `both`. `symbol` and `both` need `slots/ThemeMark.svg`, `name` needs no file, and no `mark` may sit beside `slots/ThemeMark.vue`. The core writes the site name, so the drawing holds no letters, and it draws the symbol as tall as the place asks, so the file needs a `viewBox`.

**The illustrations** are numbered from 1 without gaps. The core picks one by the category's slug and the number of files, so a category keeps its drawing until you add or remove a file, which changes the drawing of most categories.

#### Slot components

Rules (`modules/theme/island.ts`, `slots.ts`):

- **No `<style>` block in any slot.** Slot CSS goes in `slots/*.css`; every `.css` there is imported in file name order into the `myc.theme` layer and checked like `theme.css`.
- **Text a mark draws is the link's visible text.** `ThemeMark` renders inside the brand link, whose label is `{site}, home`, so a letter or wordmark drawn as SVG `<text>` or HTML text must be part of the site name or not count as visible text (an `aria-hidden` wordmark as in Bogotá, or `<defs>` plus `<use>` as in the starter). Otherwise axe reports `label-content-name-mismatch` (WCAG 2.5.3) at admission.
- **A slot is static by default**: no `@event`, `on*` attributes or `v-model`, no `v-bind` with an object or a dynamic argument, and none of the lifecycle hooks, `watch*`, `useState`, timers, `requestAnimationFrame` or `addEventListener`. The error says which one it found.
- **Any slot may declare `"island": true`** when it needs JavaScript (Bogotá's `ThemeDivider` does). An island may be interactive but still may not ship `<style>`. Slots are plain components today, so every slot hydrates either way.

## 4. `theme.css`

Plain CSS, imported into the layer `myc.theme`: after the core's components, layout and pages and before animations and utilities (`app/assets/css/main.css`). A theme rule restyles a hook without raising specificity. The same rules apply to `theme.css`, `sections.css`, `fonts.css`, `font-fallbacks.css` and `slots/*.css`, following local `@import`s (`modules/theme/css-rules.ts`):

- Select only public hooks, listed with their states and layout variants in [reference/hooks.md](reference/hooks.md): a `myc-*` class or a `data-*` attribute that is not in `app/theme/hooks.json` fails, and so does an attribute selector on `class` that matches `myc-`. Every other `myc-*` class is internal and may change in any release.
- A theme's own attributes start with `data-<id>-`; its own classes should carry the id as prefix (`my-theme-mark`).
- No `!important`.
- No remote `@import`, and no `@import` that leaves the theme folder or points to a missing file.
- `url()` (and strings in `image-set()`, `src()` and similar) may only point at `/fonts/...` or `/theme/images/...`, or at a `#fragment`; no `..`, encoded dots or backslashes.
- The generated role CSS goes through the same checks.

Hooks are validated by the build and by `theme:check`. `npm run lint` does not check them.

### `sections.css`

Optional. The style of the page sections (the `myc-section-*` hooks and `data-section` / `data-variant`, [reference/hooks.md](reference/hooks.md)) goes here, not in `theme.css`: `theme.css` loads on every page, `sections.css` only on pages that render sections, in the same chunk as the core section CSS and after it, in the layer `myc.theme`. Same rules as `theme.css`, and its gzipped size counts toward the same 25 KB budget. Without it the sections still render, styled from your roles by the core. Every theme styles every section and variant (ADR 0005, section 11), and `/_theme` shows them. The exceptions on `/_theme` are `data-section="code"`, `data-section="table"`, `data-section="tabs"` and `data-section="callout"`, a page's `code`, `table`, `tabs` and `callout` blocks: the page shows the same figure, table, tabs and callouts among the article blocks, outside a section.

### Block options

From contract 2.1 a block that exposes a presentation option writes it as a `data-*` attribute
on its root: `data-layout`, `data-width`, `data-columns`, `data-density`, `data-align`,
`data-tone`, `data-ratio` and `data-height`.
[reference/hooks.md](reference/hooks.md#block-options) lists the values and the blocks.
The core styles the values that change a block's look in the layer `myc.components`,
so a theme that does nothing renders them (the exceptions are the last bullet).
To restyle one, select it with `data-section` (or the block's class) in `sections.css`,
in the layer `myc.theme`:

```css
[data-section="stats"][data-tone="accent"] {
    border-block: 1px solid var(--line);
}
```

- A theme that selects one of the seven new attributes declares `"contract": "2.1"`.
  Selecting `data-layout` on a section does not raise the version, because the name is older,
  so declare `2.1` yourself, and always together with `data-section`:
  `[data-layout="centered"]` alone also matches the header.
- `data-treatment`, on the logo cloud, is from contract 2.6: a theme that selects it declares `"contract": "2.6"`, which `0.11.0` and earlier do not implement.
- An attribute is written only when the content sets a value the block offers.
  The default value of an option (the bold one in the reference) and the absence of the attribute look the same,
  because the core has no rule for the default: style the default on the block, not on the attribute.
- A rule of yours that sets the same property as the option wins over it, because the theme
  layer comes after the core's: a `background` on `[data-section="hero"]` hides `data-tone`,
  a `max-width` on the text of a rich-text hides `data-width`,
  and `grid-template-columns` on `.myc-section-items` hides `data-columns`.
  Leave those properties alone where you want the option to work.
- `columns` does nothing on the bento and list feature grids, the table pricing, the marquee logo cloud, the single
  testimonial and the list variant of the post list, which set their own columns.
- Some values have no core look and render the block's own: `layout: stacked`, `height` on a hero
  or a scene (the attribute is written, so a theme can style them), `width: wide` on a section
  (the container the default has), `height: s` on a playground and `ratio: auto` on a slider.
- A value you do not style renders the core's look. There is no fallback to the first value of the list,
  and the first value is not the default (`columns` lists `2` first and defaults to `3`; `height` lists `s`
  and defaults to `m`).

## 5. Messages

`i18n/<locale>.json` files (the file name is the locale code, and must be one of the site's locales, `en` or `es`; a file for another code is compiled and never used, because a theme no longer adds locales to the site) are compiled when the theme is installed and added to the site's messages for each request under the `theme.*` namespace; the file may hold nothing else. User-facing text of a theme lives here, never in the core's locale files. The core reads these keys when present (ADR 0005, section 4): `theme.hud.{city,coords,altitude,madeIn}`, `theme.guide.*`, `theme.latest.emptyNote`, `theme.hero.subtitle` (the home subtitle), `theme.author.bio` (the line in the author card), `theme.palette.names` and `theme.profile.alt`. Without them the place line renders nothing and the others fall back to a neutral text or nothing. Your slots may add their own keys under `theme.*`.

### The source link

The footer shows a link to the site's source code (`myc-foot-source`, from `runtimeConfig.public.sourceUrl`). The AGPL (section 13) requires it: a theme may restyle it but must keep it visible in every footer layout and mode.

### What slots may use, and the license of a theme

A slot may call or import only the **slot APIs**: `useSite()`, `useCategories()`, `categoryColor` from `~/helpers/categories`, the types of `~/interfaces`, and Vue, Nuxt (`<NuxtLink>`, `<NuxtImg>`, `useId()`, `useRuntimeConfig()`) and `useI18n()`. Signatures, summaries and examples of the slot APIs are in [reference/slot-apis.md](reference/slot-apis.md). A theme that keeps to them, to the public hooks and to the slot list may use any license, including a proprietary one ([theme exception](../../LICENSE-EXCEPTION.md)). `themes/starter/` is MIT-0, so a theme made with `npm run theme:new` can take any license (replace its `LICENSE`; a theme kept in this repository also gets an entry in [REUSE.toml](../../REUSE.toml) with its license, and OFL-1.1 for its fonts); a theme that copies `themes/bogota/` or core code is AGPL-3.0. Fonts and images keep their own licenses ([THIRD-PARTY.md](../../THIRD-PARTY.md)).

### Slot API types now admit `null` (#558)

The `@public` types that describe CMS data now say what the CMS has always sent: a field the editor left empty arrives as `null`, not as a missing key. The data the CMS sends does not change; the core now handles these nulls instead of failing. The types also gain the optional `id`, `documentId` and `caption` that the response allow-list already sends, and `PostListItem` gains the optional `locale` its cards already carry. A slot that reads these fields needs a null check to keep compiling: `width`, `height`, `alternativeText` and `caption` of `StrapiMediaFile` and `StrapiMediaRef`; `file` of `StrapiMedia`; `body` of `StrapiRichText` and `StrapiQuote`, and `title` of `StrapiQuote`; the SEO scalars (`keywords`, `metaRobots`, `structuredData`, `metaViewport`, `canonicalURL`) and `seo` of `StrapiAbout`; `name` of `StrapiCategoryRef` and `StrapiAuthorRef`; and `title` of articles, `PostListItem`, `ReadingPathStep` and `StrapiAbout`. Use `value ?? fallback` or `value || fallback`. `Comment.related` may be a string or absent and `Comment.authorUser` may be absent, so guard with `typeof` before reading them.

### Slot API types match what the server sends (#570)

`Page.locale` is now `Locale` (`en` or `es`) instead of `string`. `CommentAuthor.email`, `CommentsResponse.meta` and `PostCommentResponse` are removed: the server never sent the first two (the public comment drops the email, and the plugin puts the pagination in `CommentsResponse.pagination`) and nothing used the third. A slot that read one of them stops compiling; read `pagination` instead of `meta.pagination`.

### `Locale` is a const and a type

`Locale`, from `~/interfaces`, is an `as const` object and a type of the same name instead of an `enum` (#1161). What stays the same: the values (`'en'` and `'es'`), `Locale.English`, `Object.values(Locale)` and the type `Locale`. The type now also accepts the literals `'en'` and `'es'`. The one change: an enum member used as a type (`let locale: Locale.English`) stops compiling and is written `typeof Locale.English`.

## 6. Accessibility handled by the core

A theme gets these without doing anything, and cannot override most of them:

- **Contrast**: `theme:check` evaluates the matrix of ADR 0005, section 1, in every mode (text roles at 4.5:1 on the three surfaces and on their own `-soft`, `line-strong` and `focus` at 3:1, and so on) plus your own `contrast` rules.
- **Focus ring of Back to top**: on `.myc-back-to-top:focus-visible` the core draws two 3 px bands, `--surface` inside and `--ink` outside. A theme cannot restyle them: the core's `box-shadow` is `!important`, in a layer before the theme's. One of the two reaches 3:1 over any flat color only if `ink` and `surface` are 9:1 or more apart, in every mode, and `theme:check` only asks 4.5:1 of that pair. A theme below 9:1 adds its own `outline` on the same selector, inside `@media not (forced-colors: active)`: 2 px or more, with `outline-offset: 6px` so it covers neither band, in a color 9:1 or more apart from `surface` or from `ink`. The axe and visual suite, which theme admission runs, measures the ring over five fills.
- **Focus ring of joined controls**: a segment of a switch (`.myc-seg`) draws its ring 3 px inside the button, in the color of its label, and the field joined to a button (`.myc-input`) 3 px inside the field, in `focus`. A ring outside lost a side on the neighbor's fill. A theme cannot set the color of the segment's ring (the core's `outline-color` is `!important`, in a layer before the theme's). A rule of the theme that draws it deeper than 3 px leaves less of each side showing.
- **Forced colors**: core components have `@media (forced-colors: active)` rules. A selected segment or chip (`aria-pressed`, `aria-current`) takes the system's `Highlight` and `HighlightText` there, whatever a theme sets for that state.
- **`prefers-contrast: more`**: the generated role CSS remaps `ink-muted` to `ink` and `line` to `line-strong` for every mode. A theme cannot override it in v1.
- **Print**: `app/assets/css/utilities/print.css` remaps the roles to system colors so the article prints dark on white in any theme and mode.
- **Reduced motion**: this one is yours. Put every animation of the theme under `@media (prefers-reduced-motion: no-preference)` (ADR 0005, section 10).

## 7. Check it

```bash
npm run theme:check -- my-theme          # one theme
npm run theme:check                      # every installed theme
npm run theme:check -- my-theme --json   # same result as data
npm run theme:check -- --list            # installed ids as JSON (CI uses it for the matrix)
MICELIO_THEME_DIRS=test/fixtures/themes npm run theme:check -- low-contrast
```

The flags need the `--`: without it npm swallows them. The exit code is 1 when a theme has errors; warnings do not fail. The check runs what the build validates (contract, package files, CSS rules) plus the contrast matrix and the static budgets: theme CSS (`theme.css`, `sections.css` and `slots/*.css`, minified) at most 25 KB gzipped, at most 2 font families, fonts as above. The build does not check contrast, so a theme in progress does not stop `nuxt dev`.

Real output from this repository (a plain clone: the pulled `bogota` would be listed too):

```
$ npm run theme:check -- starter
starter: ok

$ npm run theme:check -- --list
["starter"]

$ npm run theme:check -- starter --json
{
  "ok": true,
  "themes": [
    {
      "theme": "starter",
      "errors": [],
      "warnings": [],
      "contract": {
        "declared": "2.6",
        "used": "2.6",
        "core": "2.6"
      }
    }
  ]
}

$ MICELIO_THEME_DIRS=test/fixtures/themes npm run theme:check -- low-contrast
low-contrast: 4 error(s)
  error: theme "low-contrast", mode "day": "ink-muted" on "surface" has 1.90:1, needs 4.5:1; nearest passing value #766759
  error: theme "low-contrast", mode "day": "ink-muted" on "surface-raised" has 2.12:1, needs 4.5:1; nearest passing value #7e6f61
  error: theme "low-contrast", mode "day": "ink-muted" on "surface-sunken" has 1.63:1, needs 4.5:1; nearest passing value #6b5d4f
  error: theme "low-contrast", mode "day": "line-strong" on "surface-sunken" has 3.28:1, needs 4:1; nearest passing value #806150
```

Each contrast error names the mode, role, surface, measured ratio, required ratio and the nearest value of the role that passes.

### Pack it

```bash
npm run theme:pack -- my-theme
```


writes `.micelio/packages/my-theme-<version>.tgz` and `my-theme-<version>.manifest.json`, after the checks above and the build's validator pass and `version` and `license` are set; a theme that fails does not pack, and every reason is listed. The `.tgz` is the package: its sha256 (printed by the command) is what a registry pins and what an install verifies. The manifest (id, name, version, contract declared and used, license, `code`, every file with its size and sha256, the `theme:check` summary) is informative and never replaces the digest.

- **What goes in.** Only `theme.json`, `theme.css`, `sections.css`, `fonts.css`, `font-fallbacks.css`, `fonts/*.woff2` and `fonts/*.txt`, `images/**` (png, jpg, webp, avif, gif, svg), `i18n/*.json`, `slots/*.vue`, `*.css` and `*.ts`, the declarative slot files (`slots/<Name>.svg`, `slots/ThemeHero.compact.svg` and `slots/ThemeIllustration/<n>.svg`, ADR 0005, section 4, amendment of 2026-12-01), `templates/*`, `README.md` and `LICENSE`. Any other file fails the pack and is named. `theme:check` and the pack hold a declarative file to the allowlist of `modules/theme/slot-svg.ts` (8 KiB per file, 32 KiB per theme) in place of the SVG rule below, and refuse a slot that has a component and declarative files, illustrations numbered with a gap, a name that is not a slot, and a `ThemeSupportArt.svg` whose `viewBox` is not `0 0 120 100`. No symlinks, hard links or hidden files (`.DS_Store`, `.git`); file modes on disk are ignored. Image extensions match in any letter case, as in the build; every other extension and every folder name but `slots/ThemeIllustration/` must be exact lowercase (`fonts/`, `Fonts/a.woff2` fails).
- **Names.** Path segments use `A-Z a-z 0-9 . _ -`, do not start or end with a dot and are not Windows device names (`con`, `nul`, `com1`...), at most 8 levels and 200 bytes.
- **Limits.** At most 200 files, 1 MiB per file, 4 MiB unpacked, 2 MiB packed, `theme.json` under 256 KiB. Fonts must be woff2 and images real png, jpg, webp, avif or gif files; an SVG under `images/` must be plain UTF-8 text made only of shapes, groups, gradients, clips, masks and text, with no script, style element, animation or embedded content, and every reference (`href`, `xlink:href`, `url()`) a `#fragment` of the same file; export from your editor as a plain SVG if the pack names an element or attribute. A declarative slot file has its own list: it may use `class`, `role` and `aria-*`, not `text`, `style` or editor attributes, and the pack names the line it refuses. Its references may cost at most 10,000: for each one, the elements of its target times the elements it applies to (a `use` counts the elements it draws). A reference may not point at an element that holds a reference itself: give that element a plain color, or draw the shape in place. Nor may it point at an element that sits under one that carries a reference: move the target to a `defs` at the top of the file. The pack says which of the two it found.
- **`code`.** `true` when the package has any file in `templates/`, a file in `slots/` that is neither a declarative slot file nor a stylesheet (`slots/*.css`), or a `.vue`, `.ts`, `.js`, `.mjs`, `.cjs`, `.wasm`... file anywhere, in any letter case. It is decided from the files, never from the manifest: only a package with `code: false` can be activated at runtime (ADR 0009). Bogotá and the starter have slot components, so they are code packages.
- **Licenses.** `license` covers the package. A file under another license (a font, a photo) must say so inside the package: keep the font's license text in `fonts/` and list the others in `README.md` (see `themes/bogota/README.md` in `micelio-themes`).
- **Same bytes.** Entries are sorted and the owner, time and mode are fixed, the gzip has no timestamp: packing twice on the same Node gives the same digest. A different Node or zlib may compress to other bytes; the digest of record is that of the `.tgz` you publish.

## 8. Design against the specimen

```bash
NUXT_PUBLIC_THEME=my-theme npm run dev
```

Open `http://localhost:3000/_theme`: the catalog of components, states and sections in every mode. The page exists in dev and in a build made with `MICELIO_SPECIMEN=1`; a plain production build does not have it. `npm run lint` checks template classes, primitive colors and that `themes/theme.schema.json` and `docs/themes/reference/` have not drifted from the contract (`npm run theme:schema` and `npm run theme:reference` regenerate them); it does not check your theme. On a fresh clone, if `npm run lint` fails with `Cannot find module '.nuxt/eslint.config.mjs'`, run `npx nuxt prepare` once.

## 9. What CI runs

The workflow `.github/workflows/deploy.yml` runs on pushes to `main`, on pull requests to `main` and by hand:

| Check | What it does for a theme |
| --- | --- |
| **check / Checks** | Runs `npm run lint`, which ends with `npm run theme:check` for every installed theme. A contrast or budget error fails this job; a warning does not. |
| **Any build** (`npm run build`, the e2e jobs) | Validates the contract, package files and CSS rules for every installed theme (the starter and the ones `theme:pull` installed); a failure names the theme and the problem. |
| **Performance Budgets** (theme admission, in the repository that publishes the theme) | One run per theme and site mode, built with that theme. The limits of `scripts/perf/budgets.json` are page budgets (JS, CSS, HTML and font weight, LCP, CLS, accessibility and so on) and apply to every theme. A theme that cannot meet one gets a recorded exception in the same file, `themes.<id> = { "reason": "...", "mode": "static" (optional), "limits": { ... } }`, added in the PR that adds the theme; never a looser global limit. `bogota` has one for static mode (LCP and fonts; see `docs/performance.md` and #350). Also asserts the FOUC rules above. See `docs/performance.md`. |
| **Theme Quality** (theme admission, in the repository that publishes the theme) | Visual regression and axe (WCAG 2.0, 2.1 and 2.2 A and AA) per theme, mode and viewport (1280 and 390 px) of home, blog, an article, about and `/_theme`. See `docs/theme-testing.md`. A theme is also admitted with the manual check of `docs/themes/accessibility-checklist.md`, recorded as `accessibility/<id>.json` and copied into its admission report (`docs/themes/publishing-a-theme.md`). |

`Performance Budgets` and `Theme Quality` come from the reusable admission workflow (`.github/workflows/theme-admission.yml`), which a theme repository calls for each theme it publishes and which writes its admission report: [`publishing-a-theme.md`](publishing-a-theme.md). The core's own `deploy.yml` does not run it on the starter (decided 2026-10-28, #313); it keeps `theme:check` of the starter in `lint`, a `Performance Budgets` job on every theme of `themes.lock.json` and `npm run test:landing`, which builds a page with the default theme and with the starter to check that the page does not depend on the theme.

The 25 KB gzip CSS limit and the two font families are `theme:check` static budgets, not performance metrics. The 150.8 KB font ceiling appears in both places: as the `fontKb` page limit and as the `theme:check` error threshold.

**Baselines.** A theme has no screenshots on its first run, and **a missing baseline fails the run**. Do not commit PNGs rendered locally: text rendering differs from the CI image. Push the branch, download the `theme-snapshots-<theme>` artifact of the failed run (or start the **Theme Snapshots** workflow by hand with the branch as `ref`), review the images, unzip them into `e2e/theme/__screenshots__/<theme>/` and commit. CI never commits baselines.

## 10. Checklist

- [ ] `id` equals the folder name, `contract` is the lowest minor that covers what the theme uses (`contract.used` of `theme:check -- <id> --json`; `"2.6"` with a declarative slot), `$schema` is `../theme.schema.json`
- [ ] Classes and attributes of the theme carry its id; nothing left from `bogota-*` if you copied Bogotá
- [ ] `NUXT_PUBLIC_THEME=<id> npm run dev` starts, and `/_theme` looks right in every mode
- [ ] `npm run theme:check -- <id>` shows `ok` (a font warning is acceptable when the PR explains it)
- [ ] `npm run lint` passes
- [ ] Preloaded fonts have an `@font-face` in `fonts.css` and a size-adjusted `"<Family> Fallback"`
- [ ] Slots have no `<style>`; those that need JavaScript are declared `island`
- [ ] Animations are under `prefers-reduced-motion: no-preference`
- [ ] A budget exception, if any, is in `scripts/perf/budgets.json` with its reason
- [ ] Baselines come from the CI artifact (`docs/theme-testing.md`)

## Upgrade notes

### A theme with drawings declares contract 2.6

`0.11.0` accepted a declarative slot or `mark` from a theme that declared less than 2.6. From the release that implements contract 2.6, `theme:check`, `theme:pack`, the build and the install on a server refuse it with `declares contract 2.5 but uses 2.6 (added after 2.5: …)`, which names each slot, `mark` and hook that needs it.

What to do: set `"contract": "2.6"` in `theme.json`, raise the theme's `version` and publish it. Nothing else changes, and a theme whose slots are all components has nothing to do.

### Contract 1 to 2: the core knows no category (ADR 0016)

Contract 2 ships in `feat(theme)!` (0.y, so it raises `y`). The core no longer carries the five categories of one site: a category is a `slug` and a `name` that come from the CMS, so the slot APIs are data. A theme that declares `"contract": 1` fails the build and `theme:check` with `declares contract 1, this build implements contract 2`.

What to do:

1. Set `"contract": "2.0"` in `theme.json`.
2. Stop importing what was removed (the table). Nothing in the core replaces the constants, because the list is the CMS's.
3. If you ship `slots/ThemeIllustration.vue`, type `category` as `string`, take the color from the new required `color` prop, and render nothing for a slug you have no art for (one root node or a bare comment, not whitespace or several nodes: the core hides the empty box). The bogota theme draws no invented bird for an unknown slug.
4. Keep theme messages keyed by slug (`theme.illustration.<slug>`, `theme.guide.note.<slug>`) if you want them; the core reads them with `te()` and skips a slug that has none.
5. Re-run `npm run theme:check` and look at `/_theme`: it now shows six neutral categories (two featured), so the sixth wraps to `--category-1`.

| Removed or changed | Use instead |
| --- | --- |
| `Category` enum | `string`: any slug of the CMS |
| `CATEGORIES`, `categoryOrder` | `useCategories().categories` (the CMS order), `.listed` for those with articles |
| `CATEGORY_INFO`, `CategoryInfo` (`pillar`) | `CategoryEntry.featured`; the guide numbers the featured ones |
| `isCategory(value)` | `useCategories().has(slug)` |
| `categoryColor(category)` | `categoryColor(categories, slug)`, or `useCategories().colorOf(slug)`: the pinned `color` (1 to 5) when the CMS has one, else the rank by `order` then `slug`, modulo five; `var(--ink-muted)` for an unknown slug |
| `CategoryCount` | `CategoryEntry` (adds `description`, `order`, `featured` and the optional `color`, the number 1 to 5 the editor pinned) |
| `ThemeIllustration` prop `category: Category` | `category: string` and the new required `color: string` (the same color as the category's tag; the core always passes it) |
| `PostCardProps.category`, `FieldGuideTopic.category`, `StrapiTopic.category` | `string` |

Before and after, a bird per slug (the bogota slot):

```vue
<!-- contract 1 -->
<script setup lang="ts">
import { Category } from '~/interfaces'
import { categoryColor } from '~/helpers/categories'
const props = defineProps<{ category: Category, size?: number }>()
const color = computed(() => categoryColor(props.category))
</script>
<template>
  <svg :style="{ color }">
    <path v-if="category === Category.Privacy" d="..." />
  </svg>
</template>

<!-- contract 2 -->
<script setup lang="ts">
const BIRDS = ['privacidad', 'diy']
const props = withDefaults(defineProps<{ category: string, color: string, size?: number }>(), { size: 200 })
const hasBird = computed(() => BIRDS.includes(props.category))
</script>
<template>
  <svg v-if="hasBird" :style="{ color: props.color }">
    <path v-if="category === 'privacidad'" d="..." />
  </svg>
</template>
```

The `starter` theme needed only the version bump, because it ships no illustration. The `bogota` theme keeps BogDev's birds as theme messages and art keyed by BogDev's slugs, and draws nothing for any other slug. The role descriptions of `category-1` to `category-5` say the roles are taken by rank. The hooks file moved to contract 2 with no change to a hook.

- **Category slugs are strings (0.y, contract 2 item 1).** `BlogFilters.category` and `ReadingPath.category` (slot APIs) and the `category` prop of the blog sidebar and reading path are `string`, no longer `Category`, because categories come from the CMS (ADR 0016). A slot that passes `path.category` or `filters.category` to `categoryColor`, or that indexes a `Record<Category, …>` with them, must accept a `string`.
- **The core lists the categories of the CMS (0.y, ADR 0016).** Menus, filters, the footer, the search palette, the feeds list and the home topic guide show the categories with published articles, named by the CMS and colored by their position in its list (`--category-1` to `--category-5`, repeating after the fifth, neutral `--ink-muted` for an unknown slug). The `myc-tag-<slug>` classes are gone: `.myc-tag-dot` takes its color from `--tag-color`, which the tag sets inline. A theme that styled a tag by BogDev's slug sets `--tag-color` or `.myc-tag-dot` instead. `myc.categories.*`, `myc.categoryShort.*` and `home.guide.topics.*` are removed from the core messages; the guide takes each topic's name and description from the CMS.
