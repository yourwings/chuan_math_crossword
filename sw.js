// 小川数字迷宫 - Service Worker 文件
// 用于实现离线缓存功能

const CACHE_NAME = 'chuan-math-crossword-v20-metro-interchange';
const CACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './number_guess/index.html',
  './number_guess/style.css',
  './number_guess/game.mjs',
  './number_guess/engine.mjs',
  './arithmetic_grid/index.html',
  './arithmetic_grid/game.js',
  './arithmetic_grid/initialize-game.js',
  './arithmetic_grid/style.css',
  './arithmetic_grid/debug-info.js',
  './sudoku/index.html',
  './sudoku/game.js',
  './sudoku/initialize-game.js',
  './sudoku/style.css',
  './sudoku/sudoku-generator.js',
  './mental_arithmetic/index.html',
  './mental_arithmetic/game.js',
  './mental_arithmetic/style.css',
  './game_24points/index.html',
  './game_24points/game.js',
  './game_24points/style.css'
];

// 安装 Service Worker
self.addEventListener('install', event => {
  console.log('Service Worker 正在安装...');
  
  // 预缓存核心资源
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('缓存打开');
        return cache.addAll(CACHE_ASSETS);
      })
      .then(() => self.skipWaiting())
  );
});

// 激活 Service Worker
self.addEventListener('activate', event => {
  console.log('Service Worker 已激活');
  
  // 清理旧缓存
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cache => {
          if (cache !== CACHE_NAME) {
            console.log('Service Worker: 清理旧缓存', cache);
            return caches.delete(cache);
          }
        })
      );
    })
  );
  return self.clients.claim();
});

// 拦截请求并从缓存提供资源
self.addEventListener('fetch', event => {
  // 信令服务请求及非 GET 请求不进入静态缓存。
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // 本机热更新时始终使用开发服务的最新文件。
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.pathname.includes('/metro_wander/')) return;
  // 首次配置 Worker 地址后即可生效，不被离线缓存中的空配置覆盖。
  if (url.pathname.endsWith('/metro_wander/room_config.mjs')) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }));
    return;
  }
  event.respondWith(
    caches.match(event.request)
      .then(response => {
        // 如果在缓存中找到匹配的资源，则返回缓存的版本
        if (response) {
          return response;
        }
        
        // 升级城市牌库后，不让浏览器的旧 HTTP 缓存再次填入新版本。
        return fetch(event.request, url.pathname.includes('/metro_wander/') ? { cache: 'reload' } : {})
          .then(response => {
            // 检查是否收到有效响应
            if (!response || response.status !== 200 || response.type !== 'basic') {
              return response;
            }
            
            // 克隆响应（因为响应流只能使用一次）
            const responseToCache = response.clone();
            
            // 将新资源添加到缓存
            caches.open(CACHE_NAME)
              .then(cache => {
                cache.put(event.request, responseToCache);
              });
              
            return response;
          });
      })
      .catch(() => {
        // 如果网络请求失败且缓存中没有匹配项，可以返回一个离线页面
        // 这里简单返回，实际应用中可以返回一个自定义的离线页面
        console.log('离线访问，无法加载资源');
      })
  );
});
