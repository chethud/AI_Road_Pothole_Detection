import {defineConfig} from 'vitest/config'
export default defineConfig({
  esbuild:{jsx:'automatic'},
  resolve:{alias:{'@/navigation':'react-router-dom'}},
  test:{environment:'jsdom',include:['src/tests/**/*.test.{js,jsx}']}
})
