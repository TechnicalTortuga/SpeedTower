import * as THREE from 'three';

export const TITLE_CYCLE_SECONDS=48;
type RGB=readonly [number,number,number];
interface Keyframe {
  at:number;low:RGB;high:RGB;haze:number;key:number;ambient:number;ground:number;strength:number;night:number;
}
const FRAMES:readonly Keyframe[]=[
  {at:0,low:[.99,.42,.24],high:[.29,.19,.47],haze:0xc87868,key:0xffa05b,ambient:0xb8a7bb,ground:0xd3a684,strength:1.65,night:.12},
  {at:.15,low:[.91,.79,.56],high:[.23,.52,.76],haze:0xbabd9d,key:0xffe5b5,ambient:0xcce7ff,ground:0xf2e3bc,strength:3.0,night:0},
  {at:.34,low:[.73,.87,.94],high:[.10,.36,.72],haze:0x9abcc9,key:0xf8f4e0,ambient:0xd9e9ff,ground:0xe8f0d6,strength:3.35,night:0},
  {at:.49,low:[1,.32,.18],high:[.30,.13,.42],haze:0xd38478,key:0xff8a45,ambient:0x9a8cbe,ground:0xe1a078,strength:2.15,night:.06},
  {at:.61,low:[.45,.20,.47],high:[.10,.075,.29],haze:0x6e537e,key:0xe48da8,ambient:0x7580bc,ground:0x7e729e,strength:1.0,night:.55},
  {at:.78,low:[.065,.115,.29],high:[.012,.028,.125],haze:0x263e72,key:0x87b5ff,ambient:0x5476ba,ground:0x6288b9,strength:.62,night:1},
  {at:.91,low:[.32,.17,.40],high:[.048,.074,.24],haze:0x6d4f8d,key:0x92a9e7,ambient:0x8174ab,ground:0x8a79ab,strength:.81,night:.64},
  {at:1,low:[.99,.42,.24],high:[.29,.19,.47],haze:0xc87868,key:0xffa05b,ambient:0xb8a7bb,ground:0xd3a684,strength:1.65,night:.12},
];
export interface TitleCycleSample {
  low:THREE.Vector3;high:THREE.Vector3;haze:THREE.Color;key:THREE.Color;ambient:THREE.Color;
  ground:THREE.Color;strength:number;night:number;direction:THREE.Vector3;disk:THREE.Vector3;
}
function srgb(color:THREE.Color):THREE.Vector3{
  const c={r:0,g:0,b:0};color.getRGB(c,THREE.SRGBColorSpace);
  return new THREE.Vector3(c.r,c.g,c.b);
}
/** Sun/moon and scenery palette follow the same looping clock. */
export function sampleTitleCycle(seconds:number):TitleCycleSample{
  const phase=((seconds/TITLE_CYCLE_SECONDS)%1+1)%1;
  let index=0;
  for(let i=0;i<FRAMES.length-1;i++)if(phase>=FRAMES[i]!.at)index=i;
  const a=FRAMES[index]!,b=FRAMES[index+1]!;
  const t=THREE.MathUtils.smoothstep(phase,a.at,b.at);
  const rgb=(x:RGB,y:RGB)=>new THREE.Vector3(...x).lerp(new THREE.Vector3(...y),t);
  const color=(x:number,y:number)=>new THREE.Color(x).lerp(new THREE.Color(y),t);
  const key=color(a.key,b.key);
  const azimuth=.80+phase*Math.PI*2;
  const elevation=.16+.87*Math.abs(Math.sin(phase*Math.PI*2));
  const direction=new THREE.Vector3(Math.cos(azimuth),elevation,Math.sin(azimuth)).normalize();
  return {low:rgb(a.low,b.low),high:rgb(a.high,b.high),haze:color(a.haze,b.haze),key,ambient:color(a.ambient,b.ambient),
    ground:color(a.ground,b.ground),strength:THREE.MathUtils.lerp(a.strength,b.strength,t),
    night:THREE.MathUtils.lerp(a.night,b.night,t),direction,disk:srgb(key)};
}
