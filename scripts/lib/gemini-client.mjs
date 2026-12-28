const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MODEL_LIST_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const BLOCKED = /(?:embedding|imagen|veo|lyria|tts|text-to-speech|audio|music|speech|transcri|aqa)/i;
function cleanKey(value) { return String(value || '').replace(/[\r\n]/g, '').trim().replace(/^['"]|['"]$/g, '').trim(); }
function modelRank(model) { const name=String(model.name||'').toLowerCase(); if(/flash-lite/.test(name))return 0;if(/flash/.test(name))return 1;if(/gemini/.test(name))return 2;return 3; }
export async function discoverGeminiModels(apiKey,log=()=>{}) {
 const key=cleanKey(apiKey),url=MODEL_LIST_URL+'?key='+encodeURIComponent(key);
 const response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
 log('[auto-director] Gemini model discovery HTTP '+response.status);
 if(!response.ok)throw new Error('Gemini model discovery HTTP '+response.status+' '+(await response.text()).slice(0,240));
 const data=await response.json();
 return (data.models||[]).filter(m=>{const name=String(m.name||'').replace(/^models\//,'');return name&&!BLOCKED.test(name)&&(m.supportedGenerationMethods||[]).includes('generateContent');}).sort((x,y)=>modelRank(x)-modelRank(y)).map(m=>String(m.name).replace(/^models\//,'')).slice(0,12);
}
function toContents(messages) {
 const contents=[];let system='';
 for(const m of messages||[]){
  if(m.role==='system'){system+=String(m.content||'')+'\n';continue;}
  const parts=[];
  if(typeof m.content==='string')parts.push({text:m.content});
  else for(const p of m.content||[]){
   if(p.type==='text')parts.push({text:String(p.text||'')});
   else if(p.type==='image_url'){const u=p.image_url?.url||'',match=u.match(/^data:(image\/[A-Za-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/);if(match)parts.push({inlineData:{mimeType:match[1],data:match[2]}});}
  }
  if(parts.length)contents.push({role:m.role==='assistant'?'model':'user',parts});
 }
 if(system){if(contents[0]?.role==='user')contents[0].parts.unshift({text:'SYSTEM INSTRUCTIONS:\n'+system});else contents.unshift({role:'user',parts:[{text:'SYSTEM INSTRUCTIONS:\n'+system}]});}
 return contents;
}
export async function callGemini({apiKey,messages,vision=false,log=()=>{}}) {
 const key=cleanKey(apiKey);if(!key)throw new Error('GEMINI_API_KEY missing');
 const models=await discoverGeminiModels(key,log);if(!models.length)throw new Error('No discovered Gemini generateContent models');
 const contents=toContents(messages);let last;
 for(const model of models.slice(0,3)){
  for(let attempt=0;attempt<2;attempt++){
   try{
    const url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent?key='+encodeURIComponent(key);
    const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({contents,generationConfig:{temperature:0.2,maxOutputTokens:7000}}),signal:AbortSignal.timeout(90000)});
    log('[auto-director] Gemini '+(vision?'vision':'text')+' model='+model+' HTTP '+response.status);
    if(response.status===429||response.status>=500){last=new Error('Gemini HTTP '+response.status);if(response.status===429&&attempt===0){await sleep(900);continue;}break;}
    if(!response.ok){last=new Error('Gemini HTTP '+response.status+' '+(await response.text()).slice(0,240));break;}
    const data=await response.json(),text=(data.candidates?.[0]?.content?.parts||[]).map(p=>p.text||'').join('').trim();
    if(!text){last=new Error('Gemini returned empty content');break;}return{text,model};
   }catch(error){last=error;break;}
  }
 }
 throw last||new Error('All discovered Gemini models failed');
}

export async function callGeminiVisionOnce({apiKey,messages,log=()=>{}}) {
 const key=cleanKey(apiKey);if(!key)throw new Error('GEMINI_API_KEY missing');
 const models=await discoverGeminiModels(key,log);
 const model=models[0];if(!model)throw new Error('No discovered Gemini Flash/Flash-Lite model available');
 const contents=toContents(messages);
 const url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent?key='+encodeURIComponent(key);
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({contents,generationConfig:{temperature:0,maxOutputTokens:7000}}),signal:AbortSignal.timeout(45000)});
 log('[auto-director] Gemini vision QC single call model='+model+' HTTP '+response.status);
 if(!response.ok)throw new Error('Gemini vision QC HTTP '+response.status+' '+(await response.text()).slice(0,240));
 const data=await response.json(),text=(data.candidates?.[0]?.content?.parts||[]).map(p=>p.text||'').join('').trim();
 if(!text)throw new Error('Gemini vision QC returned empty content');
 return {text,model};
}
