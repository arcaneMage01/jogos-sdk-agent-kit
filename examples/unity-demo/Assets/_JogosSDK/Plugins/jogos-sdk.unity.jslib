// NOTE: Unity 2021 IL2CPP emits only mergeInto properties that match C# DllImport names
// (_JogosSDK_*). All helpers therefore live in a lazy window.__jogosHelpers initializer
// inlined into _JogosSDK_IsEnabled / _JogosSDK_Init; do not move them to file top level.
mergeInto(LibraryManager.library, {
  /**
   * Loads the game script.
   *
   * @returns {Promise<Object>}
   */
  JogosSDK_load: function () {
    if (!window.__jogosHelpers.isEnabled()) {
      return Promise.resolve(window.__jogosHelpers.disabledSdk());
    }

    return window.__jogosHelpers.loadSdk();
  },

  /**
   * Waits for an async result.
   *
   * @param {string} type Message type
   * @param {Promise} promise Async object
   */
  JogosSDK_wait: function (type, promise) {
    promise
      .then(function (result) {
        window.__jogosHelpers.sendToUnity(type, result);
      })
      .catch(function (err) {
        window.__jogosHelpers.sendToUnity(type + 'Error', '' + err);
      });
  },

  /**
   * Initializes JogosSDK.
   *
   * @callback {(info: SystemInfo) => void} JSLibCallback_Init Success callback
   * @callback {(message: string) => void} JSLibCallback_InitError Error callback
   *
   * interface SystemInfo {
   * // Game Id
   * gameId: number;
   * // Device type
   * deviceType: 'pc' | 'tablet' | 'mobile';
   * // Current language
   * language: string;
   * // Operating system (including version, space separated)
   * os: string;
   * // Browser (including version, space separated)
   * browser: string;
   * // Whether group chat is supported
   * hasGameGroup: boolean;
   * // Server timestamp
   * serverTime: number;
   * // Banner ad refresh interval
   * bannerIntervalTime: number;
   * // Minimum interval between midgame ads
   * midgameIntervalTime: number;
   * // Invite arguments
   * inviteArgs?: { [key: string]: any };
   * // Buyout game price
   * gamePrice: Number;
   * }
   */
  JogosSDK_Init: function () {
    if (!window.__jogosHelpers) {
      window.__jogosHelpers = (function () {
        function isEnabled() {
          if (typeof window.JOGOS_ENABLED === 'boolean') {
            return window.JOGOS_ENABLED;
          }
          try {
            var search = window.location.search || '';
            if (/(?:^|[?&])jogos=1(?:&|$)/.test(search)) {
              return true;
            }
            if (/(?:^|[?&])jogos=0(?:&|$)/.test(search)) {
              return false;
            }
            var platform = /[?&]platform=([^&]*)/.exec(search);
            if (platform) {
              return decodeURIComponent(platform[1]).toLowerCase() === 'jogos';
            }
          } catch (e) {
          }
          return true;
        }
        function disabledSdk() {
          var ok = function () {
            return Promise.resolve();
          };
          return {
            init: function () {
              return Promise.resolve({});
            },
            game: {
              loadingStart: ok,
              loadingEnd: ok,
              pause: ok,
              continuePlay: ok,
              happytime: ok,
              synchronizeToCloud: ok,
              commitRankingData: ok,
              openRankingDialog: ok,
              commitAchievementsData: ok,
              openAchievementsDialog: ok,
              exchangePrizes: function () {
                return Promise.resolve('');
              },
              share: ok,
              isMyFriends: function (userIds) {
                var map = {};
                (userIds || []).forEach(function (id) {
                  map[id] = false;
                });
                return Promise.resolve(map);
              },
              sendFriendRequest: function () {
                return Promise.resolve(false);
              },
              openChatDialog: function () {
                return Promise.resolve(false);
              },
              openInviteDialog: ok
            },
            ad: {
              requestAd: function (type, callbacks) {
                if (callbacks && callbacks.onerror) {
                  callbacks.onerror('Jogos SDK is disabled on this platform');
                }
              },
              getRewardAdCount: function () {
                return Promise.resolve(0);
              },
              hasAdblock: function () {
                return Promise.resolve(false);
              }
            },
            banner: {
              requestBanner: ok,
              clearBanner: ok,
              clearAllBanners: ok
            },
            user: {
              getUser: function () {
                return Promise.resolve({});
              },
              getUserToken: function () {
                return Promise.resolve('');
              },
              getPublicKey: function () {
                return Promise.resolve('');
              }
            },
            payment: {
              buyOut: function () {
                return Promise.resolve('');
              },
              buyGoods: function () {
                return Promise.resolve('');
              },
              getOrderDetail: function () {
                return Promise.resolve({});
              },
              getOrderList: function () {
                return Promise.resolve([]);
              },
              deliverGoods: ok,
              subscribeOrderPaid: ok
            },
            gameItem: {
              openBuyGameItemsDialog: function () {
                return Promise.resolve([]);
              },
              getUserGameItems: function () {
                return Promise.resolve([]);
              },
              addGameItem: function () {
                return Promise.resolve([]);
              },
              subtractGameItem: function () {
                return Promise.resolve([]);
              },
              subscribeGameItemChange: ok
            }
          };
        }
        /** SDK script used when the page is not served from a Jogos domain. */
        var SDK_CDN = 'https://sdk.jogosfans.com/jogos-sdk-v1.js';
        var SCRIPT_TIMEOUT_MS = 10000;
        var INIT_TIMEOUT_MS = 12000;
        function sdkUrl() {
          if (typeof window.JOGOS_SDK_URL === 'string' && window.JOGOS_SDK_URL) {
            return window.JOGOS_SDK_URL;
          }
          var hostname = (window.location.hostname || '').toLowerCase();
          var match = hostname.match(/(^|\.)jogos[a-z0-9]*\.com$/);
          if (match) {
            var root = match[0].charAt(0) === '.' ? match[0] : '.' + match[0];
            return window.location.protocol + '//www' + root + '/sdk/jogos-sdk-v1.js';
          }
          return SDK_CDN;
        }
        function sendToUnity(type, payload) {
          if (typeof SendMessage !== 'function') {
            console.warn('[JogosSDK] Unity runtime is not ready, dropped callback "' + type + '"');
            return;
          }
          try {
            if (payload === undefined || payload === null) {
              SendMessage('JogosSDKSingleton', type);
            } else {
              SendMessage(
                'JogosSDKSingleton',
                type,
                typeof payload === 'object' ? JSON.stringify(payload) : '' + payload,
              );
            }
          } catch (err) {
            console.warn('[JogosSDK] SendMessage failed for "' + type + '":', err);
          }
        }
        function loadSdk() {
          if (window.JOGOS_SDK) {
            return Promise.resolve(window.JOGOS_SDK);
          }
          if (window.JOGOS_SDK_LOADER) {
            return window.JOGOS_SDK_LOADER;
          }
          var primary = sdkUrl();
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
                next('jogos-sdk-v1.js timeout after ' + SCRIPT_TIMEOUT_MS + 'ms: ' + url);
              }, SCRIPT_TIMEOUT_MS);
              function next(reason) {
                clearTimeout(timer);
                if (index < urls.length) {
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
                next('Failed to load "jogos-sdk-v1.js". Please check your internet connection.');
              };
              document.head.appendChild(script);
            }
            attempt();
          });
          var cached = loader.catch(function (err) {
            window.JOGOS_SDK_LOADER = null;
            throw err;
          });
          window.JOGOS_SDK_LOADER = cached;
          return cached;
        }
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
        function initSdkForUnity(sdk) {
          if (typeof Module !== 'undefined' && typeof FS !== 'undefined' && typeof IDBFS !== 'undefined') {
            return sdk.init('Unity', Module, FS, IDBFS);
          }
          return sdk.init('Unity');
        }
        return {
          isEnabled: isEnabled,
          disabledSdk: disabledSdk,
          sdkUrl: sdkUrl,
          sendToUnity: sendToUnity,
          loadSdk: loadSdk,
          withTimeout: withTimeout,
          initSdkForUnity: initSdkForUnity,
          SDK_CDN: SDK_CDN,
          SCRIPT_TIMEOUT_MS: SCRIPT_TIMEOUT_MS,
          INIT_TIMEOUT_MS: INIT_TIMEOUT_MS,
        };
      })();
    }

    // to avoid warnings about Unity stringify beeing obsolete
    if (typeof UTF8ToString !== 'undefined') {
      window.unityStringify = UTF8ToString;
    } else {
      window.unityStringify = Pointer_stringify;
    }

    if (!window.__jogosHelpers.isEnabled()) {
      // Keep the C# lifecycle alive on other platforms without touching the real SDK.
      window.JOGOS_SDK_INIT_PROMISE = Promise.resolve({});
      _JogosSDK_wait('JSLibCallback_Init', window.JOGOS_SDK_INIT_PROMISE);
      return;
    }

    // The page boot script already downloaded the SDK and started init before Unity booted
    // (window.JOGOS_SDK_INIT_PROMISE), so this normally resolves in the first frame instead of
    // starting a download here. A failed page-side init is retried rather than reusing a
    // rejected promise, and the rejection is reported to C# through JSLibCallback_InitError.
    if (!window.JOGOS_SDK_INIT_PROMISE || window.JOGOS_SDK_INIT_FAILED) {
      window.JOGOS_SDK_INIT_FAILED = false;
      window.JOGOS_SDK_INIT_PROMISE = window.__jogosHelpers.withTimeout(
        _JogosSDK_load()
          .then(initSdkForUnity)
          .then(function (info) {
            if (!info) {
              throw new Error('JOGOS_SDK.init resolved without system info (open the game through the Jogos platform)');
            }
            return info;
          }),
        window.__jogosHelpers.INIT_TIMEOUT_MS,
        'JOGOS_SDK.init timeout after ' + window.__jogosHelpers.INIT_TIMEOUT_MS + 'ms',
      ).catch(function (err) {
        // Let a later Init call retry instead of replaying the cached failure.
        window.JOGOS_SDK_INIT_FAILED = true;
        window.JOGOS_SDK_INIT_PROMISE = null;
        throw err;
      });
    }

    // Let LoadingStart / LoadingEnd wait for init to finish (otherwise they throw 460)
    _JogosSDK_wait('JSLibCallback_Init', window.JOGOS_SDK_INIT_PROMISE);
  },

  /**
   * Whether the SDK is enabled on this page. Used by C# to skip the
   * focus-loss pause logic on non-Jogos platforms.
   *
   * @returns {number} 1 when enabled, 0 when disabled
   */
  JogosSDK_IsEnabled: function () {
    if (!window.__jogosHelpers) {
      window.__jogosHelpers = (function () {
        function isEnabled() {
          if (typeof window.JOGOS_ENABLED === 'boolean') {
            return window.JOGOS_ENABLED;
          }
          try {
            var search = window.location.search || '';
            if (/(?:^|[?&])jogos=1(?:&|$)/.test(search)) {
              return true;
            }
            if (/(?:^|[?&])jogos=0(?:&|$)/.test(search)) {
              return false;
            }
            var platform = /[?&]platform=([^&]*)/.exec(search);
            if (platform) {
              return decodeURIComponent(platform[1]).toLowerCase() === 'jogos';
            }
          } catch (e) {
          }
          return true;
        }
        function disabledSdk() {
          var ok = function () {
            return Promise.resolve();
          };
          return {
            init: function () {
              return Promise.resolve({});
            },
            game: {
              loadingStart: ok,
              loadingEnd: ok,
              pause: ok,
              continuePlay: ok,
              happytime: ok,
              synchronizeToCloud: ok,
              commitRankingData: ok,
              openRankingDialog: ok,
              commitAchievementsData: ok,
              openAchievementsDialog: ok,
              exchangePrizes: function () {
                return Promise.resolve('');
              },
              share: ok,
              isMyFriends: function (userIds) {
                var map = {};
                (userIds || []).forEach(function (id) {
                  map[id] = false;
                });
                return Promise.resolve(map);
              },
              sendFriendRequest: function () {
                return Promise.resolve(false);
              },
              openChatDialog: function () {
                return Promise.resolve(false);
              },
              openInviteDialog: ok
            },
            ad: {
              requestAd: function (type, callbacks) {
                if (callbacks && callbacks.onerror) {
                  callbacks.onerror('Jogos SDK is disabled on this platform');
                }
              },
              getRewardAdCount: function () {
                return Promise.resolve(0);
              },
              hasAdblock: function () {
                return Promise.resolve(false);
              }
            },
            banner: {
              requestBanner: ok,
              clearBanner: ok,
              clearAllBanners: ok
            },
            user: {
              getUser: function () {
                return Promise.resolve({});
              },
              getUserToken: function () {
                return Promise.resolve('');
              },
              getPublicKey: function () {
                return Promise.resolve('');
              }
            },
            payment: {
              buyOut: function () {
                return Promise.resolve('');
              },
              buyGoods: function () {
                return Promise.resolve('');
              },
              getOrderDetail: function () {
                return Promise.resolve({});
              },
              getOrderList: function () {
                return Promise.resolve([]);
              },
              deliverGoods: ok,
              subscribeOrderPaid: ok
            },
            gameItem: {
              openBuyGameItemsDialog: function () {
                return Promise.resolve([]);
              },
              getUserGameItems: function () {
                return Promise.resolve([]);
              },
              addGameItem: function () {
                return Promise.resolve([]);
              },
              subtractGameItem: function () {
                return Promise.resolve([]);
              },
              subscribeGameItemChange: ok
            }
          };
        }
        /** SDK script used when the page is not served from a Jogos domain. */
        var SDK_CDN = 'https://sdk.jogosfans.com/jogos-sdk-v1.js';
        var SCRIPT_TIMEOUT_MS = 10000;
        var INIT_TIMEOUT_MS = 12000;
        function sdkUrl() {
          if (typeof window.JOGOS_SDK_URL === 'string' && window.JOGOS_SDK_URL) {
            return window.JOGOS_SDK_URL;
          }
          var hostname = (window.location.hostname || '').toLowerCase();
          var match = hostname.match(/(^|\.)jogos[a-z0-9]*\.com$/);
          if (match) {
            var root = match[0].charAt(0) === '.' ? match[0] : '.' + match[0];
            return window.location.protocol + '//www' + root + '/sdk/jogos-sdk-v1.js';
          }
          return SDK_CDN;
        }
        function sendToUnity(type, payload) {
          if (typeof SendMessage !== 'function') {
            console.warn('[JogosSDK] Unity runtime is not ready, dropped callback "' + type + '"');
            return;
          }
          try {
            if (payload === undefined || payload === null) {
              SendMessage('JogosSDKSingleton', type);
            } else {
              SendMessage(
                'JogosSDKSingleton',
                type,
                typeof payload === 'object' ? JSON.stringify(payload) : '' + payload,
              );
            }
          } catch (err) {
            console.warn('[JogosSDK] SendMessage failed for "' + type + '":', err);
          }
        }
        function loadSdk() {
          if (window.JOGOS_SDK) {
            return Promise.resolve(window.JOGOS_SDK);
          }
          if (window.JOGOS_SDK_LOADER) {
            return window.JOGOS_SDK_LOADER;
          }
          var primary = sdkUrl();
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
                next('jogos-sdk-v1.js timeout after ' + SCRIPT_TIMEOUT_MS + 'ms: ' + url);
              }, SCRIPT_TIMEOUT_MS);
              function next(reason) {
                clearTimeout(timer);
                if (index < urls.length) {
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
                next('Failed to load "jogos-sdk-v1.js". Please check your internet connection.');
              };
              document.head.appendChild(script);
            }
            attempt();
          });
          var cached = loader.catch(function (err) {
            window.JOGOS_SDK_LOADER = null;
            throw err;
          });
          window.JOGOS_SDK_LOADER = cached;
          return cached;
        }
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
        function initSdkForUnity(sdk) {
          if (typeof Module !== 'undefined' && typeof FS !== 'undefined' && typeof IDBFS !== 'undefined') {
            return sdk.init('Unity', Module, FS, IDBFS);
          }
          return sdk.init('Unity');
        }
        return {
          isEnabled: isEnabled,
          disabledSdk: disabledSdk,
          sdkUrl: sdkUrl,
          sendToUnity: sendToUnity,
          loadSdk: loadSdk,
          withTimeout: withTimeout,
          initSdkForUnity: initSdkForUnity,
          SDK_CDN: SDK_CDN,
          SCRIPT_TIMEOUT_MS: SCRIPT_TIMEOUT_MS,
          INIT_TIMEOUT_MS: INIT_TIMEOUT_MS,
        };
      })();
    }

    return window.__jogosHelpers.isEnabled() ? 1 : 0;
  },

  /**
   * Tell the platform the game started loading.
   * Must be called after JogosSDK_Init; it waits for init internally.
   */
  JogosSDK_LoadingStart: function () {
    if (!window.__jogosHelpers.isEnabled()) {
      return;
    }
    if (!window.JOGOS_SDK_INIT_PROMISE) {
      console.warn('[JogosSDK] loadingStart ignored: the SDK is not initialized (see JSLibCallback_InitError).');
      return;
    }
    // The page boot script already reported loadingStart before Unity booted.
    if (window.JOGOS_SDK_LOADING_STARTED) {
      return;
    }

    window.JOGOS_SDK_LOADING_STARTED = true;
    window.JOGOS_SDK_LOADING_START_PROMISE = window.JOGOS_SDK_INIT_PROMISE
      .then(function () {
        if (!window.JOGOS_SDK || !window.JOGOS_SDK.game) {
          return;
        }
        return window.JOGOS_SDK.game.loadingStart();
      })
      .catch(function (err) {
        console.warn('[JogosSDK] loadingStart failed:', err);
      });
  },

  /**
   * Tell the platform loading finished and the player can act.
   * Call it once the game is playable; Start of the first playable scene is fine.
   */
  JogosSDK_LoadingEnd: function () {
    if (!window.__jogosHelpers.isEnabled()) {
      return;
    }
    if (!window.JOGOS_SDK_INIT_PROMISE) {
      console.warn('[JogosSDK] loadingEnd ignored: the SDK is not initialized (see JSLibCallback_InitError).');
      return;
    }
    // A helper component and manual game code may both report it; send it once.
    if (window.JOGOS_SDK_LOADING_ENDED) {
      return;
    }
    window.JOGOS_SDK_LOADING_ENDED = true;

    // Keep the order init -> loadingStart -> loadingEnd even when the game
    // reports loadingEnd without calling LoadingStart itself.
    var ready = window.JOGOS_SDK_LOADING_START_PROMISE;
    if (!ready) {
      window.JOGOS_SDK_LOADING_STARTED = true;
      ready = window.JOGOS_SDK_INIT_PROMISE.then(function () {
        if (!window.JOGOS_SDK || !window.JOGOS_SDK.game) {
          return;
        }
        return window.JOGOS_SDK.game.loadingStart();
      });
      window.JOGOS_SDK_LOADING_START_PROMISE = ready;
    }

    ready
      .then(function () {
        if (!window.JOGOS_SDK || !window.JOGOS_SDK.game) {
          return;
        }
        return window.JOGOS_SDK.game.loadingEnd();
      })
      .catch(function (err) {
        console.warn('[JogosSDK] loadingEnd failed:', err);
      });
  },

  /**
   * Gets user info.
   *
   * @callback {(userInfo: UserInfo) => void} JSLibCallback_GetUser Success callback
   * @callback {(message: string) => void} JSLibCallback_GetUserError Error callback
   *
   * // User info
   * interface UserInfo {
   *   // User Id
   *   userId: string;
   *   // Username
   *   username: string;
   *   // Avatar URL
   *   profilePictureUrl: string;
   *   // Game Id
   *   gameId: number;
   * }
   */
  JogosSDK_GetUser: function () {
    _JogosSDK_wait(
      'JSLibCallback_GetUser',
      _JogosSDK_load().then(function (sdk) {
        return sdk.user.getUser();
      }),
    );
  },

  /**
   * Gets the public key.
   *
   * @callback {() => string} JSLibCallback_GetPublicKey Success callback
   * @callback {(message: string) => void} JSLibCallback_GetPublicKeyError Error callback
   */
  JogosSDK_getPublicKey: function () {
    _JogosSDK_wait(
      'JSLibCallback_GetPublicKey',
      _JogosSDK_load().then(function (sdk) {
        return sdk.user.getPublicKey();
      }),
    );
  },

  /**
   * Gets the user token.
   *
   * @callback {(token: string) => void} JSLibCallback_GetUserToken Success callback
   * @callback {(message: string) => void} JSLibCallback_GetUserTokenError Error callback
   */
  JogosSDK_GetUserToken: function () {
    _JogosSDK_wait(
      'JSLibCallback_GetUserToken',
      _JogosSDK_load().then(function (sdk) {
        return sdk.user.getUserToken();
      }),
    );
  },

  /**
   * Pauses the game (call when the game is paused).
   *
   * @callback {() => void} JSLibCallback_GamePause Success callback
   * @callback {(message: string) => void} JSLibCallback_GamePauseError Error callback
   */
  JogosSDK_GamePause: function () {
    _JogosSDK_wait(
      'JSLibCallback_GamePause',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.pause();
      }),
    );
  },

  /**
   * Continues the game (call when the player clears the game).
   *
   * @callback {() => void} JSLibCallback_GameContinue Success callback
   * @callback {(message: string) => void} JSLibCallback_GameContinueError Error callback
   */
  JogosSDK_GameContinue: function () {
    _JogosSDK_wait(
      'JSLibCallback_GameContinue',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.continuePlay();
      }),
    );
  },

  /**
   * Happy time (call when the player clears the game).
   *
   * @callback {() => void} JSLibCallback_HappyTime Success callback
   * @callback {(message: string) => void} JSLibCallback_HappyTimeError Error callback
   */
  JogosSDK_HappyTime: function () {
    _JogosSDK_wait(
      'JSLibCallback_HappyTime',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.happytime();
      }),
    );
  },

  /**
   * Synchronizes cached (progress) data to the cloud.
   *
   * @callback {() => void} JSLibCallback_SynchronizeToCloud Success callback
   * @callback {(message: string) => void} JSLibCallback_SynchronizeToCloudError Error callback
   */
  JogosSDK_SynchronizeToCloud: function () {
    _JogosSDK_wait(
      'JSLibCallback_SynchronizeToCloud',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.synchronizeToCloud();
      }),
    );
  },

  /**
   * Checks whether the given players are my friends.
   *
   * @param {number[]} userIds Set of player Ids
   *
   * @callback {(isMyFriends:IsMyFriends[]) => void} JSLibCallback_IsMyFriends Success callback
   * @callback {(message: string) => void} JSLibCallback_IsMyFriendsError Error callback
   *
   * // Success callback
   * interface IsMyFriends {
   *   // Player id
   *   userId: number;
   *   // Whether this player is my friend
   *   isMyFriend: boolean;
   * }
   */
  JogosSDK_IsMyFriends: function (userIds) {
    userIds = JSON.parse(unityStringify(userIds));

    _JogosSDK_wait(
      'JSLibCallback_IsMyFriends',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.isMyFriends(userIds);
      }),
    );
  },

  /**
   * Sends a friend request to the given player.
   *
   * @param {number} userId Id of the player to add as friend
   *
   * @callback {() => void} JSLibCallback_SendFriendRequest Success callback
   * @callback {(message: string) => void} JSLibCallback_SendFriendRequestError Error callback
   */
  JogosSDK_SendFriendRequest: function (userId) {
    _JogosSDK_wait(
      'JSLibCallback_SendFriendRequest',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.sendFriendRequest(userId);
      }),
    );
  },

  /**
   * Opens the chat dialog.
   *
   * @param {number} userId Id of the player to chat with
   *
   * @callback {() => void} JSLibCallback_OpenChatDialog Success callback
   * @callback {(message: string) => void} JSLibCallback_OpenChatDialogError Error callback
   */
  JogosSDK_OpenChatDialog: function (userId) {
    _JogosSDK_wait(
      'JSLibCallback_OpenChatDialog',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.openChatDialog(userId);
      }),
    );
  },

  /**
   * Opens the invite dialog.
   *
   * @param {{ [key: string]: any }} inviteArgs Invite arguments (passed to invited players on init when they join the game)
   *
   * @callback {() => void} JSLibCallback_OpenInviteDialog Success callback
   * @callback {(message: string) => void} JSLibCallback_OpenInviteDialogError Error callback
   */
  JogosSDK_OpenInviteDialog: function (inviteArgs) {
    inviteArgs = JSON.parse(unityStringify(inviteArgs));

    _JogosSDK_wait(
      'JSLibCallback_OpenInviteDialog',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.openInviteDialog(inviteArgs);
      }),
    );
  },

  /**
   * Commits achievement data.
   *
   * @param {string} name Achievement name
   * @param {number} progress Completion progress
   * @param {boolean} hidden Hidden flag
   *
   * @callback {() => void} JSLibCallback_CommitAchievementsData Success callback
   * @callback {(message: string) => void} JSLibCallback_CommitAchievementsDataError Error callback
   */
  JogosSDK_CommitAchievementsData: function (name, progress, hidden) {
    name = unityStringify(name);

    _JogosSDK_wait(
      'JSLibCallback_CommitAchievementsData',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.commitAchievementsData(name, progress, hidden);
      }),
    );
  },

  /**
   * Opens the achievements dialog.
   *
   * @callback {() => void} JSLibCallback_OpenAchievementsDialog Success callback
   * @callback {(message: string) => void} JSLibCallback_OpenAchievementsDialogError Error callback
   */
  JogosSDK_OpenAchievementsDialog: function () {
    _JogosSDK_wait(
      'JSLibCallback_OpenAchievementsDialog',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.openAchievementsDialog();
      }),
    );
  },

  /**
   * Commits ranking data.
   *
   * @param {string} rankingName Ranking name
   * @param {Object} data Ranking data (key-value pairs; values must be a number, string, or date following the format configured in the developer center)
   *
   * @callback {() => void} JSLibCallback_CommitRankingData Success callback
   * @callback {(message: string) => void} JSLibCallback_CommitRankingDataError Error callback
   */
  JogosSDK_CommitRankingData: function (rankingName, data) {
    rankingName = unityStringify(rankingName);
    data = JSON.parse(unityStringify(data));

    _JogosSDK_wait(
      'JSLibCallback_CommitRankingData',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.commitRankingData(rankingName, data);
      }),
    );
  },

  /**
   * Opens the ranking dialog.
   *
   * @param {string} rankingName Ranking name
   *
   * @callback {() => void} JSLibCallback_OpenRankingDialog Success callback
   * @callback {(message: string) => void} JSLibCallback_OpenRankingDialogError Error callback
   */
  JogosSDK_OpenRankingDialog: function (rankingName) {
    rankingName = unityStringify(rankingName);

    _JogosSDK_wait(
      'JSLibCallback_OpenRankingDialog',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.openRankingDialog(rankingName);
      }),
    );
  },

  /**
   * Redeems prizes.
   *
   * @param {string} cdkey Redeem code
   *
   * @callback {(cdkey: string) => void} JSLibCallback_ExchangePrizes Success callback
   * @callback {(message: string) => void} JSLibCallback_ExchangePrizesError Error callback
   */
  JogosSDK_ExchangePrizes: function (cdkey) {
    cdkey = unityStringify(cdkey);

    _JogosSDK_wait(
      'JSLibCallback_ExchangePrizes',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.exchangePrizes(cdkey);
      }),
    );
  },

  /**
   * Shares content.
   *
   * @param {GameShareArgs} data Game share arguments
   *
   * @callback {() => void} JSLibCallback_Share Success callback
   * @callback {(message: string) => void} JSLibCallback_ShareError Error callback
   *
   * interface GameShareArgs {
   *   userName: string;         // Player nickname
   *   userRoleId: string;       // In-game character ID
   *   serverId: string;         // Server ID of the character
   *   shareType: string;        // Share type (game/achievement/activity, etc.)
   *   gameName: string;         // Game name
   *   shareImage:string;        // Share image (e.g. game logo/screenshot)
   *   dynamicContent:string;    // Share content
   *   targetPlatform:string;    // Target social platform (Facebook/Twitter/wechat, etc.)
   * }
   */
  JogosSDK_Share: function (data) {
    data = JSON.parse(unityStringify(data));

    _JogosSDK_wait(
      'JSLibCallback_Share',
      _JogosSDK_load().then(function (sdk) {
        return sdk.game.share(data);
      }),
    );
  },

  /**
   * Requests a video ad.
   *
   * @param {'midgame' | 'rewarded'} type Ad type  midgame: midgame ad  rewarded: rewarded ad
   *
   * @callback {() => void} JSLibCallback_RequestAdStarted On play started
   * @callback {() => void} JSLibCallback_RequestAdFinished On play finished
   * @callback {(message: string) => void} JSLibCallback_RequestAdError Error callback
   */
  JogosSDK_RequestAd: function (type) {
    type = unityStringify(type);

    _JogosSDK_load().then(function (sdk) {
      sdk.ad.requestAd(type, {
        onstarted: function () {
          SendMessage('JogosSDKSingleton', 'JSLibCallback_RequestAdStarted', type);
        },
        onfinished: function () {
          SendMessage('JogosSDKSingleton', 'JSLibCallback_RequestAdFinished', type);
        },
        onerror: function (err) {
          SendMessage('JogosSDKSingleton', 'JSLibCallback_RequestAdError', err.code ? err.message : err);
        },
      });
    });
  },

  /**
   * Gets the remaining rewarded ad count.
   *
   * @callback {(count: number) => void} JSLibCallback_GetRewardAdCount Success callback
   * @callback {(message: string) => void} JSLibCallback_GetRewardAdCountError Error callback
   */
  JogosSDK_GetRewardAdCount: function () {
    _JogosSDK_wait(
      'JSLibCallback_GetRewardAdCount',
      _JogosSDK_load().then(function (sdk) {
        return sdk.ad.getRewardAdCount();
      }),
    );
  },

  /**
   * Checks whether the player has an ad blocker.
   *
   * @callback {(hasAdBlock: boolean) => void} JSLibCallback_HasAdblock Success callback
   * @callback {(message: string) => void} JSLibCallback_HasAdblockError Error callback
   */
  JogosSDK_HasAdblock: function () {
    // AdModule probes the ad blocker while JogosSDK.Init is still starting up, and the call is
    // only valid after init (otherwise the platform throws 460). Wait one macrotask so
    // JogosSDK_Init has been requested, then reuse its promise and never init on our own.
    var ready =
      window.JOGOS_SDK_INIT_PROMISE ||
      new Promise(function (resolve) {
        setTimeout(resolve, 0);
      }).then(function () {
        return window.JOGOS_SDK_INIT_PROMISE || null;
      });

    _JogosSDK_wait(
      'JSLibCallback_HasAdblock',
      ready.then(function (initPromise) {
        if (!initPromise || !window.JOGOS_SDK || !window.JOGOS_SDK.ad) {
          throw new Error('SDK is not initialized, skipped the ad blocker probe');
        }

        // The SDK method takes no argument; the old "id" reference threw a ReferenceError
        // on every WebGL start.
        return window.JOGOS_SDK.ad.hasAdblock();
      }),
    );
  },

  /**
   * Requests showing a banner.
   *
   * @param {string} id DOM node Id
   * @param {UnityLayout} layout Unity layout data
   *
   * @callback {(id: string) => void} JSLibCallback_RequestBanner Success callback
   * @callback {(message: string) => void} JSLibCallback_RequestBannerError Error callback
   * @callback {() => void} JSLibCallback_WindowResize Container resize callback (call JogosSDK_RequestBanner again here and set layout.update to true)
   *
   * interface UnitLayout {
   *   x: number;         // Banner x coordinate on screen
   *   y: number;         // Banner y coordinate on screen
   *   width: number;     // Banner width on screen
   *   height: number;    // Banner height on screen
   *   update?: boolean;  // Whether this is a position update caused by a window change
   * }
   */
  JogosSDK_RequestBanner: function (id, layout) {
    id = unityStringify(id);
    layout = JSON.parse(unityStringify(layout));

    window.JOGOS_UNITY_ONRESIZE ||
      (function () {
        var delay = 0;

        function update() {
          SendMessage('JogosSDKSingleton', 'JSLibCallback_WindowResize');
          delay = 0;
        }

        function throttle() {
          if (!delay) {
            delay = setTimeout(update, 500);
          }
        }

        window.addEventListener('resize', throttle);
        window.JOGOS_UNITY_ONRESIZE = true;
      })();

    _JogosSDK_wait(
      'JSLibCallback_RequestBanner',
      _JogosSDK_load().then(function (sdk) {
        return sdk.banner.requestBanner(id, layout).then(function () {
          return id;
        });
      }),
    );
  },

  /**
   * Clears the specified banner.
   *
   * @param {string} id DOM node Id
   *
   * @callback {(id: string) => void} JSLibCallback_ClearBanner Success callback
   * @callback {(message: string) => void} JSLibCallback_ClearBannerError Error callback
   */
  JogosSDK_ClearBanner: function (id) {
    id = unityStringify(id);

    _JogosSDK_wait(
      'JSLibCallback_ClearBanner',
      _JogosSDK_load().then(function (sdk) {
        return sdk.banner.clearBanner(id).then(function () {
          return id;
        });
      }),
    );
  },

  /**
   * Clears all banners.
   *
   * @callback {() => void} JSLibCallback_ClearAllBanners Success callback
   * @callback {(message: string) => void} JSLibCallback_ClearAllBannersError Error callback
   */
  JogosSDK_ClearAllBanners: function () {
    _JogosSDK_wait(
      'JSLibCallback_ClearAllBanners',
      _JogosSDK_load().then(function (sdk) {
        return sdk.banner.clearAllBanners();
      }),
    );
  },

  /**
   * Buys the game (buyout).
   *
   * @callback {(orderNo: string) => void} JSLibCallback_BuyOut Success callback
   * @callback {(message: string) => void} JSLibCallback_BuyOutError Error callback
   */
  JogosSDK_BuyOut: function () {
    _JogosSDK_wait(
      'JSLibCallback_BuyOut',
      _JogosSDK_load().then(function (sdk) {
        return sdk.payment.buyOut();
      }),
    );
  },

  /**
   * Buys goods.
   *
   * @param {string} goodsId Goods Id
   *
   * @callback {(result: { orderNo: string, goodsId: string }) => void} JSLibCallback_BuyGoods Success callback
   * @callback {(message: string) => void} JSLibCallback_BuyGoodsError Error callback
   */
  JogosSDK_BuyGoods: function (goodsId) {
    goodsId = unityStringify(goodsId);

    _JogosSDK_wait(
      'JSLibCallback_BuyGoods',
      _JogosSDK_load().then(function (sdk) {
        return sdk.payment.buyGoods(goodsId).then(function (orderNo) {
          return {
            orderNo: orderNo,
            goodsId: goodsId,
          };
        });
      }),
    );
  },

  /**
   * Gets order detail.
   *
   * @params {string} orderNo Order number
   *
   * @callback {(order: PaymentOrder) => void} JSLibCallback_GetOrderDetail Success callback
   * @callback {(message: string) => void} JSLibCallback_GetOrderDetailError Error callback
   *
   * // Payment order
   * interface PaymentOrder {
   *   // Game Id
   *   gameId: number;
   *   // Game name
   *   gameName: string;
   *   // User Id
   *   userId: number;
   *   // Order number
   *   orderNo: string;
   *   // Goods Id
   *   goodsId: string;
   *   // Goods name
   *   goodsName: string;
   *   // Currency
   *   currency: string;
   *   // Country
   *   country: string;
   *   // Discount
   *   discount: number;
   *   // Calor coin deduction
   *   calorcoin: number;
   *   // Paid amount
   *   paid: number;
   *   // Payment channel
   *   channel: string;
   *   // Payment type
   *   paymentType: string;
   *   // Payment number
   *   paymentNo: string;
   *   // Order status  pending: awaiting payment  fail: payment failed  cancel: canceled  expire: expired  success: payment succeeded  refunding: refunding  refunded: refunded  refund-fail: refund failed  delivered: delivered
   *   status: 'pending' | 'fail' | 'cancel' | 'expire' | 'success' | 'refunding' | 'refunded' | 'refund-fail' | 'delivered';
   *   // Order creation time
   *   createTime: String;
   *   // Refund number
   *   refundNo: String;
   *   // Refund description
   *   refundDescription: String;
   *   // Refund time
   *   refundTime: String;
   *   // Successful refund time
   *   refundedTime: String;
   * }
   */
  JogosSDK_GetOrderDetail: function (orderNo) {
    orderNo = unityStringify(orderNo);

    _JogosSDK_wait(
      'JSLibCallback_GetOrderDetail',
      _JogosSDK_load().then(function (sdk) {
        return sdk.payment.getOrderDetail(orderNo);
      }),
    );
  },

  /**
   * Gets the order list (see JogosSDK_GetOrderDetail for PaymentOrder).
   *
   * @params {'pending' | 'fail' | 'cancel' | 'expire' | 'success' | 'refunding' | 'refunded' | 'refund-fail' | 'delivered'} status Order status
   * @params {number} pageNo Page number
   * @params {number} pageSize Records per page
   *
   * @callback {(orders: PaymentOrder[]) => void} JSLibCallback_GetOrderList Success callback
   * @callback {(message: string) => void} JSLibCallback_GetOrderListError Error callback
   */
  JogosSDK_GetOrderList: function (status, pageNo, pageSize) {
    status = unityStringify(status);

    _JogosSDK_wait(
      'JSLibCallback_GetOrderList',
      _JogosSDK_load().then(function (sdk) {
        return sdk.payment.getOrderList(status, pageNo, pageSize);
      }),
    );
  },

  /**
   * Notifies the platform that the order has been delivered.
   *
   * @param orderNo Order number
   *
   * @callback {() => void} JSLibCallback_DeliverGoods Success callback
   * @callback {(message: string) => void} JSLibCallback_DeliverGoodsError Error callback
   */
  JogosSDK_DeliverGoods: function (orderNo) {
    orderNo = unityStringify(orderNo);

    _JogosSDK_wait(
      'JSLibCallback_DeliverGoods',
      _JogosSDK_load().then(function (sdk) {
        return sdk.payment.deliverGoods(orderNo);
      }),
    );
  },

  /**
   * Subscribes to order paid notifications (see JogosSDK_GetOrderDetail for PaymentOrder).
   *
   * @callback {(order: PaymentOrder) => void} JSLibCallback_SubscribeOrderPaid Success callback (see JogosSDK_GetOrderDetail for PaymentOrder)
   * @callback {(message: string) => void} JSLibCallback_SubscribeOrderPaidError Error callback
   */
  JogosSDK_SubscribeOrderPaid: function () {
    _JogosSDK_load().then(function (sdk) {
      sdk.payment.subscribeOrderPaid(function (order) {
        SendMessage('JogosSDKSingleton', 'JSLibCallback_SubscribeOrderPaid', JSON.stringify(order));
      });
    });
  },

  /**
   * Requests opening the buy game items dialog.
   *
   * @param {number} level Level or stage
   *
   * @callback {(items: GameItem[]) => void} JSLibCallback_OpenBuyGameItemsDialog Success callback
   * @callback {(message: string) => void} JSLibCallback_OpenBuyGameItemsDialogError Error callback
   *
   * // Game item
   * interface GameItem {
   *   // Item id
   *   id: string;
   *   // Owned amount
   *   amount: number;
   *   // Difference from the amount returned last time
   *   difference: number;
   * }
   */
  JogosSDK_OpenBuyGameItemsDialog: function (level) {
    _JogosSDK_wait(
      'JSLibCallback_OpenBuyGameItemsDialog',
      _JogosSDK_load().then(function (sdk) {
        return sdk.gameItem.openBuyGameItemsDialog(level);
      }),
    );
  },

  /**
   * Gets the list of items owned by the player.
   *
   * @callback {(items: GameItem[]) => void} JSLibCallback_GetUserGameItems Success callback
   * @callback {(message: string) => void} JSLibCallback_GetUserGameItemsError Error callback
   */
  JogosSDK_GetUserGameItems: function () {
    _JogosSDK_wait(
      'JSLibCallback_GetUserGameItems',
      _JogosSDK_load().then(function (sdk) {
        return sdk.gameItem.getUserGameItems();
      }),
    );
  },

  /**
   * Adds items owned by the player.
   *
   * @param {string} id Item id
   * @param {number} amount Item amount
   *
   * @callback {(items: GameItem[]) => void} JSLibCallback_AddGameItem Success callback
   * @callback {(message: string) => void} JSLibCallback_AddGameItemError Error callback
   */
  JogosSDK_AddGameItem: function (id, amount) {
    id = unityStringify(id);
    _JogosSDK_wait(
      'JSLibCallback_AddGameItem',
      _JogosSDK_load().then(function (sdk) {
        return sdk.gameItem.addGameItem(id, amount);
      }),
    );
  },

  /**
   * Subtracts items owned by the player.
   *
   * @param {string} id Item id
   * @param {number} amount Item amount
   *
   * @callback {(items: GameItem[]) => void} JSLibCallback_SubtractGameItem Success callback
   * @callback {(message: string) => void} JSLibCallback_SubtractGameItemError Error callback
   */
  JogosSDK_SubtractGameItem: function (id, amount) {
    id = unityStringify(id);
    _JogosSDK_wait(
      'JSLibCallback_SubtractGameItem',
      _JogosSDK_load().then(function (sdk) {
        return sdk.gameItem.subtractGameItem(id, amount);
      }),
    );
  },

  /**
   * Subscribes to game item change notifications.
   *
   * @callback {(items: GameItem[]) => void} JSLibCallback_SubscribeGameItemChange Success callback
   * @callback {(message: string) => void} JSLibCallback_SubscribeGameItemChangeError Error callback
   */
  JogosSDK_SubscribeGameItemChange: function () {
    _JogosSDK_load().then(function (sdk) {
      sdk.gameItem.subscribeGameItemChange(function (items) {
        SendMessage('JogosSDKSingleton', 'JSLibCallback_SubscribeGameItemChange', JSON.stringify(items));
      });
    });
  },
  });
