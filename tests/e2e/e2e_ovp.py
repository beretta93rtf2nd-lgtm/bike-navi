import os, sys, json, asyncio
_src=open(os.path.join(os.path.dirname(__file__),'e2e_native_search.py')).read(); exec(_src[:_src.index('async def main():')])
async def run(b, failing):
    ctx=await b.new_context(viewport={'width':390,'height':844}, service_workers='block')
    hosts=[]
    async def h(route):
        u=route.request.url
        if 'overpass' in u:
            hosts.append(u.split('/')[2])
            if any(f in u for f in failing): return await route.abort('connectionrefused')
        if 'nominatim' in u and 'bounded=1' in u:
            return await route.fulfill(json=[{"name":"ファミマ 生野店","display_name":"ファミマ 生野店, 生野区, 大阪市","lat":str(lat0+0.002),"lon":str(lng0)}])
        return await strict(route)
    await ctx.route('**/*', h); await ctx.add_init_script(INIT)
    pg=await ctx.new_page()
    await pg.goto(f'http://localhost:{PORT}/index.html'); await pg.wait_for_timeout(2500)
    await pg.click('#btnSearch'); await pg.click('#genres button:has-text("コンビニ")'); await pg.wait_for_timeout(2500)
    res=await pg.inner_text('#results'); idx=await pg.evaluate("localStorage.getItem('ovpIdx')")
    # 2回目は覚えたサーバーから
    hosts2_start=len(hosts)
    await pg.click('#genres button:has-text("トイレ")'); await pg.wait_for_timeout(2000)
    second=hosts[hosts2_start:]
    await ctx.close()
    return {'hostsTried':hosts[:hosts2_start],'secondSearchHosts':second,'ovpIdx':idx,'result':res.replace('\n',' | ')[:160]}
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=swiftshader','--enable-unsafe-swiftshader'])
        out={'primary_down':await run(b,['overpass-api.de']),'all_down':await run(b,['overpass'])}
        print(json.dumps(out,ensure_ascii=False,indent=1)); await b.close()
asyncio.run(main())
