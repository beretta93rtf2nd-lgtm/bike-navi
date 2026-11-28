import os, sys, json, asyncio
exec(open(os.path.join(os.path.dirname(__file__),'e2e.py')).read().split('async def main')[0])
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=swiftshader','--enable-unsafe-swiftshader'])
        out={}
        for mode in ['before_fix_sim','native_sim']:
            ctx=await b.new_context(viewport={'width':390,'height':844}, service_workers='block')
            await ctx.route('**/*', handler)
            # Android の native-bridge.js が作る状態を再現(registerPlugin は無い)
            await ctx.add_init_script("window.androidBridge={postMessage(){}};window.Capacitor={isNativePlatform:()=>true,Plugins:{},getPlatform:()=>'android'};")
            pg=await ctx.new_page(); errs=[]
            pg.on('pageerror', lambda e, errs=errs: errs.append(str(e)))
            if mode=='before_fix_sim':
                await ctx.route('**/lib/capacitor.js', lambda r: r.fulfill(body='/* old build: not included */', content_type='application/javascript'))
            await pg.goto(f'http://localhost:{PORT}/index.html'); await pg.wait_for_timeout(3000)
            await pg.click('#btnSearch', timeout=3000)
            searchOpened = not await pg.is_hidden('#top')
            layers = await pg.evaluate("(()=>{const c=document.querySelector('.maplibregl-canvas');return !!c})()")
            routeLayer = TILES[:]
            out[mode]={'searchOpens':searchOpened,'mapCanvas':layers,'tilesRequested':len(TILES),'pageErrors':errs[:3],'shownErrs':await pg.evaluate('window.__errs')}
            TILES.clear(); await ctx.close()
        print(json.dumps(out,ensure_ascii=False,indent=1)); await b.close()
asyncio.run(main())
