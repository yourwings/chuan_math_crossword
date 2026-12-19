// Only cache this project's static files. Never replay a previous room config.
const CACHE_NAME='chuan-math-crossword-v28-dessert'
const CACHE_ASSETS=[
 './','./index.html','./manifest.json','./birthday_checker.js',
 './shared/adventure.svg','./shared/catalog.mjs','./shared/hall.css','./shared/hall.mjs',
 './shared/pictures.mjs','./shared/play.css','./shared/play.mjs','./shared/round.mjs',
 './go_one_stroke/levels.mjs','./shared/practice.mjs','./shared/util.mjs',
 './chengyu_chain/bank.mjs','./pinyin_game/bank.mjs',
 './dessert_master/board.mjs','./dessert_master/recipes.mjs','./dessert_master/art.mjs',
 ...['dessert_master','arithmetic_grid','go_one_stroke','count_shapes','match_math','tangram','pinyin_game','chengyu_chain','mental_arithmetic','chuan_grocery_store','find_numbers','sliding_puzzle'].flatMap(dir=>
   ['index.html','style.css','game.js','engine.mjs'].map(file=>'./'+dir+'/'+file)),
 './number_guess/index.html','./number_guess/style.css','./number_guess/game.mjs','./number_guess/engine.mjs',
 './sudoku/index.html','./sudoku/game.js','./sudoku/style.css','./sudoku/sudoku-generator.js',
 './game_24points/index.html','./game_24points/game.js','./game_24points/engine.mjs','./game_24points/style.css'
]
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE_NAME)
  await cache.addAll(CACHE_ASSETS.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'})))
  await self.skipWaiting()
 })())
})
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  for(const name of await caches.keys()){
   if(name.startsWith('chuan-math-crossword-')&&name!==CACHE_NAME)await caches.delete(name)
  }
  await self.clients.claim()
 })())
})
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url)
 if(req.method!=='GET'||url.origin!==self.location.origin||
    ['localhost','127.0.0.1','[::1]'].includes(url.hostname))return
 if(url.pathname.endsWith('/metro_wander/room_config.mjs')){
  event.respondWith(fetch(req,{cache:'no-store'}))
  return
 }
 if(!/\/(?:[^/]+\.(?:html|m?js|css|svg|png|webmanifest|woff2?)|manifest\.json)?$/i.test(url.pathname))return
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE_NAME)
  const cached=await cache.match(req)
  if(cached)return cached
  try{
   const response=await fetch(req,{cache:'reload'})
   if(response.ok&&response.status===200&&response.type==='basic'){
    await cache.put(req,response.clone()).catch(()=>{})
   }
   return response
  }catch{
   return req.mode==='navigate'
    ?new Response('暂时离线，请联网后再打开这个游戏。',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}})
    :Response.error()
  }
 })())
})
