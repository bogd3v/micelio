# Install themes from the registry

**Kind:** how-to. Goal: pin a theme from the registry, or from a file, install it with `npm run theme:pull` and build with it.

Micelio is pre-1.0 and not stable. The registry (`ghcr.io/bogd3v/micelio-themes`) holds the official themes, `bogota` (the default) among them, published from [micelio-themes](https://github.com/bogd3v/micelio-themes) with the workflows of this repository (`docs/themes/publishing-a-theme.md`). The client below refuses a registry whose index, packages and attestations it cannot verify.

## The lock

`themes.lock.json` at the repository root pins every theme a site installs from the registry or from a file, by exact version and digest. It is committed. An empty lock (`{}`) means the site uses only the themes in `themes/`. The lock of this repository pins `bogota`, which is `DEFAULT_THEME`: the theme the image serves when nothing else is chosen.

```json
{
  "example": {
    "version": "1.2.0",
    "digest": "sha256:…",
    "contract": "2.0",
    "tier": "official",
    "distribution": "public",
    "registry": "ghcr.io/bogd3v/micelio-themes",
    "code": false
  }
}
```

`registry` is where the entry was resolved, so the lock keeps its meaning when `MICELIO_THEME_REGISTRY` changes. `code` says whether the package has a slot component or `templates/` (SVG and CSS files in `slots/` are not code): only an image built with the theme can run those. `distribution` is `public` (the registry) or `file` (a local package). Never edit the file by hand: use the commands. The one exception is deleting an entry, which no command does ([When a theme you pin stops having code](#when-a-theme-you-pin-stops-having-code)).

## Commands

| Command | What it does |
| --- | --- |
| `npm run theme:add -- <id>[@range]` | Resolves the highest published version that satisfies the range (`1.2.3`, `^1.2.3`, `~1.2.3`, `1.2`, `1` or `*`; no range means the latest stable) and works with this core's contract, downloads it, checks it and writes the lock entry. Yanked versions and those the index marks incompatible with this core (from the core version it names on) are skipped, and the command says which and why. |
| `npm run theme:add -- ./<id>-<version>.tgz` | The same for a package you made with `npm run theme:pack`: the entry is `tier: local`, `distribution: file`. |
| `npm run theme:pull` | Installs every locked theme into `.micelio/themes/<id>/` (gitignored). |
| `npm run theme:pull -- --frozen` | Fails if the lock is missing, is not in the form `theme:add` writes, names a package that cannot be pulled, or disagrees with a package. CI and the Dockerfile use it. |
| `npm run theme:outdated` | Lists newer versions of the locked registry themes that this core can install. |

`theme:pull` does not rebuild anything. `NUXT_PUBLIC_THEME=<id>` still takes a bare id (at build the theme of the image, at runtime its default theme: [Configure](configure.md)); Nuxt compiles the slots of `.micelio/themes/<id>/` when it builds. A theme that is both in `themes/` (or in `MICELIO_THEME_DIRS`) and in the lock is read from `themes/`, with a notice, so you can work on a checkout. With `CI=true` that is an error, so a build never uses an unpinned theme by accident.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `MICELIO_THEME_REGISTRY` | `ghcr.io/bogd3v/micelio-themes` | `host[:port]/path` of the OCI registry. The scheme is always `https`; `http` is accepted only for a loopback host (a local registry). Public packages need no credentials. |
| `MICELIO_THEME_REGISTRY_IDENTITY` | none | Required for a registry other than the default, ignored for the default: `issuer=<URL>,package=<URL>[,index=<URL>]`. `issuer` is the OIDC issuer of the signing certificates (for GitHub Actions, `https://token.actions.githubusercontent.com`); `package` and `index` are the exact subject alternative names, the full workflow identity such as `https://github.com/<owner>/<repo>/.github/workflows/publish.yml@refs/heads/main`, of the workflows that sign packages and the index (`index` defaults to `package`). They are compared whole, never as patterns. Without it the client installs nothing from that registry. |
| `MICELIO_THEME_STORE` | none | Absolute path of the deployment theme store (runtime). Unset, only the themes built into the image activate and the server installs nothing. |
| `MICELIO_THEME_INSTALL` | `true` | `true`, `false`, `1` or `0` (runtime): whether the server may install themes into the store. No effect without a store. |
| `MICELIO_CACHE_DIR` | `$XDG_CACHE_HOME/micelio` or `~/.cache/micelio` | Where pulled packages are cached by digest, in `themes/`. A pulled version installs offline. The cache is not trusted: every read checks the digest again. |

## What is checked

- The pin: the id, the exact version and the digest are checked against their grammar before any request or path is built from them.
- The download stops at 2 MiB while streaming, whatever the registry sends, and each request has a 30 second limit. Only a blob may be redirected (at most three times); a redirect must be `https` on port 443, never carries credentials, and may not go to an IP address or to a name that is not public (no dot, `.local`, `.internal`…). The token service must be the registry's own host. Names are not resolved or checked against private address ranges, so use a registry you trust.
- **The index.** It is signed: its Sigstore bundle (tag `v1.att` next to the index) must verify against the index signer identity before any of it is used. A package fetched from the registry is installed only if the index lists `<id>@<version>` with the digest in the lock and status `published`; a `yanked` or `incompatible` version installs only when the digest is the one in your lock.
- **The attestation.** Each package has a Sigstore bundle (tag `<version>.att` next to the package): a SLSA provenance, signed with a certificate of the registry's publish workflow, whose subject is the package digest. It is verified offline against the trusted root that ships with Micelio (certificate chain, transparency log entry with its inclusion proof and signed time, signature), and the signer must be exactly the expected workflow. Bundles are kept in the cache and verified again on every install: a package already in the cache installs offline, relying on the lock and its bundle rather than on a new look at the index. The index carries no freshness yet, so a validly signed older index could be replayed to `theme:add` (it lists as `published` a version yanked since); check `theme:outdated` against a registry you trust. `theme:pull` also removes folders of `.micelio/themes/` that are not in the lock. If the shipped trusted root no longer verifies a bundle, the install fails and says to upgrade Micelio: the root is refreshed in every release.
- The bytes must hash to the digest in the lock; then the package goes through the safe unpack (size, ratio, paths, content: [docs/security.md](../security.md#themes)) and must be the id and version it was pinned as, with a contract this core implements.
- Nothing from a package is executed at pull time.

A theme added from a file (`distribution: file`) has no attestation: you are its signer. The registry's server-side install, tiers and revocation come with #400 and #403.

## The default theme

`bogota` is not in this repository. `npm run theme:pull` installs it from the lock into `.micelio/themes/bogota/`, and `npm run dev`, `npm run build` and `npm run generate` then use it, as the image does. Without it they stop and say what to run:

```text
NUXT_PUBLIC_THEME is "bogota" but that theme is not installed (installed: starter). Add it to themes/ or to a directory in MICELIO_THEME_DIRS, or themes.lock.json pins it: run npm run theme:pull. Or work with the theme the core ships: NUXT_PUBLIC_THEME=starter.
```

`themes/starter/` is the theme in the repository, for work with no network and for the unit and component tests. `npm ci` (which runs `nuxt prepare`), `npm run typecheck`, `npm run lint` and `npm test` take it when no theme is named and the default is not pulled, so they need neither the lock nor the network. A site that wants another default runs `npm run theme:add -- <id>` and sets `NUXT_PUBLIC_THEME=<id>`; it may also remove `bogota` from its lock.

## The themes of the official image

The images bogd3v publishes (the site and the builder) carry the themes that [`themes.lock.json`](../../themes.lock.json) of this repository pins, and `starter`. The lock pins the default theme, and another official theme only when it has code ([ADR-0009](../adr/0009-theme-delivery-at-runtime.md#amendments), amendment of bogd3v/micelio#1080).

- **A theme without code needs no image.** A server installs it from the registry when the site settings name its exact version and digest, and needs `MICELIO_THEME_STORE` for it ([The deployment store](#the-deployment-store)). A static build installs it without a store ([The theme of the site](static-site.md#the-theme-of-the-site)). Without a store, a server activates only the themes of its image.
- **A theme with code that the image lacks needs an image of your own:** run `npm run theme:add -- <id>`, commit the lock and build. A new version of a theme with code arrives the same way, with a new image.
- **Which one a theme is:** `code` of each version in `registry` of `GET /api/theme/catalogue`, or the line that `theme:add` prints for a theme with code ("has code: only an image built with it can run its slots").

### When a theme you pin stops having code

This is for an image of your own that pins a theme with code, when a later version of that theme has none.

- An image built with the version that has code refuses the version without code from the registry, because the slots are chosen by id. The current theme stays.
- **To keep the theme in the image,** run `npm run theme:add -- <id>`, commit the lock and build. Site settings that name only the id go on working. Settings that name the exact version and digest of the old package must name the new ones.
- **To take it out of the image,** delete its entry from `themes.lock.json`, run `npm run theme:pull`, which removes its folder, commit the lock and build. Leave the file laid out as `theme:add` writes it, with no blank line and no trailing comma: the image build checks that (`theme:pull -- --frozen`), and `theme:pull` alone does not fix the layout. The site settings must then name the exact version and digest of the version without code, because an id alone names only a theme of the image. The site shows its default theme until the server has installed the other one.

## In the Docker image

The `Dockerfile` runs `npm run theme:pull -- --frozen` before `npm run build`. A site that pins themes commits `themes.lock.json` and builds its image from the repository; the image needs network access to the registry during the build, or a warm cache.

## The deployment store

`MICELIO_THEME_STORE` is a directory the server keeps compiled themes in, so a theme can be added without a new image ([how it works](../themes/theme-store.md), [ADR 0009](../adr/0009-theme-delivery-at-runtime.md)). Give it a volume that survives restarts, owned by and writable only by the user the server runs as: whoever can write the store can change what the site serves, so treat it like the image.

- A shared store (several replicas) needs a file system where creating a file exclusively works. That is not verified for network file systems yet; use one store per replica until it is.
- After a core upgrade, the themes the store holds are compiled again at boot from the packages it kept, with no request to the registry.
- Entries compiled for earlier core builds stay until you remove them: `npm run theme:prune -- --store <dir>` (from a checkout of the release you run, after `npm run build`, or with `--built-in` pointing at the image's `.output/server/micelio/store`) removes them and the packages nothing uses, and keeps the packages of the active and last good themes and of the site's [list of installed themes](#keep-themes-installed-without-activating-them). When the site has such a list, even an empty one, it also removes the compiled themes and packages that are none of those. The command does not read the CMS: it reads the list the server saved in `<dir>/v1/state.json`, so run it after the server read the last change. With no list saved it removes no theme compiled for the current core build. A request never removes anything.
- The Compose files live in `micelio-cms` ([install](install.md)). Its dynamic demo (`compose.demo.yml`) mounts a store, the volume `demo-themes` (bogd3v/micelio-cms#582). A Compose file of your own needs a volume that the user `65532`, the one the image runs as, can write; Docker creates an empty named volume owned by root.

## Switch the theme from the CMS

**Kind:** how-to. Goal: let an editor with the right role pick a theme in Strapi and see the site change with no build and no new image ([ADR 0009](../adr/0009-theme-delivery-at-runtime.md), #403).

1. Set `MICELIO_THEME_STORE` to a directory on a volume that survives restarts (see above). Without it only the themes built into the image can be picked.
2. In the site settings of the CMS (default language) the theme field names `themeId`, the exact `themeVersion` and the `themeDigest` of its package. The Super Admin can change it, and so can any role to which a Super Admin gave the permission **Change the theme of a site** (`plugin::micelio.themes.manage`) in Settings → Administration Panel → Roles; Strapi gives it to the Super Admin only. Such a role changes the theme on the **Themes** page: every boot of the CMS takes the theme fields of the site settings out of every role but the Super Admin's. No API token can change the theme, whatever its permissions ([docs/security.md](../security.md)).
3. The server reads the settings within a minute (`NUXT_SITE_CACHE_SECONDS`), resolves the pin in the background and switches when the new theme is complete. Pages keep the current theme until then; nothing waits for the registry.

What the server does with the pin, in order: it checks its grammar; uses a theme built into the image or already in the store; and otherwise, if `MICELIO_THEME_INSTALL` is on, downloads it from `MICELIO_THEME_REGISTRY` and checks the index, the tier (`MICELIO_THEME_TIERS`, default `official,verified`), the attestation and the digest, unpacks it with the safe unpack, validates the contract and the contrast and budget checks, and compiles it in a child process. A code theme (one with a slot component or `templates/`) activates only on an image built with that exact package. At most 6 installs an hour; a pin that failed waits a minute, then two, up to an hour; the store holds at most 50 entries and 256 MiB.

### Keep themes installed without activating them

The theme field of the site settings also has a list, `installed` (bogd3v/micelio-plugin-core#291): at most 8 themes of the registry, each an exact `themeId`, `themeVersion` and `themeDigest`.
The server installs each one in the background, by the steps and under the limits above, and activates none; switching to one of them later needs no download.
Only themes without code can be on it.
A list with more than 8 themes, a range or a missing digest is ignored whole, with one `theme.installed` line in the log that names the rule, and the last valid list stays.

- **Progress.** `pins` of `GET /api/theme/status` says `installed`, `installing` or `failed` for each, with the reason and whether the server tries again. A registry that is down is tried again after a minute, then after longer waits; a package the server refused is not: remove it or pick another version.
- **Limits.** The 6 installs an hour count every try, for the list and for the active theme together, so with an empty store a list of 8 takes about an hour. When an install is free again, the listed theme whose last try is the oldest goes first, and one never tried before all others, so listed themes that keep failing (a version the registry withdrew) do not hold back the rest. While a listed theme keeps failing, a switch to a theme that is not installed yet may have to wait too.
- **Remove.** A theme that leaves the list is no longer in the catalogue or in a preview at once, unless it is the active or the last good one. Its files stay until `npm run theme:prune`.
- **A CMS without the field** changes nothing: every theme of the store is offered, as before.

**Static and landing sites** have no server to switch, and ignore the list.
They read the same settings when they are generated, resolve them with the same checks
and fail the build, leaving the published site as it was, when the theme cannot be used:
[The theme of the site](static-site.md#the-theme-of-the-site).

**Seeing why it did not change.** `GET /api/theme/status` (public, from memory) answers the active theme, the requested pin, the last good theme, the last error (one line: the rule and the reason), the state of each theme of the list of installed themes (`pins`) and what the image can activate. A reason names the file of the package that was refused, such as `slots/ThemeIllustration/1.svg`, and never a path of the server. A failure never changes the site: the current theme stays. A registry that is down changes nothing already installed, and the server tries the same request again after a minute.

**Replicas.** Either mount one store for all replicas (a volume where creating a file exclusively works; the first replica to see a new pin installs it and the others find it installed) or give each replica its own volume and let each install (the limits then apply to each). A platform that installs centrally sets `MICELIO_THEME_INSTALL=false` and mounts the store read-only: a missing theme is then reported on the status, never downloaded. A deployment serves one site and follows that site's list: replicas of one site may share a store, and two sites must not, since the prune keeps the list of one. On a read-only store the server cannot save the active theme or the list, and logs one `theme.persist` warning for each change.

**After a core upgrade** the server compiles the active and last good themes again at boot from their kept packages, before the first request, with no request to the registry; these do not count toward the limits. The themes of the list of installed themes are compiled again the same way right after, in the background, while the server answers requests; until then `pins` says `installing`. The dynamic demo of `micelio-cms` mounts a store volume (`demo-themes`); a Compose file of your own needs one that the user `65532` can write ([The deployment store](#the-deployment-store)).
