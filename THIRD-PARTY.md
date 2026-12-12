# Third-party material

Micelio's license ([LICENSE](LICENSE), AGPL-3.0-only) and its theme exception ([LICENSE-EXCEPTION.md](LICENSE-EXCEPTION.md)) cover only the work of Micelio's contributors. **Third-party material is not part of that licensing**: Micelio's contributors do not relicense it, it is not offered under the AGPL or under the theme exception, and it keeps the license its authors gave it. Whoever reuses it follows that license, not Micelio's.

This applies to everything below and to any third-party material added later, listed here or not. When you add some, list it here with its source and license, keep its license file next to it, and annotate its path in [REUSE.toml](REUSE.toml), the machine-readable version of this list (`reuse lint` checks it in CI; the license texts are in `LICENSES/`).

## Dependencies

npm packages (`package.json`, `package-lock.json`) are distributed under their own licenses, which each package carries. `npm run lint:licenses` (`scripts/check-licenses.mjs`) fails when a production dependency has a license that is not on the allowlist of `@micelio/eslint-config` (the licenses that can be combined with AGPL-3.0); the exceptions and their reasons are in `scripts/licenses-allow.json`.

- `elkjs` (EPL-2.0), a dependency of `mermaid`, used unmodified and only on articles with diagrams, where it is sent to the browser as a separate file. EPL-2.0 is not on the compatible list; that file stays under the EPL-2.0, and its source is available at https://github.com/kieler/elkjs (version in `package-lock.json`).
- `sharp` (Apache-2.0) and `wawoff2` (MIT), which draw the social card of a draft on the server
  (`server/lib/socialCard.ts`), used unmodified and never sent to a browser.
  `sharp` brings its own libvips as `@img/sharp-libvips-*` (LGPL-3.0-or-later), as the image
  pipeline of `@nuxt/image` already did.
  `wawoff2` is Google's WOFF2 decoder compiled to WebAssembly, which unpacks the theme's font file
  in memory.
  Both licenses are on the compatible list; the texts ship with the packages, and the versions are
  in `package-lock.json`.
- `quickjs-emscripten-core` and `@jitl/quickjs-wasmfile-release-sync` (MIT), the JavaScript engine of the playground (QuickJS compiled to WebAssembly), used unmodified. The glue code and the `.wasm` file are sent to the browser as separate files under `/_islands/runtimes/`, only when a reader runs a JavaScript block. MIT is on the compatible list; the license text ships with each package, and QuickJS itself is MIT too (https://github.com/justjake/quickjs-emscripten, versions in `package-lock.json`).
- `pyodide` (MPL-2.0), CPython compiled to WebAssembly with its standard library, used unmodified and only when a reader presses Run on a Python block, where its files (`pyodide.mjs`, `pyodide.asm.mjs`, `pyodide.asm.wasm`, `python_stdlib.zip`, and a lock file that lists no packages) are sent to the browser from `/_islands/runtimes/`. They stay under the MPL-2.0 (and the licenses of Python and of the libraries Pyodide bundles); the source is https://github.com/pyodide/pyodide, tag 314.0.7 (the npm package `pyodide@314.0.7`).
- `three` (MIT, https://github.com/mrdoob/three.js), used unmodified by the `scene` section: only `WebGLRenderer`, `GLTFLoader`, the lights and the objects of a turntable are bundled, as a separate file under `/_islands/chunks/` that a browser downloads when a scene near the viewport starts (not under reduced motion, Save-Data or without WebGL2). The license text ships with the package (`node_modules/three/LICENSE`); the version is in `package-lock.json`.
- `@micelio/icons` (`AGPL-3.0-only AND MIT`, `micelio-plugin-core`), the glyphs the server draws into the sprite of a page (`server/utils/iconSprite.ts`), unmodified. The glyphs are Tabler Icons 3.51.0 (MIT, Copyright (c) 2020-2026 Paweł Kuna, https://github.com/tabler/tabler-icons), normalised by the package; they stay MIT and the package carries the notice (`NOTICE`, `THIRD-PARTY.md`, `LICENSES/`). They are read on the server and inlined as markup in the page; the browser fetches no glyph file. The version is in `package-lock.json`.

## Sigstore data

Apache-2.0, from the Sigstore project. Both files are data, used unmodified.

| File | What it is | Source |
| --- | --- | --- |
| `modules/theme/registry/trusted_root.json` | The trusted root of the Sigstore public-good instance (Fulcio certificate authority, Rekor and certificate transparency log keys, timestamp authority), against which theme attestations are verified offline (ADR 0009, section 3). | The TUF seeds of `@sigstore/tuf` 5.0.0 (the `trusted_root.json` target of `https://tuf-repo-cdn.sigstore.dev`). Refreshed in every Micelio release with `node scripts/refresh-trusted-root.mjs <version>` with the newest `@sigstore/tuf`. |
| `test/fixtures/sigstore/provenance.sigstore.json` | A real Sigstore bundle (the SLSA provenance of `@sigstore/verify` 4.1.2, signed by a GitHub Actions workflow of `sigstore/sigstore-js`), the test fixture for the offline verification. Test only; never shipped. | `https://registry.npmjs.org/-/npm/v1/attestations/@sigstore%2fverify@4.1.2` |

## Fonts

Under the SIL Open Font License 1.1; the license text ships next to each file. The licenses declare no Reserved Font Name.

| Font | Files | License |
| --- | --- | --- |
| Fraunces, The Fraunces Project Authors | `themes/starter/fonts/fraunces-latin-var.woff2` | OFL-1.1 (`OFL-Fraunces.txt`) |
| Archivo, The Archivo Project Authors | `app/assets/fonts/display/archivo-latin-wght.woff2` (curated display font, served at `/fonts/display/`) | OFL-1.1 (`OFL-Archivo.txt`) |
| Fraunces, The Fraunces Project Authors | `app/assets/fonts/display/fraunces-latin-wght.woff2` (curated display font, served at `/fonts/display/`) | OFL-1.1 (`OFL-Fraunces.txt`) |
| Bricolage Grotesque, The Bricolage Grotesque Project Authors | `app/assets/fonts/display/bricolage-grotesque-latin-wght.woff2` (curated display font, served at `/fonts/display/`) | OFL-1.1 (`OFL-BricolageGrotesque.txt`) |
| Newsreader, The Newsreader Project Authors | `app/assets/fonts/display/newsreader-latin-wght.woff2` (curated display font, served at `/fonts/display/`) | OFL-1.1 (`OFL-Newsreader.txt`) |
| Space Grotesk, The Space Grotesk Project Authors | `app/assets/fonts/display/space-grotesk-latin-wght.woff2` (curated display font, served at `/fonts/display/`) | OFL-1.1 (`OFL-SpaceGrotesk.txt`) |

The curated display fonts in `app/assets/fonts/display/` are subset from the variable TTFs of https://github.com/google/fonts at commit `7085eb89a950e85db5b166b7a58d414544b4140c` (fontTools 4.66.0). `scripts/perf/subset-display-fonts.py` (dev-only) downloads them from that commit, checks the source hashes below and reproduces the committed files byte for byte; `app/assets/fonts/display-sources.json` records the same hashes (and those of the license texts) and `test/displayFonts.test.ts` pins the woff2 ones.

| Font | Source in google/fonts | sha256 of the source TTF | sha256 of the woff2 |
| --- | --- | --- | --- |
| `archivo` | `ofl/archivo/Archivo[wdth,wght].ttf` | `0e094a7d3c7c4c25cf1310c4b30014f1dae9332220b1c2c88f4fa996f0b05053` | `c9bcd30d0f00a07d74c7a0dbf4336f468d74fc4652dd49a4b24449879276610d` |
| `fraunces` | `ofl/fraunces/Fraunces[SOFT,WONK,opsz,wght].ttf` | `177ff6c0f14e5550a3c624247cd1189611d4eb65d000b14944c63d967958abbb` | `6bd23f4e64df2430ce8560b3d2229716deace3e41ccf041d95b6a901e71c0b6e` |
| `bricolage-grotesque` | `ofl/bricolagegrotesque/BricolageGrotesque[opsz,wdth,wght].ttf` | `413e7357809ddd12fd80a96a8a396de0e401638d4acd3cb3e37532f0472ac682` | `f26bb2aefe86f916302b4f8111f87f54943b39b4b9f1c3a0ae0a95b840f8d3ee` |
| `newsreader` | `ofl/newsreader/Newsreader[opsz,wght].ttf` | `8a08d13f8a6c0d51be379a60af84f945f65369a67e509ee3c3bdcc421254d7c1` | `a5e07912d00cafd30239b7470b3d0c0466b2de110a7c29e941d48a6f57029524` |
| `space-grotesk` | `ofl/spacegrotesk/SpaceGrotesk[wght].ttf` | `acad6de1fc93436f5c0f1f4137751ef04f1aea3063e7036535970ffcfbd79f72` | `0d283ee847c39bb2afc4012de0882633ee0cf79a4fb1ff5665c29af2991b7fa5` |

## Password list

| File | What it is | Source | Licence |
| --- | --- | --- | --- |
| `server/lib/commonPasswords.json` | The 3000 most common passwords of at least 10 characters, lower case, in order of frequency (ASVS V6.2.4). A new password that equals one of them is refused when registering and when resetting | `Passwords/Common-Credentials/Pwdb_top-100000.txt` of [SecLists](https://github.com/danielmiessler/SecLists) at commit `3a5f62f0e18a1b8a36b25399aff0077f3706e5af`, built by `scripts/common-passwords.mjs` | MIT, copyright 2018 Daniel Miessler (`LICENSES/MIT.txt`; JSON holds no comment, so its licence line is in `REUSE.toml`). The list is a compilation of passwords that appeared in public leaks: SecLists does not state the terms of its upstream sources, and the maintainers accepted that risk on 2026-10-14 |

## Images

| Material | Files | Source and license |
| --- | --- | --- |
| Heroicons | `app/components/icons/*.vue` | [Heroicons](https://heroicons.com), MIT, Tailwind Labs (`app/components/icons/LICENSE-heroicons`) |

## Logos and trademarks

Logos of other projects are used only to link to them, unmodified, and remain trademarks of their owners. No license to them is granted.

| Logo | Files | Owner |
| --- | --- | --- |
| Mastodon | `app/components/myc/MycMastodonLogo.vue` | Mastodon gGmbH, [trademark policy](https://joinmastodon.org/trademark) |

## Names and marks of Micelio and BogDev

The names Micelio and BogDev, the Micelio logo and mark (`brand/`, outside the AGPL, see [TRADEMARKS.md](TRADEMARKS.md)), and the BogDev logos are the maintainer's own work. The mark of the Bogotá theme (`bogdev*.svg`, `copeton.png`, `og-image.png`) is too, and is in [micelio-themes](https://github.com/bogd3v/micelio-themes), which carries the same statement. Their files are distributed with the code under the AGPL, but no trademark rights are granted (AGPL section 7(e)): a fork or another site may not present itself as BogDev or as the official Micelio.

## Themes in this repository

`themes/starter/` is licensed under MIT-0 (`themes/starter/LICENSE`), so a theme started from it with `npm run theme:new` may take any license. BogDev's theme, `bogota`, is in [micelio-themes](https://github.com/bogd3v/micelio-themes) (AGPL-3.0-only, with its own fonts, photo and licence list) and is installed from the registry (`themes.lock.json`). The starter's font keeps the license listed above.

## Site content

What a site publishes with Micelio (articles, pages, images, comments and settings stored in the CMS) belongs to its authors and is licensed by them. It is not part of Micelio, and running Micelio places no license on it.

## Themes by others

A theme written by someone else follows the license its author chose; under [LICENSE-EXCEPTION.md](LICENSE-EXCEPTION.md) that can be any license, as long as the theme uses only the public theme contract.
