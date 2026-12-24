import {HuggingFaceModel, Model, ModelOrigin, ModelType} from '../utils/types';
import {chatTemplates} from '../utils/chat';
import {defaultCompletionParams} from '../utils/completionSettingsVersions';

// Built-in pal models ship as self-contained offline constants (no network
// resolve at pal init). All download URLs go through hf-mirror.com so first
// download works where huggingface.co is unreachable/slow.
const HF_MIRROR = 'https://hf-mirror.com';

const mirrorFileUrl = (repo: string, filename: string): string =>
  `${HF_MIRROR}/${repo}/resolve/main/${filename}`;

interface BuiltinFile {
  filename: string;
  size: number;
}

const hfModelStub = (repo: string, files: BuiltinFile[]): HuggingFaceModel =>
  ({
    id: repo,
    author: repo.split('/')[0],
    url: `${HF_MIRROR}/${repo}`,
    siblings: files.map(file => ({
      rfilename: file.filename,
      url: mirrorFileUrl(repo, file.filename),
      size: file.size,
    })),
  }) as unknown as HuggingFaceModel;

const hfModelFile = (repo: string, file: BuiltinFile) => ({
  rfilename: file.filename,
  url: mirrorFileUrl(repo, file.filename),
  size: file.size,
  canFitInStorage: true,
});

// The SmolVLM repo subset hfAsModel/addHFModel read: the LLM file plus both
// mmproj siblings. Carrying this lets the download warning route through
// downloadHFModel→addHFModel, which materializes the LLM + mmproj Models into
// the store and downloads both, instead of looking up an id that was never
// reconciled in.
const LOOKIE_REPO = 'ggml-org/SmolVLM-500M-Instruct-GGUF';
const LOOKIE_FILE: BuiltinFile = {
  filename: 'SmolVLM-500M-Instruct-Q8_0.gguf',
  size: 436806912,
};
const LOOKIE_MMPROJ_Q8: BuiltinFile = {
  filename: 'mmproj-SmolVLM-500M-Instruct-Q8_0.gguf',
  size: 108783360,
};
const LOOKIE_MMPROJ_F16: BuiltinFile = {
  filename: 'mmproj-SmolVLM-500M-Instruct-f16.gguf',
  size: 199468800,
};

// Default model for the built-in Lookie pal. It is a vision model outside the
// device-rule tiers, so it ships as a self-contained offline constant rather
// than being resolved over the network at pal init.
export const LOOKIE_DEFAULT_MODEL: Model = {
  id: `${LOOKIE_REPO}/${LOOKIE_FILE.filename}`,
  author: 'ggml-org',
  repo: 'SmolVLM-500M-Instruct-GGUF',
  name: 'SmolVLM2-500M-Instruct (Q8_0)',
  type: 'SmolVLM',
  capabilities: ['vision'],
  visionEnabled: true,
  size: LOOKIE_FILE.size,
  params: 409252800,
  isDownloaded: false,
  downloadUrl: mirrorFileUrl(LOOKIE_REPO, LOOKIE_FILE.filename),
  hfUrl: `${HF_MIRROR}/${LOOKIE_REPO}`,
  progress: 0,
  filename: LOOKIE_FILE.filename,
  isLocal: false,
  origin: ModelOrigin.HF,
  modelType: ModelType.VISION,
  defaultChatTemplate: chatTemplates.smolVLM,
  chatTemplate: chatTemplates.smolVLM,
  defaultCompletionSettings: {
    ...defaultCompletionParams,
    n_predict: 500,
    temperature: 0.7,
  },
  completionSettings: {
    ...defaultCompletionParams,
    n_predict: 500,
    temperature: 0.7,
  },
  defaultStopWords: ['<|endoftext|>', '<|im_end|>', '<end_of_utterance>'],
  stopWords: ['<|endoftext|>', '<|im_end|>', '<end_of_utterance>'],
  hfModel: hfModelStub(LOOKIE_REPO, [
    LOOKIE_FILE,
    LOOKIE_MMPROJ_Q8,
    LOOKIE_MMPROJ_F16,
  ]),
  hfModelFile: hfModelFile(LOOKIE_REPO, LOOKIE_FILE),
  supportsMultimodal: true,
  compatibleProjectionModels: [
    `${LOOKIE_REPO}/${LOOKIE_MMPROJ_Q8.filename}`,
    `${LOOKIE_REPO}/${LOOKIE_MMPROJ_F16.filename}`,
  ],
  defaultProjectionModel: `${LOOKIE_REPO}/${LOOKIE_MMPROJ_Q8.filename}`,
};

// Default model for the built-in Vanta pal: Huihui's abliterated Qwen3 4B
// (GGUF quant by mradermacher). Q4_K_M ≈2.5 GB matches the onboarding "best"
// tier footprint, so it stays runnable on mid/high phones; the 8B abliterated
// build is the VL preset below instead. Exact byte size is approximate
// (upstream lists rounded GB) — 待核实 against the repo file list.
const VANTA_REPO = 'mradermacher/Huihui-Qwen3-4B-abliterated-v2-GGUF';
const VANTA_FILE: BuiltinFile = {
  filename: 'Huihui-Qwen3-4B-abliterated-v2.Q4_K_M.gguf',
  size: 2500000000,
};

export const VANTA_DEFAULT_MODEL: Model = {
  id: `${VANTA_REPO}/${VANTA_FILE.filename}`,
  author: 'mradermacher',
  repo: 'Huihui-Qwen3-4B-abliterated-v2-GGUF',
  name: 'Huihui Qwen3 4B Abliterated v2 (Q4_K_M)',
  type: 'Qwen3',
  size: VANTA_FILE.size,
  params: 4020000000,
  isDownloaded: false,
  downloadUrl: mirrorFileUrl(VANTA_REPO, VANTA_FILE.filename),
  hfUrl: `${HF_MIRROR}/${VANTA_REPO}`,
  progress: 0,
  filename: VANTA_FILE.filename,
  isLocal: false,
  origin: ModelOrigin.HF,
  modelType: ModelType.LLM,
  defaultChatTemplate: chatTemplates.chatML,
  chatTemplate: chatTemplates.chatML,
  defaultCompletionSettings: {
    ...defaultCompletionParams,
    temperature: 0.7,
    enable_thinking: false,
  },
  completionSettings: {
    ...defaultCompletionParams,
    temperature: 0.7,
    enable_thinking: false,
  },
  defaultStopWords: ['<|im_end|>', '<|endoftext|>'],
  stopWords: ['<|im_end|>', '<|endoftext|>'],
  hfModel: hfModelStub(VANTA_REPO, [VANTA_FILE]),
  hfModelFile: hfModelFile(VANTA_REPO, VANTA_FILE),
  supportsMultimodal: false,
  visionEnabled: false,
};

// Qwen3-VL-8B abliterated vision preset. Base model is
// huihui-ai/Huihui-Qwen3-VL-8B-Instruct-abliterated; the downloadable GGUF
// (LLM + mmproj siblings) is mradermacher's quant repo. Q4_K_M ≈4.68 GB +
// mmproj-Q8_0 ≈717 MB, so ModelStore only surfaces it on high/flagship
// device tiers. Exact byte sizes are approximate (upstream lists rounded
// GB/MB) — 待核实 against the repo file list.
const QWEN3_VL_REPO =
  'mradermacher/Huihui-Qwen3-VL-8B-Instruct-abliterated-GGUF';
const QWEN3_VL_FILE: BuiltinFile = {
  filename: 'Huihui-Qwen3-VL-8B-Instruct-abliterated.Q4_K_M.gguf',
  size: 4680000000,
};
const QWEN3_VL_MMPROJ_Q8: BuiltinFile = {
  filename: 'Huihui-Qwen3-VL-8B-Instruct-abliterated.mmproj-Q8_0.gguf',
  size: 717440000,
};
const QWEN3_VL_MMPROJ_F16: BuiltinFile = {
  filename: 'Huihui-Qwen3-VL-8B-Instruct-abliterated.mmproj-f16.gguf',
  size: 1080000000,
};

export const QWEN3_VL_8B_ABLITERATED_MODEL: Model = {
  id: `${QWEN3_VL_REPO}/${QWEN3_VL_FILE.filename}`,
  author: 'mradermacher',
  repo: 'Huihui-Qwen3-VL-8B-Instruct-abliterated-GGUF',
  name: 'Huihui Qwen3-VL 8B Abliterated (Q4_K_M)',
  type: 'Qwen3-VL',
  capabilities: ['vision'],
  visionEnabled: true,
  size: QWEN3_VL_FILE.size,
  params: 8000000000,
  isDownloaded: false,
  downloadUrl: mirrorFileUrl(QWEN3_VL_REPO, QWEN3_VL_FILE.filename),
  hfUrl: `${HF_MIRROR}/${QWEN3_VL_REPO}`,
  progress: 0,
  filename: QWEN3_VL_FILE.filename,
  isLocal: false,
  origin: ModelOrigin.HF,
  modelType: ModelType.VISION,
  defaultChatTemplate: chatTemplates.chatML,
  chatTemplate: chatTemplates.chatML,
  defaultCompletionSettings: {
    ...defaultCompletionParams,
    temperature: 0.7,
    enable_thinking: false,
  },
  completionSettings: {
    ...defaultCompletionParams,
    temperature: 0.7,
    enable_thinking: false,
  },
  defaultStopWords: ['<|im_end|>', '<|endoftext|>'],
  stopWords: ['<|im_end|>', '<|endoftext|>'],
  hfModel: hfModelStub(QWEN3_VL_REPO, [
    QWEN3_VL_FILE,
    QWEN3_VL_MMPROJ_Q8,
    QWEN3_VL_MMPROJ_F16,
  ]),
  hfModelFile: hfModelFile(QWEN3_VL_REPO, QWEN3_VL_FILE),
  supportsMultimodal: true,
  compatibleProjectionModels: [
    `${QWEN3_VL_REPO}/${QWEN3_VL_MMPROJ_Q8.filename}`,
    `${QWEN3_VL_REPO}/${QWEN3_VL_MMPROJ_F16.filename}`,
  ],
  defaultProjectionModel: `${QWEN3_VL_REPO}/${QWEN3_VL_MMPROJ_Q8.filename}`,
};

// Projection stub paired with the VL preset above, so the preset list carries
// a resolvable mmproj row (mirrors how rule presets push their projector).
export const QWEN3_VL_8B_ABLITERATED_MMPROJ_MODEL: Model = {
  id: `${QWEN3_VL_REPO}/${QWEN3_VL_MMPROJ_Q8.filename}`,
  author: 'mradermacher',
  repo: 'Huihui-Qwen3-VL-8B-Instruct-abliterated-GGUF',
  name: 'Huihui Qwen3-VL 8B Abliterated mmproj (Q8_0)',
  type: 'Qwen3-VL',
  size: QWEN3_VL_MMPROJ_Q8.size,
  params: 0,
  isDownloaded: false,
  downloadUrl: mirrorFileUrl(QWEN3_VL_REPO, QWEN3_VL_MMPROJ_Q8.filename),
  hfUrl: `${HF_MIRROR}/${QWEN3_VL_REPO}`,
  progress: 0,
  filename: QWEN3_VL_MMPROJ_Q8.filename,
  isLocal: false,
  origin: ModelOrigin.HF,
  modelType: ModelType.PROJECTION,
  defaultChatTemplate: chatTemplates.chatML,
  chatTemplate: chatTemplates.chatML,
  defaultCompletionSettings: {...defaultCompletionParams},
  completionSettings: {...defaultCompletionParams},
  defaultStopWords: ['<|im_end|>', '<|endoftext|>'],
  stopWords: ['<|im_end|>', '<|endoftext|>'],
  hfModel: hfModelStub(QWEN3_VL_REPO, [
    QWEN3_VL_FILE,
    QWEN3_VL_MMPROJ_Q8,
    QWEN3_VL_MMPROJ_F16,
  ]),
  hfModelFile: hfModelFile(QWEN3_VL_REPO, QWEN3_VL_MMPROJ_Q8),
  supportsMultimodal: false,
};
