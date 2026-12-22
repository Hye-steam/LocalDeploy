#include <jni.h>
#include <string>
#include <vector>
#include <mutex>
#include <android/log.h>
#include "llama.h"

#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, "LlamaJNI", __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, "LlamaJNI", __VA_ARGS__)

static std::mutex g_mutex;
static llama_model* g_model = nullptr;
static llama_context* g_ctx = nullptr;
static int g_n_ctx = 4096;
static int g_n_threads = 6;
static volatile bool g_stop = false;

static std::string escape_json(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 16);
    for (unsigned char c : s) {
        switch (c) {
            case '\"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    snprintf(buf, sizeof(buf), "\\u%04x", c);
                    out += buf;
                } else {
                    out += (char)c;
                }
        }
    }
    return out;
}

// Minimal JSON string field extractor (prompt & maxTokens)
static std::string extract_json_str(const std::string& json, const char* key) {
    std::string pat = std::string("\"") + key + "\"";
    auto p = json.find(pat);
    if (p == std::string::npos) return "";
    p = json.find(':', p + pat.size());
    if (p == std::string::npos) return "";
    p = json.find('"', p + 1);
    if (p == std::string::npos) return "";
    std::string res;
    for (size_t i = p + 1; i < json.size(); ++i) {
        char c = json[i];
        if (c == '\\' && i + 1 < json.size()) {
            char n = json[++i];
            if (n == 'n') res += '\n';
            else if (n == 'r') res += '\r';
            else if (n == 't') res += '\t';
            else res += n;
        } else if (c == '"') {
            break;
        } else {
            res += c;
        }
    }
    return res;
}

static float extract_json_float(const std::string& json, const char* key, float defVal) {
    std::string pat = std::string("\"") + key + "\"";
    auto p = json.find(pat);
    if (p == std::string::npos) return defVal;
    p = json.find(':', p + pat.size());
    if (p == std::string::npos) return defVal;
    while (p + 1 < json.size() && (json[p + 1] == ' ' || json[p + 1] == '\t')) ++p;
    char* end = nullptr;
    float v = strtof(json.c_str() + p + 1, &end);
    return (end != json.c_str() + p + 1 && v >= 0.0f && v <= 2.5f) ? v : defVal;
}

static int extract_json_int(const std::string& json, const char* key, int defVal) {
    std::string pat = std::string("\"") + key + "\"";
    auto p = json.find(pat);
    if (p == std::string::npos) return defVal;
    p = json.find(':', p + pat.size());
    if (p == std::string::npos) return defVal;
    while (p + 1 < json.size() && (json[p + 1] == ' ' || json[p + 1] == '\t')) ++p;
    return atoi(json.c_str() + p + 1) > 0 ? atoi(json.c_str() + p + 1) : defVal;
}

static void unload_locked() {
    if (g_ctx) { llama_free(g_ctx); g_ctx = nullptr; }
    if (g_model) { llama_model_free(g_model); g_model = nullptr; }
}

extern "C" JNIEXPORT jint JNICALL
Java_app_novelstudio_LlamaHost_nativeLoadModel(
    JNIEnv* env, jclass, jstring jModelPath, jint nCtx, jint nThreads, jint nBatch, jint nGpuLayers,
    jint nUbatch, jboolean useMmap, jboolean useMlock, jboolean useRepack) {
    std::lock_guard<std::mutex> lock(g_mutex);
    unload_locked();

    const char* path = env->GetStringUTFChars(jModelPath, nullptr);
    if (!path) return -1;

    llama_backend_init();

    llama_model_params mparams = llama_model_default_params();
    mparams.n_gpu_layers = nGpuLayers > 0 ? nGpuLayers : 0;
    // 内存设置：mmap/mlock 映射到新版 llama.cpp 的 load_mode；权重重新打包 = use_extra_bufts
    if (useMmap && useMlock)      mparams.load_mode = LLAMA_LOAD_MODE_MMAP_MLOCK;
    else if (useMmap)             mparams.load_mode = LLAMA_LOAD_MODE_MMAP;
    else if (useMlock)            mparams.load_mode = LLAMA_LOAD_MODE_MLOCK;
    else                          mparams.load_mode = LLAMA_LOAD_MODE_NONE;
    mparams.use_extra_bufts = useRepack ? true : false;

    g_model = llama_model_load_from_file(path, mparams);
    env->ReleaseStringUTFChars(jModelPath, path);
    if (!g_model) {
        LOGE("Failed to load GGUF model");
        return -2;
    }

    llama_context_params cparams = llama_context_default_params();
    g_n_ctx = nCtx > 0 ? nCtx : 4096;
    g_n_threads = nThreads > 0 ? nThreads : 6;
    cparams.n_ctx = (uint32_t)g_n_ctx;
    cparams.n_batch = (uint32_t)(nBatch > 0 ? nBatch : 512);
    cparams.n_ubatch = (uint32_t)(nUbatch > 0 ? nUbatch : cparams.n_batch);
    if (cparams.n_ubatch > cparams.n_batch) cparams.n_ubatch = cparams.n_batch;
    cparams.n_threads = g_n_threads;
    cparams.n_threads_batch = g_n_threads;

    g_ctx = llama_init_from_model(g_model, cparams);
    if (!g_ctx) {
        LOGE("Failed to create llama_context");
        unload_locked();
        return -3;
    }
    LOGI("Model loaded (ctx=%d threads=%d batch=%u ubatch=%u load_mode=%d repack=%d)", g_n_ctx, g_n_threads, cparams.n_batch, cparams.n_ubatch, (int)mparams.load_mode, (int)mparams.use_extra_bufts);
    return 0;
}

extern "C" JNIEXPORT void JNICALL
Java_app_novelstudio_LlamaHost_nativeUnloadModel(JNIEnv*, jclass) {
    std::lock_guard<std::mutex> lock(g_mutex);
    unload_locked();
    LOGI("Model unloaded");
}

extern "C" JNIEXPORT jstring JNICALL
Java_app_novelstudio_LlamaHost_nativeCompleteJson(JNIEnv* env, jclass hostCls, jstring jReqJson) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (!g_model || !g_ctx) {
        return env->NewStringUTF("{\"error\":\"模型尚未加载\"}");
    }
    const char* rawReq = env->GetStringUTFChars(jReqJson, nullptr);
    std::string req(rawReq ? rawReq : "{}");
    env->ReleaseStringUTFChars(jReqJson, rawReq);

    std::string prompt = extract_json_str(req, "prompt");
    int maxTokens = extract_json_int(req, "maxTokens", 1024);
    float temp = extract_json_float(req, "temp", extract_json_float(req, "temperature", 0.7f));

    const llama_vocab* vocab = llama_model_get_vocab(g_model);
    std::vector<llama_token> tokens(prompt.size() + 32);
    int n_prompt = llama_tokenize(vocab, prompt.c_str(), (int)prompt.size(), tokens.data(), (int)tokens.size(), true, true);
    if (n_prompt < 0) {
        tokens.resize(-n_prompt);
        n_prompt = llama_tokenize(vocab, prompt.c_str(), (int)prompt.size(), tokens.data(), (int)tokens.size(), true, true);
    }
    tokens.resize(n_prompt > 0 ? n_prompt : 0);

    g_stop = false;
    llama_memory_clear(llama_get_memory(g_ctx), true);
    llama_batch batch = llama_batch_get_one(tokens.data(), (int32_t)tokens.size());
    if (llama_decode(g_ctx, batch) != 0) {
        return env->NewStringUTF("{\"error\":\"llama_decode prefill 失败\"}");
    }
    if (g_stop) return env->NewStringUTF("{\"text\":\"\"}");

    auto sparams = llama_sampler_chain_default_params();
    llama_sampler* smpl = llama_sampler_chain_init(sparams);
    llama_sampler_chain_add(smpl, llama_sampler_init_temp(temp));
    llama_sampler_chain_add(smpl, llama_sampler_init_dist(LLAMA_DEFAULT_SEED));

    std::string outText;
    std::string pending;
    jmethodID onTok = hostCls ? env->GetStaticMethodID(hostCls, "onNativeToken", "(Ljava/lang/String;)V") : nullptr;
    auto flushPending = [&](bool force) {
        if (!onTok || pending.empty()) return;
        size_t cut = pending.size();
        if (!force) {
            // hold back an incomplete UTF-8 tail
            size_t i = pending.size();
            int cont = 0;
            while (i > 0 && (pending[i-1] & 0xC0) == 0x80 && cont < 3) { --i; ++cont; }
            if (i > 0) {
                unsigned char lead = pending[i-1];
                int need = (lead >= 0xF0) ? 4 : (lead >= 0xE0) ? 3 : (lead >= 0xC0) ? 2 : 1;
                if ((int)(pending.size() - (i-1)) < need) cut = i-1;
            }
            if (cut == 0) return;
        }
        std::string piece = pending.substr(0, cut);
        pending.erase(0, cut);
        jstring js = env->NewStringUTF(piece.c_str());
        if (js) { env->CallStaticVoidMethod(hostCls, onTok, js); env->DeleteLocalRef(js); }
        if (env->ExceptionCheck()) env->ExceptionClear();
    };
    for (int i = 0; i < maxTokens && !g_stop; ++i) {
        llama_token tok = llama_sampler_sample(smpl, g_ctx, -1);
        if (llama_vocab_is_eog(vocab, tok)) break;
        char buf[128];
        int n = llama_token_to_piece(vocab, tok, buf, sizeof(buf), 0, true);
        if (n > 0) { outText.append(buf, n); pending.append(buf, n); flushPending(false); }

        llama_batch next = llama_batch_get_one(&tok, 1);
        if (llama_decode(g_ctx, next) != 0) break;
    }
    flushPending(true);
    llama_sampler_free(smpl);

    std::string resp = "{\"text\":\"" + escape_json(outText) + "\"}";
    return env->NewStringUTF(resp.c_str());
}

extern "C" JNIEXPORT void JNICALL
Java_app_novelstudio_LlamaHost_nativeStop(JNIEnv*, jclass) { g_stop = true; }
