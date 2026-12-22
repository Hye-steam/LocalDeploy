#!/usr/bin/env bash
set -euo pipefail

# 一键编译 libllama_jni.so (arm64-v8a) 并复制到 lib/arm64-v8a/
# 适配 DSH-Go / Linux arm64 环境：使用 ANDROID_HOME=/root/android-sdk

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
ANDROID_HOME="${ANDROID_HOME:-/root/android-sdk}"
export ANDROID_HOME
export PATH="/usr/local/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"

SDKMANAGER="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
NDK_VER="${NDK_VER:-26.3.11579264}"
CMAKE_VER="${CMAKE_VER:-3.22.1}"

echo "=== [1/4] 检查 Android NDK / CMake ==="
if [ -z "${ANDROID_NDK_HOME:-}" ]; then
  if [ -d "$ANDROID_HOME/ndk/$NDK_VER" ]; then
    ANDROID_NDK_HOME="$ANDROID_HOME/ndk/$NDK_VER"
  elif [ -d "$ANDROID_HOME/ndk" ] && [ -n "$(ls -A "$ANDROID_HOME/ndk" 2>/dev/null || true)" ]; then
    ANDROID_NDK_HOME="$ANDROID_HOME/ndk/$(ls -1 "$ANDROID_HOME/ndk" | sort -V | tail -n 1)"
  elif command -v sdkmanager >/dev/null 2>&1 || [ -x "$SDKMANAGER" ]; then
    echo "安装 ndk;$NDK_VER 和 cmake;$CMAKE_VER ..."
    yes | "$SDKMANAGER" --licenses >/dev/null 2>&1 || true
    "$SDKMANAGER" "ndk;$NDK_VER" "cmake;$CMAKE_VER"
    ANDROID_NDK_HOME="$ANDROID_HOME/ndk/$NDK_VER"
  else
    echo "错误：未找到 NDK 或 sdkmanager，请设置 ANDROID_NDK_HOME"
    exit 1
  fi
fi

CMAKE_BIN="$(command -v cmake || true)"
if [ -z "$CMAKE_BIN" ] && [ -x "$ANDROID_HOME/cmake/$CMAKE_VER/bin/cmake" ]; then
  CMAKE_BIN="$ANDROID_HOME/cmake/$CMAKE_VER/bin/cmake"
fi
if [ -z "$CMAKE_BIN" ]; then
  echo "错误：未找到 cmake"
  exit 1
fi

echo "NDK:   $ANDROID_NDK_HOME"
echo "CMake: $CMAKE_BIN"

echo "=== [2/4] 准备 llama.cpp 源码 ==="
LLAMA_DIR="$SCRIPT_DIR/llama.cpp"
if [ ! -d "$LLAMA_DIR" ]; then
  git clone --depth 1 https://github.com/ggml-org/llama.cpp.git "$LLAMA_DIR"
else
  echo "复用已有 $LLAMA_DIR"
fi

echo "=== [3/4] 交叉编译 arm64-v8a libllama_jni.so ==="
BUILD_DIR="$SCRIPT_DIR/build-arm64"
mkdir -p "$BUILD_DIR"
"$CMAKE_BIN" -S "$SCRIPT_DIR" -B "$BUILD_DIR" \
  -DCMAKE_TOOLCHAIN_FILE="$ANDROID_NDK_HOME/build/cmake/android.toolchain.cmake" \
  -DANDROID_ABI=arm64-v8a \
  -DANDROID_PLATFORM=android-26 \
  -DCMAKE_BUILD_TYPE=Release \
  -DLLAMA_CPP_DIR="$LLAMA_DIR" \
  -DLLAMA_CURL=OFF \
  -DGGML_OPENMP=OFF

JOBS="$(nproc 2>/dev/null || echo 4)"
"$CMAKE_BIN" --build "$BUILD_DIR" --target llama_jni -j "$JOBS"

echo "=== [4/4] 安装到 lib/arm64-v8a/libllama_jni.so ==="
mkdir -p "$PROJECT_ROOT/lib/arm64-v8a"
cp -f "$BUILD_DIR/libllama_jni.so" "$PROJECT_ROOT/lib/arm64-v8a/libllama_jni.so"
ls -lh "$PROJECT_ROOT/lib/arm64-v8a/libllama_jni.so"
echo "✅ 完成！现在可以直接运行 gradle assembleRelease 把 libllama_jni.so 打进 APK。"
