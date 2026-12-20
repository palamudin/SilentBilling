/* Silent But Billable: original procedural audio, no network/recording. */
let context, master, noise, muted=false;
export function setMuted(value){
  muted=Boolean(value);
  if(master)master.gain.setTargetAtTime(muted?0:.56,context.currentTime,.025);
}
export function unlockAudio(){
  if(!context){
    const C=globalThis.AudioContext||globalThis.webkitAudioContext;
    if(!C)return Promise.resolve(false);
    try{
      context=new C(); master=context.createGain();
      const limiter=context.createDynamicsCompressor();
      limiter.threshold.value=-16;limiter.knee.value=18;limiter.ratio.value=4;
      master.gain.value=muted?0:.56; master.connect(limiter).connect(context.destination);
      noise=context.createBuffer(1,context.sampleRate,context.sampleRate);
      const samples=noise.getChannelData(0);let x=33719;
      for(let i=0;i<samples.length;i++){x=(Math.imul(x,1664525)+1013904223)>>>0;samples[i]=x/2147483648-1;}
    }catch{context=null;return Promise.resolve(false);}
  }
  return context.resume().then(()=>true,()=>false);
}
function panner(pan){
  if(!context.createStereoPanner)return master;
  const s=context.createStereoPanner();
  s.pan.value=Math.max(-1,Math.min(1,Number(pan)||0));s.connect(master);
  setTimeout(()=>s.disconnect(),1900);
  return s;
}
function tone(out,t,d,f,end,amp,type='sine'){
  const o=context.createOscillator(),g=context.createGain();
  o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(Math.max(end,1),t+d);
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(amp,t+Math.min(.018,d*.25));
  g.gain.exponentialRampToValueAtTime(.0001,t+d);
  o.connect(g).connect(out);o.start(t);o.stop(t+d+.012);o.onended=()=>{o.disconnect();g.disconnect();};
}
function air(out,t,d,f,end,amp,q=.64){
  const n=context.createBufferSource(),filter=context.createBiquadFilter(),g=context.createGain();
  n.buffer=noise;filter.type='bandpass';filter.Q.value=q;
  filter.frequency.setValueAtTime(f,t);filter.frequency.exponentialRampToValueAtTime(end,t+d);
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(amp,t+Math.min(.022,d*.24));g.gain.exponentialRampToValueAtTime(.0001,t+d);
  n.connect(filter).connect(g).connect(out);n.start(t,0,d);n.onended=()=>{n.disconnect();filter.disconnect();g.disconnect();};
}
export function cue(name, pan=0, quiet=false){
  // Quiet continuous release owns its transient. Never start the normal one-shot.
  if(quiet&&name==='fart')return false;
  if(!context||context.state!=='running'||muted)return false;
  const output=panner(pan),t=context.currentTime+.006;
  const notes=(seq,step,d,amp)=>seq.forEach((f,i)=>tone(output,t+i*step,d,f,f,amp,'triangle'));
  switch(name){
    case 'fart': {
      // Fluttering weighted pulses: falling buzz, soft sub and breath.
      const bus=context.createGain(),low=context.createBiquadFilter();
      low.type='lowpass';low.frequency.value=590;low.Q.value=.84;bus.connect(low).connect(output);
      tone(bus,t,.34,104,44,.20,'triangle');
      for(let i=0;i<7;i++){
        const st=t+i*.037+(i%3)*.004;
        tone(bus,st,.064,160-i*13,83-i*7,.085*(1-i*.105),'sawtooth');
        air(bus,st,.056,435-i*35,160,.15*(1-i*.095),1.2);
      }
      setTimeout(()=>{bus.disconnect();low.disconnect();},620);
      break;
    }
    case 'powerup': notes([330,494,659],.075,.17,.075); break;
    case 'spray': air(output,t,.34,4700,1220,.21,1.15);air(output,t+.014,.21,1900,380,.065);break;
    case 'vent': air(output,t,.53,760,185,.13,.55);tone(output,t,.2,178,84,.065,'triangle');break;
    case 'evacuate': air(output,t,.17,700,390,.07); notes([430,533],.04,.10,.045);break;
    case 'caught': notes([238,181,113],.13,.24,.10);air(output,t,.31,320,180,.075,1.3);break;
    case 'win': notes([262,330,392,523,659],.085,.33,.068);tone(output,t+.33,.42,131,131,.042,'sine');break;
    case 'move': air(output,t,.060,290,162,.040);break;
    case 'click': tone(output,t,.052,625,395,.034,'triangle');break;
    default:return false;
  }
  return true;
}

// A continuous release is tied to actual flow, not key repeats. One voice
// per hold, with short ramps so releasing the key cannot leave a stuck buzz.
let releaseVoice=null,quietHeld=false;
function stopReleaseVoice(t,immediate=false){
  if(!releaseVoice)return;
  const {source,body,wobble,flutter,gain,out}=releaseVoice;
  releaseVoice=null;
  if(immediate){gain.gain.cancelScheduledValues(t);gain.gain.setValueAtTime(0,t);}
  else gain.gain.setTargetAtTime(.0001,t,.022);
  const end=t+(immediate ? .012 : .095);
  for(const node of [source,body,wobble,flutter])node.stop(end);
  setTimeout(()=>out.disconnect(),130);
}
function quietTsst(pan,t){
  // Two low-level filtered air bands, one crisp onset and one softer tail.
  // No oscillator, bass layer, loop, spray cue, or normal release cue.
  const out=panner(pan);
  air(out,t,.054,5200,2850,.052,.83);
  air(out,t+.012,.091,3530,1830,.024,1.2);
}
export function setReleaseTone(active,pan=0,pressure=100,quiet=false){
  const t=context?.currentTime??0;
  if(!active||muted||context?.state!=='running'){
    quietHeld=false;
    stopReleaseVoice(t,quiet);
    return;
  }
  if(quiet){
    stopReleaseVoice(t,true);
    if(!quietHeld){
      quietHeld=true;
      quietTsst(pan,t+.006);
    }
    return;
  }
  quietHeld=false;
  const strength=Math.max(0,Math.min(1,pressure/100));
  if(!releaseVoice){
    const out=context.createStereoPanner?.()||context.createGain();out.connect(master);
    const gain=context.createGain(),body=context.createOscillator(),source=context.createBufferSource();
    const low=context.createBiquadFilter(),noiseGain=context.createGain(),amp=context.createGain();
    const wobble=context.createOscillator(),flutter=context.createOscillator(),flutterGain=context.createGain();
    body.type='sawtooth';wobble.type='sine';flutter.type='triangle';wobble.frequency.value=8.2;flutter.frequency.value=15.5;
    const bend=context.createGain();bend.gain.value=14;wobble.connect(bend).connect(body.frequency);
    amp.gain.value=.56;flutterGain.gain.value=.39;flutter.connect(flutterGain).connect(amp.gain);
    low.type='lowpass';low.frequency.value=445;low.Q.value=1.2;body.connect(low).connect(amp).connect(gain);
    source.buffer=noise;source.loop=true;noiseGain.gain.value=.10;source.connect(noiseGain).connect(low);
    gain.gain.value=.0001;gain.connect(out);releaseVoice={source,body,wobble,flutter,gain,out,low};
    for(const node of [source,body,wobble,flutter])node.start(t);
  }
  const v=releaseVoice;
  v.body.frequency.setTargetAtTime(42+43*strength,t,.035);
  v.low.frequency.setTargetAtTime(240+370*strength,t,.045);
  v.gain.gain.setTargetAtTime(.030+.125*strength,t,.03);
  if(v.out.pan)v.out.pan.setTargetAtTime(Math.max(-.8,Math.min(.8,pan)),t,.05);
}
