# ADR-0009: Theme delivery at runtime, the theme store

**Status:** Accepted
**Date:** 2026-10-19
**Deciders:** Micelio maintainer
**Amends:** [ADR-0008](0008-theme-registry.md) (decisions 1, 3, 6, 7 and 10, option G, Trade-offs, Out of scope), [ADR-0005](0005-theme-contract.md) (sections 2, 3, 4 and 8) and [ADR-0004](0004-hash-based-csp.md) (theme assets)

## Context

[ADR-0008](0008-theme-registry.md) moves themes out of the repository but keeps them inside the build: "a different theme always means a different build" (decision 6), and loading themes at runtime is out of scope. Hosting many sites, and letting an admin change the theme from Strapi, need the opposite: one image, already built, that serves any published theme that ships no code. This record is #399 of epic #316 (milestone "Micelio · Temas en runtime", done when one image starts with two different themes and no rebuild).

What reaches a page today, all at build time, from `modules/theme/`:

- `css.ts` writes `#build/micelio/settings.css`, `components.css`, `theme.css`, `sections.css` and the `layout-*.css` and `pages-*.css` of the active variants, which `app/assets/css/main.css` imports at fixed positions, so Lightning CSS bundles them into the entry stylesheet in the layer order of ADR-0005 section 3 (`myc.reset, … myc.theme, myc.animations, myc.utilities`).
- `data.ts` writes `#micelio/theme`, `#micelio/theme-mermaid`, `#micelio/build-theme` and `#micelio/theme-palette`; `display-fonts.ts` writes `#micelio/display-fonts`. About a dozen files of `app/` and `server/` import them.
- `assets.ts` copies `fonts/` to `/fonts/` and `images/` to `/theme/images/` (served with `STATIC_CSP`); `slots.ts` registers one component per slot; `layout/variants.ts` registers only the active variant of each region; `modes.ts` puts the init script (`init-script.mjs`) in `app.head`, built from the active theme's modes.
- `server/plugins/runtimeConfigCheck.ts` stops the boot when `NUXT_PUBLIC_THEME` differs from the build (`themeMismatch`).

Much already runs per request: `server/plugins/themeMode.ts` writes the `<html>` attributes, the font preloads and `<style id="theme-overrides">` in `render:html`, and `server/plugins/contentSecurityPolicy.ts` hashes the inline scripts of every response ([ADR-0004](0004-hash-based-csp.md)). The `theme:*` scripts (`theme:check`, `theme:new`, `theme:schema`, `theme:reference`) read `themes/` and the contract (`modules/theme/contract.ts`, `app/theme/hooks.json`); #309 and #310 add `theme:pack`, `theme:add` and `theme:pull`.

Bogotá (7 slots) and the starter (1 slot) ship code. Micelio is pre-1.0 ([ADR-0010](0010-semantic-versioning.md)): the breaking changes below need the `!`, a `BREAKING CHANGE:` paragraph and upgrade notes, and no deprecation period.

## Decision

Decisions marked **(epic)** were taken on 2026-10-08 in #316 and are recorded here, not reopened. Decisions marked **(2026-10-19)** were taken by the maintainer in the review of this record: the two digests and the unset deployment store (section 1), the checks and the path charset at install (section 2), and who may change the theme (section 3). The rest is proposed by this record; what it leaves open is under "Open questions".

### 1. Three places

1. **Source**: the theme's repository (`bogd3v/micelio-themes` for official themes).
2. **Registry**: `ghcr.io/bogd3v/micelio-themes/<id>:<version>` and its `index` (ADR-0008). It distributes; the browser never reaches it.
3. **Theme store** of the deployment **(epic)**: a directory that holds each installed theme keyed by digest, validated and compiled. The site serves it on its own origin under `/_t/<digest>/` (not `/_theme`, which is the specimen page), so a page makes no third-party request and the CSP needs no new origin.

**Two digests.** The package digest (`sha256:` of the `.tgz`) identifies what was published and pinned. The `<digest>` of `/_t/<digest>/` is the digest of the **compiled output**: a hash of the package digest and the **compile key**, which covers the core build id, the Lightning CSS version and targets, and the version of the theme compiler (and its message compiler). A core upgrade therefore gives new URLs, and an `immutable` file never changes under one URL. Each compiled entry records both digests. The compiled digest is a hash of inputs, so compilation is deterministic (gzip with mtime 0, a stable order of files and rules), and a test compiles twice and compares the manifests.

**Integrity, and who may write a store.** Each compiled entry carries a manifest with the sha256 and size of every file it holds. The manifest guards against corruption, not against whoever can write the store: write access to a deployment store is trusted like the image, so the store is writable only by the installer's uid, and a hosted shared store is read-only to every site. Next to each compiled entry the store keeps the verified package and its attestation bundle, keyed by package digest. An entry counts as installed only when its package digest equals the pin and the bundle verifies offline (section 3), and then its manifest verifies; an entry that fails is never used in part (section 6). The `/_t/` handler serves the bytes verified when the entry was loaded, held in memory (at most 4 MiB per entry), never a fresh read by path. The built-in store is anchored by the image's own signature (`docs/operate/verify-image.md`).

An image carries a read-only **built-in store** with the themes of its `themes.lock.json`, filled by `theme:pull -- --frozen` before `nuxt build`. A deployment may add a writable **deployment store** (`MICELIO_THEME_STORE`). Unset, there is no deployment store: only built-in themes activate, the server installs nothing and logs one warning at boot, which says that `MICELIO_THEME_INSTALL` has no effect without a store. The Compose files gain an optional volume for it. A theme is looked up by compiled digest in the built-in store, then in the deployment store; equal digests mean equal bytes, so the order cannot change a page.

### 2. Install

One function, `installTheme(source)` (#400, proposed in `modules/theme/install/`): **check the pin** → **pull** (the client of #310) → **verify** (section 3) → **safe unpack** (`modules/theme/registry/unpack.ts`, #309) → **validate** (the contract validator, split from `nuxt/kit` so it runs in Nitro and in plain Node, and the error-level checks of `theme:check`, the contrast matrix and the static budgets **(2026-10-19)**, because the registry of a fork may not run admission) → **compile** → **atomic write**. Nothing from a package is executed, imported, required or evaluated, at install or later. Its callers are `theme:pull`, the static builder (#315) and the Nitro server (#403).

**The pin is checked first.** Before any request or file system call, `themeId` matches `^[a-z0-9]+(-[a-z0-9]+)*$` with 1 to 64 characters (stricter than `THEME_ID` in `modules/theme/contract.ts`, which #309 tightens to match), `themeVersion` is strict semver without build metadata and at most 128 characters, and `themeDigest` matches `^sha256:[0-9a-f]{64}$`. The OCI reference is built only from these validated parts. A store path comes only from a validated digest and is checked, after resolution, to sit inside the store root. An invalid pin is logged and ignored, and the current theme stays.

**Safe unpack** (#309) accepts only:

- a compressed size under a cap checked before decompression, and a decompression ratio limit; trailing data or extra gzip members fail;
- regular files and directories (no symlinks, hard links, devices, FIFOs or sparse files), with names checked after pax and GNU long-name headers;
- no duplicate names, also after case folding and Unicode normalisation; path segments in `[A-Za-z0-9._-]`, none starting with a dot **(2026-10-19)**, none ending with a dot, none a Windows device name (`con`, `nul`, `aux`, `prn`, `com1` to `com9`, `lpt1` to `lpt9`, in any case, with or without an extension), each at most 255 bytes, with caps on depth and on the length of the whole path; directories count toward the 200 entries of ADR-0008;
- byte and JSON-depth caps on `theme.json` and the manifest, and a magic-byte check for woff2, png, jpg, webp, avif and gif.

**Verified bytes are the bytes used.** The digest is computed over the exact bytes unpacked: the same buffer, or a file created exclusively in a private `0700` temporary directory on the store's file system. Nothing is re-read by path after verification. One install per digest runs at a time, behind a lock file that the replicas of a shared store share; the lock records its owner and has a lease equal to the install timeout, and temporary directories are removed at boot. `O_EXCL` locks are unreliable on some network file systems, so #400 documents which file systems a shared store supports. The final directory is written by renaming the temporary one, and an existing one counts as installed only by the rule of section 1.

**Isolation.** A server install runs in a child process (`fork`) with `--max-old-space-size` and a `SIGKILL` at a wall-clock timeout, and at most one runs at a time. A `worker_thread` is not enough: `resourceLimits` cap only the V8 heap, and `terminate()` cannot interrupt a synchronous native call such as Lightning CSS (option H). A test compiles the largest stylesheet the caps allow and records its time and memory.

**`code` is decided from the unpacked files**, never from the manifest, and case-insensitively: any file outside the data-only allowlist of ADR-0008 decision 1 (as amended in section 10) makes the package a code theme, and so does a `.vue`, `.ts`, `.mts`, `.cts`, `.js`, `.mjs`, `.cjs`, `.jsx`, `.tsx` or `.wasm` file anywhere. The allowlist's directory names match exactly, in lowercase.

**Compiling at install (epic)** produces, per package and compile key:

- `theme.css`: `fonts.css`, `font-fallbacks.css`, the role tokens (`tokens.mjs`), the mode-switch rules (`buildSegmentedCss`), the theme's `theme.css` and, for a code theme built into an image, its slot CSS, each in its named layer and lowered by Lightning CSS with the core's targets;
- `sections.css`, separate as today (only pages that render sections load it);
- `runtime.json`: id, version, both digests, contract, `code`, modes, fonts and preloads, images, layout, the display-family data, the palette and contrast rules (`palette.ts`), and the `theme.*` messages;
- `fonts/` and `images/` with the current allowlists, gzip and brotli next to each text file, and the integrity manifest.

**URLs.** A theme's source may use `url()` only towards `/fonts/…` and `/theme/images/…` (`css-rules.ts`, unchanged). The compiler rewrites them to `/_t/<digest>/…` on the parsed CSS tree, not on text, and a URL left unrewritten fails the install. The page CSP keeps allowing only `'self'` and the Strapi and media hosts.

**Messages.** Install rejects message keys outside `theme.`. The compiler emits an AST only, never JavaScript; the AST is validated on load (known node types, no `__proto__`, `constructor` or `prototype` keys, size caps). Theme messages never render through `v-html`.

**After a core upgrade.** Compiled output is tied to the compile key, and a new image builds its built-in store. In a deployment store, the active and last good themes are compiled again for the new key from their kept, verified packages, at boot, in the install process above, before the readiness check reports ready; these compiles do not count toward the install rate or the store cap. Entries of several compile keys may coexist, and the cleanup command removes the keys no image uses (open question 3). A hosted platform compiles a new key centrally before it rolls out the image that uses it.

### 3. Who may install, and the trust model

**(epic)** The Nitro server may install themes itself, behind a switch (proposed `MICELIO_THEME_INSTALL`) that is **on by default**. A hosted platform turns it off and installs centrally into a shared, read-only store. With the switch off, only themes already in a store activate; a missing one is reported, never downloaded.

What a server install enforces (#403, reviewed by the `security` agent). A failed check is a refused install, never a warning:

- **One registry**: only `MICELIO_THEME_REGISTRY` (ADR-0008 decision 3), which falls under `insecureUpstream` ([ADR-0011](0011-refuse-plain-http-upstreams.md)). More than one registry per instance is out of scope.
- **Verification of every package**, not only official ones: (a) the registry index lists `<id>@<version>` with the same digest and status `published`, or `yanked` only when that digest is this site's active, last good or locked theme; an `incompatible` version is refused by the same rule, on purpose. (b) The provenance attestation of the publish workflow verifies offline against the expected signer identity, with the bundle's transparency-log inclusion proof and signed timestamp. (c) The index's own signature verifies. With a `MICELIO_THEME_REGISTRY` other than the default, the operator also sets the expected signer identity (section 9), or the server refuses to install.
- **Trust root and identity**: the default signer identity is a constant of the core: the issuer, repository, workflow path and ref of the publish workflow, matched exactly. The trust root (Sigstore `trusted_root.json`) ships in the image and is refreshed in every core release; when it no longer verifies a bundle, install fails closed with a message that names the upgrade. Revoking the publish identity takes a core release with a new root, and until then yanking in the index is the only kill switch. Signing the index with an identity separate from the publish workflow (open question 5) is decided in the amendment of 2026-10-20.
- **Pulling a theme off a site**: ADR-0008 has no index status that removes an already-installed theme from a site (`yanked` only stops new installs). This is a note for #312 and #400, not a decision of this record.
- **The pinned digest** (section 5) must equal the digest pulled; a blob is accepted only after its digest verifies.
- **Transport**: redirects only for blob `GET`s, only to `https`, with a hop limit, and `Authorization` is never forwarded across hosts. The token realm must be `https` and on the registry host or on an allowlisted host; the allowlist is a constant per known registry, not a variable. A redirect to a loopback, link-local or private address is refused after DNS resolution (the configured registry itself may be private). Every download has a total timeout.
- **Size caps** of ADR-0008 decision 1 (4 MiB unpacked, 1 MiB per file, 200 entries) and the unpack rules of section 2.
- **No code**: a server install refuses any entry under `slots/` or `templates/` and any other file that section 2 counts as code, whatever the manifest says (section 4).
- **Contract validation and the error-level checks of `theme:check`** (section 2); a theme that fails never reaches the store.
- **Limits**: the store has a cap on entries and on total bytes; at the cap an install is refused and logged, and a request never evicts anything. A failed pin is not retried before an exponential backoff, and installs are rate limited per hour. The backoff state lives in memory, keyed by a hash of the pin, in a bounded LRU: a restart resets it, and with N replicas the effective rate is N times the limit.
- **Off the request path**: install runs in the background, pages keep the current theme until the new one is in the store, and a registry outage changes nothing already installed.
- **Licensed versions**: a server install of licensed versions (ADR-0008 decision 9) is out of scope for this record.
- **What is logged and shown**: logs never contain registry tokens, licence keys or URL queries, and the rejection reason shown in the CMS carries no file system path.

**Who may change the theme (2026-10-19).** Only the CMS admin role (Super Admin), from the site settings in Strapi. Editor and Author cannot, and no API token can: the tokens of `api-tokens.ts` stay `find` only. Changing the theme is therefore a privileged permission, since it decides what the server downloads and installs, and it is documented as such in `docs/security.md` and in `micelio-cms`. bogd3v/micelio-cms#97 removes update of `site-setting.theme` from Editor and Author (a field permission if Strapi can restrict that field, otherwise update of `site-setting`) through an idempotent migration or bootstrap step, with tests of who can and who cannot change it (standard, section 9).

**Tiers (proposed, not yet confirmed by the user).** Which tiers of ADR-0008 decision 7 a server installs is open question 4.

### 4. Data-only and code themes

**(epic)** A package is a code theme when it ships `slots/` or `templates/` (ADR-0008 decision 1); the installer decides it from the unpacked files (section 2).

- A **data-only** theme activates at runtime on any image whose core implements its contract (#308).
- A **code** theme activates only on an image built with it: pinned in that image's `themes.lock.json`, its slots compiled in by the Nuxt build (#402). "Built with it" means the same id and package digest as the lock; another version of the theme is another theme.
- Activating a code theme the image was not built with is **rejected with a reason**. It never falls back to the core's default slots, so a theme looks the same on every image. A dynamic site keeps its current theme (#403); a static generation fails and the last good site stays published (#315).

Slots stay at build time until declarative slots exist (out of scope in #316).

### 5. The pin

**(epic)** The pin of a runtime theme is an **exact version plus its digest**, stored in Strapi: `themeId`, `themeVersion` and `themeDigest` of `site.theme` (bogd3v/micelio-cms#97). No ranges and no "latest": publishing an article must never change how a site looks. An empty `themeId` means the instance's default theme. The frontend checks the grammar of the three fields before using them (section 2), whatever Strapi validated. `themes.lock.json` stays the pin of what an image is built with (ADR-0008 decision 6).

### 6. How the core reads the active theme

- **`NUXT_PUBLIC_THEME`** becomes the instance's **default theme**: a bare id among the themes of the built-in store, used when the site settings name none. It is read at runtime; `themeMismatch` and its boot check go away (#401). A value that names no installed theme stops the boot with a message that names it (standard, section 5).
- **Active theme**: the server resolves `site.theme` into one server state that every reader uses (`/api/site` and the render hook), and keeps the last good theme on failure (#403). The site-settings cache (`siteCacheSeconds`) plus the install time bound how fast a switch is seen.
- **Data**: `runtime.json` replaces the `#micelio/theme*` virtual modules and the theme part of `#micelio/display-fonts`. It is parsed with a zod schema that uses the validator's grammars (ids in `[a-z0-9-]`, font file names, image paths, the message AST of section 2), after the integrity manifest verifies (section 1). Every value that reaches HTML is re-derived from that schema and escaped; today `server/plugins/themeMode.ts:31` and `server/utils/displayFonts.ts:111` interpolate build-time constants as they are, which is no longer safe once the values come from a store. An entry that fails either check is never used in part: it is logged, the last good theme or the default stays, and nothing of it is served under `/_t/`. The client gets the parsed data in the payload. Theme messages are merged per request, never sharing message objects between requests (#401).
- **CSS**: the compiled theme CSS leaves the entry bundle and is linked from `render:html`. Lightning CSS drops the `@layer` order statement when it bundles every layer (ADR-0005 section 3), so the statement goes **inline, first in `<head>`**, as a `<style>` before any stylesheet.
- **Layout variants**: all ten variants (`app/theme/layout/<region>/`) are in the build, and the component and the CSS of each load only when the active theme uses it (#402). The `:root` and `html` rules of the header variants (`--myc-header-h`, `scroll-padding-top`) move under an attribute on `<html>`.
- **Slots**: the slots of every code theme in the lock are compiled in and chosen by the id and package digest pinned in the image's `themes.lock.json`, never by the `/_t/` digest or by anything in a store. Any other theme renders `app/theme/defaults/` (#402).
- **Init script (epic)**: theme-independent. It reads the modes from an attribute on `<html>` that `themeMode.ts` writes, and stays in the build-time head, because the render hook runs after the CSP has hashed the scripts.

### 7. Static and landing modes

The builder reads `site.theme` with the read-only `build` token before `nuxt generate`, checks the pin (section 2), installs the pinned theme with `installTheme()` and copies `/_t/<digest>/` into the output (#315). An empty `themeId` uses the builder's default. An unknown id or version, a digest mismatch, a failed verification, or a code theme the builder image lacks fails the generation with a message that the rebuild webhook surfaces, and the last good site stays. The resolved id, version and digests are written into the output for audit. `/_t/*` joins the immutable paths of `_headers` (`app/helpers/staticBuild.ts`) and gets a sandbox rule like `/_media/*`. A landing is a static build with a content profile ([ADR-0006](0006-site-modes.md)) and resolves the theme the same way.

### 8. Cache and CSP

- **`/_t/<digest>/**`** is served by a Nitro handler from the stores (#401). It validates the digest grammar and serves only the digests the site has active, last good or locked (see open question 6). It serves only files listed in that entry's integrity manifest, through a map lookup, never by joining the request path. The content type comes from a fixed table of extensions (CSS with `charset=utf-8`). Every response has `nosniff` (`SECURITY_HEADERS`) and the `STATIC_CSP` that `/fonts/**` and `/theme/images/**` have today, and `Cache-Control: public, max-age=31536000, immutable`. A precompressed file is sent only when negotiated, with `Vary: Accept-Encoding`. An unknown digest and an unknown file get the same 404.
- **Pages** ([ADR-0001](0001-isr-without-cdn.md)): ISR stores HTML that names the theme's stylesheet, preloads and attributes, so a switch purges the page cache and the cache key includes the theme digest, and a render in flight cannot store the old theme again (#403).
- **CSP** ([ADR-0004](0004-hash-based-csp.md)): no new origin, since `/_t/` is `'self'`. `script-src` keeps its shape: the theme-independent init script has one hash per core build instead of one per theme build. The inline `@layer` statement and `#theme-overrides` are styles, allowed by `style-src 'unsafe-inline'`; if `style-src` is tightened they get hashes in the same `render:html` hook. Static builds keep one policy for every page.
- **#313 (epic)**: the byte-identical init script and CSP hash of ADR-0008 decision 10 are no longer required. Zero visual diff and the same budgets prove BogDev unchanged; the init script and its hash change once, in #401.

### 9. Operator interface (standard, section 6)

| Variable | Meaning | Change |
| --- | --- | --- |
| `MICELIO_THEME_STORE` (proposed) | Directory of the deployment store; unset, only built-in themes activate (section 1) | New, optional |
| `MICELIO_THEME_INSTALL` (proposed) | Whether the server may install themes; on by default | New, optional |
| `MICELIO_THEME_REGISTRY` | The one registry the server and the clients pull from (ADR-0008) | Also read at runtime |
| `MICELIO_THEME_REGISTRY_IDENTITY` (proposed) | The signer identity expected for the attestations and the index of a non-default registry; without it the server installs nothing from that registry | New, required with a non-default registry |
| `NUXT_PUBLIC_THEME` | The instance's default theme, read at runtime | Changed meaning: `!` and upgrade notes |

The Compose files gain an optional volume for the deployment store. Each goes in `.env.example` and `docs/operate/configure.md` in the pull request that introduces it.

### 10. What this record amends

The amended records are not rewritten; each gets a pointer amendment.

- **ADR-0008 decision 1**: the allowlist gains what Bogotá ships and the list omits: `slots/*.css`, `slots/*.ts`, `fonts/*.txt` and subfolders of `images/` (`images/**`, the types of `IMAGE_FILE` in `modules/theme/assets.ts`).
- **ADR-0008 decision 3**: "the same storage is what serving themes at runtime would use later" no longer holds: the browser reaches only the site's own store (section 1).
- **ADR-0008 decision 6**: "a different theme always means a different build" and "the pin is not stored in Strapi for dynamic images (the theme must be known before Nuxt builds)" hold only for code themes. A data-only theme's pin is in Strapi, exact (section 5), and the builder takes it as stored instead of resolving it.
- **ADR-0008 decision 10**: the byte-identical init script and CSP hash are dropped; `NUXT_PUBLIC_THEME` changes meaning (section 9); "only the active theme reaching the bundle" becomes "no theme CSS or data in the bundle, only the slots of the locked code themes".
- **ADR-0008 decision 7**: a server install adds the checks of sections 2 and 3 (pin grammar, index, attestation and index signature for every tier, unpack rules, no code).
- **ADR-0008 option G**: its cons no longer hold for data-only themes: the CMS stores the digest and no build needs the theme.
- **ADR-0008 Trade-offs and Out of scope**: a dynamic site changes a data-only theme without a rebuild; loading themes at runtime is in scope for data-only themes, and declarative slots stay out.
- **ADR-0005 section 2** (#237 amendment): the init script is no longer generated from the active theme's modes.
- **ADR-0005 section 3** (#237 amendments): theme CSS is a separate stylesheet, and the order statement is inline in `<head>`.
- **ADR-0005 section 4**: the active theme is chosen at runtime, role CSS is generated at install, fonts and images are served under `/_t/<digest>/`, and the boot check against the build goes away.
- **ADR-0005 section 8** (#239 amendment, "the build bundles one theme"): a `themeId` that names a data-only theme in a store, or one the server may install, activates it.
- **ADR-0004**: `/_t/**` joins the asset policy; no new script hash or origin.

## Options considered

### A. Compile at install into a store keyed by digest (chosen, epic)

| Dimension | Assessment |
| --- | --- |
| Hosting | One image for every site; the theme is data next to it |
| Privacy and CSP | Same origin, content-addressed, immutable; no new CSP source |
| Cost | Lightning CSS and the message compiler in the runtime image; one compile per package and core build |
| Trust | No code runs from a package; code themes keep the build-time path and the review of ADR-0008 decision 7 |

### B. A prebuilt image per theme (ADR-0008 as written)

**Pros:** nothing new at runtime. **Cons:** one image per theme and core version; an admin's change in Strapi is a build and a deploy; a hosted platform would run one build per site.

### C. Bundles compiled at publish time, one per core version

**Pros:** no compiler in the runtime image. **Cons:** compiled output is tied to the core build, not to its version, so every core release, patches included, would republish every theme, and a fork or a self-built image would find no bundle for its build.

### D. Bundle every installed theme into the build

**Pros:** no store. **Cons:** every theme's CSS on every page breaks the CSS budget (21.1 KB per dynamic page, of which Bogotá sends 21.0 KB today), and adding a theme is still a rebuild. Already rejected in ADR-0005 (#239 amendment).

### E. Compile slots at runtime

**Pros:** code themes would activate on any image. **Cons:** compiling and running a third party's Vue in SSR on demand, with `@vue/compiler-sfc` and Vite in the runtime image, outside the review of ADR-0008 decision 7 and outside the `'self'` chunks the CSP trusts. Slots stay at build time until declarative slots exist.

### F. Fall back to the default slots for a code theme the image lacks

**Pros:** every theme "works" everywhere. **Cons:** the same theme looks different on different images. Rejected (epic).

### G. Serve themes from the registry or a CDN

**Pros:** no store. **Cons:** a third-party request on every page (standard, section 9), a new CSP origin, and the registry in the path of every visitor.

### H. Install in a `worker_thread` with `lightningcss-wasm`

**Pros:** no child process, and the memory of the WebAssembly instance is bounded. **Cons:** slower, and a second build of Lightning CSS to pin, whose output must stay identical to the native one the core build uses (the compile key). Recorded as the alternative to the child process of section 2.

## Trade-offs

- The runtime image grows. New production dependencies, each justified in #400 or #403 as the standard, section 10, asks: `lightningcss` (its Linux x64 binary is 9.6 MB in `node_modules`, MPL-2.0) and `@intlify/message-compiler` (540 KB, MIT), devDependencies today; an OCI client, unless the `fetch` client of #310 suffices; and a sigstore verifier for the offline attestation check. A WASM or native verifier is pinned exactly.
- A writable store is state: a volume to keep or rebuild, shared or per replica, and a cache to clean.
- The theme CSS becomes a second stylesheet request. With 0.1 KB of CSS margin on Bogotá's dynamic pages, any byte the split adds has to fit, or the baseline moves with numbers in `docs/performance.md`.
- The server downloads what a CMS field names. The checks of sections 2 and 3 are what keep that safe, and each needs its own tests.

## Consequences

- **#308** (`modules/theme/constants.ts`, `contract.ts`, `validate.ts`, `docs/themes/contract-changelog.md`): contract minors decide whether a store theme activates on a core.
- **#309** (a `theme:pack` script in `scripts/`, `modules/theme/registry/unpack.ts`, `modules/theme/contract.ts`, `dist/themes/`): the amended allowlist and `code` in the manifest.
- **#310** (`modules/theme/registry/`, `themes.lock.json`, `Dockerfile`): `theme:pull` also fills the built-in store.
- **#400** (`modules/theme/install/` with its `types.ts` and `constants.ts`; the split of `validate.ts`, `contract.ts`, `data.ts`, `hooks.ts`, `tokens.mjs`, `palette.ts` and `modes.ts`; `package.json`; `.env.example`, `docs/operate/configure.md`, `docs/security.md`, `docs/themes/`): `installTheme()` and the store.
- **#401** (`server/plugins/themeMode.ts`, `server/plugins/runtimeConfigCheck.ts`, `app/helpers/runtimeConfig.ts`, `modules/theme/init-script.mjs`, `css.ts`, `data.ts`, `assets.ts`, `display-fonts.ts`, `app/assets/css/main.css`, `app/components/section/SectionRenderer.vue`, `server/utils/theme.ts`, `displayFonts.ts`, `site.ts`, every consumer of `#micelio/theme`, a route for `/_t/` under `server/routes/` with its entry in `server/openapi/`, `scripts/perf/`): the core reads the theme from the store.
- **#402** (`modules/theme/layout/variants.ts`, `modules/theme/slots.ts`, `app/theme/layout/`, `app/theme/defaults/`, `app/pages/blog/index.vue`, the header variants' CSS): variants and slots chosen at runtime.
- **#403**, **#315**, **#313** and bogd3v/micelio-cms#97 follow sections 4 to 8.
- **#403** (`docs/security.md`) and **bogd3v/micelio-cms#97** (its `SECURITY.md` and the token and role documentation) record that only the Super Admin role may change the theme (section 3). #97 removes update of `site-setting.theme` (or of `site-setting`, if Strapi cannot restrict the field) from Editor and Author through an idempotent migration or bootstrap step, grants it to no API token, and adds the tests of who can and who cannot change it.
- **`docs/security.md`**, updated by #400, #401 and #403 as each lands: the theme entries at lines 184 (init script), 190 (build-time, operator-trusted inputs), 191 (Strapi theme overrides), 192 (`/theme/images/`), 193 (theme messages), 195 (startup check), 196 (`/fonts/`) and 198 (trust model), and the ASVS rows whose judgement changes: V1.3.5, V1.3.6, V1.3.7, V5.1.1, V5.2.1 to V5.2.3, V5.3.1, V5.3.2, V8.4.1, V12.3.1, V13.1.1, V13.2.4, V15.1.2, V15.2.2, V15.3.2 and V16.5.3.

## Amendments

**Amendment (2026-10-20, #310): the layout of the registry as the client reads it.** Open question 5 is answered as recommended: the index is signed by its own workflow identity. The artifacts of `ghcr.io/bogd3v/micelio-themes` are plain OCI image manifests with one layer: a package is `<id>:<version>` (layer `application/vnd.micelio.theme.package.v1.tar+gzip`, the `.tgz`, so the layer digest is the package digest of the pin); the index is `index:v1` (layer `application/vnd.micelio.theme.index.v1+json`; `v1` is the format version); the attestation of each is a manifest at the same name with the tag suffixed `.att` (`<version>.att`, `v1.att`) whose one layer is a Sigstore bundle (`application/vnd.dev.sigstore.bundle.v0.3+json`). A bundle is self-authenticating, so its tag being mutable can only deny service, never forge trust, and the registry needs no Referrers API (GHCR does not offer it everywhere). The signed statement is a SLSA provenance (`https://slsa.dev/provenance/…`, as `actions/attest-build-provenance` writes) whose subject digest is the sha256 of the `.tgz` or of the index document. The index document is `{ "version": 1, "themes": { "<id>": { "versions": { "<version>": { "digest", "contract", "license", "tier", "distribution", "status", "code", "report"? } } } } }` (`modules/theme/registry/registry-index.ts`; #312 writes it). `index` is therefore not a usable theme id. The signer identities are constants of the core (`DEFAULT_SIGNER` in `modules/theme/registry/constants.ts`): issuer `https://token.actions.githubusercontent.com`, packages `https://github.com/bogd3v/micelio-themes/.github/workflows/publish.yml@refs/heads/main`, index `https://github.com/bogd3v/micelio-themes/.github/workflows/sign-index.yml@refs/heads/main`. `MICELIO_THEME_REGISTRY_IDENTITY` is `issuer=<URL>,package=<URL>[,index=<URL>]`. Verification uses `@sigstore/verify`, `@sigstore/bundle` and `@sigstore/protobuf-specs` (Apache-2.0, exact versions) with a trusted root committed in the repository. #312 must publish to this layout, and #313 and #400 build on it.

**Amendment (2026-10-28, #312): how the registry is written, who signs, and the kill switch.** The index is written by `theme-push-bundle.yml` and signed by a job of `bogd3v/micelio-themes/.github/workflows/sign-index.yml`, apart from the job of `publish.yml` that attests packages (ADR-0008 section 4 said the publish workflow writes it). The maintainer decided on 2026-10-28 that `DEFAULT_SIGNER` stays: a Sigstore certificate names the file that defines the signing job, so the core's reusable workflows (`theme-publish.yml`, `theme-index-prepare.yml`, `theme-push-bundle.yml`) pack, gate, push and edit the index but sign nothing, and the two `micelio-themes` files hold the only signing jobs (templates: `docs/themes/registry-workflows/`). The signing job of the index runs in the protected environment `theme-index`. The index is prepared from the package in the registry, whose attestation is verified as a client does, and accepted only as a valid successor of the index it replaces (new official versions, `published` to `yanked`); the bundle is verified against `DEFAULT_SIGNER` before it is pushed. Yank is a run of `sign-index.yml` because the core pins one index identity. An index entry gains the optional `yank` (`reason`, `at`); `themes/registry-index.schema.json` is generated from the client's schema. Answers to the notes of the section "Pulling a theme off a site": yank stays the only kill switch until a core release rotates the trust root, ADR-0008 gets no status that pulls an installed theme, and `incompatible` being refused by the `published` rule is intended. Publishing also requires the manual accessibility record (standard, section 9): `status: failed` blocks, `partial` does not. Renaming those two files or moving them off `main` changes the trust root and takes a core release.

**Amendment (2026-10-20, #399, accepted): names and limits as implemented by #400.** The record is accepted as written, with these corrections to its proposals; the code is in `modules/theme/install/` and `docs/themes/theme-store.md` describes it.

- `MICELIO_THEME_STORE` and `MICELIO_THEME_INSTALL` are no longer proposed: `readInstallConfig()` reads them. The store is an absolute path (a relative one stops the boot) and the switch takes `true`, `false`, `1` or `0` (any other value stops the boot). With no store, nothing is installed whatever the switch says, and one warning is logged at boot.
- The digest of a compiled entry is 64 lowercase hex digits without the `sha256:` prefix, so it is a clean URL segment and folder name. The store is `<root>/v1/entries/<digest>/`, with the kept packages in `<root>/v1/packages/<package hex>/` and staging in `<root>/v1/.tmp/`.
- A compiled entry holds at most 4 MiB of files, not counting the gzip and brotli copies; a loader keeps at most twice that in memory. The compile key covers the core build the caller names, the compiler version, the versions and targets of Lightning CSS and the message compiler, and the contract.
- The install process has an empty environment, a 256 MiB heap and a 60 s `SIGKILL`, one install at a time. `lightningcss` and `@intlify/message-compiler` are production dependencies; `@vue/compiler-sfc` is loaded only to check a slot.
- Boot recompilation is `recompileStored()`: it uses only the kept, re-verified package and never reaches a registry. `pruneStore()` removes entries of other core builds and unused packages (open question 3 stays open for the command and the numbers).
- Left to later issues: the callers at boot and the built worker (#403), the `/_t/` route, the runtime data, the CSS split and dev hot reload (#401).

**Amendment (2026-10-20, #399, accepted): answers to the open questions.** The maintainer answered the five questions that were open, all as recommended; the implementing issues build on these answers.

1. **Variant CSS** (#402): the core's CSS for the layout variants the theme chose is compiled into the theme's stylesheet at install, in `myc.layout` and `myc.pages` after the core rules of each layer as today. A page makes one theme request and loads only its variants.
2. **Images through IPX** (#402): the built-in store joins `image.dirs` for code themes (Bogotá's `ThemeHero`). The images of a data-only theme are plain files served from `/_t/<digest>/images/`; they do not go through IPX.
3. **Store cleanup and limits** (#403): the active, last good and locked themes are never removed, and anything else (compile keys no image uses included) only by a command; a request never evicts. Measured on the compiled entries of `bogota` (863,236 bytes in 30 files, 904,522 with the gzip and brotli copies) and `starter` (53,348 bytes in 13 files), the numbers are:

   | Limit | Value |
   | --- | --- |
   | Entries in the deployment store | 50 |
   | Total bytes of entries and kept packages | 256 MiB |
   | Installs per hour (per instance) | 6 |
   | Backoff after a failed pin | 1 minute, doubling to a ceiling of 1 hour |
   | Download timeout (total, one package) | 60 seconds |

   Headroom is large on purpose (a theme is under 1 MiB in practice, the cap per entry is 4 MiB), and a limit is raised by a change to the constants with its reason, like the caps of ADR-0008.
4. **Tiers a server installs** (#403): a variable `MICELIO_THEME_TIERS`, a comma-separated list of tiers of ADR-0008 decision 7, default `official,verified`. A package of any other tier is refused at install, with a reason that names the tier. An unknown tier name in the variable stops the boot. A hosted platform that installs centrally decides its own tiers.
5. Already answered by the amendment of #310.
6. **Digests from before a switch** (#403, #401): `/_t/` also serves the site's previous two digests for 3,660 seconds (the longest ISR window plus the site-settings cache) after a switch, then drops them from the served set.

`MICELIO_THEME_TIERS` joins the operator interface of section 9 (optional, with that default).

**Amendment (2026-10-22, #401, #402): where the theme's CSS lands, and the variant CSS.** Open question 1 is implemented as recommended, with these details.

- **Link order.** The theme's stylesheet link goes before the build's own stylesheet (`insertThemeLinks`), so the theme's roles exist when the core's rules read them. Variant CSS inside `theme.css` therefore comes first in `myc.layout` and `myc.pages`, and the core's own rules of those layers follow it. Where both set the same property at equal specificity, the core's rule wins. The variants' selectors are scoped by `data-layout` and by the new `data-layout-header` attribute inside `:where()`, which adds no specificity, so a variant rule that must override a core rule (`.myc-share` in `aside`, `.myc-coffee` in `centered`) is written without `:where()` on its leading part. `compare-styles` found those two; it has to be run on every theme when a variant rule is added.
- **Variant CSS** (#402). `compileTheme` imports the CSS of the variant each region uses from `theme.json`'s `layout` (the first variant when it names none): header and footer in `myc.layout`, home, postList and article in `myc.pages`, after the segmented mode CSS and before the theme's own. `main.css` no longer imports it, except for the specimen's alternates. The core build id of the built-in store carries a hash of the variant CSS, so editing it gives new digests.
- **Variant components** (#402). Each region is a component in `app/theme/layout/<region>/Region<Name>.ts` (`defineRegion`) that renders the variant of `useThemeData().layout` at runtime. The build's theme's variant is imported with the region, as when the variant was fixed at build time; the other variants of the core are dynamic imports, one chunk each, listed in `#micelio/regions/<region>.mjs`. The server renders the chosen one and `modulepreload`s its chunk. The client never prefetches the others (`variantsWithoutPrefetch` on `build:manifest`), so a page downloads only its own variants. A theme other than the build's pays its variants' chunks plus the modules they share with the bundled ones, which rolldown splits into a common chunk: on Bogotá's build about 1.4 KB more JS per page, recorded in `docs/performance.md`.
- **`<html>` attributes.** A theme's stylesheet holds one header variant, so the header's `:root` and `html` rules (`--myc-header-h`, `scroll-padding-top`) need no scope there. Only the specimen also bundles the other header's CSS, so only a build with the specimen (`#micelio/specimen`) makes `server/plugins/themeMode.ts` write `data-layout-header="bar|centered"` next to `data-modes`. The rules match `html:not([data-layout-header]:not([data-layout-header="<variant>"]))`: every page when the attribute is absent, only the active variant when it is present. Writing it on every page cost 26 bytes of HTML on each, which the dynamic article's `htmlKb` limit (no margin on `main`) did not allow. The attribute is internal, not a public hook. A server that installs a data-only theme must pass the same variant CSS to `installTheme` (#403).

**Amendment (2026-10-23, #402): images of the code themes built into an image.** Open question 2 is implemented with one change: what joins IPX is each code theme's `images/` folder, keyed by id, not the store keyed by digest, because IPX reads public directories only and a digest changes with every core build. `modules/theme/assets.ts` (`servedImages`) copies the build theme's `images/` to `/theme/images/`, as before, and the `images/` of every other built-in theme that has `slots/` to `/theme/<id>/images/`, both under `<buildDir>/micelio/public`, which is in `image.dirs`. They are served with `STATIC_CSP` (route rule `/theme/**`) and read by `/_ipx` in development, production and static builds. Theme sources keep writing `/theme/images/…`: in the files of a non-build theme's `slots/`, a pre-transform Vite plugin (`modules/theme/slot-images.ts`) rewrites that prefix, where it opens a quoted string or attribute, to `/theme/<id>/images/`, so Nuxt resolves template `src` attributes as public assets and `useImage()` builds IPX URLs for that theme. A URL assembled at runtime is not rewritten, and the theme guide says so. Theme CSS needs nothing: the install already rewrites its `url()` to `/_t/<digest>/images/`. The build theme's pages are byte-identical. The slots of every built-in theme are compiled in and chosen by the active theme's id (`defineSlot`); #403 adds the digest check before a theme installed at runtime can reuse a built-in theme's id. `images` joins the reserved theme ids, since `/theme/images/images/` would be ambiguous. The contract is unchanged (ADR-0005 section 4 still reads true for theme authors). The images of a data-only theme stay at `/_t/<digest>/images/`, outside IPX. With variants and slots chosen at runtime, `loadDefaultTheme` serves any theme of the built-in store, code themes included, and theme admission builds a data-only theme on the shared build whatever layout variants it uses.

**Amendment (2026-10-24, #402): the specimen follows the active theme.** A build with the specimen used to register and bundle only the variants its own theme does not use, so a data-only theme served on another theme's build (admission's shared build, or the fixture `test/fixtures/themes/alternates` on Bogotá's) saw its own variants as the alternates on `/_theme` and none of the build theme's. Such a build now registers every variant under its own name and bundles all their CSS (`registerSpecimenVariants`), and `/_theme` leaves out the active theme's variants at runtime. The active variant's CSS is then in the bundle as well as in the theme's stylesheet. The server links the theme's stylesheet before the bundle, so the bundle's copy sits where `main.css` imported it before #402. The specimen is never measured by `npm run perf`, and a plain build is unchanged.

**Amendment (2026-10-26, #759): the core build id is a hash of the sources.** The built-in store used the Nuxt build id (a random UUID on every build) as its core build, so two builds of one commit had other digests and the HTML of every page carried other 64-digit strings, which moved the brotli size of a page by about 0.1 KB (the static article of Bogotá failed its budget on a re-run of the same commit). It is now a hash of the sources of `modules/theme/` and `app/helpers/` (the folders the compiler imports from) and of the variant CSS (`coreBuildOf`, `modules/theme/core-build.ts`). A change to the compiler or to what an entry embeds still gives new URLs, a build that changes neither gives the same ones, and the Lightning CSS and message compiler versions, the targets and the contract stay in the compile key.

**Amendment (2026-10-30, #403): how the server switches themes.** Sections 3 to 6 and 8 are implemented as written, with these details.

- **The pin.** Only the site settings of the default language decide the theme (the field is not translated). `themeId` alone names a theme built into the image; `themeId`, `themeVersion` and `themeDigest` together are the exact pin of section 5; any other combination is an invalid pin, logged once and ignored. The switch happens in the background (`observe`, never inside a request), one at a time, the latest request winning; a failure that may pass (a registry that was down, a backoff) is tried again after a minute.
- **One state.** `activeTheme()` is read by `/api/site`, the render hook and `/_t/`; a request keeps the theme it began with (`event.context.activeTheme`), and a render drops the CMS overrides that were resolved against another theme. `/_t/` serves the active theme, the last good one (the theme before the last switch) and the last two replaced ones for 3,660 s. The pins of the active and last good themes are kept in `<store>/v1/state.json`, so boot can compile them again for a new core before the first request.
- **Collision with a compiled-in code theme.** A data-only package whose id is the id of a code theme built into the image is refused: the slots are chosen by id (amendment of 2026-10-23), so it would render another theme's slots. A code theme activates only from the built-in store at its package digest.
- **Install inputs.** The build writes `install-inputs.json` (the public hooks and the layout variants' CSS) next to the built-in store's `index.json`, and the production build bundles `worker.mjs` with the native Lightning CSS beside it, so a server install compiles with the inputs of the image and gives the same digest as the build for the same package. `ThemeRegistry.listed()` lets the server read the tier, status and `code` of a pin before it downloads anything.
- **Transport.** Every hop of a download passes a check that refuses a host other than the registry's whose name resolves to a loopback, link-local, private or reserved address. The check resolves the name before the request and the connection resolves it again, so a host that answers differently between the two is not caught (DNS rebinding); the client already refuses IP literals, plain `http`, ports other than 443 and names without a public form. Closing that needs a connection that validates the address it connects to, which Node's global `fetch` does not offer; it is left to a decision of the maintainer.
- **Page cache.** The page cache of section 8 does not exist with the `node-server` preset: Nitro turns `swr` and `cache` route rules into its storage cache and ignores `isr` (only the Vercel and Netlify presets read it), so the `isr` rules of `nuxt.config.ts` render a page on each request. What #403 builds is ready for a cache: a switch drops the Nitro page cache and the cached site settings, and every request carries the digest it began with in the `x-micelio-theme` header for a rule's `varies`. Whether to turn the page cache on (and amend [ADR-0001](0001-isr-without-cdn.md)) is a separate decision.
- **Order at boot.** What the site settings ask for is recorded when it is read, but resolved only after the boot work (store clean-up, recompiles, restore of the remembered pins), so a read that comes first never has its result overwritten, and a boot recompile never races a download of the same pin. A request waits for that local work only; the first read of the settings and any download run in the background.
- **The lock's digest.** A built-in theme carries the lock's package digest (`pinned`) only when its folder is the pulled one (`.micelio/themes/`). A local `themes/<id>` that shadows it outside CI is other bytes and carries none, so a pin in the site settings cannot activate it.
- **Cleanup.** `npm run theme:prune -- --store <dir>` is the command of open question 3.

**Amendment (2026-11-02, #315): how a static build resolves its theme.** Section 7 is implemented
with these details, and with two departures that the bullets "Yanked and incompatible" and
"Where the failure shows" give.

- **Where.** The read and the resolution happen in `setupBuiltInStore`
  (`modules/theme/built-in-store.ts`), when `nuxt generate` sets up a `static` or `landing` build,
  before any page is compiled or rendered.
  They are not a separate step of the builder's entrypoint,
  so `npm run generate` anywhere (the CI workflow of `static-site.yml` included) behaves as the
  builder image does.
  The entrypoint only reports a failed generation and leaves the volume alone.
- **The same checks, not a copy.** `resolveStaticTheme` (`modules/theme/static-theme.ts`) starts
  the server's theme switch (`startThemeSwitch`, #403) over the build's store and asks it once.
  The grammar of the pin, the tier, the signed index, the digest and attestation of the package,
  the safe unpack, the validation and the isolated compile are those of a running server,
  and so are `MICELIO_THEME_REGISTRY`, its identity,
  `MICELIO_THEME_TIERS` and `MICELIO_THEME_INSTALL`.
  The build's own store, the built-in store of this build, is also the deployment store:
  an installed theme is added to the index under its id, with the pin's digest as `pinned`,
  so the prerender's server loads it as any built-in theme.
  `NUXT_PUBLIC_THEME` is set to its id for the prerender (the switch never runs there).
  A data-only theme with the id of a built-in one replaces it for this build.
- **A refusal fails the build.** The switch records why it kept the default theme;
  here that is an error that starts with `Static theme:`,
  since publishing another theme than the one chosen is the wrong outcome.
  So is a Strapi that cannot be read, or a field of the theme component that is not a string.
  A site with no settings yet (Strapi answers 404) names no theme.
  The failed generation never reaches the copy to `/out`.
- **Yanked and incompatible (#314).** A pin in the site settings is not a lock, so the builder
  does not pass `locked` for it: a yanked version, and one marked incompatible from this core on,
  are refused, and a yank stops new installs as section 3(a) says.
  Section 3(a) also lets a yanked version install when its digest is the site's active theme.
  A static site has no running server that keeps it, so the builder reads that digest from the
  `/_micelio.json` of the volume it publishes to (`OUT_DIR`, written by the previous build) and
  installs the yanked version again, with a warning in the log, only when its `packageDigest`
  is the pinned digest.
  Without this a yank would freeze the content rebuilds of the site that is live on the version.
  That file is an input of the build, trusted as much as the volume it is in. Whoever can write
  there can already replace the site, so an edited `/_micelio.json` is no new power over the site,
  but it does let a yanked version install: it is not a check, and the yank is the only kill
  switch of an operator who does not control the volume. The registry's signed index and the
  attestation still decide that the package is the one the digest names.
  A version marked incompatible is never let through this way, and the GitHub workflow,
  which has no such volume, never installs a yanked version.
  The builder passes its version as `core`, as `theme:pull` does,
  so a version marked incompatible only from a later core is installed.
  The server's registry client is built without `core` and refuses every incompatible version;
  aligning it is a separate decision.
- **Where the failure shows.** Section 7 says the rebuild webhook shows the failure to the admin.
  The webhook of micelio-cms only starts the build and logs the status of its own request,
  and the builder runs as a separate service, so the reason reaches the log of the builder
  (or of the workflow run) and nothing in the CMS.
  Surfacing it in the CMS is a change in micelio-cms and is not part of this record's
  implementation; #315 stays open for it.
- **A changed meaning.** `NUXT_PUBLIC_THEME` is the theme of a static build only when the site
  settings name none, which changes what a site that sets both gets.
  A site whose settings name a theme the image lacks and the registry does not serve used to
  publish and now fails each rebuild until the field is changed.
  This is the "changed meaning" of section 9: the change is breaking (`!`), with upgrade notes.
- **What is published.** The files of the resolved theme go to `/_t/<digest>/`
  (the paths, the immutable cache and the sandbox of section 7 were already in `_headers`).
  `/_micelio.json` holds the `theme` object: `id`, `version`, `digest`, `packageDigest`
  and `source`, one of `default`, `built-in` and `installed`.
  It is revalidated, since it changes with every build.
- **Tests.** `npm run test:static-theme` runs the builder's `generate` command against the mock
  Strapi: a theme chosen by its locked pin,
  a theme that does not exist (the volume keeps the first site, byte for byte),
  and a switch to the starter, on one checkout.
  The download of a package signed by Sigstore, against a real registry and the demo instance,
  is outside what a mock proves (the real registry holds only the code theme `bogota`).

**Amendment (2026-11-27, #1019): the official image is built with every official theme.** Section 4 holds: a code theme activates only on an image built with its exact package. The image bogd3v publishes pins every theme of tier `official` in `themes.lock.json`, at its newest published version that runs on the core, so each is in `available.builtIn` and activates with a bare `themeId`. The slots of the default theme stay bundled; those of the others are chunks loaded on demand and never prefetched (section 6, `modules/theme/slots.ts`). Consequences: a new version of an official code theme reaches a site with a new image, never at runtime; the performance budgets are measured for each locked theme, not only for the default one; a page of a theme must not load a chunk of another theme, and a test proves it. An operator who builds their own image decides its lock as before. Themes of other tiers are not built into the official image.

**Amendment (2026-12-01, bogd3v/micelio#1025): declarative slots (theme contract 2.6, minor).** [ADR-0005](0005-theme-contract.md), section 4, amendment of the same date, lets a theme fill a slot with SVG files instead of a component; it holds the table of files per slot and the ten points. This record changes in two places and moves no code:

- **Section 3, "No code".** The install still refuses any entry under `templates/` and any entry under `slots/` that is not one of: `slots/<Name>.svg` for a slot name of the contract, `slots/ThemeHero.compact.svg`, `slots/ThemeIllustration/<n>.svg` (`n` from 1, no gaps) and `slots/*.css`, with a `ThemeMark` that also reads `mark` in `theme.json`. A `.vue` or `.ts` file under `slots/` is a component and is refused as before, and so is a name that has both a component and declarative files. Every accepted SVG is parsed against the allowlist of ADR-0005 (point 2), with the same parser and lists as `theme:check`, `theme:pack` and the admission, and the install trusts neither: a file that fails is a refused install, never a warning. The parser runs in the install process with the empty environment, the heap, the 60 s limit and the size caps of section 2; the SVG caps of point 7 are added to them when #1026 lands. The accepted SVG is stored in the entry as a validated tree under the entry's integrity manifest, and the loader re-checks it (point 4); a tree that does not verify makes the entry unreadable, as for any other file of the entry.
- **Section 4, "Data-only and code themes".** "A package is a code theme when it ships `slots/` or `templates/`" now reads: when it ships a slot component (a `.vue` or `.ts` file under `slots/`) or `templates/`. A theme whose slots are all declarative and that has no `templates/` is data-only: it activates at runtime on any image whose core implements its contract (2.6 or later, point 10), and the rule on a code theme that the image was not built with is unchanged. The sentence "Slots stay at build time until declarative slots exist" is true of components only: declarative slots exist from the amendment, and are implemented by the issues of #1024.

**What stays.** Option E ("Compile slots at runtime") stays refused: a component is code, and the install does not compile it. The tiers of [ADR-0008](0008-theme-registry.md) gate code; a declarative slot is not code, so a creator of any tier may ship one, within the caps and the checks of the registry. The new attack surface is the SVG parser in the install worker; its lists grow only by amending ADR-0005. `docs/security.md` is updated by the issue that implements the install, as for the other entries of this record.

**Amendment (2026-12-01, bogd3v/micelio#1032): a site keeps a list of installed themes.** Today a theme reaches a deployment's store in two ways: built into the image, or installed because the site's pin names it (section 5). A preview installs nothing: it only chooses among themes a store already holds ([ADR-0019](0019-visual-editing-protocol.md), the preview grant's `theme`). An admin cannot keep a theme on a deployment without activating it, and nothing removes one short of `theme:prune` on the operator's shell. With declarative slots (the amendment of 2026-12-01 above) the registry will hold data-only themes that no image carries, and the Themes page needs "Install" and "Remove" to mean something. This amendment changes section 3 (who may change what a server installs) and section 5 (the pin); it moves no code, adds no route and no credential.

1. **The list is data in the CMS.** `site.theme` gains `installed`: a list of pins, each an exact version plus its digest, with the grammar of section 5. It holds at most 8 pins. Only data-only themes may be on it; the CMS refuses a code theme from the registry index, and the frontend refuses it again from the files.
2. **The frontend follows the list; nothing calls the frontend.** The server reads the list with the site settings, as it reads the active pin, and installs each pin in the background through the pipeline of section 2, under the same limits. No new route, no new credential, and the CMS never asks the frontend to fetch anything in a request.
3. **Who may change the list.** The same rule as changing the theme (section 3): a Super Admin in the admin panel, never an API token. The server enforces it on the field; the page hiding a button is not the rule.
4. **Status.** `GET /api/theme/status` reports each pin of the list as `installed`, `installing` or `failed` with the one-line reason it already uses for the active theme. The Themes page reads it from there; it never infers "installed" from the list alone. There is no retry command: the frontend tries again on its own after a failure that may pass (a registry that was down), as it does for the active pin, and never for a package it refused.
5. **Activate needs installed.** Activating a registry theme that is not on the list adds it first; the switch happens when the status says `installed`. A theme built into the image needs no entry: it does not count against the 8 and the admin cannot remove it.
6. **Remove.** Removing a pin takes it off the list. The CMS refuses to remove the active theme and the theme a revert would go back to. The frontend stops serving it, and its files leave the store at the next `theme:prune`, whose `keep` set gains the list.
7. **Static and landing modes.** The list has no effect: a static build uses the theme it was built with (section 7). The admin does not offer Install for such a site; activating still sets the pin the next build uses.
8. **More than one site.** The list belongs to a site, like the pin. A deployment serves one site ([ADR-0017](0017-distribution-plugins-multisite-editorial.md)), so it follows one list.

*Options considered.* (a) *A list in the CMS that the frontend follows* (chosen): it is how the active pin already works. (b) *Install and remove routes on the frontend, called by the CMS*: a new credential from the CMS to the frontend, a request that makes the frontend fetch from the network, and a state that lives only in the frontend's store, so a new container starts without it. (c) *No list; "installed" means "previewed once"*: the theme disappears when the preview expires, and the card would lie.

*Consequences.* A new container installs the list at boot, so a deployment with many pins starts slower in the background, never blocking a request. The store can hold up to 8 more packages per site; `storeFull` already bounds it. A pin whose version the registry has withdrawn fails with a reason the card shows; the admin removes it or updates it.

*Not verified, and what reading the code settled.* (1) Whether a preview of a registry theme already installs through the same path: it does not. `preview` in `server/lib/themeSwitch/switch.ts` and `previewedTheme` in `server/utils/previewTheme.ts` look in the built-in store and the deployment store and install, activate and evict nothing; a theme found there is kept as previewed for 15 minutes, at most 4 at a time. The opening sentence therefore names two ways, not three, and option (c) stands: a preview does not make a theme stay. (2) Whether a static build can pull a data-only theme the image lacks: it can, for the theme the site settings name. `resolveStaticTheme` in `modules/theme/static-theme.ts` installs that pin into the build's store (`source: 'installed'`) through the same install as the server; it never reads the `installed` list, which is point 7. Still not verified: the limit of 8 is a proposal, not a measurement, and micelio-plugin-core#288 and #289 stay a requirement of the issue that implements the field and the Themes page. Follow-up issues: #1033 (the frontend and the field's contract) and bogd3v/micelio-plugin-core#291 and #292 (the core: the field, the rule, the Themes page).

**Amendment (2026-12-02, bogd3v/micelio#1070): who may change the theme.** Where section 3 ("Who may change the theme") and point 3 of the amendment of 2026-12-01 (bogd3v/micelio#1032) say the Super Admin, they mean the Super Admin, and any role to which a Super Admin gave the permission `plugin::micelio.themes.manage`. Strapi gives that permission to the Super Admin only, so Editor and Author cannot change the theme until a Super Admin decides it, and whoever holds it decides what the server downloads and installs. An API token still cannot change the theme, whatever its permissions.

**Amendment (2026-12-03, bogd3v/micelio#1080): which official themes the official image is built with.** This replaces one rule of the amendment of 2026-11-27 (#1019): the image bogd3v publishes no longer pins every theme of tier `official`. `themes.lock.json` of this repository pins the default theme, with or without code, and each other official theme that keeps a slot component or `templates/`, because section 4 lets such a theme run only on an image built with it. An official theme without code is not pinned: a site names its exact version and digest (section 5) and installs it from the registry (sections 2 and 3), so its new versions need no new image. `espora`, `cartel` and `gaceta` become data-only with bogd3v/micelio-themes#24, bogd3v/micelio-themes#25 and bogd3v/micelio-themes#26, and they are not pinned before that either. An image built with the code version of a theme refuses the data-only versions of the same id (the amendment of 2026-10-30, "Collision with a compiled-in code theme"), so to pin them now would stop a site from installing them later. Until each one publishes a version without code, it runs only on an image whose operator pins it. Consequence: a server without a deployment store (`MICELIO_THEME_STORE`) activates only the themes its image carries, which are then fewer official themes than the amendment of 2026-11-27 promised. The rest of that amendment stays, for the themes the lock pins: a new version of a code theme reaches a site with a new image, the performance budgets are measured for each locked theme, a page loads no chunk of another theme, an operator who builds their own image decides its lock, and themes of other tiers are not built into the official image.

## Open questions

Each has a recommendation; the pull request that implements it records the answer as an amendment here.

1. **Where variant CSS lands.** *Recommendation:* the core's CSS for the variants the theme chose is compiled into the theme's stylesheet at install, in `myc.layout` and `myc.pages` after the core rules of each layer as today, so a page still makes one theme request and loads only its variants (#402). **Answered (2026-10-20, #399): as recommended; see the amendment.**
2. **Theme images through IPX.** `image.dirs` is fixed at build. *Recommendation:* the built-in store joins `image.dirs` for code themes (Bogotá's `ThemeHero`); the images of a data-only theme are served as files from `/_t/`. **Answered (2026-10-20, #399): as recommended; see the amendment.**
3. **Store cleanup and the values of the limits.** Section 3 fixes that the store has caps, a backoff and an hourly rate, and that a request never evicts. *Recommendation:* the active, last good and locked themes are never removed, and anything else (compile keys no image uses included) only by a command; the numbers (entries, total bytes, installs per hour, the backoff ceiling, the download timeout) are set in #403 from Bogotá's measured size, with headroom, like the caps of ADR-0008. **Answered (2026-10-20, #399): as recommended, with the numbers of the amendment.**
4. **Which tiers a server installs** (proposed, not yet confirmed by the user). A server install puts a third party's data-only theme on a site. *Recommendation:* a `MICELIO_THEME_TIERS` variable, default `official,verified` (the tiers of ADR-0008 decision 7, matching what hosted builds accept), and a package of any other tier is refused at install. **Answered (2026-10-20, #399): as recommended; see the amendment.**
5. **A separate identity for the index.** As written, the publish workflow would sign both the packages and the index. *Recommendation:* sign the index with an identity of its own (a separate workflow in a protected environment), so a compromised publish workflow cannot also vouch for the index. **Answered (2026-10-20, #310): as recommended; see the amendment.**
6. **Digests from before a switch.** HTML cached before a switch (ISR, an open tab) asks for a digest that is no longer active, and section 8 answers 404. *Recommendation:* also serve the site's previous two digests for the longest ISR window plus the site-settings cache (3600 s + 60 s), then drop them from the served set. **Answered (2026-10-20, #399): as recommended; see the amendment.**
