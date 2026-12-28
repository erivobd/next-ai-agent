import React from 'react';
import { AbsoluteFill, Easing, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

type Data = Record<string, unknown>;
type Props = { templateId: string; data: Data; mediaSrc?: string; mediaType?: 'video'|'image'; mediaStartFrom?: number };
const txt = (v: unknown, fallback = '') => String(v ?? fallback).replace(/\uFFFD/g, '').trim();
const arr = (v: unknown, fallback: string[]) => Array.isArray(v) ? v.map(x => txt(x)).filter(Boolean) : fallback;
const Grid: React.FC = () => <AbsoluteFill style={{ opacity: .28, pointerEvents: 'none', backgroundImage: 'linear-gradient(rgba(220,38,38,.2) 1px,transparent 1px),linear-gradient(90deg,rgba(220,38,38,.2) 1px,transparent 1px)', backgroundSize: '5% 5%', transform: 'perspective(720px) rotateX(58deg) scale(1.65)', transformOrigin: 'center 75%', maskImage: 'linear-gradient(to bottom,transparent,black 45%)' }} />;
const Glass: React.FC<{children:React.ReactNode;style?:React.CSSProperties}> = ({children,style}) => <div style={{position:'relative',width:'100%',border:'1px solid rgba(255,90,90,.48)',borderRadius:28,background:'linear-gradient(145deg,rgba(46,15,18,.94),rgba(13,8,12,.96))',boxShadow:'0 28px 90px rgba(0,0,0,.58),inset 0 1px 0 rgba(255,255,255,.1),0 0 38px rgba(220,38,38,.12)',backdropFilter:'blur(22px)',padding:'5.5% 6%',overflow:'hidden',...style}}>{children}</div>;

export const CrimsonInvestigativeScene: React.FC<Props> = ({templateId,data,mediaSrc,mediaType,mediaStartFrom=0}) => {
 const frame=useCurrentFrame(),{fps,width,height}=useVideoConfig(),portrait=height>width,unit=Math.min(width,height);
 const titleSize=unit*.073,bodySize=unit*.038,pad=portrait?'8%':'7%';
 const enter=spring({frame,fps,config:{damping:17,stiffness:115,mass:.72}});
 const reveal=(delay:number)=>spring({frame:Math.max(0,frame-delay),fps,config:{damping:15,stiffness:145,mass:.65}});
 const headline=txt(data.headline||data.title,'তথ্য অনুসন্ধান'),parts=headline.split(/\s+/).filter(Boolean).slice(0,4),key=parts.pop()||headline;
 const title=txt(data.chapterTitle||data.label||data.title,headline);
 const counterRaw=txt(data.value,'০');
 const counterNumber=Number(counterRaw.replace(/[০-৯]/g,d=>String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/,/g,''));
 const counterProgress=interpolate(frame,[0,fps*1.45],[0,1],{extrapolateRight:'clamp',easing:Easing.out(Easing.cubic)});
 const counterDisplay=Number.isFinite(counterNumber)?String(Math.round(counterNumber*counterProgress)).replace(/\d/g,d=>/[০-৯]/.test(counterRaw)?'০১২৩৪৫৬৭৮৯'[Number(d)]:d):counterRaw;
 const items=arr(data.items,[txt(data.item1,'প্রথম তথ্য'),txt(data.item2,'পরের তথ্য'),txt(data.item3,'শেষ তথ্য')]).slice(0,4);
 const labels=arr(data.labels,[txt(data.label1,'তথ্য'),txt(data.label2,'বিশ্লেষণ'),txt(data.label3,'প্রমাণ')]).slice(0,3);
 const background=<><AbsoluteFill style={{background:'radial-gradient(ellipse at 50% 38%,#431116 0%,#1E0808 43%,#0F0505 100%)'}}/><Grid/><AbsoluteFill style={{background:'linear-gradient(90deg,rgba(0,0,0,.22),transparent 45%,rgba(0,0,0,.2))'}}/></>;
 const center:React.CSSProperties={position:'absolute',left:pad,right:pad,top:'50%',transform:'translateY(-50%) scale('+(0.94+0.06*enter)+')',transformOrigin:'center'};
 const kicker=<div style={{color:'#F59E0B',fontSize:bodySize*.68,fontWeight:900,letterSpacing:'.18em',marginBottom:'3%'}}>তথ্য • অনুসন্ধান • বিশ্লেষণ</div>;

 if(templateId==='crimson-footage-hook'){
  const zoom=1.02+.07*interpolate(frame,[0,fps*5],[0,1],{extrapolateRight:'clamp',easing:Easing.bezier(.22,1,.36,1)});
  return <AbsoluteFill style={{background:'#100607'}}>
   {mediaSrc&&mediaType==='video'?<OffthreadVideo src={staticFile(mediaSrc)} startFrom={mediaStartFrom} muted style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale('+zoom+')'}}/>:mediaSrc?<Img src={staticFile(mediaSrc)} style={{width:'100%',height:'100%',objectFit:'cover',transform:'scale('+zoom+')'}}/>:<AbsoluteFill style={{background:'linear-gradient(135deg,#341015,#080608)'}}/>}
   <AbsoluteFill style={{background:'rgba(10,4,4,.72)'}}/><AbsoluteFill style={{background:'linear-gradient(180deg,rgba(0,0,0,.12),rgba(8,0,0,.15) 35%,rgba(0,0,0,.72))'}}/>
   <div style={{position:'absolute',left:pad,right:pad,bottom:portrait?'15%':'12%',color:'white',fontSize:titleSize,lineHeight:1.16,fontWeight:950,textShadow:'0 5px 26px #000',display:'flex',flexWrap:'wrap',alignItems:'center',gap:'.16em'}}>
    {parts.map((word,i)=><span key={i}>{word}</span>)}
    <span style={{display:'inline-block',padding:'.02em .18em .09em',borderRadius:'.12em',background:'linear-gradient(100deg,#991B1B,#DC2626)',boxShadow:'0 0 28px rgba(220,38,38,.78),inset 0 1px 0 rgba(255,255,255,.25)',transform:'scale('+reveal(4)+')',border:'1px solid rgba(255,170,170,.8)'}}>{key}</span>
   </div>
   <div style={{position:'absolute',left:pad,top:'8%',width:unit*.13,height:7,background:'#F59E0B',boxShadow:'0 0 18px #F59E0B'}}/>
  </AbsoluteFill>;
 }
 return <AbsoluteFill style={{background:'#0F0505',color:'#FFF7F4',fontFamily:'"Hind Siliguri","Noto Sans Bengali",sans-serif',overflow:'hidden'}}>
  {background}
  <div style={center}>
   {kicker}
   {templateId==='crimson-numbered-list'&&<Glass>
    <div style={{fontSize:titleSize*.72,fontWeight:950,lineHeight:1.15,marginBottom:'6%'}}>{title}</div>
    <div style={{display:'flex',flexDirection:'column',gap:'2.6%'}}>
     {items.map((item,i)=><div key={i} style={{display:'flex',alignItems:'center',gap:'4%',minHeight:unit*.105,opacity:reveal(5+i*7),transform:'translateX('+(1-reveal(5+i*7))*55+'px)'}}>
      <div style={{width:unit*.095,height:unit*.095,flexShrink:0,display:'grid',placeItems:'center',borderRadius:'24%',background:'linear-gradient(145deg,#F04444,#991B1B)',boxShadow:'0 0 22px rgba(239,68,68,.65)',color:'white',fontSize:bodySize*1.15,fontWeight:950}}>{['১','২','৩','৪'][i]}</div>
      <div style={{fontSize:bodySize*.98,fontWeight:800,lineHeight:1.3}}>{item}</div>
     </div>)}
    </div>
   </Glass>}
   {templateId==='crimson-chapter-card'&&<div style={{textAlign:'center',padding:'8% 2%'}}>
    <div style={{fontSize:unit*.34,lineHeight:1,fontWeight:950,color:'#FCA5A5',textShadow:'0 0 18px #DC2626,0 0 65px rgba(220,38,38,.8)',transform:'scale('+reveal(0)+')'}}>{txt(data.chapterNumber,'০১')}</div>
    <div style={{width:'30%',height:5,margin:'5% auto',background:'#DC2626',boxShadow:'0 0 28px #DC2626'}}/>
    <div style={{fontSize:titleSize*.95,fontWeight:950,lineHeight:1.2,textShadow:'0 4px 22px #000'}}>{title}</div>
   </div>}
   {templateId==='crimson-alert-popup'&&<Glass>
    <div style={{display:'flex',alignItems:'center',gap:'3%',background:'linear-gradient(90deg,#991B1B,#DC2626)',margin:'-5.5% -6% 6%',padding:'3.5% 6%',fontSize:bodySize*.78,fontWeight:950,letterSpacing:'.08em'}}><span style={{display:"inline-flex",alignItems:"center"}}><svg viewBox="0 0 32 32" width={bodySize*1.35} height={bodySize*1.35}><path d="M16 3 29 27H3Z" fill="none" stroke="#FFF" strokeWidth="2.8" strokeLinejoin="round"/><path d="M16 10v8m0 4v.5" stroke="#FFF" strokeWidth="3" strokeLinecap="round"/></svg></span>SYSTEM ALERT</div>
    <div style={{fontSize:titleSize*.70,fontWeight:950,marginBottom:'3%'}}>{title}</div>
    <div style={{color:'#FECACA',fontSize:bodySize*.82,lineHeight:1.4,marginBottom:'7%'}}>{txt(data.body,items[0]||headline)}</div>
    <div style={{display:'flex',justifyContent:'flex-end'}}><div style={{background:'#DC2626',padding:'2.6% 7%',borderRadius:12,fontSize:bodySize*.78,fontWeight:950,transform:'scale('+(1-.08*Math.sin(frame/5))+')',boxShadow:'0 0 25px rgba(220,38,38,.55)'}}>{txt(data.cta,'বিস্তারিত দেখুন')}</div></div>
    <svg viewBox="0 0 36 48" width={unit*.065} height={unit*.085} style={{position:'absolute',right:(18+36*reveal(12))+'%',bottom:(18+25*reveal(12))+'%',filter:'drop-shadow(0 2px 3px #000)',transform:'translate('+(1-reveal(12))*70+'px,'+(1-reveal(12))*60+'px)'}}><path d="M3 2 L3 37 L12 28 L20 45 L27 42 L19 25 L32 24 Z" fill="#FFFFFF" stroke="#111827" strokeWidth="2.5" strokeLinejoin="round"/></svg>
   </Glass>}
   {templateId==='crimson-toggle-switches'&&<Glass>
    <div style={{fontSize:titleSize*.72,fontWeight:950,marginBottom:'5%'}}>{title}</div>
    {labels.map((label,i)=>{const on=i!==1,p=reveal(8+i*9);return <div key={i} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'3% 0',borderTop:'1px solid rgba(255,255,255,.1)',fontSize:bodySize*.85,fontWeight:750}}>
     <span>{label}</span><div style={{width:unit*.15,height:unit*.073,borderRadius:999,background:on?'#7F1D1D':'#3F3F46',border:'1px solid rgba(255,255,255,.18)',padding:4,display:'flex',justifyContent:on?'flex-end':'flex-start',boxShadow:on?'0 0 18px rgba(239,68,68,.45)':'none'}}><div style={{width:'46%',height:'100%',borderRadius:999,background:on?'#EF4444':'#A1A1AA',transform:'translateX('+(1-p)*(on?-12:12)+'px)'}}/></div>
    </div>})}
   </Glass>}
   {templateId==='crimson-strikethrough-warning'&&<Glass>
    <div style={{fontSize:bodySize*.72,fontWeight:900,color:'#FCA5A5',marginBottom:'4%'}}>ভুল ধারণা / সতর্কতা</div>
    <div style={{position:'relative',display:'inline-block',fontSize:titleSize*.75,fontWeight:950,lineHeight:1.22,color:'#FEE2E2'}}>{txt(data.claim,title)}
     <div style={{position:'absolute',left:'-4%',top:'48%',height:unit*.012,width:(100*reveal(9))+'%',background:'#DC2626',boxShadow:'0 0 16px #EF4444',transform:'rotate(-5deg)',transformOrigin:'left center'}}/>
    </div>
    <div style={{marginTop:'8%',borderLeft:'7px solid #F59E0B',paddingLeft:'4%',color:'#FDE68A',fontSize:bodySize*.92,fontWeight:850,lineHeight:1.35}}>{txt(data.takeaway,items[0]||headline)}</div>
   </Glass>}
   {templateId==='crimson-live-counter'&&<Glass style={{textAlign:'center'}}>
    <div style={{display:'flex',justifyContent:'center',alignItems:'center',gap:'2%',color:'#FCA5A5',fontSize:bodySize*.68,fontWeight:900,letterSpacing:'.12em'}}><span style={{width:unit*.016,height:unit*.016,borderRadius:99,background:'#EF4444',opacity:.65+.35*Math.sin(frame/5),transform:'scale('+(0.9+.2*Math.sin(frame/5))+')',boxShadow:'0 0 '+(12+10*Math.sin(frame/5))+'px #EF4444'}}/>LIVE DATA</div>
    <div style={{fontSize:unit*.22,lineHeight:1.2,fontWeight:950,color:'#FCA5A5',textShadow:'0 0 28px rgba(220,38,38,.65)',margin:'4% 0'}}>{counterDisplay}<span style={{fontSize:titleSize*.52,color:'#F59E0B'}}> {txt(data.unit,'')}</span></div>
    <div style={{fontSize:bodySize*.9,fontWeight:850}}>{title}</div>
   </Glass>}
   {templateId==='crimson-scanner-card'&&<Glass>
    <div style={{fontSize:titleSize*.72,fontWeight:950,marginBottom:'5%'}}>{title}</div>
    <div style={{position:'relative',border:'1px solid rgba(248,113,113,.28)',background:'rgba(0,0,0,.2)',padding:'5%',minHeight:unit*.24,overflow:'hidden'}}>
     {items.map((item,i)=><div key={i} style={{fontSize:bodySize*.9,fontWeight:800,padding:'2.5% 0',color:'#FEE2E2',borderBottom:'1px solid rgba(255,255,255,.07)'}}>{item}</div>)}
     <div style={{position:'absolute',left:0,right:0,top:(-5+110*interpolate(frame,[0,fps*3.8],[0,1],{extrapolateRight:'clamp'}))+'%',height:5,background:'#EF4444',boxShadow:'0 0 18px 5px rgba(239,68,68,.85)'}}/>
    </div>
   </Glass>}
   {templateId==='crimson-newspaper-clipping'&&<div style={{transform:'rotate(-2.5deg) scale('+(0.92+.08*enter)+')',background:'#F5EFE6',color:'#171717',padding:'7%',boxShadow:'0 32px 70px rgba(0,0,0,.7)',border:'1px solid #D8CDBB'}}>
    <div style={{fontFamily:'serif',fontSize:bodySize*.65,letterSpacing:'.22em',borderBottom:'2px solid #27211D',paddingBottom:'3%',marginBottom:'5%',fontWeight:900}}>বিশেষ প্রতিবেদন • অনুসন্ধান</div>
    <div style={{position:'relative',fontSize:titleSize*.75,lineHeight:1.18,fontWeight:950,marginBottom:'6%'}}>{title}
     <div style={{position:'absolute',left:0,bottom:'4%',width:(100*reveal(8))+'%',height:'.22em',background:'rgba(245,158,11,.48)',mixBlendMode:'multiply'}}/>
    </div>
    <div style={{fontFamily:'serif',fontSize:bodySize*.68,lineHeight:1.45,borderTop:'1px solid #9B8F80',paddingTop:'4%'}}>{txt(data.body,items[0]||headline)}</div>
   </div>}
  </div>
 </AbsoluteFill>;
};
