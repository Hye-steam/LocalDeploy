# PocketPal application CMake.
#
# Why this file exists at all: dropping `externalNativeBuild.cmake.path`
# in build.gradle disables the React Native plugin's auto-injection of
# its default-app-setup CMakeLists, so we own the `appmodules` library
# from here on. The `include(...)` below is what keeps autolinking,
# TurboModule registration, and prefab linkage to libreactnative.so
# working — i.e. it's what makes the app boot.
#
# Why our extra source lives in a subdirectory: RN's template at
# default-app-setup/ReactNative-application.cmake does
# `file(GLOB *.cpp)` non-recursively in this directory, treating the
# presence of any *.cpp here as "user owns OnLoad.cpp too." Keeping
# `hardware_info.cpp` under src/ leaves that glob empty so the upstream
# default-app-setup/OnLoad.cpp (PlatformConstants + autolinked
# TurboModules + Fabric registry) keeps being picked up. We then add
# our source explicitly via `target_sources` after the include.
# Net effect: no vendored Meta code, nothing to resync on RN bumps.

cmake_minimum_required(VERSION 3.13)

# Library name expected by RN; do not rename — SoLoader maps it at startup.
project(appmodules)

include(${REACT_ANDROID_DIR}/cmake-utils/ReactNative-application.cmake)

target_sources(${CMAKE_PROJECT_NAME} PRIVATE src/hardware_info.cpp)

find_library(log-lib log)
target_link_libraries(${CMAKE_PROJECT_NAME} ${log-lib})

# Built-in SD1.5 MNN image engine (v0.5.0). MNN prebuilt (arm64) is
# fetched by the fetchMnn Gradle task into build/mnn.
if(DEFINED MNN_DIR AND EXISTS "${MNN_DIR}/include/MNN/Interpreter.hpp")
  target_sources(${CMAKE_PROJECT_NAME} PRIVATE src/sd_mnn.cpp)
  target_include_directories(${CMAKE_PROJECT_NAME} PRIVATE "${MNN_DIR}/include")
  add_library(MNN SHARED IMPORTED)
  set_target_properties(MNN PROPERTIES IMPORTED_LOCATION "${MNN_DIR}/arm64-v8a/libMNN.so")
  target_link_libraries(${CMAKE_PROJECT_NAME} MNN)
endif()
