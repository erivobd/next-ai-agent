import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig, Easing } from 'remotion';

type Props={src?:string;headline?:string;kicker?:string;excerpt?:string;value?:string;label?:string};
const source=(src?:string)=>!src?'':/^(https?:|data:|blob:)/i.test(src)?src:staticFile(src);
const font='"Hind Siliguri","Noto Sans Bengali",sans-serif';

export const DocumentaryMapScene:React.FC<Props>=({src,headline='',kicker='অবস্থান বিশ্লেষণ'})=>{
 const frame=useCurrentFrame(),{fps}=useVideoConfig();
 const zoom=interpolate(frame,[0,fps*4.5],[1,1.075],{extrapolateRight:'clamp',easing:Easing.out(Easing.cubic)});
 const dash=interpolate(frame,[0,fps*3.5],[720,0],{extrapolateRight:'clamp'});
 const pulse=1+Math.sin(frame*.18)*.22;
 return <AbsoluteFill style={{background:'#071426',overflow:'hidden'}}>
  {src&&<Img src={source(src)} style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale('+zoom+')'}}/>}
  <AbsoluteFill style={{background:'linear-gradient(130deg,rgba(3,15,32,.32),rgba(3,12,26,.08) 52%,rgba(2,10,24,.58))'}}/>
  <svg viewBox="0 0 1920 1080" preserveAspectRatio="none" style={{position:'absolute',inset:0,zIndex:5,width:'100%',height:'100%'}}>
   <defs><marker id="doc-map-arrow" markerWidth="18" markerHeight="18" refX="12" refY="6" orient="auto"><path d="M0 0L12 6L0 12" fill="none" stroke="#F4C66A" strokeWidth="2"/></marker><filter id="doc-map-glow"><feGaussianBlur stdDeviation="9" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
   <path d="M330 690 C520 610 650 660 810 520 S1120 330 1320 450 S1510 570 1650 370" fill="none" stroke="#6ED8F5" strokeWidth="4" strokeDasharray="13 16" opacity=".9" strokeDashoffset={dash}/>
   <path d="M330 690 C520 610 650 660 810 520 S1120 330 1320 450 S1510 570 1650 370" fill="none" stroke="#F4C66A" strokeWidth="3" markerEnd="url(#doc-map-arrow)" opacity=".95"/>
   {[{x:330,y:690},{x:810,y:520},{x:1320,y:450},{x:1650,y:370}].map((p,i)=><g key={i} filter="url(#doc-map-glow)"><circle cx={p.x} cy={p.y} r={24*pulse} fill="none" stroke="#79DDF4" strokeWidth="3" opacity=".45"/><circle cx={p.x} cy={p.y} r="10" fill="#F4C66A" stroke="#fff" strokeWidth="3"/></g>)}
  </svg>
  <div style={{position:'absolute',left:'6%',bottom:'8%',zIndex:7,display:'flex',gap:16,alignItems:'stretch',maxWidth:'82%'}}>
   <div style={{width:5,background:'#F4C66A',boxShadow:'0 3px 18px #000'}}/>
   <div style={{fontFamily:font,color:'#fff',textShadow:'0 3px 18px #000',filter:'drop-shadow(0 4px 10px rgba(0,0,0,.9))'}}>
    <div style={{fontSize:20,fontWeight:700,color:'#F4C66A',letterSpacing:1}}>{kicker}</div>
    <div style={{fontSize:'clamp(30px,5vw,76px)',fontWeight:900,lineHeight:1.12}}>{headline}</div>
   </div>
  </div>
 </AbsoluteFill>;
};

export const DocumentaryXrayScene:React.FC<Props>=({src,headline='',kicker='ভেতরের গঠন'})=>{
 const frame=useCurrentFrame(),{fps}=useVideoConfig();
 const sweep=interpolate(frame,[0,fps*3],[0,1],{extrapolateRight:'clamp'});
 return <AbsoluteFill style={{background:'#071426'}}>
  {src&&<Img src={source(src)} style={{width:'100%',height:'100%',objectFit:'cover'}}/>}
  <AbsoluteFill style={{background:'linear-gradient(90deg,rgba(4,14,30,.5),rgba(4,14,30,.08),rgba(4,14,30,.62))'}}/>
  <svg viewBox="0 0 1920 1080" style={{position:'absolute',inset:0,zIndex:5,width:'100%',height:'100%'}}>
   <path d="M250 530H1670M960 160V900" stroke="#6ED8F5" strokeWidth="2" strokeDasharray="9 13" opacity=".55"/>
   <path d={'M'+(360+sweep*1050)+' 220V860'} stroke="#F4C66A" strokeWidth="5" opacity=".85"/>
   <circle cx="960" cy="530" r="240" fill="none" stroke="#6ED8F5" strokeWidth="4" strokeDasharray="12 14"/>
   <circle cx="960" cy="530" r="170" fill="none" stroke="#F4C66A" strokeWidth="3" opacity=".85"/>
  </svg>
  <div style={{position:'absolute',left:'6%',bottom:'8%',zIndex:7,fontFamily:font,color:'#fff',textShadow:'0 3px 18px #000'}}>
   <div style={{fontSize:20,color:'#F4C66A',fontWeight:700}}>{kicker}</div>
   <div style={{fontSize:'clamp(30px,5vw,76px)',fontWeight:900}}>{headline}</div>
  </div>
 </AbsoluteFill>;
};

export const DocumentaryArchiveScene:React.FC<Props>=({src,headline='',excerpt='',kicker='আর্কাইভ নথি'})=>{
 const frame=useCurrentFrame(),{fps}=useVideoConfig();
 const sweep=interpolate(frame,[0,fps*1.2],[0,100],{extrapolateRight:'clamp',easing:Easing.out(Easing.cubic)});
 return <AbsoluteFill style={{background:'#101b24'}}>
  {src&&<Img src={source(src)} style={{width:'100%',height:'100%',objectFit:'cover',filter:'brightness(.55) sepia(.12)'}}/>}
  <div style={{position:'absolute',left:'9%',top:'16%',width:'76%',minHeight:'62%',padding:'5% 6%',background:'#F3EAD8',color:'#24221e',transform:'rotate(-1.5deg)',boxShadow:'0 20px 55px rgba(0,0,0,.55)',fontFamily:font}}>
   <div style={{fontSize:18,fontWeight:800,letterSpacing:1,color:'#8B5A2B'}}>{kicker}</div>
   <div style={{position:'relative',display:'inline-block',marginTop:24,fontSize:'clamp(30px,4.5vw,68px)',fontWeight:900,lineHeight:1.14}}>
    <div style={{position:'absolute',left:0,bottom:5,width:sweep+'%',height:'.42em',background:'rgba(255,211,70,.65)',zIndex:0}}/>
    <span style={{position:'relative',zIndex:1}}>{headline}</span>
   </div>
   {excerpt&&<div style={{marginTop:28,fontSize:'clamp(18px,2vw,30px)',lineHeight:1.5,fontWeight:600}}>{excerpt}</div>}
  </div>
 </AbsoluteFill>;
};

export const DocumentaryStatOverlay:React.FC<Props>=({value='',label=''})=><div style={{position:'absolute',right:'7%',bottom:'9%',textAlign:'right',fontFamily:font,color:'#fff',textShadow:'0 4px 18px rgba(0,0,0,.95)',filter:'drop-shadow(0 3px 10px #000)'}}>
 <div style={{fontSize:'clamp(54px,9vw,130px)',fontWeight:900,lineHeight:1}}>{value}</div>
 <div style={{fontSize:'clamp(20px,3vw,42px)',fontWeight:700}}>{label}</div>
</div>;
