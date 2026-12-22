// Configuration for your app
// https://v2.quasar.dev/quasar-cli-vite/quasar-config-file

import { defineConfig } from '#q-app/wrappers';

const GAMEPIX_PRODUCT_DESCRIPTION =
  'Test Cars Evolution — multi-level driving and test-track arcade game for GamePix.';

const RELATIVE_ASSET_PREFIXES = ['icons', 'images', 'assets', 'fonts'] as const;

function toRelativeGamePixHtml(html: string): string {
  const prefixPattern = RELATIVE_ASSET_PREFIXES.join('|');
  const folderRegex = new RegExp(`(href|src)=(["']?)\\/(${prefixPattern})\\/`, 'g');

  return html
    .replace(folderRegex, '$1=$2./$3/')
    .replace(/(href|src)=(["']?)\/icocars\.ico/g, '$1=$2./icocars.ico');
}

export default defineConfig((ctx) => {
  const publicBase = ctx.dev ? '/' : process.env.VITE_BASE_PATH?.trim() || './';

  return {
    boot: [],
    css: ['app.scss'],
    extras: ['roboto-font', 'material-icons'],
    htmlVariables: {
      productDescription: GAMEPIX_PRODUCT_DESCRIPTION,
    },

    build: {
      target: {
        browser: 'baseline-widely-available',
        node: 'node22',
      },
      typescript: {
        strict: true,
        vueShim: true,
      },
      vueRouterMode: 'hash',
      publicPath: publicBase,
      polyfillModulePreload: true,
      sourcemap: false,

      extendViteConf(viteConf) {
        viteConf.base = publicBase;
      },

      vitePlugins: [
        ['vite-plugin-checker', { vueTsc: true }, { server: false }],
        {
          name: 'gamepix-relative-assets',
          transformIndexHtml: toRelativeGamePixHtml,
        },
      ],
    },

    devServer: { open: true },
    framework: { config: {}, plugins: [] },
    animations: [],
    ssr: { prodPort: 3000, middlewares: ['render'], pwa: false },
    pwa: { workboxMode: 'GenerateSW' },
    cordova: {},
    capacitor: { hideSplashscreen: true },
    electron: {
      preloadScripts: ['electron-preload'],
      inspectPort: 5858,
      bundler: 'packager',
      packager: {},
      builder: { appId: 'testcarsevolution' },
    },
    bex: { extraScripts: [] },
  };
});
