import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import qs from 'qs'
import { aboutBlocks } from './fixtures/about.mjs'
import { createAuthMock } from './fixtures/auth.mjs'
import { createDraftsMock } from './fixtures/drafts.mjs'
import { createPreviewMock } from './fixtures/preview.mjs'
import { createRedirectsMock } from './fixtures/redirects.mjs'
import { noisePng, texturedGlb, triangleGlb } from './fixtures/glb.mjs'
import { withIds } from './fixtures/ids.mjs'
import { findPages, findReusableBlocks } from './fixtures/pages.mjs'

// MOCK_EMPTY_SITE=1 simulates a CMS with no BogDev value: no site identity, no about page, a neutral author (e2e/empty-site.spec.ts)
const emptySite = process.env.MOCK_EMPTY_SITE === '1'

const author = {
  id: 31,
  documentId: 'author-1',
  name: emptySite ? 'Ada Example' : 'Alejandro Ramirez',
  avatar: null,
}

const coverVue = {
  id: 11,
  documentId: 'cover-vue',
  url: '/uploads/cover-vue.png',
  alternativeText: 'Vue cover',
  width: 1200,
  height: 630,
}

const coverLinux = {
  id: 12,
  documentId: 'cover-linux',
  url: '/uploads/cover-linux.png',
  alternativeText: 'Linux cover',
  width: 1200,
  height: 630,
}

const coverVueEs = {
  id: 13,
  documentId: 'cover-vue-es',
  url: '/uploads/cover-vue-es.png',
  alternativeText: 'Vue cover ES',
  width: 1200,
  height: 630,
}

const categoryVue = {
  id: 21,
  documentId: 'cat-software',
  name: 'Desarrollo de software',
  slug: 'software',
}

const categoryLinux = {
  id: 22,
  documentId: 'cat-linux',
  name: 'Linux y código abierto',
  slug: 'linux',
}

const emptyCategories = [
  { id: 23, documentId: 'cat-privacidad', name: 'Privacidad', slug: 'privacidad' },
  { id: 24, documentId: 'cat-diy', name: 'DIY · Hazlo tú mismo', slug: 'diy' },
  { id: 25, documentId: 'cat-ia', name: 'Inteligencia artificial', slug: 'ia' },
  { id: 26, documentId: 'cat-tutorial', name: 'tutorial', slug: null },
  // Categories no site constant knows (ADR 0016): the core takes whatever the CMS has
  { id: 27, documentId: 'cat-garden', name: 'Garden', slug: 'garden' },
  { id: 28, documentId: 'cat-kitchen', name: 'Kitchen', slug: 'kitchen' },
  // Only in Spanish: the default-locale list does not have it, the Spanish one does
  { id: 29, documentId: 'cat-invierno', name: 'Invierno', slug: 'invierno' },
]

/** The fields only `/api/categories` sends: the editor's order, a description and `featured` and a pinned `color`. */
const categoryExtras = {
  privacidad: { order: 1, description: 'Privacy tools', featured: true },
  diy: { order: 2, description: 'Make it yourself', featured: true },
  ia: { order: 3, description: 'Artificial intelligence' },
  software: { order: 4, description: 'Software development', color: 2 },
  linux: { order: 5, description: 'Linux and open source' },
  garden: { order: 6, description: 'Plants and soil' },
  kitchen: { order: 7, description: 'Recipes' },
  invierno: { order: 8, description: 'Solo en español' },
}

/** The localized `name` of the categories that have one per locale; kitchen has no Spanish version, as an untranslated category in Strapi. */
const categoryNames = {
  privacidad: { en: 'Privacy', es: 'Privacidad' },
  diy: { en: 'DIY', es: 'DIY · Hazlo tú mismo' },
  ia: { en: 'Artificial intelligence', es: 'Inteligencia artificial' },
  software: { en: 'Software development', es: 'Desarrollo de software' },
  linux: { en: 'Linux and open source', es: 'Linux y código abierto' },
  garden: { en: 'Garden', es: 'Jardín' },
  kitchen: { en: 'Kitchen' },
  invierno: { es: 'Invierno' },
}

const seoVue = {
  id: 41,
  metaTitle: 'Vue Composables',
  metaDescription: 'Composables deep dive',
}

const seoLinux = {
  id: 42,
  metaTitle: 'Linux Server Hardening',
  metaDescription: 'Linux hardening guide',
}

const blockVue = {
  id: 1,
  __component: 'shared.rich-text',
  body: '## Getting Started\n\nComposables let you share stateful logic across components.\n\n```bash\n$ npm create nuxt@latest\n$ npm run dev\n```\n\n### Naming\n\nKeep three habits:\n\n- **Prefix** every composable with `use`.\n- **Return** refs, not raw values.\n- **Clean up** side effects.\n\n> [!NOTE] Analogy\n> A composable is a recipe: the component brings the ingredients.',
}

const blockLinux = {
  id: 2,
  __component: 'shared.rich-text',
  body: '## Basics\n\nStart with SSH key authentication.\n\nDisable password logins once your key works, so a guessed password never opens the server.\n\nKeep the system updated: enable unattended security upgrades and reboot when the kernel changes.\n\nRun a firewall that allows only the ports you use, and deny everything else by default.\n\nGive every service its own unprivileged user, and keep root for the few tasks that need it.\n\nRead the logs. A server that nobody watches is a server that has already been taken over.\n\n```mermaid\nflowchart LR\n  accTitle: SSH login flow\n  A[Client] -->|key| B{Server}\n  B -->|valid| C[Shell]\n  B -->|invalid| D["<img src=x onerror=window.__xss=1>"]\n```\n\n```mermaid\nsequenceDiagram\n  participant C as Client\n  participant S as Server\n  C->>S: Offer public key\n  S-->>C: Challenge\n  Note over C,S: Signed with the private key\n```\n\n```mermaid\nflowchart LR\n  A --> \n```',
}

const blockVueEs = {
  id: 3,
  __component: 'shared.rich-text',
  body: '## Primeros pasos\n\nLos composables permiten compartir lógica.[@vue-docs]\n\nLos modelos inventan con confianza.[@ji-2023] RAG los conecta con fuentes externas.[@lewis-2020; @vue-docs]\n\n## Más allá\n\nRecuperar primero y generar después.[@karpukhin-2020]',
}

// The `code` block of the catalogue (bogd3v/micelio-cms#448): a file name, a comment that spans lines, highlighted lines and a caption
const codeVueEs = {
  id: 61,
  __component: 'shared.code',
  code: '/**\n * Un contador.\n */\nexport function useCounter(start = 0) {\n  const count = ref(start)\n  return { count, label: \'cuenta <b>\' }\n}\n',
  language: 'typescript',
  filename: 'composables/useCounter.ts',
  highlight: [4, 5],
  caption: 'Un composable que devuelve el estado.',
  width: 'wide',
}

// The `table` block of the catalogue (bogd3v/micelio-cms#449): a caption, a header column, a centered column and more columns than a phone shows
const tableVueEs = {
  id: 62,
  __component: 'shared.table',
  caption: 'Comparación de las formas de compartir estado entre componentes.',
  columns: ['Forma', 'Alcance', 'Reactividad', 'Dependencias', 'Pruebas', 'Documentación'].map((label, index) => ({ id: index + 1, label, align: index ? 'center' : 'start' })),
  rows: [
    { id: 1, cells: ['Composable', 'Componente', 'Referencias', 'Ninguna', 'Directas', 'Oficial'] },
    { id: 2, cells: ['Almacén', 'Aplicación', 'Estado compartido', 'Biblioteca', 'Con instancia', 'Propia'] },
  ],
  headerColumn: true,
  density: 'compact',
  width: 'wide',
}

// The `tabs` block of the catalogue (bogd3v/micelio-cms#465), between the table and the galleries, whose lightbox is measured on the first gallery, far above
const tabsVueEs = {
  id: 63,
  __component: 'shared.tabs',
  variant: 'pills',
  iconStyle: 'outline',
  items: [
    { id: 1, label: 'Con Vite', body: 'Importa el composable en `setup`.', icon: 'leaf' },
    { id: 2, label: 'Con Nuxt', body: 'Nuxt lo importa **solo**.', icon: null },
  ],
}

// The `callout` block of the catalogue (bogd3v/micelio-cms#464), with an icon of its own and as wide as the option allows; `/callout-fields` has the rest
const calloutVueEs = {
  id: 64,
  __component: 'shared.callout',
  kind: 'danger',
  title: 'No mutes las props',
  body: 'Vue avisa en **desarrollo** y no en producción.\n\nEmite un evento.',
  icon: 'heart',
  iconStyle: 'filled',
  width: 'wide',
}

const creditSumapaz = {
  id: 1,
  kind: 'photo',
  author: 'Danielfjio',
  authorUrl: 'https://commons.wikimedia.org/wiki/User:Danielfjio',
  source: 'Wikimedia Commons',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Paisaje_Sumapaz,_Colombia.jpg',
  license: 'cc-by-sa-4.0',
  licenseUrl: null,
  modifications: 'recortada',
}

const creditOwnWork = { id: 2, kind: 'illustration', author: 'Alejandro Ramírez', authorUrl: null, source: 'BogDev', sourceUrl: null, license: 'own-work', licenseUrl: null, modifications: null }

const figuresVueEs = [
  {
    id: 4,
    __component: 'shared.media',
    file: { id: 21, url: '/uploads/sumapaz.png', alternativeText: 'Laguna del Páramo de Sumapaz', width: 1372, height: 772 },
    caption: 'Una laguna del Páramo de Sumapaz: el agua está ahí, pero alguien tiene que ir a buscarla.',
    credit: creditSumapaz,
    // Presentation options (#731): a wide image with the file's own shape cut to a square
    width: 'wide',
    ratio: '1:1',
  },
  {
    id: 5,
    __component: 'shared.slider',
    files: [],
    ratio: '16:9',
    items: [
      { id: 1, file: { id: 22, url: '/uploads/frailejon.png', alternativeText: 'Frailejones de noche', width: 1372, height: 772 }, caption: 'Cada frailejón atrapa el agua de la niebla.', credit: creditOwnWork },
      { id: 2, file: { id: 23, url: '/uploads/laguna.png', alternativeText: 'Laguna al amanecer', width: 1372, height: 772 }, caption: 'La misma laguna al amanecer.', credit: creditSumapaz },
    ],
  },
]

// A quote block, so verify-change and e2e cover QuoteBlock
figuresVueEs.push({ id: 6, __component: 'shared.quote', body: 'El agua está ahí, pero alguien tiene que ir a buscarla.', title: 'Guía del páramo', width: 'wide', align: 'center' })

// One block for each value of the ratio option that the blocks above do not use, and the plain twins (e2e/theme/block-options.spec.ts)
const sumapaz = { id: 21, url: '/uploads/sumapaz.png', alternativeText: 'Laguna del Páramo de Sumapaz', width: 1372, height: 772 }
const sliderItems = [{ id: 1, file: { id: 22, url: '/uploads/frailejon.png', alternativeText: 'Frailejones de noche', width: 1372, height: 772 }, caption: 'Frailejones.', credit: creditOwnWork }, { id: 2, file: { id: 23, url: '/uploads/laguna.png', alternativeText: 'Laguna al amanecer', width: 1372, height: 772 }, caption: 'Laguna.', credit: creditSumapaz }]
figuresVueEs.push(
  { id: 51, __component: 'shared.media', file: sumapaz, caption: 'Una imagen sin opciones.', credit: creditSumapaz },
  { id: 52, __component: 'shared.media', file: sumapaz, caption: 'Una imagen en 4:3.', credit: creditSumapaz, ratio: '4:3' },
  { id: 53, __component: 'shared.media', file: sumapaz, caption: 'Una imagen con la forma de su archivo.', credit: creditSumapaz, ratio: 'auto' },
  { id: 54, __component: 'shared.slider', files: [], items: sliderItems },
  { id: 55, __component: 'shared.slider', files: [], items: sliderItems, ratio: '4:3' },
  { id: 56, __component: 'shared.slider', files: [], items: sliderItems, ratio: '1:1' },
  { id: 57, __component: 'shared.slider', files: [], items: sliderItems, ratio: 'auto' },
  { id: 58, __component: 'shared.quote', body: 'Una cita sin opciones.', title: 'Anónimo' },
  // The defaults, stored as Strapi stores them on a new entry: they must look like the twins above (ids 51 and 58)
  { id: 59, __component: 'shared.media', file: sumapaz, caption: 'Una imagen con los valores por defecto.', credit: creditSumapaz, width: 'prose', ratio: '16:9' },
  { id: 60, __component: 'shared.quote', body: 'Una cita sin opciones.', title: 'Anónimo', width: 'prose', align: 'start' },
)

// The galleries of an article (bogd3v/micelio-cms#446), the last blocks of the Spanish Vue article, far below its playgrounds so that the lightbox does not load while the playground budget runs
// (the English one has no island, e2e/mermaid.spec.ts): a gallery with `items`, a slider, and one with the `images` stored before them
const galleriesVueEs = [
  { id: 61, __component: 'section.gallery', variant: 'grid', eyebrow: null, anchor: null, title: 'Dos paisajes', items: sliderItems, images: [] },
  { id: 62, __component: 'section.gallery', variant: 'slider', eyebrow: null, anchor: null, title: null, items: sliderItems, images: [] },
  { id: 63, __component: 'section.gallery', variant: 'masonry', eyebrow: null, anchor: null, title: 'Archivos sin leyenda', items: [], images: [sumapaz, sliderItems[0].file] },
]

// Runnable SQL blocks, then Python (e2e/playground.spec.ts, the `playground` island budget): a query over hidden setup, a loop that never ends and a result over the 64 KB cap
const playgroundsVueEs = [
  {
    id: 7,
    __component: 'shared.playground',
    runtime: 'sql',
    setup: 'CREATE TABLE tools (name TEXT, kind TEXT);\nINSERT INTO tools VALUES (\'sqlite\', \'database\'), (\'vite\', \'bundler\');',
    code: 'SELECT name, kind FROM tools ORDER BY name;',
    expectedOutput: 'name   | kind\n-------+---------\nsqlite | database\nvite   | bundler',
    caption: 'Una consulta sobre una tabla creada en memoria.',
    height: 'l',
  },
  {
    id: 8,
    __component: 'shared.playground',
    runtime: 'sql',
    code: 'WITH RECURSIVE forever(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM forever)\nSELECT count(*) FROM forever;',
    caption: 'Un bucle sin fin: se detiene a los 5 segundos.',
    height: 'm',
  },
  {
    id: 9,
    __component: 'shared.playground',
    runtime: 'sql',
    code: 'WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5000)\nSELECT i, printf(\'%0100d\', i) AS padded FROM n;',
    caption: 'Una salida de más de 64 KB: se corta.',
  },
  // JavaScript (QuickJS): code over hidden setup, and a loop that never ends (the `playground:javascript` island budget)
  {
    id: 20,
    __component: 'shared.playground',
    runtime: 'javascript',
    setup: 'const tools = [\'sqlite\', \'vite\'];',
    code: 'console.log(tools.map(name => name.toUpperCase()).join(\', \'));\ntools.length * 21',
    expectedOutput: 'SQLITE, VITE\n42',
    caption: 'Un fragmento de JavaScript sobre un arreglo creado antes.',
  },
  {
    id: 21,
    __component: 'shared.playground',
    runtime: 'javascript',
    code: 'while (true) {}',
    caption: 'Un bucle sin fin en JavaScript: el intérprete lo detiene.',
  },
  // Python (Pyodide, the `playground:python` budget): a program over hidden setup, and a loop that never ends
  {
    id: 30,
    __component: 'shared.playground',
    runtime: 'python',
    setup: 'tools = {\'sqlite\': \'database\', \'vite\': \'bundler\'}',
    code: 'for name in sorted(tools):\n    print(f\'{name}: {tools[name]}\')',
    expectedOutput: 'sqlite: database\nvite: bundler',
    caption: 'Un programa de Python sobre un diccionario preparado.',
  },
  {
    id: 31,
    __component: 'shared.playground',
    runtime: 'python',
    code: 'while True:\n    pass',
    caption: 'Un bucle sin fin en Python: se detiene a los 5 segundos.',
  },
  // SQL again, last so the indexes above stay: a query with no rows shows its header, and every statement its own table (#384)
  {
    id: 40,
    __component: 'shared.playground',
    runtime: 'sql',
    setup: 'CREATE TABLE tools (name TEXT, kind TEXT);\nINSERT INTO tools VALUES (\'sqlite\', \'database\'), (\'vite\', \'bundler\');',
    code: 'SELECT name, kind FROM tools WHERE kind = \'compiler\';\nSELECT count(*) AS total FROM tools;',
    expectedOutput: 'name | kind\n-----+-----\n\ntotal\n-----\n2',
    caption: 'Una consulta sin filas y un conteo.',
  },
  // The heights the playgrounds above do not use (e2e/theme/block-options.spec.ts)
  { id: 41, __component: 'shared.playground', runtime: 'sql', code: 'SELECT 1;', caption: 'Una consulta pequeña.', height: 's' },
  { id: 42, __component: 'shared.playground', runtime: 'sql', code: 'SELECT 2;', caption: 'Una consulta a pantalla completa.', height: 'full' },
]

const referencesVueEs = [
  { id: 1, key: 'ji-2023', type: 'journal', authors: 'Ji, Z., Lee, N., Frieske, R., Yu, T., Su, D., Xu, Y., et al.', year: '2023', title: 'Survey of Hallucination in Natural Language Generation', language: 'en', container: 'ACM Computing Surveys', volume: '55', issue: '12', pages: null, venueLabel: null, doi: '10.1145/3571730', url: null, accessedAt: '2026-09-11' },
  { id: 2, key: 'lewis-2020', type: 'conference', authors: 'Lewis, P., Perez, E., Piktus, A., Petroni, F., Karpukhin, V., Goyal, N., et al.', year: '2020', title: 'Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks', container: 'Advances in Neural Information Processing Systems', volume: '33', issue: null, pages: null, venueLabel: 'NeurIPS 2020', doi: null, url: 'https://arxiv.org/abs/2005.11401', accessedAt: '2026-09-11' },
  { id: 3, key: 'vue-docs', type: 'docs', authors: 'Vue.js', year: 's. f.', title: 'Composables', container: 'Vue.js Guide', volume: null, issue: null, pages: null, venueLabel: 'Documentación', doi: null, url: 'https://vuejs.org/guide/reusability/composables.html', accessedAt: '2026-09-02' },
  { id: 4, key: 'karpukhin-2020', type: 'conference', authors: 'Karpukhin, V., Oğuz, B., Min, S., Lewis, P., Wu, L., Edunov, S., Chen, D. y Yih, W.', year: '2020', title: 'Dense Passage Retrieval for Open-Domain Question Answering', language: 'en', container: 'Proceedings of EMNLP 2020', volume: null, issue: null, pages: '6769–6781', venueLabel: 'EMNLP 2020', doi: null, url: null, accessedAt: '2026-09-10' },
]

const englishComments = [
  {
    id: 101,
    documentId: 'cmt-ana',
    content: 'Great introduction to composables.',
    blocked: false,
    blockedThread: false,
    removed: false,
    author: { id: 'guest-1', name: 'Ana Reader' },
    createdAt: '2026-02-03T10:00:00.000Z',
    updatedAt: '2026-02-03T10:00:00.000Z',
    threadOf: null,
  },
  {
    id: 102,
    documentId: 'cmt-reply',
    content: 'Thanks, glad it helped!',
    blocked: false,
    blockedThread: false,
    removed: false,
    author: { id: 'guest-2', name: emptySite ? 'Ada Example' : 'Alejandro Ramirez' },
    createdAt: '2026-02-04T10:00:00.000Z',
    updatedAt: '2026-02-04T10:00:00.000Z',
    threadOf: { id: 101 },
  },
]

const spanishComments = [
  {
    id: 104,
    content: 'Muy buena guía.',
    blocked: false,
    blockedThread: false,
    removed: false,
    author: { id: 'guest-3', name: 'Luis' },
    createdAt: '2026-02-05T10:00:00.000Z',
    updatedAt: '2026-02-05T10:00:00.000Z',
    threadOf: null,
  },
  {
    id: 103,
    content: 'Replied from Mastodon.',
    blocked: false,
    blockedThread: false,
    removed: false,
    approvalStatus: 'APPROVED',
    author: { id: 'https://mastodon.social/users/bea', name: 'Bea' },
    createdAt: '2026-02-05T10:00:00.000Z',
    updatedAt: '2026-02-05T10:00:00.000Z',
    threadOf: null,
    fediverseActorHandle: '@bea@mastodon.social',
    fediverseUri: 'https://mastodon.social/users/bea/statuses/1',
  },
]

const commentThreads = {
  'doc-vue:en': englishComments,
  'doc-vue:es': [{ ...spanishComments[0], id: 105, content: 'Comentario en la versión en español.' }],
  'doc-vue-es:es': spanishComments,
}

const publishedArticles = [
  {
    id: 1,
    documentId: 'doc-vue',
    title: 'Understanding Vue Composables',
    slug: 'understanding-vue-composables',
    description: 'A deep dive into writing reusable Vue composables.',
    content: null,
    publishedAt: '2026-02-01T10:00:00.000Z',
    updatedAt: '2026-02-01T10:00:00.000Z',
    createdAt: '2026-01-20T10:00:00.000Z',
    locale: 'en',
    readTime: 8,
    tags: [{ id: 51, documentId: 'tag-vue', name: 'Vue', slug: 'vue' }, { id: 52, documentId: 'tag-typescript', name: 'TypeScript', slug: 'typescript' }],
    cover: coverVue,
    category: categoryVue,
    author,
    seo: seoVue,
    blocks: withIds([blockVue], 'vue'),
    localizations: [{ id: 3, documentId: 'doc-vue', slug: 'guia-vue-composables', locale: 'es', publishedAt: '2026-02-02T10:00:00.000Z' }],
  },
  {
    id: 2,
    documentId: 'doc-linux',
    title: 'Linux Server Hardening Guide',
    slug: 'linux-server-hardening-guide',
    description: 'Practical steps to harden a Linux server.',
    content: null,
    publishedAt: '2026-01-15T10:00:00.000Z',
    updatedAt: '2026-01-15T10:00:00.000Z',
    createdAt: '2026-01-10T10:00:00.000Z',
    locale: 'en',
    readTime: 12,
    tags: [{ id: 53, documentId: 'tag-linux', name: 'Linux', slug: 'linux' }, { id: 54, documentId: 'tag-devops', name: 'DevOps', slug: 'devops' }],
    cover: coverLinux,
    category: categoryLinux,
    author,
    seo: seoLinux,
    blocks: withIds([blockLinux], 'linux'),
  },
  {
    id: 3,
    documentId: 'doc-vue-es',
    title: 'Guía de Vue Composables',
    slug: 'guia-vue-composables',
    description: 'Una guía profunda sobre composables de Vue.',
    content: null,
    publishedAt: '2026-02-02T10:00:00.000Z',
    updatedAt: '2026-02-02T10:00:00.000Z',
    createdAt: '2026-01-25T10:00:00.000Z',
    locale: 'es',
    readTime: 8,
    tags: [{ id: 55, documentId: 'tag-vue', name: 'Vue', slug: 'vue' }],
    cover: coverVueEs,
    category: categoryVue,
    author,
    seo: null,
    blocks: withIds([blockVueEs, ...figuresVueEs, ...playgroundsVueEs, codeVueEs, tableVueEs, tabsVueEs, calloutVueEs, ...galleriesVueEs], 'vue-es'),
    references: referencesVueEs,
    coverCredit: creditOwnWork,
    localizations: [{ id: 1, documentId: 'doc-vue', slug: 'understanding-vue-composables', locale: 'en', publishedAt: '2026-02-01T10:00:00.000Z' }],
  },
]

// MOCK_CATEGORY_ARTICLES=1 publishes articles in categories no site constant knows: garden (both languages), kitchen (English only)
// and invierno (Spanish only), so the lists show them (e2e/categories.spec.ts)
function categoryArticle(id, documentId, slug, locale, category) {
  return {
    ...publishedArticles[1],
    id,
    documentId,
    title: `${category.name} article`,
    slug,
    description: `An article about ${category.name}.`,
    publishedAt: `2026-01-0${id - 3}T10:00:00.000Z`,
    locale,
    tags: [],
    category,
    seo: null,
    localizations: undefined,
  }
}
const gardenArticles = process.env.MOCK_CATEGORY_ARTICLES === '1'
  ? [
      categoryArticle(4, 'doc-garden', 'composting-in-a-small-yard', 'en', emptyCategories[4]),
      categoryArticle(5, 'doc-garden-es', 'compost-en-un-patio-pequeno', 'es', emptyCategories[4]),
      categoryArticle(6, 'doc-kitchen', 'slow-cooking-basics', 'en', emptyCategories[5]),
      categoryArticle(7, 'doc-invierno', 'una-noche-de-invierno', 'es', emptyCategories[6]),
    ]
  : []

// MOCK_NO_ARTICLES=1 publishes no article, tag or category (the landing e2e: a site with no blog)
const noArticles = process.env.MOCK_NO_ARTICLES === '1'
const articles = noArticles ? [] : [...publishedArticles, ...gardenArticles]

/** The CMS stores the SHA-256 of a newsletter token, as the frontend sends it. */
function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

let nextSubscriberId = 7

const subscribers = [
  {
    id: 5,
    documentId: 'sub-confirmed',
    email: 'confirmed@example.com',
    confirmationToken: null,
    unsubscribeToken: sha256('unsubscribe-token-confirmed-0001'),
    confirmed: true,
    language: 'en',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 6,
    documentId: 'sub-pending',
    email: 'pending@example.com',
    confirmationToken: sha256('confirmation-token-pending-0001'),
    unsubscribeToken: sha256('unsubscribe-token-pending-0001'),
    confirmed: false,
    language: 'en',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
]

function getNestedValue(obj, path) {
  let current = obj
  for (const key of path) {
    if (typeof current === 'object' && current !== null && key in current) {
      current = current[key]
    } else {
      return undefined
    }
  }
  return current
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk.toString()
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(body))
      } catch {
        resolve({})
      }
    })
  })
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(payload))
}

function sendPng(res) {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  )
  res.writeHead(200, { 'Content-Type': 'image/png' })
  res.end(png)
}

const authMock = createAuthMock({ frontendUrl: process.env.MOCK_FRONTEND_URL || 'http://127.0.0.1:3210' })
const draftsMock = createDraftsMock({ userFromAuth: authMock.userFromAuth, publishedArticles: articles })
// The theme the site settings name under MOCK_THEME_SWITCH=1, and the list of installed themes when the body has one (`installed`, as the CMS stores it), changed by POST /__mock/theme
let switchedTheme = null

// The preview routes of the plugin, and a test-only route that makes a token (e2e/preview); off unless MOCK_PREVIEW=1
const previewMock = process.env.MOCK_PREVIEW === '1' ? createPreviewMock({ apiToken: 'e2e-api-token' }) : null

// The redirects route of the plugin, with what the static build writes into `_redirects` (e2e/static/redirects.spec.ts): a slug that changed, a chain, a cycle and a Spanish page
const redirectsMock = createRedirectsMock({
  rows: [
    { from: '/old-showcase', to: '/showcase', locale: 'en' },
    { from: '/older-showcase', to: '/old-showcase', locale: 'en' },
    { from: '/vieja-muestra', to: '/muestra', locale: 'es' },
    { from: '/loop-a', to: '/loop-b', locale: 'en' },
    { from: '/loop-b', to: '/loop-a', locale: 'en' },
  ],
})

const server = createServer(async (req, res) => {
  const method = req.method || 'GET'
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  const query = qs.parse(url.searchParams.toString())
  const body = ['POST', 'PUT', 'DELETE'].includes(method) ? await readJsonBody(req) : undefined

  const auth = authMock.handle(method, url.pathname, query, body, req.headers)
  if (auth) {
    if (auth.headers) {
      res.writeHead(auth.status, auth.headers)
      res.end()
    } else {
      sendJson(res, auth.status, auth.body)
    }
    return
  }

  const redirected = redirectsMock.handle(method, url.pathname, query, req.headers)
  if (redirected) {
    res.writeHead(redirected.status, { 'Content-Type': 'application/json', ...redirected.headers })
    res.end(redirected.body ? JSON.stringify(redirected.body) : undefined)
    return
  }

  // MOCK_THEME_SWITCH=1: a test changes the theme the site settings name while the site runs (e2e/theme-switch.spec.ts)
  if (process.env.MOCK_THEME_SWITCH === '1' && method === 'POST' && url.pathname === '/__mock/theme') {
    switchedTheme = { id: 1, themeId: body?.themeId ?? null, themeVersion: body?.themeVersion ?? null, themeDigest: body?.themeDigest ?? null, defaultMode: null, displayFont: null, accentOverrides: [], ...(body?.installed !== undefined && { installed: body.installed }) }
    sendJson(res, 200, { ok: true })
    return
  }

  if (previewMock) {
    if (method === 'POST' && url.pathname === '/__mock/preview-token') {
      sendJson(res, 200, { token: previewMock.issue(body) })
      return
    }
    if (method === 'POST' && url.pathname === '/__mock/preview-system-grant') {
      sendJson(res, 200, { grant: previewMock.issueSystem(body) })
      return
    }
    const previewed = previewMock.handle(method, url.pathname, query, req.headers, body)
    if (previewed) {
      sendJson(res, previewed.status, previewed.body)
      return
    }
  }

  const drafts = draftsMock.handle(method, url.pathname, query, req.headers)
  if (drafts) {
    sendJson(res, drafts.status, drafts.body)
    return
  }

  if (method === 'GET' && url.pathname === '/api/articles/search') {
    const term = String(query.q ?? '').toLowerCase()
    const content = query.content === '1'
    const plainTexts = {
      'doc-vue': 'Composables let you share stateful logic across components.',
      'doc-linux': 'Start with SSH key authentication before anything else.',
      'doc-vue-es': 'Los composables permiten compartir lógica.',
    }
    const data = articles
      .filter(article => !query.locale || article.locale === query.locale)
      .sort((a, b) => new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime())
      .flatMap((article) => {
        const fields = [['title', article.title], ...(content ? [['description', article.description ?? ''], ['content', plainTexts[article.documentId] ?? '']] : [])]
        const hit = fields.find(([, value]) => value.toLowerCase().includes(term))
        if (!hit) return []
        return [{
          documentId: article.documentId,
          slug: article.slug,
          title: article.title,
          description: article.description,
          publishedAt: article.publishedAt,
          locale: article.locale,
          category: article.category ? { slug: article.category.slug, name: article.category.name } : null,
          matchedIn: hit[0],
          snippet: hit[1],
        }]
      })
      .slice(0, Number(query.limit || 10))
    sendJson(res, 200, { data, meta: { query: term, count: data.length } })
    return
  }

  if (method === 'GET' && url.pathname === '/api/articles') {
    const slugFilter = getNestedValue(query, ['filters', 'slug', '$eq'])
    const titleFilter = getNestedValue(query, ['filters', 'title', '$containsi'])
    const localeFilter = query.locale
    const categoryFilter = getNestedValue(query, ['filters', 'category', 'slug', '$eq'])
    const tagFilter = getNestedValue(query, ['filters', 'tags', 'slug', '$eq'])
    const documentIdFilter = getNestedValue(query, ['filters', 'documentId', '$in'])
    const ascending = query.sort === 'publishedAt:asc'
    const page = Number(getNestedValue(query, ['pagination', 'page']) || 1)
    const pageSize = Number(getNestedValue(query, ['pagination', 'pageSize']) || 10)

    if (slugFilter === 'broken-article') {
      sendJson(res, 500, { data: null, error: { status: 500, name: 'InternalServerError', message: 'Internal Server Error' } })
      return
    }

    if (slugFilter) {
      const data = articles.filter((article) => {
        const matchesSlug = article.slug === slugFilter
        const matchesLocale = localeFilter ? article.locale === localeFilter : true
        return matchesSlug && matchesLocale
      })
      sendJson(res, 200, { data })
      return
    }

    let data = [...articles]
    if (localeFilter) {
      data = data.filter(article => article.locale === localeFilter)
    }
    if (categoryFilter) {
      data = data.filter(article => article.category?.slug === categoryFilter)
    }
    if (titleFilter) {
      const term = titleFilter.toLowerCase()
      data = data.filter(article => article.title.toLowerCase().includes(term))
    }
    if (tagFilter) {
      data = data.filter(article => article.tags?.some(tag => tag.slug === tagFilter))
    }
    if (documentIdFilter) {
      data = data.filter(article => documentIdFilter.includes(article.documentId))
    }
    data.sort((a, b) => {
      const dateA = new Date(a.publishedAt || 0).getTime()
      const dateB = new Date(b.publishedAt || 0).getTime()
      return ascending ? dateA - dateB : dateB - dateA
    })

    const total = data.length
    const pageCount = Math.ceil(total / pageSize)
    const start = (page - 1) * pageSize
    const pageItems = data.slice(start, start + pageSize)

    sendJson(res, 200, {
      data: pageItems,
      meta: { pagination: { total, page, pageSize, pageCount } },
    })
    return
  }

  if (method === 'GET' && url.pathname === '/api/tags') {
    const locale = query.locale ?? 'en'
    const localized = articles.filter(article => article.locale === locale)
    const tags = new Map(localized.flatMap(article => article.tags ?? []).map(tag => [tag.slug, tag]))
    const data = [...tags.values()].map(tag => ({
      id: tag.id,
      name: tag.name,
      slug: tag.slug,
      articles: localized.filter(article => article.tags?.some(own => own.slug === tag.slug)).map(article => ({ id: article.id })),
    }))
    sendJson(res, 200, { data })
    return
  }

  if (method === 'GET' && url.pathname === '/api/categories') {
    const localeFilter = getNestedValue(query, ['populate', 'articles', 'filters', 'locale', '$eq']) ?? 'en'
    const requestedLocale = query.locale ?? 'en'
    const categories = [categoryVue, categoryLinux, ...emptyCategories].flatMap((category) => {
      const names = category.slug ? categoryNames[category.slug] : undefined
      const name = names ? names[requestedLocale] : category.name
      // No version in this locale: Strapi does not list it
      return name === undefined ? [] : [{ ...category, name }]
    }).map(category => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      ...(category.slug ? categoryExtras[category.slug] : undefined),
      articles: articles
        .filter(article => article.category?.slug === category.slug && article.locale === localeFilter)
        .map(article => ({ id: article.id })),
    }))
    sendJson(res, 200, { data: noArticles ? [] : categories })
    return
  }

  if (method === 'GET' && url.pathname === '/api/site-setting') {
    const locale = url.searchParams.get('locale') ?? 'en'
    // Modules stay on
    if (emptySite) {
      sendJson(res, 200, {
        data: {
          id: 1,
          documentId: 'site',
          locale,
          name: null,
          description: null,
          url: null,
          defaultLocale: 'en',
          author: null,
          logo: null,
          favicon: null,
          defaultOgImage: null,
          socialLinks: [],
          contactEmail: null,
          privacyContactEmail: null,
          privacyUpdatedAt: null,
          privacyJurisdiction: null,
          supportHandle: null,
          securityContact: null,
          timezone: null,
          homePage: null,
          fediverse: null,
          modules: { id: 1, ...Object.fromEntries(['newsletter', 'comments', 'accounts', 'drafts', 'fediverse', 'search', 'support'].map(module => [module, true])) },
        },
      })
      return
    }
    sendJson(res, 200, {
      data: {
        id: 1,
        documentId: 'site',
        locale,
        name: 'BogDev',
        description: 'Personal blog about AI, Software, Linux and more',
        url: 'https://bogdev.com.co',
        defaultLocale: 'en',
        author: { id: 1, name: 'Alejandro Ramírez', url: 'https://bogdev.com.co/about' },
        logo: { id: 2, url: '/uploads/logo.svg', alternativeText: null, width: null, height: null },
        favicon: { id: 1, url: '/uploads/favicon.svg', alternativeText: null, width: null, height: null },
        defaultOgImage: { id: 3, url: '/uploads/og.png', alternativeText: null, width: null, height: null },
        socialLinks: [
          { id: 1, network: 'linkedin', url: 'https://www.linkedin.com/in/alejandro-ramirez-garcia-046713139' },
          { id: 2, network: 'github', url: 'https://github.com/ale9420' },
          { id: 3, network: 'codeberg', url: 'https://codeberg.org/alejo9420' },
          { id: 4, network: 'mastodon', url: 'https://mastodon.social/@bogdev' },
          { id: 5, network: 'x', url: 'https://x.com/devbog' },
        ],
        contactEmail: 'gx_alejandro@hotmail.com',
        privacyContactEmail: 'gx_alejandro@hotmail.com',
        privacyUpdatedAt: '2026-10-01T17:00:00.000Z',
        // MOCK_PRIVACY_JURISDICTION=colombia answers the field (e2e/privacy.spec.ts); the contract suite compares the mock with a CMS that may predate it, so the key is absent by default
        ...(process.env.MOCK_PRIVACY_JURISDICTION && { privacyJurisdiction: process.env.MOCK_PRIVACY_JURISDICTION }),
        supportHandle: 'ale9420',
        securityContact: 'mailto:security@example.com',
        timezone: 'America/Bogota',
        // MOCK_MODULES_OFF=1 runs e2e/modules-off.spec.ts against a site with every module off
        // MOCK_HOME_PAGE=1 makes the showcase page the home page of each locale (e2e/home-page.spec.ts); unset, there is no homePage
        homePage: process.env.MOCK_HOME_PAGE === '1' ? { id: 1, documentId: 'page-showcase', slug: locale === 'es' ? 'muestra' : 'showcase' } : null,
        // Never saved in the admin: the handle keeps the @user of NUXT_PUBLIC_FEDIVERSE_HANDLE
        fediverse: null,
        modules: { id: 1, ...Object.fromEntries(['newsletter', 'comments', 'accounts', 'drafts', 'fediverse', 'search', 'support'].map(module => [module, process.env.MOCK_MODULES_OFF !== '1'])) },
        // MOCK_THEME=1 runs e2e/theme-overrides.spec.ts against a site with a default mode, a low-contrast accent and the Fraunces display font.
        // MOCK_DISPLAY_FONT=<id> alone sets only that display font (the perf run of the heaviest one, scripts/perf/measure.mjs). Unset, there is no `theme` key
        ...(switchedTheme && { theme: switchedTheme }),
        ...(!switchedTheme && (process.env.MOCK_THEME === '1' || process.env.MOCK_DISPLAY_FONT) && {
          theme: process.env.MOCK_THEME === '1'
            ? { id: 1, themeId: 'bogota', defaultMode: 'dia', displayFont: process.env.MOCK_DISPLAY_FONT || 'fraunces', accentOverrides: [{ id: 1, mode: 'noche', color: '#202020' }] }
            : { id: 1, themeId: null, defaultMode: null, displayFont: process.env.MOCK_DISPLAY_FONT, accentOverrides: [] },
        }),
      },
    })
    return
  }

  if (method === 'GET' && url.pathname === '/api/pages') {
    const result = findPages(query, getNestedValue)
    sendJson(res, result.status, result.body)
    return
  }

  if (method === 'GET' && url.pathname === '/api/reusable-blocks') {
    const result = findReusableBlocks(query, getNestedValue)
    sendJson(res, result.status, result.body)
    return
  }

  if (method === 'GET' && url.pathname === '/api/about') {
    const locale = query.locale ?? 'en'
    if (emptySite) {
      sendJson(res, 404, { data: null, error: { status: 404, name: 'NotFoundError', message: 'Not Found' } })
      return
    }
    sendJson(res, 200, {
      data: {
        id: 1,
        documentId: 'about',
        locale,
        blocks: aboutBlocks(locale),
        seo: {
          id: 43,
          metaTitle: 'About BogDev',
          metaDescription: 'About the author',
          metaImage: { id: 14, documentId: 'about-og', url: '/uploads/about-og.png' },
        },
      },
    })
    return
  }

  if (method === 'GET' && url.pathname === '/api/fediverse/articles/ranking') {
    const scores = { 'doc-linux': 5, 'doc-vue-es': 7, 'doc-vue': 1 }
    const locale = query.locale ?? 'en'
    const ranked = articles
      .filter(article => article.locale === locale)
      .filter(article => !query.category || article.category?.slug === query.category)
      .filter(article => !query.tag || article.tags?.some(tag => tag.slug === query.tag))
      .sort((a, b) => (scores[b.documentId] ?? 0) - (scores[a.documentId] ?? 0))
    const page = Number(query.page || 1)
    const pageSize = Number(query.pageSize || 6)
    sendJson(res, 200, {
      data: ranked.slice((page - 1) * pageSize, page * pageSize).map(article => ({ documentId: article.documentId })),
      meta: { pagination: { page, pageSize, pageCount: Math.ceil(ranked.length / pageSize), total: ranked.length } },
    })
    return
  }

  if (method === 'GET' && url.pathname === '/api/fediverse/articles/stats') {
    const ids = String(query.documentIds ?? '').split(',')
    sendJson(res, 200, ids.includes('doc-vue-es') ? { 'doc-vue-es': { likes: 7, boosts: 3, replies: 0 } } : {})
    return
  }

  if (method === 'GET' && url.pathname === '/api/fediverse/articles/doc-vue-es/stats') {
    sendJson(res, 200, { likes: 7, boosts: 3 })
    return
  }

  if (method === 'GET' && url.pathname.startsWith('/api/comments')) {
    const documentId = url.pathname.match(/api::article\.article:([^/]+)/)?.[1]
    const data = commentThreads[`${documentId}:${query.locale}`] ?? []
    sendJson(res, 200, { data })
    return
  }

  if (method === 'POST' && url.pathname.startsWith('/api/comments')) {
    sendJson(res, 200, { data: {} })
    return
  }

  // The lookup takes its field and value in the body, so an email or a token never travels in a URL
  if (method === 'POST' && url.pathname === '/api/subscribers/lookup') {
    const field = body?.field
    const allowed = ['email', 'confirmationToken', 'unsubscribeToken']
    if (!allowed.includes(field) || typeof body?.value !== 'string' || body.value === '') {
      sendJson(res, 400, { data: null, error: { status: 400, name: 'BadRequestError', message: 'field must be one of email, confirmationToken, unsubscribeToken', details: {} } })
      return
    }
    sendJson(res, 200, { data: subscribers.find(subscriber => subscriber[field] === body.value) ?? null })
    return
  }

  if (method === 'POST' && url.pathname === '/api/subscribers') {
    const data = body?.data ?? {}
    const now = new Date().toISOString()
    const id = nextSubscriberId++
    const newSubscriber = {
      id,
      documentId: `sub-${id}`,
      email: String(data.email || ''),
      confirmationToken: data.confirmationToken ?? null,
      unsubscribeToken: data.unsubscribeToken ?? null,
      confirmed: Boolean(data.confirmed),
      language: String(data.language || 'en'),
      createdAt: now,
      updatedAt: now,
    }
    subscribers.push(newSubscriber)
    sendJson(res, 201, { data: newSubscriber })
    return
  }

  if (method === 'DELETE' && url.pathname.startsWith('/api/subscribers/')) {
    const documentId = url.pathname.split('/').pop()
    const index = subscribers.findIndex(subscriber => subscriber.documentId === documentId)
    if (index !== -1) {
      subscribers.splice(index, 1)
    }
    sendJson(res, 200, { data: {} })
    return
  }

  if (method === 'GET' && url.pathname.startsWith('/uploads/')) {
    if (url.pathname.endsWith('.glb')) {
      // fetch() from the site's origin needs CORS (a plain <img> does not)
      res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Access-Control-Allow-Origin': '*' })
      res.end(url.pathname.endsWith('/textured.glb') ? texturedGlb() : triangleGlb())
      return
    }
    if (url.pathname.endsWith('/sumapaz.png')) {
      // A file that is not square (16:9), which the ratio option of an image has to cut (e2e/theme/block-options.spec.ts)
      res.writeHead(200, { 'Content-Type': 'image/png' })
      res.end(noisePng(160, 90))
      return
    }
    if (url.pathname.endsWith('/triangle-poster.png')) {
      // The poster of the scenes: an image Chrome counts as an LCP candidate
      res.writeHead(200, { 'Content-Type': 'image/png' })
      res.end(noisePng())
      return
    }
    sendPng(res)
    return
  }

  sendJson(res, 404, { error: { status: 404, message: 'Not found' } })
})

const port = process.env.MOCK_PORT || 4310
server.listen(port, '127.0.0.1')
