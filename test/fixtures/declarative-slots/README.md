# Declarative slots

A theme with one declarative file per slot (ADR 0005, section 4, amendment of 2026-12-01) and no component: it passes
`theme:check` and `theme:pack` (`MICELIO_THEME_DIRS=test/fixtures/declarative-slots`). `test/themeSlotSvg.test.ts` copies it and
adds one refused construct per case. `.github/workflows/theme-admission-fixtures.yml` admits it on the shared build, budgets and axe
included, and checks the slot files its report lists.
