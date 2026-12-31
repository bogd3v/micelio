// The article blocks that most articles do not have, in one chunk that BlocksRenderer.vue loads when an article has one of them. One chunk for all: another
// one makes Rolldown split the runtime that every page loads (docs/performance.md, 2026-12-30). Not in `components/`, where Nuxt would take the file for a component

export { default as SectionGallery } from '~/components/section/SectionGallery.vue'
export { default as StrapiCalloutBlock } from '~/components/strapi/CalloutBlock.vue'
