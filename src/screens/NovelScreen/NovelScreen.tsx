import React, {useCallback, useEffect, useRef} from 'react';
import {
  BackHandler,
  Linking,
  StyleSheet,
  ToastAndroid,
  View,
} from 'react-native';

import {useIsFocused} from '@react-navigation/native';
import {observer} from 'mobx-react';
import {WebView, WebViewMessageEvent} from 'react-native-webview';

import {modelStore} from '../../store';
import type {GenerationLease} from '../../store/generationLease';
import {NATIVE_SHIM_JS} from './nativeShim';

/**
 * 小说 + 生图 module: the old LocalDeploy novel_studio web app bundled
 * under android/app/src/main/assets/novel, running in a WebView.
 * window.Native is provided by nativeShim.ts (localStorage VFS for fs,
 * postMessage bridge for http / llama / toast / engine probing).
 * Writing AI uses PocketPal's active model (modelStore generation
 * lease); image gen goes over http to a cloud OpenAI-compatible API or
 * to an external Local Dream app on 127.0.0.1:8081.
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
};

function llamaStatus() {
  const running = !!modelStore.engine;
  return {
    running,
    libAvailable: true,
    modelName: running ? (modelStore.activeModel?.name ?? '') : '',
    modelPath: '',
    lastError: running ? '' : '请先到「模型」页加载模型',
  };
}

export const NovelScreen: React.FC<{navigation?: any}> = observer(
  ({navigation}) => {
    const webViewRef = useRef<WebView>(null);
    const xhrsRef = useRef(new Map<string, XMLHttpRequest>());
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

    // Keep the web side's synchronous llamaStatus() cache fresh when the
    // user loads/unloads a model on the Models page and comes back.
    const activeModelId = modelStore.activeModelId;
    const hasEngine = !!modelStore.engine;
    useEffect(() => {
      if (isFocused) {
        pushLlamaStatus();
      }
    }, [isFocused, activeModelId, hasEngine, pushLlamaStatus]);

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
        const port = msg.port && msg.port > 0 ? msg.port : 8081;
        const xhr = new XMLHttpRequest();
        xhr.timeout = 2500;
        const done = (running: boolean) => {
          inject(
            `window.__nsSetEngineCache && window.__nsSetEngineCache(${JSON.stringify(
              {
                running,
                external: true,
                type: 'sdxl',
                port,
                lastError: running
                  ? ''
                  : 'Local Dream 为外部 App 模式：请先打开 Local Dream 并加载模型（127.0.0.1:' +
                    port +
                    '）',
              },
            )})`,
          );
          if (msg.announce) {
            ToastAndroid.show(
              running
                ? 'Local Dream 已连接'
                : '未连上 Local Dream：请打开 Local Dream App 并加载模型（外部 App 模式）',
              ToastAndroid.SHORT,
            );
          }
        };
        xhr.onload = () => done(xhr.status === 200);
        xhr.onerror = () => done(false);
        xhr.ontimeout = () => done(false);
        xhr.open('GET', `http://127.0.0.1:${port}/health`, true);
        xhr.send();
      },
      [inject],
    );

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
          case 'engineProbe':
            probeEngine(msg);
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
      [navigation, probeEngine, pushLlamaStatus, runHttp, runLlamaComplete],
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
  },
);

const styles = StyleSheet.create({
  root: {flex: 1},
  webView: {flex: 1},
});
