// 実機で手首の動きに合わせるときは、ここで感度と投げ方の許容範囲を調整する。
export const tuning = {
  edgeDegrees:17, edgeRadius:3.12, limit:3.47,
  minCutoff:1.55, speedCutoff:.46, derivativeCutoff:5,
  historyMs:300, aimBeforeMs:120, sendHz:45,
  practiceThreshold:72, minimumThreshold:36, thresholdRatio:.32,
  minReference:90, maxReference:850, peakRelease:.73, maxSwingMs:850,
  speedTolerance:.16, twistScale:1.05, maxSide:.85,
  normalSeconds:.60, minSeconds:.18, maxSeconds:18/13, fastestRatio:1.95, gravity:1.90125,
  handX:.65, handY:.8, handDepth:5.6, minTilt:5, maxTilt:15,
  settleFrom:.68, turns:.55, trailDots:36, trailRadius:.028,
  cameraAngle:29, cameraPivot:.39, cameraIn:.64, cameraReturn:.40, cameraSafe:.94
};
const radians = Math.PI / 180;
export const clamp = (v, limit) => Math.max(-limit, Math.min(limit, v));
function multiply([x,y,z,w], [a,b,c,d]) {
  return [w*a+x*d+y*c-z*b, w*b-x*c+y*d+z*a, w*c+x*b-y*a+z*d, w*d-x*a-y*b-z*c];
}
function rotate(axis, degrees) {
  const half = degrees*radians/2;
  const q = [0,0,0,Math.cos(half)];
  q[axis] = Math.sin(half);
  return q;
}
export function orientation({alpha,beta,gamma}, screen = 0) {
  if (![alpha,beta,gamma,screen].every(Number.isFinite)) return null;
  const raw = multiply(multiply(rotate(2,alpha),rotate(0,beta)),rotate(1,gamma));
  return multiply(raw,rotate(2,-screen));
}
export function direction([x,y,z,w], current) {
  // 画面上端をポインターの先とし、基準姿勢から見た端末の上向きベクトルを盤に写す。
  const [a,b,c,d] = multiply([-x,-y,-z,w],current);
  const right = 2*(a*b-c*d), ahead = 1-2*(a*a+c*c), up = 2*(b*c+a*d);
  const scale = tuning.edgeRadius / (tuning.edgeDegrees*radians);
  return {
    x:clamp(Math.atan2(right,ahead)*scale,tuning.limit),
    y:clamp(Math.atan2(up,Math.hypot(right,ahead))*scale,tuning.limit)
  };
}

export function landing({x,y,ratio,twist}) {
  if (![x,y,ratio,twist].every(Number.isFinite)) return null;
  const aimX = clamp(x,tuning.limit), aimY = clamp(y,tuning.limit);
  const {normalSeconds,minSeconds,maxSeconds,fastestRatio,speedTolerance,gravity} = tuning;
  const speed = Math.max(normalSeconds/maxSeconds,Math.min(fastestRatio,ratio));
  const travel = normalSeconds/speed;
  // 強投の見せ方だけを速めても、素振りに対する速度と着弾点の対応は保つ。
  const fast = Math.max(0,(speed-1-speedTolerance)/(fastestRatio-1-speedTolerance));
  const seconds = travel-(normalSeconds/fastestRatio-minSeconds)*fast*fast;
  // 許容範囲のいちばん近い速度で補える落下量だけを差し引く。
  const compensated = Math.max(normalSeconds/(1+speedTolerance),Math.min(normalSeconds/(1-speedTolerance),travel));
  const drop = gravity*seconds*seconds/2;
  const height = gravity*(compensated*compensated-travel*travel)/2;
  const side = clamp(twist*tuning.twistScale,tuning.maxSide);
  return {aimX,aimY,x:clamp(aimX+side,tuning.limit),y:clamp(aimY+height,tuning.limit),seconds,drop};
}

export function makeAim() {
  const history = [];
  let velocity = 0;
  function push(position, time) {
    const last = history.at(-1);
    const dt = last ? (time-last.time)/1000 : 0;
    const weight = hz => 1 - 1/(1+2*Math.PI*hz*dt);
    const value = {...position,time};
    if (last && dt >= 0 && dt < .3) {
      const dx = position.x-last.x, dy = position.y-last.y;
      const speed = Math.hypot(dx,dy)/Math.max(.001,dt);
      velocity += weight(tuning.derivativeCutoff)*(speed-velocity);
      const k = weight(tuning.minCutoff+tuning.speedCutoff*velocity);
      value.x = last.x + k*dx;
      value.y = last.y + k*dy;
    }
    history.push(value);
    while (history[0]?.time < time - tuning.historyMs) history.shift();
    return {x:value.x,y:value.y};
  }
  function before(time) {
    const target = time-tuning.aimBeforeMs;
    const sample = history.reduce((best,h) =>
      !best || Math.abs(h.time-target)<Math.abs(best.time-target) ? h : best, null);
    return sample ? {x:sample.x,y:sample.y} : {x:0,y:0};
  }
  return {push,before,reset(){history.length=0;velocity=0;}};
}

export function makeSwing(aim) {
  let reference = 0, held = false, swing;
  function press() {
    held = true;
    swing = null;
  }
  function release() {
    held = false;
    swing = null;
  }
  function sample(rate, screen, time) {
    if (!held || !rate) return;
    const {alpha,beta,gamma} = rate;
    if (![alpha,beta,gamma,screen,time].every(Number.isFinite)) return;
    const angle = screen*radians;
    const pitch = beta*Math.cos(angle)-gamma*Math.sin(angle);
    const roll = beta*Math.sin(angle)+gamma*Math.cos(angle);
    const speed = Math.hypot(pitch,alpha);
    const threshold = reference ? Math.max(tuning.minimumThreshold,reference*tuning.thresholdRatio) : tuning.practiceThreshold;
    if (!swing) {
      if (speed < threshold) return;
      swing = {start:time,aim:aim.before(time),peak:speed,twist:roll};
    }
    if (time-swing.start>tuning.maxSwingMs) { release(); return; }
    if (speed>swing.peak) { swing.peak=speed; swing.twist=roll; }
    if (speed>swing.peak*tuning.peakRelease) return;
    const {peak,twist,aim:point} = swing;
    release();
    if (!reference) {
      reference = Math.max(tuning.minReference,Math.min(tuning.maxReference,peak));
      return {kind:'practice'};
    }
    return {kind:'throw', ...point, ratio:Math.min(3,peak/reference), twist:clamp(twist/peak,1)};
  }
  return {press,release,sample,get ready(){return reference>0;}};
}
