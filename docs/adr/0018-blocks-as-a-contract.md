# ADR-0018: Blocks as a contract

**Status:** Accepted
**Date:** 2026-10-21
**Deciders:** Micelio maintainer
**Amended:** 2026-11-03: the presentation options vocabulary
and the ordering rule of sections 1 and 2
(bogd3v/micelio-plugin-core#48, bogd3v/micelio#803);
2026-11-12: the block catalogue plan (bogd3v/micelio#871);
2026-11-12: the instance fields `blockId` and `itemId` (bogd3v/micelio-cms#440);
2026-11-13: the options vocabulary gains `iconStyle` (bogd3v/micelio-plugin-core#198);
2026-11-19: `rich-text` leaves section 6, merged into `prose` (A5, bogd3v/micelio-cms#445);
2026-11-23: `testimonial` gains `sourceUrl`, `logo` and `rating` (A5, bogd3v/micelio-cms#451);
2026-11-24: `post-list` gains the variant `featured`, `showExcerpt` and `sort` (bogd3v/micelio-cms#444);
2026-11-30: `code` enters section 6 (A5, bogd3v/micelio-cms#448);
2026-12-02: the options vocabulary gains `iconPosition` (A1, bogd3v/micelio-cms#462);
2026-12-07: `table` enters section 6 (A5, bogd3v/micelio-cms#449);
2026-12-09: `slider` leaves section 6, merged into `gallery`, which is allowed in `article.blocks` (A5, bogd3v/micelio-cms#446);
2026-12-16: `iconStyle` is rendered through the sprite and has no hook (bogd3v/micelio#1079);
2026-12-16: `hero` gains `badge` and `background` apart from `media` (line 16 of the plan, bogd3v/micelio-cms#460);
2026-12-21: the options vocabulary gains `treatment` (A1, bogd3v/micelio-cms#455);
2026-12-22: `feature-item.icon` is a name, `feature-item` gains `link` and `badges`, `shared.badge` enters section 6 and `feature-grid` gains `numbered` (A6, bogd3v/micelio-cms#461);
2026-12-23: `plan` gains `featureItems` and `prices` (A6, bogd3v/micelio-cms#469);
2026-12-24: `media-showcase` gains `eyebrow` and `bullets` (line 23 of the plan, bogd3v/micelio-cms#463);
2026-12-28: `cta` gains `media` (line 19 of the plan, bogd3v/micelio-cms#470);
2026-12-29: `tabs` enters section 6 (A5, bogd3v/micelio-cms#465);
2026-12-30: `callout` enters section 6 (A5, bogd3v/micelio-cms#464);
2026-12-31: `shared.badge` replaces `shared.tech-item` in `about.project.badges` (A6, bogd3v/micelio-cms#472)

**Amendment (2026-11-12, bogd3v/micelio#871): the block catalogue plan.** The maintainer approved the amendments to this record that `docs/architecture/block-catalogue-plan.md` proposes, in the section "Amendments to ADR-0018 for the maintainer to approve". Each takes effect when the issue that makes it ships (the numbers are lines of the plan's issue list) and binds nothing before; this note changes no sentence of the record. The seven are:

- A1: the options vocabulary gains two names, `iconPosition` (`start`, `end`, `only`; default `start`) and `treatment` (`original`, `monochrome`; default `original`), made by lines 18 and 22.
- A2: `iconStyle`, already decided by ADR-0021, is recorded in the vocabulary, made by line 9.
- A3: the instance fields `blockId` and `itemId` join the catalogue `id`, with their migration, made by line 1.
- A4: `none`, `css` and `island` are the plan's shorthand for the `cost` field (bytes plus the island flag); the bytes stay the contract. It is a convention of the plan and no issue makes it, so this note records it.
- A5: the changes to the entries of section 6 (blocks that leave, enter or change fields), made by the issue of each block.
- A6: the changes to "Parts and fields" of section 6 (`shared.badge` replaces `shared.tech-item`; `feature-item` gains `link` and `badges`; `plan` gains `features`), made by lines 17, 41 and 42.
- A7: addressing a block by `blockId` is a decision for ADR-0019, not made here; no issue makes it.

## Context

A page is a sequence of blocks. The `page` collection of `micelio-cms` holds them in the `sections` dynamic zone, articles in `blocks`, the About page in its own `blocks`; the frontend renders them (`SectionRenderer`, `BlocksRenderer`) and themes style them ([ADR-0005](0005-theme-contract.md), section 11). The builder planned in [ADR-0017](0017-distribution-plugins-multisite-editorial.md) composes pages from the same blocks, and `@micelio/strapi-plugin-core` owns them (epic bogd3v/micelio-plugin-core#1).

Today a block is only a Strapi component (`src/components/section/*`, `src/components/shared/*`). Nothing states:

- **A stable id.** The component UID (`section.hero`) is the only name, and [ADR-0017](0017-distribution-plugins-multisite-editorial.md) moves the content types into the plugin at the cut-over.
- **What a theme may count on.** Each section has a `variant` enum that [ADR-0005](0005-theme-contract.md) section 11 (amendment #276) makes a core enum, but the set lives in at least six places: the Strapi JSON, `app/interfaces/page.ts`, `app/schemas/pages.ts`, `server/schemas/page.ts`, the `data-variant` values of `app/theme/hooks.json` and the specimen fixtures. Only the last two are tested against each other; the rest are kept equal by hand.
- **What a block costs.** The `scene` and `playground` blocks are heavy islands with a budget and a fallback (`app/islands/lib/constants.ts`, [ADR-0006](0006-site-modes.md) section 6); the rest have no declared cost, and an editor choosing between them cannot see the difference.
- **What it becomes without JavaScript.** Static and landing builds ([ADR-0006](0006-site-modes.md)) need every block to render without the Vue runtime. The slider shows its first slide, the newsletter form swaps to a static form; each block decided on its own.

A builder on top of that makes every block change a surprise for themes, for stored content and for the budgets. The [engineering standard](../engineering-standard.md) 1.4, section 6, already lists the block contract (source of truth: `contract/blocks.ts` in `micelio-plugin-core`); this record is what that row points to. Micelio is `0.y` and not stable (section 7, "Before 1.0.0"): a break needs the `!`, a `BREAKING CHANGE:` paragraph and upgrade notes, but a decision this expensive to undo gets a record (section 12).

## Decision

### 1. A block is `{ id, schema, options, cost, static }`

| Field | Meaning |
| --- | --- |
| `id` | Stable, kebab-case, unique in the catalogue (`hero`, `feature-grid`). It never changes: not at the cut-over of [ADR-0017](0017-distribution-plugins-multisite-editorial.md), not when the Strapi UID does. Stored content and themes refer to a block by this id |
| `schema` | The Strapi component that stores its content (today `section.hero`), with its nested components. Content fields only: text, media, links, relations, counts |
| `options` | A closed set of presentation values: `variant` (the section variants, the `data-variant` values of a public hook, [ADR-0005](0005-theme-contract.md) section 11), and the eight names of the vocabulary below, each a hook of the theme contract once it renders it (the ordering rule below). Each option lists its allowed values and its default; the editor picks among them, the core styles every value and a theme may restyle it |
| `cost` | The bytes the block adds to a page (gzip of its CSS and JS, and the JS of its island once used), and whether it is an island. An island names its entry in the heavy island registry and its budget in `scripts/perf/budgets.json` |
| `static` | What the block renders with no JavaScript (before hydration in dynamic mode, always in static and landing builds): a required, complete alternative, never an empty box. For a block that needs no JS it is the block itself |

A block's content and its presentation are separate. `schema` never holds a presentation field; `options` never holds content. Today `variant` sits inside the component; the catalogue declares it as an option and the plugin keeps storing it where it is until a migration moves it (section 2).

**Amendment (2026-11-12, bogd3v/micelio-cms#440): the instance fields.** The `id` above is the kind of a block, shared by every instance of it. An instance has two more fields in its `schema`, which the catalogue never renders as content: `blockId` on each block of `page.sections` and `article.blocks`, and `itemId` on each repeatable item (`feature-item`, `stat`, `testimonial`, `plan`, `faq-item`, `logo` and `slide`). Each is an opaque string, unique in its zone (a block) or in its parent block (an item), generated on the first save, never edited and never reused; Strapi reserves `id`, which is why the names differ. The renderers key by them and fall back to the position for content that has none yet. `data-myc-block` is unchanged: it still carries the catalogue `id` (ADR-0019). Content stored before the release is filled in by a boot migration of `micelio-cms`.

**Amendment (2026-11-13, bogd3v/micelio-plugin-core#198, A2 of the block catalogue plan): `iconStyle`.** The vocabulary below gains a ninth name, `iconStyle` (`outline`, `filled`; default `outline`), as [ADR-0021](0021-icons-in-the-block-contract.md) section 1 decided: it is a MINOR of the block contract (section 2), and `filled` falls back to `outline` for an icon name that has no filled drawing. It is in `contract/options.ts` of `micelio-plugin-core` and in `app/interfaces/block-options.ts` here, and no block offers it yet (the issues of lines 10, 17, 18, 33 and 41 of the plan do), nor does the builder show it to an editor until the theme contract renders it (below). The sentence and the table that follow keep their words, which this note amends.

**Amendment (2026-12-02, bogd3v/micelio-cms#462, A1 of the block catalogue plan, its part for `iconPosition`): `iconPosition`.** The vocabulary below gains a tenth name, `iconPosition` (`start`, `end`, `only`; default `start`): where the icon of a link sits beside its label. It is a MINOR of the block contract (section 2). It is a field of the part `section.link`, next to `icon`, `external` and `download`, and not an option of a block: no block exposes it, it is no hook of the theme contract, and the ordering rule below does not hold it back. With `only` the icon stands alone and the `label`, still required, is its accessible name ([ADR-0021](0021-icons-in-the-block-contract.md) section 1). The other name of A1, `treatment`, is not part of this note. The sentence and the table that follow keep their words, which this note amends.

**Amendment (2026-12-16, bogd3v/micelio#1079): `iconStyle` has no hook.** `hero`, `media-showcase`, `cta` and `pricing` offer `iconStyle`, the drawing of the icons of their links, and the core renders it through the sprite: the value chooses which symbol enters the page's sprite ([ADR-0021](0021-icons-in-the-block-contract.md) section 3) and which one each icon points at. It is not a look that CSS gives, so there is no `data-iconStyle` attribute, no core rule and nothing for a theme to select, and the theme contract does not change. It is the exception to "a value is a hook the theme contract renders" of this section and to the ordering rule below, which no longer holds it back. A hook can be added later as a minor of the theme contract. This replaces what the note of 2026-11-13 says of which blocks offer it and of what it waits for.

**Amendment (2026-12-21, bogd3v/micelio-cms#455, A1 of the block catalogue plan, its part for `treatment`): `treatment`.** The vocabulary below gains an eleventh name, `treatment` (`original`, `monochrome`; default `original`): whether the core draws the logos of a block in gray. `original` adds no rule of its own, so the theme decides how they look (a theme may already draw them gray at rest); `monochrome` draws them gray whatever the theme does. It is a MINOR of the block contract (section 2), and only `logo-cloud` offers it. The logo stays an image either way ([ADR-0021](0021-icons-in-the-block-contract.md) section 7); the core draws `monochrome` in shades of gray, with a CSS filter. Its hook, `data-treatment`, is an addition of the theme contract 2.6, the minor of the declarative slots (bogd3v/micelio#1030): the core writes and styles it, and a theme that selects it declares 2.6. With this note both names of A1 are in the vocabulary. The sentence and the table that follow keep their words, which this note amends.

The presentation options are a closed vocabulary of eight names.
Their values are stored as Strapi enumerations, and a block offers only some of the names:

| Name | Values | Default | Meaning |
| --- | --- | --- | --- |
| `layout` | `centered`, `split`, `stacked` | `centered` | How the block arranges its parts; maps to the theme's layout variants ([ADR-0005](0005-theme-contract.md)) |
| `width` | `prose`, `wide`, `full` | `prose` | How wide the block is; `full` is refused on article pages |
| `columns` | `2`, `3`, `4`, `6` | `3` | Columns of its grid, collapsing to one at phone width; `6` is only for `logo-cloud` |
| `density` | `comfortable`, `compact` | `comfortable` | Theme spacing steps, never pixels |
| `align` | `start`, `center` | `start` | Where its text sits; there is no `end`, which would mean right or left by language |
| `tone` | `default`, `raised`, `accent` | `default` | The theme surface it sits on: `surface`, `surface-raised` or `accent-soft` |
| `ratio` | `16:9`, `4:3`, `1:1`, `auto` | `16:9` | The aspect ratio of its media; `auto` reserves no space |
| `height` | `s`, `m`, `l`, `full` | `m` | How tall it is; `full` is one viewport, and an island keeps its static alternative at that height |

The vocabulary is `contract/options.ts` of `micelio-plugin-core`
(bogd3v/micelio-plugin-core#48), and `contract/blocks.ts` says which block offers which name.
The per-block lists live there and in the generated reference, not in this record.
`variant` stays a section's own option, as above.
Adding a name or a value is a MINOR of the block contract, removing or renaming one a MAJOR.

The names are the block contract's, and a value is a hook the theme contract renders:

- **The block contract may declare an option before the theme contract has it.**
  The theme contract adds each one as an optional addition with a core default
  (a minor of the theme contract, [ADR-0008](0008-theme-registry.md) decision 2).
- **The builder offers an option to editors only once the theme contract renders it**
  (bogd3v/micelio#731).
  Until then a theme has no hook for it and the builder does not show it to an editor.
- **A theme that does not style a value gets the core's look,** because the core styles every value.
  No fallback to the first value of the list is built: that reading of the Options vocabulary
  artboard is superseded (the maintainer's decision on bogd3v/micelio#731).

A block never invents an option outside the vocabulary: a new name is an amendment of this record.

### 2. Versioning

The catalogue is part of the plugin core's public interface (standard, sections 6 and 7):

| Change | Version |
| --- | --- |
| A new block, a new option (with its default) or a new value of an option | MINOR |
| A new optional field in a block's `schema` | MINOR |
| A new required field in a block's `schema` | MINOR, only with a content migration in the same release that fills it in stored content |
| A renamed, retyped or removed field, or a moved `variant`, in a block that stored content uses | MAJOR, with a content migration in the same release |
| Removing a block, an option or an option value | MAJOR |
| A higher declared `cost` | PATCH, with the reason and the numbers in `docs/performance.md` |

Content migrations are boot migrations: idempotent, self-contained and tested
([engineering standard](../engineering-standard.md), section 6).

**Amendment (2026-11-12, bogd3v/micelio-cms#440): `blockId` and `itemId` are a MINOR.** They are required fields with their migration in the same release (the third row above): `micelio-cms` (the fields and `src/migrations/block-ids.ts`, which fills every stored block and item that lacks one, never rewrites an id it finds and changes nothing on a second run), `micelio-plugin-core` (the generation on save, and the fields in the catalogue) and `micelio` (the renderers). Not a break. Addressing a block by `blockId` stays out (amendment A7).
Before 1.0.0 a MAJOR raises `y` (section 7).
An option value becomes a hook value of the theme contract when the theme contract renders it.
That is a minor of the theme contract, which may come after the block contract's (section 1);
the core styles it, so existing themes keep validating.
Removing one is a major.

### 3. Generated, checked for drift

The catalogue is TypeScript, `contract/blocks.ts` in `micelio-plugin-core`, written with zod as `modules/theme/contract.ts` is. From it the plugin generates a JSON Schema of the catalogue and a reference (one page per block: fields, options, cost, static alternative), and lint fails when either drifts, as `lint:schema` and `lint:reference` do for the theme contract here. The Strapi component JSON is checked against `schema`, the frontend's response schemas (`app/schemas/`) and the specimen fixtures against the generated JSON Schema, and the island registry and `budgets.json` against `cost`. The mock Strapi of the end-to-end suites renders every block of the catalogue (standard, section 8).

### 4. Themes may contribute blocks (theme contract 3, to be scheduled)

A theme may ship a block under the same contract: an id in its own namespace (`<theme-id>/<block>`), a schema, options from the theme contract, a declared cost and a static alternative, validated by `theme:check` and counted in the theme's budgets. It breaks the guarantee of [ADR-0005](0005-theme-contract.md) section 11 that every theme styles every section, so that content survives a theme change: a block stored by one theme has no rendering in another. That makes it a major of the theme contract (3). It is not built now: it waits for the plugin catalogue to exist, for a way to register a component in Strapi from a theme package, and for an answer to what content stored in a theme's block becomes when the site changes theme (the `static` alternative is the candidate). Its own issue schedules it; [ADR-0005](0005-theme-contract.md) section 11 is amended when that ships.

### 5. What a block may not be

- **Free positioning.** No coordinates, grid placement or overlap set by the editor.
  A block's layout comes from its variant and its options; the page's from the order of its blocks.
- **Per-element CSS.** No class names, selectors or custom properties entered in content. Presentation is the closed set of options.
- **Inline styles.** No `style` value in content, color pickers or spacing fields. Colors and space are roles of the theme ([ADR-0005](0005-theme-contract.md) section 1).
- **Raw HTML.** No block whose content is HTML. Markdown is rendered and sanitized on the server (standard, section 9), and embeds enter as a block with a declared origin.

Each would let content outlive the theme it was styled for, break the contrast matrix and the budgets that `theme:check` and CI measure, or bypass the hash-based CSP ([ADR-0004](0004-hash-based-csp.md)) and the sanitizer.

### 6. The first catalogue

The components of `micelio-cms` at `v0.4.0` under `src/components/section` and `src/components/shared` are the first catalogue. It is read only: this record changes no block, and bogd3v/micelio-plugin-core#4 writes it as `contract/blocks.ts`, with measured costs. "Part of" marks a nested component, which is part of its block's `schema` and not a block of its own; "Field" marks a component that is a field of a content type, not a block.

**Page sections** (`page.sections`):

| id | `schema` | Nested | `variant` (default first) | Island | `static` |
| --- | --- | --- | --- | --- | --- |
| `hero` | `section.hero` | `section.link` | `centered`, `split`, `full-bleed` | No | Itself |
| `feature-grid` | `section.feature-grid` | `section.feature-item` | `grid`, `list`, `bento` | No | Itself |
| `media-showcase` | `section.media-showcase` | `section.link` | `left`, `right`, `stacked` | No | Itself; a video shows its native controls |
| `stats` | `section.stats` | `section.stat` | `row`, `cards` | No | Itself |
| `logo-cloud` | `section.logo-cloud` | `section.logo` | `row`, `marquee` | No | Itself; the marquee is CSS only, stops under reduced motion and when a logo is a link |
| `testimonials` | `section.testimonials` | `section.testimonial` | `single`, `grid` | No | Itself |
| `pricing` | `section.pricing` | `section.plan`, `section.link` | `cards`, `table` | No | Itself |
| `faq` | `section.faq` | `section.faq-item` | `list`, `two-columns` | No | Itself; native `<details>` |
| `cta` | `section.cta` | `section.link` | `banner`, `card` | No | Itself |
| `post-list` | `section.post-list` | | `cards`, `list`, `featured` | No | Itself, rendered with the page |
| `newsletter` | `section.newsletter` | | `inline`, `card` | No (a hydrated form) | In static builds, the static form (`MycNewsletterStatic`); in dynamic mode the form submits only once hydrated, a gap bogd3v/micelio-plugin-core#4 records; nothing when the `newsletter` module is off |
| `rich-text` | `section.rich-text` | | | No | Itself |
| `gallery` | `section.gallery` | | `grid`, `masonry` | No | Itself |
| `scene` | `section.scene` | | `background`, `inline` | Yes, `scene` | The required poster with its alt text |

**Article and About blocks** (`article.blocks`, and the shared part of `about.blocks`; `playground` is in articles; a page draft also keeps a `shared.playground` if the CMS's `sections` zone holds one (micelio-cms 0.8.0 does not, and the draft populate does not ask for it, bogd3v/micelio#908), only so the preview can run it with `micelio:run`: the page route drops it and no page renders it, bogd3v/micelio#880):

| id | `schema` | Nested | `variant` | Island | `static` |
| --- | --- | --- | --- | --- | --- |
| `prose` | `shared.rich-text` | | | No (Mermaid diagrams inside it are the `mermaid` island) | Itself; a diagram shows its source |
| `quote` | `shared.quote` | | | No | Itself |
| `media` | `shared.media` | `shared.image-credit` | | No | Itself |
| `slider` | `shared.slider` | `shared.slide`, `shared.image-credit` | | No (hydrated controls) | The first slide, with its caption and credit |
| `playground` | `shared.playground` | | | Yes, `playground` | The highlighted code and its expected output |

~~The ids `prose` and `rich-text` keep the two Markdown blocks apart: they are different components today, and merging them is a schema change under section 2.~~ Struck by the amendment below.

**Amendment (2026-11-19, bogd3v/micelio-cms#445, A5 of the block catalogue plan, its part for this block): `rich-text` leaves, `prose` is allowed in both zones.** The catalogue has one Markdown block, `prose` (`shared.rich-text`), allowed in `page.sections` and in `article.blocks`; the entry `rich-text` (`section.rich-text`) is merged into it, and the sentence above that kept the two apart no longer holds. The change is made in four pull requests, the frontend never breaking between them: `micelio-cms` allows `shared.rich-text` in a page; the core removes the entry and validates the heading levels of `body`; `micelio` renders both components in a page with one renderer (`app/components/strapi/RichTextBlock.vue`), gives every heading of the rendered Markdown an anchor `id` (`app/helpers/markdown.ts`), and asks the CMS for both (`PAGE_POPULATE`); `micelio-cms` then migrates the stored `section.rich-text` entries and retires the component for one release (its deletion follows when no tested frontend release still names it). A page root of `prose` carries the `data-section="rich-text"` hook as before, so a theme that styles it needs no change.

**Amendment (2026-11-23, bogd3v/micelio-cms#451, A5 of the block catalogue plan, its part for `testimonial`): `sourceUrl`, `logo` and `rating`.** The part `section.testimonial` of the block `testimonials` gains three optional fields: `sourceUrl` (an `http` or `https` URL, where the quotation was said or published), `logo` (one image, the logo of the author's company) and `rating` (an integer from 1 to 5). Optional fields are a MINOR (section 2): a testimonial stored before them returns `null` for each and renders as it did. The change is made in three pull requests, the frontend never breaking between them: `micelio-cms` adds the fields (no migration), `micelio-plugin-core` adds them to the catalogue entry (a save, a clone and an import refuse a rating outside 1 to 5) and gives `testimonials` the option `columns`, and `micelio` renders them with one quotation renderer (`app/components/section/SectionQuotation.vue`): a `<blockquote cite="<sourceUrl>">`, the author and the role as text, the logo with its alt, and the rating as text (`4 of 5`). The page route keeps a `sourceUrl` that is not `http(s)` and a rating that is not a whole number from 1 to 5 out of the answer, since Strapi checks `min` and the URL format on publish only. No `Review` structured data: a testimonial is the site's own claim about itself. The `testimonials` row above keeps its words; the `quote` block takes the same renderer in the issue of line 36 of the plan, and `quote` and `testimonial` stay two blocks (decision 1 of bogd3v/micelio#871).

**Amendment (2026-11-24, bogd3v/micelio-cms#444, line 24 of the block catalogue plan): `post-list` gains `featured`, `showExcerpt` and `sort`.** The block `post-list` gains the variant `featured` (the first entry larger), `showExcerpt` (boolean, default `true`), `sort` (`newest`, `oldest`, `alphabetical`; default `newest`) and the option `columns` (`2`, `3`, `4` on the `cards` and `featured` variants). All are optional with defaults that keep today's output, so a MINOR (section 2): a list stored before them returns `null` for the two fields and renders as it did, newest first with its descriptions. `micelio-cms` adds the fields (no migration), `micelio-plugin-core` the catalogue entry and `micelio` the renderer. The route applies `sort` in the Strapi query, before it cuts at `count` (the first three posts by title, not the newest three sorted). A list with no matching article renders a sentence of the core (`sections.postListEmpty`, in `en` and `es`), not of the theme: a theme carries no strings (`modules/theme/contract.ts`), so the plan's "a sentence from the theme's strings" becomes a core string, which the plan's "Defaults" allows as the fallback of the core. The sentence shows only for the CMS's own empty answer: a list the page does not resolve (past the fourth, or the block of a reusable block) or whose Strapi call failed has no `posts` and renders nothing, as before. The `post-list` row above lists `featured`; the static alternative is unchanged (the posts are rendered with the page in every site mode).

**Amendment (2026-11-30, bogd3v/micelio-cms#448, A5 of the block catalogue plan, its part for this block): `code` enters the catalogue.** The block `code` (`shared.code`) is allowed in `page.sections`, in `article.blocks` and in the `blocks` zone of a reusable block (ADR 0022, section 1), not in the About page, and takes no `group` key. Its fields are `code` (text), `language` (an enumeration of the languages the server's highlighter registers: `bash`, `shell`, `javascript`, `typescript`, `json`, `yaml`, `xml`, `css`, `python`, `sql`, `diff`, `dockerfile`, `ini` and `markdown`, which `micelio` reads from the highlighter itself so the list cannot drift), `filename`, `highlight` (a list of line numbers from 1, which the plugin checks lies inside `code` on save) and `caption`, all optional with no default, plus `blockId`; its option is `width` (`prose`, `wide`, `full`: `full` is offered in both zones, since the block is not an article-only one). A new block is a MINOR (section 2): no migration beyond `blockId`. The change is made in three pull requests, the frontend never breaking between them: `micelio-cms` adds the component to both zones, `micelio-plugin-core` adds the entry and refuses a `highlight` line outside the code, and `micelio` renders it (`app/components/myc/MycCodeBlock.vue`, through `app/components/strapi/CodeBlock.vue` in an article and `app/components/section/SectionCode.vue` in a page) and asks the CMS for it (`PAGE_POPULATE`, `ARTICLE_POPULATE`). Island: none. The static alternative is the block itself: highlight.js runs on the server only, in every site mode (`app/helpers/highlight.ts`, called by the routes), and writes the code as lines of HTML with the five role classes of the theme (`myc-code-keyword`, `myc-code-string`, `myc-code-number`, `myc-code-function`, `myc-code-muted`; the text itself is `code-ink`), so a visitor without JavaScript reads the colors and a third-party request is never made. The copy button is the design system's: it needs the page's hydration, so a static build (no scripts) and a visitor without JavaScript have none, and it is not an island (no code of its own is loaded). The tables above keep their words.

**Amendment (2026-12-07, bogd3v/micelio-cms#449, A5 of the block catalogue plan, its part for this block): `table` enters the catalogue.** The block `table` (`shared.table`) is allowed in `page.sections`, in `article.blocks` and in the `blocks` zone of a reusable block (ADR 0022, section 1), not in the About page, and takes no `group` key. Its schema is `caption` (text), `columns` (repeatable `shared.table-column`: `label` and `align`, `start` or `center`), `rows` (repeatable `shared.table-row`: `cells`, a list of strings, one per column, which the plugin checks on save) and `headerColumn` (boolean: the first column is a header), all optional with no default, plus `blockId` and the `itemId` of each column and row; its options are `density` and `width` (`prose`, `wide`, `full`: `full` is offered in both zones, since the block is not an article-only one). Its `columns` field has the name of an option the block does not offer: a field of the block's own schema is content. A new block is a MINOR (section 2): no migration beyond `blockId` and `itemId`. The change is made in three pull requests, the frontend never breaking between them: `micelio-cms` adds the component to both zones, `micelio-plugin-core` adds the entry and refuses a row whose cells do not match the columns, and `micelio` renders it (`app/components/myc/MycTable.vue`, through `app/components/strapi/TableBlock.vue` in an article and `app/components/section/SectionTable.vue` in a page) and asks the CMS for it (`PAGE_POPULATE`, `ARTICLE_POPULATE`). Island: none. The static alternative is the block itself: a `<table>` with its `<caption>`, `scope` on its header cells and its cells as text, which scrolls inside its own box at phone width and needs no JavaScript. The tables above keep their words.

**Amendment (2026-12-09, bogd3v/micelio-cms#446, A5 of the block catalogue plan, its part for this block): `slider` leaves, merged into `gallery`, which is allowed in `article.blocks`.** The catalogue has one block of pictures, `gallery` (`section.gallery`), with the variants `grid`, `masonry` and `slider`, allowed in `page.sections` and in `article.blocks`, and in the About page's `blocks`; the entry `slider` (`shared.slider`) is merged into it, as the variant `slider`, and the "Article and About blocks" row above that names it no longer holds. Its pictures are `items`, a repeatable `shared.slide` (`file`, `caption` and `credit`, `shared.image-credit`), which replaces the bare `images` list of the old `gallery`. The change is made in four pull requests, the frontend never breaking between them: `micelio-cms` adds `items` and the zones and keeps `images` and `shared.slider`; `micelio-plugin-core` writes the entry; `micelio` renders both shapes; `micelio-cms` migrates the content and retires the old component and field for one release (deleting them is bogd3v/micelio-cms#503). The renderer is `app/components/section/SectionGallery.vue`, for a page and for an article, which draws a gallery's `items`, its `images` when it has no items and a `shared.slider` as a gallery of variant `slider`; the carousel is `SectionGallerySlider.vue` (the old `SliderBlock.vue`, unchanged in its hooks; each slide is now a link to its file, and the frame sits inside `<micelio-lightbox>`). Island: `lightbox`, a modal dialog opened from a thumbnail, loaded when the gallery is near the viewport and never before, with no animation (so it honours reduced motion); the slider's own controls stay hydrated, as in the table above. The static alternative is the block itself: every picture is a link to its file, with its caption and credit under it, and the slider without JavaScript shows its first slide with its caption and credit. A visitor without the island, with Save-Data, or with a modified click, follows the link. The tables above keep their words.

**Amendment (2026-12-16, bogd3v/micelio-cms#460, line 16 of the block catalogue plan): `hero` gains `badge` and `background`.** The block `hero` gains `badge` (the part `section.hero-badge`: `text`, and `icon`, an optional name of the icon catalogue of [ADR-0021](0021-icons-in-the-block-contract.md), drawn as decoration beside the text) and `background` (one image or video), next to `media`. `centered` and `split` read `media`; `full-bleed` reads `background`. The change is made in four pull requests, the frontend never breaking between them: `micelio-cms` adds the fields and moves nothing; `micelio-plugin-core` adds them to the catalogue entry; `micelio` renders both shapes (`app/components/section/SectionHero.vue`): a `full-bleed` hero draws `background`, and `media` when it has none (the shape stored before the fourth pull request), a badge renders only with a text, above the eyebrow and the title; then `micelio-cms` migrates the `media` of every `full-bleed` hero with no `background` to `background` on boot. That last step changes the meaning of a stored field (section 2, M1), so it is the breaking one. The `hero` row above keeps its words.

**Amendment (2026-12-22, bogd3v/micelio-cms#461, A6 of the block catalogue plan, its part for `feature-grid`): `feature-item.icon` is a name, `link`, `badges`, `shared.badge` and `numbered`.** In the part `section.feature-item`, `icon` is no longer an upload: it is an optional name of the icon catalogue of [ADR-0021](0021-icons-in-the-block-contract.md), decorative beside the title, and the part gains `link` (a `section.link`, drawn around the title) and `badges`, a repeatable `shared.badge`. `shared.badge` joins "Parts and fields" below as a part of `feature-grid`: `label`, `icon` (a name) or `customIcon` (one image, a brand's own mark: ADR-0021 section 7), never both, and `url`, which makes the badge a link. `shared.tech-item` stays until its own line of the plan (42) retires it. The variants of `feature-grid` gain `numbered`, a list whose items are numbered by a CSS counter; it is a value of `variant`, not a name of the options vocabulary (A1), and the block offers `iconStyle`, as every block with an icon field does. The retyped `icon` is a MAJOR (section 2, M1); the rest is a MINOR. The change is made in four pull requests, the frontend never breaking between them: `micelio-cms` adds `link` and `badges` and keeps the upload; `micelio-plugin-core` writes the entry; `micelio` stops asking for the upload and renders the new parts (`app/components/section/SectionFeatureGrid.vue`), so an uploaded icon stops rendering there; `micelio-cms` then retypes `icon`, adds `numbered` and drops the uploads with a report in its boot log.

**Amendment (2026-12-23, bogd3v/micelio-cms#469, A6 of the block catalogue plan, its part for `plan`): `plan` gains `featureItems` and `prices`.** The part `section.plan` gains two repeatable parts of `pricing`: `featureItems` (`section.plan-feature`: `text`, `included`, `true` by default, and `icon`, an optional name of the icon catalogue of [ADR-0021](0021-icons-in-the-block-contract.md)) and `prices` (`section.plan-price`: `period`, one of `month`, `year` and `once`, and `amount`, a string shown as written). `featureItems` is the `features` of the plan's text, renamed by the maintainer's decision of 2026-12-01: the old `features` is a text, and one frontend cannot ask Strapi for two shapes under one name. The part also gains `currency` (an ISO 4217 code, optional, with no default), `priceNote` and `highlightLabel`. They replace `features`, `price` and `period`, which is a MAJOR (section 2, M1). The change is made in four pull requests, the frontend never breaking between them: `micelio-cms` adds the fields and keeps the old ones; `micelio-plugin-core` writes the entry; `micelio` renders both shapes (`app/components/section/SectionPricing.vue`), the old one when the list that replaces it is empty; `micelio-cms` then migrates the content and retires the old fields. Island: `pricing-toggle`, which shows the monthly or the yearly price of the plans that have both, loaded when the plans are near the viewport. The static alternative is the block itself: the page always holds every price, labelled by its period. No `Offer` structured data is written.

**Amendment (2026-12-24, bogd3v/micelio-cms#463, line 23 of the block catalogue plan): `media-showcase` gains `eyebrow` and `bullets`.** The block gains `eyebrow`, a short label above the title, and `bullets`, a repeatable part `section.media-bullet`: `text`, and `icon`, an optional name of the icon catalogue of [ADR-0021](0021-icons-in-the-block-contract.md), decorative beside the text. Both are optional, so it is a MINOR (section 2) and stored content does not change. The block takes no anchor. `section.media-bullet` joins "Parts and fields" below as a part of `media-showcase`.

**Amendment (2026-12-28, bogd3v/micelio-cms#470, line 19 of the block catalogue plan): `cta` gains `media`.** The block gains `media`, one optional image, an illustration with the alternative text of the media library. It is optional, so it is a MINOR (section 2) and stored content does not change. The static alternative is still the block itself: the text, the image and up to two links.

**Amendment (2026-12-29, bogd3v/micelio-cms#465, A5 of the block catalogue plan, its part for this block): `tabs` enters the catalogue.** The block `tabs` (`shared.tabs`) is allowed in `page.sections` and in `article.blocks`, not in the About page, and takes no `group` key. The `blocks` zone of a reusable block (ADR 0022, section 1) is filled by the plugin from its catalogue, so it allows the block once `micelio-cms` runs a `micelio-plugin-core` after 0.7.0; until then `micelio` does not ask for it there (`REUSABLE_BLOCK_FRAGMENTS`), since the CMS answers `400` to a populate that names a component the zone lacks. Its schema is `variant` (`tabs`, `pills`; required, default `tabs`) and `items` (at least one `shared.tab`: `label` and `body`, Markdown, both required, and `icon`, an optional name of the icon catalogue of [ADR-0021](0021-icons-in-the-block-contract.md)), plus `blockId` and the `itemId` of each tab; its option is `iconStyle`. The plugin refuses a save with a heading in the `body` of a tab, since the label of a tab renders as a heading. A new block is a MINOR (section 2): no migration. The change is made in three pull requests, the frontend never breaking between them: `micelio-cms` adds the components to both zones, `micelio-plugin-core` adds the entry, and `micelio` renders it (`app/components/myc/MycTabs.vue`, through `app/components/strapi/TabsBlock.vue` in an article and `app/components/section/SectionTabs.vue` in a page). Island: `tabs` (kind `data`), which builds the row of tabs, with the keys of the ARIA tabs pattern and no animation, when the block is near the viewport. The static alternative is `items`: the server writes every panel, in order, under its label as a heading, which is what a visitor without JavaScript, with Save-Data or on paper reads. `shared.tab` joins "Parts and fields" below as a part of `tabs`. The tables above keep their words.

**Amendment (2026-12-30, bogd3v/micelio-cms#464, A5 of the block catalogue plan, its part for this block): `callout` enters the catalogue.** The block `callout` (`shared.callout`) is a note, a tip or a warning that stands out from the text. It is allowed in `page.sections` and in `article.blocks`, not in the About page, and takes no `group` key; a reusable block takes it on the same terms as `tabs`, above. Its schema is `kind` (`note`, `tip`, `warning`, `danger`; required, default `note`), which is its variant stored under that name, `body` (Markdown, required), `title` and `icon` (an optional name of the icon catalogue of [ADR-0021](0021-icons-in-the-block-contract.md)), plus `blockId`; its options are `iconStyle`, which `micelio-cms` stores, and `width`, which it does not store yet. While `icon` is empty the core draws the icon of the kind: `info-circle`, `bulb`, `alert-triangle` and `alert-octagon`. The kind is always written as text, so the meaning rests neither on color nor on the icon; a `danger` has `role="alert"` and the other kinds `role="note"`. The plugin refuses a save with a heading in `body`, since a callout opens no section of the page. A new block is a MINOR (section 2): no migration. The change is made in three pull requests, as that of `tabs`; `micelio` renders the block with `app/components/strapi/CalloutBlock.vue`, over `app/components/myc/MycCallout.vue`, in an article and, inside `app/components/section/SectionCallout.vue`, in a page. Island: none. The static alternative is the block itself. The tables above keep their words.

**Amendment (2026-12-31, bogd3v/micelio-cms#472, A6 of the block catalogue plan, its part for `badge`): `shared.badge` replaces `shared.tech-item`.** The technologies of an About project are `about.project.badges`, a repeatable `shared.badge` (the amendment of 2026-12-22, above), and no longer `stack`, a repeatable `shared.tech-item` that held only a `name`. `badges` is the plan's `stack`, renamed by the maintainer's decision of 2026-12-01: `stack` would change its component, and one frontend cannot ask Strapi for two shapes under one name. A replaced field is a MAJOR (section 2, M1). The change is made in three pull requests, the frontend never breaking between them: `micelio-cms` adds `badges` next to `stack`; `micelio` renders both shapes (`app/components/strapi/ProjectCard.vue`), the names of `stack` as labels when `badges` is empty; `micelio-cms` then migrates each name to the `label` of a badge and retires `stack` and `shared.tech-item`, which stay in its schema for one release. A badge is drawn by the same component in a feature and in a project (`app/components/section/SectionBadge.vue`). The static alternative is the label, which is always text. Until the third pull request ships, the `shared.tech-item` row below describes what the CMS still stores; `shared.badge` is a part of `feature-grid` and a field of `about.project`.

**Parts and fields** (not blocks):

| Component | Kind | Where |
| --- | --- | --- |
| `section.link` | Part of | `hero`, `media-showcase`, `cta`, `pricing` (through `section.plan`) |
| `section.hero-badge` | Part of | `hero` |
| `section.media-bullet` | Part of | `media-showcase` |
| `section.feature-item` | Part of | `feature-grid` |
| `section.faq-item` | Part of | `faq` |
| `section.logo` | Part of | `logo-cloud` |
| `section.plan` | Part of | `pricing` |
| `section.stat` | Part of | `stats` |
| `section.testimonial` | Part of | `testimonials` |
| `shared.tab` | Part of | `tabs` |
| `shared.slide` | Part of | `slider` |
| `shared.image-credit` | Part of, and Field | `media`, `slide`; `article.coverCredit` |
| `shared.reference` | Field | `article.references` |
| `shared.seo` | Field | `article`, `page`, `about`, `global` |
| `shared.meta-social` | Part of | `shared.seo` |
| `shared.tech-item` | Field | `about.project` |

The `about.*` components (`profile`, `statement`, `topics`, `projects`, `principles`, `open-source`, `contact`) and their parts are blocks of one site's About page, not of the core (standard, principle 2); they stay out of the catalogue and are decided with the cut-over.

## Options considered

- **Keep blocks as plain Strapi components.** No new surface, and every change stays a surprise for themes, stored content and budgets; the builder could not tell an editor what a block costs. Rejected.
- **The catalogue in Strapi's component JSON, with custom keys.** One file per block, but no types for the frontend and themes, no zod validation, and the JSON is Strapi's format, which the plugin SDK may rewrite. Rejected: the JSON is checked against the catalogue instead.
- **Presentation as free fields (classes, colors, spacing) in each block.** The flexibility of a page builder, and content that only one theme renders well, a contrast matrix that cannot be checked and CSS outside the CSP's reach. Rejected (section 5).
- **Options per block, outside the theme contract.**
  Each block could grow its own `tone` or `size`;
  every theme would have to discover and style each one.
  Rejected: options come from one vocabulary,
  and each value becomes a hook the core styles and `theme:check` validates.
- **Themes contribute blocks now.** Wanted, and blocked on the catalogue, the registration path and the theme-change question. Deferred to theme contract 3 (section 4).
- **Declare cost only for islands.** Simpler, but the non-island blocks carry CSS and, for a few, hydrated JS that editors and budgets should see. Rejected: every block declares it; for most it is small and measured once.

## Trade-offs

- One more contract to version, and a generator and two drift checks to keep, in a repository that does not exist yet (bogd3v/micelio-plugin-core#2).
- The closed set of options limits what an editor can do on purpose. A design the options cannot express becomes a new variant or a new block by pull request, as [ADR-0005](0005-theme-contract.md) amendment #276 already requires for variants.
- The vocabulary is declared before the theme contract renders it.
  Rendering it costs a minor of the theme contract and core CSS for every value
  before the builder offers it (bogd3v/micelio#731);
  a theme restyles a value only if it chooses to.
- Declared costs drift from real ones unless measured; the per-block measurement is new work in `scripts/perf/`.
- Until the cut-over the catalogue describes components that `micelio-cms` owns, so a change to a block touches two repositories (standard, section 6: CMS first).

## Consequences

- bogd3v/micelio-plugin-core#4 writes `contract/blocks.ts` from section 6, generates the JSON Schema and the reference, and adds the drift lint. Its entries are the blocks of section 6; parts and fields enter as the `schema` of their block, not as entries of their own, and `cost` is measured as section 1 defines it. It copies no content type from `micelio-cms` (epic bogd3v/micelio-plugin-core#1).
- The frontend's block interfaces, response schemas and specimen fixtures are checked against the generated JSON Schema once it is published; nothing in `app/` changes before then.
- Rendering the vocabulary is a theme contract minor with its own issue (bogd3v/micelio#731)
  and a section in `docs/themes/contract-changelog.md`.
- Theme-contributed blocks (theme contract 3) get their own issue and amend [ADR-0005](0005-theme-contract.md) section 11 when they ship.
- The visual editing protocol (ADR-0019, bogd3v/micelio#651) addresses blocks by the `id` of section 1.
