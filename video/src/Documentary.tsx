import React from "react";
import {AbsoluteFill,Audio,Img,Loop,OffthreadVideo,Sequence,interpolate,staticFile,useCurrentFrame} from "remotion";
import type {DocumentaryProps,SubtitleCue} from "./Root";
const background="linear-gradient(135deg, #071426 0%, #102f4d 55%, #07101d 100%)";
function splitScript(script:string):string[]{
 const source=(script||"").replace(/\r/g,"").trim(); if(!source)return ["No script was provided."];
 const paragraphs=source.split(/\n+/).map(x=>x.trim()).filter(Boolean);
 const units=paragraphs.flatMap(p=>p.match(/[^.!?।]+[.!?।]?/g)?.map(x=>x.trim()).filter(Boolean)||[p]);
 const scenes:string[]=[];
 for(const unit of units){let rest=unit;while(rest.length>180){let cut=rest.lastIndexOf(" ",180);if(cut<80)cut=180;scenes.push(rest.slice(0,cut).trim());rest=rest.slice(cut).trim();}if(rest)scenes.push(rest);}
 return scenes.length?scenes:[source.slice(0,180)];
}
export function getSceneCount(script:string):number{return splitScript(script).length;}
const SubtitleOverlay:React.FC<{subtitles?:SubtitleCue[]}>=({subtitles})=>{
 const seconds=useCurrentFrame()/30;const active=subtitles?.find(c=>seconds>=c.start&&seconds<c.end);if(!active?.text)return null;
 return <AbsoluteFill style={{pointerEvents:"none",justifyContent:"flex-end",alignItems:"center",paddingBottom:92}}>
  <div style={{maxWidth:1580,padding:"18px 34px",borderRadius:14,background:"rgba(0,0,0,0.78)",color:"#fff",fontFamily:"'Noto Sans Bengali',sans-serif",fontSize:42,fontWeight:700,lineHeight:1.35,textAlign:"center"}}>{active.text}</div>
 </AbsoluteFill>;
};
const MediaBackground:React.FC<{footageFile?:string;imageFile?:string;durationInFrames:number}>=({footageFile,imageFile,durationInFrames})=><AbsoluteFill>
 {footageFile?<Loop durationInFrames={durationInFrames}><OffthreadVideo src={staticFile(footageFile)} muted style={{width:"100%",height:"100%",objectFit:"cover"}}/></Loop>:imageFile?<Img src={staticFile(imageFile)} style={{width:"100%",height:"100%",objectFit:"cover"}}/>:<AbsoluteFill style={{background}}/>}
 <AbsoluteFill style={{background:"linear-gradient(90deg, rgba(3,10,20,0.82), rgba(3,10,20,0.48))"}}/>
</AbsoluteFill>;
const Intro:React.FC<{topic:string;channelName:string;footageFile?:string;imageFile?:string;credit?:string;durationInFrames:number}>=({topic,channelName,footageFile,imageFile,credit,durationInFrames})=>{
 const frame=useCurrentFrame();const opacity=interpolate(frame,[0,18,125,150],[0,1,1,0],{extrapolateRight:"clamp"});const rise=interpolate(frame,[0,30],[45,0],{extrapolateRight:"clamp"});
 return <AbsoluteFill style={{color:"white",justifyContent:"center",alignItems:"center",padding:120,fontFamily:"'Noto Sans Bengali',sans-serif",opacity}}>
  <MediaBackground footageFile={footageFile} imageFile={imageFile} durationInFrames={durationInFrames}/>
  <div style={{position:"relative",color:"#8bd5ff",fontSize:34,letterSpacing:5,marginBottom:42}}>{channelName}</div>
  <div style={{position:"relative",fontSize:78,lineHeight:1.35,fontWeight:800,textAlign:"center",transform:`translateY(${rise}px)`,maxWidth:1550}}>{topic}</div>
  <div style={{position:"relative",width:180,height:6,background:"#52b9f5",marginTop:55,borderRadius:10}}/>
  {footageFile?<div style={{position:"absolute",bottom:24,left:40,color:"rgba(255,255,255,0.78)",fontSize:18}}>Footage via Pexels • {credit||"Contributor"}</div>:null}
 </AbsoluteFill>;
};
const ScriptScene:React.FC<{text:string;index:number;total:number;footageFile?:string;imageFile?:string;credit?:string;durationInFrames:number}>=({text,index,total,footageFile,imageFile,credit,durationInFrames})=>{
 const frame=useCurrentFrame();const opacity=interpolate(frame,[0,15,128,150],[0,1,1,0],{extrapolateRight:"clamp"});const y=interpolate(frame,[0,22],[30,0],{extrapolateRight:"clamp"});
 return <AbsoluteFill style={{color:"#f4f8ff",justifyContent:"center",alignItems:"center",padding:"120px 170px",fontFamily:"'Noto Sans Bengali',sans-serif",opacity}}>
  <MediaBackground footageFile={footageFile} imageFile={imageFile} durationInFrames={durationInFrames}/>
  <div style={{position:"absolute",top:62,left:90,color:"#8bd5ff",fontSize:28,letterSpacing:3}}>NEXT AI DOCUMENTARY</div>
  <div style={{position:"relative",fontSize:58,lineHeight:1.55,fontWeight:600,textAlign:"center",maxWidth:1550,transform:`translateY(${y}px)`}}>{text}</div>
  <div style={{position:"absolute",bottom:65,left:90,right:90,height:5,background:"rgba(255,255,255,0.2)",borderRadius:5}}><div style={{width:`${((index+1)/total)*100}%`,height:"100%",background:"#52b9f5",borderRadius:5}}/></div>
  <div style={{position:"absolute",bottom:85,right:90,color:"#b9d8ee",fontSize:22}}>{index+1} / {total}</div>
  {footageFile?<div style={{position:"absolute",bottom:24,left:90,color:"rgba(255,255,255,0.78)",fontSize:18}}>Footage via Pexels • {credit||"Contributor"}</div>:null}
 </AbsoluteFill>;
};
export const Documentary:React.FC<DocumentaryProps>=(props)=>{
 const {topic,script,channelName="Next AI Documentary",footageFile,imageFile,imageFiles,videoFiles,videoCredits,voiceoverFile,musicFile,subtitles}=props;
 const scenes=splitScript(script);const durationInFrames=props.audioDurationSeconds&&props.audioDurationSeconds>0?Math.max(150,Math.ceil(props.audioDurationSeconds*30)):150+scenes.length*150;
 const sceneFrames=Math.max(1,Math.ceil((durationInFrames-150)/scenes.length));const introImage=imageFiles?.[0]||imageFile;const introFootage=videoFiles?.[0]||footageFile;
 return <AbsoluteFill style={{background:"#071426"}}>
  <Sequence from={0} durationInFrames={durationInFrames}>{voiceoverFile?<Audio src={staticFile(voiceoverFile)} volume={1}/>:null}{musicFile?<Audio src={staticFile(musicFile)} volume={0.12} loop durationInFrames={durationInFrames}/>:null}</Sequence>
  <Sequence from={0} durationInFrames={Math.min(150,durationInFrames)}><Intro topic={topic||"Untitled documentary"} channelName={channelName} footageFile={introFootage} imageFile={introImage} credit={videoCredits?.[0]} durationInFrames={Math.min(150,durationInFrames)}/></Sequence>
  {scenes.map((text,index)=><Sequence key={index} from={150+index*sceneFrames} durationInFrames={sceneFrames}><ScriptScene text={text} index={index} total={scenes.length} footageFile={videoFiles?.length?videoFiles[index%videoFiles.length]:footageFile} imageFile={imageFiles?.length?imageFiles[index%imageFiles.length]:imageFile} credit={videoCredits?.length?videoCredits[index%videoCredits.length]:undefined} durationInFrames={sceneFrames}/></Sequence>)}
  <SubtitleOverlay subtitles={subtitles}/>
 </AbsoluteFill>;
};
