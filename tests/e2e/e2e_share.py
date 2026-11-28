import os, sys, json, asyncio
_src=open(os.path.join(os.path.dirname(__file__),'e2e2.py')).read(); exec(_src[:_src.index('async def main():')])
SHARE = {'text': None}
INIT = """
window.__opened=[]; window.__share=%s; window.__head=%s; window.__page=%s;
window.androidBridge={postMessage(){}};
window.Capacitor={isNativePlatform:()=>true,Plugins:{},getPlatform:()=>'android',
 PluginHeaders:[{name:'CapacitorHttp',methods:[{name:'request',rtype:'promise'}]},
   {name:'AppLauncher',methods:[{name:'openUrl',rtype:'promise'}]},
   {name:'ShareIn',methods:[{name:'getPending',rtype:'promise'},{name:'addListener',rtype:'callback'}]}],
 nativeCallback:()=> 'cb1',
 nativePromise:async(plugin,method,o)=>{
   if(plugin==='AppLauncher'){ window.__opened.push(o.url); return {completed:true}; }
   if(plugin==='ShareIn'){ const s=window.__share; window.__share=null; return s||{}; }
   if(o.method==='GET' && /google\.com\/maps/.test(o.url)){ return {status:200,data:window.__page||'',headers:{},url:o.url}; }
   if(o.method==='HEAD'){ return {status:200,data:'',headers:{},url:window.__head}; }
   const h={}; for(const k in (o.headers||{})){ h[k.toLowerCase()==='user-agent'?'X-Sim-UA':k]=o.headers[k]; }
   const r=await fetch(o.url,{method:o.method,headers:h,body:o.data});
   const t=await r.text(); let d=t; try{d=JSON.parse(t)}catch(e){}
   return {status:r.status,data:d,headers:{},url:o.url};
 }};
"""
gsi=[]
async def h2(route):
    u=route.request.url
    if 'msearch.gsi.go.jp' in u:
        gsi.append(u); return await route.fulfill(json=[{"geometry":{"coordinates":[135.531,34.662],"type":"Point"},"type":"Feature","properties":{"title":"大阪府大阪市生野区"}}])
    return await handler(route)
async def run(b, share, label, page='', head='https://www.google.com/maps/place/X/@34.66,135.53,17z/data=!4m6!3m5!8m2!3d34.6612!4d135.5321'):
    ctx=await b.new_context(viewport={'width':390,'height':844}, service_workers='block', geolocation={'latitude':lat0,'longitude':lng0,'accuracy':8}, permissions=['geolocation'])
    await ctx.route('**/*', h2); await ctx.add_init_script(INIT % (json.dumps(share), json.dumps(head), json.dumps(page)))
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(f'http://localhost:{PORT}/index.html'); await pg.wait_for_timeout(5500)
    out={'sheet':await pg.evaluate("[...document.querySelectorAll('#sheet [data-s]')].filter(e=>!e.hidden).map(e=>e.dataset.s)[0]"),
         'pickInfo':await pg.inner_text('#pickInfo')}
    if not await pg.is_hidden('#mdMsg'):
        out['dialog']=await pg.inner_text('#msgBody'); await pg.click('#msgBtns button')
    if out['sheet']=='pick':
        await pg.click('#pickGo'); await pg.wait_for_timeout(1500)
        out['afterGo']=await pg.inner_text('[data-s=preview]')
    # ジャンル → Googleマップ
    await pg.click('#btnSearch'); await pg.click('#genres button:has-text("飲食店")'); await pg.click('#subgenres button:has-text("ラーメン")'); await pg.wait_for_timeout(600)
    out['opened']=await pg.evaluate('window.__opened')
    out['card']=await pg.inner_text('#results .gcard p')
    await pg.click('#results button:has-text("アプリ内で検索")'); await pg.wait_for_timeout(1500)
    out['backup']=(await pg.inner_text('#results'))[:60].replace('\n',' | ')
    out['gsi']=len(gsi); out['errors']=errs[:3]
    await ctx.close(); gsi.clear(); return out
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME, args=['--use-gl=swiftshader','--enable-unsafe-swiftshader'])
        res={}
        res['share_with_redirect']=await run(b, {'text':'麺屋 一番\n〒544-0001 大阪府大阪市生野区新今里1-2-3\n★4.1 · ラーメン屋\nhttps://maps.app.goo.gl/AbC','subject':''}, 'a')
        res['url_only_no_coords']=await run(b, {'text':'https://maps.app.goo.gl/XyZ','subject':''}, 'b', head='https://www.google.com/maps?q=%E9%BA%BA%E5%B1%8B+%E4%B8%80%E7%95%AA,+%E3%80%92544-0001+%E5%A4%A7%E9%98%AA%E5%BA%9C%E5%A4%A7%E9%98%AA%E5%B8%82%E7%94%9F%E9%87%8E%E5%8C%BA%E6%96%B0%E4%BB%8A%E9%87%8C1-2-3&ftid=0x1')
        res['url_only_place_page']=await run(b, {'text':'https://maps.app.goo.gl/g3UMQM36LVz6HtBw7','subject':''}, 'c',
            head='https://www.google.com/maps/place/%E3%82%BB%E3%83%96%E3%83%B3-%E3%82%A4%E3%83%AC%E3%83%96%E3%83%B3+%E7%94%9F%E9%87%8E%E5%BA%97/data=!4m2!3m1!1s0x6000e0:0x1?entry=gps',
            page='<html><meta content="https://maps.google.com/maps/api/staticmap?center=34.6612%2C135.5321&amp;zoom=17" itemprop="image"></html>')
        res['url_only_nothing']=await run(b, {'text':'https://maps.app.goo.gl/zzz','subject':''}, 'd', head='https://www.google.com/maps/place//data=!4m2', page='<html></html>')
        res['real_case_address_path']=await run(b, {'text':'https://maps.app.goo.gl/KNFUcSpy9Y6Cgx7n6','subject':''}, 'e',
            head='https://www.google.com/maps/place/%E3%80%92544-0005+%E5%A4%A7%E9%98%AA%E5%BA%9C%E5%A4%A7%E9%98%AA%E5%B8%82%E7%94%9F%E9%87%8E%E5%8C%BA%E4%B8%AD%E5%B7%9D%EF%BC%92%E4%B8%81%E7%9B%AE%EF%BC%98%E2%88%92%EF%BC%91%EF%BC%94/data=!4m2!3m1!1s0x6000:0x1',
            page='<html><meta content="にんにくらーめん天洋 大池橋店 · 〒544-0005" property="og:title"></html>')
        print(json.dumps(res,ensure_ascii=False,indent=1)); await b.close()
asyncio.run(main())
