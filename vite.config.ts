import { defineConfig } from 'vite';

// Relative base: the static build works from any path (GitHub Pages
// /<repo>/, Netlify root, a phone on the LAN, …). Routing is hash-based.
export default defineConfig({
  base: './',
});
