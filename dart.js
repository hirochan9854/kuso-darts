import * as THREE from "three";

export function makeDart() {
  const g=new THREE.Group();
  const metal=new THREE.MeshStandardMaterial({color:0xaeb9c7,metalness:.9,roughness:.2,emissive:0x15202d,emissiveIntensity:.4});
  const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.13,.16,.72,16),metal);
  barrel.rotation.x=Math.PI/2;
  barrel.position.z=.55;
  g.add(barrel);
  for(let i=0; i<7; i++){
    const groove=new THREE.Mesh(new THREE.TorusGeometry(.145,.018,6,16),metal);
    groove.position.z=.25+i*.1;
    g.add(groove);
  }
  const shaftMat=new THREE.MeshStandardMaterial({color:0x293548,metalness:.55,roughness:.25,emissive:0x08111c,emissiveIntensity:.4});
  const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.045,.06,1.15,10),shaftMat);
  shaft.rotation.x=Math.PI/2;
  shaft.position.z=1.42;
  g.add(shaft);
  const tip=new THREE.Mesh(new THREE.ConeGeometry(.075,.5,12),new THREE.MeshStandardMaterial({color:0xe8edf4,metalness:.95,roughness:.12}));
  tip.rotation.x=-Math.PI/2;
  tip.position.z=-.06;
  g.add(tip);
  const flightMat=new THREE.MeshStandardMaterial({color:0xe1253d,emissive:0x4a0710,emissiveIntensity:.5,metalness:.2,roughness:.3,side:THREE.DoubleSide});
  for(let i=0; i<4; i++){
    const flight=new THREE.Mesh(new THREE.BoxGeometry(.31,.045,.42),flightMat);
    const angle=i*Math.PI/2;
    flight.position.set(.155*Math.cos(angle),.155*Math.sin(angle),2.02);
    flight.rotation.z=angle;
    g.add(flight);
  }
  // 盤面に配置する座標はチップの頂点を表す。
  for (const part of g.children) part.position.z += .31;
  return g;
}
