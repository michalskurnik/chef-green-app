Fix two version-selection bugs in the task board artifact "לוח משימות וגרסאות" (Green Chef task and version board). Reply to me in Hebrew.

## Target
- Artifact: https://claude.ai/artifact/11J6qUvw8fUy4PR5vQR3J1 (owned by me, private).
- It is one HTML page (about 455 KB, about 2,160 lines). Line ~1107 is a single huge line holding the embedded data copy (`<script type="application/json" id="seed">`). The app code is in `<script id="app">`. Never Read the whole file; use grep / python with exact string checks.
- Shared data lives in the artifact database, collections `items`, `releases`, `log`, `projects`. Do NOT write to the database in this task.

## Verified state (29.11.2026, before this task)
- Database `releases`: 1.1 released, 1.2 released (releasedAt 2026-11-29), 1.3 active ("בפיתוח").
- Database `items`: 48 tasks; 14 open tasks in 1.3; 0 open tasks left in 1.2; task numbers unique (max 63). Data is correct, no data fix needed.
- The embedded data copy in the page is from 2026-11-23 (`"at": "2026-11-23T16:20:00Z"`): 1.2 still "active", no 1.3, 35 tasks.

## Bugs (all reproduced in Chromium with a stubbed database holding the live statuses)
B1 - Board opens on the wrong version (main bug, reported by the user).
- `start()` calls `refresh()` with the embedded copy first, so `selRel` (the version on screen) is set to 1.2 (active in the stale copy).
- When live data arrives, `refresh()` only re-picks if `selRel` is empty or no longer exists. 1.2 still exists, so it stays on 1.2 forever, even though the database says 1.3 is active.
- Reproduced: after live data loads the version button still shows 1.2.

B2 - New-task form defaults to the version on screen, even a released one.
- `$('btn-create')` handler does `fillSelect($('f-rel'),relMap(),selRel)`.
- With B1, a task created right after opening the board goes into 1.2 (already released). Also when the user views a released version on purpose.
- Reproduced: on open the form defaulted to 1.2; while viewing 1.2 it defaulted to 1.2.

B3 - Stale embedded data copy (from 23.11).
- Causes a short flash of old data on open and fed B1. It refreshes only when someone presses the in-page button "עדכון העותק השמור בדף" (tab "פרטים טכניים"). Only the page itself can run it, so the user presses it after the code fix. No code change.

Not a bug: the board does not remember a manual version pick across reloads (by design; after B1 it opens on the active version). Do not add this.

## Step 1 - Fresh copy
1. `Artifact` action `read` on the URL. It saves the full HTML to a local file; copy that file to your scratchpad as `board.html`. Always build the republish from this fresh read (the page can republish itself; never reuse an older copy).

## Step 2 - Patch (exact, idempotent; every old string must occur exactly once)
Save as `patch.py` in the scratchpad and run `python3 -I patch.py board.html`:

```python
import sys
f = sys.argv[1]
h = open(f, encoding='utf8').read()
if 'selAuto' in h and 'function newTaskRel' in h:
    print('already patched'); sys.exit(0)
edits = [
    # B1: remember which version the board picked by itself; re-pick it when fresher data arrives,
    #     keep a version the user picked by hand
    ("selRel='', view=", "selRel='', selAuto='', view="),
    ("if(!selRel||(selRel!==NOREL&&!releases.some(function(r){return r.id===selRel}))){var a=activeRel();selRel=a?a.id:NOREL}",
     "if(!selRel||selRel===selAuto||(selRel!==NOREL&&!releases.some(function(r){return r.id===selRel}))){var a=activeRel();selRel=selAuto=a?a.id:NOREL}"),
    # B2: a new task never defaults to a released or archived version - it goes to the version in development
    ("fillSelect($('f-rel'),relMap(),selRel)", "fillSelect($('f-rel'),relMap(),newTaskRel())"),
    ("function relMap(){",
     "function newTaskRel(){var r=releases.filter(function(x){return x.id===selRel})[0];if(r&&(r.status==='released'||r.status==='archived')){var a=activeRel();return a?a.id:NOREL}return selRel}\n  function relMap(){"),
]
for old, new in edits:
    n = h.count(old)
    assert n == 1, ('expected 1 match, found %d: %s' % (n, old[:60]))
    h = h.replace(old, new)
open(f, 'w', encoding='utf8').write(h)
print('patched')
```

If an assert fails, stop and report the exact string to me; do not improvise a different patch.

## Step 3 - Focused tests (Chromium; `require('playwright')` works, do not install it)
Save as `t.js` and run `node t.js board.html` on the patched file (optionally also on an unpatched copy to see the failures).

```js
const {chromium}=require('playwright');
const REL=[{id:'1.1',name:'1.1',order:1,status:'released',updatedAt:'2026-11-22T00:35:00Z'},{id:'1.2',name:'1.2',order:2,status:'released',updatedAt:'2026-11-29T15:47:41Z'},{id:'1.3',name:'1.3',order:3,project:'gc',status:'active',updatedAt:'2026-11-29T15:47:45Z'}];
async function open(b){const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(REL=>{const snap=c=>{const a=c==='releases'?REL:[];return {size:a.length,metadata:{fromCache:false},docs:a.map(x=>({id:x.id,data:()=>{const o=Object.assign({},x);delete o.id;return o}}))}};
    window.__push=null;const db={collection:c=>({get:()=>new Promise(r=>setTimeout(()=>r(snap(c)),300)),onSnapshot:ok=>{if(c==='releases')window.__push=()=>ok(snap(c));setTimeout(()=>ok(snap(c)),400);return()=>{}},doc:()=>({set:async()=>{},update:async()=>{},delete:async()=>{}})})};
    window.claude={use:async n=>n==='db'?db:null};},REL);
  await p.goto('file://'+require('path').resolve(process.argv[2]));await p.waitForTimeout(1500);return {p,errs}}
const shown=p=>p.$eval('.vb-pick',e=>e.textContent.replace(/[^0-9.]/g,''));
const pick=async(p,v)=>{await p.click('.vb-pick');await p.waitForTimeout(150);await p.locator('.vb-menu .rel',{hasText:v}).first().click();await p.waitForTimeout(150)};
const formRel=async p=>{await p.click('#btn-create');await p.waitForTimeout(150);const v=await p.$eval('#f-rel',e=>e.value);await p.click('#btn-create');await p.waitForTimeout(100);return v};
(async()=>{const b=await chromium.launch();const {p,errs}=await open(b);const r={};
  r.opensOn=await shown(p);                                   // expect 1.3
  r.formOnOpen=await formRel(p);                              // expect 1.3
  await pick(p,'1.2');r.formWhileViewing12=await formRel(p);  // expect 1.3
  await p.evaluate(()=>window.__push&&window.__push());await p.waitForTimeout(300);
  r.manualPickKeptAfterLiveUpdate=await shown(p);             // expect 1.2
  await pick(p,'1.3');r.formWhileViewing13=await formRel(p);  // expect 1.3
  r.pageErrors=errs;                                          // expect []
  const ok=r.opensOn==='1.3'&&r.formOnOpen==='1.3'&&r.formWhileViewing12==='1.3'&&r.manualPickKeptAfterLiveUpdate==='1.2'&&r.formWhileViewing13==='1.3'&&!errs.length;
  console.log(JSON.stringify(r),ok?'PASS':'FAIL');await b.close();process.exit(ok?0:1)})();
```

Expected before the patch: opensOn 1.2, formOnOpen 1.2, formWhileViewing12 1.2 (FAIL). After: PASS.
Then `diff` the fresh read against `board.html`: only the 4 patched places may differ.

## Step 4 - Publish and verify
1. `Artifact` publish with `url` = the artifact URL, `file_path` = scratchpad `board.html`, label "Board opens on the version in development". If the publish is refused because the page changed, re-read it, rerun patch.py on the new copy, rerun t.js, publish again.
2. Mandatory post-write check: `Artifact` read with `path: "index.html"`, then confirm in the saved file that `selAuto` and `function newTaskRel` each appear, and that its sha256 equals your local `board.html`.

## Step 5 - Tell me (in Hebrew)
- What changed (2 fixes, 4 small code edits), test results with the actual output, and the post-write check result.
- Ask me (or Michal) to press once "עדכון העותק השמור בדף" in the tab "פרטים טכניים" (refreshes the embedded copy, removes the flash of old data), then refresh in Chrome and in the Claude app: the board should open on 1.3.
- Not tested: Safari / iPhone.

## Rules
- Minimal and focused: no other changes, no refactors, no database writes, no new features.
- Do not touch the bidi script (`<script id="bidi">`) or the `.bidi-line` CSS added earlier; they are a separate, finished fix.
- The board is not in the git repo; nothing to commit for this task.
