# The theme store and the install step

How a theme becomes something a site can serve without a build. Explanation and reference for contributors and theme creators; the decision is [ADR 0009](../adr/0009-theme-delivery-at-runtime.md). This page covers what `installTheme()` and `installIsolated()` do (#400) and how the server switches themes with them (#403, below).

## What `installTheme()` does

`modules/theme/install/install.ts` takes a theme and turns it into one **store entry**:

1. **Pin** (package only): `themeId`, `themeVersion` and `themeDigest` are checked against their grammar before anything else.
2. **Unpack** (package only): the safe unpack of `modules/theme/registry/unpack.ts` against the pinned digest; the files are written to a private `0700` folder inside the store and the package must be the id and version the pin names.
3. **Code**: a theme with `templates/`, or with a file in `slots/` that is not a declarative slot file (the SVG files of [ADR 0005](../adr/0005-theme-contract.md), section 4, amendment of 2026-12-01, and `slots/*.css`), is refused unless the caller sets `allowCode` (the image build does, a server never).
4. **Validate**: the contract validator and the error-level checks of `theme:check` (public hooks only, no remote `url()`, contrast matrix, static budgets). Any problem is listed in the error.
5. **Compile**: see below.
6. **Write**: the entry is built in a staging folder and renamed into place under a lock, so an interrupted install leaves nothing a reader can see.

Nothing from a theme is executed, imported or evaluated at any step. A source is a package (with its pin) or a theme folder (the dev loop, the image build); both go through the same steps.

## Reading an entry back

`loadEntry()` and, for a server plugin that Nitro does not wait for, `loadEntrySync()` verify an entry against its manifest and return its bytes. `parseRuntime()` (`install/runtime.ts`) then reads `runtime.json` with a schema that re-derives every value that can reach HTML, a header or a path: ids and modes in the grammar of the contract, font and image URLs under the entry's own `/_t/<digest>/` folders, short text with no control characters or tags, palette colors as `#rrggbb`, contrast colors as four channels in 0..1, message trees of the message compiler's node types with no prototype keys and a size cap, and the drawings of declarative slots, each stored under a path of its slot and a tree that the lists of `modules/theme/slot-svg.ts` accept (`isSlotSvgTree`). It never echoes the offending value.

`InstallOptions.buildChecksOnly` is for the image's own build: it runs the contract, hook and package checks of the Nuxt build and skips the admission checks of `theme:check` (contrast and static budgets), which a build never made for a theme the operator installed by hand. A server install never sets it.

## The built-in store and `/_t/`

The image build installs every theme of the build (`themes/`, the lock's, `MICELIO_THEME_DIRS`) into a built-in store with `modules/theme/built-in-store.ts`, at the build's own core build id (`coreBuildOf` in `modules/theme/core-build.ts`: a hash of the sources of `modules/theme/` and `app/helpers/` and of the variant CSS), and copies it to `.output/server/micelio/store`. It runs the checks of the Nuxt build (contract, public hooks, package) and `allowCode`; contrast and budgets are admission checks, which the build does not make for a theme the operator installed by hand. In development the store is `node_modules/.cache/micelio/built-in-store/<build id>/`.

At boot `server/plugins/builtInTheme.ts` loads the build's theme from it, verifies the entry against its manifest and parses `runtime.json` (`install/runtime.ts`); a defect stops the boot. `GET /_t/<digest>/<file>` serves that entry's files from memory ([API](../api.md)). The pages read the theme's modes, images, layout variants and Mermaid overrides from it (`useThemeData()`, below); the following PRs of #401 move the stylesheet and `NUXT_PUBLIC_THEME`.

### Static builds and development

A static site has no server to answer `/_t/<digest>/…`.
A static build (`NUXT_PUBLIC_SITE_MODE=static` or `landing`) therefore publishes
the files of the theme it rendered with, `theme.css`, `sections.css`, fonts and images,
as plain assets at that URL.
That theme is the one the site settings name, resolved before the pages are rendered
(`modules/theme/static-theme.ts`,
[Hosting a static site](../operate/static-site.md#the-theme-of-the-site)),
or the default theme when they name none.
`runtime.json`, the manifest and the precompressed copies stay out:
a static page has no script to read the first two, and the host compresses.
`_headers` gives `/_t/*` the immutable cache and the same sandbox policy the server sends,
and the speculation rules and the script-reachability check skip the folder.
The build also writes `/_micelio.json` with the id, version and digests of that theme.

In development the server reads the cache folder directly. When a file of a theme's folder is saved, the build installs that theme again, rewrites `index.json`, reloads the page, and the server loads the new entry on its next request (the digest changes with the content). A theme that does not validate yet is reported and the last good entry stays.

### What a page reads

`server/plugins/builtInTheme.ts` puts a frozen slice of `runtime.json` (`id`, `digest`, `modes`, `images`, `layout`, `mermaid`, `sections`, `declarativeSlots` when the theme draws a slot: the trees of every drawn slot as one JSON string, which the payload carries once: an element is `[name, attributes, ...children]` and a text a string, written by `writeDrawings` and read by `readDrawings` (`app/theme/drawingData.ts`), which parses it once for each theme, on the server and in the browser, into trees that are shared and not frozen; and `mark` when `theme.json` declares one) in `event.context.theme` on every request. `useThemeData()` (`app/composables/useThemeData.ts`) reads it into the shared state `myc-theme-data` on the server and from the payload on the client, and throws, not a blank page, if the server did not provide it. The region components (`RegionHeader`…, `app/theme/layout/region.ts`) read `layout` from it, so the layout variants follow the active theme, not the build's. The `#micelio/theme`, `#micelio/theme-mermaid` and `#micelio/theme-palette` virtual modules are gone; the server reads the palette, the fonts and the display-family data from the active theme (`activeTheme()`). A theme's default favicon and share image are now `/_t/<digest>/images/<file>`, so they change URL whenever the build does. `NUXT_PUBLIC_THEME` is read at runtime (`loadDefaultTheme()`): the instance's default theme, or the build's own when it is blank. Until #402 another theme replaces the build's only when neither ships code and both use the same layout variants; any other value stops the boot, naming the variable.

### Messages

`server/plugins/builtInTheme.ts` also puts the theme's compiled messages by locale in `event.context.themeMessages`, deep-frozen and shared by every request. The plugin `app/plugins/theme-messages.ts` runs after the locale is known: on the server it takes the page's locale, puts it in the shared state `myc-theme-messages` (so the payload carries that one locale) and adds it to vue-i18n with `setLocaleMessage(locale, { ...current, ...theme })`, a new top-level object, because the server shares the locale's own object between requests and `mergeLocaleMessage` would copy all of it. Slots and pages keep reading `t('theme.…')`. When a visitor switches language, `i18n:beforeLocaleSwitch` fetches `/_t/<digest>/runtime.json` (immutable, precompressed) once for the other locale and `i18n:localeSwitched` applies it after the core messages loaded; if the fetch fails the page keeps working and each place uses its fallback.

In a component test, `test/nuxt/setup.ts` gives every test the starter's data and messages; `setThemeData({ … })` changes the data and `mergeThemeMessages({ … })` adds messages under `theme.`. The `nuxt` project also builds the fixture `test/fixtures/code-themes/second`, a second theme with a slot.

## Isolation

`installIsolated(source, options, limits)` (`modules/theme/install/isolated.ts`) runs `installTheme` in a child process: an empty environment, `--max-old-space-size=256` and a `SIGKILL` at 60 s by default, and one install at a time (a second caller waits). Lightning CSS is native code, so a `worker_thread` limit could not stop it. A failure comes back as the same `InstallError`; running out of memory, exiting early and the timeout are rule `compile`. The child's peak memory is returned as `maxRssKb`.

The worker is `worker.ts` next to it, loaded through jiti in tests and dev. A production build bundles it as `.output/server/micelio/worker.mjs` (`bundle-worker.ts`), with the native Lightning CSS copied beside it, and the server passes that path. A compiled entry holds at most 4 MiB of files, not counting the gzip and brotli copies.

## What a store entry holds

`<store>/v1/entries/<digest>/`:

| File | Content |
| --- | --- |
| `theme.css` | `fonts.css`, `font-fallbacks.css` and the role tokens in `myc.settings`; the mode switch in `myc.components`; the CSS of the layout variants the theme chose (header and footer in `myc.layout`; home, postList and article in `myc.pages`); `theme.css` and `slots/*.css` in `myc.theme`. Minified and lowered with the core's browser targets |
| `sections.css` | The theme's `sections.css` in `myc.theme`, kept apart as in the build |
| `runtime.json` | Id, version, both digests, contract, `code`, modes, fonts and preloads with their URLs, images, layout, the slots' options, the declarative slots (`declarativeSlots`: for each, the validated tree of every drawing by its package path, never the file; empty for a `ThemeProgressMarker` that is only CSS), `slotFiles` (each file that fills a slot, by its package path, with its slot and its size in the package: a drawing, a `ThemeProgressMarker` of CSS alone or a component), `mark` when `theme.json` declares one, display-family data, the palette and contrast rules, the contrast matrix of `theme:check` (its rules and every role's color per mode, for `GET /_micelio/contrast`), and the `theme.*` messages compiled to the AST |
| `fonts/`, `images/` | The files `fonts/` (woff, woff2, license texts) and `images/` allow |
| `*.gz`, `*.br` | A gzip and a brotli copy of each `.css`, `.json`, `.svg` and `.txt` file |
| `manifest.json` | The size and sha256 of every other file, the package digest, the compile key and whether the entry came from a package or a folder |

The `url()` of the theme's CSS is rewritten on the parsed tree to `/_t/<digest>/fonts/…` and `/_t/<digest>/images/…` (also inside `image-set()` and custom properties). A URL that cannot be rewritten fails the install. A theme's source keeps using `/fonts/` and `/theme/images/`.

## Digests

- The **package digest** is the sha256 of the `.tgz` (of the file tree, for a folder). It is what a pin names.
- The **entry digest** (the `<digest>` of `/_t/<digest>/`, 64 hex digits) is a hash of the package digest and the **compile key**: the core build, the compiler version, the versions and targets of Lightning CSS and the message compiler, and the contract. Any change to what decides the bytes (the compile key, including the core build) gives new URLs, so an `immutable` file never changes under one URL. The core build of the built-in store is a hash of the compiler's sources and the variant CSS, not the Nuxt build id (random on every build), so two builds of the same sources give the same digest and the same HTML.
- Compilation is deterministic: the same package and compile key give the same bytes (gzip with no timestamp, a stable order of files and rules). `test/themeInstall.test.ts` installs twice, in two stores, and compares every byte.

## Store layout and trust

```
<MICELIO_THEME_STORE>/v1/
  entries/<entry digest>/     compiled entries
  packages/<package hex>/     the verified package.tgz and its attestation bundle
  .tmp/                       staging folders and locks
```

- An entry counts as **installed** only when `installedEntry()` finds, for the pin: the kept package hashing to the pinned digest, an attestation the caller's `verify` accepts (when it passes one), an entry of this core's compile key whose manifest names that package digest, and then every file matching the manifest. A folder planted with a matching manifest and no verified package is not installed.
- `loadEntry()` refuses a changed, a missing and an extra file, and returns the verified bytes: serve those, do not read the path again.
- One install per digest runs at a time, behind a lock file with an owner and a lease of 60 s. `cleanTemporary()` removes staging folders and expired locks at boot.
- The store is writable only by the installer's uid. A shared store on a network file system needs `O_EXCL` to work there; that is not verified yet.

Errors are `InstallError` with a `rule` (`pin`, `package`, `identity`, `code`, `validation`, `messages`, `css`, `url`, `assets`, `compile`, `store`, `busy`, `integrity`); the message names the theme, the version and the digest and carries no file system path.

## Configuration, boot and cleanup

- `readInstallConfig(env)` reads `MICELIO_THEME_STORE` (an absolute path) and `MICELIO_THEME_INSTALL` (on by default). Unset store: no deployment store, nothing is installed, and the result carries the one warning to log. An invalid value throws a message that names the variable, so the boot stops.
- `recompileStored(pins, options, limits, verify)` compiles the given pins again for this core build from their kept packages, one after another, in the isolated process. It makes no network request, re-verifies the kept attestation when `verify` is given, and reports `current`, `recompiled`, `missing` or `failed` per pin without throwing, with the install's own refusal (`refusal`) when there is one.
- `pruneStore(storeDir, compileKey, keep, { onlyKept })` removes entries compiled for other core builds and the packages no remaining entry uses, except those of the pins in `keep`. With `onlyKept` it also removes the entries of this core build whose package is not in `keep`; `pruneDeploymentStore` sets it when `state.json` has the site's list of installed themes, and `keep` is then the list, the active and the last good theme.

## How a page links the theme

`server/plugins/themeMode.ts` (`insertThemeLinks`) puts an inline `<style>` with the `@layer` order statement and `<link rel="stylesheet" href="/_t/<digest>/theme.css">` in the head right before the build's own stylesheet, after the init script, and the font preloads (`/_t/<digest>/fonts/<file>`) right after it. Lightning CSS drops the statement when it bundles, so the inline copy (`LAYER_ORDER`, a test keeps it equal to the first line of `main.css`) is what orders the layers. The theme's roles come before the build's stylesheet, as when they were bundled. A page with sections also links `/_t/<digest>/sections.css` (`SectionRenderer.vue`, when `useThemeData().sections` is true). The CSS of the layout variants is in `theme.css`, so it comes before the build's own rules of `myc.layout` and `myc.pages` (ADR 0009, amendment of 2026-10-22); the header's `:root` rules are scoped by `data-layout-header` only on a build with the specimen, the one place another header's CSS is bundled too, and `themeMode.ts` writes that attribute only there. The theme's `fonts/` is no longer copied to `/fonts/`.

## How the server switches themes

`server/lib/themeSwitch/` holds the one state of the active theme (#403). `server/plugins/builtInTheme.ts` starts it at boot: it reads the store variables (`readInstallConfig`, `readTiers`), loads the default theme from the built-in store, and `ready` cleans the store, compiles the remembered active and last good pins again for this core (`recompileStored`, one pin at a time, each attestation checked against its own digest) and activates them; the first request waits for that local work and for nothing else. The pins of the remembered list are compiled again after it, in the background; one whose package was not kept is downloaded only once the site settings were read. A read of the site settings that comes before `ready` ends (the config check makes one) is recorded and resolved after it (`hold`), so a theme the CMS named while the server was down is tried after the remembered one is restored, not instead of it. The site settings are read once more in the background; a slow Strapi or registry holds no request. The build writes `install-inputs.json` next to the built-in store's `index.json` (the public hooks and the variant CSS), so a server install compiles with the same inputs as the image: the same package gives the same digest.

- `createThemeSwitch()` (`switch.ts`) is pure of Nitro and tested with a fake registry. `observe(settings)` is called by `loadSite()` for the default language; it parses the pin, queues the target and returns. One switch runs at a time and the latest request wins. It also takes the raw list of installed themes (`installed`), which `siteSettingsSchema` passes on unchecked so the switch can refuse a bad one whole and log the rule (`pinList.ts`). The pins of the list are installed by the same steps in the same background work, one at a time and each after any switch that waits; `status().pins` reports them and `keeps(pin)` says whether the site still offers a package of the deployment store.
- `activeTheme()` (`server/utils/activeTheme.ts`) is what every reader calls; a request keeps the theme it began with in `event.context.activeTheme` and the digest in the `x-micelio-theme` request header.
- `servedTheme(digest)` answers `/_t/`: the active theme, the last good one, up to two replaced ones for 3,660 s, and up to four themes a valid preview grant named (`ThemeSwitch.preview`, ADR 0019, amendment of 2026-11-25) for 15 minutes.
- `limits.ts` holds the install rate, the backoff and the store caps; `guardedFetch.ts` the private-address check on every hop of a download; `pinList.ts` the grammar of the site's list; `state.ts` what is kept in `<store>/v1/state.json`: the active and last good pins, and the last valid list (`installed`, absent when the site has none); `prune.ts` the cleanup behind `npm run theme:prune`.
- A switch calls `clearSiteCache()` and `purgePageCache()`, so nothing cached names the old stylesheet. The status is `themeStatus()` behind `GET /api/theme/status`.

**The catalogue.** `server/lib/themeCatalogue.ts` builds what `GET /api/theme/catalogue` answers (#993, `docs/api.md`, "Theme catalogue"), created by `startThemeSwitch` and started by `server/plugins/builtInTheme.ts` after `ready`. Of the built-in store it lists every theme of `index.json` as the switch loads it (verified, as at boot), with the package digest the image's lock pins (`pinned`) or else the entry's own. Of the deployment store it lists only the entries that count as installed (`installedPackages`, `modules/theme/install/installed.ts`: each pin `storedPins` finds among the entries of this core's compile key, checked as `installedEntry` checks a pin, its kept attestation verified), never an entry of another core build, one compiled from a folder or one that fails its manifest. Each theme's `name`, `modes` and `layout` come from the `runtime.json` of its entry, which the compiler wrote from `theme.json` with the core's first variant for a region the theme omits; its `slots` come from `slotFiles` of the same file. The same listing also builds what `GET /api/theme/contents` answers of each theme (#1208, `server/lib/themeContents.ts`; `docs/api.md`, "Theme contents"): each drawing as an SVG image written from its validated tree, the font families and the locales of its messages, held in memory beside the catalogue and left out of the catalogue's answer. A deployment entry whose `runtime.json` the runtime parser refuses (a `name` with a tag or over 200 characters, which `theme.json` allows) is left out of the catalogue with a `theme.catalogue` warning; the other themes are still listed. When the site has a list of installed themes, the themes of the deployment store that `ThemeSwitch.keeps` refuses (not on the list, active or last good) are left out; the built-in store is never filtered. The stores are listed again at each hourly read, after each switch, and when the list changes or one of its themes is installed (`SwitchDeps.onList`); the index and the reports only at the hourly read. Listing installs, activates and evicts nothing.

The operator's view is in [Install themes from the registry](../operate/themes.md#switch-the-theme-from-the-cms); the checks are listed in [docs/security.md](../security.md).
