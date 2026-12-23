<script setup lang="ts">
import { variants } from '#micelio/specimen-variants'
import type { FieldGuideTopic } from '~/interfaces'
import { fieldGuideTopics } from '~/helpers/categoryList'
import { ARTICLE, CATEGORIES_SAMPLE, FEATURED_POST, POSTS } from '../fixtures'

const { t } = useI18n()
const { layout } = useThemeData()

// The variants the active theme does not use: the specimen registers every variant under its own name
const alternates = variants.filter(({ region, variant }) => layout[region] !== variant)
// Headers and footers
const chrome = alternates
  .filter(({ region }) => region === 'header' || region === 'footer')
  .map(({ region, variant, component }) => ({
    region,
    variant,
    component,
    view: resolveComponent(component),
    // A distinct label keeps the copy's navigation apart from the page's own (the columns footer labels its groups by heading)
    props: {
      ...(region === 'header' ? { active: 'blog', reading: false } : {}),
      ...(region === 'header' || variant === 'minimal' ? { label: t('specimen.regions.navLabel', { variant: t(`specimen.regions.variantNames.${variant}`) }) } : {}),
    },
  }))
// Post list, home and article variants
const content = alternates
  .filter(({ region }) => region === 'postList' || region === 'home' || region === 'article')
  .map(({ region, variant, component }) => ({ region, variant, component, view: resolveComponent(component) }))
// The copies repeat the ids of the active region; each gets its own (client side, specimen only; limits in docs/theme-testing.md)
const copies = ref<HTMLElement[]>([])
const ID_REFS = ['for', 'form', 'headers', 'aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'aria-details', 'aria-errormessage']

function renameRefs(frame: HTMLElement, from: string, to: string): void {
  for (const name of ID_REFS) {
    for (const element of frame.querySelectorAll(`[${name}~="${CSS.escape(from)}"]`)) {
      element.setAttribute(name, element.getAttribute(name)!.split(/\s+/).map(token => token === from ? to : token).join(' '))
    }
  }
  for (const element of frame.querySelectorAll(`a[href="#${CSS.escape(from)}"], use[href="#${CSS.escape(from)}"]`)) element.setAttribute('href', `#${to}`)
  // `url(#…)` in any attribute of an SVG element; a `style` set through the CSSOM holds it quoted
  for (const element of frame.querySelectorAll('svg, svg *')) {
    for (const { name, value } of element.attributes) {
      const renamed = value.replaceAll(`url(#${from})`, `url(#${to})`).replaceAll(`url("#${from}")`, `url("#${to}")`)
      if (renamed !== value) element.setAttribute(name, renamed)
    }
  }
}

function renameIds(frame: HTMLElement, index: number): void {
  const ids = new Map<string, string>()
  for (const element of frame.querySelectorAll('[id]')) {
    const next = `${element.id}-copy${index}`
    ids.set(element.id, next)
    element.id = next
  }
  for (const [from, to] of ids) renameRefs(frame, from, to)
}

onMounted(() => copies.value.forEach((frame, index) => renameIds(frame, index)))
const regions: Array<[string, string]> = Object.entries(layout)
// Counted here: a member access on a binding in the template makes vue-tsc read it as a ref and fail on its `.value`
const postCount = POSTS.length
const counts: Record<string, number> = Object.fromEntries(CATEGORIES_SAMPLE.map(category => [category.slug, category.count]))
const topics: FieldGuideTopic[] = fieldGuideTopics(CATEGORIES_SAMPLE, CATEGORIES_SAMPLE.length)
</script>

<template>
  <div class="myc-specimen-stack">
    <div>
      <h3 class="myc-specimen-label">{{ t('specimen.regions.active') }}</h3>
      <dl class="myc-specimen-variants">
        <template v-for="[region, variant] in regions" :key="region">
          <dt>{{ region }}</dt>
          <dd><code>{{ variant }}</code></dd>
        </template>
      </dl>
      <p class="myc-body-s">{{ t('specimen.regions.chrome') }}</p>
    </div>

    <div v-for="{ region, variant, component, view, props } in chrome" :key="component">
      <h3 class="myc-specimen-label">{{ t(`specimen.regions.${region}Variant`, { variant: t(`specimen.regions.variantNames.${variant}`) }) }}</h3>
      <div ref="copies" class="myc-specimen-frame">
        <component :is="view" v-bind="props" />
      </div>
    </div>

    <div v-for="{ region, variant, component, view } in content" :key="component">
      <h3 class="myc-specimen-label">{{ t(`specimen.regions.${region}Variant`, { variant: t(`specimen.regions.variantNames.${variant}`) }) }}</h3>
      <div ref="copies" class="myc-specimen-frame">
        <component :is="view" v-if="region === 'postList'" :posts="POSTS" view="grid" :federated="false" />
        <component :is="view" v-else-if="region === 'home'" :featured-post="FEATURED_POST" :total="postCount" :counts="counts" :topics="topics" />
        <component :is="view" v-else :post="ARTICLE" share-url="https://example.com/blog/specimen" draft />
      </div>
    </div>

    <div>
      <h3 class="myc-specimen-label">{{ t('specimen.regions.postList') }}</h3>
      <div class="myc-specimen-frame">
        <RegionPostList :posts="POSTS" view="grid" :federated="false" />
      </div>
      <div class="myc-specimen-frame">
        <RegionPostList :posts="POSTS" view="log" :federated="false" />
      </div>
    </div>

    <div>
      <h3 class="myc-specimen-label">{{ t('specimen.regions.home') }}</h3>
      <div class="myc-specimen-frame">
        <RegionHome :featured-post="FEATURED_POST" :total="postCount" :counts="counts" :topics="topics" />
      </div>
    </div>

    <div>
      <h3 class="myc-specimen-label">{{ t('specimen.regions.article') }}</h3>
      <div class="myc-specimen-frame">
        <RegionArticle :post="ARTICLE" share-url="https://example.com/blog/specimen" draft />
      </div>
    </div>
  </div>
</template>
