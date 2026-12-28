// 原生桥接层：所有与 Android 原生交互的调用都走这里。
// 页面和其它模块只依赖 window.NS，不直接碰 Native。
(function () {
  const NS = (window.NS = window.NS || {});

  NS.paths = (function () {
    try { return JSON.parse(Native.getPaths()); } catch (e) { return { root: '/sdcard', modelsDir: '' }; }
  })();

  // ---------------- 文件系统 ----------------

  const listCache = new Map();
  NS.fs = {
    list(path) {
      const key = String(path);
      const hit = listCache.get(key);
      if (hit && Date.now() - hit.t < 1500) return hit.v;
      let v = [];
      try { v = JSON.parse(Native.fsList(key) || '[]'); } catch (e) { v = []; }
      listCache.set(key, { t: Date.now(), v });
      if (listCache.size > 300) listCache.delete(listCache.keys().next().value);
      return v;
    },
    invalidate(path) { if (path) listCache.delete(String(path)); else listCache.clear(); },
    exists(path) { return Native.fsExists(path); },
    mkdir(path) { return Native.fsMkdir(path); },
    read(path) {
      let t = Native.fsRead(path);
      if (typeof t === 'string') {
        if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
        if (t.indexOf('\r') >= 0) t = t.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      }
      return t || '';
    },
    write(path, content) { listCache.delete(NS.fs.dirName(path)); return Native.fsWrite(path, content); },
    append(path, content) { return Native.fsAppend(path, content); },
    del(path) { listCache.clear(); return Native.fsDelete(path); },
    copy(from, to) { return Native.fsCopy(from, to); },
    rename(from, to) { listCache.clear(); return Native.fsRename(from, to); },
    stat(path) { try { return JSON.parse(Native.fsStat(path) || '{}'); } catch (e) { return {}; } },
    dirSize(path) { try { return typeof Native.fsDirSize === 'function' ? Number(Native.fsDirSize(String(path || '')) || 0) : 0; } catch (e) { return 0; } },
    readJson(path, fallback) {
      try { const t = NS.fs.read(path); return t ? JSON.parse(t) : fallback; } catch (e) { return fallback; }
    },
    writeJson(path, obj) { return NS.fs.write(path, JSON.stringify(obj, null, 2)); },
    join(...parts) {
      return parts.filter(Boolean).join('/').replace(/\/+/g, '/');
    },
    baseName(p) { return String(p || '').split('/').pop(); },
    dirName(p) { const i = String(p || '').lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); },
  };

  // ---------------- HTTP（经原生层，避免 WebView 的 CORS 限制） ----------------

  let reqSeq = 0;
  const pending = new Map();
  const streams = new Map();
  const kenginePending = new Map();

  window.__nsHttpResult = function (id, status, body, error) {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (error) {
      const err = new Error(error === '__ABORTED__' ? '已取消请求' : error);
      if (error === '__ABORTED__') err.aborted = true;
      p.reject(err);
    } else {
      p.resolve({ status: Number(status), body: body || '' });
    }
  };

  window.__nsStream = function (id, line) {
    const h = streams.get(id);
    if (h && h.onLine) {
      try { h.onLine(line); } catch (e) { /* keep draining */ }
    }
  };

  window.__nsStreamEnd = function (id, status, error) {
    const h = streams.get(id);
    if (!h) return;
    streams.delete(id);
    if (error) {
      const err = new Error(error === '__ABORTED__' ? '已停止生成' : error);
      if (error === '__ABORTED__') err.aborted = true;
      if (h.onError) h.onError(err);
      return;
    }
    if (h.onEnd) {
      try {
        h.onEnd(Number(status));
      } catch (e) {
        if (h.onError) h.onError(e);
      }
    }
  };

  window.__nsKengineResult = function (id, jsonStr) {
    const p = kenginePending.get(id);
    if (!p) return;
    kenginePending.delete(id);
    try {
      const obj = JSON.parse(jsonStr || '{}');
      if (obj.error) p.reject(new Error(obj.error));
      else p.resolve(obj);
    } catch (e) {
      p.reject(new Error('Kengine 返回结果解析失败'));
    }
  };

  NS.http = {
    request(method, url, headers, body) {
      return new Promise((resolve, reject) => {
        const id = 'h' + (++reqSeq);
        pending.set(id, { resolve, reject });
        Native.httpRequest(id, method, url, JSON.stringify(headers || {}), body || '');
      });
    },
    stream(method, url, headers, body, handlers) {
      handlers = handlers || {};
      return new Promise((resolve, reject) => {
        const id = 's' + (++reqSeq);
        streams.set(id, {
          onLine: handlers.onLine,
          onError: (e) => reject(e),
          onEnd: (st) => {
            if (handlers.onEnd) handlers.onEnd(st);
            resolve(st);
          },
        });
        if (handlers.onStart) handlers.onStart(id);
        Native.httpStream(id, method, url, JSON.stringify(headers || {}), body || '');
      });
    },
    cancel(id) {
      if (!id) return;
      try {
        if (typeof Native.httpCancel === 'function') Native.httpCancel(id);
      } catch (e) {}
    },
  };

  // ---------------- 双引擎：Local Dream + Kengine (Metheus) ----------------

  NS.engine = {
    start(modelDir, type, port, lowram) { return Native.engineStart(modelDir, type, port || 8081, !!lowram); },
    stop() { Native.engineStop(); },
    status() { try { return JSON.parse(Native.engineStatus() || '{}'); } catch (e) { return { running: false }; } },
    log() { return Native.engineLog() || ''; },
    touch() { try { if (typeof Native.engineTouch === 'function') Native.engineTouch(); } catch (e) {} },
  };

  NS.kengine = {
    start(modelDir, modelType, quant) {
      try { return typeof Native.kengineStart === 'function' ? Native.kengineStart(modelDir, modelType, quant) : false; }
      catch (e) { return false; }
    },
    stop() { try { if (typeof Native.kengineStop === 'function') Native.kengineStop(); } catch (e) {} },
    status() {
      try { return typeof Native.kengineStatus === 'function' ? JSON.parse(Native.kengineStatus() || '{}') : { running: false, libAvailable: false }; }
      catch (e) { return { running: false, libAvailable: false }; }
    },
    log() { try { return typeof Native.kengineLog === 'function' ? (Native.kengineLog() || '') : ''; } catch (e) { return ''; } },
    generate(reqObj) {
      return new Promise((resolve, reject) => {
        if (typeof Native.kengineGenerate !== 'function') {
          reject(new Error('当前安装包未包含 Kengine 桥接接口'));
          return;
        }
        const id = 'k' + (++reqSeq);
        kenginePending.set(id, { resolve, reject });
        Native.kengineGenerate(id, JSON.stringify(reqObj || {}));
      });
    },
  };


  // ---------------- 内置 llama.cpp 文本引擎 ----------------
  const llamaPending = new Map();
  window.__nsLlamaToken = function (id, piece) {
    const p = llamaPending.get(id);
    if (p && p.onDelta) { try { p.onDelta(piece); } catch (e) {} }
  };
  window.__nsLlamaResult = function (id, jsonStr) {
    const p = llamaPending.get(id);
    if (!p) return;
    llamaPending.delete(id);
    try {
      const obj = JSON.parse(jsonStr || '{}');
      if (obj.error) p.reject(new Error(obj.error));
      else p.resolve(obj);
    } catch (e) {
      p.reject(new Error('llama.cpp 返回结果解析失败'));
    }
  };

  NS.llama = {
    start(modelPath, opts) {
      try { return typeof Native.llamaStart === 'function' ? Native.llamaStart(String(modelPath || ''), JSON.stringify(opts || {})) : false; }
      catch (e) { return false; }
    },
    stop() { try { if (typeof Native.llamaStop === 'function') Native.llamaStop(); } catch (e) {} },
    status() {
      try { return typeof Native.llamaStatus === 'function' ? JSON.parse(Native.llamaStatus() || '{}') : { running: false, libAvailable: false }; }
      catch (e) { return { running: false, libAvailable: false }; }
    },
    stopGen() { try { if (typeof Native.llamaStopGen === 'function') Native.llamaStopGen(); } catch (e) {} },
    log() { try { return typeof Native.llamaLog === 'function' ? (Native.llamaLog() || '') : ''; } catch (e) { return ''; } },
    complete(reqObj, onDelta) {
      return new Promise((resolve, reject) => {
        if (typeof Native.llamaComplete !== 'function') {
          reject(new Error('当前安装包未包含内置 llama.cpp 桥接接口'));
          return;
        }
        const id = 'lm' + (++reqSeq);
        llamaPending.set(id, { resolve, reject, onDelta });
        Native.llamaComplete(id, JSON.stringify(reqObj || {}));
      });
    },
  };

  // ---------------- 语音：TTS 朗读 + 系统语音输入 ----------------
  window.__nsVoiceResult = function (text, error) {
    if (window.__ldVoiceResult) window.__ldVoiceResult(text || '', error || '');
  };
  window.__nsTtsDone = function () {
    if (window.__ldTtsDone) window.__ldTtsDone();
  };
  NS.speech = {
    speak(text) { try { if (typeof Native.speak === 'function') Native.speak(String(text || '')); } catch (e) {} },
    stopSpeak() { try { if (typeof Native.stopSpeak === 'function') Native.stopSpeak(); } catch (e) {} },
    startVoice() { try { if (typeof Native.startVoiceInput === 'function') Native.startVoiceInput(); } catch (e) {} },
    stopVoice() { try { if (typeof Native.stopVoiceInput === 'function') Native.stopVoiceInput(); } catch (e) {} },
  };

  // ---------------- 本地 API 服务器 + 自动卸载 ----------------
  NS.apiServer = {
    start(port, lan, apiKey) {
      try {
        return typeof Native.apiServerStart === 'function'
          ? JSON.parse(Native.apiServerStart(Number(port) || 8080, !!lan, String(apiKey || '')) || '{}')
          : { running: false, lastError: '当前安装包未包含 API 服务器' };
      } catch (e) { return { running: false, lastError: String(e.message || e) }; }
    },
    stop() {
      try { return typeof Native.apiServerStop === 'function' ? JSON.parse(Native.apiServerStop() || '{}') : { running: false }; }
      catch (e) { return { running: false }; }
    },
    status() {
      try { return typeof Native.apiServerStatus === 'function' ? JSON.parse(Native.apiServerStatus() || '{}') : { running: false }; }
      catch (e) { return { running: false }; }
    },
  };
  NS.setAutoRelease = function (on) {
    try { if (typeof Native.setAutoRelease === 'function') Native.setAutoRelease(!!on); } catch (e) {}
  };

  // ---------------- Google ML Kit 端侧离线英->中翻译 ----------------
  const mlkitPending = new Map();
  window.__nsMlkitResult = function (id, jsonStr) {
    const p = mlkitPending.get(id);
    if (!p) return;
    mlkitPending.delete(id);
    try {
      const obj = JSON.parse(jsonStr || '{}');
      if (obj.error) p.reject(new Error(obj.error));
      else p.resolve(obj);
    } catch (e) {
      p.reject(new Error('ML Kit 返回解析失败'));
    }
  };

  NS.mlkit = {
    available() {
      return typeof Native.mlkitTranslate === 'function';
    },
    status() {
      try { return typeof Native.mlkitStatus === 'function' ? JSON.parse(Native.mlkitStatus() || '{}') : { available: false, ready: false }; }
      catch (e) { return { available: false, ready: false }; }
    },
    download() {
      return new Promise((resolve, reject) => {
        if (typeof Native.mlkitDownload !== 'function') { reject(new Error('当前安装包未包含 ML Kit')); return; }
        const id = 'mkd_' + (++reqSeq);
        mlkitPending.set(id, { resolve, reject });
        Native.mlkitDownload(id);
      });
    },
    translate(text) {
      return new Promise((resolve, reject) => {
        if (typeof Native.mlkitTranslate !== 'function') { reject(new Error('当前安装包未包含 ML Kit')); return; }
        const id = 'mkt_' + (++reqSeq);
        mlkitPending.set(id, { resolve, reject });
        Native.mlkitTranslate(id, String(text || ''));
      });
    },
  };

  // ---------------- 模型直下与本地模型管理 ----------------
  const dlCallbacks = new Map();
  window.__nsDownloadProgress = function (id, jsonStr) {
    const cb = dlCallbacks.get(id);
    if (!cb) return;
    let obj = {};
    try { obj = JSON.parse(jsonStr || '{}'); } catch (e) {}
    cb(obj);
    if (obj.status === 'done' || obj.status === 'error' || obj.status === 'aborted') {
      dlCallbacks.delete(id);
    }
  };

  NS.downloader = {
    start(url, destPath, onProgress) {
      if (typeof Native.downloadFile !== 'function') {
        if (onProgress) onProgress({ status: 'error', error: '当前安装包未包含原生下载器，请先重新编译 APK' });
        return '';
      }
      const id = 'dl_' + (++reqSeq);
      if (onProgress) dlCallbacks.set(id, onProgress);
      Native.downloadFile(id, String(url || ''), String(destPath || ''));
      return id;
    },
    cancel(id) {
      if (id && typeof Native.downloadCancel === 'function') Native.downloadCancel(id);
    },
    unzip(path) {
      try { if (typeof Native.unzipModel === 'function') Native.unzipModel(String(path || '')); } catch (e) {}
    },
    listModels(dirPath) {
      try {
        if (typeof Native.listLocalModels !== 'function') return [];
        return JSON.parse(Native.listLocalModels(dirPath || '/sdcard/NovelStudio/models') || '[]');
      } catch (e) { return []; }
    },
    deleteFile(path) {
      try { return typeof Native.deleteLocalFile === 'function' ? !!Native.deleteLocalFile(path) : false; }
      catch (e) { return false; }
    },
  };

  // ---------------- 文件/目录选择器与设备能力 ----------------

  NS.pickDirectory = function (kind) {
    return new Promise((resolve) => {
      window.__nsPicked = function (k, p) { resolve(p || ''); };
      try { Native.pickDirectory(kind || 'dir'); } catch (e) { resolve(''); }
    });
  };

  NS.pickFile = function (kind) {
    return new Promise((resolve) => {
      window.__nsPickedFile = function (k, jsonStr) {
        try { resolve(JSON.parse(jsonStr || '{}')); } catch (e) { resolve({}); }
      };
      try {
        if (typeof Native.pickFile === 'function') Native.pickFile(kind || 'file');
        else resolve({ error: '旧版原生层不支持单文件选择' });
      } catch (e) { resolve({}); }
    });
  };

  NS.setStatusBar = function (hexColor, lightBg) {
    try { if (typeof Native.setStatusBar === 'function') Native.setStatusBar(String(hexColor || '#0A0514'), !!lightBg); } catch (e) {}
  };

  NS.setKeepScreenOn = function (on) {
    try { if (typeof Native.setKeepScreenOn === 'function') Native.setKeepScreenOn(!!on); } catch (e) {}
  };

  NS.toast = function (msg) { try { Native.toast(String(msg)); } catch (e) {} };
  NS.openUrl = function (url) { try { Native.openUrl(url); } catch (e) {} };
  NS.base64OfFile = function (path) { return Native.base64EncodeFile(path); };
  NS.writeBase64ToFile = function (b64, path) { return Native.base64DecodeToFile(b64, path); };

  NS.esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
})();
