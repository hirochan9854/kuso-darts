import * as T from 'three';
import {numbers,radii,sectorAngle} from './rules.js';

const seconds=2.55, splat=1.42, floor=-3.72;
const {sin,cos,PI,exp}=Math;
const tau=2*PI;
const clamp=x=>Math.max(0,Math.min(1,x));
function ease(x){
  const p=clamp(x);
  return p*p*(3-2*p);
}

function texture(size,paint){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  paint(canvas.getContext('2d'),size);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

// 得点面と数字を一枚の皮に載せると、折れ目で区画が離れない。
function printFace(ctx,size){
  const {double,triple,halfBand,bull,innerBull}=radii;
  ctx.translate(size/2,size/2);
  ctx.scale(size/7.44,size/7.44);
  function ring(radius,width,color,angle=0,length=tau){
    ctx.beginPath();
    ctx.arc(0,0,radius,angle-length/2,angle+length/2);
    ctx.strokeStyle=color;
    ctx.lineWidth=width;
    ctx.stroke();
  }
  ctx.fillStyle='#252b36';
  ctx.fillRect(-4,-4,8,8);
  ring(3.61,.035,'#10141e');
  ring(3.64,.012,'#8894a3');
  ring(3.19,.025,'#090e17');
  ring(1.57,3.14,'#10131b');
  ctx.font='bold .39px system-ui';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  numbers.forEach((number,i)=>{
    const a=i*sectorAngle-PI/2;
    ring(1.61,2.96,i%2?'#191e27':'#d6d0c2',a,sectorAngle-.012);
    for(const r of [double,triple]){
      ring(r,2*halfBand+.038,'#0a0c14',a,sectorAngle+.002);
      ring(r,2*halfBand,i%2?'#168cff':'#e1253d',a,sectorAngle-.012);
    }
    ctx.fillStyle='#fff8e9';
    ctx.fillText(number,3.42*cos(a),3.42*sin(a));
  });
  ring(bull/2,bull+.014,'#11141c');
  ring(bull/2,bull-.016,'#dae4eb');
  ring(innerBull/2,innerBull,'#e1253d');
}

function skin(){
  const rows=52, columns=180;
  const geometry=new T.RingGeometry(0,1,columns,rows);
  const pos=geometry.attributes.position;
  const folds=[],colors=[];
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),r=Math.hypot(x,y),a=Math.atan2(y,x);
    const seam=ease((r-.964)/.036);
    const pleat=11*a+2.4*sin(4*a+r*3)+3*r;
    const ripple=sin(pleat)+.48*cos(21*a-5*r)+.19*sin(37*a+7*r);
    const tuck=.48*sin(5*a+1)+.32*sin(3*a)+.2*cos(8*a);
    const edge=r*r;
    const drape=.035+.22*edge*(1+tuck)+.083*ripple*edge+.037*sin(15*x+5*y)*r;
    const pinch=.16*tuck*edge+.039*ripple*r;
    folds.push({x,y,pinch,drape,seam,wave:sin(5*x+1.4*y),bend:cos(4*y-2*x)});
    const shade=.87+.13*ripple*edge;
    colors.push(shade,shade,shade);
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({
    map:texture(1024,printFace),vertexColors:true,side:T.DoubleSide,roughness:.46
  }));
  mesh.frustumCulled=false;
  function shape(t,flat,flutter){
    const roll=.175*flutter*sin(15*t),bow=.19*flutter*cos(11*t);
    for(let i=0;i<pos.count;i++){
      const {x,y,pinch,drape,seam,wave,bend}=folds[i];
      const k=1+flat*pinch;
      const z=flat*drape+roll*wave+bow*bend-seam*(.074-.036*flat);
      pos.setXYZ(i,x*k,y*k-flat*(.12*x*x+.055*wave),z);
    }
    pos.needsUpdate=true;
    geometry.computeVertexNormals();
  }
  const valve=rows*(columns+1)+columns/2;
  return {mesh,shape,valve};
}

function meshWithMap(geometry,map){
  return new T.Mesh(geometry,new T.MeshBasicMaterial({
    map,transparent:true,depthWrite:false,side:T.DoubleSide
  }));
}

function pool(ctx,size){
  const radius=size/2;
  const grad=ctx.createRadialGradient(radius,radius,0,radius,radius,radius);
  for(const [stop,color] of [[0,'#afbbc5'],[.36,'#8495aa'],[.49,'#596c83'],[.57,'#263447'],[.74,'#10192970'],[1,'#03061100']]){
    grad.addColorStop(stop,color);
  }
  ctx.fillStyle=grad;
  ctx.fillRect(0,0,size,size);
  const pixels=ctx.getImageData(0,0,size,size);
  for(let i=0;i<pixels.data.length;i+=4){
    const grit=.88+Math.random()*.16;
    for(let j=0;j<3;j++)pixels.data[i+j]*=grit;
  }
  ctx.putImageData(pixels,0,0);
}

function theater(scene){
  scene.background=new T.Color(0x030611);
  const ground=meshWithMap(new T.PlaneGeometry(14,14),texture(1024,pool));
  ground.rotation.x=-PI/2;
  ground.position.y=floor;
  ground.renderOrder=-4;
  const beam=meshWithMap(new T.PlaneGeometry(10,15),texture(512,(ctx,size)=>{
    for(let i=0;i<size;i++){
      const p=i/size,w=(.06+.39*p)*size;
      const light=ctx.createLinearGradient(size/2-w,0,size/2+w,0);
      for(const [stop,alpha] of [[0,0],[.11,.32],[.16,.68],[.25,.8],[.5,1],[.75,.8],[.84,.68],[.89,.32],[1,0]]){
        light.addColorStop(stop,'rgba(177,205,235,'+alpha+')');
      }
      ctx.globalAlpha=(.28-.18*p)*ease((1-p)*6);
      ctx.fillStyle=light;
      ctx.fillRect(0,i,size,1);
    }
  }));
  beam.position.set(0,floor+7.45,-.65);
  beam.renderOrder=-3;
  const key=new T.PointLight(0xfff3dc,140);
  key.position.set(-2,5,5);
  const rim=new T.PointLight(0xb9d8ff,110);
  rim.position.set(1,1,-4);
  const fill=new T.HemisphereLight(0xd2e3ff,0x6c7692,1.2);
  scene.add(ground,beam,key,rim,fill);
  const shade=texture(128,(ctx,s)=>{
    const g=ctx.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,'#00020b');
    g.addColorStop(.58,'#00020bd0');
    g.addColorStop(1,'#00020b00');
    ctx.fillStyle=g;
    ctx.fillRect(0,0,s,s);
  });
  function shadow(){
    const patch=meshWithMap(new T.PlaneGeometry(2,2),shade);
    patch.rotation.x=-PI/2;
    patch.position.y=floor+.004;
    patch.renderOrder=-2;
    scene.add(patch);
    return patch;
  }
  const contact=shadow();
  return {shadow,light(t,body){
    const dim=ease((t-1.2)/.45);
    key.intensity=155-80*dim;
    fill.intensity=1.18-.72*dim;
    rim.intensity=70+45*dim;
    beam.material.opacity=.24+.76*dim;
    ground.material.opacity=.42+.58*dim;
    contact.position.x=body.position.x;
    contact.scale.set(body.scale.x*1.38,body.scale.y*1.31,1);
    contact.material.opacity=.95-.82*clamp((body.position.y-floor)/3);
  }};
}

function dryLeaf(scene,shadow){
  const map=texture(256,c=>{
    c.beginPath();
    c.moveTo(37,176);
    c.bezierCurveTo(36,90,120,25,244,34);
    c.bezierCurveTo(206,66,201,208,37,176);
    const autumn=c.createLinearGradient(72,65,152,175);
    autumn.addColorStop(0,'#ffdc72');
    autumn.addColorStop(.54,'#e78c29');
    autumn.addColorStop(1,'#792f11');
    c.fillStyle=autumn;
    c.fill();
    c.strokeStyle='#6f3213';
    c.lineWidth=5;
    c.beginPath();
    c.moveTo(5,233);
    c.quadraticCurveTo(63,141,222,46);
    c.stroke();
    c.lineWidth=2;
    for(let j=0;j<5;j++){
      const x=58+j*30,y=158-22*j;
      c.beginPath();
      c.moveTo(x+8,y-48+j*3);
      c.lineTo(x,y);
      c.lineTo(x+58-j*4,y+2);
      c.stroke();
    }
  });
  const leaf=meshWithMap(new T.PlaneGeometry(.79,.79),map);
  scene.add(leaf);
  return (t,motion)=>{
    const p=clamp((t-1.53)/.92);
    leaf.visible=shadow.visible=p>0;
    const sway=motion*sin(p*11);
    leaf.position.set(1.04+.68*sway,floor+.09+5.6*(1-p),1.68+.24*cos(9*p));
    leaf.rotation.set(-1.47*ease((p-.88)/.12)+.5*sway*(1-p),.87*motion*cos(10*p)*(1-p),-.5+1.15*sway);
    shadow.position.x=leaf.position.x;
    shadow.position.z=leaf.position.z;
    shadow.scale.set(.41,.19,1);
    shadow.material.opacity=.5*p*p;
  };
}

// 矢は盤と一緒に縮まないよう、抜ける瞬間まで先端だけを追従させる。
function fallingDarts(scene,darts,shadow,body){
  const copies=darts.map((dart,i)=>{
    const copy=dart.clone();
    // 盤面に投影した影は、矢が抜けた後の床には使えない。
    for(const part of copy.children)if(part.geometry?.type==='PlaneGeometry')part.visible=false;
    scene.add(copy);
    const patch=shadow();
    const side=i===1?1:-1;
    const rest=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),
      new T.Vector3(side,.09,i===2?-.47:.32).normalize());
    const target=new T.Vector3(side*(i===2?.97:1.25),floor+.04,i===2?-1.65:1.58-i*.57);
    patch.position.set(target.x+side*1.15,floor+.005,target.z+(i===2?-.48:.37));
    patch.rotation.z=i===2?-.44:side*-.31;
    patch.scale.set(1.86,.24,1);
    return {copy,patch,target,rest,dart,at:.105+i*.147};
  });
  const start=new T.Vector3(),axis=new T.Vector3(0,0,1),spin=new T.Quaternion();
  function draw(t,pose,motion){
    for(const {copy,patch,target,rest,dart,at} of copies){
      const p=clamp((t-at)/.59);
      pose(Math.min(t,at));
      start.copy(dart.position).multiplyScalar(1/3.72);
      start.z=.06;
      body.localToWorld(start);
      copy.position.lerpVectors(start,target,p);
      copy.position.y+=(start.y-floor)*p*(1-p);
      copy.position.z+=2.3*sin(p*PI)*motion;
      copy.quaternion.copy(body.quaternion).multiply(dart.quaternion).slerp(rest,ease(p));
      spin.setFromAxisAngle(axis,Math.sign(target.x)*motion*1.3*sin(p*PI));
      copy.quaternion.premultiply(spin);
      patch.material.opacity=.67*p**5;
    }
  }
  return {draw,release(){copies.forEach(({copy})=>copy.removeFromParent())}};
}

function leak(scene,valve){
  const jet=new T.Group();
  scene.add(jet);
  const vapor=texture(128,(ctx,s)=>{
    const g=ctx.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,'#e5efff');
    g.addColorStop(.4,'#c2dcff80');
    g.addColorStop(1,'#819aba00');
    ctx.fillStyle=g;
    ctx.fillRect(0,0,s,s);
  });
  const puffs=Array.from({length:38},()=>{
    const puff=new T.Sprite(new T.SpriteMaterial({map:vapor,transparent:true,depthWrite:false}));
    jet.add(puff);
    return puff;
  });
  const outlet=new T.Mesh(new T.CylinderGeometry(.085,.21,.42,24),new T.MeshStandardMaterial({color:0xbf2839}));
  outlet.rotation.z=PI/2;
  const lip=new T.Mesh(new T.TorusGeometry(.098,.035,8,24),outlet.material);
  lip.rotation.y=PI/2;
  lip.position.x=-.22;
  jet.add(outlet,lip);
  return (t,body,motion)=>{
    jet.visible=t<1.31;
    if(!jet.visible){
      const age=t-splat;
      jet.visible=age>=0&&age<.34;
      if(!jet.visible)return;
      outlet.visible=lip.visible=false;
      jet.position.set(0,floor,0);
      jet.rotation.set(0,0,0);
      jet.scale.setScalar(1);
      puffs.forEach((p,i)=>{
        const a=i*2.4,r=1+motion*age*(1+i%5);
        p.position.set(2.45*r*cos(a),.03+age*(i%4)*.44,1.71*r*sin(a));
        p.scale.set(.74+age,.15+age,1);
        p.material.opacity=.35*(1-ease(age/.34));
      });
      return;
    }
    outlet.visible=lip.visible=true;
    jet.position.fromBufferAttribute(body.geometry.attributes.position,valve);
    body.localToWorld(jet.position);
    jet.quaternion.copy(body.quaternion);
    jet.rotateZ(motion*.36*sin(27*t));
    jet.scale.setScalar(ease(t/.09)*(1-ease((t-1.13)/.18)));
    puffs.forEach((p,i)=>{
      const u=(i/38+t*2.6)%1,w=u*(.54+.21*sin(i*31));
      p.position.set(-.21-3.42*u,.39*u*sin(9*u-21*t)*motion+w*cos(i*4),w*sin(i*4));
      p.scale.set(.42+w*2,.11+w*1.5,1);
      p.material.opacity=.32*(1-u)*ease((t-u*.26)/.06);
    });
  };
}

export function makeBust(darts,ac){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(42,1,.1,80);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const {mesh:body,shape,valve}=skin();
  scene.add(body);
  const {light,shadow}=theater(scene);
  const arrows=fallingDarts(scene,darts,shadow,body),air=leak(scene,valve),leaf=dryLeaf(scene,shadow());
  const stop=playBust(ac);
  let motion;
  function pose(t){
    const fly=ease(t/.48)*(1-ease((t-.94)/.47))*motion;
    const fall=clamp((t-1.03)/(splat-1.03));
    const age=Math.max(0,t-splat);
    const squash=sin(32*age)*exp(-13*age);
    const shrink=ease(t/1.35);
    const rock=sin(8.5*t);
    body.position.set(Math.min(2.55,1.55*camera.aspect)*fly*rock,
      (.37+.79*cos(12*t))*fly+(floor+.047)*fall*fall,
      .6*fly*cos(11*t));
    body.rotation.set(-PI/2*ease(fall)+fly*.38*sin(17*t),
      .55*fly*cos(12*t),fly*(.65*rock+.38*sin(19*t))-.15*fall);
    body.scale.set(3.72-1.45*shrink+.69*squash,
      3.72-2.04*shrink+.35*fly*sin(18*t)+.24*squash,3.72-2.76*shrink-.83*squash);
  }
  function render(renderer,aspect,t){
    motion=reduced.matches?.24:1;
    const close=ease((t-1.11)/1.17);
    camera.aspect=aspect;
    camera.zoom=Math.min(1,aspect);
    camera.position.set(0,2.35+.75*close,12.55-4.6*close*motion);
    camera.lookAt(0,-1.02*ease((t-.99)/.51)-1.57*close,0);
    camera.updateProjectionMatrix();
    arrows.draw(t,pose,motion);
    pose(t);
    shape(t,ease(t/1.24),motion*ease(t/.25)*(1-ease((t-1.16)/.26)));
    light(t,body);
    air(t,body,motion);
    leaf(t,motion);
    renderer.render(scene,camera);
  }
  function dispose(){
    stop?.();
    arrows.release();
    const resources=new Set();
    scene.traverse(o=>{
      if(o.geometry&&!o.isSprite)resources.add(o.geometry);
      if(o.material)resources.add(o.material);
      if(o.material?.map)resources.add(o.material.map);
    });
    for(const resource of resources)resource.dispose();
    scene.clear();
  }
  return {seconds,render,dispose};
}

let soundtrack;
export function prepareBust(ac){
  if(!ac||soundtrack)return;
  const rate=ac.sampleRate;
  soundtrack=ac.createBuffer(1,Math.ceil(seconds*rate),rate);
  const data=soundtrack.getChannelData(0);
  let whistle=0,horn=0,breath=0,air=0;
  for(let i=0;i<data.length;i++){
    const t=i/rate,noise=Math.random()*2-1;
    breath+=.09*(noise-breath);
    air+=.47*(noise-air);
    const wobble=sin(17*t)+.47*sin(33*t);
    whistle+=tau*(395-174*t+83*wobble)/rate;
    let mix=ease(t/.045)*(1-ease((t-1.12)/.27))*
      (.38*(air-breath)+.41*breath+.085*sin(whistle)+.033*sin(whistle*3)+.052*sin(whistle*.5));
    const u=t-splat;
    if(u>=0){
      mix+=ease(u/.003)*(.78*sin(tau*(61*u+.96*(1-exp(-140*u))))*exp(-23*u)+
        .62*noise*exp(-48*u)+.37*sin(tau*(183*u+.7*sin(49*u)))*exp(-24*u));
      for(const delay of [.026,.058,.081]){
        const v=u-delay;
        if(v>0)mix+=.16*sin(tau*(690*v+1.5*exp(-150*v)))*exp(-95*v);
      }
    }
    const h=u-.193;
    if(h>0){
      const sag=ease((h-.24)/.56);
      horn+=tau*(191+18*ease(h/.072)-95*sag+4*sin(36*h))/rate;
      const buzz=sin(horn)+.73*sin(2*horn)+.54*sin(3*horn)+.32*sin(4*horn)+.21*sin(5*horn)+.14*sin(7*horn);
      mix+=ease(h/.036)*(1-ease((h-.62)/.29))*
        (.155*buzz+.069*sin(horn*.5)+.042*breath+.036*sin(2.013*horn));
    }
    data[i]=.55*Math.tanh(mix);
  }
}

function playBust(ac){
  if(!ac||!soundtrack)return;
  const source=ac.createBufferSource(),gain=ac.createGain();
  source.buffer=soundtrack;
  source.connect(gain).connect(ac.destination);
  source.onended=()=>{source.disconnect();gain.disconnect()};
  source.start();
  return ()=>{
    gain.gain.setTargetAtTime(0,ac.currentTime,.007);
    source.stop(ac.currentTime+.04);
  };
}
