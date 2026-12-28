// Связь без сервера: страницы соединяются напрямую (WebRTC) через бесплатный брокер PeerJS.
// Брокер нужен только на момент подключения, игровые данные через него не идут и нигде не хранятся.
(function () {
  const PREFIX = 'svoya-';
  const alpha = 'abcdefghjkmnpqrstuvwxyz23456789';
  const newCode = () => Array.from({ length: 5 }, () => alpha[Math.floor(Math.random() * alpha.length)]).join('');
  // Свой брокер соединений (например, для проверки без интернета): добавьте к адресу ?broker=адрес:порт
const brokerQ = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('broker')) || '';
const peerOpts = brokerQ ? { host: brokerQ.split(':')[0], port: Number(brokerQ.split(':')[1]) || 9000, path: '/', secure: false } : {};

  // ----- ведущий: принимает соединения и раздаёт состояние -----
  function startHost(engine, onReady, onStatus) {
    let code = null;
    try { code = sessionStorage.getItem('svoya-room'); } catch (e) {}
    if (!code) code = newCode();
    const conns = new Set();
    let peer;

    function sendTo(c) {
      if (!c.open) return;
      c.send({ type: 'state', you: c.pid || null, role: c.role, state: engine.view(c.role, c.pid) });
    }
    function broadcast() { conns.forEach(sendTo); }

    function open(id) {
      peer = new Peer(PREFIX + id, peerOpts);
      peer.on('open', () => {
        try { sessionStorage.setItem('svoya-room', id); } catch (e) {}
        onReady(id);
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
        c.on('data', (m) => {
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
        });
        c.on('close', () => {
          conns.delete(c);
          if (c.pid && ![...conns].some((x) => x.pid === c.pid && x.open)) engine.setOnline(c.pid, false);
        });
        c.on('error', () => {});
      });
    }
    open(code);
    return { broadcast, code: () => code };
  }

  // ----- клиент (ТВ и телефон) -----
  function startClient(role, code, onMsg, onStatus) {
    let pid = null;
    if (role === 'player') {
      try {
        pid = new URLSearchParams(location.search).get('pid') || localStorage.getItem('svoya-pid');
        if (!pid) { pid = Math.random().toString(36).slice(2, 10); localStorage.setItem('svoya-pid', pid); }
      } catch (e) { pid = Math.random().toString(36).slice(2, 10); }
    }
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
    connect();
    return { pid, send: (o) => conn && conn.open && conn.send(o) };
  }

  window.SvoyaNet = { startHost, startClient, newCode };
})();
