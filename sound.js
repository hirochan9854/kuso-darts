function limiter(ac, destination = ac.destination) {
  const node = ac.createDynamicsCompressor();
  node.threshold.value = -9;
  node.knee.value = 5;
  node.ratio.value = 14;
  node.attack.value = .002;
  node.release.value = .17;
  node.connect(destination);
  return node;
}

function sample(ac, destination, seconds, waveform, delay = 0, filter) {
  const buffer = ac.createBuffer(1, Math.ceil(seconds * ac.sampleRate), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = waveform(i / ac.sampleRate, i / data.length);
  const source = ac.createBufferSource();
  source.buffer = buffer;
  if (filter) {
    const eq = ac.createBiquadFilter();
    eq.type = filter.type;
    eq.frequency.value = filter.frequency;
    source.connect(eq).connect(destination);
    source.onended = () => { source.disconnect(); eq.disconnect(); };
  } else {
    source.connect(destination);
    source.onended = () => source.disconnect();
  }
  source.start(ac.currentTime + delay);
  return source;
}

function noise(ac, output, seconds, volume, frequency, delay = 0, type = 'lowpass') {
  return sample(ac, output, seconds, (_, u) =>
    volume * (Math.random() * 2 - 1) * Math.exp(-5 * u), delay, {type, frequency});
}

function impactBody(t, u, inner) {
  const floor = inner ? 37 : 45;
  // 周波数を指数的に落としたときの位相を積分し、打撃から余韻までなめらかにつなぐ。
  const phase = 2 * Math.PI * (floor * t + (110 - floor) * .038 * (1 - Math.exp(-t / .038)));
  const body = .46 * Math.sin(phase) + .16 * Math.sin(3 * phase) + .065 * Math.sin(4 * phase);
  const sub = inner ? .28 * Math.sin(phase * 1.145) + .20 * Math.sin(phase * 1.35) : 0;
  const impact = inner ? Math.tanh(1.65 * (body + sub)) * .92 : body;
  return impact * Math.min(1, t / .004, (1 - u) * 25) * Math.exp(-4.3 * u);
}

function thud(ac, output, inner, delay = 0, volume = 1) {
  const length = inner ? 2.05 : 1.35;
  noise(ac, output, .19, .78 * volume, inner ? 540 : 760, delay);
  noise(ac, output, length - .025, .23 * volume, 185, delay + .025);
  return sample(ac, output, length, (t, u) => volume * impactBody(t, u, inner), delay);
}

export const innerBurst = .095;
const bullSounds = new WeakMap();
function bullSound(ac, inner) {
  const length = inner ? 2.05 : 1.35;
  const buffer = ac.createBuffer(1, Math.ceil(length * ac.sampleRate), ac.sampleRate);
  const data = buffer.getChannelData(0);
  const delay = inner ? innerBurst - .010 : 0;
  const sweepTime = inner ? .15 : .27;
  const tau = 2 * Math.PI;
  let rumble = 0;
  let seed = inner ? 3187 : 7813;
  for (let i = 0; i < data.length; i++) {
    const t = i / ac.sampleRate;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const r = seed / 2147483648 - 1;
    const strike = t < .011 ? (.22 * r + .16 * Math.sin(tau * 3400 * t)) * (1 - t / .011) ** 3 : 0;
    const progress = Math.min(1, t / sweepTime);
    const phase = tau * (240 * t + (inner ? 1440 : 2020) * sweepTime / 5 * (1 - Math.exp(-5 * progress)));
    const sweep = (inner ? .15 : .37 + .22 * Math.exp(-t * 55)) * (1 - progress) ** 1.55 * Math.min(1, t * 500)
      * (Math.sin(phase) + .22 * Math.sin(1.47 * phase));
    const age = t - delay;
    const body = age > 0 ? impactBody(age, age / (length - delay), inner) * (inner ? .98 : .81) : 0;
    rumble += (r - rumble) * (1 - Math.exp(-tau * 195 / ac.sampleRate));
    const tail = (.34 * rumble + (inner ? .026 : .044) * Math.sin(tau * 1740 * t) * Math.sin(tau * 29 * t))
      * Math.min(1, t / .06) * (1 - t / length) ** 3.8;
    data[i] = strike + sweep + body + tail;
  }
  return buffer;
}

export function prepareBulls(ac) {
  if (!bullSounds.has(ac)) {
    // 連続して鳴ったときも全てのブル音の合計に上限をかける。
    const guard = ac.createWaveShaper();
    guard.curve = Float32Array.from({length:4097}, (_, i) => {
      const x = i / 2048 - 1;
      return Math.abs(x) <= .60 ? x : Math.sign(x) * (.60 + .29 * Math.tanh((Math.abs(x) - .60) / .29));
    });
    guard.connect(ac.destination);
    bullSounds.set(ac, {output:limiter(ac,guard), active:new Set(), 'D-BULL':bullSound(ac, true), 'S-BULL':bullSound(ac, false)});
  }
}

let metrics;
export async function loadBullSamples(choice) {
  if (!/^(?:chord|zap|blast|power|brass|bass|buzz|bell|wobble|2|[abc]-(?:long|hall))$/.test(choice)) return {};
  const decoder = new OfflineAudioContext(2, 1, 48000);
  const get = async name => {
    const response = await fetch(new URL('./sounds/' + name, import.meta.url), {credentials:'omit', mode:'same-origin'});
    if (!response.ok) throw Error(name);
    return response;
  };
  metrics ??= get('metrics.json').then(r=>r.json());
  const report = await metrics;
  const files = await Promise.all(['S-BULL', 'D-BULL'].map(async label => {
    const name = (label === 'D-BULL' ? 'dbull-' : 'sbull-') + choice;
    const wav = await get(name + '.wav');
    const buffer = await decoder.decodeAudioData(await wav.arrayBuffer());
    return [label, {buffer, peakAt:report[name].peakAt}];
  }));
  return Object.fromEntries(files);
}

const clipOutputs = new WeakMap();
function clipOutput(ac) {
  if (!clipOutputs.has(ac)) {
    const guard = ac.createWaveShaper();
    guard.curve = Float32Array.from({length:4097}, (_,i) => {
      const x = i/2048-1;
      return Math.abs(x)<=.78 ? x : Math.sign(x)*(.78+.19*Math.tanh((Math.abs(x)-.78)/.19));
    });
    guard.connect(ac.destination);
    clipOutputs.set(ac,guard);
  }
  return clipOutputs.get(ac);
}

function playBuffer(ac, buffer, when, output, active) {
  const source = ac.createBufferSource(), gain = ac.createGain();
  source.buffer = buffer;
  source.connect(gain).connect(output);
  function stop(fade = 0) {
    const now = ac.currentTime;
    if (fade) {
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + fade);
    }
    source.stop(now + fade);
  }
  active?.add(stop);
  source.onended = () => { source.disconnect(); gain.disconnect(); active?.delete(stop); };
  source.start(when);
  return stop;
}

export function playClip(ac, buffer, when = ac.currentTime) {
  return playBuffer(ac,buffer,when,clipOutput(ac));
}

export function fadeBulls(ac) {
  for (const fade of bullSounds.get(ac)?.active ?? []) fade(.4);
}

export function playHit(ac, hit, when = ac?.currentTime, clip) {
  if (!ac) return;
  if (hit.tier === 'bull') {
    prepareBulls(ac);
    const sounds = bullSounds.get(ac);
    return playBuffer(ac,clip?.buffer ?? sounds[hit.label],when,clip ? clipOutput(ac) : sounds.output,sounds.active);
  }
  const bursts = {single:1, out:1, double:2, triple:3}[hit.tier];
  for (let i = 0; i < bursts; i++) {
    noise(ac, ac.destination, .07 + i * .07, .45, i % 2 ? 520 : 1900 + i * 550,
      i * .082, i % 2 ? 'lowpass' : 'bandpass');
  }
}

export function playAward(ac, award) {
  if (!ac) return;
  const output = limiter(ac);
  const sources = [];
  const burst = (...args) => sources.push(noise(ac, output, ...args));
  const slam = (...args) => sources.push(thud(ac, output, ...args));
  switch (award) {
    case 'LOW TON':
      burst(.10, .34, 2200, .54);
      slam(false, .55, .74);
      burst(.18, .38, 660, .70);
      break;
    case 'HIGH TON':
      burst(.92, .68, 920, .04);
      slam(true, .94);
      for (let i = 0; i < 14; i++) burst(.16, .28, 750 + i * 130, .97 + .055 * i);
      break;
    case 'TON 80':
      for (let i = 0; i < 80; i++) burst(.24, .48, i % 4 ? 320 : 1550, .51 + i * .022);
      slam(false, .53, .46);
      slam(true, 1.95, .65);
      break;
    case 'HAT TRICK':
      for (let i = 0; i < 3; i++) {
        burst(.40, .44, 1500, .36 + i * .22, 'bandpass');
        burst(.14, .78, 470, .50 + i * .22);
        burst(.88, .13, 5400, .58 + i * .22, 'highpass');
      }
      break;
    case 'THREE IN A BED':
      for (let i = 0; i < 3; i++) {
        const start = .16 + .83 * i;
        burst(.42, .27, 1800, start);
        sample(ac, output, .60, (t, u) => {
          const breath = Math.sin(Math.PI * u) ** 2;
          return breath * Math.tanh(Math.sin(2 * Math.PI * t * (62 + 25 * u)) * 2)
            * (.10 + .06 * Math.sin(95 * t));
        }, start + .08);
      }
      break;
    case 'THREE IN THE BLACK':
      burst(.08, .58, 2900, .18);
      burst(.15, .62, 540, .22);
      slam(true, .24, .50);
      burst(1.85, .10, 425, .37);
      break;
  }
  return () => {
    output.disconnect();
    for (const source of sources) source.stop();
  };
}
