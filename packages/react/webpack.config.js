/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

const webpack = require('webpack');
const path = require('path');

const HtmlWebpackPlugin = require('html-webpack-plugin');
const HtmlWebpackTagsPlugin = require('html-webpack-tags-plugin');
const { ENTRY } = require('./entries.js');

const shimJS = path.resolve(__dirname, 'src', 'emptyshim.js');

// The marimo runtime bundle is built only by `npm run build:marimo`; without
// it, src/marimo's imports of it resolve to stand-ins that fail when used.
const MARIMO_DIR = path.resolve(__dirname, 'src', 'marimo');
const MARIMO_BUILT = require('fs').existsSync(
  path.join(MARIMO_DIR, 'bundle', 'index.js')
);
const marimoStandIns = new webpack.NormalModuleReplacementPlugin(
  /^\.\/bundle\/(index|marimo\.css)$/,
  resource => {
    if (MARIMO_BUILT || resource.context !== MARIMO_DIR) {
      return;
    }
    resource.request = resource.request.endsWith('.css')
      ? './missingBundle.css'
      : './missingBundle';
  }
);

function shim(regExp) {
  return new webpack.NormalModuleReplacementPlugin(regExp, shimJS);
}

const IS_JUPYTER_SERVER_LOCAL = process.env.LOCAL_JUPYTER_SERVER == 'true';
const IS_NO_CONFIG = process.env.NO_CONFIG == 'true';
const INDEX_PAGE = IS_JUPYTER_SERVER_LOCAL
  ? 'index-local.html'
  : IS_NO_CONFIG
    ? 'index-noconfig.html'
    : 'index.html';
const IS_PRODUCTION = process.argv.indexOf('--mode=production') > -1;
const mode = IS_PRODUCTION ? 'production' : 'development';
const devtool = IS_PRODUCTION ? false : 'inline-source-map';
const minimize = IS_PRODUCTION ? true : false;
const publicPath = IS_PRODUCTION
  ? '/static/jupyter_react/'
  : 'http://localhost:3208/';

module.exports = {
  entry: [ENTRY],
  mode: mode,
  watchOptions: {
    aggregateTimeout: 300,
    poll: 2000, // Seems to stabilise HMR file change detection.
    ignored: '/node_modules/',
  },
  devServer: {
    port: 3208,
    historyApiFallback: {
      // Don't rewrite /pypi/* requests - let them pass through to static serving
      rewrites: [
        { from: /^\/pypi\//, to: context => context.parsedUrl.pathname },
      ],
    },
    hot: !IS_PRODUCTION,
    https: false,
    server: 'http',
    client: {
      overlay: false,
    },
    // Serve pypi files from local source directory
    static: [
      {
        directory: path.join(__dirname, 'src/jupyter/lite/pyodide-kernel/pypi'),
        publicPath: '/pypi',
      },
    ],
  },
  devtool,
  optimization: {
    minimize,
  },
  output: {
    publicPath,
    filename: '[name].jupyter-react.js',
  },
  resolve: {
    extensions: ['.tsx', '.ts', 'jsx', '.js'],
    alias: {
      stream: 'stream-browserify',
      // Map .worker.js to .worker.ts for development (workers reference .js for published package)
      './coincident.worker.js': path.resolve(
        __dirname,
        'src/jupyter/lite/pyodide-kernel/coincident.worker.ts'
      ),
      './comlink.worker.js': path.resolve(
        __dirname,
        'src/jupyter/lite/pyodide-kernel/comlink.worker.ts'
      ),
    },
    fallback: {
      assert: require.resolve('assert/'),
    },
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        loader: 'babel-loader',
        options: {
          plugins: [
            [
              '@babel/plugin-transform-typescript',
              {
                allowDeclareFields: true,
              },
            ],
            '@babel/plugin-proposal-class-properties',
          ],
          presets: [
            [
              '@babel/preset-react',
              {
                runtime: 'automatic',
                importSource: 'react',
              },
            ],
            '@babel/preset-typescript',
          ],
          cacheDirectory: true,
        },
        exclude: /node_modules/,
      },
      {
        test: /\.js$/,
        enforce: 'pre',
        use: ['source-map-loader'],
        exclude: [
          // Exclude packages with missing or broken source maps
          /node_modules\/@plotly\/mapbox-gl/,
          /node_modules\/plotly\.js\//,
          /node_modules\/@jupyter-widgets\/jupyterlab-manager\//,
          /node_modules\/vscode-jsonrpc/,
          /node_modules\/langium/,
          /node_modules\/@mermaid-js\/parser/,
        ],
      },
      // just keep the woff2 fonts from fontawesome
      {
        test: /fontawesome-free.*\.(svg|eot|ttf|woff)$/,
        loader: 'ignore-loader',
      },
      {
        test: /\.(jpe?g|png|gif|ico|eot|ttf|map|woff2?)(\?v=\d+\.\d+\.\d+)?$/i,
        type: 'asset/resource',
      },
      // We must escape the JupyterLab theme style sheets to apply specific rules
      // this is only needed in stand-alone mode
      {
        oneOf: [
          {
            resourceQuery: /raw/,
            type: 'asset/source',
          },
          {
            test: /(?<!style\/theme)\.css$/,
            use: ['style-loader', 'css-loader'],
          },
        ],
      },
      { test: /\.md$/, type: 'asset/source' },
      { test: /\.js.map$/, type: 'asset/resource' },
      {
        // In .css files, svg is loaded as a data URI.
        test: /\.svg(\?v=\d+\.\d+\.\d+)?$/,
        issuer: /\.css$/,
        use: {
          loader: 'svg-url-loader',
          options: { encoding: 'none', limit: 10000 },
        },
      },
      {
        // In .ts and .tsx files (both of which compile to .js), svg files
        // must be loaded as a raw string instead of data URIs.
        test: /\.svg(\?v=\d+\.\d+\.\d+)?$/,
        issuer: /\.[jt]sx?$/,
        type: 'asset/source',
      },
      {
        test: /\.m?js/,
        resolve: {
          fullySpecified: false,
        },
      },
      {
        test: /\.c?js/,
        resolve: {
          fullySpecified: false,
        },
      },
      // Special webpack rule for the JupyterLab theme style sheets.
      {
        test: /style\/theme\.css$/i,
        loader: 'css-loader',
        options: { exportType: 'string' },
      },
      // Ship the JupyterLite service worker.
      {
        resourceQuery: /text/,
        type: 'asset/resource',
        generator: {
          filename: 'lite-[name][ext]',
        },
      },
      // Rule for pyodide kernel and Python wheel files
      {
        test: /\.whl$/,
        type: 'asset/resource',
        generator: {
          filename: 'pypi/[name][ext][query]',
        },
      },
      {
        test: /pypi\/.*/,
        type: 'asset/resource',
        generator: {
          filename: 'pypi/[name][ext][query]',
        },
      },
      {
        test: /pyodide-kernel-extension\/schema\/.*/,
        type: 'asset/resource',
        generator: {
          filename: 'schema/[name][ext][query]',
        },
      },
    ],
  },
  plugins: [
    marimoStandIns,
    shim(/@fortawesome/),
    new webpack.ProvidePlugin({
      process: 'process/browser',
    }),
    new HtmlWebpackPlugin({
      title: 'Jupyter React',
      template: 'public/' + INDEX_PAGE,
    }),
    new HtmlWebpackTagsPlugin({
      links: [
        'https://maxcdn.bootstrapcdn.com/font-awesome/4.2.0/css/font-awesome.min.css',
      ],
      append: false,
      publicPath: false,
    }),
  ],
};
