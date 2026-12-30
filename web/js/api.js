// API client + WebSocket connection for the RUBHYSANT universe server.

import { errorText, t } from './i18n.js';

const TOKEN_KEY = 'rubhysant_token';

export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export const api = {
  token: localStorage.getItem(TOKEN_KEY) || null,
  setToken(t) {
    this.token = t || null;
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  },
  async request(method, path, body) {
    const headers = {};
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let res;
    try {
      res = await fetch('/api' + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    } catch {
      throw new ApiError(0, t('err.net.offline'));
    }
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) throw new ApiError(res.status, errorText(data) || t('err.http.status', { status: res.status }), data);
    return data;
  },
  get(path) { return this.request('GET', path); },
  post(path, body) { return this.request('POST', path, body ?? {}); },
  patch(path, body) { return this.request('PATCH', path, body ?? {}); },
  del(path) { return this.request('DELETE', path); },
};

export function connectWS(onEvent, onStatus) {
  let ws = null;
  let closed = false;
  let retry = 0;
  let timer = null;
  const open = () => {
    if (closed) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    try {
      ws = new WebSocket(`${proto}://${location.host}/ws?token=${encodeURIComponent(api.token || '')}`);
    } catch {
      timer = setTimeout(open, 1500);
      return;
    }
    ws.onopen = () => { retry = 0; onStatus?.('open'); };
    ws.onmessage = (e) => {
      try { onEvent(JSON.parse(e.data)); } catch { /* ignore malformed frames */ }
    };
    ws.onclose = () => {
      onStatus?.('closed');
      if (!closed) { retry++; timer = setTimeout(open, Math.min(9000, 700 * retry)); }
    };
    ws.onerror = () => { try { ws.close(); } catch { /* noop */ } };
  };
  open();
  return {
    send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); },
    close() { closed = true; clearTimeout(timer); try { ws?.close(); } catch { /* noop */ } },
  };
}
