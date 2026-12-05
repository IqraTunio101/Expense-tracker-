import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as esbuild from 'esbuild';

const rootDir = process.cwd();
const singleDistDir = path.resolve(rootDir, 'dist-single');
const outFile = path.resolve(rootDir, 'public', 'pennywise-ai-offline.html');

try {
  console.log('Building single-file Vite bundle...');
  execSync('npx vite build', {
    cwd: rootDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_SINGLE_FILE: 'true',
    },
  });

  const indexHtmlPath = path.join(singleDistDir, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error('dist-single/index.html was not generated.');
  }

  let html = fs.readFileSync(indexHtmlPath, 'utf8');

  const assetsDir = path.join(singleDistDir, 'assets');
  const assetFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];

  const cssFiles = assetFiles.filter((f) => f.endsWith('.css'));
  const jsFiles = assetFiles.filter((f) => f.endsWith('.js'));

  if (jsFiles.length !== 1) {
    throw new Error(`Expected exactly 1 JS bundle in dist-single/assets, found ${jsFiles.length}: ${jsFiles.join(', ')}`);
  }

  const combinedCss = cssFiles
    .map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8'))
    .join('\n')
    .replace(/<\/style/gi, '<\\/style');

  const rawJs = fs.readFileSync(path.join(assetsDir, jsFiles[0]), 'utf8');

  // Convert ESM output into a universal classic IIFE script so it works over file:// and content:// on mobile & desktop browsers without CORS issues
  const transformed = esbuild.transformSync(rawJs, {
    format: 'iife',
    minify: true,
    target: 'es2019',
    legalComments: 'none',
    define: {
      'import.meta.url': 'window.location.href',
      'import.meta.env': '{}',
    },
  });

  const safeJs = transformed.code.replace(/<\/script/gi, '<\\/script');

  // Remove external script/stylesheet links referencing local ./assets/...
  html = html
    .replace(/<script\b[^>]*\bsrc=["'][^"']*assets\/[^"']+["'][^>]*><\/script>\s*/gi, '')
    .replace(/<link\b[^>]*\brel=["']stylesheet["'][^>]*\bhref=["'][^"']*assets\/[^"']+["'][^>]*\/?>\s*/gi, '');

  // Inline CSS inside <head>
  html = html.replace('</head>', () => `  <style>\n${combinedCss}\n</style>\n  </head>`);

  // Inline classic IIFE script right before </body>
  html = html.replace('</body>', () => `  <script>\n${safeJs}\n</script>\n  </body>`);

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, html, 'utf8');

  const sizeKb = (fs.statSync(outFile).size / 1024).toFixed(1);
  console.log(`Generated standalone offline HTML: ${outFile} (${sizeKb} KB)`);
} finally {
  fs.rmSync(singleDistDir, { recursive: true, force: true });
}
