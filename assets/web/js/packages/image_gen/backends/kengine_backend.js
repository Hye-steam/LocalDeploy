// Kengine（Metheus / Kroma 开源骁龙 Hexagon NPU 引擎）生图后端实现。
// 支持 Anima Turbo / Krea 2 Turbo / FLUX.2 Klein 4B & 9B / MOSS-Image / Z-Image Turbo / SDXL 1.0，
// 并支持最多 3 张参考图联合编辑（FLUX.2 Klein 多角色锁脸）与 ×2 超分。
(function () {
  const NS = window.NS;

  const RATIO_SIZES = {
    '1:1': [1024, 1024],
    '3:4': [896, 1152],
    '4:3': [1152, 896],
  };

  class KengineBackend {
    constructor(settings) {
      this.name = 'Kengine (Metheus NPU)';
      this.settings = settings || {};
      this.cfg = (this.settings && this.settings.kengine) || {};
    }

    async status() {
      const st = NS.kengine ? NS.kengine.status() : { running: false, libAvailable: false };
      if (!st.libAvailable) {
        return { state: 'error', message: st.error || '未检测到 libkengine.so，请到引擎页查看部署说明' };
      }
      if (!st.running) {
        return { state: 'idle', message: 'Kengine 未加载模型，请到引擎页点击「加载引擎」' };
      }
      return { state: 'ready', message: (st.modelType || 'anima_turbo') + ' · ' + (st.quant || 'int8').toUpperCase() };
    }

    async countTokens(prompt) {
      const s = String(prompt || '').trim();
      const max = this.cfg.modelType === 'sdxl' ? 77 : 512;
      if (!s) return { count: 0, max };
      const words = s.split(/[\s,，]+/).filter(Boolean).length;
      return { count: Math.ceil(words * 1.25), max };
    }

    async generate(req) {
      const size = RATIO_SIZES[req.aspectRatio] || [896, 1152];
      const refs = Array.isArray(req.referenceImagesB64)
        ? req.referenceImagesB64.filter(Boolean).slice(0, 3)
        : (req.referenceImageB64 ? [req.referenceImageB64] : []);

      const payload = {
        prompt: req.prompt || '',
        negativePrompt: req.negativePrompt || '',
        width: size[0],
        height: size[1],
        steps: Number(req.steps) || 8,
        cfg: Number(req.cfg) || 1.0,
        seed: req.seed != null ? Number(req.seed) : Math.floor(Math.random() * 2147483647),
        modelType: this.cfg.modelType || 'anima_turbo',
        quant: this.cfg.quant || 'int8',
        upscale2x: !!this.cfg.upscale2x,
        referenceImagesB64: refs,
        denoiseStrength: Number(req.denoiseStrength) || 0.55,
      };

      const t0 = Date.now();
      NS.setKeepScreenOn(true);
      try {
        const res = await NS.kengine.generate(payload);
        const seconds = Number(((Date.now() - t0) / 1000).toFixed(1));
        let dataUrl = res.dataUrl || '';
        if (!dataUrl && res.imageB64) {
          dataUrl = 'data:image/jpeg;base64,' + res.imageB64;
        } else if (!dataUrl && res.rgbBase64 && res.width && res.height) {
          const bytes = NS.imageGen.base64ToBytes(res.rgbBase64);
          dataUrl = NS.imageGen.rawRgbToDataUrl(bytes, res.width, res.height, 0.92);
        }
        if (!dataUrl) throw new Error('Kengine 未返回有效图像数据');
        return {
          dataUrl,
          width: res.width || size[0],
          height: res.height || size[1],
          seed: res.seed != null ? res.seed : payload.seed,
          seconds: res.seconds || seconds,
          usedReference: refs.length > 0,
        };
      } finally {
        NS.setKeepScreenOn(false);
      }
    }
  }

  NS.KengineBackend = KengineBackend;
})();
