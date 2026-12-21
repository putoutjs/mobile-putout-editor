import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import rspack from '@rspack/core';
import {ReactRefreshRspackPlugin} from '@rspack/plugin-react-refresh';
import paths from './paths.js';
import modules from './modules.js';
import getClientEnvironment from './env.js';
import createEnvironmentHash from './webpack/persistentCache/createEnvironmentHash.js';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Source maps are resource heavy and can cause out of memory issue for large source files.
const shouldUseSourceMap = process.env.GENERATE_SOURCEMAP !== 'false';

const imageInlineSizeLimit = parseInt(process.env.IMAGE_INLINE_SIZE_LIMIT || '10000', 10);

// style files regexes — used for rspack native CSS type rules
const cssRegex = /\.css$/;
const cssModuleRegex = /\.module\.css$/;
const sassRegex = /\.(scss|sass)$/;
const sassModuleRegex = /\.module\.(scss|sass)$/;

export default (webpackEnv) => {
    const isEnvDevelopment = webpackEnv === 'development';
    const isEnvProduction = webpackEnv === 'production';
    
    // We will provide `paths.publicUrlOrPath` to our app
    // as %PUBLIC_URL% in `index.html` and `process.env.PUBLIC_URL` in JavaScript.
    // Omit trailing slash as %PUBLIC_URL%/xyz looks better than %PUBLIC_URL%xyz.
    // Get environment variables to inject into our app.
    const env = getClientEnvironment(paths.publicUrlOrPath.slice(0, -1));
    
    const shouldUseReactRefresh = env.raw.FAST_REFRESH;
    
    return {
        // Rspack noise constrained to errors and warnings
        stats: 'errors-warnings',
        // Enable rspack's native CSS pipeline (replaces css-loader/style-loader/CssExtractRspackPlugin)
        experiments: {
            css: true,
        },
        mode: isEnvProduction ? 'production' : isEnvDevelopment && 'development',
        // Stop compilation early in production
        bail: isEnvProduction,
        devtool: isEnvProduction ? shouldUseSourceMap && 'source-map' : isEnvDevelopment && 'cheap-module-source-map',
        // These are the "entry points" to our application.
        
        // This means they will be the "root" imports that are included in JS bundle.
        entry: paths.appIndexJs,
        output: {
            // The build folder.
            path: paths.appBuild,
            // Add /* filename */ comments to generated require()s in the output.
            pathinfo: isEnvDevelopment,
            // There will be one main bundle, and one file per asynchronous chunk.
            
            // In development, it does not produce real files.
            filename: isEnvProduction ? 'static/js/[name].[contenthash:8].js' : isEnvDevelopment && 'static/js/bundle.js',
            // There are also additional JS chunk files if you use code splitting.
            chunkFilename: isEnvProduction ? 'static/js/[name].[contenthash:8].chunk.js' : isEnvDevelopment && 'static/js/[name].chunk.js',
            assetModuleFilename: 'static/media/[name].[hash][ext]',
            // rspack uses `publicPath` to determine where the app is being served from.
            
            // It requires a trailing slash, or the file assets will get an incorrect path.
            
            // We inferred the "public path" (such as / or /my-project) from homepage.
            publicPath: paths.publicUrlOrPath,
            // Point sourcemap entries to original disk location (format as URL on Windows)
            devtoolModuleFilenameTemplate: isEnvProduction
                ? (info) => path
                    .relative(paths.appSrc, info.absoluteResourcePath)
                    .replace(/\\/g, '/')
                : isEnvDevelopment && ((info) => path
                    .resolve(info.absoluteResourcePath)
                    .replace(/\\/g, '/')),
        },
        cache: {
            type: 'persistent',
            version: createEnvironmentHash({
                ...env.raw,
                E2E_COVERAGE: process.env.E2E_COVERAGE,
            }),
            directory: paths.appWebpackCache,
            buildDependencies: [__filename, paths.appPackageJson].filter(Boolean),
        },
        infrastructureLogging: {
            level: 'none',
        },
        optimization: {
            minimize: isEnvProduction,
            minimizer: [
                // This is only used in production mode
                new rspack.SwcJsMinimizerRspackPlugin(),
                new rspack.LightningCssMinimizerRspackPlugin(),
            ],
        },
        resolve: {
            modules: ['node_modules', paths.appNodeModules].concat(modules.additionalModulePaths || []),
            // These are the reasonable defaults supported by the Node ecosystem.
            
            // We also include JSX as a common component filename extension to support
            
            // some tools, although we do not recommend using it, see:
            
            // https://github.com/facebook/create-react-app/issues/290
            
            // `web` extension prefixes have been added for better support
            alias: {
                'react-native': 'react-native-web',
                // Putout plugins import `putout`: resolve it to the browser bundle
                'putout$': '@putout/bundle',
                'path$': 'path-browserify',
                'process$': path.resolve(__dirname, 'shims/process.js'),
                'module$': path.resolve(__dirname, 'shims/module.js'),
                // Allows for better profiling with ReactDevTools
                ...modules.webpackAliases,
            },
        },
        module: {
            rules: [
                // `simpleImport` calls `import(url)` with a variable; leave it as native import().
                {
                    test: /[\\/](@putout[\\/]bundle|simple-import)[\\/\.]/,
                    parser: {
                        importDynamic: false,
                    },
                },
                // Process application JS with SWC (fast transform) + React Compiler (babel pass).
            // Loaders run right-to-left: babel-loader runs React Compiler first,
            // then builtin:swc-loader handles JSX/TS transform and sourcemaps.
                {
                    test: /\.(js|mjs|jsx|ts|tsx)$/,
                    include: paths.appSrc,
                    use: [{
                        loader: 'builtin:swc-loader',
                        options: {
                            detectSyntax: 'auto',
                            jsc: {
                                transform: {
                                    react: {
                                        runtime: 'automatic',
                                        development: isEnvDevelopment,
                                        refresh: isEnvDevelopment && shouldUseReactRefresh,
                                    },
                                },
                            },
                            sourceMaps: isEnvProduction ? shouldUseSourceMap : isEnvDevelopment,
                        },
                    }, {
                    // React Compiler pass — runs before SWC, emits memoized JS.
                        loader: require.resolve('babel-loader'),
                        options: {
                            plugins: [
                                process.env.E2E_COVERAGE && ['babel-plugin-istanbul', {
                                    cwd: paths.appPath,
                                    include: ['src/**'],
                                }],
                                ['babel-plugin-react-compiler', {
                                    target: '19',
                                }],
                                '@babel/plugin-syntax-jsx',
                            ].filter(Boolean),
                            // Don't let babel transform syntax — swc handles that.
                            presets: [],
                            babelrc: false,
                            configFile: false,
                        },
                    }],
                }, // Rspack native CSS pipeline — no css-loader/style-loader/CssExtractRspackPlugin needed.
                // Plain CSS (global, ICSS composes): type 'css' handles injection in dev
                // and extraction in production automatically via experiments.css.
                {
                    test: cssRegex,
                    exclude: cssModuleRegex,
                    use: [{
                        loader: require.resolve('postcss-loader'),
                    }],
                    type: 'css',
                    sideEffects: true,
                }, // CSS Modules: type 'css/module' enables local scoping.
                {
                    test: cssModuleRegex,
                    use: [{
                        loader: require.resolve('postcss-loader'),
                    }],
                    type: 'css/module',
                }, // SASS — run sass-loader first, then hand off to rspack native CSS.
                {
                    test: sassRegex,
                    exclude: sassModuleRegex,
                    use: [{
                        loader: require.resolve('sass-loader'),
                        options: {
                            sourceMap: true,
                        },
                    }],
                    type: 'css',
                    sideEffects: true,
                }, // SASS Modules
                {
                    test: sassModuleRegex,
                    use: [{
                        loader: require.resolve('sass-loader'),
                        options: {
                            sourceMap: true,
                        },
                    }],
                    type: 'css/module',
                }, // "url" loader works like "file" loader except that it embeds assets
                // smaller than specified limit in bytes as data URLs to avoid requests.
                // A missing `test` is equivalent to a match.
                {
                    test: [/.avif$/],
                    type: 'asset',
                    mimetype: 'image/avif',
                    parser: {
                        dataUrlCondition: {
                            maxSize: imageInlineSizeLimit,
                        },
                    },
                }, {
                    test: [
                        /.bmp$/,
                        /.gif$/,
                        /.jpe?g$/,
                        /.png$/,
                    ],
                    type: 'asset',
                    parser: {
                        dataUrlCondition: {
                            maxSize: imageInlineSizeLimit,
                        },
                    },
                }, {
                    test: /\.svg$/,
                    use: [{
                        loader: require.resolve('@svgr/webpack'),
                        options: {
                            prettier: false,
                            svgo: false,
                            svgoConfig: {
                                plugins: [{
                                    removeViewBox: false,
                                }],
                            },
                            titleProp: true,
                            ref: true,
                        },
                    }],
                    type: 'asset/resource',
                    generator: {
                        filename: 'static/media/[name].[hash][ext]',
                    },
                    issuer: {
                        and: [/.\.(ts|tsx|js|jsx|md|mdx)$/],
                    },
                }, {
                // Exclude `js` files so the native CSS pipeline can handle CSS properly.
                    exclude: [
                        /^$/,
                        /\.(js|mjs|jsx|ts|tsx)$/,
                        /\.html$/,
                        /\.json$/,
                        /\.css$/,
                    ],
                    type: 'asset/resource',
                }],
        },
        plugins: [
            new rspack.NormalModuleReplacementPlugin(/get-rule\.cjs$/, path.resolve(__dirname, 'shims/get-rule.js')),
            new rspack.NormalModuleReplacementPlugin(/^node:/, (resource) => {
                resource.request = resource.request.replace(/^node:/, '');
            }),
            new rspack.HtmlRspackPlugin({
                inject: true,
                template: paths.appHtml,
                minify: isEnvProduction,
                templateParameters: Object.fromEntries(
                    Object
                        .entries(env.raw)
                        .filter(([, value]) => typeof value === 'string'),
                ),
            }),
            new rspack.DefinePlugin(env.stringified),
            isEnvDevelopment && shouldUseReactRefresh && new ReactRefreshRspackPlugin(),
            new rspack.IgnorePlugin({
                resourceRegExp: /^\.\/locale$/,
                contextRegExp: /moment$/,
            }),
        ].filter(Boolean),
        // `simpleImport` in @putout/bundle imports a plugin by a variable name;
        // the app bundles every plugin with static `import()`, so the warning is noise.
        ignoreWarnings: [{
            module: /(@putout[\\/]bundle|simple-import\.js)/,
            message: /the request of a dependency is an expression/,
        }],
        performance: false,
    };
};
