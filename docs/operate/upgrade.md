# Upgrade Micelio

**Kind:** how-to. Goal: move a running site from one release to a newer one without losing content, in the order that keeps it working.

The rules come from [ADR 0010](../adr/0010-semantic-versioning.md) and section 7 of the [engineering standard](../engineering-standard.md). Read the release notes of the version you move to before you start.

## The rules

- **One release line.** `micelio` (the frontend) and `micelio-cms` (the CMS) share MAJOR and MINOR. "Micelio 1.4" is any `micelio 1.4.z` with any `micelio-cms 1.4.z`. PATCH numbers differ per repository.
- **CMS first.** Upgrade the CMS, then the frontend. The CMS of a release line also serves the frontend of the previous MINOR, so the site keeps working between the two steps.
- **Within a MAJOR, no manual step.** The new version runs its database migrations when it boots. Across a MAJOR the release notes say the order and any step you must do by hand.
- **Going back is not supported across a MINOR.** Restore the backup you took before the upgrade instead. See [Backup](backup.md).
- **Before 1.0.0 nothing is stable.** A breaking change raises the second number (`0.y.z`) and may remove or rename a contract (content types, the API, the theme contract, environment variables, image names) without a deprecation period. Read the notes of every `0.y` you cross, and pin `X.Y.Z` instead of `latest` or `X.Y`. The guarantees in the other rules (the CMS also serving the previous MINOR, migrations with no manual step, deprecation before removal) are the target from 1.0.0; before it, the release notes say what holds.
- **Only the latest release line gets fixes**, security fixes included. Move to it.

## 1. Read the release notes

Each release on GitHub starts with its **Upgrade notes**, written by hand. Then it states:

- **Breaking changes**, if any: what changed, who is affected and what to do.
- **The theme contract** the release implements (for example `1.4`). A theme package declares the contract it needs as `major.minor`; if your theme needs a different major, do not upgrade past it until the theme is updated.
- **The `micelio-cms` line** the release was tested with. Use the CMS of that line.
- **The minimum Node version** for the frontend and the minimum PostgreSQL version for the CMS.

The generated list of changes follows the notes.

## 2. Back up

Take a backup of the CMS database and its uploads before you change anything. The steps are in [Backup](backup.md).

## 3. Upgrade the CMS

Pull and start the new CMS image of the release line, with the same environment and volumes. Wait for its health check (`/_health`) to pass; the migrations run on this boot.

## 4. Upgrade the frontend

Pull and start the new frontend image, with the same environment. The frontend holds no data, so the step only changes the code it runs. Check that the site, the admin links and a sign-in work.

## Changes you may notice

- **Old browser preferences are not carried over.** A visitor whose browser still holds `bd-theme`, `devbog-theme` or `devbog-color-mode` (or `bd-read-articles` or `bd-privacy-notice`) and has not visited since 0.1.0 starts with the default mode, an empty read history and the privacy notice shown again. Nothing on the server changes.
- **The session cookie is `__Host-micelio_session`.** It was `micelio_session` before, and `bd_session` before that. The frontend no longer reads the older names (the fallback lasted one release line), so anyone still holding an old cookie signs in again. If you filter or log cookies by name (a reverse proxy, a WAF rule, an analytics exclusion), use the new name. The `__Host-` prefix needs the site to be served over HTTPS, as the cookie already did.
- **A static or landing build takes its theme from the site settings (0.6.0).**
  `npm run generate`, the builder image and `static-site.yml`
  read `themeId`, `themeVersion` and `themeDigest` before they render a page.
  `NUXT_PUBLIC_THEME` applies only when the settings name no theme,
  so a site that sets both changes its look.
  A theme that cannot be used (a code theme the image lacks, a tier the build does not install,
  a yanked version) fails every rebuild with a line that starts `Static theme:`,
  and the last published site stays.
  The rules are in [The theme of the site](static-site.md#the-theme-of-the-site).
- **Bogotá is no longer in the repository (0.6.0).**
  It is served from the registry as `bogota@1.0.1`, pinned in `themes.lock.json`,
  and the images install it when they are built, so those who pull them do nothing.
  Building from source needs `npm run theme:pull -- --frozen` after `npm ci`,
  or `NUXT_PUBLIC_THEME=starter` to build offline.
  A site whose `themes.lock.json` does not pin `bogota` and relies on the default theme
  runs `npm run theme:add -- bogota` or names another theme.
  See [The default theme](themes.md#the-default-theme).
- **The frontend joins release line 0.7 (0.7.0).**
  No route, field, variable, image or Compose name changes.
  The frontend answers `GET /_health` with its version, so a site on `@micelio/strapi-plugin-core` `0.2.0`
  (`micelio-cms` 0.6.x and 0.7.0) sees the optional check `frontend-release-line` of the core report `fail`
  for this frontend, on the status page and in `npx micelio doctor`.
  The check never stops a boot; it clears when `micelio-cms` raises the core to the release that declares `"micelio": "0.7"`.
  Upgrade the CMS first, then the frontend. This frontend runs on `micelio-cms` 0.6 and 0.7.
- **The frontend joins release line 0.8 (0.8.0).**
  No route, field, variable, image or Compose name changes.
  Sites on `@micelio/strapi-plugin-core` `0.2.0` (`micelio-cms` 0.7.0) or `0.4.0` (`micelio-cms` 0.8.0)
  see its optional check `frontend-release-line` report `fail` for this frontend,
  on the status page and in `npx micelio doctor`, until `micelio-cms` installs a core that declares `"micelio": "0.8"`.
  The check never stops a boot.
  Upgrade the CMS first, then the frontend. This frontend also runs on `micelio-cms` 0.7,
  where the CMS has no redirects route: the frontend logs `cms.redirects` and serves no slug redirects.
- **The frontend joins release line 0.9 (0.9.0).**
  No route, field, variable, image or Compose name changes.
  Sites on `micelio-cms` 0.8 (`@micelio/strapi-plugin-core` `0.4.0`)
  see its optional check `frontend-release-line` report `fail` for this frontend,
  on the status page and in `npx micelio doctor`, until they upgrade to `micelio-cms` 0.9.
  The check never stops a boot.
  Upgrade the CMS first, then the frontend.
- **The frontend needs `micelio-cms` 0.10 (0.10.0).**
  The page request asks the CMS for the `group` key of each block and for the `reusable` block (ADR 0022),
  and reads the reusable blocks a page references from `GET /api/reusable-blocks`.
  A `micelio-cms` older than 0.10.0 has neither component and answers `400`,
  so every page of the site answers `502`.
  Upgrade the CMS to 0.10.0 first, then the frontend.
  The read tokens need `plugin::micelio.reusable-block.find`, which `micelio-cms` 0.10.0 grants at boot.
- **The frontend joins release line 0.11 (0.11.0).**
  Upgrade the frontend first this time, then the CMS:
  `micelio-cms` 0.11 moves every gallery and slider to a new shape,
  which a frontend older than 0.11.0 does not draw.
  This frontend draws both shapes and runs on `micelio-cms` 0.10.
  From a `micelio-cms` older than 0.10.0, upgrade the CMS to 0.10.0 before this frontend:
  it asks for the `code` and `table` blocks and for the `items` of a gallery,
  which an older CMS does not have, so every page, every article and the About page would answer `502`.
  On `micelio-cms` 0.10 the optional check `frontend-release-line` reports `fail` for this frontend,
  on the status page and in `npx micelio doctor`, until the CMS is on 0.11. The check never stops a boot.
  If you build an image with a theme of your own, run `npm run theme:check` first:
  an `.svg` in `slots/` that is not a declarative slot file, or that fills a slot which also has a component,
  now fails the check and the build. Move it to `images/`, or keep one form of the slot.
  A post list with no articles shows its title and a sentence, where it showed nothing,
  and `GET /api/pages/:slug` leaves `posts` out of a list the server did not resolve, where it sent an empty list.
- **The uploaded icons of a Feature grid stop rendering (the release after 0.11.0).**
  The icon of a feature is now a name from the list of icons, drawn in the colors of the theme.
  An image uploaded as the icon of an item is no longer shown; the item keeps its title and text, and the file stays in the media library.
  The editor picks a name once `micelio-cms` offers the list in that field, in the release whose boot log reports each upload it removes.
  Until then the item has no icon.
  This frontend also draws the **Link** and the **Badges** of a feature, which `micelio-cms` stores since 0.10.0.
  It asks for the **Custom icon** of a badge, which `micelio-cms` serves in the page request since 0.11.0 (bogd3v/micelio-cms#581).
  An older CMS answers `400`, so every page of the site answers `502`.
  The entry on plans below needs a newer `micelio-cms` still, so from release line 0.11
  upgrade `micelio-cms` to the release after 0.11.0, then this frontend.
  From release line 0.10, do not skip the frontend 0.11.0. Upgrade in three steps:
  the frontend to 0.11.0, then `micelio-cms` to the release after 0.11.0, then this frontend.
  The CMS cannot go first, because a frontend older than 0.11.0 shows no gallery and no slider with it (the entry above).
  This release starts a new release line, so on `micelio-cms` 0.11 the optional check `frontend-release-line` reports `fail` for this frontend,
  on the status page and in `npx micelio doctor`, until the CMS is on the same line. The check never stops a boot.
- **Breaking: a newer `micelio-cms` has to be in place first (the release after 0.11.0).**
  This frontend draws the **Prices** and the **Feature items** of each plan of a Pricing section and asks for both,
  which `micelio-cms` stores since the release after 0.11.0 (bogd3v/micelio-cms#646).
  It also draws the **Bullets** of a Media showcase and asks for them, and `micelio-cms` stores them since the same release (bogd3v/micelio-cms#649).
  The same holds for the **Media** of a Call to action (bogd3v/micelio-cms#651) and for the **Tabs** and **Callout** blocks,
  which an article may have too (bogd3v/micelio-cms#657, bogd3v/micelio-cms#655).
  The About page asks for the **Badges** of each project, which `micelio-cms` stores since the same release (bogd3v/micelio-cms#654).
  Upgrade the CMS to that release, then this frontend. On `micelio-cms` 0.11.0 or older the CMS answers `400` to the request of a page, of an article and of the About page,
  so every page, every article and the About page of the site answer `502`.
  A plan that has only **Features**, **Price** and **Period** looks as it did, and so do a Media showcase without bullets, a Call to action without a picture and a project that has only **Stack**. Nothing has to be filled in.

## Image tags

The images are published as `ghcr.io/bogd3v/micelio` (frontend), `ghcr.io/bogd3v/micelio-builder` (static site builder) and `ghcr.io/bogd3v/micelio-cms` (CMS). Each release `vX.Y.Z` publishes these tags:

| Tag | Moves | Use it for |
| --- | --- | --- |
| `X.Y.Z`, for example `0.1.0` | Never | An exact version. Pin production to this. |
| `X.Y`, for example `0.1` | With each PATCH of the line | Following the patches of a line without a MINOR change. |
| `latest` | With each stable release | The newest stable release. It may be a new MINOR or MAJOR. |
| `edge` | With each merge to `main` | Testing only. Not a release. |
| A commit SHA | Never | A specific build of `main`. |

A release candidate, `vX.Y.Z-rc.N`, moves neither `X.Y` nor `latest`.

[ADR 0010](../adr/0010-semantic-versioning.md) sets the first release as `v0.1.0`. Until it is published, the repositories have no `vX.Y.Z` tag, so pin a build by its commit SHA.

The compose file for the demo pulls `latest` by default. Pin it before you keep a demo running for a long time (see [Run a demo site](install.md)).

## Pin the versions

Set the images with their tags. In a Compose file:

```bash
MICELIO_CMS_IMAGE=ghcr.io/bogd3v/micelio-cms:0.1
MICELIO_IMAGE=ghcr.io/bogd3v/micelio:0.1
```

Use the same release line for both images. Upgrade by changing the tag, then restarting the service, CMS first.

Do not run `edge` or a commit SHA in production. Do not rely on `latest` for an unattended upgrade: it can move to a new MINOR or MAJOR, and that upgrade needs the steps above.

## Going back

Going back across a MINOR is not supported: once the new CMS has run its migrations, the database may not work with the previous release. To return to an earlier version:

1. Stop the frontend and the CMS.
2. Restore the database and the uploads from the backup you took before the upgrade.
3. Start the earlier release, CMS first, with the same tags as before.

## Versions and deprecations

A deprecated option keeps working for at least one more MINOR and prints a warning at boot or build that names its replacement. The release notes list each deprecation. Removals happen only in a MAJOR (before 1.0.0, in a later `0.y` release).
