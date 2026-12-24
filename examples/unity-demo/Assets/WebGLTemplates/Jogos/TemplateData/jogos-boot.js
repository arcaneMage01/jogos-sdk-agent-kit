/*!
 * Jogos page boot for Unity WebGL (page-first).
 * This is the Unity variant (calls init('Unity')); H5 / three.js / Cocos use shared/jogos-boot.js.
 *
 * Why this file exists:
 *   Unity does not run any C# code until the engine has downloaded the wasm/data bundle,
 *   compiled it and booted the first scene. Triggering the jogos-sdk-v1.js download from C#
 *   (JogosSDK.Init) therefore starts the SDK request at the very end of the loading funnel:
 *   the player waits for Unity first and for the SDK afterwards.
 *
 * This script runs before the Unity loader and moves everything it can to the page:
 *   1. decides whether Jogos is enabled (window switch / URL switch / host);
 *   2. starts the jogos-sdk-v1.js download in the same tick, in parallel with wasm/data;
 *   3. waits for DOMContentLoaded and then calls init('Unity') (init is a postMessage handshake,
 *      it does not wait for the game), immediately followed by game.loadingStart();
 *   4. never blocks the game: every failure resolves into a warning and the C# side gets
 *      JSLibCallback_InitError, so the game still starts without ads.
 *
 * loadingEnd is intentionally NOT reported here: only the game knows when it is playable.
 *
 * Copy this file anywhere served with index.html and reference it from the integrator's own
 * template, as the FIRST script in <head> (a pending stylesheet delays script execution).
 * Assets/WebGLTemplates/Jogos/ is only a reference example, not a required template.
 *
 * Switch usage:
 *   window.JOGOS_ENABLED = false;   // set before this script (same page)
 *   window.JOGOS_SDK_URL = '...';   // override the SDK script URL (private CDN, offline copy)
 *   ?jogos=0                        // force disable
 *   ?jogos=1                        // force enable on a non-Jogos host
 *   ?platform=crazygames            // any value other than "jogos" disables
 *   ?jogos_debug=1                  // print the funnel timestamps below
 *
 * Funnel diagnostics: window.JOGOS_BOOT = { sdkUrl, startedAt, sdkLoadedAt, initResolvedAt,
 * loadingStartedAt, error }. They are only written to the console with ?jogos_debug=1.
 */
(function () {
  'use strict';

  var SDK_CDN = 'https://sdk.jogosfans.com/jogos-sdk-v1.js';
  // Bounds taken from the production web-hook integrations: a request that hangs (no error event)
  // and a handshake the embedded host never answers must both end in a failure the game can handle.
  var SCRIPT_TIMEOUT = 10000;
  var INIT_TIMEOUT = 12000;

  function now() {
    return window.performance && performance.now ? performance.now() : Date.now();
  }

  var debug = /(?:^|[?&])jogos_debug=1(?:&|$)/.test(window.location.search || '');
  var boot = {
    sdkUrl: null,
    startedAt: now(),
    sdkLoadedAt: 0,
    initResolvedAt: 0,
    loadingStartedAt: 0,
    error: null
  };
  window.JOGOS_BOOT = boot;

  function log(message) {
    if (debug) {
      console.log('[Jogos] ' + message);
    }
  }

  function queryValue(name) {
    var match = new RegExp('[?&]' + name + '=([^&]*)').exec(window.location.search || '');
    return match ? decodeURIComponent(match[1]) : null;
  }

  function isLocalHost() {
    return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
  }

  function isJogosHost() {
    // hostname, not host: a port suffix would break the match.
    return /(^|\.)jogos[a-z0-9]*\.com$/.test((window.location.hostname || '').toLowerCase());
  }

  function resolveEnabled() {
    // An explicit page-level switch always wins.
    if (typeof window.JOGOS_ENABLED === 'boolean') {
      return window.JOGOS_ENABLED;
    }

    var platform = queryValue('platform');
    if (platform) {
      return platform.toLowerCase() === 'jogos';
    }

    var jogosParam = queryValue('jogos');
    if (jogosParam !== null) {
      return jogosParam !== '0';
    }

    // Host-based default: Jogos domains and local development use the SDK,
    // other platforms stay disabled unless they opt in with ?jogos=1.
    return isJogosHost() || isLocalHost();
  }

  function sdkUrl() {
    if (typeof window.JOGOS_SDK_URL === 'string' && window.JOGOS_SDK_URL) {
      return window.JOGOS_SDK_URL;
    }

    if (isJogosHost()) {
      var hostname = window.location.hostname.toLowerCase();
      var match = hostname.match(/(^|\.)jogos[a-z0-9]*\.com$/);
      var root = match[0].charAt(0) === '.' ? match[0] : '.' + match[0];
      return window.location.protocol + '//www' + root + '/sdk/jogos-sdk-v1.js';
    }

    return SDK_CDN;
  }

  /**
   * Starts the SDK download immediately and caches the promise on window.JOGOS_SDK_LOADER.
   * The jslib reuses that promise, so the C# JogosSDK.Init never starts a second request.
   * A rejected promise is never cached: the C# side retries after an init error.
   */
  function loadSdk() {
    if (window.JOGOS_SDK) {
      boot.sdkLoadedAt = now();
      return Promise.resolve(window.JOGOS_SDK);
    }

    if (window.JOGOS_SDK_LOADER) {
      return window.JOGOS_SDK_LOADER;
    }

    var primary = sdkUrl();
    boot.sdkUrl = primary;
    // One retry on the public CDN covers a broken private path without delaying the happy path.
    var urls = primary === SDK_CDN ? [primary] : [primary, SDK_CDN];

    var loader = new Promise(function (resolve, reject) {
      var index = 0;

      function attempt() {
        var url = urls[index++];
        var script = document.createElement('script');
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
          if (window.JOGOS_SDK) {
            boot.sdkLoadedAt = now();
            log('jogos-sdk-v1.js ready from ' + url);
            resolve(window.JOGOS_SDK);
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

        document.head.appendChild(script);
      }

      attempt();
    });

    var cached = loader.then(function (sdk) {
      boot.sdkLoadedAt = boot.sdkLoadedAt || now();
      return sdk;
    }).catch(function (err) {
      window.JOGOS_SDK_LOADER = null;
      boot.error = '' + err;
      throw err;
    });

    window.JOGOS_SDK_LOADER = cached;
    return cached;
  }

  /**
   * The platform handshake only resolves: when the page is embedded but the host never answers
   * `@sdk/init`, the promise stays pending forever. Cap it so the C# side always gets an answer
   * and can start the game without ads.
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
        },
      );
    });
  }

  /**
   * init() is triggered on DOMContentLoaded: the page is parsed (the SDK gets a document body for
   * its overlay nodes) and the SDK download has already been running since the <head> script.
   * The engine (wasm/data) keeps loading in parallel.
   */
  function whenDocumentReady() {
    if (document.readyState !== 'loading') {
      return Promise.resolve();
    }
    return new Promise(function (resolve) {
      document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });
  }

  window.JOGOS_ENABLED = resolveEnabled();
  if (!window.JOGOS_ENABLED) {
    log('disabled on this page (window.JOGOS_ENABLED / ?jogos=0 / ?platform=)');
    return;
  }

  // The download starts here, in the first script executed by the page, instead of inside
  // JogosSDK.Init after the Unity boot. init is a platform handshake, so it also runs before
  // the engine is ready and costs the player nothing on the critical path.
  var initPromise = withTimeout(
    loadSdk()
      .then(function (sdk) {
        // Wait for DOMContentLoaded so init() starts as soon as the page is ready, in parallel
        // with Unity's wasm/data download; keep the resolved sdk in the chain.
        return whenDocumentReady().then(function () {
          boot.initStartedAt = now();
          return sdk.init('Unity');
        });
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
    'JOGOS_SDK.init timeout after ' + INIT_TIMEOUT + 'ms',
  );

  window.JOGOS_SDK_INIT_PROMISE = initPromise;

  // Keep a handled branch: the C# side retries when the page-side init failed instead of
  // reusing a rejected promise. Never rethrow here - an SDK failure must not break the page.
  initPromise.catch(function (err) {
    window.JOGOS_SDK_INIT_FAILED = true;
    boot.error = '' + err;
    console.warn('[Jogos] init failed, the game keeps loading without the SDK:', err);
  });

  // loadingStart now covers Unity's wasm/data download, wasm compile and engine boot.
  window.JOGOS_SDK_LOADING_START_PROMISE = initPromise
    .then(function () {
      if (!window.JOGOS_SDK || !window.JOGOS_SDK.game) {
        return null;
      }
      // A late loadingEnd may have won the race; never report loadingStart twice.
      if (window.JOGOS_SDK_LOADING_STARTED) {
        return null;
      }
      window.JOGOS_SDK_LOADING_STARTED = true;
      boot.loadingStartedAt = now();
      return window.JOGOS_SDK.game.loadingStart();
    })
    .catch(function (err) {
      console.warn('[Jogos] loadingStart failed:', err);
    });
})();
