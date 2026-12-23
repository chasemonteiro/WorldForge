"""Real touch gestures against the sandbox build (not part of the app).

  python3 tools/sandbox/sandbox.py serve
  python3 tools/sandbox/gestures.py STATE      # STATE: a saved copy of a run's state JSON

Drives Chromium's touch input (trusted touch events) on the Encounter pages and
a Build picker sheet, and checks that pages scroll natively one page at a time,
nudges snap back, vertical drags scroll, tab taps scroll, and sheets drag closed. Never point this at the live room.
"""
import json, os, sys
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', '/opt/pw-browsers')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sandbox as S
from playwright.sync_api import sync_playwright

ACTIVE = "[...document.querySelectorAll('.tc-encounter-tabs button')].findIndex(b=>b.classList.contains('active'))"
SL = "document.querySelector('.tc-encounter-track').scrollLeft"

def line(x0, y0, x1, y1, n): return [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) for i in range(n + 1)]

def main(path):
    state = json.load(open(path))
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        def route(r):
            u = r.request.url
            if 'supabase-js' in u: return r.fulfill(status=200, content_type='application/javascript', body=S.FAKE)
            if u.startswith('http://localhost'): return r.continue_()
            return r.abort()
        ctx.route('**/*', route)
        seed = {'runs': {'coop-1': {'id': 'coop-1', 'join_code': 'K3G7MY', 'state': state, 'revision': 1}}, 'archives': []}
        sess = {'runId': 'coop-1', 'joinCode': 'K3G7MY', 'displayName': 'Chase'}
        ctx.add_init_script(f"if(!sessionStorage.getItem('seeded')){{localStorage.setItem('fakedb',{json.dumps(json.dumps(seed))});localStorage.setItem('tarnished-covenant-session-v1',{json.dumps(json.dumps(sess))});sessionStorage.setItem('seeded','1')}}")
        pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://localhost:8765/tc/index.html'); pg.wait_for_timeout(1800)
        pg.locator('button:has-text("Continue")').nth(0).click(); pg.wait_for_timeout(1500)
        cdp = ctx.new_cdp_session(pg)
        def touch(kind, pts): cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y} for x, y in pts]})
        def drag(pts, dt=16, end=True):
            touch('touchStart', pts[:1])
            for pt in pts[1:]: pg.wait_for_timeout(dt); touch('touchMove', [pt])
            if end: touch('touchEnd', [])
        results = []
        def check(name, ok): results.append((name, bool(ok))); print(('PASS ' if ok else 'FAIL ') + name)
        pg.evaluate("uiScreen='encounter';tcEncounterPanelId=null;tcEncounterPanelIndex=0;renderRun()"); pg.wait_for_timeout(900)
        w = pg.evaluate("document.querySelector('.tc-encounter-track').clientWidth")
        drag(line(330, 450, 130, 450, 12), dt=20, end=False)
        check('page follows the finger (native scroll)', pg.evaluate(SL) > 100)
        touch('touchEnd', []); pg.wait_for_timeout(1300)
        check('long drag turns one page', pg.evaluate(ACTIVE) == 1 and abs(pg.evaluate(SL) - w) < 2)
        drag(line(340, 450, 40, 450, 5), dt=8); pg.wait_for_timeout(1500)
        check('hard fling turns only one page', pg.evaluate(ACTIVE) == 2 and abs(pg.evaluate(SL) - 2 * w) < 2)
        drag(line(150, 450, 200, 450, 6), dt=60); pg.wait_for_timeout(1300)
        check('small slow nudge snaps back', pg.evaluate(ACTIVE) == 2 and abs(pg.evaluate(SL) - 2 * w) < 2)
        drag(line(200, 600, 205, 350, 10)); pg.wait_for_timeout(1000)
        check('vertical drag does not turn', pg.evaluate(ACTIVE) == 2)
        pg.locator('.tc-encounter-tabs button').nth(0).click(); pg.wait_for_timeout(1300)
        check('tab tap scrolls to its page', pg.evaluate(ACTIVE) == 0 and pg.evaluate(SL) < 2)
        pg.evaluate("uiScreen='build';renderRun()"); pg.wait_for_timeout(800)
        pg.evaluate("document.querySelector('[data-build-tab-pick=\"gear\"]')?.click()"); pg.wait_for_timeout(600)
        pg.evaluate("document.querySelector('[data-socket-kind]').click()"); pg.wait_for_timeout(700)
        top = pg.evaluate("Math.round(document.querySelector('.tc-pick-sheet').getBoundingClientRect().top)")
        drag(line(200, top + 20, 200, top + 110, 10), dt=50); pg.wait_for_timeout(800)
        check('slow sheet drag snaps back', pg.evaluate("!!document.querySelector('.tc-pick-sheet-wrap.open')"))
        drag(line(200, top + 20, 200, top + 170, 4), dt=8); pg.wait_for_timeout(900)
        check('flick closes the sheet', not pg.evaluate("!!document.querySelector('.tc-pick-sheet-wrap')"))
        check('no page errors', not errs)
        b.close()
    sys.exit(0 if all(ok for _, ok in results) else 1)

if __name__ == '__main__':
    main(sys.argv[1])
