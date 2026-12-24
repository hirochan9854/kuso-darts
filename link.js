const peerURL = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';
const qrURL = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
const stun = 'stun:stun.l.google.com:19302';
export const connectionError = '同じ Wi-Fi につないで、もう一度試してください';
export const validHost = id => /^darts-[a-f0-9]{32}$/.test(id);

function randomPeer() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return 'darts-' + Array.from(bytes, byte => byte.toString(16).padStart(2,'0')).join('');
}

const libraries = new Map();
function library(src) {
  if (!libraries.has(src)) {
    libraries.set(src,new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.crossOrigin = 'anonymous';
      script.referrerPolicy = 'no-referrer';
      script.src = src;
      script.onload = resolve;
      script.onerror = () => {libraries.delete(src);reject(Error('Library unavailable'));};
      document.head.append(script);
    }));
  }
  return libraries.get(src);
}

export async function drawCode(canvas, id) {
  await library(qrURL);
  const page = new URL('./remote.html',location.href);
  page.hash = id;
  const qr = window.qrcode(0,'M');
  qr.addData(page.href);
  qr.make();
  const count = qr.getModuleCount();
  const cell = 8;
  canvas.width = canvas.height = (count+8)*cell;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = '#080f18';
  for(let y=0;y<count;y++) for(let x=0;x<count;x++) {
    if(qr.isDark(y,x)) ctx.fillRect((x+4)*cell,(y+4)*cell,cell,cell);
  }
}

export function openLink({controllerFor, onCode, onConnect, onMessage, onAim, onClose}) {
  const id = randomPeer();
  let peer, commands, pointer, timer, watchdog, lastSeen, online=false, closed=false;
  const host = !controllerFor;
  function send(data) {
    if (!commands?.open || closed) return;
    try { commands.send(data); } catch { close(connectionError); }
  }
  function aim(data) {
    if (pointer?.readyState==='open' && pointer.bufferedAmount<2048) {
      try { pointer.send(JSON.stringify(data)); } catch { close(connectionError); }
    }
  }
  function close(reason) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    clearInterval(watchdog);
    pointer?.close();
    commands?.close();
    peer?.destroy();
    onClose(reason);
  }
  const failed = () => close(connectionError);
  function deadline() {
    clearTimeout(timer);
    timer = setTimeout(failed,18000);
  }
  function bind(connection) {
    if (commands || closed) {
      connection.on('open',() => {
        connection.send({type:'busy'});
        setTimeout(()=>connection.close(),200);
      });
      return;
    }
    commands = connection;
    deadline();
    connection.on('error',failed);
    connection.on('close',failed);
    connection.on('data',message => {
      if (!message || typeof message!=='object' || closed) return;
      if (message.type==='busy' && !host) { close('ほかのスマホが接続中です'); return; }
      if (message.type==='ping') { send({type:'pong'}); return; }
      if (message.type==='pong') { lastSeen=performance.now(); return; }
      if (message.type==='leave') { close('接続を終了しました'); return; }
      if (online) onMessage(message);
    });
    connection.on('open',() => {
      if (closed) return;
      const rtc = connection.peerConnection;
      const servers = rtc.getConfiguration().iceServers;
      if (servers.some(s => [s.urls].flat().some(url => url!==stun))) { failed(); return; }
      // 同じ接続に照準専用の再送なしの経路を作り、古い座標で投擲を待たせない。
      try {
        pointer = rtc.createDataChannel('aim',{negotiated:true,id:18,ordered:false,maxRetransmits:0});
      } catch { failed(); return; }
      pointer.onclose = pointer.onerror = failed;
      pointer.onmessage = e => {
        if (!host || !online || typeof e.data!=='string' || e.data.length>200) return;
        let data;
        try { data = JSON.parse(e.data); } catch { return; }
        if (data?.type==='aim') onAim(data);
      };
      pointer.onopen = () => {
        if (closed) return;
        clearTimeout(timer);
        online = true;
        lastSeen = performance.now();
        watchdog = setInterval(() => {
          if (performance.now()-lastSeen>9500) failed();
          else send({type:'ping'});
        },2000);
        onConnect();
      };
    });
  }
  deadline();
  library(peerURL).then(() => {
    if (closed) return;
    peer = new window.Peer(id,{
      host:'0.peerjs.com', port:443, secure:true, debug:0,
      config:{iceServers:[{urls:stun}]}
    });
    peer.on('error',e => {
      if (!online || e.type!=='peer-unavailable') failed();
    });
    peer.on('disconnected',() => { if (!online) failed(); });
    peer.on('connection',connection => {
      if (host && connection.label==='control' && connection.serialization==='json') bind(connection);
      else connection.close();
    });
    peer.on('open',() => {
      if (closed) return;
      if (host) {
        clearTimeout(timer);
        onCode(id).catch(failed);
      } else {
        bind(peer.connect(controllerFor,{label:'control',serialization:'json',reliable:true}));
      }
    });
  }).catch(failed);
  return {send,aim,close};
}
