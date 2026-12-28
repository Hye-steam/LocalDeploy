// Built-in SD1.5 MNN diffusion pipeline (LocalDeploy v0.5.0).
// Self-implemented on Alibaba MNN (Apache-2.0) Interpreter API:
// CLIP text encoder (clip_v2.mnn, input_embedding) -> UNet (unet.mnn)
// with DDIM scheduler + CFG -> VAE decoder (vae_decoder.mnn).
// Model package format: xororz/sd-mnn zip (token_emb.bin fp16,
// pos_emb.bin, tokenizer.json, *.mnn + *.mnn.weight).
#include <jni.h>
#include <android/log.h>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <memory>
#include <random>
#include <string>
#include <vector>
#include <MNN/Interpreter.hpp>
#include <MNN/Tensor.hpp>

#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, "SdMnn", __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, "SdMnn", __VA_ARGS__)

namespace {

float halfToFloat(uint16_t h) {
  uint32_t sign = (h & 0x8000u) << 16;
  uint32_t exp = (h >> 10) & 0x1f;
  uint32_t frac = h & 0x3ff;
  uint32_t bits;
  if (exp == 0) {
    if (frac == 0) bits = sign;
    else { exp = 1; while (!(frac & 0x400)) { frac <<= 1; exp--; } frac &= 0x3ff; bits = sign | ((exp + 112) << 23) | (frac << 13); }
  } else if (exp == 31) bits = sign | 0x7f800000u | (frac << 13);
  else bits = sign | ((exp + 112) << 23) | (frac << 13);
  float f; std::memcpy(&f, &bits, 4); return f;
}

std::vector<uint8_t> readFile(const std::string& path) {
  FILE* fp = fopen(path.c_str(), "rb");
  if (!fp) return {};
  fseek(fp, 0, SEEK_END); long n = ftell(fp); fseek(fp, 0, SEEK_SET);
  std::vector<uint8_t> buf(n);
  if (n > 0 && fread(buf.data(), 1, n, fp) != (size_t)n) buf.clear();
  fclose(fp); return buf;
}

struct Model {
  std::shared_ptr<MNN::Interpreter> interp;
  MNN::Session* session = nullptr;
  bool load(const std::string& path, int threads, bool useOpenCL) {
    interp.reset(MNN::Interpreter::createFromFile(path.c_str()));
    if (!interp) { LOGE("createFromFile failed %s", path.c_str()); return false; }
    MNN::ScheduleConfig cfg;
    cfg.type = useOpenCL ? MNN_FORWARD_OPENCL : MNN_FORWARD_CPU;
    cfg.numThread = threads;
    MNN::BackendConfig bc;
    bc.precision = MNN::BackendConfig::Precision_High;
    bc.power = MNN::BackendConfig::Power_High;
    cfg.backendConfig = &bc;
    session = interp->createSession(cfg);
    if (!session && useOpenCL) { // fall back to CPU
      cfg.type = MNN_FORWARD_CPU;
      session = interp->createSession(cfg);
    }
    return session != nullptr;
  }
  // run with named float inputs, return named output as floats
  bool run(const std::vector<std::pair<std::string, std::pair<std::vector<int>, std::vector<float>>>>& inputs,
           const std::string& outName, std::vector<float>& out, std::vector<int>& outShape) {
    for (auto& in : inputs) {
      auto* t = interp->getSessionInput(session, in.first.c_str());
      if (!t) { LOGE("no input %s", in.first.c_str()); return false; }
      interp->resizeTensor(t, in.second.first);
    }
    interp->resizeSession(session);
    for (auto& in : inputs) {
      auto* t = interp->getSessionInput(session, in.first.c_str());
      MNN::Tensor host(t, MNN::Tensor::CAFFE);
      std::memcpy(host.host<float>(), in.second.second.data(), in.second.second.size() * sizeof(float));
      t->copyFromHostTensor(&host);
    }
    auto code = interp->runSession(session);
    if (code != MNN::NO_ERROR) { LOGE("runSession code %d", (int)code); return false; }
    auto* o = interp->getSessionOutput(session, outName.c_str());
    if (!o) { LOGE("no output %s", outName.c_str()); return false; }
    MNN::Tensor host(o, MNN::Tensor::CAFFE);
    o->copyToHostTensor(&host);
    outShape = host.shape();
    size_t n = 1; for (int d : outShape) n *= (size_t)d;
    out.assign(host.host<float>(), host.host<float>() + n);
    return true;
  }
};

std::string g_error;

} // namespace

extern "C" JNIEXPORT jbyteArray JNICALL
Java_com_pocketpal_SdMnnEngine_nativeGenerate(
    JNIEnv* env, jobject thiz, jstring jModelDir, jintArray jPromptIds,
    jintArray jNegIds, jint width, jint height, jint steps, jfloat cfgScale,
    jlong seed, jobject progressCb) {
  g_error.clear();
  const char* dirC = env->GetStringUTFChars(jModelDir, nullptr);
  std::string dir = dirC; env->ReleaseStringUTFChars(jModelDir, dirC);
  auto getIds = [&](jintArray a) {
    std::vector<int> v(77, 49407);
    jsize n = env->GetArrayLength(a);
    std::vector<jint> tmp(n);
    env->GetIntArrayRegion(a, 0, n, tmp.data());
    for (int i = 0; i < 77 && i < n; i++) v[i] = tmp[i];
    return v;
  };
  auto promptIds = getIds(jPromptIds);
  auto negIds = getIds(jNegIds);
  int threads = 4;

  // --- embeddings: token_emb.bin fp16 [49408,768], pos_emb.bin [77,768] fp32 or fp16
  auto tokEmb = readFile(dir + "/token_emb.bin");
  auto posEmb = readFile(dir + "/pos_emb.bin");
  if (tokEmb.empty() || posEmb.empty()) { g_error = "模型缺少 token_emb.bin/pos_emb.bin"; return nullptr; }
  const int D = 768, L = 77;
  bool tokFp16 = tokEmb.size() < (size_t)49408 * D * 4;
  bool posFp32 = posEmb.size() >= (size_t)L * D * 4;
  auto embed = [&](const std::vector<int>& ids) {
    std::vector<float> e(L * D);
    for (int i = 0; i < L; i++) {
      int id = ids[i]; if (id < 0 || id >= 49408) id = 49407;
      for (int j = 0; j < D; j++) {
        float t = tokFp16 ? halfToFloat(((uint16_t*)tokEmb.data())[id * D + j])
                          : ((float*)tokEmb.data())[id * D + j];
        float p = posFp32 ? ((float*)posEmb.data())[i * D + j]
                          : halfToFloat(((uint16_t*)posEmb.data())[i * D + j]);
        e[i * D + j] = t + p;
      }
    }
    return e;
  };

  // --- CLIP
  Model clip;
  if (!clip.load(dir + "/clip_v2.mnn", threads, false)) { g_error = "clip_v2.mnn 加载失败"; return nullptr; }
  std::vector<float> cond, uncond; std::vector<int> shape;
  if (!clip.run({{"input_embedding", {{1, L, D}, embed(promptIds)}}}, "last_hidden_state", cond, shape) ||
      !clip.run({{"input_embedding", {{1, L, D}, embed(negIds)}}}, "last_hidden_state", uncond, shape)) {
    g_error = "CLIP 推理失败"; return nullptr;
  }
  clip.interp.reset(); tokEmb.clear(); posEmb.clear();

  // --- scheduler: scaled_linear betas, DDIM eta=0
  const int T = 1000;
  std::vector<double> alphasCum(T);
  {
    double b0 = std::sqrt(0.00085), b1 = std::sqrt(0.012), prod = 1.0;
    for (int i = 0; i < T; i++) {
      double beta = std::pow(b0 + (b1 - b0) * i / (T - 1), 2);
      prod *= (1.0 - beta); alphasCum[i] = prod;
    }
  }
  std::vector<int> timesteps;
  for (int i = 0; i < steps; i++) timesteps.push_back((int)((steps - 1 - i) * (double)T / steps) + T / steps - 1 > T - 1 ? T - 1 : (int)((steps - 1 - i) * (double)T / steps) + T / steps - 1);
  // standard DDIM timestep spacing
  timesteps.clear();
  int stepRatio = T / steps;
  for (int i = steps - 1; i >= 0; i--) timesteps.push_back(i * stepRatio + stepRatio - 1 > T - 1 ? T - 1 : i * stepRatio + stepRatio - 1);

  int lh = height / 8, lw = width / 8, C = 4;
  size_t latentN = (size_t)C * lh * lw;
  std::mt19937 rng((uint32_t)(seed < 0 ? (uint32_t)time(nullptr) : seed));
  std::normal_distribution<float> gauss(0.f, 1.f);
  std::vector<float> latent(latentN);
  for (auto& x : latent) x = gauss(rng);

  Model unet;
  if (!unet.load(dir + "/unet.mnn", threads, true)) { g_error = "unet.mnn 加载失败"; return nullptr; }

  jclass cbCls = progressCb ? env->GetObjectClass(progressCb) : nullptr;
  jmethodID cbMethod = cbCls ? env->GetMethodID(cbCls, "onProgress", "(II)V") : nullptr;

  std::vector<float> enc2; enc2.reserve(2 * L * D);
  enc2.insert(enc2.end(), uncond.begin(), uncond.end());
  enc2.insert(enc2.end(), cond.begin(), cond.end());

  for (int si = 0; si < steps; si++) {
    int t = timesteps[si];
    int tPrev = (si + 1 < steps) ? timesteps[si + 1] : -1;
    std::vector<float> sample2; sample2.reserve(2 * latentN);
    sample2.insert(sample2.end(), latent.begin(), latent.end());
    sample2.insert(sample2.end(), latent.begin(), latent.end());
    std::vector<float> eps; std::vector<int> oshape;
    bool ok = unet.run({
        {"sample", {{2, C, lh, lw}, sample2}},
        {"timestep", {{2}, {(float)t, (float)t}}},
        {"encoder_hidden_states", {{2, L, D}, enc2}},
      }, "out_sample", eps, oshape);
    if (!ok || eps.size() < 2 * latentN) { g_error = "UNet 推理失败 step " + std::to_string(si); return nullptr; }
    double aT = alphasCum[t];
    double aPrev = tPrev >= 0 ? alphasCum[tPrev] : 1.0;
    double sqrtA = std::sqrt(aT), sqrt1mA = std::sqrt(1 - aT);
    double sqrtAPrev = std::sqrt(aPrev), sqrt1mAPrev = std::sqrt(1 - aPrev);
    for (size_t i = 0; i < latentN; i++) {
      float e = eps[i] + cfgScale * (eps[latentN + i] - eps[i]);
      double x0 = (latent[i] - sqrt1mA * e) / sqrtA;
      latent[i] = (float)(sqrtAPrev * x0 + sqrt1mAPrev * e);
    }
    if (cbMethod) env->CallVoidMethod(progressCb, cbMethod, si + 1, steps);
    LOGI("step %d/%d t=%d", si + 1, steps, t);
  }
  unet.interp.reset();

  // --- VAE decode (latent scale 0.18215)
  for (auto& x : latent) x /= 0.18215f;
  Model vae;
  if (!vae.load(dir + "/vae_decoder.mnn", threads, true)) { g_error = "vae_decoder.mnn 加载失败"; return nullptr; }
  std::vector<float> img; std::vector<int> ishape;
  if (!vae.run({{"latent_sample", {{1, C, lh, lw}, latent}}}, "sample", img, ishape)) {
    g_error = "VAE 解码失败"; return nullptr;
  }
  // ishape [1,3,H,W], values ~[-1,1]
  int H = ishape.size() == 4 ? ishape[2] : height;
  int W = ishape.size() == 4 ? ishape[3] : width;
  std::vector<uint8_t> rgb((size_t)W * H * 3);
  for (int i = 0; i < W * H; i++) {
    for (int c = 0; c < 3; c++) {
      float v = img[(size_t)c * W * H + i];
      v = (v + 1.f) * 0.5f;
      rgb[(size_t)i * 3 + c] = (uint8_t)std::max(0.f, std::min(1.f, v)) * 255;
    }
  }
  jbyteArray out = env->NewByteArray((jsize)rgb.size());
  env->SetByteArrayRegion(out, 0, (jsize)rgb.size(), (jbyte*)rgb.data());
  return out;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_pocketpal_SdMnnEngine_nativeLastError(JNIEnv* env, jobject) {
  return env->NewStringUTF(g_error.c_str());
}
