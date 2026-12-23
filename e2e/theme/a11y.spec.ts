import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { PAGES, openPage } from './support'

for (const entry of PAGES) {
  test(`${entry.name} has no axe violations`, async ({ page }) => {
    await openPage(page, entry)
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    const summary = results.violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.target.join(' ')).join(' | ')}`)
    expect(summary).toEqual([])
  })
}

test('the specimen keeps every id unique after hydration', async ({ page }) => {
  const entry = PAGES.find(item => item.name === 'specimen')!
  await openPage(page, entry)
  const duplicates = await page.evaluate(() => {
    const count: Record<string, number> = {}
    for (const element of document.querySelectorAll('[id]')) count[element.id] = (count[element.id] ?? 0) + 1
    return Object.keys(count).filter(id => count[id]! > 1)
  })
  expect(duplicates).toEqual([])
})

test('the specimen keeps every reference inside an SVG pointing to an element', async ({ page }) => {
  const entry = PAGES.find(item => item.name === 'specimen')!
  await openPage(page, entry)
  const { uses, urls, dangling } = await page.evaluate(() => {
    const found = { uses: 0, urls: 0, dangling: [] as string[] }
    for (const element of document.querySelectorAll('svg, svg *')) {
      for (const { name, value } of element.attributes) {
        const use = element.localName === 'use' && name === 'href' && value.startsWith('#')
        const targets = use ? [value.slice(1)] : Array.from(value.matchAll(/url\(\s*["']?#([^"')]+)/g), match => match[1]!)
        found[use ? 'uses' : 'urls'] += targets.length
        for (const target of targets) if (!document.getElementById(target)) found.dangling.push(`${element.localName}[${name}] #${target}`)
      }
    }
    return found
  })
  // Both kinds are on the page, so an empty list is not an empty search
  expect(uses).toBeGreaterThan(0)
  expect(urls).toBeGreaterThan(0)
  expect(dangling).toEqual([])
})
