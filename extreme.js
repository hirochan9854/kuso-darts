import {makeOverlay, makeTray, makeDouble} from './extreme-art.js';
import {makeSounds} from './extreme-sound.js';

const names = {
  dodge:'盤が逃げる', nerves:'あがり症', blackout:'停電',
  wind:'強風', tipsy:'飲みすぎ', tray:'おぼん'
};
const tuning = {
  cursorSpeed:3, hardRound:6, doubleRound:11, mild:.62, paired:.84, reduced:.36,
  dodge:{sway:.47, swayRate:2.35, angle:.16, jump:.78, flinch:.115, flinchTime:.074, leapTime:.19},
  nerves:{tremor:.19, extra:.36, period:.88, quicken:.39, volume:.43, louder:1.7},
  blackout:{radius:1.14, dim:.985},
  wind:{distance:.89, spread:.35, papers:34},
  tipsy:{sway:.52, lift:.26, angle:.103, rate:1.49, gap:1.28, opacity:.42},
  tray:{reach:5.15, speed:4.1, height:-.63, depth:1.13, maxStep:1/120, rebound:.72},
  recovery:.45, hold:.12, volume:.65
};

// 停電時は逃げる先も偽物の目印も見えない。動く盤に別の動く障害物も重ねない。
const incompatible = [
  ['blackout','dodge'], ['blackout','tipsy'], ['blackout','tray'],
  ['dodge','tipsy'], ['dodge','tray']
];
function drawChallenges(round, previous) {
  const pool = Object.keys(names).filter(key => !previous.includes(key));
  const choices = round < tuning.doubleRound ? pool.map(key=>[key]) :
    pool.flatMap((a,i)=>pool.slice(i+1).filter(b =>
      !incompatible.some(pair=>pair.includes(a) && pair.includes(b))).map(b=>[a,b]));
  return choices[Math.floor(Math.random()*choices.length)];
}
const smooth = v => {
  const p = Math.min(1,Math.max(0,v));
  return p*p*(3-2*p);
};

export function createExtreme(scene, board, camera, label) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const overlay = makeOverlay(camera, tuning);
  const sounds = makeSounds(tuning.volume);
  const tray = makeTray(tuning.tray);
  const double = makeDouble(board);
  scene.add(tray.root, double.ghost);
  let keys=[], started, released, strength, direction, wind, anxiety, beat, lastBeat, leapRate;
  let landingX, landingY, landingAngle, bounceStart, bounceRotation;
  const has = key => keys.includes(key);
  const motion = () => reduced.matches ? tuning.reduced : 1;

  function reset() {
    board.position.set(0,0,0);
    board.rotation.z=0;
    tray.root.visible=double.ghost.visible=double.rim.visible=false;
    overlay.hide();
    label.hidden=true;
    sounds.stop();
  }
  function begin(game, now, context, retry) {
    reset();
    const round=game.rounds.length;
    if (!retry) {
      keys=drawChallenges(round,keys);
      strength=round<tuning.hardRound ? tuning.mild : keys.length===2 ? tuning.paired : 1;
      direction=Math.random()<.5 ? -1 : 1;
      const windSide=Math.random()<.5 ? -1 : 1;
      wind=has('wind') ? windSide*strength*(tuning.wind.distance-Math.random()*tuning.wind.spread) : 0;
    }
    started=now;
    released=null;
    leapRate=1;
    anxiety=(1-game.score/501)**2;
    beat=tuning.nerves.period-tuning.nerves.quicken*anxiety;
    lastBeat=-1;
    label.hidden=false;
    label.textContent=keys.map(key=>names[key]).join(' ＋ ');
    sounds.start(context);
    if(!retry)for(const key of keys)if(key!=='nerves' && key!=='dodge')sounds.play(key);
  }
  function shake(t) {
    if(!has('nerves'))return {x:0,y:0,pulse:0};
    const phase=(t%beat)/beat;
    const pulse=Math.exp(-phase*12)+.65*Math.exp(-Math.abs(phase-.23)*17);
    const amount=strength*motion()*(tuning.nerves.tremor+tuning.nerves.extra*anxiety)*(.58+pulse*.64);
    return {
      x:amount*(.72*Math.sin(t*31)+.28*Math.sin(t*57)),
      y:amount*(.68*Math.sin(t*39)+.32*Math.sin(t*65)),pulse
    };
  }
  function draw(now,x,y) {
    const t=now-started;
    const aimTime=(released??now)-started;
    const since=released===null ? 0 : now-released;
    const scale=strength*motion();
    if(has('dodge')){
      const d=tuning.dodge;
      const jump=smooth((since*leapRate-d.flinchTime)/d.leapTime);
      const twitch=Math.sin(Math.PI*Math.min(1,since*leapRate/d.flinchTime));
      const sway=Math.sin(aimTime*d.swayRate);
      board.position.x=direction*scale*(d.sway*sway+d.jump*jump-d.flinch*twitch);
      board.rotation.z=-direction*d.angle*scale*(.65*sway+jump-.45*twitch);
    }
    if(has('tipsy')){
      double.ghost.visible=double.rim.visible=true;
      const d=tuning.tipsy;
      const cycle=t*d.rate;
      board.position.set(direction*d.sway*scale*Math.sin(cycle), d.lift*scale*Math.sin(1.3*cycle),0);
      board.rotation.z=d.angle*scale*Math.sin(cycle*.86);
      double.show(board, direction*d.gap*scale, d.opacity*motion(), cycle);
    }
    if(has('tray')){
      tray.root.visible=true;
      tray.move(t,direction,strength);
    }
    const tremor=shake(aimTime);
    if(has('nerves') && released===null && Math.floor(t/beat)!==lastBeat){
      lastBeat=Math.floor(t/beat);
      sounds.play('nerves',tuning.nerves.volume*strength*(1+tuning.nerves.louder*anxiety),beat);
    }
    if(released===null){x+=tremor.x;y+=tremor.y}
    overlay.draw({t,x,y,has,wind,direction,strength,board,pulse:tremor.pulse,scale:motion()});
    return {x,y};
  }
  function release(now,seconds) {
    released=now;
    leapRate=Math.max(1,(tuning.dodge.flinchTime+tuning.dodge.leapTime)/seconds);
    sounds.stop();
    if(has('dodge'))sounds.play('dodge');
    return {...shake(now-started),wind};
  }
  function intercept(flight, position) {
    if(!has('tray'))return 1;
    tray.move(released-started,direction,strength);
    return tray.intercept(flight, position, released-started, direction, strength);
  }
  function strike(blocked, dart) {
    overlay.hide();
    sounds.stop();
    double.ghost.visible=double.rim.visible=false;
    landingX=board.position.x;
    landingY=board.position.y;
    landingAngle=board.rotation.z;
    if(blocked){
      sounds.play('clang');
      bounceStart=dart.position.clone();
      bounceRotation=dart.rotation.clone();
      tray.impact(bounceStart);
    }else tray.root.visible=false;
    return tuning.tray.rebound;
  }
  function recover(t,dart) {
    const k=1-smooth((t-tuning.hold)/tuning.recovery);
    board.position.set(landingX*k,landingY*k,0);
    board.rotation.z=landingAngle*k;
    if(!tray.root.visible)return;
    tray.bounce(t,direction);
    dart.position.set(bounceStart.x+direction*t*2.8,bounceStart.y+2.4*t-19*t*t,bounceStart.z+4*t);
    dart.rotation.set(bounceRotation.x+t*8,bounceRotation.y+direction*t*6,bounceRotation.z+t*5);
  }
  return {begin,draw,release,intercept,strike,recover,reset,
    newGame(){reset();keys=[];}, silence:sounds.stop, cursorSpeed:tuning.cursorSpeed};
}
