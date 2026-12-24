// Simulate Emscripten jsifier: only mergeInto functions reachable via roots + __deps,
// plus __postset snippets, are emitted into framework.js.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const defaultCsDir = path.resolve(__dirname, '..', 'examples', 'unity-demo', 'Assets', '_JogosSDK');
const jslibPath = process.argv[2];
const csDir = process.argv[3] || defaultCsDir;
if (!jslibPath || !fs.existsSync(jslibPath) || !fs.existsSync(csDir)) {
  console.error('Usage: node tools/test_unity_jslib.js <jogos-sdk.unity.jslib> [C# SDK dir (Assets/_JogosSDK)]');
  if (jslibPath && !fs.existsSync(jslibPath)) console.error('  jslib not found: ' + jslibPath);
  if (!fs.existsSync(csDir)) console.error('  C# dir not found: ' + csDir);
  process.exit(2);
}
const code = fs.readFileSync(jslibPath, 'utf8');

const sandbox = {
  LibraryManager: { library: {} },
  mergeInto: function (target, obj) { Object.assign(target, obj); },
  window: {},
  console: console,
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  Promise: Promise,
};
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: jslibPath });
const lib = sandbox.LibraryManager.library;

// Collect C# DllImport JogosSDK_* symbols by scanning .cs files
function walk(d) {
  let out = [];
  for (const f of fs.readdirSync(d)) {
    const p = d + '/' + f;
    if (fs.statSync(p).isDirectory()) out = out.concat(walk(p));
    else if (f.endsWith('.cs')) out.push(fs.readFileSync(p, 'utf8'));
  }
  return out;
}
const roots = new Set();
for (const txt of walk(csDir)) {
  for (const m of txt.matchAll(/JogosSDK_\w+/g)) {
    if (lib[m[0]] && typeof lib[m[0]] === 'function') roots.add(m[0]);
  }
}
console.log('C# DllImport roots found in jslib:', roots.size);

const emittedFuncs = new Set();
const emittedPostsets = new Set();
function addSymbol(ident) {
  if (ident.endsWith('__deps') || ident.endsWith('__postset')) return;
  if (emittedFuncs.has(ident)) return;
  if (typeof lib[ident] !== 'function') return;
  emittedFuncs.add(ident);
  const postId = ident + '__postset';
  if (lib[postId] && !emittedPostsets.has(postId)) emittedPostsets.add(postId);
  const deps = lib[ident + '__deps'] || [];
  deps.forEach(addSymbol);
}
roots.forEach(addSymbol);

let postsetCode = '';
for (const p of emittedPostsets) postsetCode += lib[p] + '\n';
let funcsCode = '';
for (const id of emittedFuncs) {
  funcsCode += lib[id].toString().replace(/function(?:\s+([^(]+))?\s*\(/, 'function _' + id + '(') + '\n';
}
const frameworkCode = postsetCode + '\n' + funcsCode;

// Syntax check of emitted code
new Function(frameworkCode);

// Runtime checks
const messages = [];
const runtimeCtx = {
  window: {
    JOGOS_ENABLED: true,
    addEventListener: function () {}, removeEventListener: function () {},
    location: { search: '', hostname: 'example.jogos.com' },
  },
  console: { log() {}, warn() {}, error() {} },
  setTimeout, clearTimeout, Promise, JSON,
  UTF8ToString: function (ptr) { return '{}'; },
  SendMessage: function (go, method, arg) {
    messages.push([go, method, arg]);
  },
  document: {
    createElement: () => ({ set src(v) { setTimeout(() => this.onload && this.onload(), 0); }, set onload(f) { this._onload = f; }, get onload() { return this._onload; } }),
    head: { appendChild() {} },
  },
};
runtimeCtx.window.JOGOS_SDK_INIT_PROMISE = Promise.resolve({ gameId: 1, deviceType: 'pc' });
runtimeCtx.window.JOGOS_SDK = new Proxy({}, {
  get(t, prop) {
    if (prop === 'ad') return {
      hasAdblock: () => Promise.resolve(true),
      requestAd: (type, cb) => Promise.resolve(),
      getRewardAdCount: () => Promise.resolve(0),
    };
    return new Proxy(function () {}, {
      apply: () => Promise.resolve({ ok: true }),
      get: () => () => Promise.resolve({}),
    });
  },
});
vm.createContext(runtimeCtx);
vm.runInContext(frameworkCode, runtimeCtx, { filename: 'emitted-framework-sim.js' });

function assert(cond, msg) {
  if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; } else { console.log('PASS:', msg); }
}

assert(typeof runtimeCtx._JogosSDK_IsEnabled === 'function', '_JogosSDK_IsEnabled emitted');
assert(typeof runtimeCtx.jogosWait === 'function', 'jogosWait emitted');
assert(runtimeCtx._JogosSDK_IsEnabled() === 1, '_JogosSDK_IsEnabled() === 1');

// HasAdblock -> boolean converted to '1'
messages.length = 0;
runtimeCtx._JogosSDK_HasAdblock();
setTimeout(() => {
  const m = messages.find(x => x[1] === 'JSLibCallback_HasAdblock');
  assert(!!m && m[2] === 1, 'HasAdblock(true) sends number 1 (got ' + JSON.stringify(m) + ')');

  // Init -> resolves system info object
  messages.length = 0;
  runtimeCtx.window.JOGOS_SDK_INIT_PROMISE = Promise.resolve({ gameId: 1, deviceType: 'pc' });
  runtimeCtx._JogosSDK_Init();
  setTimeout(() => {
    const initMsg = messages.find(x => x[1] === 'JSLibCallback_Init');
    assert(!!initMsg && typeof initMsg[2] === 'string' && initMsg[2].indexOf('gameId') >= 0, 'Init sends JSLibCallback_Init JSON');

    // Sweep all DllImport roots for ReferenceError
    const refErrors = [];
    for (const r of roots) {
      try {
        if (r === 'JogosSDK_wait') continue; // JS-internal promise helper, not called directly
        if (r === 'JogosSDK_load') { runtimeCtx['_' + r](); continue; }
        runtimeCtx['_' + r](0, 0, '{}', 1, 1);
      } catch (e) {
        refErrors.push(r + ': ' + e.message);
      }
    }
    setTimeout(() => {
      assert(refErrors.length === 0, 'Zero synchronous errors across all roots' + (refErrors.length ? ' -> ' + refErrors.join('; ') : ''));
    }, 100);
  }, 50);
}, 50);
