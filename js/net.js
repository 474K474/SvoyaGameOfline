// Связь между страницами. Два режима, выбираются сами:
//  1) онлайн (GitHub Pages): страницы соединяются напрямую по WebRTC через бесплатный брокер PeerJS;
//  2) локально (запуск local/server.js): все устройства в одной сети (Wi-Fi), интернет не нужен.
// Игру в обоих случаях ведёт страница ведущего, сервер только пересылает сообщения и ничего не хранит.
(function () {
  const PREFIX = 'svoya-';
  const alpha = 'abcdefghjkmnpqrstuvwxyz23456789';
  const newCode = () => Array.from({ length: 5 }, () => alpha[Math.floor(Math.random() * alpha.length)]).join('');
  // Свой брокер PeerJS (например, для проверки без интернета): добавьте к адресу ?broker=адрес:порт
  const brokerQ = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('broker')) || '';
  const peerOpts = brokerQ ? { host: brokerQ.split(':')[0], port: Number(brokerQ.split(':')[1]) || 9000, path: '/', secure: false } : {};

  // локальный режим включён, если рядом работает local/server.js (он отдаёт local.json)
  let localInfo;
  function detectLocal() {
    if (!localInfo) {
      localInfo = fetch('local.json', { cache: 'no-store' })
        .then((r) => (r.ok && /json/.test(r.headers.get('content-type') || '') ? r.json() : null))
        .then((j) => (j && j.local ? j : null))
        .catch(() => null);
    }
    return localInfo;
  }

  // ---------- ведущий ----------
  function startHost(engine, onReady, onStatus) {
    const conns = new Set();
    function sendTo(c) {
      if (!c.open) return;
      c.send({ type: 'state', you: c.pid || null, role: c.role, state: engine.view(c.role, c.pid) });
    }
    const broadcast = () => conns.forEach(sendTo);
    function onData(c, m) {
      if (!m || typeof m !== 'object') return;
      if (m.type === 'hello') {
        c.role = ['tv', 'player'].includes(m.role) ? m.role : 'player';
        if (c.role === 'player') {
          c.pid = String(m.pid || '').slice(0, 40) || null;
          engine.hello(c.pid);
        }
        sendTo(c);
        return;
      }
      if (c.role === 'player') engine.handlePlayer(c.pid, m);
    }
    function onClose(c) {
      conns.delete(c);
      if (c.pid && ![...conns].some((x) => x.pid === c.pid && x.open)) engine.setOnline(c.pid, false);
    }
    const ctl = { broadcast, code: () => ctl._code };

    detectLocal().then((info) => (info ? startLocal(info) : startPeer()));

    function startLocal(info) {
      ctl._code = 'lan';
      const map = new Map();
      let ws, wasOpen = false;
      const open = () => {
        ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
        ws.onopen = () => {
          wasOpen = true;
          ws.send(JSON.stringify({ t: 'host' }));
          onReady('lan', { base: `http://${info.ip}:${info.port}/`, local: true });
          onStatus && onStatus('ok');
        };
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.from === undefined) return;
          let c = map.get(m.from);
          if (m.closed) { if (c) { c.open = false; map.delete(m.from); onClose(c); } return; }
          if (!c) {
            c = { id: m.from, open: true, role: null, pid: null, send: (o) => ws.readyState === 1 && ws.send(JSON.stringify({ to: m.from, data: o })) };
            map.set(m.from, c);
            conns.add(c);
          }
          if (m.data) onData(c, m.data);
        };
        ws.onclose = () => { map.forEach((c) => { c.open = false; onClose(c); }); map.clear(); onStatus && onStatus('error', 'нет связи с локальным сервером'); setTimeout(open, 1500); };
      };
      open();
    }

    function startPeer() {
      let code = null;
      try { code = sessionStorage.getItem('svoya-room'); } catch (e) {}
      if (!code) code = newCode();
      let peer;
      function open(id) {
        ctl._code = id;
        peer = new Peer(PREFIX + id, peerOpts);
        peer.on('open', () => {
          try { sessionStorage.setItem('svoya-room', id); } catch (e) {}
          onReady(id, null);
          onStatus && onStatus('ok');
        });
        peer.on('error', (err) => {
          if (err.type === 'unavailable-id') { peer.destroy(); open(newCode()); return; }
          onStatus && onStatus('error', err.type);
        });
        peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });
        peer.on('connection', (c) => {
          c.role = null;
          c.pid = null;
          conns.add(c);
          c.on('data', (m) => onData(c, m));
          c.on('close', () => onClose(c));
          c.on('error', () => {});
        });
      }
      open(code);
    }
    return ctl;
  }

  // ---------- клиент (ТВ и телефон) ----------
  function startClient(role, code, onMsg, onStatus) {
    let pid = null;
    if (role === 'player') {
      try {
        pid = new URLSearchParams(location.search).get('pid') || localStorage.getItem('svoya-pid');
        if (!pid) { pid = Math.random().toString(36).slice(2, 10); localStorage.setItem('svoya-pid', pid); }
      } catch (e) { pid = Math.random().toString(36).slice(2, 10); }
    }
    const api = { pid, send: () => {} };
    detectLocal().then((info) => (info ? viaLocal() : viaPeer()));

    function viaLocal() {
      let ws, timer;
      const id = pid || 'tv-' + Math.random().toString(36).slice(2, 8);
      const connect = () => {
        onStatus && onStatus('connecting');
        ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
        ws.onopen = () => {
          ws.send(JSON.stringify({ t: 'client', id }));
          ws.send(JSON.stringify({ data: { type: 'hello', role, pid } }));
          onStatus && onStatus('ok');
        };
        ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.data && m.data.type === 'state') onMsg(m.data); };
        ws.onclose = () => { onStatus && onStatus('connecting'); clearTimeout(timer); timer = setTimeout(connect, 1500); };
      };
      api.send = (o) => ws && ws.readyState === 1 && ws.send(JSON.stringify({ data: o }));
      connect();
    }

    function viaPeer() {
      let peer = null, conn = null, timer = null;
      function connect() {
        clearTimeout(timer);
        onStatus && onStatus('connecting');
        if (peer) { try { peer.destroy(); } catch (e) {} }
        peer = new Peer(peerOpts);
        peer.on('open', () => {
          conn = peer.connect(PREFIX + code, { reliable: true });
          conn.on('open', () => { onStatus && onStatus('ok'); conn.send({ type: 'hello', role, pid }); });
          conn.on('data', (m) => m && m.type === 'state' && onMsg(m));
          conn.on('close', retry);
          conn.on('error', retry);
        });
        peer.on('error', (e) => { onStatus && onStatus('error', e.type); retry(); });
      }
      function retry() { onStatus && onStatus('connecting'); clearTimeout(timer); timer = setTimeout(connect, 2000); }
      api.send = (o) => conn && conn.open && conn.send(o);
      connect();
    }
    return api;
  }

  window.SvoyaNet = { startHost, startClient, newCode, detectLocal };
})();
