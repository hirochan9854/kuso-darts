import * as T from 'three';
import {tuning} from './motion.js';

const up=new T.Vector3(0,1,0);
const tailLength=2.55, tailRadius=.33;
const local=new T.Vector3();
function room(camera,point,radius) {
  local.copy(point).applyMatrix4(camera.matrixWorldInverse);
  const m=camera.projectionMatrix.elements;
  const x=(Math.abs(local.x)+radius)*m[0]/(tuning.cameraSafe-Math.abs(m[8]));
  const y=(Math.abs(local.y)+radius)*m[5]/(tuning.cameraSafe-Math.abs(m[9]));
  return Math.max(0,Math.max(x,y)+local.z+radius);
}

// 狭い画面や高めの狙いでは、羽が画面からはみ出す分だけ手元を内側に寄せる。
export function handPosition(camera,area,point,drop) {
  camera.updateMatrixWorld();
  const {top,height}=area.getBoundingClientRect();
  const {near,far}=camera;
  const y=1-2*(top+height*tuning.handY)/innerHeight;
  const z=(far+near-2*near*far/tuning.handDepth)/(far-near);
  const start=new T.Vector3(2*tuning.handX-1,y,z).unproject(camera);
  const tail=new T.Vector3();
  const m=camera.projectionMatrix.elements;
  for(let i=0;i<8;i++){
    tail.subVectors(start,point);
    tail.y-=drop;
    tail.setLength(tailLength).add(start);
    tail.applyMatrix4(camera.matrixWorldInverse);
    const depth=-tail.z-tailRadius;
    const w=Math.max(0,depth*(tuning.cameraSafe-Math.abs(m[8]))/m[0]-tailRadius);
    const h=Math.max(0,depth*(tuning.cameraSafe-Math.abs(m[9]))/m[5]-tailRadius);
    const dx=T.MathUtils.clamp(tail.x,-w,w)-tail.x;
    const dy=T.MathUtils.clamp(tail.y,-h,h)-tail.y;
    if(Math.abs(dx)+Math.abs(dy)<.0001)break;
    start.addScaledVector(tail.set(dx,dy,0).applyQuaternion(camera.quaternion),.82);
  }
  return start;
}

export function createFlightCamera(base) {
  // ドラッグの角度や盤のズームを上書きしないよう、描画用の視点だけを回す。
  const camera=base.clone();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const pivot=new T.Vector3(), rotation=new T.Quaternion();
  const wing=new T.Vector3(), goal=new T.Vector3();
  let angle=0, setback=0;
  function idle(){
    camera.copy(base,false);
    camera.updateMatrixWorld();
  }
  function orbit(amount){
    rotation.setFromAxisAngle(up,amount);
    camera.position.sub(pivot).applyQuaternion(rotation).add(pivot);
    camera.quaternion.premultiply(rotation);
    camera.updateMatrixWorld();
  }
  function draw({start,dart,point,wind},p){
    idle();
    const center=T.MathUtils.smootherstep(p,.56,1);
    pivot.copy(start).multiplyScalar(tuning.cameraPivot*(1-center));
    const side=base.position.x < -.48*base.position.z ? 1 : -1;
    const turn=T.MathUtils.smootherstep(p,0,tuning.cameraIn);
    angle=reduced.matches ? 0 : side*T.MathUtils.degToRad(tuning.cameraAngle)*turn*Math.min(1,base.aspect);
    orbit(angle);
    // 画面回転中も、ワールド座標の軌道は動かさず視点を引いて切れを防ぐ。
    goal.copy(point);goal.x+=wind;
    wing.set(0,0,tailLength).applyQuaternion(dart.quaternion).add(dart.position);
    setback=Math.max(room(camera,goal,.08),room(camera,dart.position,.16),room(camera,wing,tailRadius));
    camera.translateZ(setback);
    camera.updateMatrixWorld();
  }
  function recover(seconds){
    idle();
    const remaining=1-T.MathUtils.smootherstep(seconds,0,tuning.cameraReturn);
    if(!remaining)return;
    orbit(angle*remaining);
    camera.translateZ(setback*remaining);
    camera.updateMatrixWorld();
  }
  return {camera,idle,draw,recover};
}
