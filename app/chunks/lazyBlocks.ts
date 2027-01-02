// The article blocks that most articles do not have, and the badge of an About project with an icon or a link, in one chunk that BlocksRenderer.vue and ProjectCard.vue load when the page has one of them. One chunk for all: another
// one makes Rolldown split the runtime that every page loads (docs/performance.md, 2026-12-30). Not in `components/`, where Nuxt would take the file for a component

export { default as SectionBadge } from '~/components/section/SectionBadge.vue'
export { default as SectionGallery } from '~/components/section/SectionGallery.vue'
export { default as StrapiCalloutBlock } from '~/components/strapi/CalloutBlock.vue'
