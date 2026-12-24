using System;
using System.Collections;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Scripting;

namespace JogosGames.Engine.SDK
{
    public class JogosSDK : MonoBehaviour
    {
        
        public static bool IsInitialized { get; private set; }
        public static bool IsShutDown { get; private set; }

        /// <summary>
        /// True when init was attempted and failed (offline page, blocked script, no platform handshake).
        /// The game should keep running without ads instead of waiting on a loading screen.
        /// </summary>
        public static bool InitFailed { get; private set; }

        /// <summary>Reason of the last init failure, empty when init succeeded.</summary>
        public static string InitError { get; private set; }

        /// <summary>
        /// False when the page disabled Jogos (window.JOGOS_ENABLED = false / ?jogos=0).
        /// All SDK calls become no-ops, so the same build can run on other platforms.
        /// </summary>
        public static bool IsEnabled { get; private set; } = true;
        private static bool _initializationRequested;

        public JogosSettings Settings { get; private set; }
        public static JogosSDK SdkSingleton { get; private set; }
        public static UserModule User { get; private set; }
        public static GameModule Game { get; private set; }
        public static AdModule Ad { get; private set; }
        public static BannerModule Banner { get; private set; }
        public static DataModule Data { get; private set; }
        public static PaymentModule Goods { get; private set; }
        public static FriendModule Friend { get; private set; }

        public static SystemInfo SystemInfo { get; set; }

        private static bool _Debug;
        private static readonly List<Action> _InitCallbacks = new List<Action>();
        private static readonly List<Action<string>> _InitErrorCallbacks = new List<Action<string>>();

        private static int _MouseOrTouch = -1;
        public static int MouseOrTouch { get { return _MouseOrTouch; } set { _MouseOrTouch = value; } }

        public static bool IsRunInMobile
        {
            get
            {
                if (MouseOrTouch < 0)
                {
                    if (SystemInfo != null)
                        return SystemInfo.deviceType != "pc";
                    //for ipad
                    if (UnityEngine.SystemInfo.deviceModel.Contains("Safari"))
                        return true;
                    return Application.isMobilePlatform;
                }
                else
                {
                    return MouseOrTouch == 1;
                }
            }
        }

        /// <summary>
        /// Initializes the SDK
        /// </summary>
        /// <param name="callback"></param>
        /// <exception cref="Exception"></exception>
        public static void Init(Action callback)
        {
            // Never leave single-argument callers hanging when init fails: JSLibCallback_InitError
            // clears _InitCallbacks without invoking them, so an error-aware fallback is required
            // to let the game continue without ads (IsInitialized stays false).
            Init(callback, callback == null ? null : _ => callback());
        }

        /// <summary>
        /// Initializes the SDK and reports failures.
        ///
        /// The page boot script (jogos-boot.js) already downloaded jogos-sdk-v1.js and called init
        /// before Unity booted, so this normally resolves in the first frame; C# does not trigger
        /// the SDK download anymore. When initialization cannot complete, <paramref name="onError"/>
        /// is called instead of leaving the game on the loading screen forever.
        ///
        /// This C# call is still required even with page-first boot: it consumes the page-side
        /// init promise, creates the C# singleton and modules, copies SystemInfo into C#, reads
        /// JogosSDK_IsEnabled() and sets IsInitialized. All other C# SDK APIs require IsInitialized.
        /// </summary>
        /// <param name="callback">Called once the SDK is ready.</param>
        /// <param name="onError">Called with the failure reason so the game can continue without ads.</param>
        public static void Init(Action callback, Action<string> onError)
        {
#if !UNITY_EDITOR && !UNITY_WEBGL
                return;
#endif

            if (IsInitialized)
            {
                callback?.Invoke();
                return;
            }

            if (onError != null)
            {
                _InitErrorCallbacks.Add(onError);
            }

#if UNITY_WEBGL && !UNITY_EDITOR
            IsEnabled = JogosSDK_IsEnabled() != 0;
#endif

            if (IsEnabled)
            {
                InputCheck.InitCheck((type) => MouseOrTouch = type);
            }

            EnsureSingletonExists();
            Application.runInBackground = true;

            if (Application.isEditor)
            {
                if (!IsInitialized)
                {
                    IsInitialized = true;
                    _Debug = true;
                }

                SystemInfo = new SystemInfo();
                _InitErrorCallbacks.Clear();
                callback?.Invoke();
            }
            else if (Application.platform == RuntimePlatform.WebGLPlayer)
            {
                if (!IsEnabled)
                {
                    // The page disabled Jogos (other platform). Keep the C# lifecycle
                    // working, but skip the SDK handshake and focus-loss pausing.
                    IsInitialized = true;
                    _InitErrorCallbacks.Clear();
                    callback?.Invoke();
                    return;
                }

                // A retry after a failed attempt (JSLibCallback_InitError reset the flag)
                // recreates the init promise on the JS side.
                _InitCallbacks.Add(callback);

                if (!_initializationRequested)
                {
                    _initializationRequested = true;
                    InitFailed = false;
                    InitError = null;
                    _Debug = Debug.isDebugBuild;
                    JogosSDK_Init();
                    // Last-resort guard: the JS side bounds the download and the handshake, but a
                    // dropped SendMessage or a missing jslib would still leave the game waiting.
                    SdkSingleton.StartCoroutine(SdkSingleton.InitTimeoutRoutine(InitTimeoutSeconds));
                }
            }
        }

        private const float InitTimeoutSeconds = 15f;

        private IEnumerator InitTimeoutRoutine(float seconds)
        {
            // Realtime: the game may already be paused (Time.timeScale == 0).
            yield return new WaitForSecondsRealtime(seconds);

            if (!IsInitialized)
            {
                JSLibCallback_InitError("JogosSDK init timeout after " + seconds + "s");
            }
        }

        /// <summary>
        /// Tell the platform the game started loading.
        /// Must be called after Init (it waits for init internally); WebGL only.
        /// </summary>
        public static void LoadingStart()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            JogosSDK_LoadingStart();
#endif
        }

        /// <summary>
        /// Tell the platform loading finished and the player can act.
        /// Call it once the game is playable; WebGL only.
        /// </summary>
        public static void LoadingEnd()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            JogosSDK_LoadingEnd();
#endif
        }

        private static void EnsureSingletonExists()
        {
            if (SdkSingleton != null)
            {
                return;
            }

            var singletonObject = new GameObject();
            SdkSingleton = singletonObject.AddComponent<JogosSDK>();
            User = singletonObject.AddComponent<UserModule>();
            User.Init(SdkSingleton);
            Game = singletonObject.AddComponent<GameModule>();
            Game.Init(SdkSingleton);
            Ad = singletonObject.AddComponent<AdModule>();
            Ad.Init(SdkSingleton);
            Banner = singletonObject.AddComponent<BannerModule>();
            Banner.Init(SdkSingleton);
            Data = singletonObject.AddComponent<DataModule>();
            Data.Init(SdkSingleton);
            Goods = singletonObject.AddComponent<PaymentModule>();
            Goods.Init(SdkSingleton);
            Friend = singletonObject.AddComponent<FriendModule>();
            Friend.Init(SdkSingleton);

            SdkSingleton.Settings = Resources.Load<JogosSettings>("JogosGamesSettings");
            if (SdkSingleton.Settings == null)
            {
                Debug.LogError("Failed to load JogosSDK/Resources/JogosGamesSettings");
            }

            DontDestroyOnLoad(singletonObject);
            singletonObject.name = "JogosSDKSingleton";
        }

        public void DebugLog(string msg)
        {
            if (Application.isEditor && SdkSingleton.Settings.disableSdkLogs)
            {
                return;
            }

            if (_Debug)
                Debug.Log("[JogosSDK] " + msg);
        }

        public T WrapSDKFunc<T>(Func<T> liveFunc, Func<T> editorFunc)
        {
            if (!IsInitialized)
            {
                throw new Exception("JogosSDK not initialized. Please call JogosSDK.Instance.Init() before using the SDK.");
            }

            if (Application.platform == RuntimePlatform.WebGLPlayer)
            {
                return liveFunc();
            }

            if (Application.isEditor)
            {
                return editorFunc();
            }

            throw new Exception($"JogosSDK unsupported platform {Application.platform}");
        }

        public void WrapSDKAction(Action liveAction, Action editorAction)
        {
            if (!IsInitialized)
            {
                throw new Exception("JogosSDK not initialized. Please call JogosSDK.Instance.Init() before using the SDK.");
            }

            if (Application.platform == RuntimePlatform.WebGLPlayer)
            {
                try
                {
                    liveAction();
                }
                catch (Exception e)
                {
                    throw e;
                }
            }
            else if (Application.isEditor)
            {
                editorAction();
            }
            else
            {
                throw new Exception($"JogosSDK unsupported platform {Application.platform}");
            }
        }

        //public void CopyToClipboard(string text)
        //{
        //    WrapSDKAction(
        //        () => CopyToClipboardSDK(text),
        //        () =>
        //        {
        //            GUIUtility.systemCopyBuffer = text;
        //        }
        //    );
        //}

        private void OnDestroy()
        {
            IsShutDown = true;

            //JogosSDK_load();
            //JogosSDK_wait("", null);
        }

        #region Receive SDK callbacks

        public void JSLibCallback_Init(string sysStr)
        {
            SystemInfo = JsonUtility.FromJson<SystemInfo>(sysStr);

            IsInitialized = true;
            InitFailed = false;
            InitError = null;
            _InitErrorCallbacks.Clear();

            _InitCallbacks.ForEach(a => a?.Invoke());
            _InitCallbacks.Clear();
            DebugLog("JSLibCallback_Init finish:" + sysStr);
            DebugLog("JSLibCallback_Init gameId:" + SystemInfo.gameId);
        }

        public void JSLibCallback_InitError(string msg)
        {
            // Without this notification the game waits forever for Init to call back
            // (offline page, blocked script, run outside the Jogos platform).
            // Reset the requested flag so a later Init call really retries.
            InitFailed = true;
            InitError = msg;
            _initializationRequested = false;
            _InitCallbacks.Clear();

            if (SdkSingleton == null || SdkSingleton.Settings == null || !SdkSingleton.Settings.disableSdkLogs)
            {
                Debug.LogWarning("[JogosSDK] init failed: " + msg);
            }

            var errorCallbacks = _InitErrorCallbacks.ToArray();
            _InitErrorCallbacks.Clear();
            foreach (var errorCallback in errorCallbacks)
            {
                try
                {
                    errorCallback?.Invoke(msg);
                }
                catch (Exception e)
                {
                    Debug.LogException(e);
                }
            }
        }

        #endregion

#if UNITY_WEBGL
        [DllImport("__Internal")]
        [Preserve]
        private static extern int JogosSDK_IsEnabled();

        [DllImport("__Internal")]
        [Preserve]
        public static extern void JogosSDK_Init();

        [DllImport("__Internal")]
        [Preserve]
        public static extern void JogosSDK_LoadingStart();

        [DllImport("__Internal")]
        [Preserve]
        public static extern void JogosSDK_LoadingEnd();

        [DllImport("__Internal")]
        [Preserve]
        public static extern void JogosSDK_load();

        [DllImport("__Internal")]
        [Preserve]
        public static extern void JogosSDK_wait(string cbName, object param);

#else
        // Preventing build to fail when using another platform than WebGL
        private static void JogosSDK_Init() { }

        private static void JogosSDK_LoadingStart() { }

        private static void JogosSDK_LoadingEnd() { }

        private static void JogosSDK_load()
        {
            
        }

        private static void JogosSDK_wait(string cbName, object param)
        {
            
        }
#endif

        #region lost focus

        private GameObject lostFocusWin;
        private float focusTimeScale;
        private float focusAudioVolume;

        private bool _PauseFlag = false;
        public void Pause()
        {
            if (!IsEnabled || _PauseFlag == true)
                return;

            _PauseFlag = true;
            SetGamePause(true);
        }

        public void Resume()
        {
            if (!IsEnabled)
                return;

            _PauseFlag = false;

            SetGamePause(false);
        }

        private void SetGamePause(bool isPause)
        {
            if (lostFocusWin == null)
            {
                var orgGO = Resources.Load<GameObject>("LostFocusWin");
                lostFocusWin = GameObject.Instantiate(orgGO);
            }

            if (!isPause)
            {
                if (focusTimeScale > 0)
                {
                    Time.timeScale = focusTimeScale;
                }
                if (focusAudioVolume > 0)
                {
                    AudioListener.volume = focusAudioVolume;
                }
                if (Game != null && IsInitialized)
                    Game.GameplayContinue();

                Banner.RefreshBanners(true);
            }
            else
            {
                if (Time.timeScale > 0)
                {
                    focusTimeScale = Time.timeScale;
                    Time.timeScale = 0;
                }

                if (AudioListener.volume > 0)
                {
                    focusAudioVolume = AudioListener.volume;
                    AudioListener.volume = 0;
                }
                
                if (Game != null && IsInitialized)
                    Game.GameplayPause();
            }
            lostFocusWin.SetActive(isPause);
        }

        public void OnApplicationFocus(bool focus)
        {
            // Losing focus while loading/initializing must not freeze the game:
            // Time.timeScale = 0 would also stop coroutine-based loading and timeouts.
            if (!IsInitialized || !IsEnabled)
                return;

            if (Settings != null && !Settings.pauseGameLostFocus)
                return;

            if (focus)
            {
                Resume();
            }
            else
            {
                Pause();
            }
        }



        #endregion

        #region tips win

        private JogosTipsWin tipsWin;

        public void ShowTips(string tips)
        {
            if (!Settings.showErrorTips)
                return;

            if (tipsWin == null)
            {
                var orgGO = Resources.Load<GameObject>("JogosTipsWin");
                tipsWin = GameObject.Instantiate(orgGO).GetComponent<JogosTipsWin>();
            }

            tipsWin.ShowTips(tips);
        }

        public void ClearTips()
        {
            if (tipsWin != null)
            {
                tipsWin.gameObject.SetActive(false);
            }
        }

        

    #endregion
}

    [Serializable]
    public class SystemInfo
    {

        public int gameId;

        public string deviceType;// 'pc' | 'tablet' | 'mobile';

        public string language;

        public string os;

        public string browser;

        public string hasGameGroup;

        public string serverTime;

        public string bannerIntervalTime;

        public string midgameIntervalTime;

        public string inviteArgs;

        public string gamePrice;
    }
}
