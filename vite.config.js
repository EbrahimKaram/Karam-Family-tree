import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // Relative asset paths so the built app works under any sub-path,
  // e.g. GitHub Pages project sites (user.github.io/Karam-Family-tree/).
  base: './',
  test: {
    environment: 'happy-dom',
    env: {
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_ANON_KEY: ''
    }
  }
})
