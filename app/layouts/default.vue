<script setup lang="ts">
import { withoutUndefined } from '~/helpers/site'
import type { HeaderSection } from '~/interfaces'
import { defineAsyncComponent } from 'vue'
import { headerSection, isReadingPath } from '~/helpers/header'

// Only a static or landing build renders the search island. The ternary is folded by __STATIC_BUILD__, so a dynamic build ships neither the chunk nor the link that prefetched it on every page (docs/performance.md)
const SearchIsland = __STATIC_BUILD__ ? defineAsyncComponent(() => import('~/components/myc/MycSearchIsland.vue')) : undefined

const route = useRoute()
const section = useHeaderSection()
const searchOn = useModule('search')
const { isStatic } = useStaticSite()

const isSearchOpen = ref(false)
const isMobileMenuOpen = ref(false)

const active = computed<HeaderSection | undefined>(() => headerSection(route.path))
const reading = computed<boolean>(() => isReadingPath(route.path))

useKeyboardShortcut('k', () => {
  if (searchOn.value) isSearchOpen.value = !isSearchOpen.value
})

onMounted(() => {
  window.addEventListener('skip-to-search', () => {
    isSearchOpen.value = true
  })
})
</script>

<template>
  <div class="myc-app">
    <LayoutSkipLinks />

    <RegionHeader
      v-bind="withoutUndefined({ active, section: section || undefined })"
      :reading="reading"
      :menu-open="isMobileMenuOpen"
      @search="isSearchOpen = true"
      @menu="isMobileMenuOpen = true"
    />

    <MycMenuSheet
      v-if="!isStatic"
      :open="isMobileMenuOpen"
      v-bind="withoutUndefined({ active })"
      @close="isMobileMenuOpen = false"
    />

    <component :is="SearchIsland" v-if="SearchIsland && searchOn && isStatic" />
    <MycSearchPalette v-if="searchOn && !isStatic" :open="isSearchOpen" @close="isSearchOpen = false" />

    <main id="main-content" class="myc-app-main" role="main">
      <slot />
    </main>

    <RegionFooter />

    <MycPrivacyNotice />

    <!-- Shown bottom right, above the notice: it is read after the page, before the tab bar -->
    <LayoutBackToTop />

    <MycTabBar
      v-bind="withoutUndefined({ active })"
      :menu-open="isMobileMenuOpen"
      @search="isSearchOpen = true"
      @menu="isMobileMenuOpen = true"
    />
  </div>
</template>
