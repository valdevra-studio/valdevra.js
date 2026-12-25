import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(({command}) => {
  if (command === 'build') {
    // Prevent ambient shell NODE_ENV=development from bundling React dev/jsxDEV into dist/.
    process.env.NODE_ENV = 'production';
  }
  return {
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
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'valdevra-ai',
                test: /src[\\/]valdevra[\\/]ai[\\/]/,
                priority: 30,
              },
              {
                name: 'valdevra-analytics',
                test: /src[\\/]valdevra[\\/]analytics[\\/]/,
                priority: 28,
              },
              {
                name: 'valdevra-cli',
                test: /src[\\/]valdevra[\\/](cli|config|deployers|codegen|openapi)\.ts$/,
                priority: 25,
              },
              {
                name: 'valdevra-audit',
                test: /src[\\/]valdevra[\\/](audit|benchmarks|sandbox|governance)\.ts$/,
                priority: 20,
              },
              {
                name: 'valdevra-web',
                test: /src[\\/]valdevra[\\/](seoA11y|edgeHttp|security|ssr|view|viewInterop|compiler|form|i18n|styles|streaming|rsc|graphql|router|middleware|store|telemetry|auth|repository|jobs|realtime|workflow|artifacts|tenancy|data)\.ts$/,
                priority: 15,
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
