import * as THREE from 'three';
import {numbers, radii, sectorAngle} from './rules.js';

const red = 0xe1253d, blue = 0x168cff;
export function createBoard() {
  const board = new THREE.Group();
  const leds = [], labels = [], bulls = [];
  const body = new THREE.Mesh(new THREE.CylinderGeometry(3.72,3.69,.28,128),
    new THREE.MeshStandardMaterial({color:0x1c2028, roughness:.65}));
  body.rotation.x = Math.PI/2;
  body.position.z = -.15;
  board.add(body);
  function region(inner, outer, angle, width, color) {
    const geometry = new THREE.RingGeometry(inner, outer, Math.max(8, Math.ceil(width*30)), 1, angle, width);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({color}));
    board.add(mesh);
    return mesh;
  }
  const {triple, double, halfBand, bull, innerBull} = radii;
  for (let i=0; i<20; i++) {
    const center = Math.PI/2 - i*sectorAngle;
    const start = center-sectorAngle/2+.006;
    const width = sectorAngle-.012;
    const singleColor = i%2 ? 0x191e27 : 0xd6d0c2;
    const bandColor = i%2 ? blue : red;
    region(bull,triple-halfBand,start,width,singleColor);
    region(triple+halfBand,double-halfBand,start,width,singleColor);
    for (const radius of [triple,double]) {
      const mesh = region(radius-halfBand,radius+halfBand,start,width,bandColor);
      leds.push({mesh, base:mesh.material.color.clone(), index:i, radius});
    }
    const canvas = document.createElement('canvas');
    canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#edf2f4';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.font='bold 88px system-ui';
    ctx.fillText(numbers[i],64,64);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(.59,.59), new THREE.MeshBasicMaterial({
      map:new THREE.CanvasTexture(canvas), transparent:true, depthWrite:false
    }));
    label.position.set(3.43*Math.cos(center),3.43*Math.sin(center),.012);
    board.add(label);
    labels.push(label);
  }
  bulls.push(region(innerBull,bull,0,2*Math.PI,0xd9e2e7),region(0,innerBull,0,2*Math.PI,red));
  // 矢を追加する前に盤面だけの色を控え、停電や発光の後に正確に戻す。
  const face = board.children.map(({material}) => ({color:material.color, base:material.color.clone()}));
  return {board, lights:{leds, labels, bulls, face}};
}
