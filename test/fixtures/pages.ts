// The page fixtures of the mock Strapi (e2e/fixtures/pages.mjs, which has no types), typed as far as the unit suites read them.
import { pageFixtures } from '../../e2e/fixtures/pages.mjs'

/** A page of the mock Strapi's fixtures: its slug and its sections, which each suite narrows to what it reads. */
interface PageFixture {
  slug: string
  sections: unknown[]
}

/** Every page of e2e/fixtures/pages.mjs. */
export const PAGE_FIXTURES = pageFixtures as PageFixture[]
