// NOTE: Shared helpers are injected into framework.js global scope via
// JogosSDK_IsEnabled__postset, and every other JogosSDK_* entry depends on
// JogosSDK_IsEnabled. Do NOT wrap this file in an IIFE or reference top-level
// helpers from inside mergeInto functions: Emscripten only emits mergeInto
// functions (plus __deps and __postset snippets) and prunes everything else.
mergeInto(LibraryManager.library, {
/**
   * Loads the game script.
   *
   * @returns {Promise<Object>}
   */
  JogosSDK_load: function () {
    if (!isEnabled()) {
      return Promise.resolve(disabledSdk());
    }

    return loadSdk();
  },
  JogosSDK_load__deps: ['JogosSDK_IsEnabled'],
/**
   * Waits for an async result.
   *
   * @param {string} type Message type
   * @param {Promise} promise Async object
   */
  JogosSDK_wait: function (type, promise) {
    promise
      .then(function (result) {
        sendToUnity(type, result);
      })
      .catch(function (err) {
        sendToUnity(type + 'Error', '' + err);
      });
  },
  JogosSDK_wait__deps: ['JogosSDK_IsEnabled'],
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
    // to avoid warnings about Unity stringify beeing obsolete
    if (typeof UTF8ToString !== 'undefined') {
      window.unityStringify = UTF8ToString;
    } else {
      window.unityStringify = Pointer_stringify;
    }

    if (!isEnabled()) {
      // Keep the C# lifecycle alive on other platforms without touching the real SDK.
      window.JOGOS_SDK_INIT_PROMISE = Promise.resolve({});
      jogosWait('JSLibCallback_Init', window.JOGOS_SDK_INIT_PROMISE);
      return;
    }

    // The page boot script already downloaded the SDK and started init before Unity booted
    // (window.JOGOS_SDK_INIT_PROMISE), so this normally resolves in the first frame instead of
    // starting a download here. A failed page-side init is retried rather than reusing a
    // rejected promise, and the rejection is reported to C# through JSLibCallback_InitError.
    if (!window.JOGOS_SDK_INIT_PROMISE || window.JOGOS_SDK_INIT_FAILED) {
      window.JOGOS_SDK_INIT_FAILED = false;
      window.JOGOS_SDK_INIT_PROMISE = withTimeout(
        getSdk()
          .then(initSdkForUnity)
          .then(function (info) {
            if (!info) {
              throw new Error('JOGOS_SDK.init resolved without system info (open the game through the Jogos platform)');
            }
            return info;
          }),
        INIT_TIMEOUT_MS,
        'JOGOS_SDK.init timeout after ' + INIT_TIMEOUT_MS + 'ms',
      ).catch(function (err) {
        // Let a later Init call retry instead of replaying the cached failure.
        window.JOGOS_SDK_INIT_FAILED = true;
        window.JOGOS_SDK_INIT_PROMISE = null;
        throw err;
      });
    }

    // Let LoadingStart / LoadingEnd wait for init to finish (otherwise they throw 460)
    jogosWait('JSLibCallback_Init', window.JOGOS_SDK_INIT_PROMISE);
  },
  JogosSDK_Init__deps: ['JogosSDK_IsEnabled'],
/**
   * Whether the SDK is enabled on this page. Used by C# to skip the
   * focus-loss pause logic on non-Jogos platforms.
   *
   * @returns {number} 1 when enabled, 0 when disabled
   */
  JogosSDK_IsEnabled: function () {
    return isEnabled() ? 1 : 0;
  },
/**
   * Tell the platform the game started loading.
   * Must be called after JogosSDK_Init; it waits for init internally.
   */
  JogosSDK_LoadingStart: function () {
    if (!isEnabled()) {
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
  JogosSDK_LoadingStart__deps: ['JogosSDK_IsEnabled'],
/**
   * Tell the platform loading finished and the player can act.
   * Call it once the game is playable; Start of the first playable scene is fine.
   */
  JogosSDK_LoadingEnd: function () {
    if (!isEnabled()) {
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
  JogosSDK_LoadingEnd__deps: ['JogosSDK_IsEnabled'],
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
    jogosWait(
      'JSLibCallback_GetUser',
      getSdk().then(function (sdk) {
        return sdk.user.getUser();
      }),
    );
  },
  JogosSDK_GetUser__deps: ['JogosSDK_IsEnabled'],
/**
   * Gets the public key.
   *
   * @callback {() => string} JSLibCallback_GetPublicKey Success callback
   * @callback {(message: string) => void} JSLibCallback_GetPublicKeyError Error callback
   */
  JogosSDK_getPublicKey: function () {
    jogosWait(
      'JSLibCallback_GetPublicKey',
      getSdk().then(function (sdk) {
        return sdk.user.getPublicKey();
      }),
    );
  },
  JogosSDK_getPublicKey__deps: ['JogosSDK_IsEnabled'],
/**
   * Gets the user token.
   *
   * @callback {(token: string) => void} JSLibCallback_GetUserToken Success callback
   * @callback {(message: string) => void} JSLibCallback_GetUserTokenError Error callback
   */
  JogosSDK_GetUserToken: function () {
    jogosWait(
      'JSLibCallback_GetUserToken',
      getSdk().then(function (sdk) {
        return sdk.user.getUserToken();
      }),
    );
  },
  JogosSDK_GetUserToken__deps: ['JogosSDK_IsEnabled'],
/**
   * Pauses the game (call when the game is paused).
   *
   * @callback {() => void} JSLibCallback_GamePause Success callback
   * @callback {(message: string) => void} JSLibCallback_GamePauseError Error callback
   */
  JogosSDK_GamePause: function () {
    jogosWait(
      'JSLibCallback_GamePause',
      getSdk().then(function (sdk) {
        return sdk.game.pause();
      }),
    );
  },
  JogosSDK_GamePause__deps: ['JogosSDK_IsEnabled'],
/**
   * Continues the game (call when the player clears the game).
   *
   * @callback {() => void} JSLibCallback_GameContinue Success callback
   * @callback {(message: string) => void} JSLibCallback_GameContinueError Error callback
   */
  JogosSDK_GameContinue: function () {
    jogosWait(
      'JSLibCallback_GameContinue',
      getSdk().then(function (sdk) {
        return sdk.game.continuePlay();
      }),
    );
  },
  JogosSDK_GameContinue__deps: ['JogosSDK_IsEnabled'],
/**
   * Happy time (call when the player clears the game).
   *
   * @callback {() => void} JSLibCallback_HappyTime Success callback
   * @callback {(message: string) => void} JSLibCallback_HappyTimeError Error callback
   */
  JogosSDK_HappyTime: function () {
    jogosWait(
      'JSLibCallback_HappyTime',
      getSdk().then(function (sdk) {
        return sdk.game.happytime();
      }),
    );
  },
  JogosSDK_HappyTime__deps: ['JogosSDK_IsEnabled'],
/**
   * Synchronizes cached (progress) data to the cloud.
   *
   * @callback {() => void} JSLibCallback_SynchronizeToCloud Success callback
   * @callback {(message: string) => void} JSLibCallback_SynchronizeToCloudError Error callback
   */
  JogosSDK_SynchronizeToCloud: function () {
    jogosWait(
      'JSLibCallback_SynchronizeToCloud',
      getSdk().then(function (sdk) {
        return sdk.game.synchronizeToCloud();
      }),
    );
  },
  JogosSDK_SynchronizeToCloud__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
      'JSLibCallback_IsMyFriends',
      getSdk().then(function (sdk) {
        return sdk.game.isMyFriends(userIds);
      }),
    );
  },
  JogosSDK_IsMyFriends__deps: ['JogosSDK_IsEnabled'],
/**
   * Sends a friend request to the given player.
   *
   * @param {number} userId Id of the player to add as friend
   *
   * @callback {() => void} JSLibCallback_SendFriendRequest Success callback
   * @callback {(message: string) => void} JSLibCallback_SendFriendRequestError Error callback
   */
  JogosSDK_SendFriendRequest: function (userId) {
    jogosWait(
      'JSLibCallback_SendFriendRequest',
      getSdk().then(function (sdk) {
        return sdk.game.sendFriendRequest(userId);
      }),
    );
  },
  JogosSDK_SendFriendRequest__deps: ['JogosSDK_IsEnabled'],
/**
   * Opens the chat dialog.
   *
   * @param {number} userId Id of the player to chat with
   *
   * @callback {() => void} JSLibCallback_OpenChatDialog Success callback
   * @callback {(message: string) => void} JSLibCallback_OpenChatDialogError Error callback
   */
  JogosSDK_OpenChatDialog: function (userId) {
    jogosWait(
      'JSLibCallback_OpenChatDialog',
      getSdk().then(function (sdk) {
        return sdk.game.openChatDialog(userId);
      }),
    );
  },
  JogosSDK_OpenChatDialog__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
      'JSLibCallback_OpenInviteDialog',
      getSdk().then(function (sdk) {
        return sdk.game.openInviteDialog(inviteArgs);
      }),
    );
  },
  JogosSDK_OpenInviteDialog__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
      'JSLibCallback_CommitAchievementsData',
      getSdk().then(function (sdk) {
        return sdk.game.commitAchievementsData(name, progress, hidden);
      }),
    );
  },
  JogosSDK_CommitAchievementsData__deps: ['JogosSDK_IsEnabled'],
/**
   * Opens the achievements dialog.
   *
   * @callback {() => void} JSLibCallback_OpenAchievementsDialog Success callback
   * @callback {(message: string) => void} JSLibCallback_OpenAchievementsDialogError Error callback
   */
  JogosSDK_OpenAchievementsDialog: function () {
    jogosWait(
      'JSLibCallback_OpenAchievementsDialog',
      getSdk().then(function (sdk) {
        return sdk.game.openAchievementsDialog();
      }),
    );
  },
  JogosSDK_OpenAchievementsDialog__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
      'JSLibCallback_CommitRankingData',
      getSdk().then(function (sdk) {
        return sdk.game.commitRankingData(rankingName, data);
      }),
    );
  },
  JogosSDK_CommitRankingData__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
      'JSLibCallback_OpenRankingDialog',
      getSdk().then(function (sdk) {
        return sdk.game.openRankingDialog(rankingName);
      }),
    );
  },
  JogosSDK_OpenRankingDialog__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
      'JSLibCallback_ExchangePrizes',
      getSdk().then(function (sdk) {
        return sdk.game.exchangePrizes(cdkey);
      }),
    );
  },
  JogosSDK_ExchangePrizes__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
      'JSLibCallback_Share',
      getSdk().then(function (sdk) {
        return sdk.game.share(data);
      }),
    );
  },
  JogosSDK_Share__deps: ['JogosSDK_IsEnabled'],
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

    getSdk().then(function (sdk) {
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
  JogosSDK_RequestAd__deps: ['JogosSDK_IsEnabled'],
/**
   * Gets the remaining rewarded ad count.
   *
   * @callback {(count: number) => void} JSLibCallback_GetRewardAdCount Success callback
   * @callback {(message: string) => void} JSLibCallback_GetRewardAdCountError Error callback
   */
  JogosSDK_GetRewardAdCount: function () {
    jogosWait(
      'JSLibCallback_GetRewardAdCount',
      getSdk().then(function (sdk) {
        return sdk.ad.getRewardAdCount();
      }),
    );
  },
  JogosSDK_GetRewardAdCount__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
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
  JogosSDK_HasAdblock__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
      'JSLibCallback_RequestBanner',
      getSdk().then(function (sdk) {
        return sdk.banner.requestBanner(id, layout).then(function () {
          return id;
        });
      }),
    );
  },
  JogosSDK_RequestBanner__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
      'JSLibCallback_ClearBanner',
      getSdk().then(function (sdk) {
        return sdk.banner.clearBanner(id).then(function () {
          return id;
        });
      }),
    );
  },
  JogosSDK_ClearBanner__deps: ['JogosSDK_IsEnabled'],
/**
   * Clears all banners.
   *
   * @callback {() => void} JSLibCallback_ClearAllBanners Success callback
   * @callback {(message: string) => void} JSLibCallback_ClearAllBannersError Error callback
   */
  JogosSDK_ClearAllBanners: function () {
    jogosWait(
      'JSLibCallback_ClearAllBanners',
      getSdk().then(function (sdk) {
        return sdk.banner.clearAllBanners();
      }),
    );
  },
  JogosSDK_ClearAllBanners__deps: ['JogosSDK_IsEnabled'],
/**
   * Buys the game (buyout).
   *
   * @callback {(orderNo: string) => void} JSLibCallback_BuyOut Success callback
   * @callback {(message: string) => void} JSLibCallback_BuyOutError Error callback
   */
  JogosSDK_BuyOut: function () {
    jogosWait(
      'JSLibCallback_BuyOut',
      getSdk().then(function (sdk) {
        return sdk.payment.buyOut();
      }),
    );
  },
  JogosSDK_BuyOut__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
      'JSLibCallback_BuyGoods',
      getSdk().then(function (sdk) {
        return sdk.payment.buyGoods(goodsId).then(function (orderNo) {
          return {
            orderNo: orderNo,
            goodsId: goodsId,
          };
        });
      }),
    );
  },
  JogosSDK_BuyGoods__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
      'JSLibCallback_GetOrderDetail',
      getSdk().then(function (sdk) {
        return sdk.payment.getOrderDetail(orderNo);
      }),
    );
  },
  JogosSDK_GetOrderDetail__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
      'JSLibCallback_GetOrderList',
      getSdk().then(function (sdk) {
        return sdk.payment.getOrderList(status, pageNo, pageSize);
      }),
    );
  },
  JogosSDK_GetOrderList__deps: ['JogosSDK_IsEnabled'],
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

    jogosWait(
      'JSLibCallback_DeliverGoods',
      getSdk().then(function (sdk) {
        return sdk.payment.deliverGoods(orderNo);
      }),
    );
  },
  JogosSDK_DeliverGoods__deps: ['JogosSDK_IsEnabled'],
/**
   * Subscribes to order paid notifications (see JogosSDK_GetOrderDetail for PaymentOrder).
   *
   * @callback {(order: PaymentOrder) => void} JSLibCallback_SubscribeOrderPaid Success callback (see JogosSDK_GetOrderDetail for PaymentOrder)
   * @callback {(message: string) => void} JSLibCallback_SubscribeOrderPaidError Error callback
   */
  JogosSDK_SubscribeOrderPaid: function () {
    getSdk().then(function (sdk) {
      sdk.payment.subscribeOrderPaid(function (order) {
        SendMessage('JogosSDKSingleton', 'JSLibCallback_SubscribeOrderPaid', JSON.stringify(order));
      });
    });
  },
  JogosSDK_SubscribeOrderPaid__deps: ['JogosSDK_IsEnabled'],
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
    jogosWait(
      'JSLibCallback_OpenBuyGameItemsDialog',
      getSdk().then(function (sdk) {
        return sdk.gameItem.openBuyGameItemsDialog(level);
      }),
    );
  },
  JogosSDK_OpenBuyGameItemsDialog__deps: ['JogosSDK_IsEnabled'],
/**
   * Gets the list of items owned by the player.
   *
   * @callback {(items: GameItem[]) => void} JSLibCallback_GetUserGameItems Success callback
   * @callback {(message: string) => void} JSLibCallback_GetUserGameItemsError Error callback
   */
  JogosSDK_GetUserGameItems: function () {
    jogosWait(
      'JSLibCallback_GetUserGameItems',
      getSdk().then(function (sdk) {
        return sdk.gameItem.getUserGameItems();
      }),
    );
  },
  JogosSDK_GetUserGameItems__deps: ['JogosSDK_IsEnabled'],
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
    jogosWait(
      'JSLibCallback_AddGameItem',
      getSdk().then(function (sdk) {
        return sdk.gameItem.addGameItem(id, amount);
      }),
    );
  },
  JogosSDK_AddGameItem__deps: ['JogosSDK_IsEnabled'],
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
    jogosWait(
      'JSLibCallback_SubtractGameItem',
      getSdk().then(function (sdk) {
        return sdk.gameItem.subtractGameItem(id, amount);
      }),
    );
  },
  JogosSDK_SubtractGameItem__deps: ['JogosSDK_IsEnabled'],
/**
   * Subscribes to game item change notifications.
   *
   * @callback {(items: GameItem[]) => void} JSLibCallback_SubscribeGameItemChange Success callback
   * @callback {(message: string) => void} JSLibCallback_SubscribeGameItemChangeError Error callback
   */
  JogosSDK_SubscribeGameItemChange: function () {
    getSdk().then(function (sdk) {
      sdk.gameItem.subscribeGameItemChange(function (items) {
        SendMessage('JogosSDKSingleton', 'JSLibCallback_SubscribeGameItemChange', JSON.stringify(items));
      });
    });
  },
  JogosSDK_SubscribeGameItemChange__deps: ['JogosSDK_IsEnabled'],
  JogosSDK_IsEnabled__postset: "  /**\n   * Whether the Jogos SDK should run on this page.\n   * The page boot script sets window.JOGOS_ENABLED before Unity boots; the\n   * query fallback keeps builds without that script working as before.\n   */\n  function isEnabled() {\n    if (typeof window.JOGOS_ENABLED === 'boolean') {\n      return window.JOGOS_ENABLED;\n    }\n\n    try {\n      var search = window.location.search || '';\n      if (/(?:^|[?&])jogos=1(?:&|$)/.test(search)) {\n        return true;\n      }\n      if (/(?:^|[?&])jogos=0(?:&|$)/.test(search)) {\n        return false;\n      }\n\n      var platform = /[?&]platform=([^&]*)/.exec(search);\n      if (platform) {\n        return decodeURIComponent(platform[1]).toLowerCase() === 'jogos';\n      }\n    } catch (e) {\n      // fall through\n    }\n\n    // No explicit switch and no page boot script: keep the legacy behavior.\n    return true;\n  }\n\n  /**\n   * Minimal no-op SDK used when Jogos is disabled. Keeping the same shape lets\n   * game code call the normal C# API without branching for every platform.\n   */\n  function disabledSdk() {\n    var ok = function () {\n      return Promise.resolve();\n    };\n\n    return {\n      init: function () {\n        return Promise.resolve({});\n      },\n      game: {\n        loadingStart: ok,\n        loadingEnd: ok,\n        pause: ok,\n        continuePlay: ok,\n        happytime: ok,\n        synchronizeToCloud: ok,\n        commitRankingData: ok,\n        openRankingDialog: ok,\n        commitAchievementsData: ok,\n        openAchievementsDialog: ok,\n        exchangePrizes: function () {\n          return Promise.resolve('');\n        },\n        share: ok,\n        isMyFriends: function (userIds) {\n          var map = {};\n          (userIds || []).forEach(function (id) {\n            map[id] = false;\n          });\n          return Promise.resolve(map);\n        },\n        sendFriendRequest: function () {\n          return Promise.resolve(false);\n        },\n        openChatDialog: function () {\n          return Promise.resolve(false);\n        },\n        openInviteDialog: ok\n      },\n      ad: {\n        requestAd: function (type, callbacks) {\n          if (callbacks && callbacks.onerror) {\n            callbacks.onerror('Jogos SDK is disabled on this platform');\n          }\n        },\n        getRewardAdCount: function () {\n          return Promise.resolve(0);\n        },\n        hasAdblock: function () {\n          return Promise.resolve(false);\n        }\n      },\n      banner: {\n        requestBanner: ok,\n        clearBanner: ok,\n        clearAllBanners: ok\n      },\n      user: {\n        getUser: function () {\n          return Promise.resolve({});\n        },\n        getUserToken: function () {\n          return Promise.resolve('');\n        },\n        getPublicKey: function () {\n          return Promise.resolve('');\n        }\n      },\n      payment: {\n        buyOut: function () {\n          return Promise.resolve('');\n        },\n        buyGoods: function () {\n          return Promise.resolve('');\n        },\n        getOrderDetail: function () {\n          return Promise.resolve({});\n        },\n        getOrderList: function () {\n          return Promise.resolve([]);\n        },\n        deliverGoods: ok,\n        subscribeOrderPaid: ok\n      },\n      gameItem: {\n        openBuyGameItemsDialog: function () {\n          return Promise.resolve([]);\n        },\n        getUserGameItems: function () {\n          return Promise.resolve([]);\n        },\n        addGameItem: function () {\n          return Promise.resolve([]);\n        },\n        subtractGameItem: function () {\n          return Promise.resolve([]);\n        },\n        subscribeGameItemChange: ok\n      }\n    };\n  }\n\n  /** SDK script used when the page is not served from a Jogos domain. */\n  var SDK_CDN = 'https://sdk.jogosfans.com/jogos-sdk-v1.js';\n  // A hanging request (no error event) and a handshake the embedded host never answers must both\n  // end in JSLibCallback_InitError instead of leaving C# waiting forever.\n  var SCRIPT_TIMEOUT_MS = 10000;\n  var INIT_TIMEOUT_MS = 12000;\n\n  /**\n   * Resolves the SDK script URL.\n   *\n   * location.host contains the port, which breaks a suffix match, so hostname is used.\n   * window.JOGOS_SDK_URL (usually set by the page boot script) always wins.\n   *\n   * @returns {string}\n   */\n  function sdkUrl() {\n    if (typeof window.JOGOS_SDK_URL === 'string' && window.JOGOS_SDK_URL) {\n      return window.JOGOS_SDK_URL;\n    }\n\n    var hostname = (window.location.hostname || '').toLowerCase();\n    var match = hostname.match(/(^|\\.)jogos[a-z0-9]*\\.com$/);\n\n    if (match) {\n      var root = match[0].charAt(0) === '.' ? match[0] : '.' + match[0];\n      return window.location.protocol + '//www' + root + '/sdk/jogos-sdk-v1.js';\n    }\n\n    return SDK_CDN;\n  }\n\n  /**\n   * Posts a callback into Unity.\n   *\n   * SendMessage is only available once the engine booted; a page-side init may resolve earlier,\n   * so a missing/closed runtime must not throw an unhandled error.\n   *\n   * @param {string} type Message type\n   * @param {*} payload Result object, string or number\n   */\n  function sendToUnity(type, payload) {\n    if (typeof SendMessage !== 'function') {\n      console.warn('[JogosSDK] Unity runtime is not ready, dropped callback \"' + type + '\"');\n      return;\n    }\n\n    try {\n      if (payload === undefined || payload === null) {\n        SendMessage('JogosSDKSingleton', type);\n      } else {\n        SendMessage(\n          'JogosSDKSingleton',\n          type,\n          typeof payload === 'object' ? JSON.stringify(payload) : typeof payload === 'boolean' ? (payload ? 1 : 0) : (typeof payload === 'number' ? payload : '' + payload),\n        );\n      }\n    } catch (err) {\n      console.warn('[JogosSDK] SendMessage failed for \"' + type + '\":', err);\n    }\n  }\n\n  /**\n   * Downloads jogos-sdk-v1.js.\n   *\n   * The page boot script (jogos-boot.js) starts the download before Unity boots and stores the\n   * promise on window.JOGOS_SDK_LOADER, so this normally only reuses it. The script tag below is\n   * the fallback for pages that do not include the boot script (the request then starts here,\n   * after the engine boot - late, but the game still works).\n   *\n   * A rejected promise is never cached: a later retry must issue a new request.\n   *\n   * @returns {Promise<Object>}\n   */\n  function loadSdk() {\n    if (window.JOGOS_SDK) {\n      return Promise.resolve(window.JOGOS_SDK);\n    }\n\n    if (window.JOGOS_SDK_LOADER) {\n      return window.JOGOS_SDK_LOADER;\n    }\n\n    var primary = sdkUrl();\n    var urls = primary === SDK_CDN ? [primary] : [primary, SDK_CDN];\n\n    var loader = new Promise(function (resolve, reject) {\n      var index = 0;\n\n      function attempt() {\n        var url = urls[index++];\n        var script = document.createElement('script');\n        var settled = false;\n        var timer = setTimeout(function () {\n          if (settled) {\n            return;\n          }\n          settled = true;\n          next('jogos-sdk-v1.js timeout after ' + SCRIPT_TIMEOUT_MS + 'ms: ' + url);\n        }, SCRIPT_TIMEOUT_MS);\n\n        function next(reason) {\n          clearTimeout(timer);\n          if (index < urls.length) {\n            attempt();\n          } else {\n            reject(new Error(reason));\n          }\n        }\n\n        script.src = url;\n        script.async = true;\n        script.setAttribute('data-jogos-sdk', '');\n\n        script.onload = function () {\n          if (settled) {\n            return;\n          }\n          settled = true;\n          clearTimeout(timer);\n          if (window.JOGOS_SDK) {\n            resolve(window.JOGOS_SDK);\n          } else {\n            reject(new Error('\"' + url + '\" loaded but window.JOGOS_SDK is missing'));\n          }\n        };\n\n        script.onerror = function () {\n          if (settled) {\n            return;\n          }\n          settled = true;\n          next('Failed to load \"jogos-sdk-v1.js\". Please check your internet connection.');\n        };\n\n        document.head.appendChild(script);\n      }\n\n      attempt();\n    });\n\n    var cached = loader.catch(function (err) {\n      window.JOGOS_SDK_LOADER = null;\n      throw err;\n    });\n\n    window.JOGOS_SDK_LOADER = cached;\n    return cached;\n  }\n\n  /**\n   * The platform handshake only resolves: when the page is embedded but the host never answers\n   * `@sdk/init`, the promise stays pending forever. Cap it so JSLibCallback_InitError always fires.\n   *\n   * @param {Promise} promise Init promise\n   * @param {number} ms Timeout\n   * @param {string} message Error message\n   * @returns {Promise}\n   */\n  function withTimeout(promise, ms, message) {\n    return new Promise(function (resolve, reject) {\n      var timer = setTimeout(function () {\n        reject(new Error(message));\n      }, ms);\n\n      promise.then(\n        function (value) {\n          clearTimeout(timer);\n          resolve(value);\n        },\n        function (err) {\n          clearTimeout(timer);\n          reject(err);\n        },\n      );\n    });\n  }\n\n  /**\n   * Calls sdk.init for Unity.\n   *\n   * The current SDK ignores the extra arguments and hooks IndexedDB itself, so cloud save works\n   * without Emscripten helpers. Module / FS / IDBFS are only forwarded when a legacy SDK expects\n   * them and they are really in scope - referencing a missing FS/IDBFS would throw a\n   * ReferenceError and permanently block init.\n   *\n   * @param {Object} sdk window.JOGOS_SDK\n   * @returns {Promise<Object>} SystemInfo\n   */\n  function initSdkForUnity(sdk) {\n    if (typeof Module !== 'undefined' && typeof FS !== 'undefined' && typeof IDBFS !== 'undefined') {\n      return sdk.init('Unity', Module, FS, IDBFS);\n    }\n\n    return sdk.init('Unity');\n  }\n\n  \n\n  // Top-level helpers emitted via __postset (not pruned by Emscripten).\n  var unityStringify = (typeof UTF8ToString !== 'undefined') ? UTF8ToString : (typeof Pointer_stringify !== 'undefined' ? Pointer_stringify : function (p) { return '' + p; });\n  function getSdk() {\n    if (!isEnabled()) {\n      return Promise.resolve(disabledSdk());\n    }\n    return loadSdk();\n  }\n\n  function jogosWait(type, promise) {\n    promise\n      .then(function (result) {\n        sendToUnity(type, result);\n      })\n      .catch(function (err) {\n        sendToUnity(type + 'Error', '' + err);\n      });\n  }\n"
});
