using JogosGames.Engine.SDK;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace JogosDemo.IAA
{
    /// <summary>
    /// Loading scene entry.
    /// Flow: page boot (load SDK -> init -> loadingStart) -> wait for init -> load the first scene
    /// -> the gameplay scene reports loadingEnd.
    ///
    /// Notes (99% of IAA integrators only need this part):
    /// - the SDK download and init are started by the page boot script before Unity boots, so
    ///   JogosSDK.Init only waits for a promise that is usually already resolved;
    /// - init is a hard requirement and must complete first: it hooks IndexedDB for cloud save and
    ///   every other SDK API throws 460 before it finishes;
    /// - an init failure (offline page, ad blocker, opened outside the platform) must never block
    ///   the player: the game starts anyway and simply has no ads;
    /// - loadingEnd is called by the gameplay scene once it is playable.
    /// </summary>
    public class StartLoad : MonoBehaviour
    {
        [SerializeField] private string nextScene = "Game";

        private bool _sceneRequested;

        private void Start()
        {
            Debug.Log("[JogosDemo] Init JogosSDK");

            // 1. Page boot already downloaded jogos-sdk-v1.js and called JS SDK init/loadingStart.
            //    JogosSDK.Init is still required on the C# side: it consumes that page-side promise,
            //    creates the singleton/modules, receives SystemInfo and sets IsInitialized/IsEnabled.
            //    It does NOT download the SDK again; when page boot ran it normally resolves in the
            //    first frame. Removing it leaves IsInitialized false and all other SDK APIs unusable.
            JogosSDK.Init(
                () => LoadNextScene(),
                error =>
                {
                    // 2. Fail-safe: keep the game playable instead of staying on the loading scene.
                    Debug.LogWarning("[JogosDemo] JogosSDK init failed, starting without ads: " + error);
                    LoadNextScene();
                });
        }

        private void LoadNextScene()
        {
            if (_sceneRequested)
            {
                return;
            }

            _sceneRequested = true;

            // 3. The gameplay scene reports loadingEnd once it is actually playable.
            SceneManager.LoadScene(nextScene);
        }
    }
}
