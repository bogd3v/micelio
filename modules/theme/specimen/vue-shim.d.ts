// Read only by the lint project (`modules/tsconfig.json`), which compiles no `.vue` file: without this the component imports of `sections.ts` are untyped there. `test/tsconfig.json` and the Nuxt projects resolve the real `.vue` types
declare module '*.vue' {
  import type { DefineComponent } from 'vue'

  const component: DefineComponent
  export default component
}
