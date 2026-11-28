import os, sys
import json, math, asyncio
from playwright.async_api import async_playwright
exec(open(os.path.join(os.path.dirname(__file__),'e2e.py')).read().split('calls={')[0].split('from playwright')[1].split('\n',1)[1])  # reuse helpers/osrm/style
calls={'osrm':0,'nomi':0,'ovp':[]}
def at(dx,dy): return (lng0+dx/kx, lat0+dy/110540)
async def handler(route):
    u=route.request.url
    if 'unpkg.com' in u:
        f='maplibre-gl.css' if u.endswith('.css') else 'maplibre-gl.js'
        return await route.fulfill(path=LIB+f, content_type='text/css' if f.endswith('css') else 'application/javascript')
    if '/styles/liberty' in u: return await route.fulfill(json=style)
    if u.rstrip('/').endswith('/planet'): return await route.fulfill(json=tilejson)
    if '/sprites/' in u:
        if u.endswith('.json'): return await route.fulfill(json={})
        return await route.fulfill(path=os.path.join(ROOT,'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png'), content_type='image/png')
    if 'openfreemap' in u: TILES.append(u); return await route.fulfill(status=204, body='')
    if 'routing.openstreetmap.de' in u: calls['osrm']+=1; return await route.fulfill(json=osrm)
    if 'nominatim' in u:
        calls['nomi']+=1
        far=at(3000,0); near=at(300,0)
        return await route.fulfill(json=[{"name":"遠い駅","display_name":"遠い駅, A, B","lat":str(far[1]),"lon":str(far[0])},{"name":"近い駅","display_name":"近い駅, A","lat":str(near[1]),"lon":str(near[0])}])
    if 'overpass' in u:
        calls['ovp'].append(route.request.post_data)
        a=at(800,0); b=at(0,200); c=at(500,500)
        return await route.fulfill(json={"elements":[
          {"type":"node","id":1,"lat":a[1],"lon":a[0],"tags":{"name":"麺屋A","cuisine":"ramen"}},
          {"type":"way","id":2,"center":{"lat":b[1],"lon":b[0]},"tags":{"name":"らーめんB"}},
          {"type":"node","id":3,"lat":c[1],"lon":c[0],"tags":{"name":"中華そばC"}},
          {"type":"node","id":4,"lat":c[1],"lon":c[0]+0.001,"tags":{"name":"D"}},
          {"type":"node","id":5,"lat":c[1],"lon":c[0]+0.002,"tags":{}}]})
    return await route.continue_()
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=swiftshader','--enable-unsafe-swiftshader'])
        ctx=await b.new_context(viewport={'width':390,'height':844}, geolocation={'latitude':lat0,'longitude':lng0,'accuracy':8}, permissions=['geolocation'], service_workers='block', accept_downloads=True)
        await ctx.route('**/*', handler)
        pg=await ctx.new_page(); errs=[]; out={}
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: m.type=='error' and errs.append(m.text))
        await pg.goto(f'http://localhost:{PORT}/index.html'); await pg.wait_for_timeout(2500)
        out['searchHiddenAtStart']=await pg.is_hidden('#top')
        await pg.click('#btnSearch'); await pg.wait_for_timeout(200)
        out['genres']=await pg.inner_text('#genres')
        await pg.click('#genres button:has-text("飲食店")'); await pg.wait_for_timeout(200)
        out['sub']=await pg.inner_text('#subgenres')
        await pg.click('#subgenres button:has-text("ラーメン")'); await pg.wait_for_timeout(500)
        out['gcard']=await pg.inner_text('#results .gcard p')
        await pg.click('#results button:has-text("アプリ内で検索")'); await pg.wait_for_timeout(800)
        out['ramen']=await pg.eval_on_selector_all('#results button', 'bs=>bs.map(b=>b.innerText.replace(/\\n/g," / "))')
        await pg.screenshot(path='t1_genre.png')
        await pg.fill('#q','駅'); await pg.press('#q','Enter'); await pg.wait_for_timeout(800)
        out['name']=await pg.eval_on_selector_all('#results button', 'bs=>bs.map(b=>b.innerText.replace(/\\n/g," / "))')
        await pg.click('#closeSearch'); out['searchClosed']=await pg.is_hidden('#top')
        # 記録開始 → 東へ 7km/h で30秒、28.8km/h で20秒
        await pg.click('#btnRec'); await pg.click('#recStart'); await pg.wait_for_timeout(300)
        x=0; zooms=[]
        for i in range(12):
            x+=2; await ctx.set_geolocation({'latitude':lat0,'longitude':lng0+x/kx,'accuracy':8}); await pg.wait_for_timeout(1000)
        zooms.append(json.loads(await pg.evaluate("localStorage.getItem('view')"))['z'])
        for i in range(10):
            x+=8; await ctx.set_geolocation({'latitude':lat0,'longitude':lng0+x/kx,'accuracy':8}); await pg.wait_for_timeout(1000)
        await pg.wait_for_timeout(1200)
        zooms.append(json.loads(await pg.evaluate("localStorage.getItem('view')"))['z'])
        out['zoomSlowFast']=zooms; out['movedMeters']=x
        out['meter']=await pg.inner_text('#meter')
        await pg.screenshot(path='t2_rec.png')
        # 再読み込みしても下書きが残る
        await pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        await pg.wait_for_timeout(500)
        out['tilesBeforeReload']=len(TILES); n0=len(TILES)
        await pg.reload(); await pg.wait_for_timeout(3000)
        out['newTileFetchesAfterReload']=len(TILES)-n0; out['stats']=await pg.evaluate("localStorage.getItem('stats')")
        out['afterReload']=await pg.inner_text('#meter')
        await pg.click('#btnRec'); await pg.wait_for_timeout(300)
        await pg.click('#recStop'); await pg.wait_for_timeout(800)
        out['list']=await pg.inner_text('#trackList')
        await pg.screenshot(path='t3_list.png')
        async with pg.expect_download() as dl:
            await pg.click('#trackList button:has-text("GPX")')
        d=await dl.value; p=await d.path(); g=open(p).read()
        out['gpx']=[d.suggested_filename, g.count('<trkpt'), g.count('<trkseg>')]
        await pg.click('#trackList button:has-text("地図に表示")'); await pg.wait_for_timeout(900)
        out['trackBar']=await pg.inner_text('#trackBar')
        await pg.screenshot(path='t4_track.png')
        out['ovpQueryHasRadius1000']='around%3A1000' in calls['ovp'][0] or 'around:1000' in calls['ovp'][0]
        out['ovpCalls']=len(calls['ovp']); out['errors']=errs
        print(json.dumps(out,ensure_ascii=False,indent=1)); await b.close()
asyncio.run(main())
