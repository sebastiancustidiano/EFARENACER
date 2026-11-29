import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// BASE: '/EFARENACER/' mientras se publica en sebastiancustidiano.github.io/EFARENACER;
// '/' cuando esté aula.profeseba.com.ar.
// --mode demo: vista previa con datos ficticios, sin conexión a Supabase (rutas relativas).
export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? './' : (process.env.BASE ?? '/EFARENACER/'),
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist', emptyOutDir: true },
  resolve: mode === 'demo'
    ? { alias: [{ find: /^\.{1,2}\/sesion\.js$/, replacement: fileURLToPath(new URL('./src/demo/sesion-demo.js', import.meta.url)) }] }
    : {},
}));
