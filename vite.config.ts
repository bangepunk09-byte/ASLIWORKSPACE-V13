import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'aslispace',
          short_name: 'aslispace',
          description:
            'Enterprise collaboration portal with Google Auth, Calendar, and Drive integration.',
          theme_color: '#ffffff',
          background_color: '#ffffff',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          prefer_related_applications: false,
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          importScripts: ['/sw-notifications.js'],
          maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
          // Precache ONLY the lightweight static icons & app shell chunks; HTML navigation uses NetworkFirst so every new deploy renders latest UI immediately.
          globPatterns: ['manifest.webmanifest', 'favicon.ico', 'icon.svg', 'apple-touch-icon.png', 'pwa-*.png', 'assets/*.css', 'assets/index-*.js', 'assets/vendor-react-*.js', 'assets/rolldown-runtime-*.js'],
          globIgnores: ['assets/aistudio/**', 'uploads/**', '**/vendor-pdf*', '**/vendor-docs*', '**/vendor-firebase*', '**/html2canvas*', '**/vendor-charts*'],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: null,
          runtimeCaching: [
            {
              urlPattern: ({ request }) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'html-nav-cache',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              // Content-hashed Vite JS/CSS chunks are immutable — cache on first visit with zero revalidation latency
              urlPattern: ({ url }) =>
                url.pathname.startsWith('/assets/') &&
                (url.pathname.endsWith('.js') || url.pathname.endsWith('.css')),
              handler: 'CacheFirst',
              options: {
                cacheName: 'vite-immutable-chunks',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: ({ url }) =>
                url.pathname.startsWith('/assets/') ||
                url.pathname.startsWith('/api/files/') ||
                url.pathname.startsWith('/api/public/login-image/') ||
                url.pathname.startsWith('/api/platform-branding/file/'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'workspace-media-cache',
                expiration: {
                  maxEntries: 400,
                  maxAgeSeconds: 60 * 60 * 24 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/(lh3\.googleusercontent\.com|api\.dicebear\.com|images\.unsplash\.com)\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'external-avatars-cache',
                expiration: {
                  maxEntries: 250,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'classic',
          navigateFallback: 'index.html',
        },
      }),
    ],
    optimizeDeps: {
      include: [
        'react',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-dom',
        'react-dom/client',
        'react-router-dom',
        'lucide-react',
        'axios',
        'clsx',
        'tailwind-merge',
        'class-variance-authority',
        'date-fns',
        'date-fns/locale',
        'dayjs',
        'dompurify',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'recharts',
        '@radix-ui/react-checkbox',
        '@radix-ui/react-context-menu',
        '@radix-ui/react-dialog',
        '@radix-ui/react-dropdown-menu',
        '@radix-ui/react-popover',
        '@radix-ui/react-scroll-area',
        '@radix-ui/react-select',
        '@radix-ui/react-separator',
        '@radix-ui/react-slot',
        '@radix-ui/react-switch',
        '@radix-ui/react-tabs',
        '@radix-ui/react-tooltip',
      ],
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
        sonner: path.resolve(__dirname, 'src/lib/sonnerCompat.jsx'),
      },
    },
    build: {
      target: 'es2020',
      sourcemap: false,
      cssCodeSplit: false,
      modulePreload: {
        polyfill: false,
        resolveDependencies: (_filename, deps) =>
          deps.filter(
            (dep) =>
              !dep.includes('vendor-pdf') &&
              !dep.includes('vendor-docs') &&
              !dep.includes('vendor-charts') &&
              !dep.includes('vendor-firebase') &&
              !dep.includes('html2canvas')
          ),
      },
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (
              id.includes('react-dom') ||
              id.includes('react-router') ||
              id.includes('/node_modules/react/') ||
              id.includes('scheduler')
            ) {
              return 'vendor-react';
            }
            if (id.includes('@radix-ui')) {
              return 'vendor-radix';
            }
            if (id.includes('lucide-react')) {
              return 'vendor-icons';
            }
            if (id.includes('framer-motion') || id.includes('/node_modules/motion/')) {
              return 'vendor-motion';
            }
            if (id.includes('firebase') || id.includes('@firebase')) {
              return 'vendor-firebase';
            }
            if (id.includes('recharts') || id.includes('d3-')) {
              return 'vendor-charts';
            }
            if (
              id.includes('jspdf') ||
              id.includes('pdfjs-dist') ||
              id.includes('html2canvas') ||
              id.includes('xlsx') ||
              id.includes('jszip') ||
              id.includes('mammoth')
            ) {
              return 'vendor-docs';
            }
            if (id.includes('date-fns') || id.includes('dayjs') || id.includes('axios') || id.includes('dompurify')) {
              return 'vendor-utils';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

