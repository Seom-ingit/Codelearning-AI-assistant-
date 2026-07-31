// ═══ ws.js — WebSocket 客户端 ═══
import { state } from './state.js';
import { $, showToast } from './utils.js';

var _handlers = {};
var _reconnectTimer = null;
var _reconnectAttempts = 0;
var _maxReconnectAttempts = 10;
var _reconnectBaseDelay = 1000;
var _onConnectCallbacks = [];

export function onConnect(fn) { _onConnectCallbacks.push(fn); }

/** 注册指定 type 的消息处理器（支持多个） */
export function on(type, fn) {
  (_handlers[type] = _handlers[type] || []).push(fn);
}

function _dispatch(msg) {
  var fns = _handlers[msg.type];
  if (!fns || !fns.length) return;
  fns.forEach(function (fn) { try { fn(msg); } catch (e) { console.error('[ws] handler error', msg.type, e); } });
}

/** 发送 JSON 消息，返回是否成功发送 */
export function send(obj) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    try { state.ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  }
  return false;
}

function _updateStatus(c) {
  var dot = $('connection-status');
  if (!dot) return;
  dot.className = c ? 'status-dot connected' : 'status-dot disconnected';
  dot.title = c ? '已连接' : '未连接';
  var sc = $('status-connection');
  if (sc) sc.textContent = c ? '🟢 已连接' : '🔴 未连接';
  var banner = $('disconnect-banner');
  if (banner) banner.classList.toggle('hidden', c);
  if (c) _reconnectAttempts = 0;
}

/** 建立 WebSocket 连接（自动重连，指数退避） */
export function connect() {
  if (_reconnectTimer) { clearTimeout(_reconnectTimer); _reconnectTimer = null; }
  if (state.ws) try { state.ws.close(); } catch (e) {}

  var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  state.ws = new WebSocket(proto + '//' + location.host + '/ws');

  state.ws.onopen = function () {
    state.connected = true;
    _reconnectAttempts = 0;
    _updateStatus(true);
    _onConnectCallbacks.forEach(function (fn) { try { fn(); } catch (e) {} });
  };

  state.ws.onmessage = function (e) {
    try { _dispatch(JSON.parse(e.data)); } catch (x) { console.warn('[ws] malformed message', e.data); }
  };

  state.ws.onclose = function () {
    state.connected = false;
    _updateStatus(false);
    _reconnectAttempts++;
    if (_reconnectAttempts > _maxReconnectAttempts) {
      console.warn('[ws] 已达到最大重连次数，停止重连');
      return;
    }
    var delay = Math.min(_reconnectBaseDelay * Math.pow(2, _reconnectAttempts - 1), 30000);
    _reconnectTimer = setTimeout(connect, delay);
  };

  state.ws.onerror = function () {};
}
