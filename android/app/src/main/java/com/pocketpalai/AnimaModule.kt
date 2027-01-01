package com.pocketpal

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.concurrent.thread

/**
 * Built-in Anima-cpu engine (v0.6.0): stable-diffusion.cpp fork
 * (sepiablue-ai, branch anima-lowmem-8) compiled for arm64 in CI and
 * shipped as libsdcli.so (a PIE executable in jniLibs). Runs fully
 * in-app on CPU (Dimensity included), same model set / parameters as
 * the Muse VM anima-cpu setup. Optional WinkyUpscaler2 x4 (ONNX)
 * post-process. Models are downloaded in-app, never bundled.
 */
class AnimaModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {
  override fun getName() = "Anima"

  @Volatile private var process: Process? = null
  @Volatile private var cancelled = false

  private fun emitProgress(step: Int, total: Int, stage: String) {
    try {
      reactApplicationContext
        .getJSModule(com.facebook.react.modules.core.DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit("AnimaProgress", Arguments.createMap().apply {
          putInt("step", step); putInt("total", total); putString("stage", stage)
        })
    } catch (_: Throwable) {}
  }

  @ReactMethod
  fun cancel() {
    cancelled = true
    try { process?.destroy() } catch (_: Throwable) {}
  }

  @ReactMethod
  fun generate(
    modelDir: String, prompt: String, negative: String,
    width: Int, height: Int, steps: Int, cfg: Double, seed: Double,
    upscaleModelPath: String,
    promise: Promise,
  ) {
    thread {
      try {
        cancelled = false
        val dir = File(modelDir)
        val required = listOf(
          "anima-q4.gguf", "qwen3-q4.gguf", "vae.safetensors", "taew.safetensors",
        )
        val missing = required.filter { !File(dir, it).let { f -> f.exists() && f.length() > 0 } }
        if (missing.isNotEmpty()) {
          throw IllegalStateException("Anima 模型不完整，缺 ${missing.joinToString("、")}，请在引擎页一键下载整套")
        }
        val exe = File(reactApplicationContext.applicationInfo.nativeLibraryDir, "libsdcli.so")
        if (!exe.exists()) {
          throw IllegalStateException("内置 Anima 引擎未打包进此 APK（libsdcli.so 缺失），请用新版安装包")
        }
        val w = (width / 16).coerceIn(16, 80) * 16
        val h = (height / 16).coerceIn(16, 80) * 16
        val outFile = File(reactApplicationContext.cacheDir, "anima-out-${System.currentTimeMillis()}.png")
        val threads = Runtime.getRuntime().availableProcessors().coerceIn(2, 4)
        val cmd = mutableListOf(
          exe.absolutePath,
          "--diffusion-model", File(dir, "anima-q4.gguf").absolutePath,
          "--llm", File(dir, "qwen3-q4.gguf").absolutePath,
          "--vae", File(dir, "vae.safetensors").absolutePath,
          "--taesd", File(dir, "taew.safetensors").absolutePath,
          "--mmap", "--attn-type", "flash",
          "-p", prompt,
          "--steps", steps.coerceIn(1, 12).toString(),
          "--cfg-scale", cfg.toString(),
          "--sampling-method", "euler", "--scheduler", "beta",
          "-t", threads.toString(),
          "-s", seed.toLong().toString(),
          "-o", outFile.absolutePath,
        )
        if (negative.isNotBlank()) {
          cmd.add("--negative-prompt"); cmd.add(negative)
        }
        // Large images: two-stage (half size + hires finish), as measured
        // in anima-cpu. Small images draw directly.
        if (w.toLong() * h >= 800_000L) {
          cmd.addAll(listOf(
            "-W", (w / 2 / 16 * 16).toString(), "-H", (h / 2 / 16 * 16).toString(),
            "--hires", "--hires-width", w.toString(), "--hires-height", h.toString(),
            "--hires-sigmas", "0.8,0.0",
          ))
        } else {
          cmd.addAll(listOf("-W", w.toString(), "-H", h.toString()))
        }
        emitProgress(0, steps, "Anima 加载模型中…")
        val pb = ProcessBuilder(cmd)
          .directory(reactApplicationContext.cacheDir)
          .redirectErrorStream(true)
        pb.environment()["HOME"] = reactApplicationContext.cacheDir.absolutePath
        pb.environment()["TMPDIR"] = reactApplicationContext.cacheDir.absolutePath
        // AVX fast-engine paths are x86-only and compile out on arm64;
        // keep them explicitly off if a future build enables them.
        pb.environment()["SD_FAST_BLOCK"] = "0"
        pb.environment()["SD_FAST_CONV"] = "0"
        pb.environment()["SD_FAST_MATMUL"] = "0"
        val proc = pb.start()
        process = proc
        val tail = StringBuilder()
        val progressRe = Regex("""(\d+)\s*/\s*(\d+)""")
        proc.inputStream.bufferedReader().forEachLine { line ->
          if (tail.length > 4000) tail.delete(0, tail.length - 2000)
          tail.append(line).append('\n')
          val m = progressRe.find(line)
          if (m != null) {
            val step = m.groupValues[1].toIntOrNull() ?: 0
            val total = m.groupValues[2].toIntOrNull() ?: 0
            if (total in 1..100 && step in 0..total) {
              emitProgress(step, total, "Anima 生图中 $step/$total 步")
            }
          }
        }
        val code = proc.waitFor()
        process = null
        if (cancelled) throw IllegalStateException("已取消生图")
        if (code != 0 || !outFile.exists() || outFile.length() == 0L) {
          val last = tail.toString().trim().lines().takeLast(4).joinToString(" ")
          throw IllegalStateException("Anima 生图失败（exit $code）$last")
        }
        var bmp = BitmapFactory.decodeFile(outFile.absolutePath)
          ?: throw IllegalStateException("Anima 输出图片读取失败")
        outFile.delete()
        if (upscaleModelPath.isNotBlank()) {
          val upModel = File(upscaleModelPath)
          if (upModel.exists() && upModel.length() > 0) {
            emitProgress(0, 1, "WinkyUpscaler2 放大中…")
            val up = WinkyUpscaler.upscale(bmp, upModel)
            if (up !== bmp) bmp.recycle()
            bmp = up
          }
        }
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, 92, out)
        val result = Arguments.createMap().apply {
          putString("b64", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
          putInt("width", bmp.width); putInt("height", bmp.height)
        }
        bmp.recycle()
        promise.resolve(result)
      } catch (e: Throwable) {
        process = null
        promise.reject("ANIMA", e.message ?: "Anima 生图失败")
      }
    }
  }

  @ReactMethod fun addListener(eventName: String) {}
  @ReactMethod fun removeListeners(count: Int) {}
}

class AnimaPackage : ReactPackage {
  override fun createNativeModules(ctx: ReactApplicationContext): List<NativeModule> =
    listOf(AnimaModule(ctx))
  override fun createViewManagers(ctx: ReactApplicationContext) =
    emptyList<com.facebook.react.uimanager.ViewManager<*, *>>()
}
