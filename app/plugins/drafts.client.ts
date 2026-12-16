export default defineNuxtPlugin(() => {
  const { isEditor } = useAuth()
  const { count, refresh } = useDraftCount()

  onNuxtReady(() => {
    watch(isEditor, (editor) => {
      if (editor) void refresh() // not awaited: refresh catches its own failure
      else count.value = null
    }, { immediate: true })
  })
})
