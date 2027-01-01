import React, {useCallback, useEffect, useRef} from 'react';
import {
  BackHandler,
  NativeModules,
  Linking,
  NativeEventEmitter,
  StyleSheet,
  ToastAndroid,
  View,
} from 'react-native';

import * as RNFS from '@dr.pogodin/react-native-fs';
import DeviceInfo from 'react-native-device-info';

import {useIsFocused} from '@react-navigation/native';
import {observer} from 'mobx-react';
import {WebView, WebViewMessageEvent} from 'react-native-webview';

import NativeDownloadModule from '../../specs/NativeDownloadModule';
import NativeHardwareInfo from '../../specs/NativeHardwareInfo';
import {modelStore} from '../../store';
import type {GenerationLease} from '../../store/generationLease';
import {ensureNotificationPermission} from '../../utils/androidPermission';
import {NATIVE_SHIM_JS} from './nativeShim';

/**
 * 小说 + 生图 module: the old LocalDeploy novel_studio web app bundled
 * under android/app/src/main/assets/novel, running in a WebView.
 * window.Native is provided by nativeShim.ts (localStorage VFS for fs,
 * postMessage bridge for http / llama / toast / engine probing /
 * model downloads via the native DownloadEngine).
 * Writing AI uses PocketPal's active model (modelStore generation
 * lease); image gen goes over http to a cloud OpenAI-compatible API or
 * to the built-in SdMnn engine (NativeModules.SdMnn) in-app.
 */

const NOVEL_URL = 'file:///android_asset/novel/index.html';

type BridgeMessage = {
  type: string;
  id?: string;
  method?: string;
  url?: string;
  headersJson?: string;
  body?: string;
  reqJson?: string;
  msg?: string;
  port?: number;
  announce?: boolean;
  handled?: boolean;
  destPath?: string;
  path?: string;
};

type NovelDownloadJob = {
  nativeId?: string;
  cancelled: boolean;
  done: number;
  total: number;
  lastBytes: number;
  lastTime: number;
};

// The web side uses logical /sdcard/NovelStudio/... paths. Modern Android
// will not let the app write there directly, so downloads land in the
// app-external dir (Android/data/app.localdeploy/files/NovelStudio/...),
// which needs no storage permission and is visible in file managers.
const NOVEL_MODEL_DIRS: {logical: string; rel: string}[] = [
  {logical: '/sdcard/NovelStudio/models', rel: 'NovelStudio/models'},
  {
    logical: '/sdcard/NovelStudio/models/image',
    rel: 'NovelStudio/models/image',
  },
  {
    logical: '/sdcard/NovelStudio/models/loras',
    rel: 'NovelStudio/models/loras',
  },
  {
    logical: '/sdcard/NovelStudio/models/image/anima-cpu',
    rel: 'NovelStudio/models/image/anima-cpu',
  },
  {
    logical: '/sdcard/NovelStudio/models/image/winky',
    rel: 'NovelStudio/models/image/winky',
  },
  {logical: '/novel/models', rel: 'NovelStudio/models'},
  {logical: '/novel/models/whisper', rel: 'NovelStudio/models/whisper'},
];

function novelPhysicalPath(logical: string): string {
  const clean = String(logical || '').replace(/\\/g, '/');
  const parts = clean.split('/').filter(Boolean);
  if (parts.some(part => part === '..')) {
    throw new Error('下载路径不合法');
  }
  const base = RNFS.ExternalDirectoryPath;
  if (clean.startsWith('/sdcard/NovelStudio/')) {
    return `${base}/NovelStudio/${clean.slice('/sdcard/NovelStudio/'.length)}`;
  }
  if (clean === '/sdcard/NovelStudio') {
    return `${base}/NovelStudio`;
  }
  if (clean.startsWith('/novel/models/')) {
    return `${base}/NovelStudio/models/${clean.slice('/novel/models/'.length)}`;
  }
  if (clean === '/novel/models' || clean === '/novel') {
    return `${base}/NovelStudio/models`;
  }
  const name = parts[parts.length - 1] || 'model.bin';
  return `${base}/NovelStudio/downloads/${name}`;
}

// Total RAM (bytes), resolved once; 0 until DeviceInfo answers. The novel
// web app uses deviceTier + ramBytes to recommend text/image models by
// device class, mirroring the native Models page.
let cachedRamBytes = 0;
DeviceInfo.getTotalMemory()
  .then(bytes => {
    cachedRamBytes = bytes;
  })
  .catch(() => {});

// Chip identity for image-engine recommendation: Kengine needs a
// Snapdragon Hexagon NPU, so the web side must know the SoC (e.g.
// MT6991 = Dimensity 9400, no Hexagon) instead of assuming Snapdragon.
let cachedSocModel = '';
let cachedHardware = '';
let cachedChipset = '';
NativeHardwareInfo.getCPUInfo()
  .then(cpu => {
    cachedSocModel = cpu.socModel || '';
    cachedHardware = cpu.hardware || '';
  })
  .catch(() => {});
NativeHardwareInfo.getChipset?.()
  .then(chipset => {
    cachedChipset = chipset || '';
  })
  .catch(() => {});

function llamaStatus() {
  const running = !!modelStore.engine;
  return {
    running,
    libAvailable: true,
    modelName: running ? (modelStore.activeModel?.name ?? '') : '',
    modelPath: '',
    lastError: running ? '' : '请先到「模型」页加载模型',
    deviceTier: modelStore.deviceTier,
    ramBytes: cachedRamBytes,
    socModel: cachedSocModel,
    hardware: cachedHardware,
    chipset: cachedChipset,
    recommended: {
      totalMB: cachedRamBytes ? Math.round(cachedRamBytes / 1048576) : 0,
    },
  };
}

export const NovelScreen: React.FC<{navigation?: any; route?: any}> =
  observer(({navigation, route}) => {
    const webViewRef = useRef<WebView>(null);
    const xhrsRef = useRef(new Map<string, XMLHttpRequest>());
    const downloadsRef = useRef(new Map<string, NovelDownloadJob>());
    const llamaLeaseRef = useRef<GenerationLease | null>(null);
    const isFocused = useIsFocused();

    // Injected once before the page's own scripts run; the initial llama
    // status is baked in, later updates go through __nsSetLlamaCache.
    const injectedBeforeRef = useRef(
      `window.__nsLlamaCache=${JSON.stringify(llamaStatus())};\n${NATIVE_SHIM_JS}`,
    );

    const inject = useCallback((js: string) => {
      webViewRef.current?.injectJavaScript(`${js}; true;`);
    }, []);

    const pushLlamaStatus = useCallback(() => {
      inject(
        `window.__nsSetLlamaCache && window.__nsSetLlamaCache(${JSON.stringify(llamaStatus())})`,
      );
    }, [inject]);

    // Sidebar deep link: 小说 -> shelf, 生图 -> workbench. The drawer passes
    // {initialView, initialViewTs}; each tap carries a fresh timestamp so
    // re-tapping the same item re-applies the view, while plain focus
    // changes (coming back from another screen) leave the web view as-is.
    const webLoadedRef = useRef(false);
    const appliedInitialViewTsRef = useRef(0);
    const initialView = route?.params?.initialView as string | undefined;
    const initialViewTs = Number(route?.params?.initialViewTs) || 0;
    const applyInitialView = useCallback(() => {
      if (!webLoadedRef.current || !initialViewTs) {
        return;
      }
      if (appliedInitialViewTsRef.current === initialViewTs) {
        return;
      }
      const view =
        initialView === 'workbench' ? 'workbench' : 'shelf';
      appliedInitialViewTsRef.current = initialViewTs;
      inject(
        `window.NS && NS.app && NS.app.setView(${JSON.stringify(view)})`,
      );
    }, [inject, initialView, initialViewTs]);
    useEffect(() => {
      if (isFocused) {
        applyInitialView();
      }
    }, [isFocused, applyInitialView]);

    // Keep the web side's synchronous llamaStatus() cache fresh when the
    // user loads/unloads a model on the Models page and comes back.
    const activeModelId = modelStore.activeModelId;
    const hasEngine = !!modelStore.engine;
    useEffect(() => {
      if (isFocused) {
        pushLlamaStatus();
      }
    }, [isFocused, activeModelId, hasEngine, pushLlamaStatus]);

    const emitDownload = useCallback(
      (webId: string, obj: Record<string, unknown>) => {
        inject(
          `window.__nsDownloadProgress && window.__nsDownloadProgress(${JSON.stringify(webId)},${JSON.stringify(JSON.stringify(obj))})`,
        );
      },
      [inject],
    );

    const refreshLocalModels = useCallback(async () => {
      const cache: Record<string, unknown[]> = {};
      for (const dir of NOVEL_MODEL_DIRS) {
        const physical = `${RNFS.ExternalDirectoryPath}/${dir.rel}`;
        try {
          const entries = await RNFS.readDir(physical);
          cache[dir.logical] = entries
            .map(entry => ({
              name: entry.name,
              path: `${dir.logical}/${entry.name}`,
              size: entry.size,
              isDir: entry.isDirectory(),
              mtime: entry.mtime ? entry.mtime.getTime() : 0,
              isPart: entry.name.endsWith('.part'),
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
        } catch {
          cache[dir.logical] = [];
        }
      }
      inject(
        `window.__nsSetLocalModelsCache && window.__nsSetLocalModelsCache(${JSON.stringify(cache)})`,
      );
    }, [inject]);

    useEffect(() => {
      if (isFocused) {
        refreshLocalModels().catch(() => {});
      }
    }, [isFocused, refreshLocalModels]);

    // Native DownloadEngine events -> web __nsDownloadProgress.
    // The engine itself falls back hf-mirror -> ModelScope -> HF.
    useEffect(() => {
      if (!NativeDownloadModule) {
        return;
      }
      const emitter = new NativeEventEmitter(NativeDownloadModule as any);
      const findWebId = (nativeId: string) => {
        for (const [webId, job] of downloadsRef.current.entries()) {
          if (job.nativeId === nativeId) {
            return webId;
          }
        }
        return null;
      };
      const progressSub = emitter.addListener(
        'onDownloadProgress',
        (event: any) => {
          const webId = findWebId(event.downloadId);
          if (!webId) {
            return;
          }
          const job = downloadsRef.current.get(webId);
          if (!job || job.cancelled) {
            return;
          }
          const now = Date.now();
          const dt = (now - job.lastTime) / 1000;
          const speedMB =
            dt > 0.2
              ? Math.max(0, event.bytesWritten - job.lastBytes) /
                dt /
                (1024 * 1024)
              : 0;
          if (dt > 0.2) {
            job.lastBytes = event.bytesWritten;
            job.lastTime = now;
          }
          job.done = event.bytesWritten;
          job.total = event.totalBytes;
          emitDownload(webId, {
            status: 'downloading',
            done: event.bytesWritten,
            total: event.totalBytes,
            speedMB,
          });
        },
      );
      const completeSub = emitter.addListener(
        'onDownloadComplete',
        async (event: any) => {
          const webId = findWebId(event.downloadId);
          if (!webId) {
            return;
          }
          const job = downloadsRef.current.get(webId);
          downloadsRef.current.delete(webId);
          let done = job?.done ?? 0;
          let total = job?.total ?? 0;
          try {
            const stat = await RNFS.stat(event.filePath);
            done = stat.size;
            total = total || stat.size;
          } catch {
            // Keep last progress numbers.
          }
          // MNN model packages arrive as .zip: auto-unzip next to the zip
          // so the model is recognised/ready without manual extraction.
          let unzipped = false;
          if (/\.zip$/i.test(event.filePath) && NativeDownloadModule?.unzipFile) {
            try {
              ToastAndroid.show('模型下载完成，正在自动解压…', ToastAndroid.SHORT);
              const destDir = event.filePath.replace(/\.zip$/i, '');
              unzipped = await NativeDownloadModule.unzipFile(
                event.filePath,
                destDir,
              );
              if (unzipped) {
                await RNFS.unlink(event.filePath).catch(() => {});
              }
            } catch {
              unzipped = false;
            }
          }
          await refreshLocalModels().catch(() => {});
          emitDownload(webId, {status: 'done', done, total, speedMB: 0, unzipped});
        },
      );
      const failedSub = emitter.addListener(
        'onDownloadFailed',
        (event: any) => {
          const webId = findWebId(event.downloadId);
          if (!webId) {
            return;
          }
          const job = downloadsRef.current.get(webId);
          downloadsRef.current.delete(webId);
          refreshLocalModels().catch(() => {});
          if (job?.cancelled) {
            emitDownload(webId, {
              status: 'aborted',
              done: job.done,
              total: job.total,
              speedMB: 0,
            });
          } else {
            emitDownload(webId, {
              status: 'error',
              done: job?.done ?? 0,
              total: job?.total ?? 0,
              speedMB: 0,
              error: event.error || '下载失败',
            });
          }
        },
      );
      return () => {
        progressSub.remove();
        completeSub.remove();
        failedSub.remove();
      };
    }, [emitDownload, refreshLocalModels]);

    const startNovelDownload = useCallback(
      async (msg: BridgeMessage) => {
        const webId = String(msg.id ?? '');
        const url = String(msg.url ?? '');
        const job: NovelDownloadJob = {
          cancelled: false,
          done: 0,
          total: 0,
          lastBytes: 0,
          lastTime: Date.now(),
        };
        downloadsRef.current.set(webId, job);
        try {
          if (!/^https?:\/\//i.test(url)) {
            throw new Error('下载链接不合法');
          }
          if (!NativeDownloadModule) {
            throw new Error('当前安装包未包含原生下载器');
          }
          const destination = novelPhysicalPath(String(msg.destPath ?? ''));
          const parent = destination.slice(0, destination.lastIndexOf('/'));
          await RNFS.mkdir(parent);
          await ensureNotificationPermission();
          const response = await NativeDownloadModule.startDownload(url, {
            destination,
            networkType: 'ANY',
            priority: 1,
            progressInterval: 1000,
          });
          job.nativeId = response.downloadId;
          if (job.cancelled) {
            await NativeDownloadModule.cancelDownload(
              response.downloadId,
            ).catch(() => false);
            downloadsRef.current.delete(webId);
            emitDownload(webId, {status: 'aborted', done: 0, total: 0});
            return;
          }
          emitDownload(webId, {status: 'downloading', done: 0, total: 0});
        } catch (error) {
          downloadsRef.current.delete(webId);
          emitDownload(webId, {
            status: 'error',
            done: 0,
            total: 0,
            error: error instanceof Error ? error.message : '下载启动失败',
          });
        }
      },
      [emitDownload],
    );

    const cancelNovelDownload = useCallback(
      (webId: string) => {
        const job = downloadsRef.current.get(webId);
        if (!job) {
          return;
        }
        job.cancelled = true;
        if (job.nativeId && NativeDownloadModule) {
          NativeDownloadModule.cancelDownload(job.nativeId).catch(() => false);
          downloadsRef.current.delete(webId);
          emitDownload(webId, {
            status: 'aborted',
            done: job.done,
            total: job.total,
            speedMB: 0,
          });
          refreshLocalModels().catch(() => {});
        }
        // If start is still in flight, startNovelDownload sees
        // job.cancelled and cancels + reports aborted itself.
      },
      [emitDownload, refreshLocalModels],
    );

    const deleteNovelFile = useCallback(
      async (logicalPath: string) => {
        try {
          const physical = novelPhysicalPath(logicalPath);
          const allowedRoot = `${RNFS.ExternalDirectoryPath}/NovelStudio/`;
          if (!physical.startsWith(allowedRoot)) {
            throw new Error('路径不合法');
          }
          // Never delete a model root directory itself, only entries in it.
          const modelRoots = NOVEL_MODEL_DIRS.map(
            dir => `${RNFS.ExternalDirectoryPath}/${dir.rel}`,
          );
          if (modelRoots.includes(physical)) {
            throw new Error('路径不合法');
          }
          // RNFS.unlink deletes directories recursively (MNN model folders).
          await RNFS.unlink(physical).catch(() => {});
          await RNFS.unlink(`${physical}.part`).catch(() => {});
        } catch {
          ToastAndroid.show('删除本地文件失败', ToastAndroid.SHORT);
        }
        await refreshLocalModels().catch(() => {});
        // Let the web side re-scan / re-select after the physical delete.
        inject(
          `window.__nsLocalFileDeleted && window.__nsLocalFileDeleted(${JSON.stringify(logicalPath)})`,
        );
      },
      [inject, refreshLocalModels],
    );

    // Hardware back: let the web app consume it first (close overlay,
    // leave writing view, ...); only fall through to RN navigation when
    // the web side reports it did not handle the press.
    useEffect(() => {
      if (!isFocused) {
        return;
      }
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        inject(
          'window.ReactNativeWebView.postMessage(JSON.stringify({type:"backResult",handled:!!(window.__onBack&&window.__onBack())}))',
        );
        return true;
      });
      return () => sub.remove();
    }, [isFocused, inject]);

    // Abort in-flight bridge work when the screen unmounts.
    useEffect(() => {
      const xhrs = xhrsRef.current;
      return () => {
        xhrs.forEach(xhr => xhr.abort());
        xhrs.clear();
        llamaLeaseRef.current?.engine.stopCompletion().catch(() => {});
      };
    }, []);

    const runHttp = useCallback(
      (msg: BridgeMessage, stream: boolean) => {
        const id = String(msg.id ?? '');
        const xhr = new XMLHttpRequest();
        xhrsRef.current.set(id, xhr);
        let ended = false;
        let processed = 0;
        let lineBuffer = '';

        const finish = (fn: () => void) => {
          if (ended) {
            return;
          }
          ended = true;
          xhrsRef.current.delete(id);
          fn();
        };
        const emitLines = (flush: boolean) => {
          const text = xhr.responseText ?? '';
          lineBuffer += text.substring(processed);
          processed = text.length;
          const lines = lineBuffer.split('\n');
          lineBuffer = flush ? '' : (lines.pop() ?? '');
          lines.forEach(line => {
            const clean = line.replace(/\r$/, '');
            if (clean) {
              inject(
                `window.__nsStream && window.__nsStream(${JSON.stringify(id)},${JSON.stringify(clean)})`,
              );
            }
          });
        };

        xhr.open(msg.method || 'GET', msg.url || '', true);
        try {
          const headers = JSON.parse(msg.headersJson || '{}') as Record<
            string,
            string
          >;
          Object.entries(headers).forEach(([k, v]) => {
            try {
              xhr.setRequestHeader(k, String(v));
            } catch {
              // Forbidden header names are dropped silently.
            }
          });
        } catch {
          // Malformed headers JSON: send without extra headers.
        }
        if (stream) {
          xhr.onprogress = () => emitLines(false);
        }
        xhr.onload = () =>
          finish(() => {
            if (stream) {
              emitLines(true);
              inject(
                `window.__nsStreamEnd && window.__nsStreamEnd(${JSON.stringify(id)},${xhr.status},"")`,
              );
            } else {
              inject(
                `window.__nsHttpResult && window.__nsHttpResult(${JSON.stringify(id)},${xhr.status},${JSON.stringify(xhr.responseText ?? '')},"")`,
              );
            }
          });
        xhr.onerror = () =>
          finish(() => {
            const error = '网络请求失败（检查网络，或本地服务是否在运行）';
            if (stream) {
              inject(
                `window.__nsStreamEnd && window.__nsStreamEnd(${JSON.stringify(id)},0,${JSON.stringify(error)})`,
              );
            } else {
              inject(
                `window.__nsHttpResult && window.__nsHttpResult(${JSON.stringify(id)},0,"",${JSON.stringify(error)})`,
              );
            }
          });
        xhr.onabort = () =>
          finish(() => {
            if (stream) {
              inject(
                `window.__nsStreamEnd && window.__nsStreamEnd(${JSON.stringify(id)},0,"__ABORTED__")`,
              );
            } else {
              inject(
                `window.__nsHttpResult && window.__nsHttpResult(${JSON.stringify(id)},0,"","__ABORTED__")`,
              );
            }
          });
        const method = (msg.method || 'GET').toUpperCase();
        xhr.send(method === 'GET' || method === 'HEAD' ? null : msg.body || '');
      },
      [inject],
    );

    const runLlamaComplete = useCallback(
      async (msg: BridgeMessage) => {
        const id = String(msg.id ?? '');
        const reply = (obj: object) =>
          inject(
            `window.__nsLlamaResult && window.__nsLlamaResult(${JSON.stringify(id)},${JSON.stringify(JSON.stringify(obj))})`,
          );
        let req: {
          prompt?: string;
          messages?: {role: string; content: string}[];
          maxTokens?: number;
          temperature?: number;
        } = {};
        try {
          req = JSON.parse(msg.reqJson || '{}');
        } catch {
          reply({error: '生成请求解析失败'});
          return;
        }
        const lease = await modelStore.acquireGeneration();
        if (!lease) {
          pushLlamaStatus();
          reply({error: '还没有加载模型，请先到「模型」页加载一个模型'});
          return;
        }
        llamaLeaseRef.current = lease;
        try {
          const params = req.messages?.length
            ? {
                messages: req.messages,
                n_predict: req.maxTokens ?? 2000,
                temperature: req.temperature ?? 0.8,
              }
            : {
                prompt: req.prompt ?? '',
                n_predict: req.maxTokens ?? 2000,
                temperature: req.temperature ?? 0.8,
                stop: ['<|im_end|>'],
              };
          const result = await lease.engine.completion(params, data => {
            if (data.token) {
              inject(
                `window.__nsLlamaToken && window.__nsLlamaToken(${JSON.stringify(id)},${JSON.stringify(data.token)})`,
              );
            }
          });
          reply({text: result.text, content: result.content});
        } catch (error) {
          reply({
            error: error instanceof Error ? error.message : '本地模型生成失败',
          });
        } finally {
          llamaLeaseRef.current = null;
          lease.end();
          pushLlamaStatus();
        }
      },
      [inject, pushLlamaStatus],
    );

    const probeEngine = useCallback(
      (msg: BridgeMessage) => {
        // 内置 SdMnn 引擎：不探测外部服务，直接回报就绪。
        inject(
          `window.__nsSetEngineCache && window.__nsSetEngineCache(${JSON.stringify(
            {
              running: true,
              builtin: true,
              type: 'sd15',
              lastError: '',
              log: '内置生图引擎就绪（Anima-cpu / SdMnn），APP 内直接生图',
            },
          )})`,
        );
        if (msg.announce) {
          ToastAndroid.show('内置生图已就绪', ToastAndroid.SHORT);
        }
      },
      [inject],
    );

    useEffect(() => {
      if (!NativeModules.Anima) {
        return;
      }
      const emitter = new NativeEventEmitter(NativeModules.Anima);
      const sub = emitter.addListener('AnimaProgress', (e: any) => {
        inject(
          `window.__nsAnimaProgress && window.__nsAnimaProgress(${Number(e?.step) || 0},${Number(e?.total) || 0},${JSON.stringify(String(e?.stage || ''))})`,
        );
      });
      return () => sub.remove();
    }, [inject]);

    useEffect(() => {
      const emitter = new NativeEventEmitter(NativeModules.SdMnn);
      const sub = emitter.addListener('SdMnnProgress', (e: any) => {
        inject(`window.__nsSdProgress && window.__nsSdProgress(${Number(e?.step) || 0},${Number(e?.total) || 0})`);
      });
      return () => sub.remove();
    }, [inject]);

    const onMessage = useCallback(
      (event: WebViewMessageEvent) => {
        let msg: BridgeMessage;
        try {
          msg = JSON.parse(event.nativeEvent.data) as BridgeMessage;
        } catch {
          return;
        }
        switch (msg.type) {
          case 'httpRequest':
            runHttp(msg, false);
            break;
          case 'httpStream':
            runHttp(msg, true);
            break;
          case 'httpCancel': {
            const xhr = xhrsRef.current.get(String(msg.id ?? ''));
            xhr?.abort();
            break;
          }
          case 'llamaComplete':
            runLlamaComplete(msg).catch(() => {});
            break;
          case 'llamaStopGen':
            llamaLeaseRef.current?.engine.stopCompletion().catch(() => {});
            break;
          case 'llamaStatusQuery':
            pushLlamaStatus();
            break;
          case 'downloadFile':
            startNovelDownload(msg).catch(() => {});
            break;
          case 'downloadCancel':
            cancelNovelDownload(String(msg.id ?? ''));
            break;
          case 'deleteLocalFile':
            deleteNovelFile(String(msg.path ?? '')).catch(() => {});
            break;
          case 'listLocalModels':
            refreshLocalModels().catch(() => {});
            break;
          case 'engineProbe':
            probeEngine(msg);
            break;
          case 'unzipModel': {
            const logical = String(msg.path ?? '');
            (async () => {
              let ok = false;
              try {
                const physical = novelPhysicalPath(logical);
                const allowedRoot = `${RNFS.ExternalDirectoryPath}/NovelStudio/`;
                if (
                  physical.startsWith(allowedRoot) &&
                  /\.zip$/i.test(physical) &&
                  NativeDownloadModule?.unzipFile
                ) {
                  ToastAndroid.show('正在自动解压模型…', ToastAndroid.SHORT);
                  ok = await NativeDownloadModule.unzipFile(
                    physical,
                    physical.replace(/\.zip$/i, ''),
                  );
                  if (ok) {
                    await RNFS.unlink(physical).catch(() => {});
                  }
                }
              } catch {
                ok = false;
              }
              await refreshLocalModels().catch(() => {});
              inject(
                `window.__nsUnzipDone && window.__nsUnzipDone(${JSON.stringify(logical)},${ok})`,
              );
            })().catch(() => {});
            break;
          }
          case 'launchLocalDream': {
            // 旧消息兼容：已切内置引擎，不再拉起外部 App。
            ToastAndroid.show('内置生图已就绪', ToastAndroid.SHORT);
            inject(
              `window.__nsLaunchLocalDreamDone && window.__nsLaunchLocalDreamDone(true)`,
            );
            break;
          }
          case 'sdGenerate': {
            (async () => {
              const id = String(msg.id ?? '');
              try {
                const req = JSON.parse(String(msg.reqJson ?? '{}'));
                const physical = novelPhysicalPath(String(req.modelDir ?? ''));
                const b64 = await NativeModules.SdMnn.generate(
                  physical, String(req.prompt ?? ''), String(req.negativePrompt ?? ''),
                  Number(req.width) || 512, Number(req.height) || 512,
                  Number(req.steps) || 20, Number(req.cfg) || 7,
                  Number.isInteger(req.seed) ? req.seed : -1,
                );
                inject(`window.__nsSdResult && window.__nsSdResult(${JSON.stringify(id)},${JSON.stringify(b64)},'')`);
              } catch (e: any) {
                inject(`window.__nsSdResult && window.__nsSdResult(${JSON.stringify(id)},'',${JSON.stringify(String(e?.message || e))})`);
              }
            })().catch(() => {});
            break;
          }
          case 'animaGenerate': {
            (async () => {
              const id = String(msg.id ?? '');
              try {
                const req = JSON.parse(String(msg.reqJson ?? '{}'));
                const physical = novelPhysicalPath(String(req.modelDir ?? ''));
                const upscale = req.upscaleModelPath
                  ? novelPhysicalPath(String(req.upscaleModelPath))
                  : '';
                const result = await NativeModules.Anima.generate(
                  physical,
                  String(req.prompt ?? ''),
                  String(req.negativePrompt ?? ''),
                  Number(req.width) || 512,
                  Number(req.height) || 512,
                  Number(req.steps) || 4,
                  Number(req.cfg) || 1,
                  Number.isInteger(req.seed) ? req.seed : 42,
                  upscale,
                );
                inject(
                  `window.__nsAnimaResult && window.__nsAnimaResult(${JSON.stringify(id)},${JSON.stringify(JSON.stringify(result))},'')`,
                );
              } catch (e: any) {
                inject(
                  `window.__nsAnimaResult && window.__nsAnimaResult(${JSON.stringify(id)},'',${JSON.stringify(String(e?.message || e))})`,
                );
              }
            })().catch(() => {});
            break;
          }
          case 'animaCancel':
            NativeModules.Anima?.cancel?.();
            break;
          case 'toast': {
            const text = String(msg.msg ?? '');
            if (text) {
              ToastAndroid.show(
                text,
                text.length > 40 ? ToastAndroid.LONG : ToastAndroid.SHORT,
              );
            }
            break;
          }
          case 'openUrl': {
            const url = String(msg.url ?? '');
            if (/^https?:\/\//i.test(url)) {
              Linking.openURL(url).catch(() => {});
            }
            break;
          }
          case 'backResult':
            if (!msg.handled) {
              navigation?.goBack();
            }
            break;
          default:
            break;
        }
      },
      [
        cancelNovelDownload,
        deleteNovelFile,
        navigation,
        probeEngine,
        pushLlamaStatus,
        refreshLocalModels,
        runHttp,
        runLlamaComplete,
        startNovelDownload,
      ],
    );

    return (
      <View style={styles.root}>
        <WebView
          ref={webViewRef}
          source={{uri: NOVEL_URL}}
          style={styles.webView}
          javaScriptEnabled
          domStorageEnabled
          allowFileAccess
          allowFileAccessFromFileURLs
          allowUniversalAccessFromFileURLs
          mixedContentMode="always"
          setSupportMultipleWindows={false}
          originWhitelist={['file://*', 'about:blank']}
          injectedJavaScriptBeforeContentLoaded={injectedBeforeRef.current}
          onLoadEnd={() => {
            webLoadedRef.current = true;
            pushLlamaStatus();
            refreshLocalModels().catch(() => {});
            applyInitialView();
          }}
          onMessage={onMessage}
          onShouldStartLoadWithRequest={request => {
            if (
              request.url.startsWith('file:///android_asset/novel/') ||
              request.url === 'about:blank'
            ) {
              return true;
            }
            if (/^https?:\/\//i.test(request.url)) {
              Linking.openURL(request.url).catch(() => {});
            }
            return false;
          }}
        />
      </View>
    );
  });

const styles = StyleSheet.create({
  root: {flex: 1},
  webView: {flex: 1},
});
