import * as T from 'three';
import {createBoard} from './board.js';

export function makeDouble(board) {
  const {board:ghost,lights:{labels}}=createBoard();
  for(const part of ghost.children) {
    const m=part.material;
    const ink=labels.includes(part);
    m.transparent=true;
    m.depthWrite=false;
    m.color.lerp(new T.Color(0xad8aff),ink ? .22 : .14);
    // 盤面より数字を手前に描いて、半透明の盤の中で数字が欠けないようにする。
    part.renderOrder=ink ? 4 : 3;
  }
  const rim=new T.Group();
  for(const [radius,width,alpha] of [[3.75,.073,.15],[3.75,.026,1]]){
    const ring=new T.Mesh(new T.TorusGeometry(radius,width,6,144),
      new T.MeshBasicMaterial({color:0x73ffe6,transparent:true,opacity:alpha,depthWrite:false,toneMapped:false}));
    ring.renderOrder=5;
    rim.add(ring);
  }
  rim.position.z=.065;
  board.add(rim);
  function show(real,gap,opacity,t) {
    ghost.position.set(real.position.x-gap*(.85+.17*Math.cos(t)),real.position.y*.5+.26*gap*Math.sin(t+.8),.05);
    ghost.rotation.z=-real.rotation.z*.72;
    for(const part of ghost.children)part.material.opacity=opacity;
    for(const label of labels)label.material.opacity=opacity*1.35;
  }
  return {ghost,rim,show};
}

function solid(color, metalness=.15, roughness=.32) {
  return new T.MeshStandardMaterial({color, metalness, roughness});
}
function put(parent,geometry,material,x,y,z=0) {
  const mesh=new T.Mesh(geometry,material);
  mesh.position.set(x,y,z);
  parent.add(mesh);
  return mesh;
}
function beer(parent,x,z,size,side) {
  const glass=new T.Group();
  glass.scale.setScalar(size);
  glass.position.set(x,.105,z);
  parent.add(glass);
  const gold=solid(0xff9c0d,.24,.2), honey=solid(0xf76b02,.14,.2);
  gold.emissive.setHex(0x723300);
  const crystal=solid(0xefffff,.65,.12), head=solid(0xfff5d9,.01,.65);
  const glint=new T.MeshBasicMaterial({color:0xffeda1});
  const bead=new T.SphereGeometry(1,10,8);
  put(glass,new T.TorusGeometry(.215,.055,10,32),crystal,.31*side,.49).scale.y=1.18;
  put(glass,new T.CylinderGeometry(.337,.315,.92,24),gold,0,.5);
  put(glass,new T.CylinderGeometry(.318,.316,.13,24),honey,0,.13);
  put(glass,new T.CylinderGeometry(.34,.33,.09,24),crystal,0,.05);
  for(const h of [.11,.94])put(glass,new T.TorusGeometry(.33,.022,8,36),crystal,0,h).rotation.x=Math.PI/2;
  for(const a of [-1.14,-.72,.95]){
    const highlight=put(glass,new T.BoxGeometry(.032,.58,.02),glint,.34*Math.sin(a),.5,.34*Math.cos(a));
    highlight.rotation.y=a;
  }
  for(let i=0;i<11;i++){
    const a=1.7*Math.sin(i*6.96);
    put(glass,bead,glint,.336*Math.sin(a),.21+(i*.289%1)*.59,.336*Math.cos(a)).scale.setScalar(.012+i%3*.006);
  }
  put(glass,new T.CylinderGeometry(.338,.336,.14,32),head,0,.915);
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5;
    put(glass,bead,head,.23*Math.cos(a),.977+.055*Math.cos(i*7),.23*Math.sin(a)).scale.setScalar(.131+i%3*.013);
  }
  put(glass,bead,head,.04,1.07).scale.set(.225,.165,.225);
  put(glass,bead,head,.106,.826,.318).scale.set(.073,.185,.063);
}

export function makeTray(cfg) {
  const root=new T.Group();
  const dish=new T.Group();
  root.add(dish);
  const chrome=solid(0xe6f6ff,.65,.24), edge=solid(0x51677b,.82,.27);
  const lip=put(dish,new T.CylinderGeometry(1.72,1.58,.17,56),edge,0,0);
  lip.scale.z=.48;
  for(const h of [-.06,.083]){
    const band=put(dish,new T.TorusGeometry(h<0 ? 1.6 : 1.73,.043,8,64),chrome,0,h);
    band.rotation.x=Math.PI/2;
    band.scale.y=.48;
  }
  put(dish,new T.CylinderGeometry(1.68,1.68,.018,56),chrome,0,.09).scale.z=.48;
  beer(dish,-.96,-.06,.86,-1);
  beer(dish,.96,-.06,.86,1);
  beer(dish,0,.17,1.11,1);
  const splash=new T.Group();
  root.add(splash);
  const foam=new T.SphereGeometry(.05,8,6);
  const white=new T.MeshBasicMaterial({color:0xfff8df}), gold=solid(0xffac15);
  for(let i=0;i<38;i++)put(splash,foam,i%3===0?gold:white,0,0);
  const at=(time,dir,strength)=>dir*cfg.reach*Math.sin(time*cfg.speed*strength/cfg.reach-Math.PI/2);
  function move(t,dir,strength) {
    root.position.set(at(t,dir,strength),cfg.height,cfg.depth);
    dish.rotation.z=0;
    splash.visible=false;
  }
  function intercept({seconds,start},position,release,dir,strength) {
    // おぼんに対する矢先の相対軌道を短い線分に区切る。コマ落ちでも取っ手の穴を通せる。
    const ray=new T.Raycaster();
    const a=new T.Vector3(), b=new T.Vector3();
    const from=Math.max(0,1-(cfg.depth+1)/start.z);
    const to=Math.min(1,1-(cfg.depth-1)/start.z);
    const count=Math.max(1,Math.ceil((to-from)*seconds/cfg.maxStep));
    function relative(point,p){
      position(point,p);
      point.x+=root.position.x-at(release+p*seconds,dir,strength);
    }
    root.updateMatrixWorld(true);
    relative(a,from);
    for(let i=1;i<=count;i++){
      const p=from+(to-from)*i/count;
      relative(b,p);
      ray.ray.origin.copy(a);
      ray.ray.direction.subVectors(b,a);
      ray.far=ray.ray.direction.length();
      ray.ray.direction.normalize();
      const hit=ray.intersectObject(dish,true)[0];
      if(hit)return p-(1-hit.distance/ray.far)*(to-from)/count;
      a.copy(b);
    }
    return 1;
  }
  function impact(point) {
    splash.position.copy(point).sub(root.position);
    splash.visible=true;
  }
  function bounce(t,dir){
    dish.rotation.z=dir*Math.sin(t*24)*.31*Math.exp(-t*4);
    for(const [i,drop] of splash.children.entries()){
      const angle=i*2.4, distance=t*(1.35+i%7*.48);
      drop.position.set(Math.cos(angle)*distance,Math.sin(angle)*distance+2.2*t-7*t*t,.14+2*t);
      drop.scale.setScalar((.5+i%4*.4)*Math.max(0,1-t/cfg.rebound));
    }
  }
  return {root,move,intercept,impact,bounce};
}

function stroke(ctx,color,width,...points){
  ctx.strokeStyle=color;
  ctx.lineWidth=width;
  ctx.beginPath();
  for(const [x,y] of points)ctx.lineTo(x,y);
  ctx.stroke();
}
function blackout(ctx,x,y,r,dim){
  const beam=ctx.createRadialGradient(x,y,0,x,y,r);
  beam.addColorStop(0,'#fffdde08');
  beam.addColorStop(.50,'#ffde831e');
  beam.addColorStop(.62,'#ffe5a743');
  beam.addColorStop(.66,'#fcdb8830');
  beam.addColorStop(.71,'#120d07a6');
  beam.addColorStop(1,'rgba(0,1,4,'+dim+')');
  ctx.fillStyle=beam;
  ctx.fillRect(0,0,innerWidth,innerHeight);
}
function heart(ctx,x,y,r,pulse){
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(r,r);
  ctx.shadowColor='#ff284f';
  ctx.shadowBlur=12;
  stroke(ctx,'#ff7287',.14,[-2.3,0],[-1.95,0],[-1.66,-.68],[-1.33,.49],[-1.10,0],[1.33,0],[1.6,-.38],[1.78,0],[2.2,0]);
  ctx.scale(1+.26*pulse,1+.26*pulse);
  ctx.fillStyle='#ff3858';
  ctx.beginPath();
  ctx.moveTo(0,1);
  ctx.bezierCurveTo(-.18,.76,-1.35,.1,-.9,-.68);
  ctx.bezierCurveTo(-.66,-1.1,-.20,-.97,0,-.64);
  ctx.bezierCurveTo(.20,-.97,.66,-1.1,.9,-.68);
  ctx.bezierCurveTo(1.35,.1,.18,.76,0,1);
  ctx.fill();
  ctx.shadowBlur=0;
  stroke(ctx,'#ffe0e0',.13,[-.67,-.38],[-.57,-.57],[-.44,-.58]);
  ctx.restore();
}
function dash(ctx,x,y,dir,unit,t,scale){
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(dir*unit,unit);
  const flick=.12*Math.sin(7*t)*scale;
  for(let i=0;i<3;i++){
    const u=3.83+i*.22+flick;
    stroke(ctx,'#170d08',.135,[u,-.25],[u+.18,0],[u,.25]);
    stroke(ctx,['#fff6ce','#ffca54','#ff9138'][i],.096,[u,-.25],[u+.18,0],[u,.25]);
  }
  for(let i=0;i<7;i++){
    const offset=-3.85+Math.abs(i-3)*.06-(i%3)*.13;
    const yy=(i-3)*.42;
    stroke(ctx,i%2?'#ffaa60':'#ffdc8e',.028,[offset,yy],[offset-.34-(i%3)*.19+flick,yy]);
  }
  for(let i=0;i<3;i++){
    ctx.save();
    ctx.translate(-3.05+.36*i,-2.35-.44*i+.09*Math.sin(8*t+i)*scale);
    ctx.rotate(-.71+i*.14);
    ctx.fillStyle='#7eefff';
    ctx.beginPath();
    ctx.moveTo(0,.17);
    ctx.bezierCurveTo(-.31,-.24,.28,-.34,0,.17);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
function windstorm(ctx,t,wind,cfg,unit,cx,cy,scale) {
  const dir=Math.sign(wind), force=Math.abs(wind)/cfg.distance;
  ctx.save();
  ctx.translate(cx,cy);
  ctx.scale(unit*dir,unit);
  const velocity=(4+9*force)*scale;
  const span=innerWidth/unit+2;
  for(let i=0;i<cfg.papers;i++){
    const x=((i*4.713+t*velocity*(.8+.1*(i%5)))%span)-span/2;
    const y=(i*1.873)%7-3.5+.20*Math.sin(i*2+x*1.7);
    if(Math.hypot(x,y)<.54)continue;
    ctx.save();
    ctx.translate(x,y);
    ctx.globalAlpha=.78;
    const len=.3+force*(.45+i%4*.16);
    stroke(ctx,'#acf1ff83',.013,[-len,.06],[-.15,.02]);
    ctx.rotate(Math.sin(i+t*7*scale)*.72);
    ctx.scale(.065+.018*(i%4),.093*Math.cos(t*9*scale+i));
    ctx.fillStyle=i%4 ? '#fff3cd' : '#72e0df';
    ctx.beginPath();
    ctx.moveTo(-1.3,-.6);ctx.lineTo(.4,-.91);ctx.lineTo(1.18,-.54);
    ctx.lineTo(1,.84);ctx.lineTo(.23,.6);ctx.lineTo(-1.2,1);ctx.closePath();ctx.fill();
    stroke(ctx,'#856f66',.12,[-.88,-.23],[.03,-.32]);
    stroke(ctx,'#856f66',.12,[-.79,.18],[-.28,.09]);
    ctx.restore();
  }
  // 袖が水平に近いほど強い。左右反転しても風下に先端が来る。
  ctx.translate(-Math.min(span/2-1.28,4.57),-1.4);
  stroke(ctx,'#c2dcf0',.043,[0,.79],[0,-.36]);
  ctx.rotate(.72*(1-force)+.052*Math.cos(t*10*scale));
  stroke(ctx,'#829aa9',.025,[0,-.32],[.18,-.5],[.18,-.14],[0,-.32]);
  for(let i=0;i<6;i++){
    const u=.18+i*.158, v=u+.161;
    const offset=q=>-.32+.062*Math.sin(7*q-t*7*scale);
    const size=q=>.207-.093*q;
    ctx.fillStyle=i%2 ? '#fff7ed' : '#ff5632';
    ctx.beginPath();
    ctx.moveTo(u,offset(u)-size(u));ctx.lineTo(v,offset(v)-size(v));
    ctx.lineTo(v,offset(v)+size(v));ctx.lineTo(u,offset(u)+size(u));ctx.closePath();ctx.fill();
  }
  for(let i=0;i<3;i++){
    const y=-.5+i*.15;
    stroke(ctx,'#b9f4ff',.023,[1.22,y],[1.4+force*(i===1 ? .57:.29),y]);
  }
  ctx.restore();
}

export function makeOverlay(camera,cfg) {
  const canvas=document.createElement('canvas');
  canvas.id='weather';
  canvas.hidden=true;
  canvas.setAttribute('aria-hidden','true');
  document.body.append(canvas);
  const ctx=canvas.getContext('2d');
  const point=new T.Vector3();
  function project(x,y){
    point.set(x,y,.02).project(camera);
    return {x:(1+point.x)*innerWidth/2,y:(1-point.y)*innerHeight/2};
  }
  function draw({t,x,y,has,wind,direction,strength,board,pulse,scale}) {
    if(!has('nerves')&&!has('wind')&&!has('dodge')&&!has('blackout'))return;
    const dpr=Math.min(1.5,devicePixelRatio);
    const w=Math.round(innerWidth*dpr),h=Math.round(innerHeight*dpr);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    canvas.hidden=false;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,innerWidth,innerHeight);
    ctx.lineCap=ctx.lineJoin='round';
    const center=project(board.position.x,board.position.y);
    const unit=center.y-project(board.position.x,board.position.y+1).y;
    const marker=project(x,y);
    if(has('blackout'))blackout(ctx,marker.x,marker.y,unit*cfg.blackout.radius/strength,cfg.blackout.dim);
    if(has('dodge'))dash(ctx,center.x,center.y,direction,unit,t,scale);
    if(wind)windstorm(ctx,t,wind,cfg.wind,unit,center.x,center.y,scale);
    if(has('nerves')){
      const size=Math.max(10,unit*.19);
      heart(ctx,Math.max(2.5*size,Math.min(innerWidth-2.5*size,marker.x)),marker.y-2.48*size,size,pulse*scale);
    }
  }
  return {draw,hide(){canvas.hidden=true;}};
}
