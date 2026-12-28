import React, { useId } from 'react';
import { AbsoluteFill, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing } from 'remotion';

type Data = Record<string, unknown>;
const s = (v: unknown, d = ''): string => typeof v === 'string' || typeof v === 'number' ? String(v) : d;
const arr = <T,>(v: unknown): T[] => Array.isArray(v) ? v as T[] : [];
const imgSrc = (value: unknown): string => { const raw=s(value); if (!raw || /^(https?:|data:|blob:)/i.test(raw)) return raw; return staticFile(raw.replace(/^media\//i,'job-media/').replace(/^\/+/,'')); };
const ease = Easing.bezier(0.22, 1, 0.36, 1);
const graphemes = (value: string): string[] => Array.from(new Intl.Segmenter('bn', { granularity: 'grapheme' }).segment(value), part => part.segment);
const font: React.CSSProperties = { fontFamily: '"Hind Siliguri", "Noto Sans Bengali", sans-serif', color: '#f7f1e5', overflow: 'hidden' };
const full: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'cover' };
const reveal = (frame: number, fps: number, delay = 0) => spring({ frame: Math.max(0, frame-delay), fps, config: { damping: 20, stiffness: 90, mass: .8 } });

const Newspaper: React.FC<{data:Data}> = ({data}) => {
 const f=useCurrentFrame(), c=useVideoConfig(), p=reveal(f,c.fps,3);
 const headline=s(data.headline,s(data.title,'নথির ভেতরে লুকানো তথ্য'));
 const headlineGraphemes=graphemes(headline),visibleCount=Math.min(headlineGraphemes.length,Math.floor(Math.max(0,f-4)/(Math.max(1,c.fps*1.8/Math.max(1,headlineGraphemes.length))))),visibleHeadline=headlineGraphemes.slice(0,visibleCount).join('');
 const sweep=interpolate(f,[c.fps*.35,c.fps*2.1],[-15,112],{extrapolateLeft:'clamp',extrapolateRight:'clamp',easing:ease});
 const excerpt=s(data.highlightText,s(data.excerpt,s(data.sub,'একটি পুরোনো নথি নতুন প্রশ্নের জন্ম দেয়।')));
 return <AbsoluteFill style={{...font,background:'radial-gradient(ellipse,#34404a,#101820 72%)',justifyContent:'center',alignItems:'center',padding:'8%'}}>
  <div style={{width:'84%',minHeight:'66%',boxSizing:'border-box',padding:'6% 7%',color:'#28251f',background:'linear-gradient(135deg,#f8f0dc,#e7dcc1)',border:'1px solid #c8b994',boxShadow:'0 35px 70px #0008,inset 0 0 40px #785c3020',transform:'perspective(1200px) rotateX('+(6-p*2)+'deg) rotateY('+(-8+p*3)+'deg) scale(' +(.94+p*.06)+')',position:'relative'}}>
   <div style={{fontSize:'clamp(13px,2vw,26px)',letterSpacing:'.16em',color:'#746a56',borderBottom:'2px solid #b8aa8b',paddingBottom:'2%',marginBottom:'4%'}}>{s(data.kicker,'ARCHIVE • DOCUMENT')}</div>
   <div style={{fontSize:'clamp(30px,5vw,76px)',lineHeight:1.15,fontWeight:900,marginBottom:'4%'}}>{visibleHeadline}<span style={{display:'inline-block',width:'.08em',height:'.9em',background:f/c.fps<2?'#9b2935':'transparent',opacity:f%18<9?1:0,verticalAlign:'-.08em',marginLeft:'.06em'}}/></div>
   <div style={{position:'relative',display:'inline-block',fontSize:'clamp(17px,2.8vw,40px)',lineHeight:1.5,fontWeight:700,zIndex:1}}><span style={{position:'absolute',left:Math.min(0,sweep)+'%',top:'52%',width:Math.max(0,Math.min(112,sweep))+'%',height:'.72em',background:'rgba(250,204,21,.58)',transform:'rotate(-1deg)',zIndex:-1,borderRadius:3}}/>{excerpt}</div>
   <p style={{fontSize:'clamp(15px,2vw,28px)',lineHeight:1.55,marginTop:'4%',color:'#514b40'}}>{s(data.excerpt,s(data.sub))}</p>
   <div style={{position:'absolute',right:'6%',bottom:'4%',fontSize:'clamp(10px,1.2vw,18px)',color:'#8a806b'}}>{s(data.credit,'ARCHIVAL CLIPPING')}</div>
  </div>
 </AbsoluteFill>;
};

type Node = {label?:string;image?:string;x?:number;y?:number};
const DetectiveBoard: React.FC<{data:Data}> = ({data}) => {
 const f=useCurrentFrame(), c=useVideoConfig();
 const nodes=arr<Node>(data.nodes).slice(0,4);
 const items=nodes.length?nodes:[{label:'ঘটনাস্থল',x:18,y:22},{label:'সাক্ষ্য',x:72,y:22},{label:'নথি',x:18,y:70},{label:'সূত্র',x:72,y:70}];
 const pos=items.map((n,i)=>({x:n.x??(i%2?72:18),y:n.y??(i<2?22:70)}));
 return <AbsoluteFill style={{...font,background:'radial-gradient(ellipse at 50% 40%,#29302f,#111716 75%)'}}>
  <AbsoluteFill style={{opacity:.12,backgroundImage:'repeating-linear-gradient(0deg,transparent 0 5px,rgba(255,255,255,.12) 6px),repeating-linear-gradient(90deg,transparent 0 5px,rgba(255,255,255,.08) 6px)'}}/>
  <div style={{position:'absolute',left:'5%',top:'5%',fontSize:'clamp(16px,2vw,30px)',letterSpacing:'.18em',color:'#d7c7a7'}}>{s(data.title,'তদন্তের সূত্র')}</div>
  <svg viewBox={'0 0 '+c.width+' '+c.height} style={{position:'absolute',inset:0,width:'100%',height:'100%'}}>
   {pos.slice(1).map((p,i)=>{const a=pos[0],x1=c.width*a.x/100,y1=c.height*a.y/100,x2=c.width*p.x/100,y2=c.height*p.y/100,len=Math.hypot(x2-x1,y2-y1),off=interpolate(f,[12+i*10,42+i*10],[len,0],{extrapolateLeft:'clamp',extrapolateRight:'clamp',easing:ease});return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#E53935" strokeWidth={Math.max(3,c.width*.003)} strokeLinecap="round" strokeDasharray={len} strokeDashoffset={off}/>;})}
  </svg>
  {items.map((n,i)=>{const p=pos[i],v=reveal(f,c.fps,i*7);return <div key={i} style={{position:'absolute',left:p.x+'%',top:p.y+'%',width:'23%',height:'30%',padding:'1.1%',boxSizing:'border-box',background:'#eee6d5',color:'#29251f',boxShadow:'0 14px 28px #0009',transform:'translate(-50%,-50%) rotate('+(i%2?2:-3)+'deg) scale(' +(.82+.18*v)+')'}}>
   {n.image?<Img src={imgSrc(n.image)} style={{width:'100%',height:'72%',objectFit:'cover'}}/>:<div style={{height:'72%',background:'linear-gradient(135deg,#b9b09b,#6b675d)',display:'grid',placeItems:'center',fontSize:'clamp(22px,4vw,56px)'}}>✦</div>}
   <div style={{paddingTop:'5%',fontSize:'clamp(12px,1.8vw,25px)',fontWeight:800,textAlign:'center'}}>{s(n.label,'প্রমাণ '+(i+1))}</div><div style={{position:'absolute',width:15,height:15,borderRadius:'50%',background:'#9a2525',top:-7,left:'50%'}}/>
  </div>;})}
 </AbsoluteFill>;
};

const GlobeMap: React.FC<{data:Data}> = ({data}) => {
 const f=useCurrentFrame(),c=useVideoConfig(),p=interpolate(f,[0,c.fps*2.2],[0,1],{extrapolateRight:'clamp',easing:ease}),uid=useId().replace(/:/g,'');
 const cx=c.width/2,cy=c.height/2,r=Math.min(c.width,c.height)*.34,x1=cx-r*.58,y1=cy+r*.05,x2=cx+r*.62,y2=cy-r*.14,path='M '+x1+' '+y1+' Q '+cx+' '+(cy-r*1.18)+' '+x2+' '+y2;
 return <AbsoluteFill style={{...font,background:'radial-gradient(ellipse at center,#182b40,#07111f 72%)',alignItems:'center',justifyContent:'center'}}>
  <div style={{position:'absolute',top:'7%',fontSize:'clamp(18px,2.5vw,36px)',color:'#e7d9bb'}}>{s(data.title,'একটি বিশ্বজোড়া সংযোগ')}</div>
  <svg viewBox={'0 0 '+c.width+' '+c.height} style={{width:'100%',height:'100%'}}>
   <defs><clipPath id={uid+"clip"}><circle cx={cx} cy={cy} r={r}/></clipPath><radialGradient id={uid+"fill"}><stop offset="0" stopColor="#33495c"/><stop offset="1" stopColor="#0c1927"/></radialGradient><filter id={uid+"glow"}><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
   <circle cx={cx} cy={cy} r={r} fill={'url(#' + uid + 'fill)'} stroke="#c7b995" strokeOpacity=".55" strokeWidth="2"/>
   <g clipPath={'url(#' + uid + 'clip)'} fill="none" stroke="#c6b994" strokeOpacity=".23" strokeWidth="1.5">
    {[-.7,-.4,0,.4,.7].map(v=><ellipse key={'a'+v} cx={cx} cy={cy+v*r} rx={r*Math.sqrt(1-v*v)} ry={r*.16}/>)}{[-.7,-.35,0,.35,.7].map(v=><ellipse key={'b'+v} cx={cx+v*r} cy={cy} rx={r*.18} ry={r}/>)}
   </g>
   <g clipPath={'url(#' + uid + 'clip)'} transform={'rotate('+(Math.sin(f/c.fps/5)*5)+' '+cx+' '+cy+')'}>
    <path d={path} fill="none" stroke="#E53935" strokeWidth="10" opacity=".22" filter={'url(#' + uid + 'glow)'}/><path d={path} fill="none" stroke="#E53935" strokeWidth="4" strokeDasharray="1200" strokeDashoffset={1200*(1-p)} filter={'url(#' + uid + 'glow)'}/>
    {[{x:x1,y:y1,label:s(data.from)},{x:x2,y:y2,label:s(data.to)}].map((pin,i)=><g key={i}><circle cx={pin.x} cy={pin.y} r={13+Math.sin(f/c.fps*3)*3} fill="#fff" opacity=".18"/><circle cx={pin.x} cy={pin.y} r="7" fill={i?'#E53935':'#fff'} stroke="#fff" strokeWidth="2"/><text x={pin.x} y={pin.y-22} textAnchor="middle" fill="#fff" fontSize={Math.max(18,c.width*.018)}>{pin.label}</text></g>)}
   </g>
  </svg>
 </AbsoluteFill>;
};

const BeforeAfter: React.FC<{data:Data}> = ({data}) => {
 const f=useCurrentFrame(),c=useVideoConfig(),p=spring({frame:f,fps:c.fps,config:{damping:22,stiffness:55,mass:1.1}}),split=interpolate(p,[0,1],[8,92]);
 return <AbsoluteFill style={{...font,background:'#090d12'}}>
  {s(data.beforeImage)?<Img src={imgSrc(data.beforeImage)} style={{...full,position:'absolute',inset:0}}/>:<AbsoluteFill style={{background:'linear-gradient(135deg,#6a6252,#c2ad83)'}}/>}
  <div style={{position:'absolute',inset:0,clipPath:'inset(0 0 0 '+split+'%)'}}>{s(data.afterImage)?<Img src={imgSrc(data.afterImage)} style={full}/>:<AbsoluteFill style={{background:'linear-gradient(135deg,#314c55,#0d1b29)'}}/>}</div>
  <div style={{position:'absolute',top:'7%',left:'6%',fontSize:'clamp(18px,3vw,42px)',fontWeight:900}}>{s(data.beforeLabel,'আগে')}</div><div style={{position:'absolute',top:'7%',right:'6%',fontSize:'clamp(18px,3vw,42px)',fontWeight:900}}>{s(data.afterLabel,'পরে')}</div>
  <div style={{position:'absolute',left:split+'%',top:0,bottom:0,width:5,background:'#EAB308',boxShadow:'0 0 20px #EAB308',transform:'translateX(-50%)'}}><div style={{position:'absolute',top:'50%',left:'50%',width:54,height:54,borderRadius:'50%',background:'#EAB308',border:'4px solid #fff1b5',transform:'translate(-50%,-50%)'}}/></div>
  {data.title?<div style={{position:'absolute',bottom:'8%',left:'6%',fontSize:'clamp(24px,4vw,56px)',fontWeight:900,textShadow:'0 3px 15px #000'}}>{s(data.title)}</div>:null}
 </AbsoluteFill>;
};

const TimelineCounter: React.FC<{data:Data}> = ({data}) => {
 const f=useCurrentFrame(),c=useVideoConfig(),events=arr<{year?:string|number;label?:string}>(data.events),p=reveal(f,c.fps,4),target=Number(data.value??0),countProgress=spring({frame:f,fps:c.fps,config:{damping:24,stiffness:58,mass:1}}),count=Math.round((Number.isFinite(target)?target:0)*countProgress);
 return <AbsoluteFill style={{...font,justifyContent:'center',background:'linear-gradient(135deg,#121b27,#080d14)'}}>
  {data.value!==undefined?<div style={{position:'relative',textAlign:'center',marginBottom:'5%',transform:'scale(' +(.9+.1*p)+ ')'}}><div style={{color:'#EAB308',fontSize:'clamp(15px,2vw,28px)',letterSpacing:'.18em'}}>{s(data.label,'একটি গুরুত্বপূর্ণ পরিসংখ্যান')}</div><div style={{fontSize:'clamp(64px,14vw,190px)',fontWeight:900,lineHeight:1.05,textShadow:'0 8px 30px #000'}}>{s(data.prefix)}{count.toLocaleString('en-US')}{s(data.suffix)}</div></div>:null}
  {events.length>0?<div style={{position:'relative',display:'flex',alignItems:'flex-start',width:'88%',margin:'0 auto',transform:'translateX('+(-Math.min(8,f/c.fps*1.2))+'%)'}}><div style={{position:'absolute',top:13,left:0,right:0,height:3,background:'#58606a'}}/>
   {events.slice(0,6).map((e,i)=>{const lit=interpolate(f,[c.fps*.6+i*c.fps*.45,c.fps*1.1+i*c.fps*.45],[0,1],{extrapolateLeft:'clamp',extrapolateRight:'clamp',easing:ease});return <div key={i} style={{position:'relative',flex:1,paddingTop:38,opacity:.35+.65*lit,transform:'translateY('+(1-lit)*12+'px)'}}><div style={{position:'absolute',top:5,left:0,width:18,height:18,borderRadius:'50%',background:lit?'#EAB308':'#7b8490',boxShadow:lit?'0 0 20px #EAB308':'none'}}/><div style={{fontSize:'clamp(16px,2vw,28px)',color:'#EAB308',fontWeight:900}}>{s(e.year)}</div><div style={{fontSize:'clamp(13px,1.5vw,23px)',lineHeight:1.35,paddingRight:8}}>{s(e.label)}</div></div>;})}
  </div>:null}
 </AbsoluteFill>;
};

const ParallaxDepth: React.FC<{data:Data}> = ({data}) => {
 const f=useCurrentFrame(),c=useVideoConfig(),t=f/c.fps,bg=s(data.backgroundImage,s(data.image)),fg=s(data.foregroundImage,bg);
 const motes=Array.from({length:26},(_,i)=>({x:(i*37+13)%100,y:(i*61+17)%100,size:2+(i%3)*2,phase:i*.73}));
 return <AbsoluteFill style={{...font,background:'#080d12'}}>
  {bg?<Img src={imgSrc(bg)} style={{...full,transform:'scale(1.08) translate('+(Math.sin(t*.18)*1.5)+'%,'+(Math.cos(t*.14)*1.5)+'%)'}}/>:<AbsoluteFill style={{background:'radial-gradient(ellipse at 40% 30%,#56616a,#101820 70%)'}}/>}
  <AbsoluteFill style={{background:'linear-gradient(180deg,#0002,#0008)'}}/>{fg?<Img src={imgSrc(fg)} style={{...full,position:'absolute',inset:0,transform:'scale(1.35) translate('+(Math.sin(t*.23)*2.5)+'%,'+(Math.cos(t*.19)*2)+'%)',filter:'drop-shadow(0 15px 24px rgba(0,0,0,.3))'}}/>:null}
  <svg style={{position:'absolute',inset:0,width:'100%',height:'100%'}}>{motes.map((m,i)=><circle key={i} cx={m.x+'%'} cy={((m.y+Math.sin(t*.35+m.phase)*4+100)%100)+'%'} r={m.size} fill="#EAB308" opacity={.12+.28*(.5+.5*Math.sin(t+m.phase))}/>)}</svg>
  <AbsoluteFill style={{boxShadow:'inset 0 0 12vw 4vw rgba(0,0,0,.55)'}}/>{data.title?<div style={{position:'absolute',left:'7%',bottom:'10%',fontSize:'clamp(28px,5vw,72px)',fontWeight:900,textShadow:'0 4px 18px #000'}}>{s(data.title)}</div>:null}
 </AbsoluteFill>;
};


const SplitThree: React.FC<{data:Data}> = ({data}) => {
 const frame=useCurrentFrame(),{fps}=useVideoConfig();
 const panels=arr<string>(data.mediaPanels).slice(0,3);
 const title=s(data.title,s(data.headline));
 return <AbsoluteFill style={{...font,background:'#090d12'}}>
  <div style={{position:'absolute',inset:0,display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:3,background:'#f4e7c5'}}>
   {[0,1,2].map(i=>{const source=panels[i]||'';const delay=i*8;const progress=interpolate(frame,[delay,delay+14],[0,1],{extrapolateLeft:'clamp',extrapolateRight:'clamp',easing:ease});const ext=source.toLowerCase().split('?')[0].split('.').pop();const video=ext==='mp4'||ext==='webm';return <div key={i} style={{position:'relative',overflow:'hidden',background:'#18222b',transform:'translateY('+((1-progress)*7)+'%)',opacity:progress,borderLeft:i?'2px solid #f4e7c5':undefined,borderRight:i<2?'2px solid #f4e7c5':undefined}}>{source?(video?<OffthreadVideo src={imgSrc(source)} muted style={{...full,transform:'scale('+(1.02+Math.min(1,frame/fps/5)*.07)+')'}}/>:<Img src={imgSrc(source)} style={{...full,transform:'scale('+(1.02+Math.min(1,frame/fps/5)*.07)+')'}}/>):<AbsoluteFill style={{background:'linear-gradient(145deg,#263b4a,#111820)'}}/>}</div>})}
  </div>
  {title&&<div style={{position:'absolute',left:'5%',right:'5%',bottom:'7%',fontSize:'clamp(24px,4.3vw,66px)',fontWeight:900,textShadow:'0 3px 18px #000',background:'linear-gradient(90deg,#090d12dd,transparent)',padding:'1.5% 2%'}}>{title}</div>}
 </AbsoluteFill>;
};
const TypewriterCard: React.FC<{data:Data}> = ({data}) => {
 const frame=useCurrentFrame(),{fps}=useVideoConfig();
 const headline=s(data.headline,s(data.title,'ঘটনার অজানা দিক'));
 const headlineGraphemes=graphemes(headline),chars=Math.min(headlineGraphemes.length,Math.floor(Math.max(0,frame-5)/(Math.max(1,fps*2.1/Math.max(1,headlineGraphemes.length)))));
 const shown=headlineGraphemes.slice(0,chars).join(''),done=chars>=headlineGraphemes.length;
 const sweep=interpolate(frame,[fps*2.15,fps*2.8],[0,100],{extrapolateLeft:'clamp',extrapolateRight:'clamp',easing:ease});
 const crimson=s(data.tone)==='crimson';
 return <AbsoluteFill style={{...font,background:'radial-gradient(ellipse at 50% 45%,#26313a,#0c1117 78%)',justifyContent:'center',alignItems:'center',padding:'8%'}}>
  <div style={{width:'82%',minHeight:'52%',padding:'6% 7%',boxSizing:'border-box',position:'relative',background:'linear-gradient(135deg,#fff8e9,#e9dfca)',color:'#24211d',boxShadow:'0 28px 70px #0009',borderTop:'8px solid '+(crimson?'#a51f2d':'#eab308')}}>
   <div style={{fontSize:'clamp(14px,1.8vw,26px)',letterSpacing:'.14em',color:'#796f5d',marginBottom:'7%'}}>{s(data.kicker,'তথ্যচিত্র')}</div>
   <div style={{fontSize:'clamp(34px,6vw,92px)',lineHeight:1.18,fontWeight:900,minHeight:'2.4em',whiteSpace:'pre-wrap',wordBreak:'break-word'}}>{shown}<span style={{display:'inline-block',width:'.09em',height:'.95em',background:done?'transparent':'#a51f2d',verticalAlign:'-.08em',opacity:frame%18<9?1:0,marginLeft:'.08em'}}/></div>
   <div style={{height:12,marginTop:'5%',width:sweep+'%',background:crimson?'#a51f2d':'#f2c400',boxShadow:'0 2px 0 #6b5510',transform:'rotate(-.6deg)',transformOrigin:'left center'}}/>
   <div style={{fontSize:'clamp(16px,2.2vw,32px)',lineHeight:1.5,color:'#514b40',marginTop:'4%'}}>{s(data.excerpt,s(data.subtitle))}</div>
  </div>
 </AbsoluteFill>;
};

export const ProCinemaScene: React.FC<{templateId:string;data:Data}> = ({templateId,data}) => {
 if (templateId.toLowerCase() === 'globe-map' && (!s(data.from).trim() || !s(data.to).trim() || s(data.from).toLowerCase() === s(data.to).toLowerCase())) return <Newspaper data={{...data, kicker:s(data.kicker,'তথ্যচিত্র'), headline:s(data.headline,s(data.title,'ঘটনার পটভূমি')), excerpt:s(data.excerpt,s(data.sub,'প্রাপ্ত তথ্যের ভিত্তিতে ঘটনাটি বিশ্লেষণ করা হচ্ছে।'))}} />;
 switch(templateId.toLowerCase()) {
  case 'split-3': return <SplitThree data={data}/>;
  case 'typewriter-card': return <TypewriterCard data={data}/>;
  case 'newspaper-highlight': return <Newspaper data={data}/>;
  case 'detective-board': return <DetectiveBoard data={data}/>;
  case 'globe-map': return <GlobeMap data={data}/>;
  case 'before-after': return <BeforeAfter data={data}/>;
  case 'timeline-counter': return <TimelineCounter data={data}/>;
  case 'parallax-depth': return <ParallaxDepth data={data}/>;
  default: return <Newspaper data={data}/>;
 }
};
export const PRO_CINEMA_TEMPLATE_IDS = ['newspaper-highlight','detective-board','globe-map','before-after','timeline-counter','parallax-depth','split-3','typewriter-card'];
