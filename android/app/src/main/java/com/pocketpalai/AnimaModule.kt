package com.pocketpal

import android.app.ActivityManager
import android.content.Context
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
  @Volatile private var running = false
  @Volatile private var lastEmitMs = 0L
  @Volatile private var lastStep = -1

  private fun availMemMb(): Long = try {
    val am = reactApplicationContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    val mi = ActivityManager.MemoryInfo(); am.getMemoryInfo(mi); mi.availMem / (1024 * 1024)
  } catch (_: Throwable) { -1L }

  private fun writeLog(text: String) {
    try { File(reactApplicationContext.filesDir, "anima-last.log").writeText(text) } catch (_: Throwable) {}
  }

  private fun emitProgress(step: Int, total: Int, stage: String) {
    val now = System.currentTimeMillis()
    if (step == lastStep && now - lastEmitMs < 500) return
    lastStep = step; lastEmitMs = now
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
    try { process?.destroyForcibly() } catch (_: Throwable) {}
  }

  @ReactMethod
  fun generate(
    modelDir: String, prompt: String, negative: String,
    width: Int, height: Int, steps: Int, cfg: Double, seed: Double,
    upscaleModelPath: String,
    promise: Promise,
  ) {
    if (running) { promise.reject("ANIMA", "已有一张图在生成，请等它完成或先取消"); return }
    running = true
    thread {
      try {
        cancelled = false
        val availMb = availMemMb()
        writeLog("start availMemMb=$availMb size=${width}x$height steps=$steps upscale=${upscaleModelPath.isNotBlank()}\n")
        if (availMb in 0 until 1600) {
          throw IllegalStateException("手机可用内存不足（约 ${availMb}MB），Anima 需要约 1.6GB 以上。请先在模型页卸载聊天模型、关掉后台应用，再生图")
        }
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
        var w = (width / 16).coerceIn(16, 80) * 16
        var h = (height / 16).coerceIn(16, 80) * 16
        if (availMb in 1600 until 2600 && w.toLong() * h > 512L * 512L) {
          val scale = kotlin.math.sqrt(512.0 * 512.0 / (w.toDouble() * h))
          w = ((w * scale).toInt() / 16).coerceAtLeast(16) * 16
          h = ((h * scale).toInt() / 16).coerceAtLeast(16) * 16
          emitProgress(0, steps, "可用内存偏紧，已自动降到 ${w}×${h} 防闪退")
        }
        val outFile = File(reactApplicationContext.cacheDir, "anima-out-${System.currentTimeMillis()}.png")
        val threads = Runtime.getRuntime().availableProcessors().coerceIn(4, 6)
        val cmd = mutableListOf(
          exe.absolutePath,
          "--diffusion-model", File(dir, "anima-q4.gguf").absolutePath,
          "--llm", File(dir, "qwen3-q4.gguf").absolutePath,
          "--vae", File(dir, "vae.safetensors").absolutePath,
          "--taesd", File(dir, "taew.safetensors").absolutePath,
          "--mmap",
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
        pb.environment()["SD_TAE_BAND_MB"] = "96"
        // Child exec does not inherit the app linker namespace: make
        // bundled libs (libomp etc.) in nativeLibraryDir findable.
        pb.environment()["LD_LIBRARY_PATH"] =
          reactApplicationContext.applicationInfo.nativeLibraryDir
        if (availMb > 0) {
          // 权重约1.8GB：上限压太低会每步反复流式读盘，慢到半小时。
          // 按可用内存放宽，留500MB给系统/app，其余尽量让权重驻留。
          pb.environment()["SD_ANIMA_RAM_MB"] =
            (availMb - 500).coerceIn(1600, 4096).toString()
        }
        val proc = pb.start()
        process = proc
        val tail = StringBuilder()
        val progressRe = Regex("""(\d+)\s*/\s*(\d+)""")
        val lastLine = java.util.concurrent.atomic.AtomicReference("")
        val lastOutputAt = java.util.concurrent.atomic.AtomicLong(System.currentTimeMillis())
        val startedAt = lastOutputAt.get()
        val reader = thread {
          try {
            proc.inputStream.bufferedReader().forEachLine { line ->
              lastLine.set(line.trim().take(120))
              lastOutputAt.set(System.currentTimeMillis())
              synchronized(tail) {
                if (tail.length > 4000) tail.delete(0, tail.length - 2000)
                tail.append(line).append('\n')
              }
              val m = progressRe.find(line)
              if (m != null) {
                val step = m.groupValues[1].toIntOrNull() ?: 0
                val total = m.groupValues[2].toIntOrNull() ?: 0
                if (total in 1..100 && step in 0..total) {
                  emitProgress(step, total, "Anima 采样中 $step/$total 步")
                }
              } else if (line.contains("decode", true) || line.contains("vae", true)) {
                emitProgress(steps, steps, "Anima 解码出图中…")
              }
            }
          } catch (_: Throwable) {}
        }
        var code = -1
        while (true) {
          if (proc.waitFor(10, java.util.concurrent.TimeUnit.SECONDS)) { code = proc.exitValue(); break }
          val elapsedSec = (System.currentTimeMillis() - startedAt) / 1000
          val silentSec = (System.currentTimeMillis() - lastOutputAt.get()) / 1000
          val stage = if (silentSec > 180) {
            "引擎已 ${silentSec} 秒无输出（已用 ${elapsedSec} 秒），可能卡住，可点取消降到512重试"
          } else {
            "Anima 生成中 · 已用 ${elapsedSec} 秒" +
              if (lastLine.get().isNotBlank()) " · ${lastLine.get()}" else ""
          }
          lastStep = -999 // force heartbeat emit
          emitProgress(0, steps, stage)
          if (cancelled) { try { proc.destroyForcibly() } catch (_: Throwable) {} }
        }
        reader.join(2000)
        process = null
        writeLog("exit=$code availMemMb=${availMemMb()}\n" + tail.toString())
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
            try {
              if (bmp.width.toLong() * bmp.height > 512L * 768L) {
                emitProgress(0, 1, "原图较大，已跳过 Winky 放大防闪退")
              } else {
                val up = WinkyUpscaler.upscale(bmp, upModel)
                if (up !== bmp) bmp.recycle()
                bmp = up
              }
            } catch (e: Throwable) {
              // ONNX runs in-process: never let upscale failure lose
              // the finished image or take the app down with it.
              writeLog("winky failed, keep original: ${e.message}\n")
              emitProgress(0, 1, "Winky 放大失败，已保留原图")
            }
          }
        }
        if (bmp.width.toLong() * bmp.height > 1600L * 2400L) {
          val scale = kotlin.math.sqrt(1600.0 * 2400.0 / (bmp.width.toDouble() * bmp.height))
          val scaled = Bitmap.createScaledBitmap(
            bmp, (bmp.width * scale).toInt().coerceAtLeast(1),
            (bmp.height * scale).toInt().coerceAtLeast(1), true)
          if (scaled !== bmp) { bmp.recycle(); bmp = scaled }
        }
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, 90, out)
        val result = Arguments.createMap().apply {
          putString("b64", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
          putInt("width", bmp.width); putInt("height", bmp.height)
        }
        bmp.recycle()
        promise.resolve(result)
      } catch (e: Throwable) {
        process = null
        writeLog("failed: ${e.javaClass.simpleName}: ${e.message} availMemMb=${availMemMb()}\n")
        promise.reject("ANIMA", e.message ?: "Anima 生图失败")
      } finally {
        running = false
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
