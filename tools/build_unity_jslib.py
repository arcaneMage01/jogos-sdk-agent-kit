#!/usr/bin/env python3
"""Rebuild jogos-sdk.unity.jslib cleanly from pristine upstream.

Emscripten (Unity 2021) evaluates a .jslib once via eval() and then stringifies ONLY the
function objects stored in LibraryManager.library (plus __postset snippets referenced by
__deps). Top-level helpers outside mergeInto and non-imported mergeInto entries are pruned.

Strategy:
- Emit every shared helper function as top-level code via JogosSDK_IsEnabled__postset
  (Emscripten emits globalVariablePostSet once into framework.js).
- Add __deps: ['JogosSDK_IsEnabled'] to every other JogosSDK_* entry so the postset is
  guaranteed to be emitted even if a specific entry is linked independently.
- Convert boolean payloads to JS numbers 1/0 and keep numbers numeric in sendToUnity
  (Unity SendMessage routes strings to _SendMessageString, which misses C# int callbacks).
"""
import json
import re
import sys


def find_matching(text, start, open_ch='{', close_ch='}'):
    depth = 0
    i = start
    n = len(text)
    while i < n:
        c = text[i]
        if c == '/' and i + 1 < n and text[i + 1] == '/':
            j = text.find('\n', i)
            i = n if j < 0 else j
            continue
        if c == '/' and i + 1 < n and text[i + 1] == '*':
            j = text.find('*/', i + 2)
            i = n if j < 0 else j + 2
            continue
        if c in ('"', "'", '`'):
            q = c
            i += 1
            while i < n and text[i] != q:
                if text[i] == '\\':
                    i += 2
                    continue
                i += 1
            i += 1
            continue
        if c == open_ch:
            depth += 1
        elif c == close_ch:
            depth -= 1
            if depth == 0:
                return i
        i += 1
    raise ValueError('unmatched ' + open_ch)


def split_top_level_props(obj_body):
    props = []
    i = 0
    n = len(obj_body)
    seg_start = 0
    while i < n:
        c = obj_body[i]
        if c == '/' and i + 1 < n and obj_body[i + 1] == '/':
            j = obj_body.find('\n', i)
            i = n if j < 0 else j
            continue
        if c == '/' and i + 1 < n and obj_body[i + 1] == '*':
            j = obj_body.find('*/', i + 2)
            i = n if j < 0 else j + 2
            continue
        if c in ('"', "'", '`'):
            q = c
            i += 1
            while i < n and obj_body[i] != q:
                if obj_body[i] == '\\':
                    i += 2
                    continue
                i += 1
            i += 1
            continue
        if c in '([{':
            end_ch = {'(': ')', '[': ']', '{': '}'}[c]
            i = find_matching(obj_body, i, c, end_ch) + 1
            continue
        if c == ',':
            seg = obj_body[seg_start:i].strip()
            if seg:
                props.append(seg)
            seg_start = i + 1
        i += 1
    tail = obj_body[seg_start:].strip()
    if tail:
        props.append(tail)
    return props


def transform(src):
    assert src.startswith('(function () {')
    m_start = src.index('mergeInto(LibraryManager.library, {')
    obj_open = src.index('{', m_start)
    obj_close = find_matching(src, obj_open)
    header = src[len('(function () {'):m_start].strip('\n')
    obj_body = src[obj_open + 1:obj_close]

    # Patch sendToUnity so booleans become JS numbers 1/0 and numbers stay numeric (C# int callbacks).
    old_payload = "typeof payload === 'object' ? JSON.stringify(payload) : '' + payload"
    new_payload = "typeof payload === 'object' ? JSON.stringify(payload) : typeof payload === 'boolean' ? (payload ? 1 : 0) : (typeof payload === 'number' ? payload : '' + payload)"
    assert old_payload in header, 'sendToUnity payload pattern not found'
    header = header.replace(old_payload, new_payload)

    # Provide cross-entry helpers as real top-level functions in framework.js.
    header += """

  // Top-level helpers emitted via __postset (not pruned by Emscripten).
  var unityStringify = (typeof UTF8ToString !== 'undefined') ? UTF8ToString : (typeof Pointer_stringify !== 'undefined' ? Pointer_stringify : function (p) { return '' + p; });
  function getSdk() {
    if (!isEnabled()) {
      return Promise.resolve(disabledSdk());
    }
    return loadSdk();
  }

  function jogosWait(type, promise) {
    promise
      .then(function (result) {
        sendToUnity(type, result);
      })
      .catch(function (err) {
        sendToUnity(type + 'Error', '' + err);
      });
  }
"""

    props = split_top_level_props(obj_body)
    out_props = []
    for seg in props:
        rest = seg
        comments = []
        while True:
            s = rest.lstrip()
            if s.startswith('/*'):
                e = s.find('*/')
                comments.append(s[:e + 2])
                rest = s[e + 2:]
            elif s.startswith('//'):
                e = s.find('\n')
                if e < 0:
                    comments.append(s)
                    rest = ''
                    break
                comments.append(s[:e])
                rest = s[e:]
            else:
                rest = s
                break
        m = re.match(r'^(?:([A-Za-z_$][\w$]*)|["\']([^"\']+)["\'])\s*:\s*([\s\S]*)$', rest)
        if not m:
            raise ValueError('cannot parse prop: ' + seg[:80])
        key = m.group(1) or m.group(2)
        val = m.group(3).strip()
        # Route cross-entry calls through postset top-level helpers so Emscripten never
        # prunes JogosSDK_load / JogosSDK_wait when C# does not DllImport them.
        val = re.sub(r'\b_JogosSDK_load\s*\(', 'getSdk(', val)
        val = re.sub(r'\b_JogosSDK_wait\s*\(', 'jogosWait(', val)
        prefix = ('\n'.join(comments) + '\n') if comments else ''
        out_props.append('%s  %s: %s' % (prefix, key, val))
        if key.startswith('JogosSDK_') and key != 'JogosSDK_IsEnabled':
            out_props.append("  %s__deps: ['JogosSDK_IsEnabled']" % key)
    # Inject helpers once via Emscripten postset.
    out_props.append('  JogosSDK_IsEnabled__postset: %s' % json.dumps(header))

    comment = (
        '// NOTE: Shared helpers are injected into framework.js global scope via\n'
        '// JogosSDK_IsEnabled__postset, and every other JogosSDK_* entry depends on\n'
        '// JogosSDK_IsEnabled. Do NOT wrap this file in an IIFE or reference top-level\n'
        '// helpers from inside mergeInto functions: Emscripten only emits mergeInto\n'
        '// functions (plus __deps and __postset snippets) and prunes everything else.\n'
    )
    return comment + 'mergeInto(LibraryManager.library, {\n' + ',\n'.join(out_props) + '\n});\n'


if __name__ == "__main__":
    import argparse
    import os

    default_src = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "examples", "unity-demo", "Assets", "_JogosSDK", "Plugins", "jogos-sdk.unity.jslib",
    )
    parser = argparse.ArgumentParser(
        description="Rebuild Unity jogos-sdk.unity.jslib with Emscripten-safe __postset helpers"
    )
    parser.add_argument("src", nargs="?", default=default_src,
                        help="Pristine upstream jslib from an official SDK release "
                             "(default: example jslib; if already rebuilt, exits 0 as a no-op)")
    parser.add_argument("dst", nargs="?", default=default_src,
                        help="Output jslib path (defaults to in-place on src)")
    args = parser.parse_args()

    with open(args.src, encoding="utf-8") as fh:
        src_text = fh.read()
    if "__postset" in src_text:
        if os.path.abspath(args.src) == os.path.abspath(args.dst):
            print("Already in __postset layout, nothing to do: %s "
                  "(pass a pristine upstream jslib from an official SDK release to rebuild)" % args.src)
            raise SystemExit(0)
        raise SystemExit("Source already contains __postset; pass a pristine upstream jslib to avoid double wrapping.")
    out_text = transform(src_text)
    with open(args.dst, "w", encoding="utf-8") as fh:
        fh.write(out_text)
    print("wrote %s (%d lines)" % (args.dst, len(out_text.splitlines())))
