import json, math, asyncio, sys
from playwright.async_api import async_playwright
sys.path.insert(0,'.')
import os
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))
LIB=os.path.join(ROOT,'www','lib')+'/'
CHROME=os.environ.get('CHROME') or None
PORT=os.environ.get('E2E_PORT','8766')
lat0,lng0=35.6812,139.7671
kx=111320*math.cos(lat0*math.pi/180)
def enc(pts):
    o='';pl=pg=0
    def e(v):
        v=~(v<<1) if v<0 else v<<1; s=''
        while v>=32: s+=chr((32|(v&31))+63); v>>=5
        return s+chr(v+63)
    for lng,lat in pts:
        a=round(lat*1e5);b=round(lng*1e5);o+=e(a-pl)+e(b-pg);pl,pg=a,b
    return o
p0=[lng0,lat0];p1=[lng0+400/kx,lat0];p2=[p1[0],lat0+250/110540]
osrm={"code":"Ok","routes":[{"geometry":enc([p0,p1,p2]),"distance":650,"duration":156,"legs":[{"steps":[
 {"name":"テスト通り","maneuver":{"location":p0,"type":"depart"}},
 {"name":"北通り","maneuver":{"location":p1,"type":"turn","modifier":"left"}},
 {"name":"","maneuver":{"location":p2,"type":"arrive"}}]}]}]}
style={"version":8,"sources":{"openmaptiles":{"type":"vector","url":"https://tiles.openfreemap.org/planet"}},"sprite":"https://tiles.openfreemap.org/sprites/ofm/ofm","layers":[{"id":"bg","type":"background","paint":{"background-color":"#e8ecef"}},{"id":"water","type":"fill","source":"openmaptiles","source-layer":"water","paint":{"fill-color":"#9cf"}}]}
tilejson={"tilejson":"3.0.0","tiles":["https://tiles.openfreemap.org/planet/t/{z}/{x}/{y}.pbf"],"maxzoom":14,"attribution":"OSM"}
TILES=[]
calls={'osrm':0,'nomi':0}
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
    if 'routing.openstreetmap.de' in u: calls['osrm']+=1; return await route.fulfill(json=osrm, headers={'access-control-allow-origin':'*'})
    if 'nominatim' in u: calls['nomi']+=1; return await route.fulfill(json=[{"name":"テスト駅","display_name":"テスト駅, 東京都","lat":str(p2[1]),"lon":str(p2[0])}], headers={'access-control-allow-origin':'*'})
    return await route.continue_()
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=swiftshader','--enable-unsafe-swiftshader'])
        ctx=await b.new_context(viewport={'width':390,'height':844}, geolocation={'latitude':lat0,'longitude':lng0,'accuracy':8}, permissions=['geolocation'], service_workers='block', locale='ja-JP')
        await ctx.route('**/*', handler)
        pg=await ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: m.type=='error' and errs.append(m.text))
        await pg.goto(f'http://localhost:{PORT}/index.html'); await pg.wait_for_timeout(2500)
        tracking=await pg.eval_on_selector('#btnLocate','e=>e.className')
        await pg.screenshot(path='s1_track.png')
        # 移動して追従を確認
        await ctx.set_geolocation({'latitude':lat0,'longitude':lng0+100/kx,'accuracy':8}); await pg.wait_for_timeout(1500)
        center=await pg.evaluate('1')
        await pg.click('#btnSearch'); await pg.fill('#q','テスト駅'); await pg.press('#q','Enter'); await pg.wait_for_timeout(800)
        await pg.click('#results button'); await pg.wait_for_timeout(1500)
        pv=await pg.inner_text('[data-s=preview]')
        await pg.screenshot(path='s2_preview.png')
        await pg.click('#go'); await pg.wait_for_timeout(800)
        # 曲がり角の 200m 手前(=200m地点)へ移動
        for x in (150,200):
            await ctx.set_geolocation({'latitude':lat0,'longitude':lng0+x/kx,'accuracy':8}); await pg.wait_for_timeout(1100)
        ban=await pg.inner_text('#banner'); stats=await pg.inner_text('[data-s=nav]')
        await pg.screenshot(path='s3_nav.png')
        # ルートを大きく外れる → 再検索
        before=calls['osrm']
        for i in range(4):
            await ctx.set_geolocation({'latitude':lat0-150/110540,'longitude':lng0+(210+i*3)/kx,'accuracy':8}); await pg.wait_for_timeout(1100)
        rer=calls['osrm']-before
        # 到着
        await ctx.set_geolocation({'latitude':p2[1],'longitude':p2[0],'accuracy':8}); await pg.wait_for_timeout(1500)
        sheet=await pg.evaluate("[...document.querySelectorAll('#sheet [data-s]')].filter(e=>!e.hidden).map(e=>e.dataset.s)")
        await pg.click('#dataChip'); await pg.wait_for_timeout(300); await pg.screenshot(path='s4_data.png')
        print(json.dumps({'locate':tracking,'preview':pv,'banner':ban,'nav':stats,'reroutes':rer,'calls':calls,'sheetAfterArrive':sheet,'errors':errs},ensure_ascii=False,indent=1))
        await b.close()
asyncio.run(main())
