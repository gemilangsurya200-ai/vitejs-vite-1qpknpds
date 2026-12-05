import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Saat development, permintaan ke /api diteruskan ke backend Express (http://localhost:4000).
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        // Teruskan alamat asli halaman (X-Forwarded-Host) ke backend, supaya cek Origin
        // (perlindungan CSRF) mengenali permintaan dari halaman ini sendiri, termasuk
        // di StackBlitz yang alamatnya bukan localhost.
        changeOrigin: false,
        xfwd: true,
      },
    },
  },
});
