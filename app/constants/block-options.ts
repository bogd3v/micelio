// Where the presentation options vocabulary (`~/interfaces`, `BLOCK_OPTIONS`) is narrower than its values. Declarations only.

/** The blocks of an article, where `width: full` is refused. */
export const ARTICLE_BLOCK_UIDS: readonly string[] = ['shared.quote', 'shared.media', 'shared.slider', 'shared.playground']

/** Content fields that have the name of an option of the vocabulary, by component: the block's own schema declares them, so they are not read as options. */
export const CONTENT_OPTION_NAMES: Readonly<Record<string, readonly string[]>> = { 'shared.table': ['columns'] }

/** The only block that offers `columns: 6`. */
export const SIX_COLUMNS_BLOCK = 'section.logo-cloud'

/**
 * The names of the options vocabulary that have no `data-<name>` hook: no attribute on a block's root and no core rule (ADR-0018, section 1).
 *
 * @remarks
 * Both are rendered without one: `iconStyle`, which a section exposes, chooses the drawing that enters the page's sprite, and `iconPosition`,
 * a field of a link (`PageLink`) and no option of a block, is read by `SectionLink.vue`.
 * `optionAttributes`, the generated hooks reference and the theme contract tests of `test/blockOptions.test.ts` skip them; a name leaves the list when the theme contract gives it a hook.
 */
export const UNHOOKED_OPTION_NAMES: readonly string[] = ['iconStyle', 'iconPosition']
