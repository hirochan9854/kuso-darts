import * as T from 'three';
import {numbers, radii, sectorAngle} from './rules.js';

const red = 0xe1253d, blue = 0x168cff;
const {triple, double, halfBand, bull, innerBull} = radii;
const edge = double + halfBand;
const steps = 8;
const circle = steps * numbers.length;

// 同じ細かな梨地を盤面全体に使い、区画の境目で粒の大きさが変わらないようにする。
let resin;
function resinGrain() {
  if (resin) return resin;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(256,256);
  let seed = 9643;
  for (let i=0; i<pixels.data.length; i+=4) {
    seed = Math.imul(seed,1664525) + 1013904223 | 0;
    const grit = 196 + (seed >>> 24) * .23;
    pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = grit;
    pixels.data[i+3] = 255;
  }
  ctx.putImageData(pixels,0,0);
  resin = new T.CanvasTexture(canvas);
  resin.wrapS = resin.wrapT = T.RepeatWrapping;
  return resin;
}

function grainUV(geometry) {
  const {position,uv} = geometry.attributes;
  for (let i=0; i<position.count; i++) uv.setXY(i, position.getX(i)*.67, position.getY(i)*.67);
  return geometry;
}

function casing() {
  const profile = [
    [3.05,-.29],[3.62,-.29],[3.685,-.255],[3.719,-.20],[3.719,-.08],
    [3.709,-.052],[3.676,-.014],[3.66,-.004],[3.63,-.004],
    [3.62,-.014],[3.614,-.028],[3.593,-.028],[3.581,-.014],
    [3.221,-.014],[3.206,-.027],[3.192,-.027],[3.18,-.008],
    [3.142,-.008],[3.126,-.018],[edge,-.032],[3.05,-.032]
  ].map(([radius,z])=>new T.Vector2(radius,z));
  const shape = new T.LatheGeometry(profile,128).rotateX(Math.PI/2);
  return new T.Mesh(grainUV(shape), new T.MeshStandardMaterial({
    color:0x242932, map:resinGrain(), roughness:.73
  }));
}

// 仕切りの光と影は頂点色に焼き込む。得点面はブルまで同じ高さで、細い筋だけが境界になる。
function sectors() {
  const vertices=[], colors=[], triangles=[];
  const paint = new T.Color();
  function vertex(x,y,z,color) {
    vertices.push(x,y,z);
    paint.setHex(color).toArray(colors,colors.length);
    return vertices.length/3-1;
  }
  function strip(count, section) {
    let prev;
    for(let i=0;i<=count;i++){
      const row=section(i);
      if(prev) for(let j=1;j<row.length;j++){
        triangles.push(prev[j-1],prev[j],row[j],prev[j-1],row[j],row[j-1]);
      }
      prev=row;
    }
  }
  const rib=[[-.014,0x0a0e12],[-.007,0x414a55],[.005,0x252b34],[.014,0x0a0e12]];
  for(let i=0; i<numbers.length; i++){
    const a0=Math.PI/2-(i+.5)*sectorAngle;
    const color=i%2 ? 0x191e27 : 0xd6d0c2;
    for (const limits of [[bull,triple-halfBand],[triple+halfBand,double-halfBand]]) {
      strip(steps,k=>{
        const a = a0+sectorAngle*k/steps;
        return limits.map(r=>vertex(r*Math.cos(a),r*Math.sin(a),0,color));
      });
    }
    const c=Math.cos(a0), s=Math.sin(a0);
    strip(1,k=>rib.map(([offset,tint])=>{
      const r=k ? edge : bull;
      return vertex(r*c+offset*s, r*s-offset*c, .001, tint);
    }));
  }
  for(const radius of [innerBull,bull,triple-halfBand,triple+halfBand,double-halfBand,edge]){
    const width=radius<=bull ? .63 : 1;
    const segments=radius<=bull ? 48 : radius<2 ? 100 : circle;
    strip(segments,k=>{
      const a=k*2*Math.PI/segments;
      return rib.map(([offset,tint])=>{
        const r=radius+offset*width;
        return vertex(r*Math.cos(a),r*Math.sin(a),.002,tint);
      });
    });
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(triangles);
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new T.BufferAttribute(new Float32Array(vertices.length/3*2),2));
  geo.computeVertexNormals();
  const matte=new T.MeshLambertMaterial({vertexColors:true, map:resinGrain()});
  matte.color.setScalar(1.2);
  return new T.Mesh(grainUV(geo),matte);
}

function printedNumber(number) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#f1f0ea';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.font='bold 88px system-ui';
  ctx.fillText(number,64,64);
  const map=new T.CanvasTexture(canvas);
  const ink=new T.MeshLambertMaterial({map,transparent:true,depthWrite:false,emissiveIntensity:.26});
  ink.emissive=ink.color;
  return new T.Mesh(new T.PlaneGeometry(.59,.59),ink);
}

export function createBoard() {
  const board = new T.Group();
  const leds = [], labels = [], bulls = [];
  board.add(casing(),sectors());
  function region(inner,outer,angle,width,color) {
    const geometry = new T.RingGeometry(inner,outer,width===sectorAngle ? steps : 48,1,angle,width);
    const map=resinGrain();
    const material=new T.MeshLambertMaterial({color,map,emissiveIntensity:.14});
    // 樹脂の中から透ける分も LED の色に連動させ、暗転時には一緒に消す。
    material.emissive=material.color;
    const mesh = new T.Mesh(grainUV(geometry),material);
    board.add(mesh);
    return mesh;
  }
  for (let i=0; i<numbers.length; i++) {
    const center = Math.PI/2 - i*sectorAngle;
    for (const radius of [triple,double]) {
      const mesh = region(radius-halfBand,radius+halfBand,center-sectorAngle/2,sectorAngle,i%2 ? blue : red);
      leds.push({mesh, base:mesh.material.color.clone(), index:i, radius});
    }
    const label = printedNumber(numbers[i]);
    label.position.set(3.43*Math.cos(center),3.43*Math.sin(center),.012);
    board.add(label);
    labels.push(label);
  }
  bulls.push(region(innerBull,bull,0,2*Math.PI,0xd9e2e7),region(0,innerBull,0,2*Math.PI,red));
  // 矢を追加する前に盤面だけの色を控え、停電や発光の後に正確に戻す。
  const face = board.children.map(({material}) => ({color:material.color, base:material.color.clone()}));
  return {board, lights:{leds, labels, bulls, face}};
}
