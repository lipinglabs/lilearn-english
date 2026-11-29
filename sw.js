/* ============================================================
   英语冒险 Service Worker
   ------------------------------------------------------------
   作用有三个，缺一不可：
   1. 让 Android Chrome 认为本站是「可安装应用」——没有 SW 时
      「添加到主屏幕」只会生成一个普通书签，点开仍然带地址栏；
   2. 断网也能玩：外壳与语音全部可离线；
   3. 让「更新包」能被发现：素材清单走 network-first，否则永远看不到新版本。

   缓存分工（重要，别混）：
   - CACHE（lilearn-vN）       外壳：index.html / 样式 / 岛脚本 / 图标
   - VOICE_PACK（不随版本删）   语音分块 45MB，由页面里的 assetPack 预装器写入
   SW 自己绝不再缓存一份语音块，否则体积直接翻倍。
   ============================================================ */

var CACHE = 'lilearn-v26';
var VOICE_PACK = 'lilearn-voice-pack';
var SHELL = [
  './',
  './index.html',
  './manifest.json',
  './pack/manifest.json',
  './style.css',
  './skin-live.css',
  './motion.css',
  './motion-b.css',
  './levels/island-01.js',
  './levels/island-02.js',
  './levels/island-03.js',
  './levels/island-04.js',
  './levels/island-05.js',
  './levels/island-06.js',
  './levels/island-07.js',
  './levels/island-08.js',
  './levels/island-09.js',
  './levels/island-10.js',
  './levels/island-11.js',
  './levels/island-12.js',
  './levels/island-13.js',
  /* 语音索引 + 公共语音随 SW 预缓存（0.75MB），其余分块由预装器负责 */
  './voice/chunks/index.js',
  './voice/chunks/core.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      /* 单个资源失败不能连累整个安装（例如图标还没部署） */
      return Promise.all(SHELL.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () { });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        /* 语音包必须放行：45MB 下载不易，不能因为换版本号就删掉 */
        return (k === CACHE || k === VOICE_PACK) ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

/** 联网优先：拿到新的就存一份，断网回落到缓存 */
function netFirst(req, jsonFallback) {
  return fetch(new Request(req.url, { cache: 'reload' })).then(function (res) {
    if (res && res.status === 200) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () { });
    }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      if (jsonFallback) {
        return new Response('{}', { headers: { 'Content-Type': 'application/json' } });
      }
      return caches.match('./index.html');
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;

  var url = new URL(req.url);
  // 只接管本站资源：GitHub API（云存档）等跨域请求一律放行，不缓存
  if (url.origin !== self.location.origin) return;

  /* 素材清单：必须联网优先。若被 cache-first 卡在旧副本，客户端永远算不出
     「哪几块变了」，更新包就永远发不下去。 */
  if (/\/pack\/manifest\.json$/.test(url.pathname)) {
    e.respondWith(netFirst(req, true));
    return;
  }

  var isDoc = req.mode === 'navigate' ||
    /\/(index\.html)?$/.test(url.pathname) ||
    /\/manifest\.json$/.test(url.pathname);

  if (isDoc) {
    e.respondWith(netFirst(req, false));
    return;
  }

  /* 语音分块索引决定「哪句语音住在哪个分块」。它一旦被 cache-first 卡住，
     就算新分块已经部署，页面仍会去下错的分块、或补加载找不到 key —— 表现就是
     「进去没声音」。索引只有 40KB，联网时永远拿最新，断网才回落缓存。 */
  if (/\/voice\/chunks\/index\.js$/.test(url.pathname)) {
    e.respondWith(netFirst(req, true));
    return;
  }

  /* 语音分块：页面里的 assetPack 已经把内容写进 lilearn-voice-pack，
     SW 再存一份会让 45MB 变 90MB。这里只做离线兜底——命中就返，不命中走网络，
     不写自己的缓存。 */
  if (/\/voice\/chunks\//.test(url.pathname)) {
    e.respondWith(
      caches.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        return fetch(req).catch(function () {
          return new Response('', { status: 503 });
        });
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () { });
        }
        return res;
      });
    })
  );
});
