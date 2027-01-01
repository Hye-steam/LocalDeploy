/**
 * window.Native shim for the bundled novel/image-gen WebView module
 * (android/app/src/main/assets/novel, copied from the old LocalDeploy
 * novel_studio web assets). The web code (js/bridge.js) expects a
 * synchronous Native.* interface; this shim provides it:
 *
 * - fs*: synchronous virtual filesystem on top of localStorage.
 *   Files live under `nsfs:<path>` as JSON {t: mtime, c: content, b?: 1}
 *   (b=1 means content is base64 binary, e.g. generated images).
 *   Explicit directories are kept in the `nsdirs` registry; other
 *   directories are derived from file paths.
 * - httpRequest/httpStream/httpCancel, llamaComplete/llamaStopGen,
 *   toast/openUrl, engine probing: posted to React Native via
 *   ReactNativeWebView.postMessage; RN answers by injecting calls to
 *   window.__nsHttpResult / __nsStream / __nsStreamEnd /
 *   __nsLlamaToken / __nsLlamaResult (the callbacks bridge.js defines).
 * - llamaStatus/engineStatus are synchronous in the old interface, so
 *   they return a cache that RN keeps fresh (window.__nsLlamaCache /
 *   __nsEngineCache) and trigger a throttled refresh post.
 * - downloader: downloadFile/downloadCancel/deleteLocalFile post to RN,
 *   which runs the native DownloadEngine (hf-mirror -> ModelScope ->
 *   huggingface.co fallback) into app-external NovelStudio/models and
 *   injects window.__nsDownloadProgress + a real local-models cache
 *   (window.__nsSetLocalModelsCache) for listLocalModels.
 * - Everything else (kengine, mlkit, apiServer, speech, pickers)
 *   returns safe defaults / clear errors instead of undefined.
 *
 * Known limit: localStorage in Android WebView is capped (~5-10MB per
 * origin depending on device), so book text is fine but many generated
 * images (stored base64, +33%) will hit the quota; writes then fail
 * with a toast instead of corrupting existing data.
 */
export const NATIVE_SHIM_JS = `
(function () {
  if (window.Native) return;
  function post(o) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch (e) {}
  }

  // ---------- virtual filesystem (localStorage) ----------
  var PREFIX = 'nsfs:';
  var DIRS_KEY = 'nsdirs';
  function norm(p) {
    p = String(p == null ? '' : p).replace(/\\\\/g, '/');
    if (p.charAt(0) !== '/') p = '/' + p;
    p = p.replace(/\\/+/g, '/').replace(/\\/+$/, '');
    return p || '/';
  }
  function readEntry(p) {
    try {
      var v = localStorage.getItem(PREFIX + norm(p));
      return v ? JSON.parse(v) : null;
    } catch (e) { return null; }
  }
  function writeEntry(p, entry) {
    try {
      localStorage.setItem(PREFIX + norm(p), JSON.stringify(entry));
      return true;
    } catch (e) {
      post({type: 'toast', msg: '本地存储空间不足，保存失败（小说数据存在 WebView localStorage，图片较多时会满）'});
      return false;
    }
  }
  function allFiles() {
    var out = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf(PREFIX) === 0) out.push(k.slice(PREFIX.length));
    }
    return out;
  }
  function readDirs() {
    try { return JSON.parse(localStorage.getItem(DIRS_KEY) || '[]'); } catch (e) { return []; }
  }
  function writeDirs(dirs) {
    try { localStorage.setItem(DIRS_KEY, JSON.stringify(dirs)); } catch (e) {}
  }
  function isDir(p) {
    p = norm(p);
    if (p === '/') return true;
    if (readDirs().indexOf(p) >= 0) return true;
    var pre = p + '/';
    return allFiles().some(function (f) { return f.indexOf(pre) === 0; });
  }
  function entrySize(e) {
    if (!e || !e.c) return 0;
    if (e.b) return Math.floor(e.c.length * 3 / 4);
    try { return unescape(encodeURIComponent(e.c)).length; } catch (err) { return e.c.length; }
  }
  function fsList(path) {
    var dir = norm(path);
    var pre = dir === '/' ? '/' : dir + '/';
    var children = {};
    function addChild(rest, isDirChild, size, mtime) {
      var name = rest.split('/')[0];
      if (!name) return;
      var cur = children[name];
      if (!cur) {
        children[name] = {name: name, isDir: isDirChild, size: size || 0, mtime: mtime || 0};
      } else {
        if (isDirChild) cur.isDir = true;
        if ((mtime || 0) > cur.mtime) cur.mtime = mtime;
        if (!cur.isDir && size) cur.size = size;
      }
    }
    allFiles().forEach(function (f) {
      if (f.indexOf(pre) !== 0) return;
      var rest = f.slice(pre.length);
      var e = readEntry(f);
      addChild(rest, rest.indexOf('/') >= 0, entrySize(e), e ? e.t : 0);
    });
    readDirs().forEach(function (d) {
      if (d.indexOf(pre) !== 0 || d === dir) return;
      addChild(d.slice(pre.length), true, 0, 0);
    });
    return JSON.stringify(Object.keys(children).map(function (k) { return children[k]; }));
  }
  function movePrefix(from, to, copy) {
    from = norm(from); to = norm(to);
    var moved = false;
    allFiles().forEach(function (f) {
      if (f === from || f.indexOf(from + '/') === 0) {
        var e = readEntry(f);
        if (e && writeEntry(to + f.slice(from.length), e)) {
          moved = true;
          if (!copy) localStorage.removeItem(PREFIX + f);
        }
      }
    });
    var dirs = readDirs();
    var next = [];
    dirs.forEach(function (d) {
      if (d === from || d.indexOf(from + '/') === 0) {
        next.push(to + d.slice(from.length));
        moved = true;
        if (!copy) return;
      }
      next.push(d);
    });
    writeDirs(next);
    return moved;
  }

  // ---------- status caches (sync interface, async refresh) ----------
  var llamaCache = window.__nsLlamaCache || {running: false, libAvailable: true, modelName: '', lastError: '请先到「模型」页加载模型'};
  var engineCache = {running: true, builtin: true, type: 'sd15', lastError: '', log: '内置生图引擎就绪（Anima-cpu / SdMnn），APP 内直接生图'};
  var lastLlamaQuery = 0;
  var localModelsCache = {};
  var lastListQuery = 0;
  window.__nsSetLocalModelsCache = function (obj) {
    localModelsCache = obj || {};
  };
  function requestLocalModels() {
    var now = Date.now();
    if (now - lastListQuery < 3000) return;
    lastListQuery = now;
    post({type: 'listLocalModels'});
  }
  function cachedLocalFile(path) {
    var p = norm(path);
    var dirs = Object.keys(localModelsCache);
    for (var i = 0; i < dirs.length; i++) {
      var list = localModelsCache[dirs[i]] || [];
      for (var j = 0; j < list.length; j++) {
        if (list[j] && list[j].path === p && !list[j].isPart) return list[j];
      }
    }
    return null;
  }
  window.__nsSetLlamaCache = function (obj) { llamaCache = obj || llamaCache; };
  window.__nsSetEngineCache = function (obj) { engineCache = obj || engineCache; };
  function probeEngine(port, announce) {
    // 内置 SdMnn 引擎：无需探测外部服务，状态恒就绪（模型由引擎页自动识别）。
    engineCache = {running: true, builtin: true, type: 'sd15', lastError: '', log: '内置生图引擎就绪（Anima-cpu / SdMnn），APP 内直接生图'};
    if (announce) post({type: 'toast', msg: '内置生图已就绪'});
  }

  window.Native = {
    getPaths: function () {
      return JSON.stringify({root: '/novel', modelsDir: '/novel/models'});
    },
    // fs (synchronous)
    fsList: fsList,
    fsRead: function (path) {
      var e = readEntry(path);
      return e && !e.b ? String(e.c || '') : '';
    },
    fsWrite: function (path, content) {
      return writeEntry(path, {t: Date.now(), c: String(content == null ? '' : content)});
    },
    fsAppend: function (path, content) {
      var e = readEntry(path);
      var prev = e && !e.b ? String(e.c || '') : '';
      return writeEntry(path, {t: Date.now(), c: prev + String(content == null ? '' : content)});
    },
    fsDelete: function (path) {
      var p = norm(path);
      var existed = false;
      allFiles().forEach(function (f) {
        if (f === p || f.indexOf(p + '/') === 0) {
          localStorage.removeItem(PREFIX + f);
          existed = true;
        }
      });
      var dirs = readDirs();
      var next = dirs.filter(function (d) { return d !== p && d.indexOf(p + '/') !== 0; });
      if (next.length !== dirs.length) existed = true;
      writeDirs(next);
      return existed;
    },
    fsExists: function (path) {
      return !!readEntry(path) || isDir(path) || !!cachedLocalFile(path);
    },
    fsMkdir: function (path) {
      var p = norm(path);
      var dirs = readDirs();
      // register the dir and its parents so empty dirs show up in listings
      var parts = p.split('/').filter(Boolean);
      var cur = '';
      parts.forEach(function (part) {
        cur += '/' + part;
        if (dirs.indexOf(cur) < 0) dirs.push(cur);
      });
      writeDirs(dirs);
      return true;
    },
    fsCopy: function (from, to) { return movePrefix(from, to, true); },
    fsRename: function (from, to) { return movePrefix(from, to, false); },
    fsStat: function (path) {
      var p = norm(path);
      var e = readEntry(p);
      var dir = !e && isDir(p);
      return JSON.stringify({
        exists: !!e || dir,
        isDir: dir,
        size: entrySize(e),
        mtime: e ? e.t : 0,
        name: p.split('/').pop(),
        path: p,
      });
    },
    fsDirSize: function (path) {
      var p = norm(path);
      var total = 0;
      allFiles().forEach(function (f) {
        if (f === p || f.indexOf(p + '/') === 0) total += entrySize(readEntry(f));
      });
      return total;
    },
    base64EncodeFile: function (path) {
      var e = readEntry(path);
      if (!e) return '';
      if (e.b) return String(e.c || '');
      try { return btoa(unescape(encodeURIComponent(String(e.c || '')))); } catch (err) { return ''; }
    },
    base64DecodeToFile: function (b64, path) {
      return writeEntry(path, {t: Date.now(), c: String(b64 || ''), b: 1});
    },
    // http (async via RN)
    httpRequest: function (id, method, url, headersJson, body) {
      post({type: 'httpRequest', id: id, method: method, url: url, headersJson: headersJson, body: body});
    },
    httpStream: function (id, method, url, headersJson, body) {
      post({type: 'httpStream', id: id, method: method, url: url, headersJson: headersJson, body: body});
    },
    httpCancel: function (id) { post({type: 'httpCancel', id: id}); },
    // 内置生图引擎 SdMnn：生图经 sdGenerate 桥直接在 APP 内跑，无外部 App/端口。
    engineStart: function (modelDir, type, port, lowram) {
      engineCache = {running: true, builtin: true, type: type || 'sd15', model: modelDir || '', lastError: '', log: '内置生图引擎就绪（Anima-cpu / SdMnn），APP 内直接生图'};
      post({type: 'toast', msg: '内置生图已就绪'});
      return true;
    },
    engineStop: function () {
      engineCache = {running: true, builtin: true, type: 'sd15', lastError: '', log: '内置生图引擎就绪（Anima-cpu / SdMnn），APP 内直接生图'};
    },
    engineStatus: function () {
      return JSON.stringify(engineCache);
    },
    engineLog: function () {
      return '内置生图引擎就绪（Anima-cpu / SdMnn），APP 内直接生图，不用装外部软件。';
    },
    engineTouch: function () {},
    // kengine: not bundled in PocketPal
    kengineStart: function () { return false; },
    kengineStop: function () {},
    kengineStatus: function () {
      return JSON.stringify({running: false, libAvailable: false, lastError: '未内置 Kengine，请改用内置生图或云端生图 API'});
    },
    kengineLog: function () { return '未内置 Kengine（Metheus），请用内置生图。'; },
    // llama: PocketPal's active model via RN
    llamaStart: function () {
      post({type: 'llamaStatusQuery', announce: true});
      return !!llamaCache.running;
    },
    llamaStop: function () {
      post({type: 'toast', msg: '模型由 PocketPal 管理，如需卸载请到「模型」页操作'});
    },
    llamaStatus: function () {
      var now = Date.now();
      if (now - lastLlamaQuery > 3000) {
        lastLlamaQuery = now;
        post({type: 'llamaStatusQuery'});
      }
      return JSON.stringify(llamaCache);
    },
    llamaStopGen: function () { post({type: 'llamaStopGen'}); },
    llamaLog: function () {
      return llamaCache.running
        ? 'PocketPal 当前模型：' + (llamaCache.modelName || '')
        : '尚未加载模型：请先到 PocketPal「模型」页加载一个模型，再回来写作。';
    },
    llamaComplete: function (id, reqJson) {
      post({type: 'llamaComplete', id: id, reqJson: reqJson});
    },
    // speech: not wired up in the novel module
    speak: function () {},
    stopSpeak: function () {},
    startVoiceInput: function () {
      post({type: 'toast', msg: '小说模块暂不支持语音输入'});
      if (window.__nsVoiceResult) window.__nsVoiceResult('', '小说模块暂不支持语音输入');
    },
    stopVoiceInput: function () {},
    // local API server: PocketPal has its own; not exposed to the novel module
    apiServerStart: function () {
      return JSON.stringify({running: false, lastError: '小说模块内暂不支持本地 API 服务器'});
    },
    apiServerStop: function () { return JSON.stringify({running: false}); },
    apiServerStatus: function () { return JSON.stringify({running: false}); },
    setAutoRelease: function () {},
    // mlkit: omitted on purpose (bridge.js checks typeof and falls back);
    // only status is provided for display purposes.
    mlkitStatus: function () {
      return JSON.stringify({available: false, ready: false});
    },
    // downloader: RN runs the native DownloadEngine (mirror fallback)
    // and reports back via window.__nsDownloadProgress (bridge.js).
    downloadFile: function (id, url, destPath) {
      post({type: 'downloadFile', id: id, url: String(url || ''), destPath: String(destPath || '')});
    },
    downloadCancel: function (id) { post({type: 'downloadCancel', id: id}); },
    unzipModel: function (path) { post({type: 'unzipModel', path: String(path || '')}); },
    listLocalModels: function (dirPath) {
      var dir = norm(dirPath || '/sdcard/NovelStudio/models');
      if (Object.prototype.hasOwnProperty.call(localModelsCache, dir)) {
        return JSON.stringify(localModelsCache[dir] || []);
      }
      requestLocalModels();
      try {
        return JSON.stringify(JSON.parse(fsList(dir)).map(function (f) {
          return {name: f.name, path: dir + '/' + f.name, size: f.size, isDir: f.isDir, mtime: f.mtime};
        }));
      } catch (e) { return '[]'; }
    },
    deleteLocalFile: function (path) {
      var p = norm(path);
      var isModelPath =
        p.indexOf('/sdcard/NovelStudio/models/') === 0 ||
        p.indexOf('/novel/models/') === 0 ||
        !!cachedLocalFile(p);
      if (isModelPath) {
        Object.keys(localModelsCache).forEach(function (dir) {
          localModelsCache[dir] = (localModelsCache[dir] || []).filter(function (f) {
            return (
              f.path !== p &&
              f.path !== p + '.part' &&
              f.path.indexOf(p + '/') !== 0
            );
          });
        });
        // Also drop any virtual-fs copy (e.g. /novel/models/<dir> listed
        // from localStorage) so the uninstalled model stops showing up.
        try { window.Native.fsDelete(p); } catch (e) {}
        post({type: 'deleteLocalFile', path: p});
        return true;
      }
      return window.Native.fsDelete(path);
    },
    // pickers: not available inside the WebView module yet
    pickDirectory: function (kind) {
      post({type: 'toast', msg: '暂不支持选择手机文件夹'});
      setTimeout(function () { if (window.__nsPicked) window.__nsPicked(kind, ''); }, 0);
    },
    pickFile: function (kind) {
      setTimeout(function () {
        if (window.__nsPickedFile) {
          window.__nsPickedFile(kind, JSON.stringify({error: '暂不支持选择手机文件（模型请到 PocketPal「模型」页下载/加载）'}));
        }
      }, 0);
    },
    setStatusBar: function () {},
    setKeepScreenOn: function () {},
    sdGenerate: function (id, reqJson) { post({type: 'sdGenerate', id: id, reqJson: String(reqJson || '{}')}); },
    animaGenerate: function (id, reqJson) { post({type: 'animaGenerate', id: id, reqJson: String(reqJson || '{}')}); },
    animaCancel: function () { post({type: 'animaCancel'}); },
    toast: function (msg) { post({type: 'toast', msg: String(msg == null ? '' : msg)}); },
    openUrl: function (url) { post({type: 'openUrl', url: String(url || '')}); },
  };

  // Gallery images live in the VFS, not on disk: hand out data URLs.
  window.__nsImgSrc = function (path) {
    var b64 = window.Native.base64EncodeFile(path);
    if (!b64) return 'file://' + encodeURI(String(path || ''));
    var ext = String(path || '').split('.').pop().toLowerCase();
    var mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    return 'data:' + mime + ';base64,' + b64;
  };
})();
true;
`;
