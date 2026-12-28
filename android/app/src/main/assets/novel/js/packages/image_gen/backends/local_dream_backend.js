// 内置生图后端（v0.5.0）：APP 内 MNN 引擎直接跑 SD1.5 MNN 模型，
// 不依赖外部 Local Dream App。经 Native.sdGenerate 桥到原生 SdMnnEngine。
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
