# Drawn marks

Three data-only themes on the default layout, one for each value of `mark` in `theme.json` (ADR 0005, section 4, amendment of 2026-12-01): `mark-symbol`, `mark-name` and `mark-both`. `mark-both` also draws three illustrations, a hero, a compact hero and a divider. They declare `"contract": 2` and their CSS selects no hook of 2.6, which the core does not implement yet.

`e2e/declarative-slots.spec.ts` (`playwright.declarative-slots.config.ts`) starts on `mark-both` and switches among the three while the server runs. The e2e build loads this folder through `MICELIO_THEME_DIRS` (`deploy.yml`), and the check of each is `MICELIO_THEME_DIRS=test/fixtures/drawn-marks npm run theme:check -- mark-both`.
