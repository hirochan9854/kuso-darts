import * as T from 'three';

const tau=Math.PI*2, random=Math.random;
const unit=x=>Math.min(1,Math.max(0,x));
function ease(x){
  const u=unit(x);
  return u*u*(3-2*u);
}
const bloomAt=2.55, seconds=5.35;
const gold=[1,.46,.09], ivory=[1,.82,.46], pink=[1,.035,.28], blue=[.04,.47,1],
  aqua=[.05,1,.9], violet=[.53,.14,1], red=[1,.02,.065];
const shells=[
  // 時刻、横位置（画面幅に対する割合）、高さ、半径、外側と芯の色。
  [0,0,0,3.48,gold,blue],
  [.54,-.34,1.86,2.85,pink,ivory],[.68,.33,1.24,3.5,aqua,violet],
  [.98,-.24,-1.76,3.1,blue,ivory],[1.13,.26,-2.1,2.8,pink,gold],
  [1.38,.085,2.7,2.3,violet,pink],[1.56,-.42,.55,3.95,gold,red],
  [1.69,.41,.12,3.8,gold,blue],[1.88,0,-.28,4.25,ivory,pink],
  [2.26,-.24,2.19,2.45,aqua,blue],[2.38,.22,2.13,2.7,red,ivory]
];

// 光点の芯とにじみを同じ粒子で描き、全面のぼかしを省く。
function sparkField(scene){
  const capacity=78000;
  const geometry=new T.BufferGeometry();
  const position=new T.BufferAttribute(new Float32Array(capacity*3),3);
  const tint=new T.BufferAttribute(new Float32Array(capacity*4),4);
  geometry.setAttribute('position',position.setUsage(T.DynamicDrawUsage));
  geometry.setAttribute('tint',tint.setUsage(T.DynamicDrawUsage));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{pixels:{value:1}},
    vertexShader:`
      attribute vec4 tint;
      uniform float pixels;
      varying vec3 light;
      void main(){
        light=tint.rgb;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=max(1.,pixels*tint.w);
      }`,
    fragmentShader:`
      varying vec3 light;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r=dot(p,p);
        float glow=max(0.,1.-r);
        gl_FragColor=vec4(light*(exp(-32.*r)+.165*glow*glow*glow),1.);
      }`
  });
  const points=new T.Points(geometry,material);
  points.frustumCulled=false;
  points.renderOrder=2;
  scene.add(points);
  let n=0;
  function spark(x,y,size,c,power,z=-.55){
    if(n>=capacity)return;
    position.setXYZ(n,x,y,z);
    tint.setXYZW(n++,c[0]*power,c[1]*power,c[2]*power,size);
  }
  function upload(pixels){
    material.uniforms.pixels.value=pixels;
    geometry.setDrawRange(0,n);
    for(const attribute of [position,tint]){
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0,n*attribute.itemSize);
      attribute.needsUpdate=true;
    }
    n=0;
  }
  return {spark,upload};
}

function haze(scene){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  for(let i=0;i<650;i++){
    const a=random()*tau,r=random()*90;
    const x=128+r*Math.cos(a),y=128+r*Math.sin(a);
    const gradient=ctx.createRadialGradient(x,y,0,x,y,4+random()*34);
    gradient.addColorStop(0,'rgba(255,255,255,.135)');
    gradient.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=gradient;
    ctx.fillRect(x-40,y-40,80,80);
  }
  const map=new T.CanvasTexture(canvas);
  const clouds=Array.from({length:54},()=>{
    const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,
      blending:T.AdditiveBlending,toneMapped:false}));
    scene.add(sprite);
    return sprite;
  });
  let n;
  function puff(x,y,size,c,opacity,angle){
    const sprite=clouds[n++];
    sprite.visible=true;
    sprite.material.color.setRGB(...c,T.SRGBColorSpace);
    sprite.material.rotation=angle;
    sprite.material.opacity=opacity;
    sprite.position.set(x,y,-1);
    sprite.scale.setScalar(size);
  }
  return {puff,reset(){n=0;for(const cloud of clouds)cloud.visible=false}};
}

function makeStars(spark,puff){
  const stars=Array.from({length:1550},()=>[random()-.5,random(),random()**4,random()]);
  return (width,t,climb,light)=>{
    for(const [u,v,k,f] of stars){
      const x=u*width,y=5.4-((v+climb*(.25+k))%1)*10.8;
      const power=(.14+k*.86)*(.7+.3*Math.sin(6*t+f*40))*light;
      spark(x,y,.035+.1*k,f>.7?ivory:blue,power);
      if(k>.82)spark(x,y,.35,blue,power*.18);
    }
    for(let i=0;i<10;i++){
      const y=-5.4+((i*.63-climb*.16+1)%1)*10.8;
      puff(Math.sin(i*4)*width*.38,y,9,i%2?violet:blue,.095*light,i+t*.028);
    }
  };
}

function makeLaunch(scene,rocket,spark,puff){
  const fire=new T.PointLight(0xff6518,0);
  scene.add(fire);
  const jets=Array.from({length:2450},()=>[random(),random()*2-1,random(),random()]);
  return (t,width,motion)=>{
    const lift=ease((t-.36)/1.76),coast=ease((t-1.81)/.49);
    const thrust=ease(t/.23)*(1-ease((t-1.8)/.38));
    const size=.88-.65*lift-.16*coast;
    const y=.42+motion*(1.28*Math.sin(lift*Math.PI)-.42*lift);
    const x=motion*(.055*Math.sin(81*t)*thrust+.54*Math.sin(lift*tau));
    rocket.position.set(x,y,0);
    rocket.rotation.set(motion*(.06+.33*Math.sin(Math.PI*lift)),motion*(-.49+.95*lift),-.12*x);
    rocket.scale.setScalar(size);
    const base=y-3.46*size;
    const tilt=rocket.rotation.y;
    fire.position.set(x,base-.2,1.8);
    fire.intensity=thrust*(48+14*Math.sin(t*56));
    if(thrust<=0)return;
    for(let i=0;i<3;i++){
      const r=size*(3.83+i*.13);
      for(let j=0;j<540;j++){
        const a=tau*j/540;
        const dx=r*Math.cos(a),dy=r*Math.sin(a);
        const dz=-Math.sin(tilt)*dx-.12;
        spark(x+dx*Math.cos(tilt),y+dy*Math.cos(rocket.rotation.x)-dz*Math.sin(rocket.rotation.x),
          .13,i===1?pink:aqua,thrust*.76,dz*Math.cos(rocket.rotation.x)+dy*Math.sin(rocket.rotation.x));
      }
    }
    for(let i=0;i<30;i++){
      const p=(i/30+t*.85)%1;
      const dx=(i%2?1:-1)*(p*(3+2*Math.cos(i))+size*.37);
      puff(x+dx,base-p*(2+lift*5)+.57*Math.sin(i),1.6+p*4,
        p<.37?gold:i%3?pink:blue,thrust*(.62-.44*p),i+t);
    }
    for(const [seed,w,f,k] of jets){
      const p=(seed+t*(.94+f))%1;
      const wide=k<.24;
      const dx=w*(wide?size+6*p:(.68*size+.14+p*.82)*(1-.62*p));
      const dy=wide?p*(4+lift*6)-Math.abs(w)*Math.sin(p*3)*5:p*(5+lift*6);
      const power=(1-p)*thrust;
      const c=wide?(f>.4?gold:ivory):Math.abs(w)<.46?ivory:k>.62?gold:red;
      for(let j=0;j<(wide?4:1);j++){
        spark(x+dx*(1-j*.014),base-dy*(1-j*.017),wide?.095:.18+k*.46,c,power*(wide?1.8:.46));
      }
    }
    for(let i=0;i<18;i++){
      const a=i*2.4,r=width*(.24+.26*(i%7)/7);
      const px=(i%2?1:-1)*r,py=6-((t*1.8+i*.243)%1)*12;
      for(let j=0;j<75;j++)spark(px+.002*j*Math.sin(a),py-j*.036,.085,i%3?blue:pink,thrust*motion*(1-j/75));
    }
    spark(x,base,4,gold,thrust*2);
  };
}

function makeTarget(spark){
  const grains=[];
  for(let sector=0;sector<20;sector++){
    const angle=Math.PI/2+(sector-.5)*tau/20;
    function grain(a,r,c,size){
      grains.push([Math.cos(a)*r,Math.sin(a)*r,c,size,random(),random()]);
    }
    for(let i=0;i<110;i++)grain(angle,.10+.9*i/110,ivory,.091);
    for(const r of [.095,.5,1]){
      for(let j=0;j<104*r+18;j++){
        grain(angle+random()*tau/20,r+.067*(random()-.5),sector%2?blue:red,.185);
      }
      for(const edge of [-.038,.038]){
        for(let i=0;i<40*r;i++)grain(angle+i*tau/(800*r),r+edge,sector%2?aqua:pink,.09);
      }
    }
  }
  return (age,radius)=>{
    const scatter=unit((age-.57)/1.3)**2;
    for(const [u,v,c,size,k,f] of grains){
      const radiusAt=radius*(1+scatter*(k*1.1-.42));
      const x=u*radiusAt+(f-.5)*scatter;
      const y=v*radiusAt-scatter*k*2;
      const light=(.94+.55*Math.sin(k*150+age*19))*(1-ease((age-.78-k*.38)/.76));
      spark(x,y,size,c,light);
      if(f<.12)spark(x,y,size*3,c,light*.25);
    }
  };
}

function makeShell(spark,puff){
  const trails=Array.from({length:330},(_,i)=>{
    const a=tau*(i+random()*.85)/330;
    const r=.51+.53*Math.sqrt(random());
    return [Math.cos(a)*r,Math.sin(a)*r,random(),random(),random()];
  });
  return (age,x,y,r,c,core,level,seed,main=false)=>{
    if(age<0||age>2.15)return;
    const reach=1-Math.exp(-3.6*age);
    const flash=level*Math.exp(-age*12);
    level*=ease(age/.105);
    puff(x,y,6*r/3,c,flash*.85+.22*level*(1-age/2.15),seed+age*.13);
    puff(x+r*.52,y+.55,4,core,.17*level*(1-age/2.15),seed-age*.22);
    spark(x,y,4,ivory,flash*2.6);
    spark(x,y,1.4,ivory,level*2*(1-unit(age)));
    const count=main?330:200;
    for(let i=0;i<count;i++){
      const [u,v,k,f,w]=trails[(i*7+seed*17)%330];
      const length=main?1.09+.52*f:i%4===0?.56:1;
      const dx=r*u*length,dy=r*v*length;
      const color=main?(i%5?gold:blue):i%4===0?core:c;
      const fade=level*(1-ease((age-.46-w*.68)/.98));
      if(fade<=0)continue;
      const gravity=(.42+.53*f)*age*age;
      const px=x+reach*dx,py=y+reach*dy-gravity;
      const glint=fade*(1+.6*Math.sin(k*61+age*23));
      spark(px,py,.19,color,glint*1.8);
      spark(px,py,.087,ivory,glint*2.4);
      spark(px,py,.52,color,glint*.25);
      // 火の粉は先端から離れるほど失速し、長い尾の外側から消える。
      for(let j=1;j<=30;j++){
        const p=j/31,drag=p*(.15+.7*k)*Math.exp(-.74*age);
        const jitter=.049*p*Math.sin(j*79+k*89);
        const tx=px-dx*drag*reach+jitter;
        const ty=py-dy*drag*reach+jitter+gravity*p*.4;
        const power=fade*(1-p)*(.46+.45*Math.cos(j*19.7+f*33));
        spark(tx,ty,.107-.052*p,color,power*(main?.7:1.55));
        if(j%5===0)spark(tx+jitter,ty-jitter,.055,ivory,glint*(1-p)*1.7);
      }
    }
  };
}

function makeConfetti(scene){
  const paper=new T.InstancedMesh(new T.PlaneGeometry(.074,.158),
    new T.MeshBasicMaterial({side:T.DoubleSide,toneMapped:false}),880);
  paper.frustumCulled=false;
  scene.add(paper);
  const colors=[0xffb225,0xff4869,0x36eafa,0xfff0ba,0xad74ff];
  const pieces=Array.from({length:paper.count},(_,i)=>{
    paper.setColorAt(i,new T.Color(colors[i%colors.length]));
    return [random()-.5,random(),random(),random()];
  });
  const dummy=new T.Object3D();
  return (age,width,motion)=>{
    paper.visible=age>0&&motion===1;
    if(!paper.visible)return;
    pieces.forEach(([u,v,w,k],i)=>{
      const p=age-.75*v;
      const x=width*u*(1.3-.64*Math.exp(-2*p))+.55*Math.sin(5*p+k*30);
      const y=-5+p*(8+7*w)-4.75*p*p;
      dummy.position.set(x,y,k*2);
      dummy.rotation.set(v+9*p,w*28+5*p,u*87+4*p);
      dummy.scale.setScalar(.45+k*.75);
      dummy.updateMatrix();
      paper.setMatrixAt(i,dummy.matrix);
    });
    paper.instanceMatrix.needsUpdate=true;
  };
}

export function makeFinish(board,ac){
  const parent=board.parent;
  const scene=new T.Scene(),rocket=new T.Group(),sky=new T.Group();
  const camera=new T.PerspectiveCamera(42,1,.1,80);
  camera.position.z=5/Math.tan(21*Math.PI/180);
  scene.background=new T.Color(0x030617);
  const key=new T.PointLight(0xffead5,96);
  key.position.set(-3,5,5);
  scene.add(rocket,sky,new T.HemisphereLight(0xfff9ff,0x507acc,1.7),key);
  rocket.add(board);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const {spark,upload}=sparkField(sky);
  const smoke=haze(sky);
  const stars=makeStars(spark,smoke.puff);
  const launch=makeLaunch(sky,rocket,spark,smoke.puff);
  const target=makeTarget(spark);
  const shell=makeShell(spark,smoke.puff);
  const confetti=makeConfetti(sky);
  const stop=playFinish(ac);
  let result=false;
  function render(renderer,aspect,t){
    const motion=reduced.matches?.25:1;
    const width=10*Math.max(1,aspect);
    camera.aspect=aspect;
    camera.zoom=Math.min(1,aspect);
    camera.updateProjectionMatrix();
    const age=t-bloomAt;
    smoke.reset();
    rocket.visible=!result&&age<0;
    const light=result?.77:1-.88*ease((t-1.77)/.5)*(1-ease(age/.22));
    const climb=result?0:motion*ease((t-.35)/1.88)*24;
    camera.position.y=sky.position.y=climb;
    key.position.y=climb+5;
    stars(width,t,climb/10.8,light);
    if(rocket.visible){
      launch(t,width,motion);
      rocket.position.y+=climb;
    }
    confetti(result?-1:age-.53,width,motion);
    if(result){
      for(let i=0;i<6;i++){
        const [,u,y,r,c,core]=shells[i+1];
        const phase=(.34+t*motion*.85+i*.63)%3.78;
        shell(phase,Math.sign(u)*width*(.31+.075*Math.cos(i*5)),y,r,c,core,.68*ease(phase/.13),i);
      }
    }else if(age>=0){
      const level=motion===1?1:.62;
      if(age<2)target(age,3.48*(1-Math.exp(-6.8*age)));
      shells.forEach(([at,u,y,r,c,core],i)=>{
        shell(age-at,u*width,y,r,c,core,level,i,i===0);
      });
    }
    upload(renderer.domElement.height*camera.zoom/10);
    renderer.render(scene,camera);
  }
  function dispose(){
    stop?.();
    parent.add(board);
    const resources=new Set();
    scene.traverse(o=>{
      if(o.isInstancedMesh)resources.add(o);
      if(o.geometry&&!o.isSprite)resources.add(o.geometry);
      if(o.material)resources.add(o.material);
      if(o.material?.map)resources.add(o.material.map);
    });
    for(const resource of resources)resource.dispose();
    scene.clear();
  }
  return {seconds,render,dispose,result(skipped){result=true;if(skipped)stop?.()}};
}

let soundtrack;

// 全弾と反響を合成してから左右共通の上限をかけ、同時に開いても音割れを防ぐ。
export async function prepareFinish(ac){
  if(!ac||soundtrack)return;
  const rate=32000;
  const buffer=ac.createBuffer(2,rate*8,rate);
  const left=buffer.getChannelData(0),right=buffer.getChannelData(1);
  function mix(at,duration,pan,voice){
    const start=Math.floor(at*rate);
    const end=Math.min(left.length,start+Math.ceil(duration*rate));
    for(let i=start;i<end;i++){
      const sample=voice((i-start)/rate,random()*2-1);
      left[i]+=sample*(1-pan);
      right[i]+=sample*(1+pan);
    }
  }
  // 合成をフレーム間に分け、点火の瞬間に全弾分の計算を集中させない。
  const pause=()=>new Promise(resolve=>setTimeout(resolve,16));
  for(const side of [-1,1]){
    await pause();
    let rumble=0,roar=0;
    mix(0,2.19,.65*side,(t,noise)=>{
      rumble+=.026*(noise-rumble);
      roar+=.21*(noise-roar);
      const phase=tau*t*(37+side+16*t);
      const body=Math.sin(phase)+.44*Math.sin(phase*2.013)+.3*Math.sin(phase*4.96);
      return (1-ease((t-1.78)/.41))*ease(t/.06)*(.57+.27*t)*
        (.16*body+1.78*rumble+.42*roar+.054*noise+.038*Math.sin(tau*t*(370+117*t)));
    });
  }
  function boom(at,gain,pan){
    let low=0,mid=0;
    mix(at,2.95,pan,(t,noise)=>{
      low+=.041*(noise-low);
      mid+=.32*(noise-mid);
      const phase=tau*(41*t+4.9*(1-Math.exp(-t*31)));
      const body=Math.sin(phase)+.43*Math.sin(phase*2.09)+.22*Math.sin(phase*4.13);
      return gain*ease(t/.004)*(.59*body*Math.exp(-4*t)+
        (low*2.9+mid*.47)*Math.exp(-2.05*t)+noise*.56*Math.exp(-22*t));
    });
  }
  boom(.01,.7,0);
  for(const [i,[start,x]] of shells.entries()){
    await pause();
    const at=bloomAt+start,gain=i?.42:1.42;
    boom(at,gain,x);
    for(let j=0;j<(i?24:85);j++){
      const volume=.09+random()*.29;
      mix(at+.14+random()*1.29,.16,random()-.5,
        (t,noise)=>noise*volume*Math.exp(-t*66));
    }
  }
  await pause();
  for(let i=0;i<left.length;i++){
    if(i>6656){
      left[i]+=.33*right[i-6656];
      right[i]+=.32*left[i-5023];
    }
    const gain=.84*ease(i/rate/.39)*(1-ease((i/rate-7.4)/.6));
    left[i]=gain*Math.tanh(left[i]);
    right[i]=gain*Math.tanh(right[i]);
  }
  soundtrack=buffer;
}
function playFinish(ac){
  if(!ac||!soundtrack)return;
  const source=ac.createBufferSource();
  source.buffer=soundtrack;
  const gain=ac.createGain();
  source.connect(gain).connect(ac.destination);
  source.onended=()=>{source.disconnect();gain.disconnect()};
  source.start();
  return ()=>{
    gain.gain.setTargetAtTime(0,ac.currentTime,.008);
    source.stop(ac.currentTime+.05);
  };
}
