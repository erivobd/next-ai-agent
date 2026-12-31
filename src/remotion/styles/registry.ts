import React from 'react';
import type { ParamValue } from '../../parser/types';
import { EditorialSceneRenderer, BizGistSceneRenderer } from '../templates/EditorialTemplates';
import { PosterSceneRenderer } from '../templates/PosterTemplates';
import { createProThemeRenderer } from '../templates/ProThemeTemplates';

export interface StyleRendererProps { templateId: string; params: Record<string, ParamValue>; mediaSrc?: string; styleId?: string; }
export interface EditingStyleDefinition {
  id: string; name: string; badge: string; description: string; codexSummary: string;
  SceneRenderer: React.FC<StyleRendererProps>;
}
const editorial = (id: string): React.FC<StyleRendererProps> => (props) => React.createElement(EditorialSceneRenderer, { ...props, styleId: id });
export const EDITING_STYLES: EditingStyleDefinition[] = [
 {id:'bizgist-editorial',name:'বিজগিস্ট ডকু',badge:'Flagship Editorial',description:'Cinematic full-bleed documentary with archival labels, data graphics and bold Bengali headlines.',codexSummary:'BizGist flagship editorial documentary language',SceneRenderer:BizGistSceneRenderer},
 {id:'ki-keno-kivabe',name:'কি কেন কিভাবে',badge:'Journalistic Bengali',description:'Dark-blue editorial maps, literal verified B-roll, restrained Bengali lower-thirds, archival paper evidence and clean documentary sound design.',codexSummary:'Ki Keno Kivabe journalistic Bengali documentary style',SceneRenderer:editorial('ki-keno-kivabe')},
 {id:'vox-editorial',name:'ভক্স এডিটোরিয়াল',badge:'Editorial',description:'Warm dark editorial scrim, animated yellow highlighter and restrained lower-third.',codexSummary:'Vox / Johnny Harris inspired editorial documentary language',SceneRenderer:editorial('vox-editorial')},
 {id:'lemmino-noir',name:'লেমিনো নোয়ার',badge:'Cinematic Noir',description:'2.39:1 letterbox, thin tracked typography, hypnotic drift and 35mm grain.',codexSummary:'LEMMiNO / ColdFusion inspired cinematic documentary language',SceneRenderer:editorial('lemmino-noir')},
 {id:'magnates-cinema',name:'ম্যাগনেটস সিনেমা',badge:'Dark Gold',description:'High-contrast gold and crimson, bold stat callouts and punchy zoom cuts.',codexSummary:'MagnatesMedia / James Jani inspired business documentary language',SceneRenderer:editorial('magnates-cinema')},
 {id:'kurz-motion',name:'কুর্জ মোশন',badge:'Motion Graphics',description:'Midnight indigo, translucent glass information bars and spring accents.',codexSummary:'Kurzgesagt / Neo inspired motion explainer language',SceneRenderer:editorial('kurz-motion')},
 {id:'fern-investigative',name:'ফার্ন থ্রিলার',badge:'Investigative',description:'Midnight teal, amber dossier framing, scanline texture and tense push-in.',codexSummary:'Fern / Barely Sociable inspired investigative documentary language',SceneRenderer:editorial('fern-investigative')},
 {id:'second-look-classic',name:'ক্লিন বাংলা ডকু',badge:'Clean Documentary',description:'Full-bleed footage, subtle gradient, white headline and amber subtext.',codexSummary:'Clean modern Bengali documentary language',SceneRenderer:editorial('second-look-classic')},
 {id:'poster-collage',name:'Poster Collage',badge:'Graphic',description:'Poster collage graphics for legacy projects.',codexSummary:'Legacy X401–X500 graphic language',SceneRenderer:PosterSceneRenderer},
 {id:'dark-tech',name:'Dark Tech / AI',badge:'Cyber Grid',description:'Deep dark canvas with cyan technology accents.',codexSummary:'Legacy technology theme',SceneRenderer:createProThemeRenderer('dark-tech')},
];
export function getStyleById(styleId?: string): EditingStyleDefinition {
 const id = styleId === 'documentary-pro' ? 'second-look-classic' : styleId;
 return EDITING_STYLES.find((s)=>s.id===id)||EDITING_STYLES[0];
}
