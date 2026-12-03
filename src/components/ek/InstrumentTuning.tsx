import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {NOTE_NAMES,TUNING_SCALES,tuningFrequencies,parseTuningIntervals,type TuningScale} from "@/lib/ek/instrument-design";
export function InstrumentTuning({family,onUse,disabled}:{family:string;onUse:(value:string)=>void;disabled:boolean}){
 const [scale,setScale]=useState<TuningScale>("pentatonic"),[root,setRoot]=useState(60),[reference,setReference]=useState(440),[custom,setCustom]=useState("0, 2, 4, 7, 9, 12"),[tone,setTone]=useState<OscillatorType>("triangle"),[notice,setNotice]=useState("");
 const context=useRef<AudioContext|null>(null),nodes=useRef<OscillatorNode[]>([]),generation=useRef(0),mounted=useRef(true);
 function stop(){generation.current++;nodes.current.forEach(n=>{try{n.stop();}catch{}});nodes.current=[];}
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;stop();void context.current?.close().catch(()=>{});context.current=null;};},[]);
 let notes:ReturnType<typeof tuningFrequencies>=[],error="";try{notes=tuningFrequencies(root,scale==="custom"?parseTuningIntervals(custom):TUNING_SCALES[scale],reference);}catch(e){error=(e as Error).message;}
 async function play(frequencies:number[]){
  stop();const token=generation.current;setNotice("");
  try{
   if(typeof AudioContext==="undefined")throw Error("Browser audio is unavailable.");
   const ctx=context.current??(context.current=new AudioContext());await ctx.resume();if(!mounted.current||generation.current!==token)return;
   const now=ctx.currentTime+0.03;
   frequencies.forEach((hz,i)=>{const start=now+i*0.36,osc=ctx.createOscillator(),gain=ctx.createGain();osc.type=tone;osc.frequency.value=hz;gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(0.055,start+0.025);gain.gain.exponentialRampToValueAtTime(0.0001,start+0.32);osc.connect(gain);gain.connect(ctx.destination);osc.start(start);osc.stop(start+0.34);nodes.current.push(osc);osc.onended=()=>{osc.disconnect();gain.disconnect();nodes.current=nodes.current.filter(n=>n!==osc);};});
  }catch(e){if(mounted.current)setNotice(e instanceof Error?e.message:"Preview unavailable.");}
 }
 const description=NOTE_NAMES[root%12]+(Math.floor(root/12)-1)+" root · "+scale+" scale · A4 = "+reference+" Hz · offsets "+notes.map(n=>n.offset).join(", ")+" semitones";
 return <details className="rounded border p-3"><summary className="font-medium cursor-pointer">Playable tuning lab · free</summary><div className="mt-3 space-y-3"><p className="text-xs text-muted-foreground">Hear original synthetic pitches, not a physical simulation of {family||"your instrument"}. Nothing is sent to a provider or charged.</p>
 <label className="block text-xs">Root note<select className="w-full min-h-11 rounded border bg-background p-2" value={root} onChange={e=>{stop();setRoot(Number(e.target.value));}}>{Array.from({length:37},(_,i)=>48+i).map(m=><option key={m} value={m}>{NOTE_NAMES[m%12]}{Math.floor(m/12)-1}</option>)}</select></label>
 <label className="block text-xs">Scale<select className="w-full min-h-11 rounded border bg-background p-2" value={scale} onChange={e=>{stop();setScale(e.target.value as TuningScale);}}>{Object.keys(TUNING_SCALES).map(s=><option key={s}>{s}</option>)}</select></label>
 {scale==="custom"&&<label className="block text-xs">Custom offsets (semitones, fractional values allowed)<Input value={custom} maxLength={160} onChange={e=>{stop();setCustom(e.target.value);}}/></label>}
 <label className="block text-xs">Reference pitch A4 · {reference} Hz<input className="block w-full" type="range" min={400} max={480} value={reference} onChange={e=>{stop();setReference(Number(e.target.value));}}/></label>
 <label className="block text-xs">Preview tone<select className="w-full min-h-11 rounded border bg-background p-2" value={tone} onChange={e=>{stop();setTone(e.target.value as OscillatorType);}}>{["sine","triangle","square","sawtooth"].map(t=><option key={t}>{t}</option>)}</select></label>
 <div className="grid grid-cols-3 sm:grid-cols-4 gap-1">{notes.map((n,i)=><Button key={i} type="button" variant="outline" className="h-auto min-h-12 flex-col gap-0 px-1" onClick={()=>play([n.hz])}><span>+{n.offset}</span><span className="text-xs text-muted-foreground">{n.hz.toFixed(1)} Hz</span></Button>)}</div>
 <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!notes.length} onClick={()=>play(notes.map(n=>n.hz))}>Play scale</Button><Button variant="ghost" onClick={stop}>Stop</Button>{!disabled&&<Button disabled={!notes.length} onClick={()=>onUse(description)}>Use tuning in design</Button>}</div>
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}{notice&&<p role="status" className="text-xs">{notice}</p>}</div></details>;
}
