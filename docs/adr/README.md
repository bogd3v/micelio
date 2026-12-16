# Architecture Decision Records

Decisions that shape the frontend and are expensive to undo. Each record says what was decided, why, what else was on the table and what it costs. Records are never rewritten: a decision that changes gets a new record that supersedes the old one.

| # | Decision | Status | Date |
| --- | --- | --- | --- |
| [0001](0001-isr-without-cdn.md) | Cache pages with Nitro ISR, without a CDN | Accepted | 2026-09-02 |
| [0002](0002-first-party-umami-proxy.md) | Serve Umami analytics first-party through a Nitro proxy | Accepted | 2026-09-30 |
| [0003](0003-session-in-httponly-cookie.md) | Keep the Strapi JWT in an httpOnly cookie behind a server-side BFF | Accepted | 2026-09-30 |
| [0004](0004-hash-based-csp.md) | Build the Content Security Policy from hashes of the rendered HTML | Accepted | 2026-10-02 |
| [0005](0005-theme-contract.md) | Theme contract v1: plain CSS, semantic roles, layout variants, public hooks, theme-declared modes and bounded overrides | Accepted | 2026-10-03 |
| [0006](0006-site-modes.md) | Site modes (dynamic, static, landing), pages without the Vue runtime and heavy islands | Accepted | 2026-10-04 |
| [0007](0007-license.md) | License under AGPL-3.0-only, with a theme exception, third-party material outside it, and DCO | Accepted | 2026-10-06 |
| [0008](0008-theme-registry.md) | Theme registry: versioned theme packages outside the core, pinned by a lockfile, admitted by the theme checks | Accepted | 2026-10-07 |
| [0009](0009-theme-delivery-at-runtime.md) | Theme delivery at runtime: a theme store keyed by digest, served under `/_t/<digest>/`, data-only themes activated from Strapi without a rebuild, code themes only on an image built with them | Accepted | 2026-10-19 |
| [0010](0010-semantic-versioning.md) | Semantic versioning and one release line for `micelio` and `micelio-cms`, with `latest` as the newest stable release and `edge` as `main` | Accepted | 2026-10-09 |
| [0011](0011-refuse-plain-http-upstreams.md) | Refuse plain http towards the CMS and Umami outside a private network | Accepted | 2026-10-14 |
| [0012](0012-static-cms-credentials.md) | Accept static credentials towards the CMS, with a rotation policy | Accepted | 2026-10-14 |
| [0013](0013-cms-hardening-operator-changes.md) | Record the operator-facing changes of the CMS hardening | Accepted | 2026-10-14 |
| [0014](0014-cms-hardening-second-batch.md) | Record the second batch of operator-facing CMS changes | Accepted | 2026-10-14 |
| [0015](0015-problem-details.md) | Errors as RFC 9457 problem details | Accepted | 2026-10-15 |
| [0016](0016-categories-from-the-cms.md) | Categories come from the CMS: data instead of constants, a stable optional color, `featured`, and theme contract 2 | Accepted | 2026-10-18 |
| [0017](0017-distribution-plugins-multisite-editorial.md) | Micelio as Strapi plugins with `micelio-cms` as the reference distribution, several sites per CMS, and an editorial workflow of its own | Accepted | 2026-10-20 |
| [0018](0018-blocks-as-a-contract.md) | Blocks as a contract: `{ id, schema, options, cost, static }`, a closed vocabulary of options, a generated catalogue checked for drift, and no free positioning, per-element CSS, inline styles or raw HTML | Accepted | 2026-10-21 |
| [0019](0019-visual-editing-protocol.md) | Visual editing: the frontend is the only renderer, its draft route in an admin iframe behind a single-use token exchanged for a short-lived grant, versioned `postMessage` envelopes, blocks addressed by `blockId` with the position as fallback, and `frame-ancestors` relaxed only for a granted preview | Accepted | 2026-10-23 |
| [0020](0020-strapi-contingency.md) | Stay on Strapi, keep the way out priced and open, and act on three named triggers: a licence change of the community edition, six months without a release, an acquisition that changes the terms | Proposed | 2026-11-09 |
| [0021](0021-icons-in-the-block-contract.md) | Icons as part of the block contract: a field stores a Tabler name, the core ships every glyph and a theme may redraw any name but add none, one inline sprite per page, and a custom field in the admin | Accepted | 2026-11-11 |
| [0022](0022-page-composition.md) | Page composition: reusable blocks as a site-scoped type referenced by a `reusable` block, and groups as a `group` key on each block with the sequence kept flat | Accepted | 2026-11-11 |
| [0023](0023-assistant.md) | An assistant that writes contract content through an external model: catalogue blocks and options only, a sibling plugin off by default, one OpenAI-compatible adapter configured on the server, what leaves the node stated, nothing trusted either way, and a spending cap of zero by default | Proposed | 2026-11-13 |
| [0024](0024-site-navigation.md) | Site navigation as content of the site: one JSON document on `site` shaped by the contract, four targets resolved by the server, the default as today, `site.tagline`, theme contract 2.3 hooks for a `<details>` submenu, checks and limits at save | Proposed | 2026-11-13 |
| [0025](0025-translation-credits.md) | Credit the translators of an article by their fediverse actors: a localised component of actor URLs on the article, FEP-22cd `translations` from a pinned revision, syntax checks with no outbound request, public credits and no `sourceUpdated` yet | Proposed | 2026-11-18 |

## Writing a new record

Copy [`docs/adr-template.md`](https://github.com/bogd3v/micelio-engineering/blob/main/docs/adr-template.md) of `micelio-engineering` into `NNNN-short-title.md` with the next number; its sections are Context, Decision, Options considered, Trade-offs and Consequences. Add it to the table above. Status is `Proposed` until it is merged, then `Accepted`; when it is replaced, mark it `Superseded by NNNN`.
