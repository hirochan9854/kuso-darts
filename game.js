import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {createBoard} from './board.js';
import {createStage} from './stage.js';
import * as dartModel from './dart.js';
import {playHit,playAward,prepareBulls,loadBullSample,fadeBulls} from './sound.js';
import {makeAward,awardSeconds} from './awards.js';
import {hitAt,newGame,recordHit,nextRound,roundAward,roundLimit} from './rules.js';
import {clamp,landing,tuning} from './motion.js';
import {drawCode,openLink} from './link.js';
import {createExtreme} from './extreme.js';
import {createFlightCamera,handPosition} from './flight-camera.js';

// 配信の切り替え中に新しい映像だけ取得できなくても、結果画面まで進める。
let finale;
const finishModule=import('./finish.js').then(module=>{finale=module}).catch(()=>{});
let bust;
const bustModule=import('./bust.js').then(module=>{bust=module}).catch(()=>{});
const $=s=>document.getElementById(s);
$('roundLimit').textContent=roundLimit;
const samples={};
for (const [label,name] of [['S-BULL','sbull-zap'],['D-BULL','dbull-zap']]) {
  // 片方の取得が遅れても、準備できた音から使う。未取得の間は playHit が合成する。
  loadBullSample(name).then(clip=>{samples[label]=clip}).catch(()=>{});
}
const scene=new T.Scene();
scene.background=new T.Color(0x060a10);
const camera=new T.PerspectiveCamera(42,1,.1,80);
const shotView=createFlightCamera(camera);
const view=shotView.camera;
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
  if(camera.position.lengthSq()===0)camera.position.set(.12,.085,1);
  camera.position.setLength(distance*Math.hypot(.12,.085,1));
  camera.setViewOffset(innerWidth,innerHeight,0,(innerHeight-height)/2-top,innerWidth,innerHeight);
  controls.target.set(0,0,0);
  controls.update();camera.updateProjectionMatrix();
  shotView.idle();
  renderer.setSize(innerWidth,innerHeight);
  composer.setSize(innerWidth,innerHeight);
}
const composer=new EffectComposer(renderer);
composer.addPass(new RenderPass(scene,view));
const bloom=new UnrealBloomPass(new T.Vector2(1,1),1.1,.38,1.05);
composer.addPass(bloom);composer.addPass(new OutputPass());
resize();
scene.add(new T.HemisphereLight(0xfff6df,0x456880,1.35));
for(const [color,x,y,power] of [[0xffe6c9,-3,5,85],[0x72c9ff,4,2,72]]){
  const light=new T.PointLight(color,power);light.position.set(x,y,6);scene.add(light);
}
const {board,lights}=createBoard();scene.add(board);
const stage=createStage(board,lights);
let extreme, extremeScene;
const guide=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0,-3.48,.021),new T.Vector3(0,3.48,.021)]),
  new T.LineBasicMaterial({color:0xffdc6a,transparent:true,opacity:.55,depthWrite:false}));
guide.visible=false;scene.add(guide);
const trail=new T.InstancedMesh(new T.SphereGeometry(1,8,6),
  new T.MeshBasicMaterial({color:0xffdf71,transparent:true,opacity:.78,toneMapped:false,depthWrite:false}),tuning.trailDots);
trail.frustumCulled=false;trail.visible=false;scene.add(trail);
const darts=[];
let game,phase='menu',phaseStart=0,now=0,aimX=0,aimY=0,flight,impactDuration=0,audioContext;
let pendingAward, movie, stopSound, celebration;
let replayAfter=0;
let aimAfter=0;

function clearCelebration(){
  celebration?.dispose();
  celebration=null;
  controls.enabled=true;
  document.querySelector('header').hidden=false;
}
function acceptResult(){
  if(performance.now()>=replayAfter)return true;
  replayAfter=performance.now()+450;
  return false;
}
let remote=null, connected=false, turn=0, latestAim=-1, phoneReady=false;
const setupHints={
  permission:'スマホで「動きを使う」を押して、動きを許可してください。',
  center:'盤に向けて、スマホで「ここが真ん中」を押してください。',
  practice:'スマホのボタンを押したまま、軽く1回素振りしてください。',
  ready:'準備完了。スマホで「はじめる」を押してください。'
};
function marks(hit){
  const el=document.createElement('i');el.className='dot '+(hit?.tier||'empty');
  if(hit)el.title=hit.label+' '+hit.points+' 点';return el;
}
function scoreboard(){
  const current=game.rounds.at(-1),n=game.rounds.length;
  $('round').textContent=n+' / '+roundLimit+' ROUND';
  $('score').parentElement.hidden=game.score===0;
  $('score').textContent=game.score||'';
  $('bandScore').textContent=game.bust?0:current.reduce((sum,h)=>sum+h.points,0);
  const from=Math.max(0,n-8);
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
function setPhase(next,retry=false){
  phase=next;phaseStart=now;document.body.dataset.phase=next;
  document.body.toggleAttribute('data-bust',next==='award'&&game.bust);
  const aiming=next==='y'||next==='x';
  guide.visible=aiming;
  trail.visible=next==='flight';
  $('marker').hidden=!aiming&&next!=='pointer'&&!(next==='flight'&&flight.phone);
  $('hint').textContent=({y:'① 上下の位置を止める　クリック / Space',x:'② 左右の位置を止めて投げる　クリック / Space',pointer:'スマホを向けて、ボタンを押しながら手首を軽く振る',flight:'投擲中',impact:'着弾'})[next]||'';
  if(next==='y'||next==='pointer'){
    aimX=0;aimY=0;latestAim=-1;
    extreme?.begin(game,now,audioContext,retry);
  }
  $('backToClick').hidden=!connected||!['pointer','flight','impact'].includes(next);
  turn++;
  sendState();
}
function unlockAudio(){
  try{audioContext??=new AudioContext();audioContext.resume().catch(()=>{});prepareBulls(audioContext)}catch{}
}
function start(){
  clearCelebration();
  game=newGame();
  if($('extreme').checked){
    extremeScene??=createExtreme(scene,board,view,$('challenge'));
    extreme=extremeScene;
    extreme.newGame();
  }
  $('inputMenu').hidden=$('pair').hidden=$('result').hidden=true;
  $('hud').hidden=false;
  unlockAudio();
  finishModule.then(()=>finale?.prepareFinish(audioContext)).catch(()=>{});
  bustModule.then(()=>bust?.prepareBust(audioContext)).catch(()=>{});
  scoreboard();setPhase(connected?'pointer':'y');
}
function showInputs(notice){
  clearCelebration();
  extreme?.reset();
  extreme=null;
  $('pair').hidden=$('result').hidden=$('hud').hidden=true;
  $('connectionNotice').hidden=!notice;
  $('connectionNotice').textContent=notice||'';
  $('inputMenu').hidden=false;
  setPhase('menu');
}
function sendState(){
  if(!connected)return;
  const state={type:'state',turn,phase};
  if(phase==='award'&&game.bust)state.bust=true;
  if(phase!=='setup')Object.assign(state,{score:game.score,round:game.rounds.length});
  if(game?.score===0&&phase!=='setup'){
    state.throws=game.rounds.flat().length;
    state.finale=!!celebration;
  }
  remote.send(state);
}
function leavePhone(reason){
  connected=phoneReady=false;remote=null;
  extreme?.silence();
  $('pairQr').hidden=$('backToClick').hidden=true;
  $('pairQr').width=0;
  if(phase==='setup')showInputs(reason);
  else if(phase==='pointer')setPhase('y',true);
}
function phoneMessage(message){
  if(!connected)return;
  if(message.type==='hello'){sendState();return}
  if(message.turn!==turn)return;
  if(message.type==='setup'&&phase==='setup'&&typeof message.step==='string'&&Object.hasOwn(setupHints,message.step)){
    phoneReady=message.step==='ready';
    $('pairStatus').textContent=setupHints[message.step];
  }
  if(message.type==='start'&&phase==='setup'&&phoneReady)start();
  if(message.type==='skip'&&phase==='award')finishMovie();
  if(message.type==='replay'&&phase==='result'&&acceptResult())start();
  if(message.type==='chooseInput'&&((phase==='result'&&acceptResult())||phase==='setup'))chooseInput();
  if(message.type==='throw'&&phase==='pointer'){
    const target=landing(message);
    if(!target)return;
    aimX=target.aimX;aimY=target.aimY;startFlight(target);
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
  setPhase('setup');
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
      $('pairQr').width=0;$('pairQr').hidden=$('localNotice').hidden=true;
      $('pairStatus').textContent=setupHints.permission;
      sendState();
    },
    onAim:phoneAim,onMessage:phoneMessage,onClose:leavePhone
  });
  remote=link;
}
function removeDart(d){
  d.removeFromParent();
  const materials=new Set();d.traverse(m=>{m.geometry?.dispose();if(m.material)materials.add(m.material)});
  for(const m of materials)m.dispose();
}
const dartAxis=new T.Vector3(0,0,1),tangent=new T.Vector3(),dot=new T.Object3D();
function flightPosition(out,p){
  const {start,point,drop,wind}=flight;
  out.lerpVectors(start,point,p);
  out.x+=wind*p*p;
  // 両端を通り、時間に対する二階微分が常に -gravity になる。
  out.y+=drop*p*(1-p);
}
function moveDart(p){
  const {dart,start,point,drop,wind,correction}=flight;
  flightPosition(dart.position,p);
  tangent.set(start.x-point.x-2*wind*p,start.y-point.y+drop*(2*p-1),start.z).normalize();
  // 斜め視点では接線と盤の法線が大きく離れるので、着弾直前から滑らかに軸を起こす。
  const t=Math.max(0,(p-tuning.settleFrom)/(1-tuning.settleFrom));
  tangent.addScaledVector(correction,t*t*(3-2*t)).normalize();
  dart.quaternion.setFromUnitVectors(dartAxis,tangent);
  dart.rotateZ(2*Math.PI*tuning.turns*p);
  trail.count=Math.floor(tuning.trailDots*p);
}
function preparePath(){
  const {point,drop,wind}=flight;
  const start=handPosition(camera,$('playArea'),point,drop);
  const dx=start.x-point.x-2*wind,dy=start.y-point.y+drop;
  const azimuth=Math.atan2(dy,dx);
  const tilt=Math.max(T.MathUtils.degToRad(tuning.minTilt),
    Math.min(T.MathUtils.degToRad(tuning.maxTilt),Math.atan2(Math.hypot(dx,dy),start.z)));
  flight.start=start;
  flight.correction=new T.Vector3(Math.sin(tilt)*Math.cos(azimuth),Math.sin(tilt)*Math.sin(azimuth),Math.cos(tilt))
    .sub(new T.Vector3(dx,dy,start.z).normalize());
  for(let i=0;i<tuning.trailDots;i++){
    const p=i/tuning.trailDots;
    flightPosition(dot.position,p);
    dot.scale.setScalar(tuning.trailRadius*(.38+.62*p));
    dot.updateMatrix();trail.setMatrixAt(i,dot.matrix);
  }
  trail.instanceMatrix.needsUpdate=true;
  flight.contact=extreme?.intercept(flight,flightPosition)??1;
}
addEventListener('resize',resize);
function startFlight(target){
  const phone=!!target;
  const {x,y,seconds,drop}=target??landing({x:aimX,y:aimY,ratio:1,twist:0});
  const jitter=()=>phone?0:(Math.random()-.5)*.065;
  const point=new T.Vector3(x+jitter(),y+jitter(),0);
  const offset=extreme?.release(now,seconds);
  if(offset){
    aimX+=offset.x;aimY+=offset.y;
    point.x+=offset.x;point.y+=offset.y;
  }
  const dart=dartModel.makeDart();
  flight={point,dart,seconds,drop,phone,wind:offset?.wind??0};
  preparePath();
  scene.add(dart);
  controls.enabled=false;
  setPhase('flight');moveDart(0);
  if(phone)updateAim(0);
}
function action(){
  if(phase==='award'){finishMovie();return}
  if(phase==='y'&&performance.now()<aimAfter){
    aimAfter=performance.now()+350;
    return;
  }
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
function chooseInput(){
  remote?.send({type:'leave'});
  remote?.close();
  if(phase!=='menu')showInputs();
}
$('clickMode').onclick=start;
$('phoneMode').onclick=pairPhone;
$('cancelPhone').onclick=chooseInput;
$('chooseInput').onclick=()=>{if(acceptResult())chooseInput()};
$('backToClick').onclick=()=>remote?.close();
$('replay').onclick=()=>{if(acceptResult())start()};
addEventListener('pagehide',()=>{remote?.close();extreme?.reset()});
function settle(){
  stage.stop();$('flash').style.opacity=0;camera.zoom=1;camera.updateProjectionMatrix();
  controls.enabled=true;shotView.idle();
  if(flight.contact<1)removeDart(flight.dart);
  extreme?.reset();
  if(game.bust&&bust){
    fadeBulls(audioContext);
    movie=bust.makeBust(darts,audioContext);
    controls.enabled=false;
    setPhase('award');
    return;
  }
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
  afterAward();
}
function afterAward(){
  if(game.score===0&&finale){
    fadeBulls(audioContext);
    celebration=finale.makeFinish(board,audioContext);
    controls.enabled=false;
    setPhase('award');
    return;
  }
  advance();
}
function finishMovie(skipped=true){
  if(celebration){
    celebration.result(skipped);
    advance();
    return;
  }
  stopSound?.();
  stopSound=null;
  movie.dispose();
  movie=null;
  if(game.bust&&skipped){
    if(game.finished)replayAfter=performance.now()+650;
    else aimAfter=performance.now()+350;
  }
  renderer.shadowMap.enabled=false;
  controls.enabled=true;
  afterAward();
}
function advance(){
  const ended=game.finished||game.bust||game.rounds.at(-1).length===3;
  if(ended)darts.splice(0).forEach(removeDart);
  if(game.finished){
    $('resultTitle').textContent=game.score===0?'501 クリア':'時間切れ';
    const won=game.score===0,count=game.rounds.flat().length;
    $('resultScore').textContent=won?count+'投で上がり！':'残り '+game.score+' 点';
    $('resultText').textContent=game.rounds.length+' ラウンド'+(won?'':'・'+count+' 投');
    $('result').classList.toggle('won',won);
    if(won){
      $('hud').hidden=document.querySelector('header').hidden=true;
      replayAfter=performance.now()+650;
    }
    $('result').hidden=false;setPhase('result');return;
  }
  if(ended){nextRound(game);scoreboard()}
  setPhase(connected?'pointer':'y');
}
const screenPoint=new T.Vector3();
function updateAim(t){
  const offset=3.47*Math.sin(t*1.55*(extreme?.cursorSpeed??1));
  if(phase==='y')aimY=offset;else if(phase==='x')aimX=offset;
  const focus=phase!=='flight'&&extreme ? extreme.draw(now,aimX,aimY) : null;
  const x=focus?.x??aimX,y=focus?.y??aimY;
  guide.rotation.z=phase==='y'?0:Math.PI/2;
  guide.position.set(phase==='y'?x:0,phase==='x'?y:0,0);
  screenPoint.set(x,y,.02).project(view);
  const marker=$('marker');
  marker.style.left=(screenPoint.x+1)*innerWidth/2+'px';
  marker.style.top=(1-screenPoint.y)*innerHeight/2+'px';
}
function land(){
  const {dart,contact}=flight;
  const blocked=contact<1;
  const rebound=extreme?.strike(blocked,dart);
  // 飛行中はワールド座標、着弾後は動く盤の座標。矢先を動かさず親だけを切り替える。
  if(!blocked){
    board.attach(dart);
    // 公開直後に旧版の矢だけがキャッシュに残っても、投擲と採点は続けられるようにする。
    dartModel.castDartShadow?.(dart);
    darts.push(dart);
  }
  const hit=blocked?{tier:'out',points:0,label:'おぼん'}:hitAt(dart.position.x,dart.position.y);
  flight.hit=hit;
  recordHit(game,hit);scoreboard();
  if(blocked)impactDuration=rebound;
  else{
    const clip=samples[hit.label];
    playHit(audioContext,hit,audioContext?.currentTime,clip);
    impactDuration=stage.start(hit,dart.position,camera.aspect,clip?.peakAt);
  }
  pendingAward=roundAward(game.rounds.at(-1),game.bust);
  if(pendingAward||game.score===0||(game.bust&&bust))impactDuration=Math.min(impactDuration,.82);
  document.body.dataset.hit=hit.tier;setPhase('impact');showImpact(0);
}
function showImpact(t){
  extreme?.recover(t,flight.dart);
  if(flight.contact<1)return;
  stage.draw(t);
  if(t===0&&flight.hit.tier!=='bull')return;
  camera.zoom=stage.zoom;camera.updateProjectionMatrix();
  $('flash').style.opacity=stage.flash;
}
function frame(ms){
  now=ms/1000;const elapsed=Math.max(0,now-phaseStart);
  controls.update();
  if(phase!=='flight'&&phase!=='impact')shotView.idle();
  if(phase==='x'||phase==='y'||phase==='pointer')updateAim(elapsed);
  if(phase==='flight'){
    const p=Math.min(flight.contact,elapsed/flight.seconds);
    moveDart(p);
    shotView.draw(flight,p);
    extreme?.draw(phaseStart+p*flight.seconds,aimX,aimY);
    if(flight.phone)updateAim(elapsed);
    if(p===flight.contact)land();
  }else if(phase==='impact'){
    if(elapsed>=impactDuration)settle();
    else showImpact(elapsed);
  }else if(phase==='award'&&elapsed>=(celebration?.seconds??movie.seconds??awardSeconds))finishMovie(false);
  if(phase==='impact')shotView.recover(now-phaseStart);
  if(celebration)celebration.render(renderer,camera.aspect,now-phaseStart);
  else if(phase==='award')movie.render(renderer,camera.aspect,now-phaseStart);
  else if(phase==='impact'&&stage.bloom>0){bloom.strength=stage.bloom;composer.render()}
  else renderer.render(scene,view);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
