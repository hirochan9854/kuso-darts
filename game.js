import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {createBoard} from './board.js';
import {createStage} from './stage.js';
import {makeDart} from './dart.js';
import {playHit,playAward,prepareBulls,loadBullSample,fadeBulls} from './sound.js';
import {makeAward,awardSeconds} from './awards.js';
import {hitAt,newGame,recordHit,nextRound,roundAward} from './rules.js';
import {clamp,landing,tuning} from './motion.js';
import {drawCode,openLink} from './link.js';

const $=s=>document.getElementById(s);
const samples={};
for (const [label,name] of [['S-BULL','sbull-zap'],['D-BULL','dbull-zap']]) {
  // 片方の取得が遅れても、準備できた音から使う。未取得の間は playHit が合成する。
  loadBullSample(name).then(clip=>{samples[label]=clip}).catch(()=>{});
}
const scene=new T.Scene();
scene.background=new T.Color(0x060a10);
const camera=new T.PerspectiveCamera(42,1,.1,80);
const renderer=new T.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
renderer.toneMapping=T.ACESFilmicToneMapping;
renderer.shadowMap.type=T.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement);
controls.enableZoom=controls.enablePan=false;
controls.minAzimuthAngle=-.9;controls.maxAzimuthAngle=.9;
controls.minPolarAngle=1.2;controls.maxPolarAngle=1.78;
function resize(){
  const {top,width,height}=$('playArea').getBoundingClientRect();
  const distance=10.15*innerHeight/Math.min(width,height);
  camera.aspect=innerWidth/innerHeight;
  camera.position.set(distance*.12,distance*.085,distance);
  camera.setViewOffset(innerWidth,innerHeight,0,(innerHeight-height)/2-top,innerWidth,innerHeight);
  controls.target.set(0,0,0);
  controls.update();camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
  composer.setSize(innerWidth,innerHeight);
}
const composer=new EffectComposer(renderer);
composer.addPass(new RenderPass(scene,camera));
const bloom=new UnrealBloomPass(new T.Vector2(1,1),1.1,.38,1.05);
composer.addPass(bloom);composer.addPass(new OutputPass());
resize();addEventListener('resize',resize);
scene.add(new T.HemisphereLight(0xfff6df,0x456880,1.35));
for(const [color,x,y,power] of [[0xffe6c9,-3,5,85],[0x72c9ff,4,2,72]]){
  const light=new T.PointLight(color,power);light.position.set(x,y,6);scene.add(light);
}
const {board,lights}=createBoard();scene.add(board);
const stage=createStage(scene,lights);
const guide=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0,-3.48,.021),new T.Vector3(0,3.48,.021)]),
  new T.LineBasicMaterial({color:0xffdc6a,transparent:true,opacity:.55,depthWrite:false}));
guide.visible=false;scene.add(guide);
const darts=[];
let game,phase='menu',phaseStart=0,now=0,aimX=0,aimY=0,flight,impactDuration=0,audioContext;
let pendingAward, movie, stopSound;
let remote=null, connected=false, turn=0, latestAim=-1;
const mouseHint='クリック / Space で、盤の照準を上下 → 左右の順に止めます。';
function marks(hit){
  const el=document.createElement('i');el.className='dot '+(hit?.tier||'empty');
  if(hit)el.title=hit.label+' '+hit.points+' 点';return el;
}
function scoreboard(){
  const count=game.mode==='count',current=game.rounds.at(-1),n=game.rounds.length;
  $('mode').textContent=count?'カウントアップ':'ゼロワン 501';
  $('round').textContent=(count?n+' / 8':n)+' ROUND';
  $('scoreLabel').textContent=count?'合計点':'残り点';
  $('score').textContent=game.score;
  $('bandScore').textContent=game.bust?0:current.reduce((sum,h)=>sum+h.points,0);
  const from=count?0:Math.max(0,n-8);
  $('roundRows').replaceChildren(...Array.from({length:8},(_,j)=>{
    const i=from+j,row=document.createElement('li'),label=document.createElement('span');
    label.textContent='R'+(i+1);row.classList.toggle('active',i===n-1);
    row.append(label,...[0,1,2].map(k=>marks(game.rounds[i]?.[k])));return row;
  }));
  $('throws').replaceChildren(...[0,1,2].map(k=>{
    const li=document.createElement('li'),hit=current[k];if(hit){
      const pts=document.createElement('small');pts.textContent=hit.points+' 点';li.append(marks(hit),hit.label,pts);
    }return li;
  }));
  $('status').textContent=game.bust?'バースト　'+game.roundStart+' 点に戻りました':'';
}
function setPhase(next){
  phase=next;phaseStart=now;document.body.dataset.phase=next;
  const aiming=next==='y'||next==='x';guide.visible=aiming;$('marker').hidden=!aiming&&next!=='pointer';
  $('hint').textContent=({y:'① 上下の位置を止める　クリック / Space',x:'② 左右の位置を止めて投げる　クリック / Space',pointer:'スマホを向けて、ボタンを押しながら手首を軽く振る',flight:'投擲中',impact:'着弾'})[next]||'';
  if(next==='y'||next==='pointer'){aimX=0;aimY=0;latestAim=-1}
  $('backToClick').hidden=!connected||next==='menu'||next==='award';
  turn++;
  sendState();
}
function unlockAudio(){
  try{audioContext??=new AudioContext();audioContext.resume().catch(()=>{});prepareBulls(audioContext)}catch{}
}
function start(mode){
  if($('menu').hidden||!['count','501'].includes(mode))return;
  game=newGame(mode);$('menu').hidden=true;$('hud').hidden=false;
  unlockAudio();
  scoreboard();setPhase(connected?'pointer':'y');
}
function modeMenu(hint){
  $('inputMenu').hidden=$('pair').hidden=$('result').hidden=$('hud').hidden=true;
  $('modeHint').textContent=hint;
  $('menu').hidden=false;
  setPhase('menu');
}
function sendState(){
  if(!connected)return;
  const state={type:'state',turn,phase};
  if(phase!=='menu')Object.assign(state,{mode:game.mode,score:game.score,round:game.rounds.length});
  remote.send(state);
}
function leavePhone(reason){
  connected=false;remote=null;
  $('pairQr').hidden=$('backToClick').hidden=true;
  $('pairQr').width=0;
  if(phase==='menu')modeMenu(reason||mouseHint);
  else if(phase==='pointer')setPhase('y');
}
function phoneMessage(message){
  if(!connected)return;
  if(message.type==='hello'){sendState();return}
  if(message.turn!==turn)return;
  if(message.type==='choose'&&phase==='menu')start(message.mode);
  if(message.type==='skip'&&phase==='award')finishMovie();
  if(message.type==='replay'&&phase==='result')replay();
  if(message.type==='throw'&&phase==='pointer'){
    const target=landing(message);
    if(!target)return;
    aimX=target.x;aimY=target.y;startFlight();
  }
}
function phoneAim({turn:requested,seq,x,y}){
  if(!connected||phase!=='pointer'||requested!==turn||!Number.isSafeInteger(seq)||seq<=latestAim)return;
  if(!Number.isFinite(x)||!Number.isFinite(y))return;
  latestAim=seq;
  aimX=clamp(x,tuning.limit);aimY=clamp(y,tuning.limit);
}
function pairPhone(){
  unlockAudio();
  $('inputMenu').hidden=true;
  $('pair').hidden=false;
  $('pairStatus').textContent='接続の準備中…';
  $('localNotice').hidden=location.protocol==='https:'&&!['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  const link=openLink({
    async onCode(id){
      await drawCode($('pairQr'),id);
      if(remote!==link||connected)return;
      $('pairQr').hidden=false;
      $('pairStatus').textContent='スマホのカメラで QR コードを読み取ります。';
    },
    onConnect(){
      connected=true;
      $('pairQr').width=0;$('pairQr').hidden=true;
      modeMenu('スマホが接続されました。スマホで中心を合わせ、1回素振りをしてゲームを選びます。');
    },
    onAim:phoneAim,onMessage:phoneMessage,onClose:leavePhone
  });
  remote=link;
}
function clearDarts(){
  for(const d of darts.splice(0)){
    board.remove(d);
    const materials=new Set();d.traverse(m=>{m.geometry?.dispose();if(m.material)materials.add(m.material)});
    for(const m of materials)m.dispose();
  }
}
function startFlight(){
  const jitter=()=> (Math.random()-.5)*.065;
  const point=new T.Vector3(aimX+jitter(),aimY+jitter(),0);
  const tilt=T.MathUtils.degToRad(5+Math.random()*10);
  const azimuth=Math.random()*Math.PI*2;
  const axial=new T.Vector3(Math.sin(tilt)*Math.cos(azimuth),Math.sin(tilt)*Math.sin(azimuth),Math.cos(tilt));
  const dart=makeDart();
  const orientation=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),axial);
  dart.quaternion.copy(orientation);
  flight={point,dart,orientation,start:point.clone().addScaledVector(axial,6.5),hit:hitAt(point.x,point.y)};
  board.add(dart);darts.push(dart);dart.position.copy(flight.start);setPhase('flight');
}
function action(){
  if(phase==='award'){finishMovie();return}
  if(phase==='y'){setPhase('x');return}
  if(phase==='x')startFlight();
}
let down;
renderer.domElement.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY,phase]});
renderer.domElement.addEventListener('pointerup',e=>{
  if(down&&down[2]===phase&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<6)action();
  down=null;
});
addEventListener('keydown',e=>{if(e.code==='Space'&&!e.repeat&&['x','y','flight','impact','award'].includes(phase)){e.preventDefault();action()}});
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>start(b.dataset.mode));
$('clickMode').onclick=()=>modeMenu(mouseHint);
$('phoneMode').onclick=pairPhone;
$('cancelPhone').onclick=$('backToClick').onclick=()=>remote?.close();
$('chooseInput').onclick=()=>{
  remote?.close();$('menu').hidden=true;$('inputMenu').hidden=false;
};
function replay(){modeMenu(connected?'スマホでゲームを選びます。':mouseHint)}
$('replay').onclick=replay;
addEventListener('pagehide',()=>remote?.close());
function settle(){
  stage.stop();$('flash').style.opacity=0;camera.zoom=1;camera.updateProjectionMatrix();
  if(pendingAward){
    fadeBulls(audioContext);
    movie=makeAward(pendingAward);
    stopSound=playAward(audioContext,pendingAward);
    pendingAward=null;
    controls.enabled=false;
    renderer.shadowMap.enabled=true;
    setPhase('award');
    return;
  }
  advance();
}
function finishMovie(){
  stopSound?.();
  stopSound=null;
  movie.dispose();
  movie=null;
  renderer.shadowMap.enabled=false;
  controls.enabled=true;
  advance();
}
function advance(){
  const ended=game.finished||game.bust||game.rounds.at(-1).length===3;
  if(ended)clearDarts();
  if(game.finished){
    $('resultTitle').textContent=game.mode==='count'?'カウントアップ終了':'501 クリア';
    $('resultScore').textContent=game.score+' 点';
    $('resultText').textContent=game.rounds.length+' ラウンド・'+game.rounds.flat().length+' 投';
    $('result').hidden=false;setPhase('result');return;
  }
  if(ended){nextRound(game);scoreboard()}
  setPhase(connected?'pointer':'y');
}
const screenPoint=new T.Vector3();
function updateAim(t){
  const offset=3.47*Math.sin(t*1.55);
  if(phase==='y')aimY=offset;else if(phase==='x')aimX=offset;
  guide.rotation.z=phase==='y'?0:Math.PI/2;guide.position.y=phase==='x'?aimY:0;
  screenPoint.set(aimX,aimY,.02).project(camera);
  const marker=$('marker');
  marker.style.left=(screenPoint.x+1)*innerWidth/2+'px';
  marker.style.top=(1-screenPoint.y)*innerHeight/2+'px';
}
function showImpact(t){
  stage.draw(t);
  if(t===0&&flight.hit.tier!=='bull')return;
  camera.zoom=stage.zoom;camera.updateProjectionMatrix();
  $('flash').style.opacity=stage.flash;
}
function frame(ms){
  now=ms/1000;const elapsed=Math.max(0,now-phaseStart);
  controls.update();
  if(phase==='x'||phase==='y'||phase==='pointer')updateAim(elapsed);
  if(phase==='flight'){
    const p=Math.min(1,elapsed/.39);
    flight.dart.position.lerpVectors(flight.start,flight.point,p);
    flight.dart.quaternion.copy(flight.orientation);flight.dart.rotateZ(2*Math.PI*p);
    if(p===1){
      const clip=samples[flight.hit.label];
      recordHit(game,flight.hit);scoreboard();playHit(audioContext,flight.hit,audioContext?.currentTime,clip);
      impactDuration=stage.start(flight.hit,flight.point,camera.aspect,clip?.peakAt);
      pendingAward=roundAward(game.rounds.at(-1),game.bust);
      if(pendingAward)impactDuration=Math.min(impactDuration,.82);
      document.body.dataset.hit=flight.hit.tier;setPhase('impact');showImpact(0);
    }
  }else if(phase==='impact'){
    if(elapsed>=impactDuration)settle();
    else showImpact(elapsed);
  }else if(phase==='award'&&elapsed>=awardSeconds)finishMovie();
  if(phase==='award')movie.render(renderer,camera.aspect,now-phaseStart);
  else if(phase==='impact'&&stage.bloom>0){bloom.strength=stage.bloom;composer.render()}
  else renderer.render(scene,camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
