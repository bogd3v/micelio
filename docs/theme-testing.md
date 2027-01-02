# Theme visual regression and axe

`npm run test:theme` (`playwright.theme.config.ts`, specs in `e2e/theme/`) checks the **active theme** (`NUXT_PUBLIC_THEME`, default `bogota`, which `npm run theme:pull` installs from the lock; `starter` is in the repository) against a production build with the specimen page (`MICELIO_SPECIMEN=1`) and the mock Strapi. There is one Playwright project per mode of the theme's `theme.json` and per viewport (1280 and 390 px), named `<mode>-<viewport>`; each project stores the mode in `localStorage` (`micelio-theme`) before the first load.

- `visual.spec.ts`: home, blog, an article, about (full page) and each `.myc-specimen-group[data-section]` group of `/_theme` (the page sections of #244 are one group per section, `page-<kind>`, with every variant) (one image per group; the `regions` group also holds the variants of every region the theme does not use, which only the specimen build registers). Dates (`time`) and the footer year are masked; images from outside the server are replaced by a fixed pixel; animations and motion are off; the run waits for fonts and the Mermaid diagrams. `maxDiffPixelRatio` is 0.001: text renders identically in the same Docker image, the margin only absorbs sub-pixel noise between CPUs. No retries: a screenshot that needs one is a bug.
- `a11y.spec.ts`: axe (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa`, which adds `target-size`) on the same pages, modes and viewports. Violations fail; nothing is excluded. Axe finds only part of the problems, so admission also needs the manual check of [`docs/themes/accessibility-checklist.md`](themes/accessibility-checklist.md), which says when it is repeated and where its result is recorded.
- `notice-room.spec.ts`: with the privacy notice shown (first visit), scrolled to the end at 800 and 1280 px, no text, link or control of any `footer` sits under the notice, because `body` and `html` reserve `--myc-notice-h` (set only while the notice shows) at every width; dismissed, `body` `padding-bottom` and `html` `scroll-padding-bottom` are `0px` on desktop. Home, blog, an article and about, every mode, desktop projects only (the phone layout is in `e2e/mobile-nav.spec.ts`).
- `focus-order.spec.ts`: Tab through home, the specimen and About with the page scrolled (so the Back to top button shows) and the privacy notice shown, and read the order as a page is read: rows from the top and, inside a row, from the left. A stop below the previous one starts a new row band; a stop above it passes only if it starts to the right and overlaps the band, or sits in a block beside the previous stop's (`arePeers` in `e2e/fixtures/focus.ts`: blocks under the same ancestor that share rows of the page, such as the footer's link columns, the cards of a row, the fediverse guide beside its form or the subscribe form beside its code sample, or the items of a CSS multi-column container such as the FAQ). **The limit:** side by side blocks are read as independent columns, one after the other, so the spec cannot say which of two such columns should come first; it does catch a stop that jumps up out of its row to a block that is not beside it. The skip links and the sticky header come first and the fixed layers (the Back to top button, the privacy notice, the tab bar) last. Desktop and mobile projects (WCAG 2.4.3).
  - On About at 1280 px, the open-source block (`.myc-open-source-main` beside `.myc-open-source-guide`) is two side-by-side columns read one after the other: the code block takes focus before the guide list's links, an order accepted under option A, not a defect (#957).
  - On About at 1280 px, the contact block (`.myc-contact-intro` beside `.myc-contact-list`) is two side-by-side columns read one after the other: its extra link takes focus before the first row of the list, an order accepted under option A, not a defect (#957).
- `focus-not-obscured.spec.ts`: no stop of the page is hidden under the fixed layers (the tab bar on mobile, the privacy notice) and none under the Back to top button, notice shown and dismissed. Besides where the scroll leaves each stop, it scrolls each stop in the button's columns under the button and checks again, because a stop already in view takes focus without the browser moving it (WCAG 2.4.11). The button folds away (`scale: 0`) while the keyboard focus is on anything else (`layout/back-to-top.css`), so it never covers the focused element; it stays in the tab order.
- `support-card.spec.ts`: the support card of an article, at 768, 1024, 1100 and 1280 px in the suite's article and at 1280 px in every card of `/_theme`: no line of its text meets the button, the text is at least 150 px wide and nothing passes the edge of the card. At 1280 px an article that is not `centered` keeps the drawing, the text and the button in one row. Desktop projects only; it takes no screenshot.
- `card.spec.ts`: the social card the server draws for a draft (`/api/preview/<type>/<id>/card`,
  [`api.md`](api.md), "Social card of a draft"), compared with one baseline per theme, `card.png` in
  the first mode's `desktop` folder, since the card has no viewport and shows only the theme's
  default mode.
  The site runs with the preview on (`previewCards` in `e2e/servers.ts`, an admin origin nothing
  serves) and the spec sets the grant cookie itself.
  It needs no browser, only the build and the mock Strapi; the PNG is drawn by libvips from the
  theme's own font file, and `toMatchSnapshot` allows 0.1% of the pixels, as the screenshots do.
  A theme that declares no font file cannot draw a card: the spec then expects the `500`
  (`internalError`) and takes no baseline.
  The render step of admission and `theme-snapshots.yml` run it next to `visual.spec.ts`, so the
  baselines of a theme come from the same artifact.

`a11y.spec.ts` also asserts that every id of `/_theme` is unique, and that the `href="#…"` of each `use` and each `url(#…)` of an SVG attribute names the id of an element of the page. The variants the theme does not use repeat the ids of the active ones (`latest-title`, `references`, heading ids), so `SpecimenRegions.vue` renames them in the browser (`-copy<N>`, plus `for`, `form`, `headers`, `aria-labelledby`, `aria-describedby`, `aria-controls`, `aria-owns`, `aria-activedescendant`, `aria-details`, `aria-errormessage`, the `href="#…"` of an `a` or a `use`, and `url(#…)`, bare or in double quotes, in any attribute of an SVG element, `style` included, all inside the same frame; a reference to an id outside the frame, such as the sprite of the icons, keeps its target). It runs after hydration, so the server HTML still has the duplicates, and a subtree that remounts later gets its original ids back; production pages are unaffected.

The specimen shows a whole region inside each `.myc-specimen-frame`, so its copies bring their own `h1` and their search and menu buttons. `modules/theme/specimen/page.vue` adjusts them when it mounts (client side, like the id renames; the server HTML keeps them): an `h1` inside a frame gets `aria-level="4"`, so the specimen has one level-1 heading, and the buttons with `aria-haspopup="dialog"` get `inert`, since a copy has nothing to open. `core-a11y.spec.ts` asserts both, besides the axe run of the Spanish article (its citation and back links are named by their visible text), the focus indicator of the `log` and `row` post-list variants, and that of the gallery's slider. An indicator is the pixels that change by 3:1 or more when the keyboard focuses a stop: around the row of a post list, and, on the slider, on the picture, the previous arrow and the second dot, with the picture painted white, black and middle gray. The post lists and the slider are each checked twice, with normal colors and with forced colors. So is the text field of the search palette, opened with Ctrl+K on the blog: with the caret hidden, the pixels that change with its focus must cover at least one long side of the field at a width of 2 px. It also asserts, with both, that each skip link of the home page shows its whole ring when focused: compared with the same link without its ring, at least 0.9 of each of its four sides changes by 3:1 or more. So are these controls joined to another, in every mode: the language switch (the segment beside the selected one, on `/` and `/es`, and the selected one), the theme switch of a theme with two modes or more, and the fields of the newsletter and of the fediverse block. Each of its four sides, without the length a rounded corner takes at each end (a side with no straight part left is read at its middle), must change by 3:1 or more along at least 0.9, compared with the same focused control without its outline. The Back to top button is checked twice as well: over each of five flat colors put under it, each of its four sides must change by 3:1 or more along at least 0.6 of its length, and by 2 px or more along at least 0.5; in forced colors, over the page's own color, its ring must have the system's `Highlight` and the same 0.6.

In forced colors, `core-a11y.spec.ts` also reads the selected controls of the blog (the view switch, where the theme's `postList` has one, the current category chip, and the theme and language switches, which at 390 px are in the menu sheet). On a capture of each, its fill stands 3:1 from the page, the fill is the most common color behind each of its texts (a text backplate would be), some pixel of each text reaches 4.5:1 against it, and its underline, shadows, border, count and category dot take no color but the label's or the fill's. At 390 px, the current tab of the bottom bar is the only one with its top border, and the labels of all the tabs stay on one line.

The slider of the gallery group (`page-gallery`) shows its arrows and its counter at rest (`modules/theme/specimen/specimen.css`). On a site they appear while the pointer is over the slider and at rest on a touch screen (`(hover: none)`); with the keyboard, each arrow appears on its own focus and the counter while focus is within the slider; the specimen shows every part of a component, so a theme sees them and the checks read them. Each gallery has three pictures: in the grid and the masonry each is a Tab stop; in the slider only the picture on show is, and each other picture adds a press through its dot. The helper of `focus-order.spec.ts` (`tabStops` in `e2e/fixtures/focus.ts`) fails a page whose focus has not left it after 400 presses, so a theme passes with at most 399 stops on a page. The specimen itself may have 300 on desktop (`SPECIMEN_MAX_STOPS` in `e2e/fixtures/focus.ts`): `e2e/theme-specimen-tab-stops.spec.ts`, in `npm run test:e2e:main`, counts them with the theme of that build and fails a pull request whose sections pass it, which leaves a published theme about 100 stops of room.

`core-a11y.spec.ts` also checks that the slider's dots show in forced colors: on the same three pictures, the pixels that change by 3:1 or more between a capture of each dot with the dots and one without them cover at least the length of its long side. The progress line of the current dot, which reduced motion keeps at 0, is set to 60% by the test: the pixels that change by 3:1 or more then cover at least that length.

In forced colors, `core-a11y.spec.ts` also checks the two marks of the current item that colors alone would lose: the current page of the header (on `/blog` and in the other header layout of `/_theme`; desktop only) and the active result of the search palette (on `/blog`, after one press of the down arrow). Each is captured with and without its state (`aria-current`, or `myc-result-active`), and the pixels that change by 3:1 or more must be at least 1.5 times the width of the header link and twice the width of the result. The other results must have the panel's background as the color of their left border, so they draw no line.

## Motion projects (`e2e/theme/motion/`)

Besides the screenshot projects, `playwright.theme.config.ts` has three projects per mode of the theme (desktop, no screenshots, so no baselines), made for ADR 0005, section 10:

- `<mode>-reduced`: `reducedMotion: 'reduce'` with every native API on. Each page (home, blog, article, about, the `/showcase` and `/es/muestra` section pages, the specimen) must have an empty `document.getAnimations()` after load and after scrolling top to bottom, and it stays empty while the theme switch, the search palette, the menu sheet (390 px) and the account menu open and close.
- `<mode>-apis-off-chromium` and `<mode>-apis-off-firefox`: motion allowed, with scroll and view timelines, view transitions, anchor positioning and `@starting-style` gone. Every page must show its content complete (no element at `opacity: 0`, no `.myc-reveal` or `.myc-guide-card` with a transform or animation left, no horizontal overflow, one `h1` except on the specimen), with no console or page errors. The theme switch, the palette, the sheet and the account menu work with the keyboard; the account menu panel is `position: fixed` below its toggle, inside the viewport.

**What is really disabled.** Chromium has no flag for a stable feature (`--disable-blink-features` and `--disable-features` with `ScrollTimeline`, `ViewTransition`, `CSSAnchorPositioning` or `HTMLPopoverAttribute` change nothing in Chromium 153), so `e2e/theme/motion/support.ts` makes the page see a browser without them: the CSS property and at-rule names are renamed in stylesheets, `<style>` blocks and `style` attributes (`@supports` becomes false and the declarations are dropped), `document.startViewTransition`, `ScrollTimeline` and `ViewTimeline` are deleted and `CSS.supports` answers false for them. Firefox adds the real absence: it has no scroll-driven animations (`layout.css.scroll-driven-animations.enabled`, off) and `dom.viewTransitions.enabled` is set to false. Anchor positioning and the Popover API cannot be switched off in any engine, so the popover's behaviour without them is not covered (the panel's fixed-position fallback is, through the renamed CSS).

When cross-document view transitions (`@view-transition`, #398) land, the renaming already drops that at-rule; add an assertion there if a transition name becomes a requirement.

```bash
THEME_APP_PORT=5851 THEME_MOCK_PORT=4851 E2E_BUILD=1 npx playwright test -c playwright.theme.config.ts e2e/theme/motion   # needs a MICELIO_SPECIMEN=1 build; Firefox installed
```

`THEME_APP_PORT` and `THEME_MOCK_PORT` (defaults 3211 and 4311) are for running beside other servers. The screenshot projects skip `motion/`, and the motion projects skip the other specs.

The console check ignores failed image loads and the CSP report of the `onerror="this.setAttribute('data-error', 1)"` handler of images (the CSP forbids inline handlers, so the fallback attribute is never set when an image fails). That is not a motion matter; it is a finding for the images component.

Baselines are committed in `e2e/theme/__screenshots__/<theme>/<mode>/<viewport>/`. They are rendered in the Playwright image of the CI (`mcr.microsoft.com/playwright:v<version>-noble`, the version of `@playwright/test` in `package-lock.json`, pinned by digest once per run by `scripts/ci/playwright-image.sh`); images made on another OS differ in text rendering, so **do not commit locally rendered PNGs**. A missing baseline fails the run (also in CI).

## Create or update the baselines

The core runs these specs in no pipeline of its own: the theme repository admits each theme it publishes with `theme-admission.yml` (`micelio-themes` for the official ones, [publishing-a-theme.md](themes/publishing-a-theme.md)), and the baselines of a theme live there, in `<theme-dir>/__screenshots__` or the folder its workflow names. The core keeps only the starter's, in `e2e/theme/__screenshots__/starter/`, for a local run of the starter.

1. In a theme repository, push the branch. If the admission's quality check fails (new theme, missing or changed baselines), download the artifact `theme-snapshots-<theme>` of that run. It holds the images as rendered by the run; the failing diffs are in `theme-report-<theme>`.
2. Or start **Theme Snapshots** by hand (the `theme-snapshots.yml` workflow, `workflow_dispatch`, input `ref`) on a branch of the core to render the baselines of the themes installed there; a theme repository calls the same workflow ([publishing-a-theme.md](themes/publishing-a-theme.md), section 6).
3. Review the images, unzip them into the theme's baseline folder and commit. CI never commits baselines.

The `<mode>-reduced` motion projects keep a Playwright trace (`trace.zip`, without screenshots) of a failing test in `theme-report-<theme>`, under `test-results-theme/`. The suite has no retries on purpose, so a test that hangs leaves nothing else to diagnose it from; open the trace with `npx playwright show-trace <trace.zip>`. Passing tests keep none.

## Why the captures wait as they do

`specimen groups` captures sections of an 18,000 px page, and on a slow CPU (a shared CI runner) two consecutive captures of the same section used to differ in the home hero's photo, which was painted in one and not in the other (`Failed to take two consecutive stable screenshots`). Three things keep them stable (#463):

- `openPage` waits for `image.decode()` of every image, not only `image.complete`, which is true before an image with `decoding="async"` is decoded.
- `openPage` waits for the page to finish hydrating (`window.__micelioHydrated`, `app/plugins/hydrated.client.ts`): network idle comes earlier on a slow CPU, and a capture between hydration and the node replacement finds its element detached.
- The Chromium projects start with `--disable-checker-imaging`: while it rasterizes a capture that tall, Chromium defers the decode of large images ("checker imaging") and the capture can catch the frame before the photo is back. It does not change what is painted: the committed baselines still match.

To reproduce a flake like this, run the Playwright image of the CI with `--cpus=4` and slow the page down with `Emulation.setCPUThrottlingRate` (CDP) at 8 to 16 times: the unfixed capture failed in 12 of 12 repetitions at 12 times.

## In theme admission

The reusable workflow `.github/workflows/theme-admission.yml` runs the same specs for a theme from its own repository ([`docs/themes/publishing-a-theme.md`](themes/publishing-a-theme.md)). Three variables of `playwright.theme.config.ts` serve it, and work locally too:

- `THEME_SNAPSHOT_DIR`: the folder of the theme's baselines (`<mode>/<viewport>/<name>.png` inside it); default `e2e/theme/__screenshots__/<theme>`.
- `THEME_SKIP_VISUAL=1`: every spec except `visual.spec.ts` and `card.spec.ts`,
  which compare with baselines, for a run without them.
- `THEME_CARD_BASELINE=optional`: `card.spec.ts` compares with `card.png` only when the baseline
  exists, and still checks the status, the type and the size.
  Only the compat run of a core release sets it (`card-baseline-required: false`),
  because a published theme version was built before the card existed.
  A theme that has the baseline is compared, and admission of a new version still requires it.
- `THEME_REPORT_JSON`: also write Playwright's JSON report to this file; the admission report reads it. A `--reporter` on the command line replaces the configured reporters, this one included.

A data-only theme runs on a build it was not made with: the core is built with `MICELIO_SPECIMEN=1` and `test/fixtures/themes/minimal`, the theme is installed into its store (`npm run theme:admit -- install`), and the server picks it with `NUXT_PUBLIC_THEME` at runtime.

## Locally

```bash
MICELIO_SPECIMEN=1 NUXT_PUBLIC_THEME=starter npm run build
E2E_BUILD=1 npx playwright test -c playwright.theme.config.ts e2e/theme/a11y.spec.ts   # OS independent
```

Run `visual.spec.ts` locally only to check that it works (`npm run test:theme:update` writes into the repo: discard the images). The same specs run with another theme through `NUXT_PUBLIC_THEME` and the build of that theme.
