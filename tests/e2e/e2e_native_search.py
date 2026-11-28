import os, sys, json, asyncio
exec(open(os.path.join(os.path.dirname(__file__),'e2e2.py')).read().split('async def main')[0])
INIT = """
window.androidBridge={postMessage(){}};
window.Capacitor={isNativePlatform:()=>true,Plugins:{},getPlatform:()=>'android',
 PluginHeaders:[{name:'CapacitorHttp',methods:[{name:'request',rtype:'promise'}]}],
 nativePromise:async(plugin,method,o)=>{
   const h={}; for(const k in (o.headers||{})){ h[k.toLowerCase()==='user-agent'?'X-Sim-UA':k]=o.headers[k]; }
   const r=await fetch(o.url,{method:o.method,headers:h,body:o.data});
   const t=await r.text(); let d=t; try{d=JSON.parse(t)}catch(e){}
   return {status:r.status,data:d,headers:{},url:o.url};
 }};
"""
orig=handler
async def strict(route):
    u=route.request.url
    if ('nominatim' in u or 'overpass' in u or 'routing.openstreetmap' in u):
        ua=route.request.headers.get('x-sim-ua','')
        if 'BikeNavi' not in ua: return await route.fulfill(status=403, body='blocked: identify your app')
    return await orig(route)
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=swiftshader','--enable-unsafe-swiftshader'])
        ctx=await b.new_context(viewport={'width':390,'height':844}, service_workers='block')
        await ctx.route('**/*', strict); await ctx.add_init_script(INIT)
        pg=await ctx.new_page(); out={}
        await pg.goto(f'http://localhost:{PORT}/index.html'); await pg.wait_for_timeout(3000)
        await pg.click('#btnSearch'); await pg.fill('#q','駅'); await pg.press('#q','Enter'); await pg.wait_for_timeout(1200)
        out['name']=await pg.inner_text('#results')
        await pg.click('#genres button:has-text("コンビニ")'); await pg.wait_for_timeout(1200)
        out['genre']=await pg.inner_text('#results')
        await pg.click('#results button >> nth=0'); await pg.wait_for_timeout(1500)
        out['routePreview']=await pg.inner_text('[data-s=preview]')
        out['ovpBody']=calls['ovp'][0][:60] if calls['ovp'] else None
        print(json.dumps(out,ensure_ascii=False,indent=1)); await b.close()
asyncio.run(main())
