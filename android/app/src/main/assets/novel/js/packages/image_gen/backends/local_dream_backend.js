// Local Dream 生图适配器（图纸 §6.3）。所有 Local Dream 的知识都封在这个文件里。
(function () {
  const NS = window.NS;

  function LocalDreamBackend(cfg) {
    this.baseUrl = String((cfg && cfg.baseUrl) || 'http://127.0.0.1:8081').replace(/\/+$/, '');
    this.name = 'Local Dream';
  }

  LocalDreamBackend.prototype.status = async function () {
    try {
      const r = await NS.http.request('GET', this.baseUrl + '/health', {}, '');
      if (r.status === 200) return { state: 'ready' };
      return { state: 'error', message: 'HTTP ' + r.status };
    } catch (e) {
      return { state: 'idle', message: String(e.message || e) };
    }
  };

  LocalDreamBackend.prototype.countTokens = async function (prompt) {
    const r = await NS.http.request('POST', this.baseUrl + '/tokenize',
      { 'Content-Type': 'application/json' }, JSON.stringify({ prompt }));
    if (r.status !== 200) throw new Error('tokenize HTTP ' + r.status);
    const obj = JSON.parse(r.body || '{}');
    return { count: Number(obj.count) || 0, max: Number(obj.max_length) || 77 };
  };

  LocalDreamBackend.prototype.generate = async function (req) {
    const body = {
      prompt: req.prompt,
      negative_prompt: req.negativePrompt || '',
      width: req.width || 1024,
      height: req.height || 1024,
      steps: req.steps || 8,
      cfg: req.cfg != null ? req.cfg : 1.0,
      scheduler: req.scheduler || 'lcm',
      aspect_ratio: req.aspectRatio || '1:1',
      preview_format: 'jpeg',
      output_format: 'jpeg',
      show_diffusion_process: false,
      show_diffusion_stride: 1,
    };
    if (Number.isInteger(req.seed) && req.seed >= 0) body.seed = req.seed;
    if (req.referenceImageB64) {
      body.image = String(req.referenceImageB64).replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim();
      body.denoise_strength = req.denoiseStrength != null ? req.denoiseStrength : 0.55;
    }

    let complete = null;
    let streamError = '';
    const started = Date.now();
    await NS.http.stream('POST', this.baseUrl + '/generate',
      { 'Content-Type': 'application/json', 'Accept': 'text/event-stream' },
      JSON.stringify(body), {
        onLine(line) {
          const s = String(line || '').trim();
          if (!s.startsWith('data:')) return;
          let obj;
          try { obj = JSON.parse(s.slice(5).trim()); } catch (e) { return; }
          const t = obj.type;
          if (t === 'error' || obj.error) { streamError = obj.message || obj.error || '生图失败'; return; }
          if (t === 'complete' || (obj.image && t !== 'progress')) complete = obj;
        },
      });
    if (streamError) throw new Error(String(streamError));
    if (!complete || !complete.image) throw new Error('Local Dream 没有返回图像（检查模型是否已加载）');

    const w = Number(complete.width) || 1024;
    const h = Number(complete.height) || 1024;
    const bytes = NS.imageGen.base64ToBytes(complete.image);
    const dataUrl = NS.imageGen.rawRgbToDataUrl(bytes, w, h, 0.92);
    return {
      dataUrl,
      width: w,
      height: h,
      seed: complete.seed != null ? complete.seed : (req.seed != null ? req.seed : -1),
      seconds: Number(((complete.generation_time_ms || (Date.now() - started)) / 1000).toFixed(1)),
      usedReference: Boolean(body.image),
    };
  };

  NS.LocalDreamBackend = LocalDreamBackend;
})();
