# ADR-0019: The visual editing protocol between the admin and the frontend

**Status:** Accepted
**Date:** 2026-10-23
**Amended:** 2026-10-25 (#745), 2026-10-26 (#744), 2026-11-02 (#732), 2026-11-04 (#837), 2026-11-06 (#851), 2026-11-23 (#976), 2026-11-25 (#988), 2026-12-16 (#898)
**Deciders:** Micelio maintainer

## Context

The builder planned in [ADR-0017](0017-distribution-plugins-multisite-editorial.md) shows the editor the page while they compose it. A page is a sequence of blocks with a stable id, a closed set of options and a static alternative ([ADR-0018](0018-blocks-as-a-contract.md)). The admin is Strapi's (React, on the CMS origin). The pages are the frontend's: Vue, rendered on the server, styled by the active theme ([ADR-0005](0005-theme-contract.md)), with Markdown sanitized on the server ([engineering standard](../engineering-standard.md), section 9) and a Content Security Policy built from hashes ([ADR-0004](0004-hash-based-csp.md)). Showing the page while editing makes the two talk to each other. The format of that conversation, how the preview is authenticated and the CSP that lets one origin frame the other are expensive to change once the builder ships.

What exists today:

- **Drafts.** `/drafts/[documentId]` renders an article draft for a reader with the Editor role. `server/api/drafts/` fetches it from the CMS with the editor's own JWT from the session cookie, never with the site's API token. A missing session or a refusal answers the same 404, and every answer is `private, no-store` ([ADR-0003](0003-session-in-httponly-cookie.md)). Pages have no draft route.
- **Who edits.** The session of [ADR-0003](0003-session-in-httponly-cookie.md) belongs to a users-permissions user. People in the Strapi admin are admin users, a separate table with its own authentication, so an editor working in the admin has no frontend session.
- **Framing.** Every response sends `frame-ancestors 'none'` and `X-Frame-Options: DENY` ([ADR-0004](0004-hash-based-csp.md), amendment of 2026-10-13). The session cookie is `__Host-`, `Secure` and `SameSite=Lax`. A browser does not send it in a cross-site frame, and browsers block or partition third-party cookies.
- **Host configuration.** The admin's own CSP is set by the `strapi::security` middleware in `config/middlewares`. That file belongs to the distribution, and a plugin cannot set it ([ADR-0017](0017-distribution-plugins-multisite-editorial.md), section 3 and the amendment of 2026-10-23).

Micelio is `0.y` and not stable (standard, section 7, "Before 1.0.0"). This record decides the protocol and its security before any of it is built. It is part of epic bogd3v/micelio-plugin-core#1, and the builder that implements it is in the next epic (release line `0.7`).

## Decision

### 1. The frontend is the only renderer

The admin never renders a block. What the editor sees is the frontend's own output: the same components, the active theme, the server-side sanitizer and the CSP that visitors get. The admin holds the form state (the fields, the order of the blocks, the options) and the frontend shows what has been saved. No block's markup, CSS or Markdown rendering is written a second time in the admin, and no HTML from the frontend is injected into the admin's document.

### 2. The preview is the draft route in an iframe

A Micelio admin page shows the frontend's draft route for the document being edited in an `<iframe>`. That page is either a page of the core plugin or a panel of Strapi 5's Preview feature, and the spike of section 7 decides which. The route is `/drafts/[documentId]` for articles, and pages gain an equivalent in builder phase 1 (section 6). The iframe has a fixed `src` on the site's origin (`site.url`, [ADR-0017](0017-distribution-plugins-multisite-editorial.md) section 4). The editor's view is a real page load, with its own document, the theme's stylesheet and the islands' static alternatives.

The preview shows the **saved** draft. Saving in the admin writes the draft through the content API and then tells the iframe to load it again (`load-draft`, section 4). The frontend never renders content it receives by message. Rendering it would move Markdown rendering and sanitizing into the browser and outside the server, against section 9 of the standard.

### 3. A short-lived preview grant authenticates the iframe

The rules of [ADR-0003](0003-session-in-httponly-cookie.md) for drafts hold: a draft is fetched with a credential of the person who asked for it, never with the site's API token alone, every answer is `private, no-store` and a refusal is the same 404 as a missing draft. In the admin the credential cannot be the frontend session, which belongs to a different kind of user and does not reach a cross-site frame. The credential is a preview grant:

1. The admin page asks the plugin, through an admin-authenticated route, for a **preview token**. The token is random and opaque (not a JWT), used once and valid for 60 seconds. It is bound to the admin user, the site, the content type, the `documentId`, the locale and the admin's origin. The CMS stores only its hash.
2. The iframe loads `/_preview?token=…` on the frontend. That server route sends the token to the plugin, together with the frontend's own API token (the site authenticates itself, and the token authenticates the editor). The plugin checks it, marks it used and answers with a **grant**: an opaque value valid for 15 minutes, bound like the token and stored hashed in the CMS. Before answering, the plugin checks again that the admin user may read that document.
3. The frontend stores the grant in a `__Host-micelio_preview` cookie (`HttpOnly`, `Secure`, `SameSite=None`, `Partitioned`, `Path=/`, lasting as long as the grant). It then answers `303` to the draft route without the token, so the token never stays in the frame's history or in a `Referer`.
4. The draft route accepts the editor session of [ADR-0003](0003-session-in-httponly-cookie.md), as today, or the grant. With the grant it fetches the draft from a preview route of the plugin that serves only the document the grant names. When the grant expires, the admin page asks for a new token and reloads the iframe. Logging out of the admin, or losing the right to read the document, revokes every grant of that user and document.

Tokens and grants never appear in a log, a problem detail or a message (standard, section 4). Both routes are rate limited (standard, section 9). *(Extended by the 2026-10-25 amendment below: a system grant, for the CMS to measure a draft at publish.)*

### 4. Messages

The admin page and the frame talk only through `window.postMessage`. Every message is an envelope `{ v: 1, type, payload }`. A sender always names the receiver's exact origin, never `'*'`. A receiver drops a message whose `origin` is not the one it expects (the frontend expects the admin origin bound in the grant, and the admin expects the origin of `site.url`), whose `source` is not the window it expects, or whose envelope or payload fails its schema. An unknown `type` is ignored, so a newer peer can add messages. A message never carries a token, a grant or content.

A block is addressed by `{ zone, index, block, version }`: the dynamic zone (`sections`, `blocks`), its position in that zone, its catalogue id ([ADR-0018](0018-blocks-as-a-contract.md), section 1) and the `updatedAt` of the draft the frame shows. Strapi's component ids are not used, because a save may recreate them (section 7 checks this). A message whose `version` is not the current one is dropped, so a reorder that crosses a reload cannot move the wrong block.

| `type` | From → to | `payload` | Phase |
| --- | --- | --- | --- |
| `ready` | frame → admin | The `v` values the frame speaks, `documentId`, `locale`, `version` | 1 |
| `load-draft` | admin → frame | `documentId`, `locale`: reload the draft after a save | 1 |
| `block-hover` | frame → admin | The address of the block under the pointer, or `null` | 2 |
| `block-select` | frame → admin | The address of the block the editor clicked | 2 |
| `select-block` | admin → frame | An address: outline that block, or `null` to clear | 2 |
| `scroll-to-block` | admin → frame | An address: bring that block into view | 2 |
| `drag` | admin → frame | `start` with the address being moved, or `end` | 2 |
| `drop-target` | frame → admin | During a drag, the address the block would land before, or `null` for the end of the zone | 2 |

The frame never edits content. A click or a drop becomes a message, the admin changes its form state and saves, and `load-draft` shows the result. The outlines and the drop marker are drawn by a preview script and stylesheet of the frontend, loaded only on a preview response as `'self'` files (no inline script, no new hash). They are internal and themes do not style them.

The message schemas are zod, in `contract/preview.ts` of `micelio-plugin-core`, next to the block catalogue. A JSON Schema is generated from them and checked for drift, as for blocks ([ADR-0018](0018-blocks-as-a-contract.md), section 3). The frontend validates against that schema. A breaking change to a message raises `v`. The admin speaks the `v` of its own release and of the previous MINOR, because the CMS of a release line serves the frontend of the previous one (standard, section 7). When `ready` lists no `v` the admin speaks, the admin shows that the frontend must be upgraded and keeps a plain preview. Adding a message type or an optional field is a MINOR of the plugin core.

### 5. Block markers and CSP

**Markers.** On a preview response only, the frontend renders each block's root element with `data-myc-block="<id>"`, the catalogue id, and `data-myc-index="<position>"`, and marks the zone with `data-myc-zone="<zone>"`. These attributes are internal. They are not public hooks of [ADR-0005](0005-theme-contract.md), they never appear in public or cached HTML, and `theme:check` refuses a theme selector that names them. Public markup does not change.

**The draft route.** A response that carries a valid grant sends `frame-ancestors <admin origin>` instead of `'none'` and no `X-Frame-Options`. Every other response keeps `'none'` and `DENY`, including the draft route opened without a grant and its errors. The admin origin comes from configuration, a new optional variable of the frontend that `cspOrigin()` checks ([ADR-0004](0004-hash-based-csp.md)), and must match the origin bound in the grant. Without it the preview is off and `/_preview` answers 404. `contentSecurityPolicy()` gains a `frameAncestors` option whose default keeps today's policy byte for byte. The rest of the page's policy is unchanged.

**The admin page.** The admin's CSP needs `frame-src` with the origin of each site it previews. The distribution sets it in `config/middlewares` ([ADR-0017](0017-distribution-plugins-multisite-editorial.md), section 3). The plugin declares the need, the host check of [ADR-0017](0017-distribution-plugins-multisite-editorial.md) section 7 reports a site origin that `frame-src` is missing, and the preview panel says why it is empty instead of showing a broken frame. The iframe gets `sandbox="allow-scripts allow-same-origin allow-forms"`. The frame keeps its own origin, which it needs for its cookie and its scripts, and cannot navigate the admin, open pop-ups or download files.

### 6. Phases

| Builder phase | Needs from the protocol |
| --- | --- |
| 1, preview | Sections 1 to 3; the draft route for pages; `ready` and `load-draft`; the `frame-ancestors` and `frame-src` of section 5; the version check and the "upgrade the frontend" state |
| 2, click and reorder | The markers of section 5; `block-hover`, `block-select`, `select-block`, `scroll-to-block`, `drag` and `drop-target`; the preview script and stylesheet; the block address with its `version` |

Phase 1 ships alone and is useful alone. Phase 2 adds messages without changing those of phase 1, so it is a MINOR.

### 7. What the first spike must verify

The record assumes each of these. The spike, a task of the next epic, confirms or amends it before builder phase 1 starts:

- **Preview feature or plugin page.** Can Strapi 5's Preview feature, without an Enterprise licence, host this iframe? That means its URL handler, whether the admin page can post messages into its frame, and whether a custom panel can live next to the form. Otherwise the core plugin registers its own admin page.
- **The admin's CSP.** `frame-src` set through `strapi::security` in a distribution, and how a site origin added at runtime (a new `site` row) reaches a policy that is static configuration.
- **The cookie in a cross-site frame.** A `Partitioned` `SameSite=None` cookie set and sent inside a cross-site iframe on Chromium, Firefox and WebKit, with each engine's default third-party cookie settings. Also what happens when the admin and the site share a registrable domain, and the fallback when an engine refuses the cookie. *(Answered by the 2026-10-26 amendment below: the new tab, or one registrable domain.)*
- **Who is asking.** Whether a plugin admin route can tell which admin user is calling, and whether an admin user's read permission on a document can be checked from the plugin.
- **Component ids.** Whether Strapi 5 recreates dynamic-zone component ids on save (the reason section 4 addresses by position).
- **Pointer and drag across the frame.** Whether a drag that starts in the admin's block list can be tracked over the frame with pointer events and messages alone, in the three engines.

Assumed and not checked by that spike: that one route can leave out `X-Frame-Options` while every other response keeps it. Today `SECURITY_HEADERS` sets it on every response; `server/plugins/contentSecurityPolicy.ts` already replaces the policy per route for Workers and theme assets, but not that header.

## Options considered

- **A second renderer in the admin.** React components that mirror the Vue ones would give instant updates with no frame and no cross-origin protocol. They would also be a renderer per block in two frameworks that drift apart, without the theme, the islands, the sanitizer or the CSP visitors get. Rejected (section 1).
- **Fetch the frontend's HTML and inject it into the admin** (`srcdoc` or `innerHTML`). This brings the site's CSS and scripts into the admin's origin, breaks the hash CSP and the isolation between the two, and lets content run as the admin. Rejected.
- **Send the draft by message and render it in the browser.** Previews keystrokes, not saves. It needs Markdown rendering and sanitizing in the browser, which section 9 of the standard keeps on the server, and a client renderer that static and landing builds do not have. Rejected. Keystroke preview can come later as a server render of unsaved fields, under its own record.
- **The frontend session of [ADR-0003](0003-session-in-httponly-cookie.md) inside the iframe.** Admin users are not users-permissions users, and a `SameSite=Lax` cookie is not sent in a cross-site frame. Rejected.
- **A preview secret in the URL** (a shared `?secret=`, as many headless previews do). It is long-lived, bound to no user or document, and leaks through history, logs and `Referer`. Rejected for a single-use token exchanged for a bound grant.
- **Serve the admin under the site's origin** (a reverse proxy). This removes the cross-origin problem and mixes the CMS admin into the public site's origin, cookies and CSP. Rejected.
- **A channel through the server** (WebSocket, server-sent events). This adds a stateful service between two windows that are already open side by side. `postMessage` is the platform's mechanism for frames (standard, principle 5). Rejected.

## Trade-offs

- The editor sees the page after each save, not after each keystroke. A save is a round trip through the CMS and a server render, which is the price of one renderer.
- One route relaxes `frame-ancestors`, behind a grant and a configured origin. Every other response keeps `'none'`, and a test must pin both cases.
- The preview depends on partitioned cookies in a cross-site frame. Where an engine refuses them, the preview works only when the admin and the site share a site or with the spike's fallback. *(Answered by the 2026-10-26 amendment below: the new tab, or one registrable domain.)*
- Addressing by position needs the version check. A message that crosses a save is dropped, and the editor repeats the gesture.
- `frame-src` is static host configuration while sites are rows, so adding a site can need an operator step until the spike finds a better path.
- The protocol is one more contract, with a generated schema and a drift check, and the admin keeps speaking the previous `v` for one MINOR.

## Consequences

- `micelio-plugin-core` gains `contract/preview.ts`, its JSON Schema and drift lint, the admin routes that issue and exchange tokens, the preview route that serves the document a grant names, and the host check entry for `frame-src`.
- The frontend gains `/_preview`, the grant cookie, the draft route for pages, the preview script and stylesheet, the markers on preview responses, the `frameAncestors` option, and a `theme:check` rule that refuses selectors on the markers. It changes nothing in `app/` before builder phase 1. [ADR-0003](0003-session-in-httponly-cookie.md) and [ADR-0004](0004-hash-based-csp.md) are amended when that ships. `docs/security.md`, its ASVS mapping, `docs/api.md`, `docs/openapi.json` and `.env.example` change with it.
- `micelio-cms` adds the sites' origins to the admin's `frame-src` in `config/middlewares`.
- The spike of section 7 is a task of the next epic, before builder phase 1. Its result amends this record.
- Multi-site previews use the site's `url` and the hosts of [ADR-0017](0017-distribution-plugins-multisite-editorial.md) section 4. API tokens stay per instance, as that record says.

## Amendments

**Amendment (2026-10-25, bogd3v/micelio#745): a system grant, for the CMS to measure a draft at publish.** At publish, bogd3v/micelio-plugin-core#46 measures the page by calling the frontend's weight report (bogd3v/micelio#730) from the CMS server. Section 3 authenticates a preview only for a browser that holds a grant bound to an admin user. A publish through the Document Service has no browser and may have no admin user, so section 3 gave the server no way in. The maintainer chose that the plugin issues a grant to itself over a shared secret or a credential of its own. The amendment adds that one grant and changes no rule for the grants of section 3.

- **What it is.** A **system grant** is a credential the plugin mints for itself, on the server, only to measure one document at publish. It is random and opaque (256 random bits, not a JWT), and the CMS stores only its hash, like the credentials of section 3. No route, admin or content API, mints one: only plugin code does, in the publish path. Its actor is `system`, where the grants of section 3 have an admin user.
- **Bindings.** The site, the content type, the `documentId`, the locale and the **version** being published, which is the `updatedAt` of the draft at the moment of minting. It has no admin user and no admin origin, because nobody asks for it and nothing frames it. If the draft is saved again before the frontend reads it, the version no longer matches and the grant is refused. The plugin also compares the draft's `updatedAt` with that version once more after the report and right before it publishes, and refuses the publish on a difference (bogd3v/micelio-plugin-core#46), so the report is of the version that is published, not only of the version at the check.
- **Lifetime.** At most 60 seconds, and **single use**: the first check that finds it unused claims it with one conditional update, as the exchange of a token does, so of two checks at once one finds it spent. Nothing else ends it earlier: no admin logs out, so the revocation of section 3 has nothing to act on, and the lifetime is the bound. The weight report has to render within it; the target of bogd3v/micelio#730 is 3 s for a ten-block page. One grant covers one request to the weight route, which is one mode: a publish that measures both modes mints two grants.
- **Where it travels.** The CMS sends it in the `X-Micelio-Preview-Grant` header of its request to the frontend's weight route, on the origin of the site's `url` and to that route only, and the request follows no redirect (`redirect: 'error'`), since a header survives a redirect to another origin. It is never sent to a browser, never put in a URL, a cookie, a log, a problem detail or a message (section 3 and standard, section 4). An admin cannot read it: no response of the plugin carries it.
- **How the frontend checks it.** As it checks a grant today: it presents the grant to the CMS with its own API token on `GET /api/micelio/preview/draft` and gets the draft the grant names. No shared secret is added (bogd3v/micelio-plugin-core#44 chose so). The CMS tells the frontend what kind of grant it was: the answer carries `meta.actor`, `system` or `admin`. A refusal is the same 404 `previewRefused` for every reason, as in section 3, and now also when the grant is spent, was minted for another version or another document, or is a token or grant of another kind.
- **Where it is accepted.** Only by the weight route.
  The admin page reads the weight report and the social card of a draft with the editor's grant in
  a credentialed `fetch`; both routes answer the configured admin origin, and no other, with
  `Access-Control-Allow-Origin` and `Access-Control-Allow-Credentials: true`
  (bogd3v/micelio#766, bogd3v/micelio#734).
  The system grant is still accepted by the weight route only.
  The weight route accepts a grant of either actor,
  because the cost meter in the admin's pane asks for the same report with the editor's grant
  (bogd3v/micelio#730).
- **How one grant covers a whole measurement.** The report is the draft rendered in a mode and once more without each of its blocks, so one request makes many renders of the draft, and each render is two hops: the weight route renders the draft **page**, whose server-side render calls the **draft API route**. The weight route redeems the grant **once**, with the check above, and keeps the draft it got for the length of that report in its own `event.context`. A server middleware carries it down: when a request is made in process with `event.$fetch`, Nitro hands the parent's context to the child as `event.node.req.__unenv__`, and the middleware copies that one key, and nothing else, into the child's `event.context`, so the page hands it on to the draft API route in the same way. The draft page's `editor` route middleware, which answers 404 to a request without a session or the preview cookie, also opens a page that allows a grant when that same key is in the server-side `event.context`, and on the server only: never on a header, cookie, query or body, and the client runs it from the payload. The draft API routes read the draft from `event.context` only, instead of asking the CMS. A request that comes from the network has no `__unenv__`, so no header, cookie, query or body can set the key, and the middleware never reads one of them. The draft routes still refuse a system grant presented by an outside request, because their only way to a draft from the wire is the CMS check that accepts an `admin` actor. The editor's grant takes the same path, so there is one way to measure. The CMS is asked for the draft once per report, which is also why "single use" holds. A spike on the versions the lockfile pins (Nuxt 4.6.2, Nitro 2.13.5) ran the three hops and refused a forged header, cookie and query; the middleware is what makes the second hop see the draft, and a stand-in of the `editor` middleware showed that without the second opening the page answers 404 before the draft API route. The mechanism rests on `__unenv__`, an internal of Nitro 2 and not a documented API, so the test of the three hops, through the real page and its middleware with no cookie, is the pin: a Nitro major re-checks it before it merges, and if it fails the fallback is a grant valid for one measurement.
- **Where it is refused.** By every other route that takes a grant: the draft routes (`/drafts/<documentId>`, `/drafts/pages/<documentId>`), `/_preview` and the exchange of a token. A system grant is not a token, so the exchange refuses it by kind, in the CMS. The frontend refuses an answer whose `meta.actor` is not the one a route accepts, and a route accepts `system` only by saying so, so a route that forgets the check refuses it. A system grant therefore never sets the `__Host-micelio_preview` cookie, never relaxes `frame-ancestors` (section 5: only an `admin` grant that a draft route accepted does) and never shows a page.
- **What still holds from section 3.** Random and opaque; hashed at rest; bound to a site, a document and a locale; the same answer for every refusal; no value in a log, a problem detail or a message; `private, no-store`.
- **What it does not hold.** The check that the admin user may still read the draft (section 3, items 2 and 4) has no user to ask. Whether someone may publish is decided by the editorial policy of the transition (ADR-0017, section 5), not by this grant; the grant only lets the plugin read the one draft it names, and nothing else. It adds no right to anyone: it cannot show a draft to a person.
- **Cost.** One round trip per mode and publish, CMS to frontend to CMS: the grant is minted, the frontend asks the CMS for the draft once, renders it from that copy, and answers the report. Publishing waits for it. If the frontend is unreachable or refuses, the publish is refused (`previewUnavailable`, bogd3v/micelio-plugin-core#46), never allowed by default.
- **Rate limit.** The per-IP limit of the weight route would put every publish of the CMS on one address. A header the caller controls cannot choose the bucket, so the order is: a request that carries the system header is first limited per IP, in a bucket sized for bulk publishing from one CMS, which bounds what an address that sends a grant that does not exist can cost; only after the CMS has confirmed the grant is a `system` one is the request counted per document in its path, with a limit sized for two modes and a few retries. A refused or unverified grant never reaches the per-document bucket, so nobody who only knows a `documentId` can use up its publish. When the frontend answers `429`, #46 retries a bounded number of times, waiting what `Retry-After` says up to a short cap and minting a new grant for each attempt, then refuses the publish with a clear error (`previewUnavailable`). It never publishes without the measurement.
- **For operators.** No new variable and no new secret. The frontend's API token must carry `plugin::micelio.preview.draft` even when the preview is off, because the budget is measured through it; the weight route and the in-process path of the draft routes must not depend on `NUXT_PREVIEW_ADMIN_ORIGIN`, because a system grant frames nothing and the draft routes read the copy of the draft before that gate; a site with the preview off still measures its drafts at publish, while the gate stays on every grant that comes from a browser. This is a contract of section 6 ("API token permissions"), so it goes CMS first: a follow-up in `micelio-cms` adds the permission to the frontend token it creates from `FRONTEND_API_TOKEN` (`ensureEnvToken` resets the permissions to the list on boot), with no `!`, since it only adds a permission and no operator acts. A site whose token was created by hand adds `plugin::micelio.preview.draft` under Settings → API Tokens, and the release notes of the change that refuses a publish without the measurement (#46) say so. Until the token has it, the measurement fails and the publish is refused (`previewUnavailable`), so #46 ships after the three follow-ups.
- **Trade-offs.** A third kind of credential (`system`, next to `token` and `grant`) in the store, a column that holds the version (`entryVersion`), and two that stop being required (`adminUser`, `adminOrigin`). A draft route that serves a draft the weight route put in the sub-request's context is a second way to a draft, kept to in-process sub-requests of one route. The plugin can now cause the frontend to render any draft of a site, which it could already do by writing the draft; the grant adds no capability it lacked. A frontend that the site's `url` points to receives a grant valid for 60 seconds and one document: the `url` is set by an admin of that site, who can already read its drafts.
- **Not added.** A grant for another purpose, a longer lifetime, a route that mints it, a shared secret, or a grant that survives a re-save of the draft.
- **Implementation.** It belongs to `micelio-cms` (the token permission), `micelio-plugin-core` (mint, claim, bind the version, tell the actor) and `micelio` (the weight route accepts it, renders from the draft it read, and the other routes refuse it), CMS first (standard, section 6). They ship in the follow-up tasks of bogd3v/micelio#745. The plugin's tests must show that a system grant is refused when spent, expired, minted for another version, document or locale, or presented to the exchange; the frontend's, that the draft routes and `/_preview` refuse it, that no response to it frames, and that a page of ten blocks is measured whole with one system grant while the draft routes still refuse that grant.

**Amendment (2026-10-26, [bogd3v/micelio#744](https://github.com/bogd3v/micelio/issues/744)): the fallback when WebKit refuses the preview cookie.** Section 7 asked the spike for the cookie in a cross-site frame and for the fallback when an engine refuses it. #729 found that WebKit sends `__Host-micelio_preview` in no cross-site frame, so in Safari the admin's frame shows the 404 page. This amendment measures four fallbacks in WebKit and decides one. It changes no rule of sections 3 to 5: the grant stays a cookie, it never appears in a URL, a log, a problem detail or a message, and every response but the draft route's grant case keeps `frame-ancestors 'none'`.

- **Decision.** For an engine that refuses the cookie, the admin offers **Open in a new tab**: the same `/_preview?token=…` URL the frame loads, opened as a top-level page of the site, where the same cookie is first-party. It is a fallback of the admin and changes nothing in the frontend's routes, cookie or headers. Where the admin and the site share a registrable domain (`cms.example.org` and `example.org`), WebKit sends the cookie in the frame and the in-place preview works as in the other engines, so that is the supported way to get it there and the operator documentation says so. The Storage Access API and a grant without a cookie are not adopted. The maintainer chose the new tab over the Storage Access API and a cookieless grant.
- **How it was measured.** Playwright 1.63.0 with WebKit 26.6, Chromium 153.0.8010.12 and Firefox 155.0 as controls, in `node:22.23-slim` with the browsers installed, over a throwaway copy of the repository at `99c5538`. Two harnesses, none committed. A *probe*: a small site and a small admin page that each try one mechanism inside the frame. The *real app*: the production build behind the mock Strapi of `e2e/`, with the admin's page framing `/_preview` as the plugin's pane does (`sandbox="allow-scripts allow-same-origin allow-forms"`). Both, apart from R0 (the harness as it is), run behind a TLS front that maps names under real suffixes to loopback, because "same site" needs names a public suffix list knows and `__Host-` needs `https`. The pull request holds the commands and the output of each run.
- **What the runs show.**

| Run | Question | Chromium and Firefox | WebKit |
| --- | --- | --- | --- |
| R0 | `npm run test:e2e:preview` as it is | 21 passed, 6 skipped (WebKit) in 5.6 s, three engines | The cookie test pins the refusal |
| R1 | Probe: is the cookie sent in a frame that is same-origin, same-site (`cms.pa-probe.com` over `pa-probe.com`) or cross-site | Sent in all three (on a fetch, on a navigation, set by the server and by script) | Same-origin and same-site: sent. Cross-site: refused by a `Set-Cookie` and by `document.cookie`. With `cms.pa.test` over `pa.test` it is refused too: `test` is not in the public suffix list, so WebKit takes them for two sites |
| R2 | Real app: the draft in the frame, same-site and cross-site | 200, `frame-ancestors <admin>`, `ready`, and `load-draft` reloads and says `ready` again | Same-site: all of that. Cross-site: 404, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, no heading, no `ready`, with the plugin's sandbox and without it |
| R3 | Probe: `document.requestStorageAccess()` after a click in the frame | Not needed: the cookie already flows | Rejected (`NotAllowedError`) under the plugin's sandbox, which lacks `allow-storage-access-by-user-activation`. With that token it resolves and `hasStorageAccess()` is `true`, **but no cookie is sent afterwards**, not the `Partitioned` grant cookie and not a plain `SameSite=None` one, neither on a fetch nor on a navigation |
| R4 | Probe: a grant without a cookie | Works too, though not needed | A header on a `fetch` reaches the server, a form `POST` body reaches it, and `localStorage` and `sessionStorage` keep a value across the frame's navigations |
| R5 | Real app: `/_preview?token=…` opened as a top-level tab by a cross-site admin | 200 | 200 and the heading shows. The cookie is set first-party (`Secure`, `HttpOnly`, `SameSite=None`) and a reload answers 200. A window opened in the click and given its location after an asynchronous token also lands on the draft |
| R6 | Real app: what the admin keeps of that tab | The frontend's `Cross-Origin-Opener-Policy: same-origin` cuts the link in all three engines | `window.opener` is `null` in the tab, the admin's handle is `closed`, navigating it does nothing, and opening the same name again opens another tab. `ready` and `load-draft` do not cross |

*Note (2026-10-27, [bogd3v/micelio#763](https://github.com/bogd3v/micelio/issues/763)): R0 ran over `http`, where Playwright's Linux WebKit stores no `Secure` cookie even from a first-party page, so its 404 shows "WebKit gets no cookie over `http`", not a refusal of a cross-site cookie; `npm run test:e2e:preview` now runs over `https` with a throwaway certificate and tells the two apart, and R2, R5 and R6 were measured over `https` and stand.*

No run was in Safari. Playwright's WebKit is the Linux build of the engine: it has no prompt, its refusal looks like one fixed cookie policy that the Storage Access API does not change, and what Safari's tracking prevention does with R3 and R4 is not shown by these runs.

- **What the admin shows in WebKit.** With the admin on another site, the frame loads and the frontend answers its 404 page, which the admin cannot read, so the admin sees a frame that loaded and never said `ready`. After a few seconds without `ready` the pane covers the frame with a notice that the preview did not start in this browser, with a button **Open in a new tab**. The same wording covers an older frontend that never says `ready`, which the admin cannot tell apart. The button is also in the toolbar for any engine. Opening a window inside the click and setting its location when the token arrives keeps it clear of the popup blocker. In the tab the editor sees the page as in the frame, reloads it to see a save (the tab gets no `load-draft`), and presses the button again after the grant's 15 minutes. With the admin and the site on one site the frame works and the notice never shows.
- **Security cost.** The grant, the cookie and the checks are the ones of section 3, so there is no new credential, route or header. What is new: the cookie is now a first-party cookie of the site in the editor's browser for at most 15 minutes, bound to one document and `HttpOnly`, so a top-level visit to that draft in that browser in that time shows the draft without a session. The single-use token, which before sat only in a frame's `src`, now also sits in the tab's address and in the redirect chain the browser's history keeps; the exchange spends it and it lives 60 seconds, and the `303` still takes it out of the address the tab ends on. The browsers file it differently there (partitioned by the site in Chromium, not partitioned in Firefox and WebKit); the draft routes only read, and `SameSite=None` is already what section 3 sets. Logging out of the admin or losing the right to read the document ends it, as in section 3. `Cross-Origin-Opener-Policy: same-origin` must stay on the preview responses: it is what keeps the tab from reaching the admin that opened it, and the price is that the admin cannot refresh the tab. The same-site frame adds nothing to the cost of section 3, but it ties the admin and the site to one registrable domain.
- **Why not the others.** *Storage Access API:* R3 shows no cookie after a granted request in WebKit, the plugin's sandbox would need `allow-storage-access-by-user-activation`, and `/_preview` spends the token before the frame could ask, so it would also need a click-through page ahead of every exchange. Not worth building on a result that does not hold in the engine it is for. *A grant without a cookie* (R4 shows it can be done): the grant would live where page script reads it, which gives up the `HttpOnly` of section 3 for every theme script and island of a draft page, and a server-rendered draft page cannot take a header, so the draft route would have to take a `POST` and a reload would repeat it. That is a new way to a draft and a new place for the credential, to fix a cookie, in one engine.
- **Not verified.** Safari itself, on macOS and iOS; whether its prompt, its prior-interaction rule or its handling of partitioned cookies changes R3; the popup blocker of Safari for R5 (the pattern is the usual one, but Playwright has none to test it against); and a same-site frame in CI, which needs names under a real suffix and `https` that the e2e harness does not have (R1 and R2 were measured, not pinned by a test).
- **Follow-ups.** `micelio-plugin-core`: the pane's notice and **Open in a new tab**, with its tests, its texts in `en` and `es`, and its operator page (it says "Not in WebKit yet"). `micelio`: a test that pins the draft as a top-level page on the three engines, and the operator page of this repository, which this amendment already updates. The tasks are opened after the decision.

**Amendment (2026-11-02, [bogd3v/micelio#732](https://github.com/bogd3v/micelio/issues/732)):
the page reports geometry and the admin draws.**
Section 4 gave the frame the outlines and the drop marker,
drawn by a preview script and stylesheet of the frontend.
The Block states artboard of the builder (phase 2) puts them in the admin, over the iframe,
and the issue asks the page for geometry and identity only.
This amendment follows the issue where it differs from the table of section 4,
and changes no rule of sections 1 to 3 or 5 except the one named under "Section 2".

- **Messages.** The envelope is the same, `{ v: 1, type, payload }`,
  with the same origin and `source` checks.
  The `type` of phase 2 carries a namespace, because the issue names it so:
  the six `type` rows of phase 2 in section 4 are replaced by the following.
  A block is addressed as in section 4: `{ zone, index, block, version }`,
  by position and catalogue id, never by Strapi's component id.
  A message whose `version` is not the current one is dropped.
  So is a value that is not an envelope (not an object, no `type`, no numeric `v` on a known `type`)
  and a `load-draft` that fails its schema:
  the frame counts each of them in the console in development only.
  An unknown `type`, and another envelope version, are ignored as section 4 says.

| `type` | From → to | `payload` |
| --- | --- | --- |
| `micelio:select` | admin → frame | `address` or `null`, optional `item` (a position among the block's items), optional `reveal`: bring it into view without animation. The frame answers `micelio:selected` |
| `micelio:hover` | admin → frame | `address` or `null`, optional `item`. The frame answers `micelio:hovered` |
| `micelio:insertGap` | admin → frame | `version`, `zone`, `after` (the position of a block, or `null` for the top) and `height` in pixels, at most 2000; 0 closes the gap |
| `micelio:patch` | admin → frame | `address`, `content` (field name to text or `null`) and `items` (a position and a `content` each) |
| `micelio:blocks` | frame → admin | `version`, `scroll`, `viewport` and, per block, its `address`, its `box` and the `box` of each item, in document coordinates. On `ready`, on every reflow (`ResizeObserver`) and on scroll, at most once every 100 ms |
| `micelio:selected` | frame → admin | `address`, `item` and `box` (`null` when there is no address): the answer to `micelio:select` and a click on a block or an item |
| `micelio:hovered` | frame → admin | The same, for the answer to `micelio:hover` and for the pointer moving over a block or an item, or leaving the page |

- **No `scroll-to-block`, `drag` or `drop-target`.**
  The admin knows every box from `micelio:blocks`,
  so it draws the gap and the ghost of a dragged block itself,
  and `micelio:insertGap` opens the room for it.
  They return to the table if a later phase needs the frame to track a drag.
- **Markers.** Section 5 changes twice: the `theme:check` rule it names is not done here
  (see "Not done here"), and the page writes the attributes in the browser instead of rendering them:
  `data-myc-zone` on the zone and `data-myc-block` and `data-myc-index` on the root of each section,
  on a page shown in the admin's frame only.
  The preview code gives the page the attributes once the frame has loaded it,
  and the page's renderer binds them to the root of each section by the position it renders it at,
  so a section that renders nothing cannot shift the others;
  they are not in the server's HTML: the draft route sends the markup of a published page,
  so the weight report of a draft counts what `npm run perf` measures (bogd3v/micelio#730).
  The preview code is one `import()` away from the page, and a draft route declares none of it.
  `SectionRenderer` keeps an optional `markers` prop for this, which adds 85 bytes raw
  (48 brotli on its own chunk, 24 on the scripts the home page loads) to what public pages load,
  within every budget; the HTML, the CSP and the script count of a public page do not change.
  The bridge (`app/helpers/previewBridge.ts`) imports nothing from `vue` (the page gives it the wait for Vue as a promise):
  a lazily loaded module that does makes the build split the shared Vue runtime chunk,
  which adds a `modulepreload` and about 0.7 KB of script to every public page.
  The items of a block are not marked:
  they are the `.myc-section-item` elements the sections already carry, in order,
  apart from those inside an `aria-hidden` copy.
- **The patch, and section 2.**
  Section 2 says the frontend never renders content it receives by message.
  A patch is not rendering: it replaces text in the page's data,
  and the same Vue components show it through their own escaping.
  One rule decides what it may write:
  a field is writable when `app/interfaces/page.ts` types it as free text
  whose only server check is that it is not empty
  (`PREVIEW_PATCH_TEXT_FIELDS`, by block, for the section and for its items),
  and it is written with a string or `null`, nothing else.
  A field the server requires (a title of a hero or of a CTA, the name of a plan…)
  takes a string that is not blank and never `null`,
  because a save of a blank value drops the block or the item,
  and the preview must not show what a save removes.
  Links, media, URLs, MIME types, variants, counts, slugs, flags and lists are never writable,
  and neither are `html` (the sanitized Markdown that only the server makes),
  an id and the component name.
  The server validated those, and a patch must not go around it.
  A field the contract does not list, or a block it does not list, refuses the whole patch.
  The Markdown of a section therefore shows after a save and `load-draft`, as section 2 says.
  The frame never saves.
  Section 4 says a message never carries content:
  `micelio:patch` does, from the admin to the frame only,
  and what it carries is the unsaved text of the form.
  No message from the frame carries content, a token or a grant.
- **The gap** is an `aria-hidden` element between two blocks.
  Its height is set through the CSS object model, which the page's Content Security Policy allows,
  so no markup with an inline `style` attribute is sent and no hash or CSP source is added.
  The page animates nothing for the protocol:
  a reveal scrolls with `behavior: 'instant'`, because `'auto'` would follow the site's own
  `scroll-behavior: smooth`.
- **A click** inside a block selects it and does not follow the link or submit the form it hit,
  so the editor cannot leave the draft by selecting a block.
- **Not done here.**
  The `theme:check` rule of section 5, which refuses a theme selector that names the markers,
  does not exist.
  Until it does, a theme that selects `[data-myc-block]`
  can make the preview differ from the public page.
  The follow-up is the issue for `theme:check`, to be opened by the maintainer.
  A patch has no `options`: no section has an options object yet, and the key is ignored.
  `Esc` goes up a level in the artboard:
  the key reaches the frame when it has focus, and no message carries it yet.
  Articles have no markers, so a draft article reports no blocks.
  The message schemas are not in `contract/preview.ts` of the plugin yet;
  the frontend checks them by hand (`readBlockMessage`) until they are,
  and `app/preview/preview.schema.json` is unchanged.

**Amendment (2026-11-04, [bogd3v/micelio#837](https://github.com/bogd3v/micelio/issues/837)):
a message of its own for the render mode of a block.**
The preview's island label toggles one block between its dynamic render and its static
alternative ([ADR-0018](0018-blocks-as-a-contract.md)),
as bogd3v/micelio-plugin-core#56 and bogd3v/micelio#735 ask.
Both issues said the toggle travels on `micelio:patch`.
That message carries `address`, `content` and `items`,
the 2026-11-02 amendment says a patch is not rendering,
and the frame refuses a patch with a field the contract does not list.
A mode is not text of the form, so the maintainer chose a message of its own on 2026-11-04.
`micelio:patch` keeps its text and gains no field.
This amendment adds one message and changes no rule of sections 1 to 3 or 5.

| `type` | From → to | `payload` |
| --- | --- | --- |
| `micelio:renderMode` | admin → frame | `address` (a block, as in section 4) and `mode`: `dynamic` or `static` |

- **What the frame does.** It shows the block at `address` in `mode`,
  `dynamic` is the block as the page renders it, `static` is its static alternative
  (ADR-0018, section 1). How each kind of block does it is bogd3v/micelio#735.
  The frame answers nothing.
- **What the frame drops.** The same checks as for every message of the admin:
  the admin's origin and `source`, the envelope,
  a `version` in the address that is not the current one,
  and a payload whose `mode` is not `dynamic` or `static`.
  An address that names no block drops it.
  A field of the payload that is not listed is ignored, as in the other messages,
  so a later optional field is a MINOR (section 4)
  and an older frontend still reads the message.
  An unknown `type`, and another envelope version, are ignored as section 4 says.
- **The mode is not saved.** It is state of the frame, not of the draft: the admin never writes it
  through the content API, and the frame never saves.
  A reload of the frame, which `load-draft` causes too,
  shows every block in the mode it has on load,
  and the admin sends `micelio:renderMode` again for each block it wants in the other mode,
  after the next `ready`.
  The page's HTML does not change: the draft route sends the markup of a published page.
- **The envelope version does not move.** `PREVIEW_PROTOCOL_VERSION` in `contract/preview.ts`
  of `micelio-plugin-core` stays `1`.
  Section 4 says a breaking change to a message raises `v`
  and that a new message type is a MINOR of the plugin core:
  this adds a `type` and changes no existing message,
  so a frontend that does not know it ignores it and `ready` needs no new `v`.
  The record's own rule for a newer admin with an older frontend holds:
  the toggle does nothing there, and the admin cannot tell it apart.
- **Not done here.** The message in `contract/preview.ts`
  (bogd3v/micelio-plugin-core#56), the toggle in the admin
  and the frame's handling (bogd3v/micelio#735).
  Until `contract/preview.ts` lists the message, the frontend checks it by hand,
  as it does the other messages of phase 2 (2026-11-02 amendment).

**Amendment (2026-11-06, [bogd3v/micelio#851](https://github.com/bogd3v/micelio/issues/851)):
the frame runs a Playground block and sends the output back.**
A Playground block (a code island: Python, SQL or JavaScript) needs an expected output
that the editor fills before review (bogd3v/micelio-plugin-core#56, #62).
The admin has no runtime for these languages (Pyodide and sql.js weigh megabytes each),
and running an editor's code in the admin page would need a Content Security Policy
that Strapi's admin does not have.
The maintainer decided on 2026-11-05 that the preview frame, which already has the runtimes,
runs the code and answers with the output.
This amendment adds two messages and changes no rule of sections 1 to 3 or 5.
The records above are not rewritten.

| `type` | From → to | `payload` |
| --- | --- | --- |
| `micelio:run` | admin → frame | `requestId` (a string) and `address` (a block, as in section 4) |
| `micelio:runResult` | frame → admin | `requestId`, `address`, `ok`, and the answer below |

- **The answer.** `ok: true` carries `output` and `truncated`; `ok: false` carries `reason`
  (and `output` for `codeError`, below).
- **What the admin sends.** The address of one block and an id, never the code, the language
  or a setup. The frame never runs code that arrives in a message.
  `requestId` is unique among the requests the admin has open for that frame,
  and the answer carries the same `requestId` and `address`, so the admin matches an answer
  to its request and drops one it does not know (a late or repeated answer).
  The admin never runs the code and never loads a runtime.
- **What the frame may run.** Only the code (and the hidden setup) of the `playground` block
  at `address`, as the draft it shows has it: the saved draft the frame loaded
  (section 2), found by its zone, position and catalogue id in the draft's data, since articles
  carry no markers (amendment of 2026-11-02). The editor's unsaved text is not run:
  the admin saves first, and `version` in the address refuses a run that crosses a save.
  The frame runs it in the sandbox of the reader's Run button, with nothing added:
  the dedicated Worker under `workerPolicy()` ([ADR-0004](0004-hash-based-csp.md), amendment of
  2026-10-07), with no network, no DOM and no cookies. Runs of one runtime queue behind each other,
  as they do for readers. The frame does not write the output into the page, does not save it
  and does not touch the draft.
- **Limits.** They are the reader's own, from `app/islands/runtimes/constants.ts`, so a run in the
  preview is the run a reader gets: the code may execute for 5 seconds
  (`RUN_TIMEOUT_MS`; the clock starts when the runtime is loaded, not when the message arrives),
  the runtime may take 60 seconds to load (`LOAD_TIMEOUT_MS`), and the output is cut at
  64 KB of UTF-8 (`MAX_OUTPUT_BYTES`), with `truncated: true` when it was cut.
  A message that carries the output is therefore at most 64 KB plus the envelope.
  No field of the request changes a limit.
- **Failures.** A message the frame accepts always gets an answer. A failure is `ok: false`
  with a `reason` from a closed list, and never a stack trace, a path or a URL:
  `codeError` (the code failed; `output` holds the message the reader would see, as plain text),
  `timeout` (the 5 seconds passed), `runtimeUnavailable` (the runtime failed to load or took
  longer than 60 seconds, or the browser has no Worker or WebAssembly), `notRunnable` (the address
  names no block of this draft, names a block that is not a `playground`, or names a language
  the frame has no runtime for).
  A run that fails the checks of every message of the admin (origin, `source`, envelope, schema,
  a `version` that is not the current one) is dropped without an answer, as section 4 says;
  the admin finds out through its own limit, below.
  An `ok: true` answer is the output of a run that ended well. The admin may offer it to the
  editor as the expected output; the frame has not saved it.
- **When the frame reloads or goes away.** A reload (`load-draft`, a navigation, the editor
  closing the pane) ends the Worker and the run with it, and no answer is sent.
  The frame says `ready` again, and the admin treats every request still open for the earlier
  load as failed with `runtimeUnavailable` and does not send it again by itself.
  The admin also gives up on a request that no answer reaches within 70 seconds
  (the 60 and the 5 above, and a margin), which covers a frame that dropped the message
  and an older frontend that does not know it. The admin cannot tell those apart.
  A late answer to a request the admin gave up on is dropped by its `requestId`.
- **When the runtime fails to load.** The frame answers `runtimeUnavailable` once
  and keeps no state, so the next `micelio:run` tries again, as the Run button of a reader does.
  The preview page itself still shows the block's static alternative (ADR-0018, section 1).
- **The mode is not involved.** `micelio:renderMode` (amendment of 2026-11-04) changes how the
  frame shows a block and is not read by this message: a run uses the block's code whatever
  the mode.
- **The envelope version does not move.** `PREVIEW_PROTOCOL_VERSION` in `contract/preview.ts`
  of `micelio-plugin-core` stays `1`. This adds two `type` values and changes no existing message,
  so section 4 makes it a MINOR of the plugin core, an older frontend ignores `micelio:run`,
  and `ready` needs no new `v`. A newer admin with an older frontend gets no answer
  and its limit of 70 seconds ends the wait.
- **Security.** No token, grant or credential travels in either message. The answer carries
  output the reader's Run button would show, which the admin shows with `textContent`
  and never as HTML. The frame answers only the admin's origin, bound in the grant (section 4).
  What the editor's code can do is what a reader's code can do:
  nothing outside the Worker.
- **Not done here.** The messages in `contract/preview.ts` and the button in the admin
  (bogd3v/micelio-plugin-core#56), and the frame's handling of them in the frontend
  (a later issue of this repository). Until `contract/preview.ts` lists the messages,
  the frontend checks them by hand, as it does the other messages of phase 2
  (amendment of 2026-11-02).

**Amendment (2026-11-23, [bogd3v/micelio#976](https://github.com/bogd3v/micelio/issues/976)):
a system grant to measure the pages of a reusable block when it is published.**
Publishing a reusable block ([ADR-0022](0022-page-composition.md) section 1) changes what every page that shows it weighs,
and the maintainer approved on 2026-11-12 a publish that measures those pages again and is refused, naming the page,
if one of them would go over its budget.
The amendment of 2026-10-25 gave the plugin no way to measure that:
its system grant measures one document at its own publish, bound to the `updatedAt` of that document's draft,
and "a grant for another purpose" is listed there as not added.
Measuring page P when reusable block R is published measures a document that is not being published,
against a version that is not P's draft.
The maintainer decided on 2026-11-23 to add that one purpose.
The rules of the publish (which pages, the refusal and its cost) are the amendment of the same date of
[ADR-0022](0022-page-composition.md); this one records the credential and what the frontend renders with it.
Every rule of the amendment of 2026-10-25 that this one does not name still holds.
The records above are not rewritten.

- **What is measured.** Each page whose **published** version, in the locale published,
  references the reusable block, rendered as visitors will see it once the block is published:
  the page's published version, with that reference resolved to the reusable block's **draft**,
  which is the version being published.
  The page's draft is not measured, so an edit of the page that is not published neither counts nor refuses the block's publish.
- **Which pages.** Only pages of the types the budget measures (`budgets.contentTypes` of `micelio-plugin-core`,
  site-scoped, editorial, with a dynamic zone). A page that has a draft only has nothing published to measure:
  it is measured at its own publish. Unpublishing a reusable block measures nothing, because the pages only get lighter.
- **What the grant is.** A second purpose of the system grant, and the only one added:
  one grant per page measured, minted by plugin code in the publish path of the reusable block, never by a route.
  Its actor is `system`, as today.
- **Bindings.** The site, the page's content type, its `documentId` and locale,
  and the reusable block's `documentId` and **version**, the `updatedAt` of the block's draft at the moment of minting.
  The CMS refuses it, with the same 404 `previewRefused` as every refusal, when the block's draft was saved since,
  when the page no longer references that block in its published version in that locale, or when the page has no published version.
  The page's own version is not bound: what is measured is what the page publishes at the time of the read.
- **Lifetime, use, header and route.** Those of the amendment of 2026-10-25, unchanged:
  random and opaque, hashed at rest, at most 60 seconds, single use, sent by the CMS in `X-Micelio-Preview-Grant`
  to the weight route of the site's `url` only, with no redirect followed,
  and never sent to a browser, a URL, a cookie, a log, a problem detail or a message.
- **What the CMS answers.** On `GET /api/micelio/preview/draft`, as for any grant:
  for this grant, the page's published version in that locale, with the reference to the reusable block
  resolved to the block's draft (every other reference stays resolved to its target's published version, section 1 of ADR-0022).
  The answer still carries `meta.actor: system`, and it also names the reusable block and the version it resolved,
  so the frontend can tell this measurement from the measurement of the page's own draft.
- **What the frontend renders.** The weight route accepts the grant as it accepts a system grant today
  (the per-IP bucket of the system header first, then the page's per-document bucket once the CMS has confirmed the actor),
  and renders the report from the answer it read, through the in-process path of the amendment of 2026-10-25:
  the draft page renders the reference as the answer resolved it and asks the CMS for nothing else.
  The report it keeps for five minutes is keyed also by the reusable block and its version,
  so a report of the page with another version of the block, or of the page's own draft, is never served for it.
  Every other route that takes a grant (the draft routes, `/_preview`, the exchange of a token) refuses it, as it refuses a system grant today.
- **The refusal.** Told by the plugin, in the amendment of ADR-0022:
  `pageOverBudget` with a `page` member for the first page over its budget,
  `previewUnavailable` with `page` for a page that could not be measured.
  The reusable block's draft version is compared once more right before it is published, as for a page today.
- **The cost and its bound.** One grant, one request to the weight route (the dynamic mode, as today) and one render per page,
  two pages at a time, with no cap on their number. The rate limits are today's:
  every request carries the system header, so all of them count in the per-IP bucket of the system header,
  and each page also counts in its own per-document bucket.
  The worst-case wait and what an operator sees are in the amendment of ADR-0022.
- **What still holds.** The grant is random, opaque, hashed at rest, valid 60 seconds and single use,
  is never sent to a browser, a log or a problem detail, and is accepted by the weight route only.
  It shows no page to a person and adds no right to anyone: the plugin can already render any page of its site by writing it.
- **Not added.** A grant for any other purpose, a grant bound to more than one page, a route that mints it,
  a longer lifetime, or a grant that survives a save of the reusable block's draft.
- **Implementation.** CMS first (standard, section 6), in follow-up tasks of bogd3v/micelio#976:
  `micelio-plugin-core` mints the grant, binds the block's version and answers the draft read;
  `micelio` accepts it in the weight route, renders from the answer and keys the report by the block's version;
  `micelio-plugin-core` then refuses the publish (the amendment of ADR-0022).
  The plugin's tests must show that this grant is refused when spent, expired, minted for another version of the block,
  another page, locale or block, for a page that no longer references the block in its published version, or when presented to the exchange;
  the frontend's, that the draft routes and `/_preview` refuse it and that the report of the page with the block's draft
  is never the cached report of the page's own draft or of another version of the block.

**Amendment (2026-11-25, [bogd3v/micelio#988](https://github.com/bogd3v/micelio/issues/988)):
preview overrides bound to the token.**
The builder's phase 3 previews what a site would look like before anything is saved:
a candidate theme beside the active one (bogd3v/micelio#736, for the Themes page of bogd3v/micelio-plugin-core#59),
and candidate accents in the full-screen customizer (bogd3v/micelio#737, for bogd3v/micelio-plugin-core#60 and #61).
Section 3 binds a token to the admin user, the site, the content type, the `documentId`, the locale and the admin's origin,
and nothing else; the frontend has no way to learn that a preview should render with another theme or accent.
The maintainer decided on 2026-11-25 that the override travels as one more binding of the token,
set by the CMS and never read by the frontend from a URL, a cookie or a message.
Every rule of section 3, and of the amendments above, that this one does not name still holds.
The records above are not rewritten.

- **What may be bound.** Two optional fields, alone or together, in the body of `POST /micelio/preview/token`:
  - `theme`: `{ id, version }`, an installed theme to render with instead of the active one.
    `id` and `version` have the grammar of `themeId` and `themeVersion` of the site's theme component
    (`server/src/components/site/theme.json` of `micelio-plugin-core`: a lowercase slug, an exact SemVer version).
    No digest: a preview never installs a theme, so it only chooses among the themes the frontend already holds,
    which were checked when they were installed ([ADR-0009](0009-theme-delivery-at-runtime.md), sections 2 and 3).
  - `accentOverrides`: `[{ mode, color }]`, the shape of the site's own field ([ADR-0005](0005-theme-contract.md) section 8):
    `mode` a slug, unique in the list, `color` `#RRGGBB`, at most 16 entries.
    Only the accent per mode: ADR-0005 section 8 lets a site override nothing else,
    and a display font, a default mode or region options are not added here.
  A body with any other key under them, or a value outside that grammar, is refused with `400 previewRequestInvalid`, as a malformed body is today.
  The CMS checks only the grammar. Whether the theme is installed, whether it has that mode,
  and whether the accent passes contrast are the frontend's to decide, because only the frontend knows them.
- **Who may bind them.** Whoever may ask for a token: the permission `plugin::micelio.preview` and the right to read the document, as section 3 says.
  An override changes only what the editor who asked sees, in one frame or tab, for the life of one grant,
  of a document that editor may already read; it changes no content and no setting of the site.
  Activating a theme and saving overrides keep their own permissions (bogd3v/micelio-plugin-core#59 and #60).
- **What the CMS stores.** The override is stored with the token, next to its other bindings and in the same row,
  and copied to the grant at the exchange. It is not a secret: it is stored as given, not hashed, and may appear in the CMS's own records.
  A token and its grant carry the same override for their whole life: a new override is a new token.
- **What the exchange answers.** `POST /api/micelio/preview/exchange` adds `overrides: { theme?, accentOverrides? }` to its `data`
  when the token has one, and nothing when it has none, so a frontend that does not read it previews as today.
- **What the draft read answers.** `GET /api/micelio/preview/draft`, for an admin grant that carries an override,
  adds the same `overrides` to its `meta`, next to `actor`.
  The frontend renders every load of the draft route from that answer,
  so a reload or a `load-draft` (section 4) keeps the override without the frontend keeping it anywhere,
  and the grant cookie (section 3) still holds the grant and nothing else.
- **What a system grant carries.** Nothing. A system grant (amendments of 2026-10-25 and 2026-11-23) is minted by plugin code,
  never from a request body, binds no override, and its draft read answers no `overrides`.
  The frontend ignores `overrides` in any answer whose `meta.actor` is not `admin`.
  A report of the weight route is therefore always of the site's own theme and accents.
- **What the frontend does with it.** It applies the override to the draft route's responses for the grant that carries it, and to nothing else:
  a request without an admin grant never reads one, a public page and its cache never change,
  and every draft response stays `private, no-store`.
  A `theme` that is in none of its stores is answered with the problem `themeNotInstalled` once the grant is valid;
  a code theme the image was not built with is rendered from its data on the core's default slots,
  for the preview only, and the answer says activating it needs a rebuild (ADR-0009 section 4 still refuses to activate it).
  `accentOverrides` replace the saved ones for that response and go through the same resolution and contrast adjustment
  of ADR-0005 section 8, into the same `<style id="theme-overrides">`.
- **What does not change.** Tokens and grants stay random, opaque, single use for a token, 60 seconds and 15 minutes,
  bound and hashed as section 3 says. No message of section 4 carries an override, so the envelope's `v` does not move,
  and the frame and the admin keep the schemas of `contract/preview.ts`.
  Every refusal of a token or a grant is still the same 404, `frame-ancestors` relaxes only as section 5 says,
  and revocation is unchanged.
- **Cost.** Each candidate value is a new token, an exchange and a reload of the frame, within today's limits
  (20 tokens a minute per admin user, 60 exchanges a minute per API token):
  the customizer asks for a token when the editor stops changing a value, not on every change.
  Raising those limits is not added.
- **Not added.** An override in a URL, a cookie or a message; an override a system grant carries;
  overrides of any other role, of the display font, the default mode or region options;
  installing a theme from a preview; a change to an override during a grant's life.
- **Implementation.** CMS first (standard, section 6), in follow-up tasks:
  `micelio-plugin-core` takes the overrides on the token route, stores them, copies them to the grant,
  and answers them on the exchange and the draft read;
  `micelio` renders with them (bogd3v/micelio#736 for the theme, bogd3v/micelio#737 for the accents).
  The plugin's tests must show that each override is stored with the token and answered by the exchange and the draft read,
  that a body outside the grammar is refused, that a token without one answers none,
  and that a system grant answers none; the frontend's, that an override changes only the draft response of the grant that carries it
  and is ignored on any answer whose actor is not `admin`.

**Amendment (2026-12-16, [bogd3v/micelio#898](https://github.com/bogd3v/micelio/issues/898)):
a block is addressed by its `blockId`, and an item by its `itemId`.**
Section 4 addresses a block by position and catalogue id, because Strapi may recreate component ids on save.
Since bogd3v/micelio-cms#440 every block and every repeatable item has an id that a save keeps
(`blockId` and `itemId`, [ADR-0018](0018-blocks-as-a-contract.md), amendment of 2026-11-12),
and amendment A7 of that record left addressing by them to this one.
By position, a selection does not survive a reorder, a group of [ADR-0022](0022-page-composition.md)
cannot be pointed at as one thing and a per-block check has nothing durable to hang on.
This amendment changes the address of section 4 and of the amendments of 2026-11-02, 2026-11-04 and 2026-11-06,
and adds one attribute to the markers of section 5.
It moves no code. The records above are not rewritten.

- **The address of a block.** `{ zone, blockId, index, block, version }`.
  `blockId` is the block's own, in the draft the frame shows.
  The receiver finds the block of `zone` that carries it and checks that its catalogue id is `block`;
  `index` does not take part in the search, so a block the admin has moved and not saved yet is still found.
  A `blockId` that no block of the zone carries, or whose block is of another kind, drops the message
  (for `micelio:run`, a `blockId` that the draft's data does not have answers `notRunnable`):
  it is never retried by position, or a message for a deleted block would reach its neighbour.
  A reference to a reusable block is addressed by the `blockId` of the reference in the page,
  never by the target's, which is the same wherever the target is shown.
- **The address of an item.** `itemId`, inside the block the address names:
  next to `item` in `micelio:select`, `micelio:hover`, `micelio:selected` and `micelio:hovered`,
  and next to `index` in the `items` of `micelio:blocks` and of `micelio:patch`.
  It is found as a `blockId` is, among the items of that block, and an `itemId` that is not there
  drops the message (a patch is refused whole).
  `blockId` and `itemId` address content and are never writable by a patch.
- **The gap.** `micelio:insertGap` gains `afterId`, the `blockId` of the block the gap opens after,
  found as above. `after` stays for a block with no id, and `after: null` is still the top of the zone.
- **The fallback.** A block that has no `blockId` in the draft the frame shows
  (content the boot migration of `micelio-cms` has not reached) is addressed by `{ zone, index }`,
  with `block` and `version` as section 4 has them.
  An item with no `itemId` is addressed by its position in its block.
  An id that two blocks of the zone, or two items of a block, share counts as no id.
  The fallback is for those and for nothing else:
  the frame drops an address without a `blockId` at a position whose block has one,
  and the admin sends no message for a block that the saved draft does not have, such as one it has just inserted.
- **The `version` check does not change.** A message whose `version` is not the `updatedAt` of the draft the frame shows
  is dropped, with an id or without. A selection survives a save because the admin keeps the `blockId`
  and selects it again, with the new `version`, after the next `ready`.
- **Markers.** `data-myc-block` keeps the catalogue id and `data-myc-index` the position.
  A second internal attribute, `data-myc-id`, carries the instance id:
  the `blockId` on the root of a block and the `itemId` on the root of an item, and nothing on either without one.
  It is written as the amendment of 2026-11-02 writes the others, in the browser and on a page shown in the admin's frame only.
  It is not a public hook of [ADR-0005](0005-theme-contract.md), it never appears in public or cached HTML,
  and the `theme:check` rule of section 5 covers it when that rule exists.
- **A group** is addressed by its `groupId` ([ADR-0022](0022-page-composition.md), section 2),
  as a selection of its members: `{ zone, groupId, version }`, with no `item`.
  Only `micelio:select` and `micelio:hover` take it, and their answers carry it back,
  with a `box` that encloses the boxes of the members; `reveal` brings the first member into view.
  The members are the blocks whose `group` key has that `groupId` in the draft the frame shows,
  and a `groupId` that none has drops the message.
  A group gains no marker and no entry of its own in `micelio:blocks`,
  a click in the frame still selects a block, and a patch, a gap, a render mode and a run still name one block.
  This replaces "the group is not an address" in section 3 of ADR-0022;
  what that record decides about storage and rendering does not change.
- **The protocol version is raised to `2`.** It changes how a receiver resolves an address,
  which is a change of meaning, so section 4 gives it a new `v`.
  Everything above is `v: 2`; a `v: 1` message is what it is today and carries no `blockId`, `itemId`, `afterId` or `groupId`.
  `ready` and `load-draft` do not change and keep the `v: 1` envelope, so any two releases can meet:
  the frame lists `[1, 2]` in the payload of `ready`.
  An admin that speaks 2 and reads 2 there sends its first message with `v: 2`:
  `micelio:select`, with `address: null` when nothing is selected.
  Until the frame accepts a `v: 2` message it speaks 1; from then until it reloads it speaks 2,
  starting with a new `micelio:blocks` if the page has blocks. A reload starts at 1 again.
- **Different versions.**

| Admin | Frontend | What they do |
| --- | --- | --- |
| Speaks 2 | Speaks 2 | Address by `blockId` and `itemId`, with the fallback above |
| Speaks 2 | Speaks only 1 | The admin reads `[1]` in `ready` and speaks 1: by position, as today. A group is selected one member at a time |
| Speaks only 1 | Speaks 2 | The admin reads 1 in `ready` and speaks 1. No `v: 2` message arrives, so the frame never leaves 1: by position, as today |
| Speaks only 1 | Speaks only 1 | As today |

  No pair needs the other side upgraded first, so this is not a breaking change.
  When the two share no `v`, section 4 decides, as before.
  The admin keeps speaking the previous MINOR's `v` (section 4) and the frontend keeps answering `v: 1` for one release line;
  dropping 1 on either side is a change of its own.
- **Options considered.** *`blockId` as an optional field of `v: 1`*, which section 4 would call a MINOR:
  an older receiver ignores the field and acts on `index`, while the sender believes it named a block,
  so after an unsaved reorder it would outline or patch the wrong one. Rejected.
  *The id alone, without `index` and `block`*: two fields less, and the fallback would need a second shape of address
  and the receiver would lose the check of the block's kind. Rejected.
  *A group as a list of its members' `blockId`s*, with no address of its own:
  no new shape, but the frame could not tell a selected group from several selected blocks,
  and a member with no id could not be in it. Rejected.
- **Trade-offs.** Both sides carry two ways to resolve an address while `v: 1` is spoken,
  and the frame holds one bit of state per load, the `v` it speaks.
  An id repeated by mistake falls back to position, with the weakness this amendment removes elsewhere.
- **Follow-ups**, in the epic bogd3v/micelio-plugin-core#215:
  - The implementation in `micelio-plugin-core` and `micelio`:
    `feat(preview): address a block by blockId, with the position as fallback` (bogd3v/micelio-plugin-core#211).
    The messages in `contract/preview.ts` with `PREVIEW_PROTOCOL_VERSION` at `2`, the builder's selection by id,
    and in the frontend `data-myc-id` and both versions of the messages.
  - The per-block checks:
    `feat(builder): per-block checks in the panel: accessibility, reduced motion, keyboard, third parties`
    (bogd3v/micelio-plugin-core#212), which anchors each check to a `blockId`.
