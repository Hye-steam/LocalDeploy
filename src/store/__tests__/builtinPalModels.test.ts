import {ModelOrigin, ModelType} from '../../utils/types';

import {
  LOOKIE_DEFAULT_MODEL,
  QWEN3_VL_8B_ABLITERATED_MMPROJ_MODEL,
  QWEN3_VL_8B_ABLITERATED_MODEL,
  VANTA_DEFAULT_MODEL,
} from '../builtinPalModels';

describe('LOOKIE_DEFAULT_MODEL', () => {
  it('is a self-contained offline vision model (no network resolve at init)', () => {
    expect(LOOKIE_DEFAULT_MODEL.origin).toBe(ModelOrigin.HF);
    expect(LOOKIE_DEFAULT_MODEL.modelType).toBe(ModelType.VISION);
    expect(LOOKIE_DEFAULT_MODEL.capabilities).toContain('vision');
    expect(LOOKIE_DEFAULT_MODEL.supportsMultimodal).toBe(true);
    expect(LOOKIE_DEFAULT_MODEL.visionEnabled).toBe(true);
  });

  it('bakes the download url and HF file metadata so no fetch is needed', () => {
    expect(LOOKIE_DEFAULT_MODEL.downloadUrl).toMatch(
      /^https:\/\/hf-mirror\.com\/.+\/resolve\/main\/.+\.gguf$/,
    );
    expect(LOOKIE_DEFAULT_MODEL.hfModelFile?.url).toBe(
      LOOKIE_DEFAULT_MODEL.downloadUrl,
    );
    expect(LOOKIE_DEFAULT_MODEL.hfModelFile?.rfilename).toBe(
      LOOKIE_DEFAULT_MODEL.filename,
    );
    expect(LOOKIE_DEFAULT_MODEL.size).toBeGreaterThan(0);
    expect(LOOKIE_DEFAULT_MODEL.params).toBeGreaterThan(0);
  });

  it('points the SmolVLM repo/filename at a downloadable GGUF', () => {
    expect(LOOKIE_DEFAULT_MODEL.repo).toBe('SmolVLM-500M-Instruct-GGUF');
    expect(LOOKIE_DEFAULT_MODEL.filename).toMatch(/\.gguf$/);
    expect(LOOKIE_DEFAULT_MODEL.id).toBe(
      `${LOOKIE_DEFAULT_MODEL.author}/${LOOKIE_DEFAULT_MODEL.repo}/${LOOKIE_DEFAULT_MODEL.filename}`,
    );
  });

  it('carries a projection model so vision pairing works offline', () => {
    expect(LOOKIE_DEFAULT_MODEL.defaultProjectionModel).toBeTruthy();
    expect(
      LOOKIE_DEFAULT_MODEL.compatibleProjectionModels?.length,
    ).toBeGreaterThan(0);
    expect(LOOKIE_DEFAULT_MODEL.compatibleProjectionModels).toContain(
      LOOKIE_DEFAULT_MODEL.defaultProjectionModel,
    );
  });

  it('starts not downloaded so the user pulls it via the normal flow', () => {
    expect(LOOKIE_DEFAULT_MODEL.isDownloaded).toBe(false);
    expect(LOOKIE_DEFAULT_MODEL.isLocal).toBe(false);
  });
});

describe('VANTA_DEFAULT_MODEL', () => {
  it('is the Huihui Qwen3 abliterated GGUF via hf-mirror, text-only', () => {
    expect(VANTA_DEFAULT_MODEL.id).toBe(
      'mradermacher/Huihui-Qwen3-4B-abliterated-v2-GGUF/Huihui-Qwen3-4B-abliterated-v2.Q4_K_M.gguf',
    );
    expect(VANTA_DEFAULT_MODEL.downloadUrl).toBe(
      'https://hf-mirror.com/mradermacher/Huihui-Qwen3-4B-abliterated-v2-GGUF/resolve/main/Huihui-Qwen3-4B-abliterated-v2.Q4_K_M.gguf',
    );
    expect(VANTA_DEFAULT_MODEL.modelType).toBe(ModelType.LLM);
    expect(VANTA_DEFAULT_MODEL.supportsMultimodal).toBe(false);
    expect(VANTA_DEFAULT_MODEL.isDownloaded).toBe(false);
    expect(VANTA_DEFAULT_MODEL.hfModelFile?.url).toBe(
      VANTA_DEFAULT_MODEL.downloadUrl,
    );
  });
});

describe('QWEN3_VL_8B_ABLITERATED_MODEL', () => {
  it('is a vision model with mmproj siblings via hf-mirror', () => {
    expect(QWEN3_VL_8B_ABLITERATED_MODEL.modelType).toBe(ModelType.VISION);
    expect(QWEN3_VL_8B_ABLITERATED_MODEL.capabilities).toContain('vision');
    expect(QWEN3_VL_8B_ABLITERATED_MODEL.supportsMultimodal).toBe(true);
    expect(QWEN3_VL_8B_ABLITERATED_MODEL.visionEnabled).toBe(true);
    expect(QWEN3_VL_8B_ABLITERATED_MODEL.downloadUrl).toMatch(
      /^https:\/\/hf-mirror\.com\/.+Qwen3-VL-8B-Instruct-abliterated\.Q4_K_M\.gguf$/,
    );
    const siblings =
      QWEN3_VL_8B_ABLITERATED_MODEL.hfModel?.siblings?.map(f => f.rfilename) ??
      [];
    expect(siblings).toContain(QWEN3_VL_8B_ABLITERATED_MODEL.filename);
    expect(siblings.some(f => f.includes('mmproj-Q8_0'))).toBe(true);
    expect(siblings.some(f => f.includes('mmproj-f16'))).toBe(true);
  });

  it('pairs with the mmproj projection stub as default', () => {
    expect(QWEN3_VL_8B_ABLITERATED_MODEL.defaultProjectionModel).toBe(
      QWEN3_VL_8B_ABLITERATED_MMPROJ_MODEL.id,
    );
    expect(QWEN3_VL_8B_ABLITERATED_MODEL.compatibleProjectionModels).toContain(
      QWEN3_VL_8B_ABLITERATED_MMPROJ_MODEL.id,
    );
    expect(QWEN3_VL_8B_ABLITERATED_MMPROJ_MODEL.modelType).toBe(
      ModelType.PROJECTION,
    );
    expect(QWEN3_VL_8B_ABLITERATED_MMPROJ_MODEL.downloadUrl).toContain(
      'hf-mirror.com',
    );
  });
});
