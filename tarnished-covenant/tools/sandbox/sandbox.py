"""Sandbox helpers for testing the Covenant in headless Chromium (not part of the app).

  python3 tools/sandbox/sandbox.py serve            # build copies into /tmp/tc-sbx and serve on :8765 (this tree) and :8766 (live branch)
  python3 tools/sandbox/sandbox.py compare STATE    # render every screen in both builds from a saved state JSON and diff them

STATE is a copy of a live state (e.g. from `select state::text from runs ...`).
Never point this at the live room: it only talks to the fake backend.
"""
import json, os, re, subprocess, sys, difflib, shutil, time
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', '/opt/pw-browsers')
HERE = os.path.dirname(os.path.abspath(__file__))
TREE = os.path.abspath(os.path.join(HERE, '..', '..'))
ROOT = '/tmp/tc-sbx'
FAKE = open(os.path.join(HERE, 'fake-supabase.js')).read()

def fake_config(path):
    s = open(path).read()
    s = re.sub(r"window\.TARNISHED_CONFIG\s*=\s*\{[^}]*\}", "window.TARNISHED_CONFIG = {SUPABASE_URL:'https://fake.supabase.test',SUPABASE_ANON_KEY:'x'}", s)
    open(path, 'w').write(s)

def serve():
    for d in ('new', 'old'):
        shutil.rmtree(os.path.join(ROOT, d), ignore_errors=True)
        os.makedirs(os.path.join(ROOT, d))
    subprocess.run([sys.executable, os.path.join(TREE, 'tools', 'build.py')], check=True, stdout=subprocess.DEVNULL)
    shutil.copytree(TREE, os.path.join(ROOT, 'new', 'tc'))
    repo = os.path.dirname(TREE)
    tar = subprocess.run(['git', '-C', repo, 'archive', 'origin/tarnished-covenant-assets', 'tarnished-covenant'], check=True, capture_output=True).stdout
    subprocess.run(['tar', '-x', '-C', os.path.join(ROOT, 'old')], input=tar, check=True)
    os.rename(os.path.join(ROOT, 'old', 'tarnished-covenant'), os.path.join(ROOT, 'old', 'tc'))
    for d in ('new', 'old'):
        fake_config(os.path.join(ROOT, d, 'tc', 'index.html'))
    for d, port in (('new', 8765), ('old', 8766)):
        subprocess.Popen([sys.executable, '-m', 'http.server', str(port)], cwd=os.path.join(ROOT, d), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    time.sleep(1)
    print('new build: http://localhost:8765/tc/index.html   live branch: http://localhost:8766/tc/index.html')

SCREENS = [('sanctuary', 0), ('sanctuary', 1), ('sanctuary', 2), ('encounter', 0), ('encounter', 1), ('encounter', 2), ('encounter', 3),
           ('ledger', 'remembrances'), ('ledger', 'compendium'), ('ledger', 'smithing'), ('build', 'weapon'), ('build', 'stats'), ('build', 'gear'), ('settings', None)]

def grab(port, state, mode, w, h):
    from playwright.sync_api import sync_playwright
    out = {}
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=True, has_touch=True)
        def route(r):
            u = r.request.url
            if 'supabase-js' in u: return r.fulfill(status=200, content_type='application/javascript', body=FAKE)
            if u.startswith('http://localhost'): return r.continue_()
            return r.abort()
        ctx.route('**/*', route)
        rid = 'solo-1' if mode == 'solo' else 'coop-1'
        code = 'SOLO22' if mode == 'solo' else 'K3G7MY'
        seed = {'runs': {rid: {'id': rid, 'join_code': code, 'state': state, 'revision': 1}}, 'archives': []}
        key = 'tarnished-covenant-solo-session-v1' if mode == 'solo' else 'tarnished-covenant-session-v1'
        sess = {'runId': rid, 'joinCode': code, 'displayName': 'Chase'}
        ctx.add_init_script(f"if(!sessionStorage.getItem('seeded')){{localStorage.setItem('fakedb',{json.dumps(json.dumps(seed))});localStorage.setItem({json.dumps(key)},{json.dumps(json.dumps(sess))});sessionStorage.setItem('seeded','1');}}")
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto(f'http://localhost:{port}/tc/index.html'); pg.wait_for_timeout(1500)
        out['title'] = pg.evaluate("document.querySelector('#app').innerHTML")
        pg.locator('button:has-text("Continue")').nth(0).click(); pg.wait_for_timeout(1500)
        for scr, arg in SCREENS:
            js = {'sanctuary': f"uiScreen='sanctuary';tcSanctuaryPanelIndex={arg};renderRun()",
                  'encounter': f"uiScreen='encounter';tcEncounterPanelId=null;tcEncounterPanelIndex={arg};renderRun()",
                  'ledger': f"uiScreen='ledger';ledgerView='{arg}';renderRun()",
                  'build': "uiScreen='build';renderRun()", 'settings': "uiScreen='settings';renderRun()"}[scr]
            pg.evaluate(js); pg.wait_for_timeout(700)
            if scr == 'build':
                pg.evaluate(f"document.querySelector('[data-build-tab-pick=\"{arg}\"]')?.click()"); pg.wait_for_timeout(700)
            out[f'{scr}:{arg}'] = pg.evaluate("document.querySelector('#app').innerHTML")
        out['_writes'] = pg.evaluate("JSON.stringify(window.__writes)"); out['_errs'] = errs
        b.close()
    return out

def norm(s):
    s = re.sub(r'style="[^"]*"', '', s)
    s = re.sub(r'<strong>[A-Z][A-Z ]+</strong>', '<strong>NAME</strong>', s)  # random Chaos names in Dossiers
    return re.sub(r'\d{1,2}:\d{2}(:\d{2})?\s*(AM|PM)?', 'T', s)

def compare(path):
    st = json.load(open(path))
    solo = dict(st); solo['mode'] = 'solo'
    char = json.loads(json.dumps(st)); char['rules'] = {'theme': {'kind': 'character', 'chase': 'brute', 'morgan': 'ronin'}}
    bad = 0
    for name, state, mode in (('coop', st, 'coop'), ('solo', solo, 'solo'), ('character', char, 'coop')):
        for w, h in ((390, 844), (390, 680)):
            A = grab(8766, state, mode, w, h); B = grab(8765, state, mode, w, h)
            print(f'== {name} {w}x{h} writes live={A["_writes"]} new={B["_writes"]} errors live={A["_errs"]} new={B["_errs"]}')
            for k in A:
                if k.startswith('_'): continue
                a, b = norm(A[k]), norm(B[k])
                if a != b:
                    bad += 1
                    d = list(difflib.unified_diff(a.replace('><', '>\n<').split('\n'), b.replace('><', '>\n<').split('\n'), lineterm='', n=0))
                    print('  DIFF', k); print('\n'.join(x[:300] for x in d[2:14]))
    print('screens that differ:', bad)

if __name__ == '__main__':
    if sys.argv[1:2] == ['serve']: serve()
    elif sys.argv[1:2] == ['compare'] and len(sys.argv) > 2: compare(sys.argv[2])
    else: print(__doc__)
