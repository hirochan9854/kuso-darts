import * as T from 'three';
import {radii} from './rules.js';

const mm = (radii.double + radii.halfBand) * 2 / 394;
const tipLength = 23.5, bodyLength = 48, end = tipLength + bodyLength;
const steelRadius = 4.45;
let reflections;

// 金属に映り込む長い照明と天井。盤や紙吹雪まで映すための再描画はしない。
function roomLight() {
  if (reflections) return reflections;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const room = ctx.createLinearGradient(0,0,0,128);
  room.addColorStop(0,'#777c8a');
  room.addColorStop(.32,'#252b35');
  room.addColorStop(.56,'#080b10');
  room.addColorStop(.75,'#535964');
  room.addColorStop(1,'#242733');
  ctx.fillStyle=room;
  ctx.fillRect(0,0,256,128);
  for(const [x,y,w,h,color] of [
    [0,27,256,7,'#ffe5c7'],[0,81,256,3,'#8eaebe'],
    [12,37,26,37,'#e3f1ff'],[53,28,4,52,'#f9fdff'],[90,19,16,51,'#fff6e7'],
    [135,44,5,61,'#88c2ff'],[174,20,23,58,'#eef6ff'],[220,37,9,34,'#e9d2be']
  ]) {
    ctx.fillStyle=color;
    ctx.fillRect(x,y,w,h);
  }
  reflections = new T.CanvasTexture(canvas);
  reflections.colorSpace = T.SRGBColorSpace;
  reflections.mapping = T.EquirectangularReflectionMapping;
  return reflections;
}

// 軸方向の寸法をチップの先端から測ることで、形を変えても原点と着弾点を一致させる。
function turned(profile, material, name, sides=16) {
  const curve = profile.map(([z,r])=>new T.Vector2(r*mm,z*mm));
  const geometry = new T.LatheGeometry(curve,sides).rotateX(Math.PI/2);
  if(material.vertexColors){
    const colors=[];
    for(let i=0; i<=sides; i++) for(const [,,v=1] of profile) colors.push(v,v,v);
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  }
  const part = new T.Mesh(geometry,material);
  part.name=name;
  return part;
}

function barrel() {
  const r=steelRadius;
  const profile=[[0,2.65],[.4,3.18],[2.8,3.86],[5,r]];
  // 溝の底は照明が届きにくい。面取りした稜線にだけ周囲の光を拾わせる。
  for (const z of [6,8.5,11,13.5,16,18.5,24,27.2,30.4,33.6,36.8,40]) {
    profile.push([z,r],[z+.15,r-.05,.84],[z+.38,r-.4,.16],
      [z+.88,r-.4,.16],[z+1.06,r]);
  }
  profile.push([42.5,r],[45,3.97],[47.6,3.42],[bodyLength,3.15],[bodyLength,2.68]);
  for(const point of profile) point[0]+=tipLength;
  const steel = new T.MeshStandardMaterial({color:0xd4d9df, metalness:.92, roughness:.19,
    vertexColors:true, envMap:roomLight(), envMapIntensity:1.32});
  return turned(profile,steel,'barrel',22);
}

const outline=[[102,.05],[107,4.45],[115.3,13.1],[117.8,15.5],[119.7,16.93],
  [121,17.45],[122.4,17.6],[124,17.45],[138.8,13.2],[140.3,12.58],[141.55,11.47],
  [142.4,9.94],[143.1,7.7],[144.9,1.1],[145,.05]];

function flights(dart) {
  // 折り目の近くにわずかなたわみを持たせ、シートの端は光が透けるようにする。
  const folds=[[0,0,.34],[.034,.014,.66],[.11,.022,.9],[.45,.042,1],
    [.93,.009,1],[.986,.002,1.06],[1,0,1.38]];
  const pos=[],colors=[],indices=[];
  for(const [z,r] of outline) {
    for(const [u,bend,brightness] of folds) {
      const n=pos.length/3,prev=n-folds.length;
      pos.push(u*r*mm, bend*r*mm, z*mm);
      colors.push(brightness,brightness,brightness);
      if(prev>=0 && u>0)indices.push(prev-1,prev,n,n,n-1,prev-1);
    }
  }
  const sheet=new T.BufferGeometry();
  sheet.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  sheet.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  sheet.setIndex(indices);
  sheet.computeVertexNormals();
  const film = new T.MeshStandardMaterial({color:0xe1253d, emissive:0x740518,
    emissiveIntensity:.42, roughness:.39, envMap:roomLight(), envMapIntensity:.29,
    vertexColors:true, side:T.DoubleSide, transparent:true, opacity:.90,
    forceSinglePass:true, depthWrite:false});
  for(let i=0;i<4;i++) {
    const vane = new T.Mesh(sheet,film);
    vane.name='flight';
    vane.rotation.z=i*Math.PI/2;
    dart.add(vane);
  }
}

export function makeDart() {
  const dart = new T.Group();
  const plastic = new T.MeshStandardMaterial({color:0x343c46,roughness:.39,
    envMap:roomLight(),envMapIntensity:.32});
  dart.add(turned([[0,0],[.75,.79],[4,1.08],[15,1.63],[19.8,2.19],[21,2.59],
    [22.7,2.59],[tipLength,2.66]],plastic,'tip'));
  dart.add(barrel());
  dart.add(turned([[end,2.75],[end+.8,2.83],[end+2,2.82],[end+2.6,2.65],
    [97,1.86],[101,1.87],[102,2.12],[103,2.1],[104,1.86],[109,1.70],[111,.72],[112,0]],
    plastic,'shaft'));
  dart.add(turned([[100.6,1.88],[100.78,2.18],[102.4,2.18],[102.6,1.95]],
    new T.MeshStandardMaterial({color:0xcad2d9,metalness:.88,roughness:.23,
      envMap:roomLight(),envMapIntensity:1.24}),'collar'));
  flights(dart);
  return dart;
}

// 刺さると矢と盤の位置関係は固定される。影を一度だけ盤に投影し、離れた羽ほどぼかす。
export function castDartShadow(dart) {
  const light = new T.Vector3(.5,-5/6,0).applyQuaternion(dart.parent.quaternion.clone().invert());
  const axis = new T.Vector3(0,0,1).applyQuaternion(dart.quaternion);
  const slope = axis.addScaledVector(light,axis.z).setZ(0);
  const angle = Math.atan2(slope.y,slope.x);
  const length = slope.length()*mm;
  const width = 145*length+.68, height=1.08, lead=.15;
  const canvas=document.createElement('canvas');
  canvas.width=256;
  canvas.height=96;
  const ctx=canvas.getContext('2d');
  ctx.scale(canvas.width/width,-canvas.height/height);
  ctx.translate(lead,-height/2);
  ctx.rotate(-angle);
  ctx.beginPath();
  ctx.arc(-dart.position.x,-dart.position.y,3.71,0,2*Math.PI);
  ctx.clip();
  ctx.rotate(angle);
  const contact = ctx.createRadialGradient(0,0,0,0,0,.040);
  contact.addColorStop(0,'#03040a96');
  contact.addColorStop(1,'#03040a00');
  ctx.fillStyle=contact;
  ctx.fillRect(-.08,-.08,.16,.16);
  ctx.lineCap='round';
  for(const [start,finish,radius,blur,alpha] of [
    [0,tipLength,1.3,.98,.46],[tipLength,end,steelRadius,3.7,.36],[end,112,2.4,5.6,.31]
  ]) {
    ctx.filter='blur('+blur+'px)';
    ctx.strokeStyle='rgba(2,5,12,'+alpha+')';
    ctx.lineWidth=2*radius*mm;
    ctx.beginPath();
    ctx.moveTo(start*length,0);
    ctx.lineTo(finish*length,0);
    ctx.stroke();
  }
  ctx.rotate(-angle);
  ctx.filter='blur(9px)';
  ctx.fillStyle='rgba(2,5,12,.18)';
  const p=new T.Vector3();
  for(const leaf of dart.children) {
    if(leaf.name!=='flight') continue;
    ctx.beginPath();
    for(const [z,r] of outline){
      p.set(r*mm,0,z*mm).applyQuaternion(leaf.quaternion).applyQuaternion(dart.quaternion);
      p.addScaledVector(light,p.z);
      ctx.lineTo(p.x,p.y);
    }
    ctx.fill();
  }
  const map=new T.CanvasTexture(canvas);
  const material=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false});
  material.addEventListener('dispose',()=>map.dispose());
  const patch=new T.PlaneGeometry(width,height).translate(width/2-lead,0,.014).rotateZ(angle);
  const shadow=new T.Mesh(patch,material);
  shadow.quaternion.copy(dart.quaternion).invert();
  dart.add(shadow);
}
