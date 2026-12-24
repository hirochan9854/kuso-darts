import * as T from 'three';
import {sectorAngle} from './rules.js';

const clamp = v => Math.max(0, Math.min(1, v));
const glow = (color, strength) => new T.Color(color).multiplyScalar(strength);
const ice = glow(0x43ddff, 3.6), gold = glow(0xffac34, 3.5);
const white = new T.Color(5,5,5), scarlet = glow(0xff3364, 4), violet = glow(0x707cff, 4);
const pulse = (age, width) => Math.exp(-((age / width) ** 2));
const additive = {transparent:true, blending:T.AdditiveBlending, depthWrite:false};

function flareMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.translate(128,128);
  for (const [x,y] of [[1,1],[1,.04],[.04,.72]]) {
    ctx.save();
    ctx.scale(x,y);
    const g = ctx.createRadialGradient(0,0,0,0,0,128);
    g.addColorStop(0,'white');
    g.addColorStop(.10,'rgba(255,255,255,.77)');
    g.addColorStop(.35,'rgba(255,255,255,.17)');
    g.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-128,-128,256,256);
    ctx.restore();
  }
  return new T.CanvasTexture(canvas);
}

export function createBullEffects(scene, {face, labels, leds, bulls}) {
  const group = new T.Group();
  group.visible = false;
  scene.add(group);
  const core = new T.Sprite(new T.SpriteMaterial({...additive, map:flareMap(), depthTest:false}));
  core.renderOrder = 10;
  group.add(core);
  const arcs = labels.map((_, i) => {
    const center = Math.PI / 2 - i * sectorAngle;
    const segment = new T.Mesh(new T.RingGeometry(3.65, 3.73, 12, 1, center - .46 * sectorAngle, .92 * sectorAngle),
      new T.MeshBasicMaterial(additive));
    segment.position.z = .025;
    group.add(segment);
    return segment;
  });
  const shock = Array.from({length:3}, (_, i) => {
    const ring = new T.Mesh(new T.RingGeometry(i ? .988 : .97, 1, 160), new T.MeshBasicMaterial(additive));
    ring.position.z = .07 + i * .01;
    group.add(ring);
    return ring;
  });
  const streaks = new T.InstancedMesh(new T.PlaneGeometry(1,1), new T.MeshBasicMaterial(additive), 130);
  streaks.frustumCulled = false;
  streaks.instanceMatrix.setUsage(T.DynamicDrawUsage);
  group.add(streaks);
  const ray = new T.Object3D();
  const sparks = Array.from({length:streaks.count}, (_, i) => ({
    angle:i * 2.39996, speed:4 + Math.random() * 9, length:.35 + Math.random() * 1.5,
    width:.009 + Math.random() * .025
  }));

  function stop() {
    if (!group.visible) return;
    group.visible = false;
    for (const {color, base} of face) color.copy(base);
  }
  function draw(age, inner, tail, peakAt) {
    group.visible = true;
    const dark = age < 0;
    const tint = inner ? gold : ice;
    const peak = pulse(age - peakAt, inner ? .093 : .062);
    for (const {color, base} of face) color.copy(base).multiplyScalar(dark ? .013 : 1);
    core.material.color.copy(tint).lerp(white, dark ? 1 : peak);
    core.material.opacity = dark ? .9 : (.08 + .92 * Math.exp(-age * 3.9)) * tail;
    core.scale.setScalar(dark ? .48 : (inner ? 3.85 : 3.1) * (.43 + .57 * peak));
    for (const obj of [...arcs, ...shock, streaks]) obj.visible = !dark;
    if (dark) return;

    for (const bull of bulls) bull.material.color.lerp(tint, Math.exp(-age * 3.9) * tail);
    for (const {mesh, radius, index} of leds) {
      const hit = inner ? .025 * radius : radius * .25 / 3.43;
      const glow = pulse(age - hit, inner ? .054 : .038);
      const ripple = (.5 + .5 * Math.cos(index * sectorAngle * 3 - 6 * age + radius)) ** 4;
      mesh.material.color.lerp(tint, Math.min(1, glow + .24 * ripple * clamp((age - hit) * 4)) * tail);
    }
    const progress = clamp((age - .25) / 1.92) * 2;
    for (const [i, label] of labels.entries()) {
      const behind = (progress + 1 - i / labels.length) % 1;
      const chase = Math.exp(-10 * behind) * clamp((age - .23) * 30) * clamp((2.4 - age) * 5);
      const lit = inner ? (.48 + .52 * Math.exp(-age * 2.3)) * tail : Math.max(pulse(age - .25, .043), chase);
      label.material.color.lerp(tint, lit);
      arcs[i].material.color.copy(tint);
      arcs[i].material.opacity = lit;
      arcs[i].scale.setScalar(1 + .006 * lit);
    }
    for (const [i, ring] of shock.entries()) {
      const elapsed = age - i * (inner ? .134 : .058);
      ring.visible = elapsed >= 0 && elapsed < .82;
      const radius = inner ? .18 + 9 * (1 - Math.exp(-elapsed * 4.7)) : .12 + 13.25 * elapsed;
      ring.scale.setScalar(Math.max(.01, radius));
      ring.material.color.copy(i === 1 ? (inner ? scarlet : violet) : tint);
      ring.material.opacity = clamp(1 - elapsed / .82);
    }
    streaks.count = inner ? 130 : 68;
    streaks.material.color.copy(tint);
    streaks.material.opacity = clamp(1 - age / .78);
    streaks.visible = age < .78;
    if (!streaks.visible) return;
    for (let i = 0; i < streaks.count; i++) {
      const {angle, speed, length, width} = sparks[i];
      const size = length * (inner ? 1.3 : .65) * (.14 + .86 * clamp(age * 12));
      const r = .12 + speed * (1 - Math.exp(-age * 2.35)) + .5 * size;
      ray.position.set(r * Math.cos(angle), r * Math.sin(angle), .12 + (i % 5) * .05);
      ray.scale.set(size, width, 1);
      ray.rotation.z = angle;
      ray.updateMatrix();
      streaks.setMatrixAt(i, ray.matrix);
    }
    streaks.instanceMatrix.needsUpdate = true;
  }
  return {stop, draw};
}
