import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

type Data = Record<string, unknown>;
const text = (v: unknown, fallback = ''): string => typeof v === 'string' || typeof v === 'number' ? String(v) : fallback;
const list = <T,>(v: unknown): T[] => Array.isArray(v) ? v as T[] : [];
const green = '#2E8B14';
const mint = '#F4FAF2';
const dark = '#111827';
const bounce = (frame: number, fps: number, delay = 0) => spring({ frame: Math.max(0, frame - delay), fps, config: { damping: 13, stiffness: 115, mass: .72 } });
const baseText: React.CSSProperties = { fontFamily: '"Hind Siliguri", "Noto Sans Bengali", sans-serif' };

const Icon: React.FC<{kind:string;x:number;y:number;scale?:number}> = ({kind,x,y,scale=1}) => {
 const paths:Record<string,React.ReactNode> = {
  check:<path d="M-15 0 L-4 12 L18 -14" fill="none" stroke="white" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round"/>,
  star:<path d="M0 -22 L7 -7 L23 -5 L11 6 L14 22 L0 14 L-14 22 L-11 6 L-23 -5 L-7 -7Z" fill="#F6C94A"/>,
  lock:<><rect x="-16" y="-3" width="32" height="27" rx="6" fill={green}/><path d="M-10 -3V-12a10 10 0 0 1 20 0v9" fill="none" stroke={green} strokeWidth="7"/><circle cy="9" r="3" fill="white"/></>,
  trophy:<><path d="M-16 -19H16V-4Q16 12 0 14Q-16 12 -16 -4Z" fill="#F5C84C"/><path d="M-16 -13H-28V-4Q-25 7 -14 6M16 -13H28V-4Q25 7 14 6M0 14V24M-13 27H13" fill="none" stroke={green} strokeWidth="6" strokeLinecap="round"/></>,
  crown:<path d="M-25 14L-30 -15L-12 -2L0 -22L12 -2L30 -15L25 14Z" fill="#F5C84C" stroke="#D5A62A" strokeWidth="3"/>,
  thumb:<path d="M-22 2L-7 -18Q-1 -25 4 -17L1 -5H17Q25 -5 22 4L16 22H-22Z" fill={green}/>,
  bolt:<path d="M4 -24L-15 4H-2L-5 25L16 -5H3Z" fill="#F5C84C"/>,
  plus:<path d="M0 -15V15M-15 0H15" stroke={green} strokeWidth="6" strokeLinecap="round"/>,
  home:<path d="M-23 0L0 -20L23 0V22H-23Z" fill={green}/>,
  people:<><circle cx="-10" cy="-9" r="9" fill={green}/><circle cx="12" cy="-7" r="8" fill="#52B728"/><path d="M-27 20Q-25 1 -10 1Q6 1 8 20M2 20Q5 5 17 5Q29 5 30 20" fill="none" stroke={green} strokeWidth="7" strokeLinecap="round"/></>,
  arrow:<path d="M-20 0H18M5 -14L20 0L5 14" stroke={green} strokeWidth="7" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
 };
 return <g transform={'translate('+x+' '+y+') scale('+scale+')'}>{paths[kind]||paths.plus}</g>;
};

export const MotionExplainerScene: React.FC<{templateId:string;data:Data}> = ({templateId,data}) => {
 const f=useCurrentFrame(),{fps,width,height}=useVideoConfig();
 const vertical=height>width;
 const viewBox=vertical?"0 0 1000 1778":"0 0 1600 900";
 const p=(delay=0)=>bounce(f,fps,delay);
 const title=text(data.headline,text(data.title,'মূল বিষয়টি বুঝুন'));
 const titleWords=title.split(/\s+/).filter(Boolean);
 const titleSplit=Math.max(1,Math.ceil(titleWords.length/2));
 const titleLineOne=titleWords.slice(0,titleSplit).join(' ');
 const titleLineTwo=titleWords.slice(titleSplit).join(' ');
 const kicker=text(data.kicker,'সহজ ব্যাখ্যা');
 const sub=text(data.sub,text(data.subtitle,''));
 const labels=list<string>(data.labels);
 const items=list<string>(data.items);
 const bars=list<{label?:string;value?:number}>(data.bars);
 const stars=list<{name?:string;label?:string}>(data.reviews);
 const rawPct=data.percent??data.value;
 const hasPct=rawPct!==undefined&&rawPct!==null&&Number.isFinite(Number(rawPct));
 const pct=hasPct?Math.max(0,Math.min(100,Number(rawPct))):0;
 const module=templateId.replace(/^explainer-/,'');
 const count=module==='checklist'?Math.max(3,Math.min(5,items.length||4)):4;
 const rise=(delay:number)=>interpolate(p(delay),[0,1],[120,0]);
 const dots=Array.from({length:42},(_,i)=>vertical?({x:35+(i%7)*155,y:365+Math.floor(i/7)*90}):({x:55+(i%10)*165,y:330+Math.floor(i/10)*105}));
 const commonSvg=<svg viewBox={viewBox} preserveAspectRatio="xMidYMid meet" style={{position:'absolute',inset:0,width:'100%',height:'100%'}}>
  <defs><filter id="softShadow"><feGaussianBlur stdDeviation="14"/></filter><linearGradient id="wave" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#2E8B14"/><stop offset="1" stopColor="#52B728"/></linearGradient></defs>
  {dots.map((d,i)=><g key={i} opacity=".22"><circle cx={d.x} cy={d.y} r="2.5" fill="#82B978"/><path d={'M'+(d.x+14)+' '+(d.y-5)+'v10m-5 -5h10'} stroke="#82B978" strokeWidth="2"/></g>)}
  <path d={vertical?"M0 1530 Q250 1450 500 1540 T1000 1510 V1778 H0Z":"M0 790 Q400 730 800 790 T1600 770 V900 H0Z"} fill="url(#wave)" opacity=".96"/>
  <path d={vertical?"M0 1565 Q250 1495 500 1575 T1000 1545":"M0 820 Q400 760 800 820 T1600 800"} fill="none" stroke="#8FD16E" strokeWidth="5" opacity=".7"/>
  <text x={vertical?64:118} y={vertical?78:72} fill={dark} fontSize={vertical?25:30} fontWeight="800" letterSpacing="4">{kicker.toUpperCase()}</text>
  <text x={vertical?64:118} y={vertical?155:150} fill={green} fontSize={vertical?58:76} fontWeight="900" opacity={p(0)} transform={`translate(0 ${38*(1-p(0))})`}>{titleLineOne}</text>
  <text x={vertical?64:118} y={vertical?226:235} fill={green} fontSize={vertical?58:76} fontWeight="900" opacity={p(7)} transform={`translate(0 ${38*(1-p(7))})`}>{titleLineTwo}</text>
  {sub&&<text x={vertical?66:120} y={vertical?282:285} fill="#526052" fontSize={vertical?23:28} fontWeight="600">{sub.slice(0,vertical?48:72)}</text>}
  <rect x={vertical?64:118} y={vertical?310:315} width="108" height="8" rx="4" fill="#52B728"/>
 </svg>;
 let visual:React.ReactNode;
 switch(module){
  case 'checklist':
   visual=<><rect x="205" y="330" width="590" height="445" rx="38" fill="#183A18" opacity=".12" transform="translate(0 18)"/><rect x="205" y="315" width="590" height="445" rx="38" fill="white" stroke="#DCEBD7" strokeWidth="4"/><rect x="400" y="285" width="200" height="62" rx="18" fill={green}/>{Array.from({length:count},(_,i)=><g key={i} transform={'translate(0 '+rise(9+i*7)+')'}><circle cx="300" cy={410+i*78} r="25" fill={green}/><Icon kind="check" x={300} y={410+i*78} scale={.62}/><text x="350" y={418+i*78} fill={dark} fontSize="24" fontWeight="800">{text(items[i],labels[i]||"তথ্য")}</text><rect x="350" y={432+i*78} width="160" height="8" rx="4" fill="#EEF3EC"/></g>)}<Icon kind="arrow" x={730+Math.sin(f/fps*2)*8} y={700} scale={1.3}/></>;
   break;
  case 'comparison-bars':
   visual=<>{[0,1,2].map((i)=>{const raw=Number(bars[i]?.value);const hasValue=bars[i]?.value!==undefined&&Number.isFinite(raw);const v=hasValue?Math.max(8,Math.min(100,raw)):50;const h=v*3.3*p(5+i*7);return <g key={i} transform={'translate('+(270+i*230)+' 0)'}><rect x="0" y={735-h} width="126" height={h} rx="24" fill={i===1?'#52B728':'#A8D99A'}/><text x="63" y={710-h} textAnchor="middle" fill={dark} fontSize="30" fontWeight="900">{hasValue?v+"%":""}</text><text x="63" y="780" textAnchor="middle" fill={dark} fontSize="23" fontWeight="800">{text(bars[i]?.label,labels[i]||['A','B','C'][i]).slice(0,12)}</text></g>})}<g transform={'translate(500 '+(370-rise(12))+')'}><circle r="42" fill="#F6C94A"/><Icon kind="crown" x={0} y={0} scale={.9}/><circle cx="72" cy="44" r="24" fill={green} stroke="white" strokeWidth="5"/><Icon kind="check" x={72} y={44} scale={.55}/></g></>;
   break;
  case 'hub-spoke':
   visual=<><g stroke="#7EBE6B" strokeWidth="7" strokeDasharray="12 14" strokeDashoffset={interpolate(f,[0,fps*.9],[90,0],{extrapolateRight:"clamp"})} fill="none">{[0,1,2,3,4].map((_,i)=><path key={i} d={'M500 560 Q'+(500+Math.cos(i*Math.PI*2/5)*170)+' 380 '+(500+Math.cos(i*Math.PI*2/5)*310)+' '+(520+Math.sin(i*Math.PI*2/5)*180)}/>)}</g><circle cx="500" cy="560" r="112" fill={green}/><Icon kind="bolt" x={500} y={560} scale={2.3}/>{Array.from({length:5},(_,i)=>{const a=i*Math.PI*2/5-Math.PI/2,x=500+Math.cos(a)*310,y=540+Math.sin(a)*185;return <g key={i} transform={'translate('+x+' '+(y+rise(8+i*5))+')'}><circle r="62" fill="white" stroke="#DCEBD7" strokeWidth="5"/><Icon kind={['home','people','check','star','plus'][i]} x={0} y={0} scale={1.25}/></g>})}</>;
   break;
  case 'layers':
   visual=<>{Array.from({length:4},(_,i)=><g key={i} transform={'translate(0 '+rise(i*7)+')'}><path d={'M'+(280+i*20)+' '+(610-i*92)+' l220 -115 220 115 -220 115Z'} fill={['#BCE7AD','#8ED477','#60BD42','#2E8B14'][i]} stroke="white" strokeWidth="5"/><path d={'M'+(280+i*20)+' '+(610-i*92)+'v52l220 115v-52Z'} fill="#276E16"/><text x="500" y={610-i*92+18} textAnchor="middle" fill={i===3?'white':dark} fontSize="26" fontWeight="900">{text(labels[i],'স্তর '+(i+1))}</text><rect x="735" y={575-i*92} width="118" height="44" rx="18" fill="white" stroke="#DCEBD7" strokeWidth="3"/><circle cx="758" cy={597-i*92} r="8" fill={green}/><text x="790" y={605-i*92} fill={dark} fontSize="17" fontWeight="800">{'০'+(i+1)}</text></g>)}</>;
   break;
  case 'gauge':
   visual=<><circle cx="500" cy="565" r="210" fill="white" stroke="#DCEBD7" strokeWidth="8"/><path d="M350 650 A180 180 0 1 1 650 650" fill="none" stroke="#E5F0E1" strokeWidth="36" strokeLinecap="round"/><path d="M350 650 A180 180 0 1 1 650 650" fill="none" stroke={green} strokeWidth="36" strokeLinecap="round" strokeDasharray="565" strokeDashoffset={565*(1-interpolate(f,[0,fps*2],[0,pct/100],{extrapolateRight:'clamp'}))}/><text x="500" y="585" textAnchor="middle" fill={green} fontSize="110" fontWeight="900">{hasPct?Math.round(pct*interpolate(f,[0,fps*2],[0,1],{extrapolateRight:'clamp'}))+"%":"—"}</text><text x="500" y="640" textAnchor="middle" fill="#526052" fontSize="25" fontWeight="700">{text(data.label,'পরিমাপ')}</text></>;
   break;
  case 'reviews':
   visual=<>{[0,1,2].map((i)=><g key={i} transform={'translate(0 '+rise(7+i*10)+')'}><rect x="165" y={355+i*135} width="670" height="112" rx="26" fill="white" stroke="#DCEBD7" strokeWidth="4"/><circle cx="225" cy={410+i*135} r="28" fill="#DDF2D5"/><Icon kind="people" x={225} y={410+i*135} scale={.7}/><text x="280" y={398+i*135} fill={dark} fontSize="25" fontWeight="800">{text(stars[i]?.name,labels[i]||'ব্যবহারকারীর মতামত')}</text>{Array.from({length:5},(_,j)=><g key={j} opacity={interpolate(f,[fps*.4+j*3,fps*.8+j*3],[0,1],{extrapolateRight:'clamp'})}><Icon kind="star" x={300+j*43} y={430+i*135} scale={.62}/></g>)}<Icon kind="thumb" x={760} y={410+i*135} scale={.8}/></g>)}</>;
   break;
  case 'versus':
   visual=<><rect x="160" y="405" width="300" height="260" rx="32" fill="white" stroke="#DCEBD7" strokeWidth="5"/><rect x="540" y="405" width="300" height="260" rx="32" fill="white" stroke="#DCEBD7" strokeWidth="5"/><Icon kind="home" x={310} y={510} scale={2.1}/><Icon kind="people" x={690} y={510} scale={2.1}/><text x="310" y="610" textAnchor="middle" fill={dark} fontSize="28" fontWeight="900">{text(labels[0],'পক্ষ এক')}</text><text x="690" y="610" textAnchor="middle" fill={dark} fontSize="28" fontWeight="900">{text(labels[1],'পক্ষ দুই')}</text><circle cx="500" cy="535" r="62" fill={green} stroke="white" strokeWidth="8"/><Icon kind="lock" x={500} y={535} scale={1.1}/>{[0,1,2].map(i=><g key={i}><rect x={195+i*225} y="700" width="180" height="64" rx="32" fill="#DDF2D5"/><text x={285+i*225} y="742" textAnchor="middle" fill={green} fontSize="22" fontWeight="900">{text(labels[i+2],['তথ্য','তথ্য','তথ্য'][i])}</text></g>)}</>;
   break;
  case 'reject':
   visual=<><g transform={'translate(500 555) rotate(-7) scale('+(0.85+.15*p(3))+')'}><rect x="-280" y="-175" width="560" height="350" rx="38" fill="#17212A"/><path d="M-220 -110H220M-220 110H220" stroke="#334155" strokeWidth="3"/><text x="0" y="-15" fill="white" textAnchor="middle" fontSize="54" fontWeight="900">{text(data.claim,'দাবিটি যাচাই')}</text><text x="0" y="55" fill="#FCA5A5" textAnchor="middle" fontSize="28" fontWeight="800">{text(data.reason,'প্রমাণ খুঁজুন')}</text></g><g transform={'translate(735 365) scale('+p(8)+')'}><circle r="88" fill="#DC2626" stroke="white" strokeWidth="10"/><path d="M-35 -35L35 35M35 -35L-35 35" stroke="white" strokeWidth="19" strokeLinecap="round"/></g></>;
   break;
  case 'trophy':
   visual=<><circle cx="500" cy="555" r={190+Math.sin(f/fps*2)*8} fill="#BCE7AD" opacity=".5"/><circle cx="500" cy="555" r="145" fill="#DDF2D5" stroke="#52B728" strokeWidth="7"/><Icon kind="crown" x={500} y={380} scale={1.5}/><Icon kind="trophy" x={500} y={550} scale={3.3}/>{Array.from({length:28},(_,i)=>{const x=(i*137)%920+40,y=((i*83+f*3)%720)+280;return <rect key={i} x={x} y={y} width="12" height="12" rx="3" fill={i%2?'#F6C94A':'#52B728'} transform={'rotate('+(i*23+f*4)+' '+x+' '+y+')'} opacity=".8"/>})}</>;
   break;
  default:
   visual=<><rect x="235" y="345" width="530" height="390" rx="48" fill="white" stroke="#DCEBD7" strokeWidth="5"/><circle cx="500" cy="540" r={130+Math.sin(f/fps*2.6)*13} fill="none" stroke="#A7D994" strokeWidth="8"/><circle cx="500" cy="540" r={170+Math.sin(f/fps*2.6+1)*12} fill="none" stroke="#A7D994" strokeWidth="6" opacity=".65"/><circle cx="500" cy="540" r={205+Math.sin(f/fps*2.6+2)*10} fill="none" stroke="#A7D994" strokeWidth="4" opacity=".4"/><circle cx="500" cy="540" r="90" fill={green}/><Icon kind="bolt" x={500} y={540} scale={2.6}/><text x="500" y="700" textAnchor="middle" fill={dark} fontSize="32" fontWeight="900">{text(data.label,'মূল ধারণা')}</text></>;
 }
 return <AbsoluteFill style={{background:mint,...baseText,overflow:'hidden'}}>
  {commonSvg}
  <svg viewBox={viewBox} preserveAspectRatio="xMidYMid meet" style={{position:'absolute',inset:0,width:'100%',height:'100%'}}><g transform={vertical?"translate(0 350)":"translate(375 20) scale(.85)"}>{visual}</g></svg>
 </AbsoluteFill>;
};

export const MOTION_EXPLAINER_TEMPLATE_IDS = ['explainer-hero','explainer-checklist','explainer-comparison-bars','explainer-hub-spoke','explainer-layers','explainer-gauge','explainer-reviews','explainer-versus','explainer-reject','explainer-trophy'];
