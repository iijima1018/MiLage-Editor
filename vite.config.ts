import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: '/melage-editor/', // Apacheでのパスに合わせて調整
  server: {
    // 依存関係を事前バンドルしてネットワーク越しのリクエスト数を削減
    warmup: {
      clientFiles: ['./src/main.tsx', './src/melage-editor.tsx'],
    },
  },
})