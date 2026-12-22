package app.novelstudio;

import android.content.Context;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;

/**
 * Kengine（Metheus / Kroma 开源骁龙 Hexagon NPU 推理引擎）原生宿主。
 * 说明：
 * 1. 将 Pixfanthav/Kengine 编译产物 libkengine.so 与对应架构 DSP 库（如小米 14 骁龙 8 Gen 3 对应 libkengine_skel_v75.so）
 *    放入 lib/arm64-v8a/ 后即可直接加载，无需高通 QNN SDK。
 * 2. 若尚未放入 .so，本类安全降级并给出清晰的部署提示，不影响 App 启动和 Local Dream 引擎运行。
 */
public class KengineHost {
    private static volatile boolean libAvailable = false;
    private static volatile boolean loaded = false;
    private static volatile String activeModelDir = "";
    private static volatile String activeModelType = "anima_turbo";
    private static volatile String activeQuant = "int8";
    private static volatile String lastError = "";
    private static final StringBuilder logBuf = new StringBuilder();

    static {
        try {
            System.loadLibrary("kengine");
            libAvailable = true;
            appendLog("[Kengine] libkengine.so 加载成功");
        } catch (Throwable t) {
            libAvailable = false;
            lastError = "未检测到 libkengine.so（请将 Kengine 编译产物放入 lib/arm64-v8a/）";
            appendLog("[Kengine] " + lastError);
        }
    }

    // 与 Pixfanthav/Kengine 对接的 JNI 入口（需在 libkengine JNI 包装层导出同名符号）
    private static native int nativeInit(String dspLibDir, String modelDir, String modelType, String quant);
    private static native void nativeUnload();
    private static native String nativeGenerateJson(String requestJson);

    private static synchronized void appendLog(String line) {
        if (logBuf.length() > 16000) logBuf.delete(0, 6000);
        logBuf.append(line).append('\n');
    }

    public static synchronized String getLog() {
        return logBuf.toString();
    }

    public static String detectHexagonArch() {
        String soc = (Build.VERSION.SDK_INT >= 31 ? Build.SOC_MODEL : Build.HARDWARE);
        String s = String.valueOf(soc).toUpperCase();
        if (s.contains("SM8750") || s.contains("8 ELITE")) return "v79";
        if (s.contains("SM8650")) return "v75"; // 骁龙 8 Gen 3（小米 14）
        if (s.contains("SM8550")) return "v73"; // 骁龙 8 Gen 2
        return "v75";
    }

    public static synchronized boolean start(Context ctx, String modelDir, String modelType, String quant) {
        activeModelDir = modelDir == null ? "" : modelDir.trim();
        activeModelType = (modelType == null || modelType.isEmpty()) ? "anima_turbo" : modelType;
        activeQuant = (quant == null || quant.isEmpty()) ? "int8" : quant;

        if (activeModelDir.isEmpty() || !new File(activeModelDir).exists()) {
            lastError = "模型目录不存在：" + activeModelDir;
            appendLog("[Kengine] " + lastError);
            return false;
        }
        if (!libAvailable) {
            lastError = "未检测到 libkengine.so，请从 github.com/Pixfanthav/Kengine 获取并放入 lib/arm64-v8a/";
            appendLog("[Kengine] " + lastError);
            return false;
        }
        try {
            String nativeDir = ctx.getApplicationInfo().nativeLibraryDir;
            appendLog("[Kengine] 初始化 NPU (" + detectHexagonArch() + ") model=" + activeModelType + " quant=" + activeQuant);
            int rc = nativeInit(nativeDir, activeModelDir, activeModelType, activeQuant);
            if (rc == 0) {
                loaded = true;
                lastError = "";
                appendLog("[Kengine] 模型加载就绪");
                return true;
            }
            loaded = false;
            lastError = "nativeInit 返回错误码 " + rc;
            appendLog("[Kengine] 加载失败：" + lastError);
            return false;
        } catch (UnsatisfiedLinkError e) {
            loaded = false;
            lastError = "JNI 桥接符号未导出：" + e.getMessage();
            appendLog("[Kengine] " + lastError);
            return false;
        } catch (Throwable t) {
            loaded = false;
            lastError = "初始化异常：" + t.getMessage();
            appendLog("[Kengine] " + lastError);
            return false;
        }
    }

    public static synchronized void stop() {
        if (loaded && libAvailable) {
            try { nativeUnload(); } catch (Throwable ignored) {}
        }
        loaded = false;
        appendLog("[Kengine] 已卸载");
    }

    public static synchronized String generate(String reqJson) {
        try {
            if (!libAvailable) {
                return errorJson("未检测到 libkengine.so，请先部署 Kengine 原生库");
            }
            if (!loaded) {
                return errorJson("Kengine 尚未加载模型，请先在引擎页点击「加载引擎」");
            }
            appendLog("[Kengine] 开始生图 (" + activeModelType + " / " + activeQuant + ")…");
            String out = nativeGenerateJson(reqJson);
            if (out == null || out.trim().isEmpty()) {
                return errorJson("Kengine 返回空结果");
            }
            appendLog("[Kengine] 生图完成");
            return out;
        } catch (UnsatisfiedLinkError e) {
            return errorJson("Kengine JNI 符号未链接：" + e.getMessage());
        } catch (Throwable t) {
            return errorJson("Kengine 生图异常：" + t.getMessage());
        }
    }

    public static synchronized String statusJson(Context ctx) {
        try {
            JSONObject o = new JSONObject();
            String nativeDir = ctx.getApplicationInfo().nativeLibraryDir;
            String arch = detectHexagonArch();
            boolean hasHost = new File(nativeDir, "libkengine.so").exists();
            boolean hasSkel = new File(nativeDir, "libkengine_skel_" + arch + ".so").exists();
            o.put("libAvailable", libAvailable);
            o.put("hasHostSo", hasHost);
            o.put("hasSkelSo", hasSkel);
            o.put("hexagonArch", arch);
            o.put("running", loaded);
            o.put("modelDir", activeModelDir);
            o.put("modelType", activeModelType);
            o.put("quant", activeQuant);
            o.put("error", lastError);
            o.put("log", getLog());

            // 探测已选目录下包含哪些权重组件（兼容 Metheus/Kroma 的 transformer / transformer_q8 / text_encoder / vae 结构）
            JSONArray detected = new JSONArray();
            if (!activeModelDir.isEmpty()) {
                File dir = new File(activeModelDir);
                for (String sub : new String[]{"transformer", "transformer_q8", "transformer_q4", "text_encoder", "text_encoder_q8", "vae"}) {
                    if (new File(dir, sub).exists()) detected.put(sub);
                }
            }
            o.put("detectedParts", detected);
            return o.toString();
        } catch (Exception e) {
            return "{\"running\":false,\"libAvailable\":false}";
        }
    }

    private static String errorJson(String msg) {
        try {
            JSONObject o = new JSONObject();
            o.put("error", msg);
            return o.toString();
        } catch (Exception e) {
            return "{\"error\":\"unknown\"}";
        }
    }
}
