package com.pocketpal

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.graphics.Bitmap
import java.io.File
import java.nio.FloatBuffer

/**
 * WinkyUpscaler2 x4 (Apache-2.0, zyromay/WinkyUpscaler-2) via ONNX
 * Runtime Android. Model IO (verified from upstream README + weights):
 * input "input" float32 RGB [1,3,H,W] in [0,1], even H/W ->
 * [1,3,4H,4W]. Tiled inference bounds memory on large images.
 */
object WinkyUpscaler {
  private const val TILE = 192
  private const val OVERLAP = 16

  fun upscale(src: Bitmap, modelFile: File): Bitmap {
    val env = OrtEnvironment.getEnvironment()
    val opts = OrtSession.SessionOptions().apply {
      setIntraOpNumThreads(Runtime.getRuntime().availableProcessors().coerceIn(2, 4))
      setInterOpNumThreads(1)
    }
    env.createSession(modelFile.absolutePath, opts).use { session ->
      val inputName = session.inputNames.firstOrNull() ?: "input"
      // Even dimensions required; crop at most 1px.
      val w = src.width - (src.width % 2)
      val h = src.height - (src.height % 2)
      val out = Bitmap.createBitmap(w * 4, h * 4, Bitmap.Config.ARGB_8888)
      var y = 0
      while (y < h) {
        var x = 0
        val tileH = minOf(TILE, h - y)
        while (x < w) {
          val tileW = minOf(TILE, w - x)
          // Context window with overlap, clamped to the image.
          val cx0 = maxOf(0, x - OVERLAP); val cy0 = maxOf(0, y - OVERLAP)
          val cx1 = minOf(w, x + tileW + OVERLAP); val cy1 = minOf(h, y + tileH + OVERLAP)
          val cw = (cx1 - cx0) - ((cx1 - cx0) % 2)
          val ch = (cy1 - cy0) - ((cy1 - cy0) % 2)
          val pixels = IntArray(cw * ch)
          src.getPixels(pixels, 0, cw, cx0, cy0, cw, ch)
          val input = FloatArray(3 * cw * ch)
          for (i in pixels.indices) {
            val p = pixels[i]
            input[i] = ((p shr 16) and 0xff) / 255f
            input[cw * ch + i] = ((p shr 8) and 0xff) / 255f
            input[2 * cw * ch + i] = (p and 0xff) / 255f
          }
          val tensor = OnnxTensor.createTensor(
            env, FloatBuffer.wrap(input), longArrayOf(1, 3, ch.toLong(), cw.toLong()),
          )
          val result = session.run(mapOf(inputName to tensor))
          val outTensor = result[0] as OnnxTensor
          val buf = outTensor.floatBuffer
          val ow = cw * 4; val oh = ch * 4
          // Copy only the non-overlap centre into the output.
          val skipX = (x - cx0) * 4; val skipY = (y - cy0) * 4
          val copyW = tileW * 4; val copyH = tileH * 4
          val outPixels = IntArray(copyW * copyH)
          for (row in 0 until copyH) {
            val srcRow = (skipY + row) * ow + skipX
            for (col in 0 until copyW) {
              val idx = srcRow + col
              val r = (buf.get(idx).coerceIn(0f, 1f) * 255f + 0.5f).toInt()
              val g = (buf.get(ow * oh + idx).coerceIn(0f, 1f) * 255f + 0.5f).toInt()
              val b = (buf.get(2 * ow * oh + idx).coerceIn(0f, 1f) * 255f + 0.5f).toInt()
              outPixels[row * copyW + col] =
                (0xff shl 24) or (r shl 16) or (g shl 8) or b
            }
          }
          out.setPixels(outPixels, 0, copyW, x * 4, y * 4, copyW, copyH)
          tensor.close()
          result.close()
          x += tileW
        }
        y += tileH
      }
      return out
    }
  }
}
