import {playClip} from './sound.js';

const tau=2*Math.PI;
const durations={nerves:.39, clang:.69, blackout:.31, wind:1.22, dodge:.19, tipsy:.56, tray:.26};
function thump(t) {
  if(t<0)return 0;
  const body=tau*(56*t+.83*(1-Math.exp(-43*t)));
  return (Math.sin(body)+.48*Math.sin(2*body))*Math.exp(-19*t)*Math.min(1,t*220);
}
function clank(t) {
  return .32*Math.sin(tau*892*t)*Math.exp(-5*t)
    +.24*Math.sin(tau*1421*t)*Math.exp(-7*t)
    +.13*Math.sin(tau*2405*t)*Math.exp(-12*t)
    +.08*Math.sin(tau*4670*t)*Math.exp(-44*t);
}
function voice(key,t,u,air,noise,beat) {
  switch(key) {
    case 'nerves':return .8*thump(t)+.56*thump(t-beat*.23);
    case 'clang':return clank(t)+.32*noise*Math.exp(-t*104);
    case 'tray':return .14*clank(t*1.64)+.06*noise*Math.exp(-t*65);
    case 'dodge':return .31*Math.sin(tau*t*(483+1020*u-941*u*u))*Math.sin(Math.PI*u)**2;
    case 'blackout':return .58*noise*Math.exp(-t*152)+.27*Math.sin(tau*t*(184-88*u))*Math.exp(-4*u);
    case 'wind':return air*.53*Math.sin(Math.PI*u)**2*(.76+.24*Math.sin(17*t));
    case 'tipsy':{
      const time=t% .14;
      return .28*Math.sin(tau*time*(298+47*Math.sin(13*t)+1680*time))*Math.exp(-time*32);
    }
  }
}

export function makeSounds(volume) {
  let context;
  const stops=new Map();
  function stop(){
    for(const end of stops.values())end(.016);
    stops.clear();
  }
  function play(key,level=1,beat=0) {
    if(!context)return;
    const length=Math.ceil(durations[key]*context.sampleRate);
    const buffer=context.createBuffer(1,length,context.sampleRate);
    const data=buffer.getChannelData(0);
    let air=0;
    for(let i=0;i<length;i++){
      const noise=Math.random()*2-1;
      air+=.084*(noise-air);
      const t=i/context.sampleRate, u=i/length;
      data[i]=voice(key,t,u,air,noise,beat)*volume*level*Math.min(1,t*1500,(1-u)*10);
    }
    stops.get(key)?.(.01);
    stops.set(key,playClip(context,buffer));
  }
  return {start(ac){context=ac;},play,stop};
}
