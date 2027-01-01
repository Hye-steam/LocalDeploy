package com.pocketpal

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import java.io.File
import kotlin.concurrent.thread

class SdMnnModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {
  override fun getName() = "SdMnn"
  @Volatile private var running = false

  @ReactMethod
  fun generate(
    modelDir: String, prompt: String, negative: String,
    width: Int, height: Int, steps: Int, cfg: Double, seed: Double,
    promise: Promise,
  ) {
    if (running) { promise.reject("SD_MNN", "已有一张图在生成，请等它完成"); return }
    running = true
    thread {
      try {
        val b64 = SdMnnEngine.generate(
          File(modelDir), prompt, negative, width, height, steps,
          cfg.toFloat(), seed.toLong(),
          object : SdMnnEngine.Progress {
            override fun onProgress(step: Int, total: Int) {
              reactApplicationContext
                .getJSModule(com.facebook.react.modules.core.DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("SdMnnProgress", Arguments.createMap().apply {
                  putInt("step", step); putInt("total", total)
                })
            }
          },
        )
        promise.resolve(b64)
      } catch (e: Throwable) {
        promise.reject("SD_MNN", e.message ?: "内置生图失败")
      } finally { running = false }
    }
  }

  @ReactMethod fun addListener(eventName: String) {}
  @ReactMethod fun removeListeners(count: Int) {}
}

class SdMnnPackage : ReactPackage {
  override fun createNativeModules(ctx: ReactApplicationContext): List<NativeModule> =
    listOf(SdMnnModule(ctx))
  override fun createViewManagers(ctx: ReactApplicationContext) =
    emptyList<com.facebook.react.uimanager.ViewManager<*, *>>()
}
