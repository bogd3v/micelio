// Strapi `page` fixtures shared by both mocks; they mirror the CMS seed's showcase page (en `showcase`, es `muestra`)

import { withIds } from './ids.mjs'

function media(id, name, extra = {}) {
  return { id, documentId: `media-${id}`, url: `/uploads/${name}`, alternativeText: name, width: 1200, height: 630, mime: 'image/png', ...extra }
}

// As Strapi answers a link: the fields nobody filled are null and `iconPosition` has its stored default
function link(label, url, extra = {}) {
  return { id: 1, label, url, icon: null, iconPosition: 'start', external: null, download: null, ...extra }
}

// As Strapi answers the fields of a plan that replace `features`, `price` and `period`, on a plan that has only the old ones (bogd3v/micelio-cms#469)
const newPlanFields = { featureItems: [], prices: [], currency: null, priceNote: null, highlightLabel: null }

// As Strapi answers the two fields of a media showcase that nobody filled; `/showcase-fields` has them filled (bogd3v/micelio-cms#463)
const newShowcaseFields = { eyebrow: null, bullets: [] }

// `landing` is the page of a site with no blog (MOCK_NO_ARTICLES=1): its links go to the privacy page instead of the blog
function showcaseSections(es, landing) {
  const t = (en, spanish) => (es ? spanish : en)
  const prefix = es ? '/es' : ''
  const blog = `${prefix}/${landing ? 'privacy' : 'blog'}`
  return [
    {
      id: 1,
      __component: 'section.hero',
      variant: 'split',
      title: t('Grow food where you live', 'Cultiva comida donde vives'),
      text: t('Field Notes is a demo of every section.', 'Notas de campo es una muestra de todas las secciones.'),
      // A badge with no icon: the only catalogue icon of the showcase is the callout's; a split hero draws its media, never its background (bogd3v/micelio-cms#460)
      badge: { id: 1, text: t('Spring notes', 'Notas de primavera'), icon: null },
      primaryLink: link(t('Read the notes', 'Leer las notas'), blog),
      secondaryLink: link('Micelio', 'https://github.com/bogd3v/micelio'),
      media: media(101, 'hero.png'),
      background: null,
    },
    {
      id: 2,
      __component: 'section.feature-grid',
      variant: 'grid',
      eyebrow: t('The basics', 'Lo básico'),
      anchor: t('what-you-need', 'lo-que-necesitas'),
      title: t('What you need', 'Lo que necesitas'),
      text: null,
      items: [
        // No `icon`: the page does not ask for the upload a CMS from before the icon was a name stores, and Strapi leaves out what is not asked for (bogd3v/micelio-cms#461)
        { id: 1, title: t('Light', 'Luz'), text: t('Four hours of sun.', 'Cuatro horas de sol.'), link: link(t('Read the notes', 'Leer las notas'), blog), badges: [] },
        {
          id: 2,
          title: t('Pots', 'Macetas'),
          text: null,
          link: null,
          badges: [
            { id: 1, label: t('Balcony', 'Balcón'), icon: null, url: null, customIcon: null },
            { id: 2, label: 'Circle Seeds', icon: null, url: 'https://circle.example.com', customIcon: media(102, 'logo-circle.svg', { mime: 'image/svg+xml', width: 120, height: 40 }) },
          ],
        },
        { id: 3, title: t('Patience', 'Paciencia'), text: t('A season or two.', 'Una o dos temporadas.'), link: null, badges: [] },
      ],
    },
    {
      id: 3,
      __component: 'section.media-showcase',
      variant: 'left',
      title: t('A balcony in spring', 'Un balcón en primavera'),
      text: t('Lettuce, basil and **cherry tomatoes**.', 'Lechuga, albahaca y **tomates cherry**.'),
      ...newShowcaseFields,
      media: media(104, 'balcony.png'),
      link: link(t('How to start', 'Cómo empezar'), landing ? blog : `${blog}/${t('starting-a-balcony-garden', 'empezar-una-huerta-en-el-balcon')}`),
    },
    {
      id: 4,
      __component: 'section.stats',
      variant: 'cards',
      title: t('One small garden', 'Una huerta pequeña'),
      items: [
        { id: 1, value: '4 h', label: t('of sun a day', 'de sol al día') },
        { id: 2, value: '12', label: t('pots', 'macetas') },
        { id: 3, value: '3', label: t('months to compost', 'meses para el compost') },
      ],
    },
    {
      id: 5,
      __component: 'section.logo-cloud',
      variant: 'row',
      treatment: 'monochrome',
      title: t('Friends of the garden', 'Amigos de la huerta'),
      logos: [
        { id: 1, image: media(105, 'logo-circle.svg', { mime: 'image/svg+xml', width: 120, height: 40 }), name: 'Circle Seeds', url: 'https://circle.example.com' },
        { id: 2, image: media(106, 'logo-square.svg', { mime: 'image/svg+xml', width: 120, height: 40 }), name: 'Square Soil', url: null },
      ],
    },
    // The `tabs` block (bogd3v/micelio-cms#465), here so e2e/contract/mock-shape.spec.ts compares its shape with the demo CMS's: with no icon,
    // and far from the scene, whose budget would count this island too. `/tabs-fields` has the rest
    {
      id: 16,
      __component: 'shared.tabs',
      variant: 'tabs',
      iconStyle: 'outline',
      items: [
        { id: 1, label: t('In a pot', 'En maceta'), body: t('Water **every day** in summer.', 'Riega **todos los días** en verano.'), icon: null },
        { id: 2, label: t('In the ground', 'En el suelo'), body: t('Water twice a week.', 'Riega dos veces por semana.'), icon: null },
      ],
    },
    // The `callout` block (bogd3v/micelio-cms#464), here for the same comparison. It has no icon of its own, so the response carries the one of its kind. `/callout-fields` has the rest
    {
      id: 17,
      __component: 'shared.callout',
      kind: 'tip',
      title: t('Before you sow', 'Antes de sembrar'),
      body: t('Water the soil **the day before**.', 'Riega la tierra **el día antes**.'),
      icon: null,
      iconStyle: 'outline',
    },
    {
      id: 6,
      __component: 'section.testimonials',
      variant: 'grid',
      title: t('What neighbors say', 'Lo que dicen los vecinos'),
      items: [
        { id: 1, quote: t('The basil smells all the way to the street.', 'La albahaca se huele hasta la calle.'), author: 'Sam', role: t('Neighbor', 'Vecino'), avatar: media(107, 'sam.png', { width: 96, height: 96 }), sourceUrl: 'https://garden.example.com/letters/1', logo: media(105, 'logo-circle.svg', { mime: 'image/svg+xml', width: 120, height: 40 }), rating: 4 },
        { id: 2, quote: t('I started my own pots.', 'Empecé mis macetas.'), author: 'Robin', role: null, avatar: null, sourceUrl: null, logo: null, rating: null },
      ],
    },
    {
      id: 7,
      __component: 'section.pricing',
      variant: 'cards',
      title: t('Seed boxes', 'Cajas de semillas'),
      text: null,
      plans: [
        { id: 1, name: t('Starter', 'Inicial'), price: '$5', period: t('per season', 'por temporada'), features: t('3 seed packs\nA planting guide', '3 sobres de semillas\nUna guía de siembra'), recommended: false, link: null, ...newPlanFields },
        { id: 2, name: t('Gardener', 'Huertera'), price: '$12', period: null, features: '8 seed packs', recommended: true, link: link(t('Choose', 'Elegir'), '/'), ...newPlanFields },
      ],
    },
    {
      id: 8,
      __component: 'section.faq',
      variant: 'list',
      title: t('Questions', 'Preguntas'),
      items: [
        { id: 1, question: t('Do I need a garden?', '¿Necesito un jardín?'), answer: t('No: a balcony is enough.', 'No: basta un balcón.'), defaultOpen: false },
        { id: 2, question: t('Is this site real?', '¿Este sitio es real?'), answer: t('It is a demo of [Micelio](https://github.com/bogd3v/micelio).', 'Es una demostración de [Micelio](https://github.com/bogd3v/micelio).'), defaultOpen: true },
      ],
    },
    {
      id: 9,
      __component: 'section.cta',
      variant: 'banner',
      title: t('Start this weekend', 'Empieza este fin de semana'),
      text: t('One pot, one plant.', 'Una maceta, una planta.'),
      primaryLink: link(t('Read the guide', 'Leer la guía'), blog),
      secondaryLink: null,
      media: null,
    },
    {
      id: 10,
      __component: 'section.post-list',
      variant: 'cards',
      title: t('From the garden', 'Desde la huerta'),
      category: { id: 21, documentId: 'cat-software', slug: 'software' },
      tag: null,
      count: 3,
      showExcerpt: true,
      sort: 'newest',
    },
    {
      id: 11,
      __component: 'section.newsletter',
      variant: 'card',
      title: t('Notes by email', 'Notas por correo'),
      text: t('One email per season.', 'Un correo por temporada.'),
      buttonLabel: t('Subscribe', 'Suscribirme'),
      consentText: t('I agree to receive one email per season.', 'Acepto recibir un correo por temporada.'),
      successMessage: null,
      placeholder: null,
    },
    {
      id: 12,
      __component: 'section.rich-text',
      body: t('## About this page\n\nEvery section appears once.', '## Sobre esta página\n\nCada sección aparece una vez.'),
    },
    {
      id: 13,
      __component: 'section.gallery',
      variant: 'grid',
      title: t('Through the year', 'A lo largo del año'),
      // The shape the CMS stores once the content moved (bogd3v/micelio-cms#446): `items` with a caption and a credit each, and no `images`
      images: [],
      items: [
        { id: 1, file: media(104, 'balcony.png'), caption: t('The balcony in April.', 'El balcón en abril.'), credit: { id: 1, kind: 'photo', author: 'Field Notes', authorUrl: null, source: null, sourceUrl: null, license: 'own-work', licenseUrl: null, modifications: null } },
        { id: 2, file: media(108, 'summer.png'), caption: t('The same balcony in July.', 'El mismo balcón en julio.'), credit: null },
        { id: 3, file: media(109, 'autumn.png'), caption: null, credit: null },
      ],
    },
    {
      id: 14,
      __component: 'section.scene',
      variant: 'inline',
      model: media(110, 'triangle.glb', { mime: 'model/gltf-binary', width: null, height: null }),
      poster: media(111, 'triangle-poster.png'),
      alt: t('A green triangle', 'Un triángulo verde'),
      title: t('A scene', 'Una escena'),
      text: null,
    },
    // The `table` block (bogd3v/micelio-cms#449), here so e2e/contract/mock-shape.spec.ts compares its shape with the demo CMS's
    {
      id: 15,
      __component: 'shared.table',
      caption: t('When to sow, by crop', 'Cuándo sembrar, por cultivo'),
      columns: [
        { id: 1, label: t('Crop', 'Cultivo'), align: 'start' },
        { id: 2, label: t('Sow', 'Siembra'), align: 'start' },
        { id: 3, label: t('Days to harvest', 'Días hasta la cosecha'), align: 'center' },
      ],
      rows: [
        { id: 1, cells: [t('Lettuce', 'Lechuga'), t('Spring', 'Primavera'), '60'] },
        { id: 2, cells: [t('Tomato', 'Tomate'), t('Late spring', 'Final de primavera'), '80'] },
      ],
      headerColumn: true,
    },
  ]
}

function showcase(es, landing = false) {
  return {
    id: es ? 2 : 1,
    documentId: 'page-showcase',
    title: es ? 'Muestra' : 'Showcase',
    slug: es ? 'muestra' : 'showcase',
    locale: es ? 'es' : 'en',
    publishedAt: '2026-10-01T10:00:00.000Z',
    seo: {
      id: 61,
      metaTitle: es ? 'Notas de campo' : 'Field Notes',
      metaDescription: es ? 'Una muestra de todas las secciones que puede usar una página de Micelio.' : 'A demo of every section a Micelio page can use.',
      metaImage: media(112, 'page-og.png'),
    },
    sections: showcaseSections(es, landing),
    localizations: [{ id: es ? 1 : 2, documentId: 'page-showcase', slug: es ? 'showcase' : 'muestra', locale: es ? 'en' : 'es' }],
  }
}

// An unknown component, an invalid section and a post list that matches no posts
const partial = {
  id: 3,
  documentId: 'page-partial',
  title: 'Partial',
  slug: 'partial',
  locale: 'en',
  seo: null,
  sections: [
    { id: 1, __component: 'section.hero', variant: 'centered', title: 'Kept', text: null, primaryLink: null, secondaryLink: null, media: null },
    { id: 2, __component: 'section.carousel', title: 'Unknown to this frontend' },
    { id: 3, __component: 'section.cta', variant: 'banner', title: null },
    { id: 4, __component: 'section.post-list', variant: 'list', title: null, category: { id: 99, slug: 'nothing-here' }, tag: null, count: 3 },
  ],
  localizations: [],
}

// Six post lists: only the first four are resolved
const manyLists = {
  id: 4,
  documentId: 'page-many-lists',
  title: 'Many lists',
  slug: 'many-lists',
  locale: 'en',
  seo: null,
  sections: Array.from({ length: 6 }, (_, index) => ({
    id: index + 1,
    __component: 'section.post-list',
    variant: 'cards',
    title: `List ${index + 1}`,
    category: { id: 21, slug: 'software' },
    tag: null,
    count: 2,
  })),
  localizations: [],
}

// A textured scene that opens the page: its poster is the LCP element, and its model carries an image (e2e/scene)
const sceneHero = {
  id: 5,
  documentId: 'page-scene-hero',
  title: 'Scene hero',
  slug: 'scene-hero',
  locale: 'en',
  seo: null,
  sections: [
    {
      id: 1,
      __component: 'section.scene',
      variant: 'background',
      model: media(210, 'textured.glb', { mime: 'model/gltf-binary', width: null, height: null }),
      poster: media(211, 'triangle-poster.png', { width: 1600, height: 900 }),
      alt: 'A green triangle',
      title: 'A hero scene',
      text: 'Drawn behind this text.',
    },
    { id: 2, __component: 'section.rich-text', body: '## After the scene\n\nText below.' },
    // The `prose` block of the catalogue in a page, next to the `section.rich-text` it replaces (bogd3v/micelio-cms#445)
    { id: 3, __component: 'shared.rich-text', body: '## Prose in a page\n\nThe same Markdown as an article.\n\n## Prose in a page' },
    // The `code` block in a page (bogd3v/micelio-cms#448): highlighted on the server, with its file name, a marked line and a caption
    { id: 4, __component: 'shared.code', code: '$ docker compose up --build\n# the site answers on http://localhost:3000', language: 'bash', filename: 'terminal', highlight: [1], caption: 'The command that starts the demo.' },
  ],
  localizations: [],
}

// A table of eight columns, wider than a phone (e2e/table.spec.ts)
const wideTable = {
  id: 11,
  documentId: 'page-wide-table',
  title: 'Wide table',
  slug: 'wide-table',
  locale: 'en',
  seo: null,
  sections: [{
    id: 1,
    __component: 'shared.table',
    caption: 'Harvest of each crop by month, in kilograms, as written down in the notebook of the garden.',
    columns: ['Crop', 'January', 'February', 'March', 'April', 'September', 'October', 'November'].map((label, index) => ({ id: index + 1, label, align: index ? 'center' : 'start' })),
    rows: [
      { id: 1, cells: ['Lettuce', '1.2', '1.4', '2.0', '2.2', '1.8', '1.1', '0.9'] },
      { id: 2, cells: ['Tomatoes', '0.0', '0.0', '0.4', '1.6', '3.2', '2.4', '1.0'] },
    ],
    headerColumn: true,
  }],
  localizations: [],
}

// A page with the `group` key (ADR-0022, section 2) and a `reusable` block (section 1), as the plugin's content API answers them: `group`
// is a component with `groupId` and `tone`, and the relation of `reusable` is `reusableBlock`. It is its own page, and not part of the
// showcase, because `e2e/contract/mock-shape.spec.ts` compares the showcase with the CMS image, whose components have neither: a `group`
// the mock answers on a block that image does have fails it as a key "in the mock, not in the CMS". A page that no suite compares has none
// of that limit. The relation carries what the content API sends, the document id and the ids of the entry.
const composition = {
  id: 8,
  documentId: 'page-composition',
  title: 'Composition',
  slug: 'composition',
  locale: 'en',
  seo: null,
  sections: [
    { id: 1, __component: 'section.hero', variant: 'centered', title: 'A band', text: null, primaryLink: null, secondaryLink: null, media: null, group: { id: 1, groupId: 'band-1', tone: 'accent' } },
    { id: 2, __component: 'section.stats', variant: 'row', title: 'In the same band', items: [{ id: 1, value: '3', label: 'members' }], group: { id: 2, groupId: 'band-1', tone: 'accent' } },
    { id: 3, __component: 'section.reusable', reusableBlock: { id: 31, documentId: 'reusable-newsletter' }, group: { id: 3, groupId: 'band-1', tone: 'accent' } },
    { id: 4, __component: 'section.cta', variant: 'card', title: 'Outside any band', text: null, primaryLink: null, secondaryLink: null, media: null, group: null },
    { id: 5, __component: 'section.reusable', reusableBlock: { id: 32, documentId: 'reusable-announcement' }, group: null },
    { id: 6, __component: 'section.reusable', reusableBlock: null },
  ],
  localizations: [],
}

// One section for each value of each option on each block that exposes it, and a plain twin of each block, for the table of
// e2e/theme/block-values.spec.ts: the title of a section is its key, "<block> <option>=<value>", and the twin's "<block> plain"
const items = names => names.map((title, index) => ({ id: index + 1, icon: null, title, text: `Item ${title}` }))
const logos = [1, 2, 3, 4, 5, 6].map(id => ({ id, image: media(105 + id, 'logo-circle.svg', { mime: 'image/svg+xml', width: 120, height: 40 }), name: `Logo ${id}`, url: null }))
const valueBlocks = {
  'hero-split': (title, o) => ({ __component: 'section.hero', variant: 'split', title, text: 'Text of the hero, longer than its title so that the head is as wide as the text.', primaryLink: link('Go', '/'), secondaryLink: null, media: media(301, 'hero.png'), ...o }),
  'hero-centered': (title, o) => ({ __component: 'section.hero', variant: 'centered', title, text: 'Text of the hero, longer than its title so that the head is as wide as the text.', primaryLink: link('Go', '/'), secondaryLink: null, media: media(301, 'hero.png'), ...o }),
  'feature-grid': (title, o) => ({ __component: 'section.feature-grid', variant: 'grid', title, text: null, items: items(['A', 'B', 'C', 'D', 'E', 'F']), ...o }),
  'showcase': (title, o) => ({ __component: 'section.media-showcase', variant: 'stacked', title, text: null, ...newShowcaseFields, media: media(300, 'balcony.png'), link: null, ...o }),
  'stats': (title, o) => ({ __component: 'section.stats', variant: 'row', title, items: ['A', 'B', 'C', 'D', 'E', 'F'].map((label, index) => ({ id: index + 1, value: String(index + 1), label })), ...o }),
  'logo-cloud': (title, o) => ({ __component: 'section.logo-cloud', variant: 'row', title, logos, ...o }),
  'testimonials': (title, o) => ({ __component: 'section.testimonials', variant: 'grid', title, items: ['A', 'B', 'C'].map((author, index) => ({ id: index + 1, quote: `Quote ${author}`, author, role: null, avatar: null })), ...o }),
  // Six quotes with the sourceUrl, the logo and the rating (#451), for the columns the block offers
  'testimonials-wall': (title, o) => ({ __component: 'section.testimonials', variant: 'grid', title, items: ['A', 'B', 'C', 'D', 'E', 'F'].map((author, index) => ({ id: index + 1, quote: `Quote ${author}`, author, role: null, avatar: null, sourceUrl: 'https://garden.example.com/letters/1', logo: null, rating: 5 })), ...o }),
  'pricing': (title, o) => ({ __component: 'section.pricing', variant: 'cards', title, text: null, plans: ['A', 'B', 'C', 'D'].map((name, index) => ({ id: index + 1, name, price: '$5', period: null, features: 'One\nTwo', recommended: false, link: null })), ...o }),
  'faq': (title, o) => ({ __component: 'section.faq', variant: 'list', title, items: [{ id: 1, question: 'Why?', answer: 'Because.', defaultOpen: false }], ...o }),
  'cta-card': (title, o) => ({ __component: 'section.cta', variant: 'card', title, text: 'Text of the call.', primaryLink: link('Go', '/'), secondaryLink: null, media: null, ...o }),
  'cta-banner': (title, o) => ({ __component: 'section.cta', variant: 'banner', title, text: 'Text of the call.', primaryLink: link('Go', '/'), secondaryLink: null, media: null, ...o }),
  'post-list': (title, o) => ({ __component: 'section.post-list', variant: 'cards', title, category: { id: 21, documentId: 'cat-software', slug: 'software' }, tag: null, count: 2, ...o }),
  'newsletter': (title, o) => ({ __component: 'section.newsletter', variant: 'card', title, text: 'Text of the form.', buttonLabel: 'Subscribe', ...o }),
  'newsletter-inline': (title, o) => ({ __component: 'section.newsletter', variant: 'inline', title, text: 'Text of the form.', buttonLabel: 'Subscribe', ...o }),
  'rich-text': (title, o) => ({ __component: 'section.rich-text', body: `## ${title}\n\nA paragraph of text.`, ...o }),
  'gallery': (title, o) => ({ __component: 'section.gallery', variant: 'grid', title, images: [media(104, 'balcony.png'), media(108, 'summer.png')], items: [], ...o }),
  'scene-inline': (title, o) => ({ __component: 'section.scene', variant: 'inline', title, text: null, model: media(210, 'triangle.glb', { mime: 'model/gltf-binary', width: null, height: null }), poster: media(211, 'triangle-poster.png', { width: 1600, height: 900 }), alt: 'A green triangle', ...o }),
  'scene-background': (title, o) => ({ __component: 'section.scene', variant: 'background', title, text: 'Drawn behind this text.', model: media(210, 'triangle.glb', { mime: 'model/gltf-binary', width: null, height: null }), poster: media(211, 'triangle-poster.png', { width: 1600, height: 900 }), alt: 'A green triangle', ...o }),
}
/** The slug of the second page of the table; a case with no page is on `block-options`. */
export const LISTS_PAGE = 'block-options-lists'

/** The cases of the table: the block, and the options it takes (none is the plain twin). Every value of every option of every block appears once. */
export const blockValueCases = [
  ['hero-split', {}], ['hero-split', { layout: 'stacked' }], ['hero-split', { layout: 'split' }], ['hero-split', { tone: 'raised' }], ['hero-split', { tone: 'accent' }],
  ['hero-split', { height: 's' }], ['hero-split', { height: 'l' }], ['hero-split', { height: 'full' }], ['hero-split', { align: 'center' }],
  ['hero-centered', {}], ['hero-centered', { layout: 'stacked' }], ['hero-centered', { layout: 'split' }],
  ['feature-grid', {}], ['feature-grid', { columns: '2' }], ['feature-grid', { columns: '4' }], ['feature-grid', { density: 'compact' }], ['feature-grid', { align: 'center' }], ['feature-grid', { tone: 'raised' }], ['feature-grid', { tone: 'accent' }],
  ['showcase', {}], ['showcase', { ratio: '4:3' }], ['showcase', { ratio: '1:1' }], ['showcase', { ratio: 'auto' }], ['showcase', { align: 'center' }], ['showcase', { tone: 'raised' }], ['showcase', { tone: 'accent' }],
  ['stats', {}], ['stats', { columns: '2' }], ['stats', { columns: '4' }], ['stats', { align: 'center' }], ['stats', { tone: 'raised' }], ['stats', { tone: 'accent' }],
  ['logo-cloud', {}], ['logo-cloud', { columns: '2' }], ['logo-cloud', { columns: '4' }], ['logo-cloud', { columns: '6' }], ['logo-cloud', { density: 'compact' }], ['logo-cloud', { align: 'center' }], ['logo-cloud', { tone: 'raised' }], ['logo-cloud', { tone: 'accent' }], ['logo-cloud', { treatment: 'monochrome' }],
  ['testimonials', {}], ['testimonials', { layout: 'stacked' }], ['testimonials', { layout: 'split' }], ['testimonials', { density: 'compact' }], ['testimonials', { align: 'center' }], ['testimonials', { tone: 'raised' }], ['testimonials', { tone: 'accent' }],
  ['testimonials-wall', {}], ['testimonials-wall', { columns: '2' }], ['testimonials-wall', { columns: '4' }],
  ['pricing', {}], ['pricing', { columns: '2' }], ['pricing', { columns: '4' }], ['pricing', { align: 'center' }], ['pricing', { tone: 'raised' }], ['pricing', { tone: 'accent' }],
  ['faq', {}], ['faq', { density: 'compact' }], ['faq', { align: 'center' }], ['faq', { tone: 'raised' }], ['faq', { tone: 'accent' }],
  ['cta-card', {}], ['cta-card', { layout: 'stacked' }], ['cta-card', { layout: 'split' }], ['cta-card', { align: 'center' }], ['cta-card', { tone: 'raised' }], ['cta-card', { tone: 'accent' }],
  ['cta-banner', {}], ['cta-banner', { align: 'center' }], ['cta-banner', { tone: 'raised' }], ['cta-banner', { tone: 'accent' }],
  ['post-list', {}], ['post-list', { density: 'compact' }],
  ['newsletter-inline', {}], ['newsletter-inline', { align: 'center' }], ['newsletter-inline', { tone: 'raised' }], ['newsletter-inline', { tone: 'accent' }],
  ['newsletter', {}], ['newsletter', { align: 'center' }], ['newsletter', { tone: 'raised' }], ['newsletter', { tone: 'accent' }],
  ['rich-text', {}], ['rich-text', { width: 'wide' }], ['rich-text', { width: 'full' }], ['rich-text', { align: 'center' }], ['rich-text', { tone: 'raised' }], ['rich-text', { tone: 'accent' }],
  ['gallery', {}], ['gallery', { width: 'wide' }], ['gallery', { width: 'full' }], ['gallery', { density: 'compact' }], ['gallery', { align: 'center' }], ['gallery', { tone: 'raised' }], ['gallery', { tone: 'accent' }],
  ['scene-inline', {}], ['scene-inline', { height: 's' }], ['scene-inline', { height: 'l' }], ['scene-inline', { height: 'full' }], ['scene-inline', { align: 'center' }], ['scene-inline', { tone: 'raised' }], ['scene-inline', { tone: 'accent' }],
  ['scene-background', {}], ['scene-background', { height: 's' }], ['scene-background', { height: 'l' }], ['scene-background', { height: 'full' }],
  // A page resolves the posts of its first four post lists only (MAX_POST_LISTS of server/utils/pageSections.ts): the rest of the post list's values have a page of their own, with their own plain twin
  ['post-list', {}, false, LISTS_PAGE], ['post-list', { align: 'center' }, false, LISTS_PAGE], ['post-list', { tone: 'raised' }, false, LISTS_PAGE], ['post-list', { tone: 'accent' }, false, LISTS_PAGE],
  // The default value of each option, stored as Strapi stores it: it must look like the plain twin
  ['hero-split', { layout: 'centered', tone: 'default', height: 'm' }, true], ['feature-grid', { columns: '3', density: 'comfortable' }, true], ['showcase', { ratio: '16:9' }, true],
  ['stats', { columns: '3', align: 'start', tone: 'default' }, true], ['logo-cloud', { columns: '3', density: 'comfortable', treatment: 'original' }, true], ['testimonials', { layout: 'centered', density: 'comfortable' }, true],
  ['testimonials-wall', { columns: '3' }, true],
  ['pricing', { columns: '3' }, true], ['faq', { density: 'comfortable' }, true], ['cta-card', { layout: 'centered', align: 'start', tone: 'default' }, true],
  ['post-list', { density: 'comfortable' }, true], ['newsletter', { align: 'start', tone: 'default' }, true], ['rich-text', { width: 'prose' }, true], ['gallery', { width: 'prose', density: 'comfortable' }, true],
  ['scene-inline', { height: 'm' }, true], ['scene-background', { height: 'm' }, true],
]

/** The key of a case, the section's title: "<block> <option>=<value>", "<block> plain" for the twin and "<block> saved" for the default values stored (as long as "plain"). */
export function blockValueKey(block, options, saved = false) {
  if (saved) return `${block} saved`
  const pairs = Object.entries(options).map(([name, value]) => `${name}=${value}`)
  return `${block} ${pairs.length ? pairs.join(' ') : 'plain'}`
}

const valueSections = (slug = 'block-options') => blockValueCases
  .map(([block, options, saved = false, page = 'block-options'], index) => ({ block, options, saved, page, index }))
  .filter(entry => entry.page === slug)
  .map(({ block, options, saved, index }) => ({ id: 100 + index, ...valueBlocks[block](blockValueKey(block, options, saved), options) }))

// The presentation options of the blocks (#731): a centered hero laid out as a split, grids of two and four columns, a compact one, a centered stats row on the accent
// tone, a card on the raised tone and a square showcase (e2e/theme/block-options.spec.ts); then one section for every value of every option (block-values.spec.ts)
const blockOptions = {
  id: 6,
  documentId: 'page-block-options',
  title: 'Block options',
  slug: 'block-options',
  locale: 'en',
  seo: null,
  sections: [
    {
      id: 7,
      __component: 'section.hero',
      variant: 'centered',
      title: 'Split hero',
      text: 'The layout option wins over the variant.',
      primaryLink: null,
      secondaryLink: null,
      media: media(301, 'hero.png'),
      layout: 'split',
    },
    {
      id: 1,
      __component: 'section.feature-grid',
      variant: 'grid',
      title: 'Two columns',
      text: null,
      columns: '2',
      items: ['One', 'Two', 'Three', 'Four'].map((title, index) => ({ id: index + 1, icon: null, title, text: `Item ${title}` })),
    },
    {
      id: 2,
      __component: 'section.feature-grid',
      variant: 'grid',
      title: 'Four columns, compact',
      text: null,
      columns: '4',
      density: 'compact',
      items: ['Five', 'Six', 'Seven', 'Eight'].map((title, index) => ({ id: index + 1, icon: null, title, text: `Item ${title}` })),
    },
    { id: 3, __component: 'section.feature-grid', variant: 'grid', title: 'No options', text: null, items: ['Nine', 'Ten'].map((title, index) => ({ id: index + 1, icon: null, title, text: null })) },
    {
      id: 4,
      __component: 'section.stats',
      variant: 'row',
      title: 'Accent and centered',
      align: 'center',
      tone: 'accent',
      columns: '3',
      items: [{ id: 1, value: '4 h', label: 'of sun' }, { id: 2, value: '12', label: 'pots' }, { id: 3, value: '3', label: 'seasons' }],
    },
    { id: 5, __component: 'section.cta', variant: 'card', title: 'Raised card', text: null, primaryLink: null, secondaryLink: null, media: null, tone: 'raised', layout: 'stacked' },
    {
      id: 6,
      __component: 'section.media-showcase',
      variant: 'stacked',
      title: 'Square media',
      text: null,
      ...newShowcaseFields,
      media: media(300, 'balcony.png', { width: 1200, height: 630 }),
      link: null,
      ratio: '1:1',
    },
    // A stored default must look like the block with no option (the plugin fills the default in on a new entry): each stored block has a twin with none
    { id: 8, __component: 'section.hero', variant: 'split', title: 'Stored hero', text: 'Same text.', primaryLink: null, secondaryLink: null, media: null, layout: 'centered', height: 'm' },
    { id: 9, __component: 'section.hero', variant: 'split', title: 'Plain hero', text: 'Same text.', primaryLink: null, secondaryLink: null, media: null },
    { id: 10, __component: 'section.hero', variant: 'split', title: 'Tall hero', text: 'Same text.', primaryLink: null, secondaryLink: null, media: null, height: 'l' },
    { id: 11, __component: 'section.gallery', variant: 'grid', title: 'Stored gallery', images: [media(104, 'balcony.png'), media(108, 'summer.png')], items: [], width: 'prose', density: 'comfortable' },
    { id: 12, __component: 'section.gallery', variant: 'grid', title: 'Plain gallery', images: [media(104, 'balcony.png'), media(108, 'summer.png')], items: [] },
    { id: 13, __component: 'section.gallery', variant: 'grid', title: 'Full gallery', images: [media(104, 'balcony.png'), media(108, 'summer.png')], items: [], width: 'full' },
    { id: 14, __component: 'section.feature-grid', variant: 'grid', title: 'Stored grid', text: null, columns: '3', items: ['A', 'B'].map((title, index) => ({ id: index + 1, icon: null, title, text: `Item ${title}` })) },
    { id: 15, __component: 'section.feature-grid', variant: 'grid', title: 'Plain grid', text: null, items: ['A', 'B'].map((title, index) => ({ id: index + 1, icon: null, title, text: `Item ${title}` })) },
    { id: 16, __component: 'section.media-showcase', variant: 'stacked', title: 'Stored showcase', text: null, ...newShowcaseFields, media: media(300, 'balcony.png', { width: 1200, height: 630 }), link: null, ratio: '16:9' },
    { id: 17, __component: 'section.media-showcase', variant: 'stacked', title: 'Plain showcase', text: null, ...newShowcaseFields, media: media(300, 'balcony.png', { width: 1200, height: 630 }), link: null },
    {
      id: 18,
      __component: 'section.logo-cloud',
      variant: 'row',
      title: 'Six logos',
      columns: '6',
      logos: [1, 2, 3, 4, 5, 6].map(id => ({ id, image: media(105 + id, 'logo-circle.svg', { mime: 'image/svg+xml', width: 120, height: 40 }), name: `Logo ${id}`, url: null })),
    },
    ...valueSections(),
  ],
  localizations: [],
}

// The post lists of the table, past the four a page resolves
const blockOptionsLists = { id: 7, documentId: 'page-block-options-lists', title: 'Block options, post lists', slug: LISTS_PAGE, locale: 'en', seo: null, sections: valueSections(LISTS_PAGE), localizations: [] }

// The three things a post list offers since #444: the featured variant, a sort and no excerpt; the last list matches no article, which is a real empty answer
const postListOptions = {
  id: 8,
  documentId: 'page-post-list-options',
  title: 'Post list options',
  slug: 'post-list-options',
  locale: 'en',
  seo: null,
  sections: [
    { id: 1, __component: 'section.post-list', variant: 'featured', title: 'Featured list', category: null, tag: null, count: 3, showExcerpt: true, sort: 'newest' },
    { id: 2, __component: 'section.post-list', variant: 'list', title: 'Oldest list', category: null, tag: null, count: 3, showExcerpt: true, sort: 'oldest' },
    { id: 3, __component: 'section.post-list', variant: 'cards', title: 'Alphabetical list, no excerpt', category: null, tag: null, count: 3, showExcerpt: false, sort: 'alphabetical' },
    { id: 4, __component: 'section.post-list', variant: 'cards', title: 'Empty list', category: { id: 99, slug: 'nothing-here' }, tag: null, count: 3, showExcerpt: true, sort: 'newest' },
  ],
  localizations: [],
}

// The fields a link has beside its label and address (micelio-cms#462): an icon before the label, after it and alone, `external` and `download`.
// English only, as the pages above: one more page in Spanish changes what the static search of that language finds
const linkFields = {
  id: 10,
  documentId: 'page-link-fields',
  title: 'Link fields',
  slug: 'link-fields',
  locale: 'en',
  seo: null,
  sections: [
    {
      id: 1,
      __component: 'section.hero',
      variant: 'centered',
      title: 'Links with icons',
      text: null,
      primaryLink: link('Read the notes', '/privacy', { icon: 'leaf' }),
      secondaryLink: link('Micelio', 'https://github.com/bogd3v/micelio', { icon: 'brand-github', iconPosition: 'end', external: true }),
      media: null,
    },
    {
      id: 2,
      __component: 'section.pricing',
      variant: 'cards',
      title: 'Seed boxes',
      text: null,
      plans: [{ id: 1, name: 'Gardener', price: '$12', period: null, features: '8 seed packs', recommended: true, link: link('Choose', '/', { icon: 'shopping-cart', iconPosition: 'only' }) }],
    },
    {
      id: 3,
      __component: 'section.cta',
      variant: 'card',
      title: 'A file',
      text: null,
      primaryLink: link('Download robots.txt', '/robots.txt', { download: true }),
      secondaryLink: null,
      media: null,
    },
  ],
  localizations: [],
}

// A section whose links are drawn filled (#1079): the `iconStyle` is on the section and the icon on its link. No other fixture asks for this symbol
const linkFieldsFilled = {
  id: 12,
  documentId: 'page-link-fields-filled',
  title: 'Link fields, filled',
  slug: 'link-fields-filled',
  locale: 'en',
  seo: null,
  sections: [
    {
      id: 1,
      __component: 'section.cta',
      variant: 'card',
      title: 'A filled icon',
      text: null,
      iconStyle: 'filled',
      primaryLink: link('Read the notes', '/privacy', { icon: 'heart' }),
      secondaryLink: null,
      media: null,
    },
  ],
  localizations: [],
}

// A numbered feature grid with the names of icons, which the showcase has not: its CMS image still stores the icon as an upload (bogd3v/micelio-cms#461)
const featureFields = {
  id: 13,
  documentId: 'page-feature-fields',
  title: 'Feature fields',
  slug: 'feature-fields',
  locale: 'en',
  seo: null,
  sections: [
    {
      id: 1,
      __component: 'section.feature-grid',
      variant: 'numbered',
      columns: '2',
      title: 'Three steps',
      text: null,
      items: [
        { id: 1, icon: 'sun', title: 'Light', text: 'Four hours of sun.', link: link('Read about light', '/privacy', { icon: 'arrow-right', iconPosition: 'end' }), badges: [] },
        { id: 2, icon: 'plant', title: 'Pots', text: null, link: null, badges: [{ id: 1, label: 'Balcony', icon: 'leaf', url: null, customIcon: null }] },
        { id: 3, icon: null, title: 'Patience', text: null, link: null, badges: [] },
      ],
    },
  ],
  localizations: [],
}

// A media showcase with an eyebrow and bullets, with an icon and without one (bogd3v/micelio-cms#463); the second one is centered
const showcaseFields = {
  id: 15,
  documentId: 'page-showcase-fields',
  title: 'Showcase fields',
  slug: 'showcase-fields',
  locale: 'en',
  seo: null,
  sections: [
    {
      id: 1,
      __component: 'section.media-showcase',
      variant: 'left',
      iconStyle: 'filled',
      eyebrow: 'On the balcony',
      title: 'A balcony in spring',
      text: 'Lettuce and **basil**.',
      bullets: [
        { id: 1, text: 'Four hours of sun', icon: 'heart' },
        { id: 2, text: 'A little water, often', icon: null },
      ],
      media: media(104, 'balcony.png'),
      link: link('How to start', '/privacy'),
    },
    {
      id: 2,
      __component: 'section.media-showcase',
      variant: 'stacked',
      align: 'center',
      eyebrow: null,
      title: 'The same balcony in summer',
      text: null,
      bullets: [{ id: 3, text: 'Water twice a day', icon: 'leaf' }, { id: 4, text: 'Shade', icon: null }],
      media: media(108, 'summer.png'),
      link: null,
    },
  ],
  localizations: [],
}

// Calls to action with an illustration (bogd3v/micelio-cms#470): the two variants, both laid out as a split (the card centered too), and a card without one
const callLinks = { primaryLink: link('Read the notes', '/privacy', { icon: 'leaf' }), secondaryLink: link('Micelio', 'https://github.com/bogd3v/micelio', { icon: 'heart', iconPosition: 'end', external: true }) }
const ctaFields = {
  id: 16,
  documentId: 'page-cta-fields',
  title: 'Call fields',
  slug: 'cta-fields',
  locale: 'en',
  seo: null,
  sections: [
    { id: 1, __component: 'section.cta', variant: 'card', title: 'A card', text: 'One pot, one plant.', ...callLinks, media: media(104, 'balcony.png', { alternativeText: 'A balcony with pots' }) },
    { id: 2, __component: 'section.cta', variant: 'banner', title: 'A banner', text: 'One pot, one plant.', ...callLinks, media: media(108, 'summer.png') },
    { id: 3, __component: 'section.cta', variant: 'card', layout: 'split', align: 'center', title: 'A split card', text: 'One pot, one plant.', ...callLinks, media: media(108, 'summer.png') },
    { id: 4, __component: 'section.cta', variant: 'card', title: 'No illustration', text: 'One pot, one plant.', ...callLinks, media: null },
    { id: 5, __component: 'section.cta', variant: 'banner', layout: 'split', title: 'A split banner', text: 'One pot, one plant.', ...callLinks, media: media(108, 'summer.png') },
  ],
  localizations: [],
}

// Plans of both shapes (bogd3v/micelio-cms#469). `Gardener` has a monthly and a yearly price, so the section gets the billing toggle; the CMS still requires `price`,
// which a plan with `prices` does not show. The showcase has none: its response carries no icon, and its scene is the page of another island's budget
const planFeature = (id, text, included, icon = null) => ({ id, itemId: null, text, included, icon })
const planFields = {
  id: 14,
  documentId: 'page-plan-fields',
  title: 'Plan fields',
  slug: 'plan-fields',
  locale: 'en',
  seo: null,
  sections: [
    // Taller than a phone: the plans start out of view, so the island of the toggle loads on scroll (scripts/perf/measure.mjs measures that)
    { id: 3, __component: 'section.rich-text', body: Array.from({ length: 24 }, (_, index) => `Paragraph ${index + 1} before the plans.`).join('\n\n') },
    ...['cards', 'table'].map((variant, index) => ({
      id: index + 1,
      __component: 'section.pricing',
      variant,
      title: `Plans as ${variant}`,
      text: null,
      plans: [
        { id: 1, name: 'Starter', price: '$5', period: 'per season', features: '3 seed packs\nA planting guide', recommended: false, link: null, ...newPlanFields },
        {
          id: 2,
          name: 'Gardener',
          price: '$99',
          period: 'never shown',
          features: 'Never shown',
          recommended: true,
          link: link('Choose', '/privacy'),
          featureItems: [planFeature(1, '8 seed packs', true), planFeature(2, 'A planting guide', true, 'leaf'), planFeature(3, 'Email support', false, 'mail')],
          prices: [{ id: 1, period: 'month', amount: '12' }, { id: 2, period: 'year', amount: '120' }, { id: 3, period: 'once', amount: '500' }],
          currency: 'EUR',
          priceNote: 'from',
          highlightLabel: 'Most chosen',
        },
        { id: 3, name: 'Co-op', price: '$1', period: null, features: null, recommended: false, link: null, featureItems: [], prices: [{ id: 4, period: 'year', amount: '$30' }], currency: null, priceNote: null, highlightLabel: null },
      ],
    })),
  ],
  localizations: [],
}

// The two variants of the `tabs` block (bogd3v/micelio-cms#465): with icons and code, and as pills. Its island's budget is measured here (scripts/perf/budgets.json)
const tabsFields = {
  id: 17,
  documentId: 'page-tabs-fields',
  title: 'Tabs fields',
  slug: 'tabs-fields',
  locale: 'en',
  seo: null,
  sections: [
    // Taller than a phone: the tabs start out of view, so their island loads on scroll
    { id: 1, __component: 'shared.rich-text', body: `## Install\n\n${Array.from({ length: 24 }, (_, index) => `Paragraph ${index + 1} before the tabs.`).join('\n\n')}` },
    {
      id: 2,
      __component: 'shared.tabs',
      variant: 'tabs',
      iconStyle: 'filled',
      items: [
        { id: 1, label: 'Linux', body: 'Run the **installer**:\n\n```bash\n./install.sh\n```', icon: 'leaf' },
        { id: 2, label: 'macOS', body: 'Open the [disk image](/privacy).', icon: 'heart' },
        { id: 3, label: 'Windows', body: 'Run `install.exe`.', icon: null },
      ],
    },
    {
      id: 3,
      __component: 'shared.tabs',
      variant: 'pills',
      iconStyle: null,
      items: [
        { id: 1, label: 'npm', body: 'Use `npm install`.', icon: null },
        { id: 2, label: 'pnpm', body: 'Use `pnpm add`.', icon: null },
      ],
    },
  ],
  localizations: [],
}

// A line of code and a table wider than a phone, for the two widths of a callout
const WIDE = '\n\n```bash\n./cover.sh --beds north,south,east,west --fabric 30 --from 2027-01-10 --until 2027-03-15\n```\n\n| Bed | Temperature | Recommendation | Responsible |\n| --- | --- | --- | --- |\n| North | Below zero | Double fabric | Neighbourhood |'

// The four kinds of the `callout` block (bogd3v/micelio-cms#464): the default icons, one of its own in the filled style, and a body with several blocks of Markdown
const calloutFields = {
  id: 18,
  documentId: 'page-callout-fields',
  title: 'Callout fields',
  slug: 'callout-fields',
  locale: 'en',
  seo: null,
  sections: [
    { id: 1, __component: 'shared.callout', kind: 'note', title: null, body: 'Seeds keep for **two years**.', icon: null, iconStyle: null },
    { id: 2, __component: 'shared.callout', kind: 'tip', title: 'Before you sow', body: 'Water the soil:\n\n- the day before\n- in the [evening](/privacy)', icon: 'leaf', iconStyle: 'filled' },
    { id: 3, __component: 'shared.callout', kind: 'warning', title: 'Mind the frost', body: `Cover the seedlings:${WIDE}`, icon: null, iconStyle: 'outline', width: 'full' },
    { id: 4, __component: 'shared.callout', kind: 'danger', title: 'Do not eat the leaves', body: `They are toxic.<script>alert(1)</script>${WIDE}`, icon: null, iconStyle: 'outline' },
    { id: 5, __component: 'shared.callout', kind: 'note', title: 'No text yet', body: null, icon: null, iconStyle: 'outline' },
  ],
  localizations: [],
}

// The ids the CMS gives every block and repeatable item (./ids.mjs): the zone of a page is named by its locale and slug
const withBlockIds = page => ({ ...page, sections: withIds(page.sections, page.slug) })

/** Mutable: a test may publish a page after a first miss. */
export const pageFixtures = [showcase(false), showcase(true), partial, manyLists, sceneHero, blockOptions, blockOptionsLists, composition, postListOptions, linkFields, linkFieldsFilled, featureFields, showcaseFields, planFields, ctaFields, wideTable, tabsFields, calloutFields].map(withBlockIds)

// The published reusable blocks (ADR-0022, section 1) the references of the `composition` page point at, as the plugin's content API answers
// `GET /api/reusable-blocks`: `reusable-newsletter` in English, and `reusable-announcement` in Spanish only, so in English it is missing and its
// reference draws nothing. Each holds one block in its `blocks` zone, with no `group` key (the reference holds it).
const reusableBlocks = [
  { id: 31, documentId: 'reusable-newsletter', name: 'Newsletter band', locale: 'en', blocks: [{ id: 1, __component: 'section.newsletter', variant: 'card', title: 'A reusable newsletter', text: 'Drawn from its reusable block.', buttonLabel: 'Subscribe', group: null }] },
  { id: 33, documentId: 'reusable-announcement', name: 'Announcement', locale: 'es', blocks: [{ id: 1, __component: 'section.cta', variant: 'banner', title: 'Un anuncio', text: null, primaryLink: null, secondaryLink: null, media: null, group: null }] },
].map(entry => ({ ...entry, blocks: withIds(entry.blocks, entry.documentId) }))

/** Answers GET /api/reusable-blocks like Strapi: the published entries of `filters[documentId][$in]` in `locale`, one page of `pagination[pageSize]`. */
export function findReusableBlocks(query, getNestedValue) {
  const wanted = getNestedValue(query, ['filters', 'documentId', '$in'])
  const ids = Array.isArray(wanted) ? wanted : Object.values(wanted ?? {})
  const locale = query.locale ?? 'en'
  const data = reusableBlocks.filter(entry => ids.includes(entry.documentId) && entry.locale === locale)
  const pageSize = Number(getNestedValue(query, ['pagination', 'pageSize']) ?? 25)
  return { status: 200, body: { data: data.slice(0, pageSize), meta: { pagination: { page: 1, pageSize, pageCount: Math.ceil(data.length / pageSize), total: data.length } } } }
}

// What replaces the showcase pages when there are no articles
const landingShowcases = [showcase(false, true), showcase(true, true)].map(withBlockIds)

/** Answers GET /api/pages like Strapi: the slug and locale filters, always fully populated. */
export function findPages(query, getNestedValue) {
  const slug = getNestedValue(query, ['filters', 'slug', '$eq'])
  const locale = query.locale
  if (slug === 'broken-page') {
    return { status: 500, body: { data: null, error: { status: 500, name: 'InternalServerError', message: 'Internal Server Error' } } }
  }
  const pool = process.env.MOCK_NO_ARTICLES === '1' ? pageFixtures.map(page => landingShowcases.find(landing => landing.id === page.id) ?? page) : pageFixtures
  const data = pool.filter(page => (!slug || page.slug === slug) && (!locale || page.locale === locale))
  // Without a slug it lists (the static build reads every page); with one, the first match
  const pageSize = slug ? 1 : Number(getNestedValue(query, ['pagination', 'pageSize']) ?? 25)
  const page = Number(getNestedValue(query, ['pagination', 'page']) ?? 1)
  const start = slug ? 0 : (page - 1) * pageSize
  return { status: 200, body: { data: data.slice(start, start + pageSize), meta: { pagination: { page, pageSize, pageCount: slug ? data.length : Math.ceil(data.length / pageSize), total: data.length } } } }
}
