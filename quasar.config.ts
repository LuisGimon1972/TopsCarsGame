// Configuration for your app
// https://v2.quasar.dev/quasar-cli-vite/quasar-config-file

import { defineConfig } from '#q-app/wrappers';

const GAMEPIX_PRODUCT_DESCRIPTION =
  'Test Cars Evolution — multi-level driving and test-track arcade game for GamePix.';

export default defineConfig((ctx) => {
  const basePath = process.env.VITE_BASE_PATH || './';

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
      publicPath: ctx.dev ? '/' : basePath,
      polyfillModulePreload: true,
      sourcemap: false,

      extendViteConf(viteConf) {
        viteConf.base = ctx.dev ? '/' : basePath;
      },

      vitePlugins: [
        [
          'vite-plugin-checker',
          {
            vueTsc: true,
          },
          { server: false },
        ],
        {
          name: 'gamepix-relative-assets',
          transformIndexHtml(html: string) {
            return html
              .replace(/(href|src)=(["']?)\/icons\//g, '$1=$2./icons/')
              .replace(/(href|src)=(["']?)\/images\//g, '$1=$2./images/')
              .replace(/(href|src)=(["']?)\/icocars\.ico/g, '$1=$2./icocars.ico');
          },
        },
      ],
    },

    devServer: {
      open: true,
    },

    framework: {
      config: {},
      plugins: [],
    },

    animations: [],

    ssr: {
      prodPort: 3000,
      middlewares: ['render'],
      pwa: false,
    },

    pwa: {
      workboxMode: 'GenerateSW',
    },

    cordova: {},

    capacitor: {
      hideSplashscreen: true,
    },

    electron: {
      preloadScripts: ['electron-preload'],
      inspectPort: 5858,
      bundler: 'packager',
      packager: {},
      builder: {
        appId: 'testcarsevolution',
      },
    },

    bex: {
      extraScripts: [],
    },
  };
});
