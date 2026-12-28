package com.pocketpal

import android.graphics.Bitmap
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File

/**
 * Built-in SD1.5 MNN image engine (v0.5.0). No external app needed:
 * CLIP BPE tokenizer (from model tokenizer.json) in Kotlin, diffusion
 * pipeline in native sd_mnn.cpp on Alibaba MNN.
 */
object SdMnnEngine {
  interface Progress { fun onProgress(step: Int, total: Int) }

  private external fun nativeGenerate(
    modelDir: String, promptIds: IntArray, negIds: IntArray,
    width: Int, height: Int, steps: Int, cfg: Float, seed: Long,
    progress: Progress?,
  ): ByteArray?

  private external fun nativeLastError(): String

  @Volatile private var libLoaded = false
  @Synchronized fun ensureLib(): Boolean {
    if (libLoaded) return true
    return try {
      System.loadLibrary("MNN")
      libLoaded = true; true
    } catch (e: Throwable) { false }
  }

  fun isModelReady(dir: File): Boolean =
    listOf("clip_v2.mnn", "unet.mnn", "vae_decoder.mnn", "token_emb.bin", "pos_emb.bin", "tokenizer.json")
      .all { File(dir, it).exists() }

  /** Returns JPEG base64 (no data: prefix). Throws with readable message. */
  fun generate(
    modelDir: File, prompt: String, negative: String,
    width: Int, height: Int, steps: Int, cfg: Float, seed: Long,
    progress: Progress?,
  ): String {
    if (!ensureLib()) throw IllegalStateException("内置 MNN 引擎库加载失败")
    if (!isModelReady(modelDir)) throw IllegalStateException("生图模型不完整，请重新下载 SD1.5 MNN 模型包")
    val tok = ClipTokenizer(File(modelDir, "tokenizer.json"))
    val w = (width / 64).coerceIn(4, 16) * 64
    val h = (height / 64).coerceIn(4, 16) * 64
    val rgb = nativeGenerate(
      modelDir.absolutePath, tok.encode(prompt), tok.encode(negative),
      w, h, steps.coerceIn(1, 50), cfg, seed, progress,
    ) ?: throw IllegalStateException(nativeLastError().ifEmpty { "内置生图失败" })
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val pixels = IntArray(w * h)
    for (i in pixels.indices) {
      val r = rgb[i * 3].toInt() and 0xff
      val g = rgb[i * 3 + 1].toInt() and 0xff
      val b = rgb[i * 3 + 2].toInt() and 0xff
      pixels[i] = (0xff shl 24) or (r shl 16) or (g shl 8) or b
    }
    bmp.setPixels(pixels, 0, w, 0, 0, w, h)
    val out = ByteArrayOutputStream()
    bmp.compress(Bitmap.CompressFormat.JPEG, 92, out)
    bmp.recycle()
    return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
  }
}

/** CLIP BPE tokenizer reading HF tokenizer.json (vocab + merges). */
class ClipTokenizer(file: File) {
  private val vocab = HashMap<String, Int>()
  private val ranks = HashMap<Pair<String, String>, Int>()
  private val byteEncoder: Map<Int, Char>

  init {
    val root = JSONObject(file.readText())
    val model = root.getJSONObject("model")
    val v = model.getJSONObject("vocab")
    v.keys().forEach { vocab[it] = v.getInt(it) }
    val merges = model.optJSONArray("merges")
    if (merges != null) {
      for (i in 0 until merges.length()) {
        val m = merges.opt(i)
        val parts = when (m) {
          is String -> m.split(" ")
          else -> {
            val arr = merges.optJSONArray(i)
            if (arr != null && arr.length() >= 2) listOf(arr.getString(0), arr.getString(1)) else emptyList()
          }
        }
        if (parts.size >= 2) ranks[parts[0] to parts[1]] = i
      }
    }
    // GPT-2 byte encoder
    val bs = mutableListOf<Int>()
    for (b in '!'.code..'~'.code) bs.add(b)
    for (b in '¡'.code..'¬'.code) bs.add(b)
    for (b in '®'.code..'ÿ'.code) bs.add(b)
    val cs = bs.toMutableList()
    var n = 0
    for (b in 0..255) if (b !in bs) { bs.add(b); cs.add(256 + n); n++ }
    byteEncoder = bs.zip(cs.map { it.toChar() }).toMap()
  }

  private fun bpe(word: String): List<String> {
    var pieces = word.map { it.toString() }.toMutableList()
    if (pieces.isEmpty()) return pieces
    pieces[pieces.lastIndex] = pieces.last() + "</w>"
    while (pieces.size > 1) {
      var bestRank = Int.MAX_VALUE; var bestIdx = -1
      for (i in 0 until pieces.size - 1) {
        val r = ranks[pieces[i] to pieces[i + 1]] ?: continue
        if (r < bestRank) { bestRank = r; bestIdx = i }
      }
      if (bestIdx < 0) break
      val merged = pieces[bestIdx] + pieces[bestIdx + 1]
      val next = mutableListOf<String>()
      var i = 0
      while (i < pieces.size) {
        if (i == bestIdx) { next.add(merged); i += 2 } else { next.add(pieces[i]); i++ }
      }
      pieces = next
    }
    return pieces
  }

  fun encode(text: String): IntArray {
    val ids = mutableListOf(49406)
    val clean = text.lowercase().trim()
    if (clean.isNotEmpty()) {
      // CLIP pre-tokenizer pattern (simplified): words / numbers / symbols
      val regex = Regex("""'s|'t|'re|'ve|'m|'ll|'d|[\p{L}]+|[\p{N}]|[^\s\p{L}\p{N}]+""")
      for (m in regex.findAll(clean)) {
        val encoded = m.value.toByteArray(Charsets.UTF_8)
          .joinToString("") { byteEncoder[it.toInt() and 0xff].toString() }
        for (piece in bpe(encoded)) {
          vocab[piece]?.let { ids.add(it) }
          if (ids.size >= 76) break
        }
        if (ids.size >= 76) break
      }
    }
    ids.add(49407)
    while (ids.size < 77) ids.add(49407)
    return ids.take(77).toIntArray()
  }
}
