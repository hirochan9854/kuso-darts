import {openLink,validHost,connectionError} from './link.js';
import {orientation,direction,makeAim,makeSwing,tuning} from './motion.js';

const $ = id => document.getElementById(id);
const safety = 'スマホをしっかり握って、手首だけで軽く振ってください。';
const host = location.hash.slice(1);
const screenAngle = () => screen.orientation?.angle ?? window.orientation ?? 0;
const aim = makeAim();
const swing = makeSwing(aim);
let link, online=false, permitted=false, pose, center, state, locked=false, buttonPointer;
let position={x:0,y:0}, sequence=0, lastSent=0, warningTimer, sendTimer, hasRate=false;

function promptUser(title, text, step='') {
  $('step').textContent=step;
  $('title').textContent=title;
  $('instruction').textContent=text;
}
function release() {
  swing.release();
  buttonPointer=undefined;
  $('pad').classList.remove('held');
}
function render() {
  $('allow').hidden=$('modes').hidden=$('pad').hidden=$('next').hidden=true;
  $('center').hidden=!online||!permitted;
  $('center').disabled=!pose;
  $('leave').hidden=!online;
  $('connection').classList.toggle('online',online);
  if (!online) return;
  $('connection').textContent='接続済み';
  if (!permitted) {
    $('allow').hidden=false;
    promptUser('動きを許可する',safety,'準備  1 / 3');
  } else if (!center) {
    promptUser('盤の中心に向ける','スマホの上端をブルに向けて「ここが真ん中」を押してください。','準備  2 / 3');
  } else if (!swing.ready) {
    $('pad').hidden=false;
    $('padText').textContent='素振りする';
    promptUser('軽く1回、素振り','丸いボタンを押したまま、手首だけで軽く振ってください。この速さを基準にします。','準備  3 / 3');
  } else if (!state || state.phase==='menu') {
    $('modes').hidden=!state;
    promptUser('ゲームを選ぶ',state ? '準備ができました。' : 'パソコンと接続しています。');
  } else {
    const label=(state.mode==='501'?'残り ':'合計 ')+state.score+' 点　／　ラウンド '+state.round;
    if (state.phase==='pointer'&&!locked) {
      $('pad').hidden=false;
      $('padText').textContent='押して振る';
      promptUser('盤を狙う','丸いボタンを押したまま、手首を軽く振ってください。',label);
    } else if (state.phase==='award'||state.phase==='result') {
      const movie=state.phase==='award';
      $('next').hidden=false;
      $('next').textContent=movie?'スキップ':'もう一度遊ぶ';
      promptUser(movie?'アワード':state.mode==='501'?'501 クリア':'ゲーム終了','パソコンの画面をご覧ください。',label);
    } else {
      promptUser(state.phase==='impact'?'着弾':'投げています','パソコンの画面をご覧ください。',label);
    }
  }
}
function send(type, fields={}) {
  if (online && state) link.send({type,turn:state.turn,...fields});
}
function handleState(message) {
  if (message.type!=='state'||!Number.isSafeInteger(message.turn)||message.turn<(state?.turn??0)) return;
  if (!['menu','pointer','flight','impact','award','result'].includes(message.phase)) return;
  if (message.turn!==state?.turn) { release();locked=false; }
  state=message;
  render();
}
function onOrientation(event) {
  pose=orientation(event,screenAngle());
  $('center').disabled=!pose;
  if (center && pose) {
    const now=performance.now();
    position=aim.push(direction(center,pose),now);
    transmit(now);
  }
}
function onMotion(event) {
  if (!event.rotationRate) return;
  const {alpha,beta,gamma}=event.rotationRate;
  if (![alpha,beta,gamma].every(Number.isFinite)) return;
  hasRate=true;
  if (!center || locked || buttonPointer===undefined) return;
  const throwData=swing.sample(event.rotationRate,screenAngle(),performance.now());
  if (!throwData) return;
  release();
  if (throwData.kind==='throw' && state?.phase==='pointer') {
    locked=true;
    const {x,y,twist,ratio}=throwData;
    send('throw',{x,y,twist,ratio});
  }
  render();
}
async function requestMotion() {
  $('allow').disabled=true;
  try {
    if (!isSecureContext || !window.DeviceMotionEvent || !window.DeviceOrientationEvent) {
      promptUser('動きが使えません','公開された HTTPS のページを、センサー付きのスマホで開いてください。');
      return;
    }
    // iOSでは一方の許可を待つともう一方がボタン操作として扱われなくなる。
    const requests=[DeviceMotionEvent,DeviceOrientationEvent].map(async api =>
      typeof api.requestPermission==='function' ? api.requestPermission() : 'granted');
    const permissions=await Promise.all(requests);
    if (!online) return;
    if (permissions.some(value=>value!=='granted')) throw Error('Permission denied');
    permitted=true;
    addEventListener('deviceorientation',onOrientation);
    addEventListener('devicemotion',onMotion);
    warningTimer=setTimeout(()=>{
      if (!pose || !hasRate) $('instruction').textContent='センサーの値が届きません。ブラウザのモーションと方向の許可を確認してください。';
    },5000);
    render();
  } catch {
    promptUser('動きの許可が必要です','ブラウザの設定でモーションと方向を許可してから、もう一度押してください。');
  } finally { $('allow').disabled=false; }
}
function resetAim() {
  release();aim.reset();position={x:0,y:0};
}
$('allow').onclick=requestMotion;
$('center').onclick=()=>{
  if (!pose || !permitted) return;
  center=pose;resetAim();render();
};
function rotated() {
  center=pose=null;resetAim();render();
}
if(screen.orientation)screen.orientation.addEventListener('change',rotated);
else addEventListener('orientationchange',rotated);
$('pad').onpointerdown=e=>{
  if (buttonPointer!==undefined || locked || !center || !online || !e.isPrimary) return;
  e.preventDefault();
  buttonPointer=e.pointerId;
  $('pad').setPointerCapture(buttonPointer);
  $('pad').classList.add('held');
  swing.press();
};
for (const name of ['pointerup','pointercancel','lostpointercapture']) {
  $('pad').addEventListener(name,e=>{ if (buttonPointer===e.pointerId) release(); });
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
addEventListener('contextmenu',e=>e.preventDefault());
for (const button of document.querySelectorAll('[data-game]')) button.onclick=()=>send('choose',{mode:button.dataset.game});
$('next').onclick=()=>send(state.phase==='award'?'skip':'replay');
$('leave').onclick=()=>{ link.send({type:'leave'});link.close('クリック操作に戻しました'); };
function transmit(time) {
  if (!online) return;
  if (center && state?.phase==='pointer' && !locked && time-lastSent>=1000/tuning.sendHz) {
    link.aim({type:'aim',turn:state.turn,seq:sequence++,...position});
    lastSent=time;
  }
}
function disconnect(message) {
  online=false;
  clearTimeout(warningTimer);
  clearInterval(sendTimer);
  removeEventListener('deviceorientation',onOrientation);
  removeEventListener('devicemotion',onMotion);
  resetAim();pose=center=state=null;
  render();$('connection').textContent='未接続';
  promptUser('接続が終了しました',message||connectionError);
}
if (validHost(host)) {
  link=openLink({
    controllerFor:host,
    onConnect(){
      online=true;render();link.send({type:'hello'});
      sendTimer=setInterval(()=>transmit(performance.now()),Math.ceil(1000/tuning.sendHz));
    },
    onMessage:handleState,onClose:disconnect
  });
} else {
  disconnect('パソコンの「スマホで投げる」から QR コードを読み取ってください。');
}
addEventListener('pagehide',()=>link?.close());
