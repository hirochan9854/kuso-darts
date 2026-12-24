import * as T from 'three';
import {createBullEffects} from './bull.js';
import {innerBurst} from './sound.js';

const palette=[0xff3e64,0xffba49,0x50efff,0xdf67ff,0xfff4cb,0x5590ff];
const random=(a,b)=>a+Math.random()*(b-a);
function mistTexture() {
  const c=document.createElement('canvas'); c.width=c.height=128;
  const g=c.getContext('2d');
  for(let i=0;i<75;i++){
    const a=random(0,Math.PI*2), r=random(2,37), x=64+r*Math.cos(a), y=64+r*Math.sin(a);
    const gradient=g.createRadialGradient(x,y,0,x,y,random(14,26));
    gradient.addColorStop(0,'rgba(255,255,255,.13)');gradient.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=gradient;g.fillRect(0,0,128,128);
  }
  return new T.CanvasTexture(c);
}
export function createStage(scene, lights) {
  const {leds}=lights;
  const bullEffects=createBullEffects(scene,lights);
  const fx=new T.Group(); fx.visible=false; scene.add(fx);
  const paper=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({side:T.DoubleSide}),1600);
  paper.frustumCulled=false; paper.instanceMatrix.setUsage(T.DynamicDrawUsage); fx.add(paper);
  const dummy=new T.Object3D();
  const chips=Array.from({length:paper.count},(_,i)=>{
    paper.setColorAt(i,new T.Color(palette[i%palette.length]).multiplyScalar(1.25));
    return {};
  });
  const cloud=mistTexture();
  const smoke=Array.from({length:28},(_,i)=>{
    const p=new T.Sprite(new T.SpriteMaterial({map:cloud,transparent:true,depthWrite:false,
      color:i%2?0x8959f3:0x20b9e8,blending:T.AdditiveBlending}));
    fx.add(p); return p;
  });
  const neon=new T.Mesh(new T.TorusGeometry(3.78,.018,6,120),new T.MeshBasicMaterial({color:0x164156}));
  neon.position.z=-.18;scene.add(neon);
  const beams=Array.from({length:16},(_,i)=>{
    const mesh=new T.Mesh(new T.PlaneGeometry(1,1).translate(0,.5,0),new T.MeshBasicMaterial({
      side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
    mesh.position.set((i%2?1:-1)*(3.9+i%3*.45),-4,-.7-i%3*.2);
    fx.add(mesh);return mesh;
  });
  const rings=Array.from({length:4},(_,i)=>{
    const mesh=new T.Mesh(new T.RingGeometry(.96,1,100),new T.MeshBasicMaterial({
      color:new T.Color(palette[i]).multiplyScalar(3),transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
    fx.add(mesh);return mesh;
  });
  let level=0, duration=0, number=0, origin=new T.Vector3(), lastTime=0;
  let bull=false, inner=false, burst=0, peakAt=0;
  function stop(){
    fx.visible=false;duration=0;
    bullEffects.stop();
    bull=inner=false;
    for(const led of leds)led.mesh.material.color.copy(led.base);
    neon.material.color.setHex(0x164156);
  }
  function start(hit, point, aspect, clipPeak){
    stop();
    bull=hit.tier==='bull';
    inner=hit.label==='D-BULL';
    burst=inner ? (clipPeak ? Math.max(0,clipPeak-.006) : innerBurst) : 0;
    peakAt=clipPeak ?? (inner ? .105 : .010);
    level={out:0,single:0,double:1,triple:2,bull:3}[hit.tier];
    duration=level ? 2.35+.15*level : .58;
    number=level ? 520+level*360 : 56;
    paper.count=number;origin.copy(point);fx.visible=true;
    const halfWidth=Math.max(3.4, Math.min(12,4.8*aspect));
    chips.slice(0,number).forEach((f,i)=>{
      const curtain=level && i%3!==0;
      const a=random(0,2*Math.PI),speed=random(2.5,9);
      Object.assign(f,{x:curtain?random(-halfWidth,halfWidth):point.x,
        y:curtain?random(-3.4,5.5):point.y,z:random(.12,2.5),
        vx:curtain?random(-1.4,1.4):speed*Math.cos(a),vy:curtain?random(.3,2.3):speed*Math.sin(a)+1.7,
        spin:random(3,9),phase:a,size:random(.05,.14),curtain});
    });
    for(const [i,p] of smoke.entries()){
      p.material.color.setHex(inner?(i%2?0xff317e:0xff7917):bull?(i%2?0x3077ff:0x22dce6):(i%2?0x8959f3:0x20b9e8));
      p.userData.x=(i%2?1:-1)*random(1.7,5.2);p.userData.y=random(-4,-2.7);
      p.userData.scale=random(1,2.8);
    }
    lastTime=0;
    return duration;
  }
  function draw(elapsed) {
    if(!duration)return;
    lastTime=elapsed;
    const tail=Math.min(1,Math.max(0,(duration-elapsed)/.5));
    const t=elapsed-burst;
    if(bull){
      bullEffects.draw(t,inner,tail,peakAt-burst);
      fx.visible=t>=0;
      if(t<0){neon.material.color.setHex(0x000000);return}
    }
    const power=level*tail;
    const curtain=bull?Math.min(1,Math.max(0,(t-(inner?.035:.20))*4.5)):1;
    for(let i=0;i<number;i++){
      const f=chips[i],s=f.size*tail*(f.curtain?curtain:bull?Math.min(1,t*7):1),drag=1-Math.exp(-t*1.65);
      dummy.position.set(f.x+f.vx*drag+.24*Math.sin(t*4+f.phase)*t,
        f.y+f.vy*drag-(f.curtain?.50:1.05)*t*t,f.z+.35*drag);
      dummy.rotation.set(f.phase+t*f.spin,.5*f.spin*t,f.phase+Math.sin(t*3)*.7);
      dummy.scale.set(s,s*(i%4===0?2.3:1.35),1);dummy.updateMatrix();paper.setMatrixAt(i,dummy.matrix);
    }
    paper.instanceMatrix.needsUpdate=true;
    smoke.forEach((p,i)=>{
      p.visible=level>0;
      p.position.set(p.userData.x+.45*Math.sin(t+i),p.userData.y+t*.58,.35+i%4*.12);
      p.scale.setScalar(p.userData.scale*(1+t*.65));
      p.material.rotation=i+t*.23;
      p.material.opacity=Math.min(1,t*3+.15)*tail*.29*curtain;
    });
    beams.forEach((b,i)=>{
      b.visible=level>0;b.rotation.z=(i%2?1:-1)*(.30+(i>>1)*.077+Math.sin(t*1.9+i*.53)*.28);
      b.scale.set(i%4===0?.09:.025,12,1);
      const hue=bull?(inner?.95:.48)+.14*(.5+.5*Math.cos(i+t*2.7)):(i*.137+t*.23)%1;
      b.material.color.setHSL(hue,1,.35).multiplyScalar(2.6);
      b.material.opacity=tail*.86*curtain;
    });
    rings.forEach((r,i)=>{
      const age=t-i*.30;
      r.visible=!bull&&level>0&&age>=0&&age<1.45;
      r.position.copy(origin);r.position.z+=.045+i*.008;
      r.scale.setScalar(.12+Math.max(0,age)*3);
      r.material.opacity=Math.max(0,1-age/1.45)*tail;
    });
    if(bull){
      neon.material.color.setHex(inner?0xff6d24:0x22dcff).multiplyScalar(.20+power*Math.min(1,t*(inner?12:4)));
      return;
    }
    for(const led of leds){
      const wave=(1+Math.cos(led.index*Math.PI/5-t*6+led.radius))/2;
      led.mesh.material.color.copy(led.base).multiplyScalar(1+power*1.25*wave**3);
    }
    if(level)neon.material.color.setHSL((.52+t*.22)%1,1,.55).multiplyScalar(1+power);
  }
  return {
    start,draw,stop,
    get bloom(){
      if(!duration||!level)return 0;
      const tail=Math.min(1,(duration-lastTime)/.55);
      if(!bull)return .85*tail;
      if(inner&&lastTime<burst)return .45;
      const age=lastTime-burst;
      return (.54+(inner ? .14 : .17)*Math.exp(-age*3))*tail;
    },
    get zoom(){
      if(!bull)return 1+.032*this.bloom*Math.exp(-lastTime*2.3);
      if(inner&&lastTime<burst)return 1;
      return 1+(inner ? .225 : .047)*Math.exp(-(lastTime-burst)*4.7);
    },
    get flash(){
      if(!bull)return this.bloom*.23*Math.max(0,1-lastTime/.22);
      const age=lastTime-burst;
      return age<0 ? 0 : (inner ? .19 : .10)*Math.max(0,1-age/.145);
    }
  };
}
