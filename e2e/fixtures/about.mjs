const fact = (id, label, value, mono = false) => ({ id, label, value, mono })
const link = (id, label, url, variant = 'text') => ({ id, label, url, variant })
const item = (id, title, text) => ({ id, title, text })

const content = {
  es: {
    profile: {
      eyebrow: 'Acerca de · ficha de campo',
      title: 'Hola, soy Alejandro.',
      lead: 'Escribo sobre desarrollo de software, open source y tecnología.',
      facts: [
        ['Nombre', 'Alejandro Ramírez'],
        ['Hábitat', 'Bogotá, Colombia · 2.640 m s.n.m.'],
        ['Especialidad', 'React, Next.js y React Native · arquitectura frontend'],
      ],
      song: 'Canto',
      read: 'Leer el blog',
      projects: 'Ver proyectos',
      caption: 'Copetón · Zonotrichia capensis · mascota del blog',
    },
    statement: {
      eyebrow: 'Quién escribe',
      statement: 'Soy un desarrollador de software colombiano apasionado por construir cosas que importan.',
      body: 'Este blog es mi rincón en internet donde comparto lo que aprendo. Creo que enseñar es la mejor forma de aprender, y que el contenido técnico de calidad en español merece más espacio.',
    },
    topics: {
      eyebrow: 'Lo que escribo',
      title: 'Cinco temas, cinco aves de la sabana',
      intro: 'Cada tema del blog toma su color de un ave de Bogotá. Privacidad y DIY son los pilares; lo demás crece alrededor.',
      items: [
        ['privacidad', 'Privacidad', 'Soberanía digital, autoalojamiento y herramientas para cuidar tus datos. Como el pinchaflor con su antifaz: ver sin dejarse ver.'],
        ['diy', 'Hazlo tú mismo', 'Laboratorios locales, hardware y proyectos construidos en casa. Como la golondrina, que arma su nido con lo que encuentra.'],
        ['ia', 'Inteligencia artificial', 'Modelos de lenguaje, RAG y cómo conectarlos con tus propios datos, sin depender de nadie.'],
        ['software', 'Desarrollo de software', 'Construyo aplicaciones con React, Next.js y React Native. Escribo sobre arquitectura frontend, rendimiento y accesibilidad.'],
        ['linux', 'Linux y código abierto', 'Software libre como filosofía de transparencia y colaboración. Tener el código abierto es mi forma de aportar.'],
      ],
      footnoteLabel: 'También, en cada tema:',
      footnote: 'Tutoriales prácticos, con ejemplos que puedes copiar, probar y adaptar',
    },
    projects: {
      eyebrow: 'Proyectos',
      title: 'Lo que he construido',
      intro: 'Todo el código de este blog es abierto: backend, frontend y ahora su lugar en el fediverso.',
      featured: {
        eyebrow: 'Proyecto destacado',
        meta: 'Backend · 2026',
        title: 'BogDev en el fediverso',
        description: 'Un plugin de ActivityPub hecho con Fedify dentro de Strapi 5. El blog tiene su propia cuenta, los artículos llegan a Mastodon cuando se publican, y las respuestas vuelven al blog como comentarios moderados.',
        facts: [['Stack', 'Fedify · Strapi 5 · Koa · PostgreSQL'], ['Alcance', 'Seguir, publicar, responder, me gusta e impulsos'], ['Pruebas', 'Suite completa en SQLite y PostgreSQL']],
        repo: 'Ver repositorio',
        docs: 'Leer la documentación',
      },
      front: { eyebrow: 'Frontend', meta: 'Open source', title: 'Blog BogDev', description: 'El sitio que estás leyendo: Nuxt 4 y Vue 3, en español e inglés, con búsqueda, comentarios, newsletter con doble confirmación y RSS.' },
      design: { eyebrow: 'Diseño', meta: 'En construcción', title: 'Sistema de diseño BogDev', description: 'Tokens con dos temas, Noche de páramo y Día · Salmona, y cinco categorías con el color de un ave de Bogotá.' },
    },
    principles: {
      eyebrow: 'En qué creo',
      title: 'Cinco principios',
      items: [
        ['Software libre', 'Creo que el código abierto no es solo una licencia: es una filosofía de transparencia, colaboración y soberanía tecnológica.'],
        ['Comunidad sobre competencia', 'La mejor parte de esta industria es la gente que comparte sin esperar nada a cambio.'],
        ['Aprender en público', 'Escribir me obliga a entender. Enseñar me obliga a profundizar.'],
        ['Simple y claro', 'La complejidad es inevitable; la confusión es opcional.'],
        ['Iterar sin miedo', 'Todo lo que ves aquí es un work in progress.'],
      ],
    },
    openSource: {
      eyebrow: 'Este blog es open source',
      text: 'Este blog está construido completamente con herramientas libres. Todo el código está disponible por si quieres curiosear, aprender o contribuir.',
      guideTitle: 'Cómo moverte por aquí',
      guide: [
        'Usa la [búsqueda](#search) si vienes con algo concreto en mente.',
        'Explora por [categorías](/blog) para descubrir temas que quizás no sabías.',
        'Los comentarios están abiertos. No necesitas estar de acuerdo.',
        'Suscríbete al [newsletter](/#newsletter) si prefieres que el contenido llegue directo.',
      ],
    },
    contact: {
      eyebrow: 'Encuéntrame en redes',
      title: 'Hablemos.',
      fediverseLabel: 'El blog en el fediverso',
      follow: 'Cómo seguirlo',
      coffee: 'Invitarme un café',
    },
  },
  en: {
    profile: {
      eyebrow: 'About · field card',
      title: 'Hi, I am Alejandro.',
      lead: 'I write about software development, open source and technology.',
      facts: [
        ['Name', 'Alejandro Ramírez'],
        ['Habitat', 'Bogotá, Colombia · 2,640 m above sea level'],
        ['Specialty', 'React, Next.js and React Native · frontend architecture'],
      ],
      song: 'Call',
      read: 'Read the blog',
      projects: 'See projects',
      caption: 'Rufous-collared sparrow · Zonotrichia capensis · blog mascot',
    },
    statement: {
      eyebrow: 'Who writes',
      statement: 'I am a Colombian software developer who loves building things that matter.',
      body: 'This blog is my corner of the internet where I share what I learn. Teaching is the best way to learn.',
    },
    topics: {
      eyebrow: 'What I write about',
      title: 'Five topics, five birds of the savanna',
      intro: 'Each topic takes its color from a bird of Bogotá. Privacy and DIY are the pillars.',
      items: [
        ['privacidad', 'Privacy', 'Digital sovereignty, self-hosting and tools to look after your data.'],
        ['diy', 'Do it yourself', 'Home labs, hardware and projects built at home.'],
        ['ia', 'Artificial intelligence', 'Language models, RAG and how to connect them to your own data.'],
        ['software', 'Software development', 'I build apps with React, Next.js and React Native.'],
        ['linux', 'Linux and open source', 'Free software as a philosophy of transparency and collaboration.'],
      ],
      footnoteLabel: 'Also, in every topic:',
      footnote: 'Hands-on tutorials you can copy, try and adapt',
    },
    projects: {
      eyebrow: 'Projects',
      title: 'What I have built',
      intro: 'All the code behind this blog is open: backend, frontend and now its place in the fediverse.',
      featured: {
        eyebrow: 'Featured project',
        meta: 'Backend · 2026',
        title: 'BogDev on the fediverse',
        description: 'An ActivityPub plugin built with Fedify inside Strapi 5.',
        facts: [['Stack', 'Fedify · Strapi 5 · Koa · PostgreSQL'], ['Scope', 'Follow, publish, reply, likes and boosts'], ['Tests', 'Full suite on SQLite and PostgreSQL']],
        repo: 'See repository',
        docs: 'Read the docs',
      },
      front: { eyebrow: 'Frontend', meta: 'Open source', title: 'BogDev blog', description: 'The site you are reading: Nuxt 4 and Vue 3, in Spanish and English.' },
      design: { eyebrow: 'Design', meta: 'In progress', title: 'BogDev design system', description: 'Tokens with two themes and five categories colored after birds of Bogotá.' },
    },
    principles: {
      eyebrow: 'What I believe',
      title: 'Five principles',
      items: [
        ['Free software', 'Open source is not just a license: it is transparency, collaboration and technological sovereignty.'],
        ['Community over competition', 'The best part of this industry is people who share without expecting anything back.'],
        ['Learning in public', 'Writing forces me to understand. Teaching forces me to go deeper.'],
        ['Simple and clear', 'Complexity is inevitable; confusion is optional.'],
        ['Iterate without fear', 'Everything you see here is a work in progress.'],
      ],
    },
    openSource: {
      eyebrow: 'This blog is open source',
      text: 'This blog is built entirely with free tools. All the code is available if you want to look around, learn or contribute.',
      guideTitle: 'How to get around',
      guide: [
        'Use the [search](#search) if you have something specific in mind.',
        'Browse by [topics](/blog) to discover things you did not know.',
        'Comments are open. You do not need to agree.',
        'Subscribe to the [newsletter](/#newsletter) to get new posts by email.',
      ],
    },
    contact: {
      eyebrow: 'Find me online',
      title: 'Let\'s talk.',
      fediverseLabel: 'The blog on the fediverse',
      follow: 'How to follow it',
      coffee: 'Buy me a coffee',
    },
  },
}

const names = ['Nuxt 4', 'Vue 3', 'i18n', 'Vitest', 'Playwright']
/** What each badge has besides its label, by the label. */
const extras = {
  'Nuxt 4': { url: 'https://nuxt.com' },
  'Vue 3': { url: '/blog', customIcon: { id: 21, documentId: 'mark-vue', url: '/uploads/mark-vue.svg', alternativeText: 'Vue', caption: null, width: 48, height: 48 } },
  'i18n': { icon: 'world' },
}
/** The two shapes a project may have (bogd3v/micelio-cms#472): the Spanish page has `badges`, the English one the `stack` of before, with the same labels. */
const technologies = {
  stack: { stack: names.map((name, index) => ({ id: index + 1, name })), badges: [] },
  badges: { stack: [], badges: names.map((label, index) => ({ id: index + 1, label, icon: null, customIcon: null, url: null, ...extras[label] })) },
}

export function aboutBlocks(locale) {
  const c = content[locale] ?? content.en
  return [
    { id: 90, __component: 'shared.hero', title: 'Retired block' },
    {
      id: 1,
      __component: 'about.profile',
      eyebrow: c.profile.eyebrow,
      title: c.profile.title,
      lead: c.profile.lead,
      facts: [
        ...c.profile.facts.map(([label, value], index) => fact(index + 1, label, value)),
        fact(9, c.profile.song, '@bogdev@api.bogdev.com.co', true),
      ],
      links: [link(1, c.profile.read, '/blog', 'primary'), link(2, c.profile.projects, '#projects', 'secondary')],
      photo: null,
      plateLabel: 'LÁM. 01',
      plateCoordinates: '4.61°N 74.08°W',
      caption: c.profile.caption,
    },
    { id: 2, __component: 'about.statement', ...c.statement },
    {
      id: 3,
      __component: 'about.topics',
      eyebrow: c.topics.eyebrow,
      title: c.topics.title,
      intro: c.topics.intro,
      topics: c.topics.items.map(([category, title, description], index) => ({ id: index + 1, category, title, description })),
      footnoteLabel: c.topics.footnoteLabel,
      footnote: c.topics.footnote,
    },
    {
      id: 4,
      __component: 'about.projects',
      anchor: 'projects',
      eyebrow: c.projects.eyebrow,
      title: c.projects.title,
      intro: c.projects.intro,
      projects: [
        {
          id: 1,
          eyebrow: c.projects.featured.eyebrow,
          meta: c.projects.featured.meta,
          title: c.projects.featured.title,
          description: c.projects.featured.description,
          facts: c.projects.featured.facts.map(([label, value], index) => fact(index + 1, label, value)),
          stack: [],
          links: [
            link(1, c.projects.featured.repo, 'https://github.com/bogd3v/micelio-cms', 'primary'),
            link(2, c.projects.featured.docs, 'https://github.com/bogd3v/micelio-cms/blob/main/docs/FEDIVERSE.md'),
          ],
          featured: true,
          visual: 'fediverse',
          visualCaption: 'ActivityPub · @bogdev@api.bogdev.com.co',
        },
        {
          id: 2,
          ...c.projects.front,
          facts: [],
          ...technologies[locale === 'es' ? 'badges' : 'stack'],
          links: [link(3, c.projects.featured.repo, 'https://github.com/bogd3v/micelio')],
          featured: false,
          visual: 'none',
          visualCaption: null,
        },
        { id: 3, ...c.projects.design, facts: [], stack: [], links: [], featured: false, visual: 'palette', visualCaption: null },
      ],
    },
    {
      id: 5,
      __component: 'about.principles',
      eyebrow: c.principles.eyebrow,
      title: c.principles.title,
      principles: c.principles.items.map(([title, text], index) => item(index + 1, title, text)),
    },
    {
      id: 6,
      __component: 'about.open-source',
      eyebrow: c.openSource.eyebrow,
      text: c.openSource.text,
      code: '$ git clone https://github.com/bogd3v/micelio\n$ git clone https://github.com/bogd3v/micelio-cms',
      guideTitle: c.openSource.guideTitle,
      guide: c.openSource.guide.map((text, index) => item(index + 1, null, text)),
    },
    {
      id: 7,
      __component: 'about.contact',
      eyebrow: c.contact.eyebrow,
      title: c.contact.title,
      fediverseLabel: c.contact.fediverseLabel,
      fediverseHandle: '@bogdev@api.bogdev.com.co',
      fediverseLink: link(1, c.contact.follow, '/#fediverso'),
      extraLink: link(2, c.contact.coffee, 'https://www.buymeacoffee.com/ale9420'),
      socials: [
        { id: 1, network: 'LinkedIn', handle: 'in/alejandro-ramirez', url: 'https://www.linkedin.com/in/alejandro-ramirez-garcia-046713139' },
        { id: 2, network: 'GitHub', handle: '@ale9420', url: 'https://github.com/ale9420' },
        { id: 3, network: 'Codeberg', handle: '@alejo9420', url: 'https://codeberg.org/alejo9420' },
        { id: 4, network: 'Mastodon', handle: '@bogdev@mastodon.social', url: 'https://mastodon.social/@bogdev' },
      ],
    },
  ]
}
