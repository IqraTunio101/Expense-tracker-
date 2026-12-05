import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(({mode}) => {
  const singleFile = process.env.VITE_SINGLE_FILE === 'true';
  const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1];
  const rawBase =
    process.env.VITE_BASE_PATH ||
    (repoName ? `/${repoName}/` : '/Expense-tracker-/');
  const prodBase = `/${rawBase.replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');

  return {
    base: singleFile ? './' : mode === 'production' ? prodBase : '/',
    build: singleFile
      ? {
          outDir: 'dist-single',
          emptyOutDir: true,
          copyPublicDir: false,
          assetsInlineLimit: 100 * 1024 * 1024,
          cssCodeSplit: false,
          rolldownOptions: {
            output: {
              codeSplitting: false,
            },
          },
        }
      : undefined,
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error || singleFile) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
