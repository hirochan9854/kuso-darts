import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {makeDart} from './dart.js';

export const awardSeconds = 3;
const tau = Math.PI * 2;
const clamp = t => Math.max(0, Math.min(1, t));
const ease = t => 1 - (1 - clamp(t)) ** 3;
const paint = (color, metalness = .15, roughness = .40) =>
  new T.MeshStandardMaterial({color, metalness, roughness});
const glow = color => new T.MeshBasicMaterial({color, toneMapped:false});

function place(parent, object, x = 0, y = 0, z = 0) {
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}
function mesh(parent, geometry, material, ...position) {
  const object = place(parent, new T.Mesh(geometry, material), ...position);
  object.castShadow = object.receiveShadow = material.isMeshStandardMaterial === true;
  return object;
}
function box(parent, dimensions, material, x, y, z, bevel = .035) {
  return mesh(parent, new RoundedBoxGeometry(...dimensions, 2, bevel), material, x, y, z);
}
function cylinder(parent, top, bottom, height, material, x, y, z) {
  return mesh(parent, new T.CylinderGeometry(top, bottom, height, 48), material, x, y, z);
}
function hoop(parent, radius, thickness, material, y) {
  const ring = mesh(parent, new T.TorusGeometry(radius, thickness, 8, 96), material, 0, y, 0);
  ring.rotation.x = Math.PI / 2;
  return ring;
}
function texture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

function makeTitle(camera, name, accent) {
  const map = texture(2048, 320, (ctx, w, h) => {
    ctx.translate(w / 2, h / 2);
    ctx.font = 'italic 1000 220px "Arial Black", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const scale = Math.min(1, 1770 / ctx.measureText(name).width);
    ctx.scale(scale, scale);
    const width = ctx.measureText(name).width;
    ctx.lineJoin = 'round';
    ctx.shadowBlur = 28;
    ctx.shadowColor = '#01040b';
    ctx.strokeStyle = '#070b19';
    ctx.lineWidth = 20;
    ctx.strokeText(name, 0, 6);
    ctx.shadowBlur = 0;
    ctx.fillStyle = accent;
    ctx.fillText(name, 0, 6);
    const ink = ctx.createLinearGradient(0, -80, 0, 96);
    ink.addColorStop(0, '#fff');
    ink.addColorStop(.65, '#fff8dc');
    ink.addColorStop(1, accent);
    ctx.fillStyle = ink;
    ctx.fillText(name, 0, -6);
    ctx.fillStyle = accent;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.translate(side * (width / 2 + 68 + i * 32), 0);
        ctx.transform(1, 0, -.26, 1, 0, 0);
        ctx.fillRect(-9, -50 + i * 9, 18, 100 - 18 * i);
        ctx.restore();
      }
    }
  });
  const title = mesh(camera, new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({
    map, transparent:true, depthTest:false, depthWrite:false, toneMapped:false
  }), 0, 0, -1);
  title.renderOrder = 20;
  return t => {
    const height = 2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) / camera.zoom;
    const reveal = ease((t - .52) / .35);
    const width = Math.min(height * 1.29, height * camera.aspect * .97);
    const size = width * (.70 + .30 * reveal);
    title.scale.set(size, size * 320 / 2048, 1);
    title.position.y = height * (.351 + (1 - reveal) * .06);
    title.material.opacity = reveal * clamp((awardSeconds - t) / .24);
  };
}

function lighting(scene, accent) {
  const key = place(scene, new T.DirectionalLight(0xffebd1, 3.2), -4, 8, 6);
  key.castShadow = true;
  Object.assign(key.shadow.camera, {left:-8, right:8, top:8, bottom:-8, near:.5, far:32});
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = .018;
  key.shadow.bias = -.00035;
  place(scene, new T.HemisphereLight(0xfff6ee, 0x6c6da0, 1.30));
  place(scene, new T.DirectionalLight(accent, 3.5), 3, 4, -4);
  return key;
}

function arena(scene, dark, accent) {
  scene.background = new T.Color(dark);
  scene.fog = new T.FogExp2(dark, .047);
  const floor = mesh(scene, new T.PlaneGeometry(100, 100), paint(0x192435, .27, .54));
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  const stripe = glow(accent);
  for (const r of [3.8, 3.91, 6.1]) hoop(scene, r, .012, stripe, .015);
  for (let i = 0; i < 38; i++) {
    const x = (i - 18.5) * .61;
    const h = 2 + 3 * Math.cos(3 * i) ** 2;
    const bar = mesh(scene, new T.BoxGeometry(.032, h, .03), stripe, x, h / 2, -6.6);
    bar.rotation.z = -x * .025;
  }
  place(scene, new T.PointLight(accent, 26, 11), 0, 2, -3);
}

function heroDart(parent, color, scale) {
  const dart = place(parent, makeDart());
  dart.scale.setScalar(scale);
  dart.traverse(part => {
    if (!part.isMesh) return;
    part.castShadow = part.receiveShadow = true;
    if (part.geometry.type === 'BoxGeometry') {
      part.material.color.set(color);
      part.material.emissive.set(color).multiplyScalar(.38);
    } else {
      part.material.metalness = .55;
      part.material.roughness = .28;
    }
  });
  return dart;
}

function makeWeight() {
  const group = new T.Group();
  const iron = paint(0x34445c, .68, .29);
  const brass = paint(0xe89e31, .48, .29);
  const black = paint(0x121c2e, .38);
  const profile = new T.Shape();
  profile.moveTo(-1.04, .19);
  profile.lineTo(1.04, .19);
  profile.lineTo(.76, 1.42);
  profile.lineTo(-.76, 1.42);
  profile.closePath();
  mesh(group, new T.ExtrudeGeometry(profile, {depth:1.18, bevelSize:.075, bevelThickness:.07,
    bevelSegments:3}), iron, 0, 0, -.59);
  box(group, [2.31, .20, 1.52], black, 0, .105, 0);
  box(group, [2.26, .065, 1.47], brass, 0, .22, 0);
  mesh(group, new T.TorusGeometry(.40, .135, 12, 36), brass, 0, 1.61, 0);
  box(group, [1.04, .14, .46], iron, 0, 1.53, 0);
  const map = texture(512, 320, (ctx, w, h) => {
    ctx.font = '1000 290px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff4d6';
    ctx.fillText('1t', w / 2, h - 56);
  });
  mesh(group, new T.PlaneGeometry(1.50, .94),
    new T.MeshBasicMaterial({map, transparent:true, toneMapped:false}), 0, .85, .668);
  for (const side of [-1, 1]) {
    for (const y of [.42, 1.24]) cylinder(group, .052, .052, .045, brass, side * (y > 1 ? .65 : .86), y, .68).rotation.x = Math.PI / 2;
  }
  return group;
}

function fracture(scene) {
  const cracks = place(scene, new T.Group());
  const lava = glow(0xff8432);
  const stone = paint(0x464759, .27);
  const rubble = [];
  for (let i = 0; i < 14; i++) {
    const branch = place(cracks, new T.Group());
    branch.rotation.y = i * tau / 14;
    let x = 0;
    for (let j = 0; j < 7; j++) {
      const dx = Math.sin(i * 17 + j * 4.7) * .37;
      const shard = mesh(branch, new T.BoxGeometry(.11 - j * .013, .018, Math.hypot(.67, dx)), lava,
        x + dx / 2, .025, .82 + j * .65);
      shard.rotation.y = Math.atan2(dx, .65);
      x += dx;
    }
    for (let j = 0; j < 4; j++) {
      const rock = mesh(branch, new T.DodecahedronGeometry(.08 + (i + j) % 4 * .041), stone);
      rubble.push({rock, speed:1.6 + Math.random() * 4, rise:2 + Math.random() * 5, side:Math.random() - .5});
    }
  }
  const flash = place(scene, new T.PointLight(0xff7832, 0, 9), 0, .9, 1.65);
  return age => {
    cracks.visible = age >= 0;
    if (age < 0) return;
    cracks.scale.setScalar(ease(age * 5));
    flash.intensity = 12 + 100 * Math.exp(-age * 4);
    for (const {rock, speed, rise, side} of rubble) {
      const t = Math.min(age, rise / 6);
      rock.position.set(side * t, .10 + Math.max(0, t * (rise - 6 * t)), 1.15 + speed * t);
      rock.rotation.set(t * speed, t * rise, t * 6);
    }
  };
}

function dropWeight(scene, camera, high) {
  const weight = place(scene, makeWeight());
  weight.scale.setScalar(1.25);
  const impact = high ? .94 : .55;
  const crack = high ? fracture(scene) : null;
  const shock = hoop(scene, 1, .015, glow(high ? 0xffb65c : 0x88fbff), .04);
  shock.material.transparent = true;
  return t => {
    const age = t - impact;
    const drop = clamp((t - .15) / (impact - .15));
    const bounce = Math.max(0, Math.sin(age * 23)) * .10 * Math.exp(-Math.max(0, age) * 9);
    weight.position.y = age < 0 ? (high ? 14 : .36) * (1 - drop ** 2) : bounce;
    shock.visible = age >= 0 && age < .72;
    shock.scale.setScalar(1.3 + ease(age / .72) * (high ? 6 : 1.0));
    shock.material.opacity = 1 - clamp(age / .72);
    crack?.(age);
    const shake = age > 0 ? Math.exp(-age * 5) * Math.sin(age * 58) * (high ? .35 : .05) : 0;
    const track = high ? weight.position.y * .93 : 0;
    camera.position.set(3.7 - t * 1.15, 2.65 + track + t * .46 + shake, (high ? 8.35 : 7.25) - .43 * t);
    camera.lookAt(0, 1.72 + track + shake, 0);
  };
}

function weightRain(scene, camera) {
  const model = makeWeight();
  const parts = model.children.map(part => {
    part.updateMatrix();
    const batch = place(scene, new T.InstancedMesh(part.geometry, part.material, 80));
    batch.frustumCulled = false;
    batch.castShadow = part.castShadow;
    batch.receiveShadow = true;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    return {batch, local:part.matrix};
  });
  const dummy = new T.Object3D(), matrix = new T.Matrix4();
  dummy.scale.setScalar(.44);
  return t => {
    for (let i = 0; i < 80; i++) {
      const age = t - .51 - i * .022;
      const fall = clamp(1 + age / .57);
      const y = age < 0 ? 10 * (1 - fall * fall) : .12 * Math.abs(Math.sin(age * 25)) * Math.exp(-age * 7);
      dummy.position.set(((i * 7) % 10 - 4.5) * 1.15, y, (Math.floor(i / 10) - 3.5) * .91);
      dummy.rotation.y = .09 * Math.sin(i * 4) + (1 - fall) * Math.sin(i) * 1.8;
      dummy.updateMatrix();
      for (const {batch, local} of parts) batch.setMatrixAt(i, matrix.multiplyMatrices(dummy.matrix, local));
    }
    for (const {batch} of parts) batch.instanceMatrix.needsUpdate = true;
    camera.position.set(-4.7 + 2.2 * t, 3.1 + 2.2 * t, 11.3 - .30 * t);
    camera.lookAt(0, 2.1 - .4 * t, 0);
  };
}

function magic(scene, camera) {
  const silk = paint(0x15142b, .38, .28);
  const gold = paint(0xffc246, .5, .24);
  const dots = new T.OctahedronGeometry(.055);
  const starlight = glow(0xffed94);
  const acts = [0xef2455, 0x209aff, 0xdf42e9].map((color, i) => {
    const group = place(scene, new T.Group(), (i - 1) * 2.65, 0, i === 1 ? .6 : -.4);
    cylinder(group, .73, .88, 1.35, silk, 0, .7, 0);
    cylinder(group, .775, .80, .29, paint(color), 0, 1.14, 0);
    cylinder(group, 1.10, 1.10, .11, silk, 0, 1.41, 0);
    cylinder(group, .70, .70, .016, glow(0x05030d), 0, 1.48, 0);
    for (const [r, y] of [[.8, .99], [.77, 1.29], [1.10, 1.43], [.87, .06]]) hoop(group, r, .023, gold, y);
    const light = place(group, new T.PointLight(color, 0, 5), 0, 1.78, 0);
    const dart = heroDart(group, color, .89);
    const stars = Array.from({length:55}, (_, j) => ({
      star:mesh(group, dots, starlight), angle:j * 2.4, life:.8 + Math.random() * .9,
      r:.24 + Math.random() * .76, height:1 + Math.random() * 2.7
    }));
    return t => {
      const age = t - .43 - i * .22;
      const lift = ease(age * 1.6);
      dart.visible = age >= 0;
      dart.position.set((i - 1) * lift * .5, 1.48 + lift * (2.85 + .12 * Math.sin(5 * age)), 0);
      dart.scale.setScalar(.89 * lift);
      dart.rotation.set(Math.PI / 2, 0, 0);
      dart.rotateOnWorldAxis(new T.Vector3(0, 0, 1), (1 - i) * .22 * lift);
      dart.rotateZ(lift * tau + t * 1.25);
      light.intensity = age < 0 ? 0 : 7 + 23 * Math.exp(-age * 3);
      for (const {star, angle, life, r, height} of stars) {
        const p = clamp(age / life);
        star.position.set(Math.cos(angle + 3 * p) * r * p, 1.48 + height * p, Math.sin(angle + 3 * p) * r * p);
        star.scale.setScalar(Math.sin(p * Math.PI) * (1 + .6 * Math.sin(22 * p + angle)));
        star.rotation.y = t * 6;
      }
    };
  });
  return t => {
    for (const act of acts) act(t);
    camera.position.set(2.9 - 1.7 * t, 4.65 - .3 * t, 9.65 - .44 * t);
    camera.lookAt(0, 2.53, 0);
  };
}

function bedroom(scene, camera) {
  scene.background = new T.Color(0x282748);
  scene.fog = new T.FogExp2(0x282748, .043);
  const wood = paint(0x883f2d), gold = paint(0xfbb057, .48);
  const linen = paint(0xf8edce, 0, .8), blue = paint(0x4869b9, 0, .8);
  const floor = mesh(scene, new T.PlaneGeometry(80, 80), paint(0x252c50));
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  const rug = cylinder(scene, 3.85, 3.85, .04, paint(0x673863), 0, .028, 0);
  rug.scale.z = .83;
  for (const radius of [3.69, 3.52]) hoop(scene, radius, .018, gold, .056).scale.z = .83;
  box(scene, [4.58, .34, 4.14], wood, 0, .44, 0, .10);
  box(scene, [4.42, .41, 4.0], linen, 0, .77, 0, .16);
  box(scene, [4.61, 1.78, .24], wood, 0, 1.14, -2.02, .12);
  box(scene, [4.30, 1.00, .25], paint(0x394572), 0, 1.38, -1.94, .16);
  const button = new T.SphereGeometry(.045, 12, 8);
  for (let i = 0; i < 9; i++) mesh(scene, button, gold, (i - 4) * .46, 1.55 + (i % 2) * .14, -1.81);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const h = end < 0 ? 2.1 : .88;
      cylinder(scene, .095, .12, h, wood, side * 2.22, h / 2, end * 2);
      mesh(scene, new T.SphereGeometry(.145, 16, 12), gold, side * 2.22, h, end * 2);
    }
    const table = place(scene, new T.Group(), side * 3.01, 0, -1.34);
    cylinder(table, .16, .32, .71, wood, 0, .41, 0);
    cylinder(table, .54, .54, .13, wood, 0, .79, 0);
    cylinder(table, .25, .26, .06, gold, 0, .90, 0);
    cylinder(table, .046, .046, .58, gold, 0, 1.16, 0);
    cylinder(table, .23, .41, .44, glow(0xffdc8e), 0, 1.55, 0);
    hoop(table, .41, .02, gold, 1.33);
    place(table, new T.PointLight(0xffae47, 5, 4), 0, 1.36, .24);
  }
  const quilt = place(scene, new T.Group(), 0, 1.08, 1.22);
  box(quilt, [4.50, .36, 1.75], blue, 0, 0, 0, .17);
  box(quilt, [4.52, .43, .33], linen, 0, .012, -.73, .14);
  const thread = paint(0x809cdc);
  for (let i = -5; i <= 5; i++) box(quilt, [.019, .016, 1.37], thread, i * .39, .18, .05);
  for (let i = 0; i < 4; i++) box(quilt, [4.22, .016, .018], thread, 0, .18, -.48 + .39 * i);
  const sleepers = [0xff344f, 0x159bde, 0xf48c1d].map((color, i) => {
    const x = (i - 1) * 1.38;
    const pillow = box(scene, [1.31, .30, .98], linen, x, 1.06, -1.22, .15);
    pillow.rotation.x = .18;
    const dart = heroDart(scene, color, 1.07);
    dart.position.set(x, 1.02, 1.25);
    dart.rotation.set(.16, Math.PI, .74);
    return dart;
  });
  return t => {
    for (const [i, dart] of sleepers.entries()) {
      dart.rotation.x = .16 + .018 * Math.sin(7.6 * t - i * 1.8);
      dart.rotation.z = .67 + .14 * Math.sin(5 * t - i);
    }
    quilt.position.y = 1.10 + .032 * Math.sin(7.6 * t);
    camera.position.set(2.05 - t * 1.06, 6.74 - .2 * t, 5.64 - .27 * t);
    camera.lookAt(0, 1, -.52);
  };
}

function blackout(scene, camera, key) {
  scene.background = new T.Color(0x000003);
  const lamps = scene.children.filter(child => child.isLight);
  const haze = texture(256, 256, ctx => {
    const fog = ctx.createRadialGradient(128,128,0,128,128,128);
    fog.addColorStop(0, '#fff');
    fog.addColorStop(.34, 'rgba(150,196,255,.4)');
    fog.addColorStop(1, 'rgba(130,166,255,0)');
    ctx.fillStyle = fog;
    ctx.fillRect(0,0,256,256);
  });
  const darts = [0x516eff, 0x63e7ff, 0xab6fff].map((color, i) => {
    const group = place(scene, new T.Group(), (i - 1) * 2.1, 0, i === 1 ? .72 : 0);
    const dart = heroDart(group, color, 1.26);
    dart.rotation.x = -Math.PI / 2;
    dart.position.y = -1.53;
    const halo = place(group, new T.Sprite(new T.SpriteMaterial({
      map:haze, color, blending:T.AdditiveBlending, depthWrite:false, opacity:.44
    })), 0, .43, -.28);
    halo.scale.set(2.65, 4.8, 1);
    place(group, new T.PointLight(color, 6, 4), -.58, -.14, .50);
    return {group, dart, halo};
  });
  return t => {
    for (const lamp of lamps) lamp.intensity = t < .22 ? (lamp === key ? 4 : 1) : 0;
    for (const [i, {group, dart, halo}] of darts.entries()) {
      group.visible = t < .22 || t > .36;
      group.position.y = .17 * Math.sin(2.6 * t + i) + (i === 1 ? .12 : -.14);
      group.rotation.z = (1 - i) * .26 + .09 * Math.sin(t + i);
      dart.rotation.z = i + t * 1.5;
      halo.material.opacity = .46 * ease((t - .38) * 2) * (.8 + .2 * Math.sin(t * 4 + i));
    }
    camera.position.set(2.7 - 1.4 * t, .36, 9.45 - .54 * t);
    camera.lookAt(0, .42, 0);
  };
}

const themes = {
  'LOW TON': [0x052d40, '#50fcd4'],
  'HIGH TON': [0x451422, '#ff833d'],
  'TON 80': [0x311346, '#ffbf4b'],
  'HAT TRICK': [0x270e4c, '#eb79ff'],
  'THREE IN A BED': [0x282748, '#ffa974'],
  'THREE IN THE BLACK': [0x000003, '#70cbff']
};

export function makeAward(name) {
  const scene = new T.Scene();
  const camera = place(scene, new T.PerspectiveCamera(40, 1, .05, 100));
  const [dark, accent] = themes[name];
  const key = lighting(scene, accent);
  const title = makeTitle(camera, name, accent);
  let update;
  if (name === 'THREE IN A BED') update = bedroom(scene, camera);
  else if (name === 'THREE IN THE BLACK') update = blackout(scene, camera, key);
  else {
    arena(scene, dark, accent);
    if (name === 'HAT TRICK') update = magic(scene, camera);
    else if (name === 'TON 80') update = weightRain(scene, camera);
    else update = dropWeight(scene, camera, name === 'HIGH TON');
  }
  function render(renderer, aspect, t) {
    camera.aspect = aspect;
    camera.zoom = Math.min(1, aspect / 1.34);
    camera.updateProjectionMatrix();
    update(t);
    title(t);
    renderer.render(scene, camera);
  }
  function dispose() {
    const resources = new Set();
    scene.traverse(object => {
      if (object.isInstancedMesh) resources.add(object);
      if (object.geometry && !object.isSprite) resources.add(object.geometry);
      if (object.material) resources.add(object.material);
      if (object.material?.map) resources.add(object.material.map);
      if (object.shadow) resources.add(object.shadow);
    });
    for (const resource of resources) resource.dispose();
    scene.clear();
  }
  return {render, dispose};
}
