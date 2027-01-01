// 内置生图后端（v0.5.0）：APP 内 MNN 引擎直接跑 SD1.5 MNN 模型，
// 经 Native.sdGenerate 桥到原生 SdMnnEngine，APP 内直接生图。
(function () {
  const NS = window.NS;
  const pending = {};
  let seq = 0;

  window.__nsSdResult = function (id, b64, err) {
    const p = pending[id];
    if (!p) return;
    delete pending[id];
    if (err) p.reject(new Error(String(err)));
    else p.resolve(b64);
  };
  window.__nsSdProgress = function (step, total) {
    if (NS.toast && total) NS.toast('生图中 ' + step + '/' + total + ' 步');
  };

  function LocalDreamBackend(cfg) {
    this.cfg = cfg || {};
    this.name = '内置引擎';
  }

  LocalDreamBackend.prototype.status = async function () {
    const st = NS.store.readSettings();
    const model = st.engine && st.engine.model;
    return model
      ? { state: 'ready', message: '内置引擎就绪：' + String(model).split('/').pop() }
      : { state: 'idle', message: '先一键下载 SD1.5 MNN 模型' };
  };

  LocalDreamBackend.prototype.countTokens = async function (prompt) {
    return { count: Math.min(77, String(prompt || '').split(/\s+/).filter(Boolean).length + 2), max: 77 };
  };

  LocalDreamBackend.prototype.generate = async function (req) {
    const st = NS.store.readSettings();
    const modelDir = (st.engine && st.engine.model) || '';
    if (!modelDir) throw new Error('还没生图模型：到引擎页一键下载 SD1.5 MNN，下载完自动识别');
    if (!window.Native || !window.Native.sdGenerate) throw new Error('内置生图引擎不可用');
    const width = Math.max(256, Math.min(1024, req.width || 512));
    const height = Math.max(256, Math.min(1024, req.height || 512));
    const started = Date.now();
    const id = 'sd' + (++seq);
    const b64 = await new Promise((resolve, reject) => {
      pending[id] = { resolve, reject };
      window.Native.sdGenerate(id, JSON.stringify({
        modelDir,
        prompt: req.prompt || '',
        negativePrompt: req.negativePrompt || '',
        width, height,
        steps: req.steps && req.steps > 10 ? req.steps : 20,
        cfg: req.cfg != null && req.cfg > 1.5 ? req.cfg : 7,
        seed: Number.isInteger(req.seed) ? req.seed : -1,
      }));
    });
    return {
      dataUrl: 'data:image/jpeg;base64,' + b64,
      width, height,
      seed: req.seed != null ? req.seed : -1,
      seconds: Number(((Date.now() - started) / 1000).toFixed(1)),
      usedReference: false,
    };
  };

  NS.LocalDreamBackend = LocalDreamBackend;
})();

// 内置 Anima-cpu 后端（v0.6.0）：stable-diffusion.cpp 在 APP 内 CPU
// 直跑 Anima Turbo Q4 GGUF + Qwen3 文本编码器 + VAE/TAE，天玑可用；
// 可选 WinkyUpscaler2 x4 放大。参数照 Muse VM anima-cpu 实测：
// 512x512 4步 / 512x768 8步，CFG 1，euler/beta，大图两段式。
(function () {
  const NS = window.NS;
  const pending = {};
  let seq = 0;
  let lastToastAt = 0;

  window.__nsAnimaResult = function (id, json, err) {
    const p = pending[id];
    if (!p) return;
    delete pending[id];
    if (err) p.reject(new Error(String(err)));
    else {
      try { p.resolve(JSON.parse(json || '{}')); }
      catch (e) { p.reject(new Error('Anima 结果解析失败')); }
    }
  };
  window.__nsAnimaProgress = function (step, total, stage) {
    window.__nsAnimaHint = { step: step || 0, total: total || 0, stage: stage || '', at: Date.now() };
    const el = document.getElementById('genProgStage');
    if (el && stage) el.textContent = stage;
    const now = Date.now();
    if (NS.toast && total && now - lastToastAt > 4000) {
      lastToastAt = now;
      NS.toast(stage || ('Anima 生图中 ' + step + '/' + total + ' 步'));
    }
  };

  const RATIO_SIZE = {
    '1:1': [512, 512, 4],
    '3:4': [512, 768, 8],
    '4:3': [768, 512, 8],
    '9:16': [416, 736, 8],
    '16:9': [736, 416, 8],
  };

  function AnimaBackend(cfg) {
    this.cfg = cfg || {};
    this.name = 'Anima-cpu 内置';
  }
  AnimaBackend.prototype.status = async function () {
    const st = NS.store.readSettings();
    const ready = st.engine && st.engine.animaReady;
    return ready
      ? { state: 'ready', message: 'Anima-cpu 就绪（天玑 CPU 直跑）' }
      : { state: 'idle', message: '先在引擎页一键下载 Anima-cpu 整套模型（约 2.0GB）' };
  };
  AnimaBackend.prototype.countTokens = async function (prompt) {
    return { count: Math.min(512, String(prompt || '').split(/\s+/).filter(Boolean).length + 2), max: 512 };
  };
  AnimaBackend.prototype.cancel = function () {
    if (window.Native && window.Native.animaCancel) window.Native.animaCancel();
  };
  AnimaBackend.prototype.generate = async function (req) {
    const st = NS.store.readSettings();
    const eng = st.engine || {};
    if (!eng.animaReady) throw new Error('Anima 模型还没下齐：到引擎页点「一键下载 Anima-cpu 整套」，下完自动识别');
    if (!window.Native || !window.Native.animaGenerate) throw new Error('内置 Anima 引擎不可用（安装包未含原生引擎）');
    const preset = RATIO_SIZE[req.aspectRatio] || RATIO_SIZE['3:4'];
    const width = req.width || preset[0];
    const height = req.height || preset[1];
    // Anima Turbo 推荐 4-8 步 CFG1；旧配方的高步数/高 CFG 在此收敛。
    const steps = req.steps && req.steps >= 4 && req.steps <= 8 ? req.steps : preset[2];
    const seed = Number.isInteger(req.seed) ? req.seed : 42;
    const upscaleModelPath = eng.winkyUpscale && eng.winkyPath ? eng.winkyPath : '';
    const started = Date.now();
    window.__nsAnimaHint = { step: 0, total: steps, stage: 'Anima 加载模型中…', at: started };
    const id = 'anima' + (++seq);
    const result = await new Promise((resolve, reject) => {
      pending[id] = { resolve, reject };
      window.Native.animaGenerate(id, JSON.stringify({
        modelDir: '/sdcard/NovelStudio/models/image/anima-cpu',
        prompt: req.prompt || '',
        negativePrompt: req.negativePrompt || '',
        width, height, steps, cfg: 1, seed, upscaleModelPath,
      }));
    });
    return {
      dataUrl: 'data:image/jpeg;base64,' + result.b64,
      width: result.width || width,
      height: result.height || height,
      seed,
      seconds: Number(((Date.now() - started) / 1000).toFixed(1)),
      usedReference: false,
    };
  };
  NS.AnimaBackend = AnimaBackend;
})();
