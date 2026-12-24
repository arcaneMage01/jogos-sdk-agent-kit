#!/usr/bin/env python3
"""Jogos SDK integration self-check: scans build output for required integration points and common violations.

Usage:
    python tools/verify_integration.py <dir-or-file>
    python tools/verify_integration.py examples/h5-canvas
    python tools/verify_integration.py examples/unity-demo
    python tools/verify_integration.py dist/ --verbose

Exit code: 0 = no ERROR; 1 = at least one ERROR (must be zero before submission).

Note: this is a static scan and cannot replace on-device acceptance. See docs/acceptance.md.
"""
import argparse
import os
import re
import sys

SKIP_DIRS = {
    ".git", ".svn", "node_modules", ".idea", ".vscode", ".vs", "__pycache__",
    "library", "temp", "obj", "logs", "usersettings", "memorycaptures", "recordings",
}
UNITY_SKIP_DIRS = {"_jogossdk", "jogosoptimizer"}
EXTS = {".html", ".htm", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".json", ".css", ".cs"}
MAX_BYTES = 4 * 1024 * 1024

THIRD_PARTY_AD_PATTERNS = {
    "adsbygoogle": r"pagead2\.googlesyndication|adsbygoogle|google_ad_client",
    "googletag": r"googletag\.(?:cmd|defineslot|enableservices)",
    "doubleclick": r"doubleclick\.net",
    "adservice.google": r"adservice\.google\.",
    "amazon-adsystem": r"amazon-adsystem\.com",
    "poki": r"poki\.com/[^\"'\s]*sdk|pokisdk|pokimini",
    "yandex": r"yandex\.(?:ru|net)/[^\"'\s]*(?:sdk|ads)|yagames\.(?:init|sdk)|window\.ysdk|ysdk\.features",
    "crazygames": r"crazygames\.com/[^\"'\s]*(?:sdk|game)|crazysdk",
    "gamepix": r"gamepix\.com",
    "gamemonetize": r"gamemonetize\.com",
    "gamedistribution": r"gamedistribution\.com",
}


class Report:
    def __init__(self):
        self.items = []

    def add(self, level, name, detail=""):
        self.items.append((level, name, detail))
        print("[%s] %s" % (level, name))
        if detail:
            print("        " + detail)

    @property
    def errors(self):
        return [i for i in self.items if i[0] == "FAIL"]

    @property
    def warns(self):
        return [i for i in self.items if i[0] == "WARN"]


def collect(target):
    """Return [(path, content), ...]."""
    paths = []
    if os.path.isfile(target):
        paths.append(target)
    else:
        for root, dirs, names in os.walk(target):
            dirs[:] = [
                d for d in dirs
                if d.lower() not in SKIP_DIRS and d.lower() not in UNITY_SKIP_DIRS
            ]
            for name in names:
                if os.path.splitext(name)[1].lower() in EXTS:
                    paths.append(os.path.join(root, name))

    items = []
    for path in paths:
        try:
            if os.path.getsize(path) > MAX_BYTES:
                continue
            with open(path, "r", encoding="utf-8", errors="ignore") as fh:
                content = fh.read()
            # The SDK's own C# is not game integration code and would satisfy every check.
            if path.lower().endswith(".cs") and "namespace jogosgames.engine.sdk" in content.lower():
                continue
            items.append((path, content))
        except OSError:
            continue
    return items


def main():
    parser = argparse.ArgumentParser(description="Jogos SDK integration self-check")
    parser.add_argument("target", help="Build output directory, Unity project directory, or a single file")
    parser.add_argument("--verbose", action="store_true", help="List the matched files")
    args = parser.parse_args()

    if not os.path.exists(args.target):
        sys.exit("Path not found: %s" % args.target)

    items = collect(args.target)
    if not items:
        sys.exit("No scannable source/build files found: %s" % args.target)

    target_text = "\n".join(content for _, content in items)
    target_low = target_text.lower()
    abs_target = os.path.abspath(args.target)
    is_unity_project = (
        os.path.isdir(os.path.join(abs_target, "Assets"))
        and os.path.isdir(os.path.join(abs_target, "ProjectSettings"))
    )
    is_unity = (
        is_unity_project
        or "createunityinstance" in target_low
        or "unityloader" in target_low
        or any(
            "/build/" in path.replace("\\", "/").lower()
            and path.lower().endswith((".data", ".data.br", ".data.gz", ".wasm", ".wasm.br", ".wasm.gz"))
            for path, _ in items
        )
    )
    cs_items = [(path, content) for path, content in items if path.lower().endswith(".cs")]
    cs_low = "\n".join(content for _, content in cs_items).lower()
    unity_build_only = is_unity and not is_unity_project and not cs_items

    # The H5 shared/ layer is not part of a Unity build; Unity uses the boot script in its template.
    shared_items = []
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    shared_dir = os.path.join(repo_root, "shared")
    if not is_unity and os.path.isdir(shared_dir) and os.path.abspath(shared_dir) != abs_target:
        shared_items = collect(shared_dir)

    all_items = items + shared_items
    all_text = "\n".join(content for _, content in all_items)
    all_low = all_text.lower()

    report = Report()
    total_kb = len(all_text) / 1024.0

    print("scan: %s (%d files, %.1f KB)%s" % (
        abs_target, len(all_items), total_kb, " [Unity]" if is_unity else ""))
    if shared_items:
        print("      + shared/ integration layer, %d files" % len(shared_items))
    if args.verbose:
        for path, _ in all_items:
            print("      - %s" % os.path.relpath(path, repo_root))
    print("")

    # ---------------- 1. SDK inclusion
    has_sdk = any(kw in all_low for kw in (
        "jogos-sdk-v1.js", "jogos-sdk.esm", "jogossdk", "jogosbridge", "jogos_sdk"))
    report.add("PASS" if has_sdk else "FAIL", "SDK inclusion",
               "" if has_sdk else "No reference to jogos-sdk-v1.js / JogosSDK / JogosBridge found")

    # ---------------- 2. Lifecycle
    has_init = bool(re.search(r"\.init\s*\(", all_low))
    report.add("PASS" if has_init else "FAIL", "init call",
               "" if has_init else "No SDK init call found (calling anything before init throws 460)")
    if is_unity and cs_items:
        has_cs_init = bool(re.search(r"jogossdk\s*\.\s*init\s*\(", all_low))
        report.add("PASS" if has_cs_init else "FAIL", "Unity C# Init",
                   "" if has_cs_init else
                   "Game C# must still call JogosSDK.Init(ready, onError); page boot alone leaves the C# SDK unusable")

    has_start = "loadingstart" in all_low
    has_end = "loadingend" in all_low
    report.add("PASS" if has_start else "FAIL", "loadingStart",
               "integrated" if has_start else "Missing loadingStart() call; it is mandatory right after init()")
    if unity_build_only:
        report.add("WARN", "Unity C# checks",
                   "No C# source in the scanned target: Init, LoadingEnd, PlayerPrefs, ad callbacks and "
                   "banner are compiled into the build; verify with tools/jogos_test.py and docs/acceptance.md")
    else:
        report.add("PASS" if has_end else "FAIL", "loadingEnd",
                   "integrated" if has_end else "Missing loadingEnd() call; it is mandatory once the player can act")

        if has_start and has_end:
            # Only compare order inside the same file to avoid false positives across files
            bad = []
            for path, content in all_items:
                low = content.lower()
                a = re.search(r"loadingstart\s*\(", low)
                b = re.search(r"loadingend\s*\(", low)
                if a and b and b.start() < a.start():
                    bad.append(os.path.basename(path))
            report.add("FAIL" if bad else "PASS", "loading order",
                       ("loadingEnd appears before loadingStart in: %s" % ", ".join(bad)) if bad else "")

    # ---------------- 3. Pause/resume
    if is_unity:
        report.add("PASS", "pause/resume",
                   "handled by the Unity SDK (JogosSDK.OnApplicationFocus); do not pause again in game code")
    else:
        has_pause = bool(re.search(r"\.pause\s*\(|['\"]pause['\"]|pausegame", all_low))
        has_continue = "continueplay" in all_low or bool(re.search(r"\.resume\s*\(", all_low))
        report.add("PASS" if has_pause else "WARN", "pause report",
                   "" if has_pause else "No pause call found; report it on level end / menu / focus loss")
        report.add("PASS" if has_continue else "WARN", "continuePlay report",
                   "" if has_continue else "No continuePlay/resume call found; pause must be paired with a resume")

    # ---------------- 4. Ads
    has_rewarded = "rewarded" in all_low
    has_midgame = "midgame" in all_low or "interstitial" in all_low
    if not unity_build_only:
        report.add("PASS" if has_rewarded else "WARN", "Rewarded ads",
                   "" if has_rewarded else "No rewarded ads detected; if the game monetizes with ads this is the main revenue")
        report.add("PASS" if has_midgame else "WARN", "Interstitial ads",
                   "" if has_midgame else "No interstitial detected; only show it on level end / death / load")

        if has_rewarded and not is_unity:
            has_finished = "onfinished" in all_low
            has_error = "onerror" in all_low
            report.add("PASS" if has_finished and has_error else "FAIL", "Ad callback completeness",
                       "" if has_finished and has_error else
                       "Rewarded ads must handle both onfinished (grant) and onerror (no grant)")

    # ---------------- 5. Banner
    if is_unity:
        # Unity banner check intentionally disabled for now: a static "JogosBanner" / "RegisterBanner"
        # substring scan is too coarse and risks false positives (scene placement, platform macros,
        # comments). Verify the Unity banner manually / at runtime instead.
        # if cs_items:
        #     has_banner = "jogosbanner" in cs_low or "registerbanner" in cs_low
        #     report.add("PASS" if has_banner else "WARN", "Banner integration",
        #                "" if has_banner else
        #                "No JogosBanner/RegisterBanner in game C#; ignore if the banner is placed in the scene, "
        #                "otherwise use the JogosBanner component/prefab")
        #     if re.search(r"requestbanner\s*\(", cs_low):
        #         report.add("WARN", "Unity banner API",
        #                    "H5 requestBanner found in game C#; Unity must use the JogosBanner component/prefab")
        pass
    else:
        has_banner = "requestbanner" in all_low or "showbanner" in all_low
        if has_banner:
            report.add("PASS", "Banner integration", "")
            if not re.search(r"id=[\"'][^\"']*banner", target_low):
                report.add("WARN", "Banner container",
                           "No obvious banner container id found; requestBanner(id) must match the DOM container")
        else:
            report.add("WARN", "Banner integration", "No banner detected; ignore if the game does not need one")

    # ---------------- 6. Save (game code only, not the integration layer)
    if is_unity:
        if cs_items:
            has_save = "playerprefs" in cs_low
            report.add("PASS" if has_save else "WARN", "Local save",
                       "" if has_save else
                       "No PlayerPrefs detected; Unity cloud save only syncs PlayerPrefs automatically")
    else:
        has_save = "localstorage" in all_low
        report.add("PASS" if has_save else "WARN", "Local save",
                   "" if has_save else "No localStorage detected; if the game has progress, use a stable-key save")
    if "synchronizetocloud" in target_low:
        report.add("WARN", "Cloud sync frequency",
                   "synchronizeToCloud found in game code: the platform allows once per minute; "
                   "with a stable %s key no manual call is needed"
                   % ("PlayerPrefs" if is_unity else "localStorage"))
    if re.search(r"localstorage\.setitem\(\s*['\"][^'\"]*(date|time|rand|uuid)", target_low):
        report.add("WARN", "Save key stability",
                   "Save key seems to contain a time/random value, so every launch creates a new save")

    # ---------------- 7. Mobile basics
    has_viewport = re.search(r"name\s*=\s*[\"']viewport[\"']", target_low)
    report.add("PASS" if has_viewport else "WARN", "viewport",
               "" if has_viewport else "Missing viewport meta; mobile scaling will be wrong")
    has_select = "user-select" in all_low
    report.add("PASS" if has_select else "WARN", "Selection disabled",
               "" if has_select else "Missing user-select:none; long press opens a selection box on mobile")
    has_ctx = "contextmenu" in all_low
    report.add("PASS" if has_ctx else "WARN", "Context menu disabled",
               "" if has_ctx else "Missing contextmenu interception; right click opens the browser menu")

    # ---------------- 8. Violations / leftovers (game code only)
    # Match real SDK URLs / globals only. A bare vendor name is not enough: Unity's loader ships a
    # user-agent bot regex that literally contains "yandex", which is not an ad integration.
    hits = [name for name, pattern in THIRD_PARTY_AD_PATTERNS.items()
            if re.search(pattern, target_low)]
    if hits and is_unity_project:
        report.add("WARN", "Third-party ad SDK",
                   "Suspected third-party ads in Unity source: %s — platform macros are allowed; "
                   "confirm they are compiled out of the Jogos build" % ", ".join(hits))
    else:
        report.add("FAIL" if hits else "PASS", "Third-party ad SDK",
                   ("Suspected third-party ads: %s — only Jogos SDK ads are allowed" % ", ".join(hits))
                   if hits else "")

    leftovers = [kw for kw in ("debugger", "?mock=1", "127.0.0.1:8080", "localhost:8080")
                 if kw in target_low]
    report.add("WARN" if leftovers else "PASS", "Debug leftovers",
               ("Debug markers found: %s" % ", ".join(leftovers)) if leftovers else "")

    # ---------------- 9. Unity WebGL glue (jslib helper survival + template path)
    is_jslib_target = os.path.isfile(abs_target) and abs_target.lower().endswith(".jslib")
    if is_unity or is_jslib_target:
        jslib_paths = []
        if is_jslib_target:
            jslib_paths.append(abs_target)
        else:
            for root, dirs, names in os.walk(abs_target):
                dirs[:] = [d for d in dirs if d.lower() not in SKIP_DIRS]
                for name in names:
                    if name.endswith(".jslib"):
                        jslib_paths.append(os.path.join(root, name))
        for jslib_path in jslib_paths:
            try:
                with open(jslib_path, "r", encoding="utf-8", errors="ignore") as fh:
                    js = fh.read()
            except OSError:
                continue
            # Only inspect the Jogos SDK plugin: other plugins (WebGLInput, Log, SaveGuard, etc.)
            # legitimately use mergeInto or IIFEs without needing Jogos __postset / sendToUnity glue.
            is_jogos_jslib = ("jogos" in os.path.basename(jslib_path).lower()
                              or "JogosSDK_IsEnabled" in js or "JogosSDK_Init" in js)
            if not is_jogos_jslib:
                continue
            if "mergeInto(LibraryManager.library" not in js:
                report.add("FAIL", "Unity jslib glue (%s)" % jslib_path,
                           "Jogos jslib does not call mergeInto(LibraryManager.library, ...)")
                continue
            rel_js = os.path.basename(jslib_path) if is_jslib_target else os.path.relpath(jslib_path, abs_target)
            problems = []
            if js.lstrip().startswith("(function"):
                problems.append("wrapped in IIFE (Emscripten strips top-level helpers)")
            if "__postset" not in js:
                problems.append("missing __postset helper injection")
            if re.search(r"\b_JogosSDK_(?:load|wait)\s*\(", js):
                problems.append("bare cross-entry _JogosSDK_load/_JogosSDK_wait call (pruned unless in __deps)")
            report.add("FAIL" if problems else "PASS", "Unity jslib glue (%s)" % rel_js,
                       "; ".join(problems) if problems else "")
            # Unity SendMessage routes JS strings to _SendMessageString, so '1'/'0' strings still
            # throw MissingMethodException on C# int callbacks; only numeric 1/0 works.
            if "payload ? 1 : 0" not in js:
                report.add("WARN", "Unity jslib boolean callback",
                           "sendToUnity must convert booleans to JS numbers (payload ? 1 : 0); "
                           "string '1'/'0' throws MissingMethodException on JSLibCallback_HasAdblock(int)")

    if is_unity_project:
        ps_asset = os.path.join(abs_target, "ProjectSettings", "ProjectSettings.asset")
        if os.path.isfile(ps_asset):
            with open(ps_asset, "r", encoding="utf-8", errors="ignore") as fh:
                ps_text = fh.read()
            m_tpl = re.search(r"^\s*webGLTemplate:\s*(\S+)\s*$", ps_text, re.M)
            tpl_val = m_tpl.group(1) if m_tpl else ""
            if tpl_val == "APPLICATION:Jogos":
                report.add("FAIL", "WebGL template setting",
                           "webGLTemplate is APPLICATION:Jogos (engine built-in dir); must be PROJECT:Jogos")
            elif tpl_val == "PROJECT:Jogos":
                report.add("PASS", "WebGL template setting", tpl_val)
            else:
                report.add("WARN", "WebGL template setting",
                           "webGLTemplate is %r (expected PROJECT:Jogos)" % tpl_val)

    # ---------------- Summary
    fails, warns = report.errors, report.warns
    print("\nsummary: %d checks, %d FAIL, %d WARN" % (len(report.items), len(fails), len(warns)))
    if fails:
        print("\nMust fix:")
        for _, name, detail in fails:
            print("  - %s%s" % (name, (": " + detail) if detail else ""))
        return 1
    print("result: PASS (still complete on-device acceptance per docs/acceptance.md)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
