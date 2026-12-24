/*!
 * jogos-boot.js — page-first boot for the Jogos Web SDK
 * ---------------------------------------------------------------------------
 * Put this script in <head> BEFORE any stylesheet and before the game/engine
 * scripts. It removes the serial "engine boots first, then the game downloads
 * and initializes the SDK" wait:
 *
 *   1. starts the jogos-sdk-v1.js download immediately, in the same tick as the
 *      page's own engine/assets (parallel, not serial);
 *   2. on DOMContentLoaded calls init() and then game.loadingStart() — the
 *      document is ready (body exists) and the platform loading time now
 *      includes the engine/asset download instead of starting after it;
 *   3. exposes promises the game/engine wrapper only has to consume:
 *        window.JOGOS_SDK_INIT_PROMISE        -> SystemInfo (init resolved)
 *        window.JOGOS_SDK_LOADING_START_PROMISE -> loadingStart resolved
 *        window.JOGOS_SDK_BOOT_PROMISE        -> SystemInfo after loadingStart
 *   4. never blocks the game: every failure resolves into a warning/timeout;
 *      the game keeps loading without the SDK.
 *
 * loadingEnd is intentionally NOT reported here: only the game knows when the
 * player can actually start playing.
 *
 * Usage (H5 / three.js / Cocos):
 *   <script src="jogos-boot.js"></script>
 * Unity WebGL uses its own variant (calls init('Unity')), not this file:
 *   examples/unity-demo/Assets/WebGLTemplates/Jogos/TemplateData/jogos-boot.js
 *
 * Options (set before this script, or by query string):
 *   window.JOGOS_ENABLED = false;   // disable Jogos on this page/platform
 *   window.JOGOS_ENGINE = 'Unity';  // engine argument passed to init()
 *   window.JOGOS_SDK_URL = '...';   // override the SDK script URL
 *   window.JOGOS_MOCK = true;       // same as ?mock=1 (skip the real build)
 *   ?jogos=0                        // force disable
 *   ?platform=crazygames            // any value other than "jogos" disables
 *   ?mock=1 / ?jogos_debug=1        // mock mode / print funnel timestamps
 *
 * Funnel diagnostics: window.JOGOS_BOOT = { enabled, engine, sdkUrl, startedAt,
 * sdkLoadedAt, initStartedAt, initResolvedAt, loadingStartedAt, error }.
 */
(function (global) {
  'use strict';

  var doc = global.document;
  if (!doc) {
    return;
  }

  var SDK_CDN = 'https://sdk.jogosfans.com/jogos-sdk-v1.js';
  var SDK_FALLBACK = 'https://www.jogos.com/sdk/jogos-sdk-v1.js';
  // A hanging request (no error event) and a handshake the embedded host never answers
  // must both end in a failure the game can handle instead of keeping it on a loading screen.
  var SCRIPT_TIMEOUT = 10000;
  var INIT_TIMEOUT = 12000;

  function now() {
    return global.performance && performance.now ? performance.now() : Date.now();
  }

  var boot = {
    enabled: true,
    engine: null,
    sdkUrl: null,
    startedAt: now(),
    sdkLoadedAt: 0,
    initStartedAt: 0,
    initResolvedAt: 0,
    loadingStartedAt: 0,
    error: null
  };
  global.JOGOS_BOOT = boot;

  var debug = /(?:^|[?&])jogos_debug=1(?:&|$)/.test((global.location && global.location.search) || '');

  function log(message) {
    if (debug) {
      console.log('[Jogos] ' + message);
    }
  }

  function queryValue(name) {
    var match = new RegExp('[?&]' + name + '=([^&]*)').exec((global.location && global.location.search) || '');
    return match ? decodeURIComponent(match[1]) : null;
  }

  function resolveEnabled() {
    if (global.JOGOS_MOCK === true) {
      return false;
    }
    // An explicit page-level switch always wins.
    if (typeof global.JOGOS_ENABLED === 'boolean') {
      return global.JOGOS_ENABLED;
    }

    var search = (global.location && global.location.search) || '';
    if (/(?:^|[?&])mock=1(?:&|$)/.test(search)) {
      return false;
    }
    if (/(?:^|[?&])jogos=0(?:&|$)/.test(search)) {
      return false;
    }

    var platform = queryValue('platform');
    if (platform && platform.toLowerCase() !== 'jogos') {
      return false;
    }

    return true;
  }

  function resolveEngine() {
    if (typeof global.JOGOS_ENGINE === 'string' && global.JOGOS_ENGINE) {
      return global.JOGOS_ENGINE;
    }
    var script = doc.currentScript;
    if (script && script.getAttribute) {
      return script.getAttribute('data-engine') || null;
    }
    return null;
  }

  function isJogosHost() {
    // hostname, not host: a port suffix would break the match.
    return /(^|\.)jogos[a-z0-9]*\.com$/.test((global.location && global.location.hostname || '').toLowerCase());
  }

  function sdkUrl() {
    if (typeof global.JOGOS_SDK_URL === 'string' && global.JOGOS_SDK_URL) {
      return global.JOGOS_SDK_URL;
    }

    if (isJogosHost()) {
      var hostname = (global.location.hostname || '').toLowerCase();
      var match = hostname.match(/(^|\.)jogos[a-z0-9]*\.com$/);
      var root = match[0].charAt(0) === '.' ? match[0] : '.' + match[0];
      return global.location.protocol + '//www' + root + '/sdk/jogos-sdk-v1.js';
    }

    return SDK_CDN;
  }

  /**
   * Starts the SDK download immediately and caches the promise on window.JOGOS_SDK_LOADER.
   * Engine wrappers reuse that promise, so init() never triggers a second request.
   * A rejected promise is never cached: a later retry issues a new request.
   */
  function loadSdk() {
    if (global.JOGOS_SDK) {
      boot.sdkLoadedAt = now();
      return Promise.resolve(global.JOGOS_SDK);
    }

    if (global.JOGOS_SDK_LOADER) {
      return global.JOGOS_SDK_LOADER;
    }

    var primary = sdkUrl();
    boot.sdkUrl = primary;
    // One retry on the other public entry point covers a broken private path without delaying the happy path.
    var urls = primary === SDK_CDN
      ? [SDK_CDN, SDK_FALLBACK]
      : (primary === SDK_FALLBACK ? [SDK_FALLBACK, SDK_CDN] : [primary, SDK_CDN, SDK_FALLBACK]);

    var loader = new Promise(function (resolve, reject) {
      var index = 0;

      function attempt() {
        var url = urls[index++];
        var script = doc.createElement('script');
        var settled = false;
        var timer = setTimeout(function () {
          if (settled) {
            return;
          }
          settled = true;
          next('jogos-sdk-v1.js timeout after ' + SCRIPT_TIMEOUT + 'ms: ' + url);
        }, SCRIPT_TIMEOUT);

        function next(reason) {
          clearTimeout(timer);
          if (index < urls.length) {
            log(reason + ', retrying ' + urls[index]);
            attempt();
          } else {
            reject(new Error(reason));
          }
        }

        script.src = url;
        script.async = true;
        script.setAttribute('data-jogos-sdk', '');

        script.onload = function () {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(timer);
          if (global.JOGOS_SDK) {
            boot.sdkLoadedAt = now();
            log('jogos-sdk-v1.js ready from ' + url);
            resolve(global.JOGOS_SDK);
          } else {
            reject(new Error('"' + url + '" loaded but window.JOGOS_SDK is missing'));
          }
        };

        script.onerror = function () {
          if (settled) {
            return;
          }
          settled = true;
          next('jogos-sdk-v1.js failed at ' + url);
        };

        doc.head.appendChild(script);
      }

      attempt();
    });

    var cached = loader.then(function (sdk) {
      boot.sdkLoadedAt = boot.sdkLoadedAt || now();
      return sdk;
    }).catch(function (err) {
      global.JOGOS_SDK_LOADER = null;
      boot.error = '' + err;
      throw err;
    });

    global.JOGOS_SDK_LOADER = cached;
    return cached;
  }

  /**
   * Resolves once the document can be initialized (the SDK may need a body for its
   * overlay nodes). init() is triggered here, on DOMContentLoaded, while the SDK
   * download has already been running since the <head> script executed.
   */
  function whenDomReady() {
    if (doc.readyState !== 'loading') {
      return Promise.resolve();
    }
    return new Promise(function (resolve) {
      doc.addEventListener('DOMContentLoaded', resolve, { once: true });
    });
  }

  /**
   * The platform handshake only resolves: when the page is embedded and the host never
   * answers `@sdk/init`, the promise stays pending forever. Cap it so the game can continue.
   */
  function withTimeout(promise, ms, message) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        reject(new Error(message));
      }, ms);

      promise.then(
        function (value) {
          clearTimeout(timer);
          resolve(value);
        },
        function (err) {
          clearTimeout(timer);
          reject(err);
        }
      );
    });
  }

  if (!resolveEnabled()) {
    boot.enabled = false;
    global.JOGOS_ENABLED = false;
    log('disabled on this page (window.JOGOS_ENABLED / ?jogos=0 / ?platform= / ?mock=1)');
    return;
  }

  global.JOGOS_ENABLED = true;
  boot.engine = resolveEngine();
  log('page boot started (engine=' + (boot.engine || 'default') + ')');

  // Start the download now, in the first script executed by <head>. It runs in parallel
  // with the engine/game bundle and asset downloads instead of after the engine boots.
  var loadPromise = loadSdk();

  var initPromise = withTimeout(
    whenDomReady()
      .then(function () {
        return loadPromise;
      })
      .then(function (sdk) {
        boot.initStartedAt = now();
        log('DOMContentLoaded: calling init()');
        return boot.engine ? sdk.init(boot.engine) : sdk.init();
      })
      .then(function (info) {
        if (!info) {
          throw new Error('JOGOS_SDK.init resolved without system info (open the game through the Jogos platform)');
        }
        boot.initResolvedAt = now();
        log('init resolved in ' + Math.round(boot.initResolvedAt - boot.startedAt) + 'ms');
        return info;
      }),
    INIT_TIMEOUT,
    'JOGOS_SDK.init timeout after ' + INIT_TIMEOUT + 'ms'
  );

  global.JOGOS_SDK_INIT_PROMISE = initPromise;

  // Keep a handled branch: a later retry should issue a new request instead of replaying a failure.
  initPromise.catch(function (err) {
    global.JOGOS_SDK_INIT_FAILED = true;
    boot.error = '' + err;
    console.warn('[Jogos] init failed, the game keeps loading without the SDK:', err);
  });

  // loadingStart is reported immediately after init resolves, from the page — not from game code.
  var loadingStartPromise = initPromise
    .then(function () {
      if (!global.JOGOS_SDK || !global.JOGOS_SDK.game) {
        return null;
      }
      if (global.JOGOS_SDK_LOADING_STARTED) {
        return null;
      }
      global.JOGOS_SDK_LOADING_STARTED = true;
      boot.loadingStartedAt = now();
      return global.JOGOS_SDK.game.loadingStart();
    })
    .catch(function (err) {
      console.warn('[Jogos] loadingStart failed:', err);
      return null;
    });

  global.JOGOS_SDK_LOADING_START_PROMISE = loadingStartPromise;

  // The game/engine wrapper consumes this instead of loading or initializing the SDK itself.
  var bootPromise = initPromise.then(function (info) {
    return loadingStartPromise.then(function () {
      return info;
    });
  });
  global.JOGOS_SDK_BOOT_PROMISE = bootPromise;

  bootPromise.catch(function (err) {
    boot.error = boot.error || '' + err;
  });
})(typeof window !== 'undefined' ? window : globalThis);
