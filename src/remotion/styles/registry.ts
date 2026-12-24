import type React from 'react';
import type { ParamValue } from '../../parser/types';
import { EditorialSceneRenderer } from '../templates/EditorialTemplates';
import { PosterSceneRenderer } from '../templates/PosterTemplates';
import { createProThemeRenderer } from '../templates/ProThemeTemplates';

export interface StyleRendererProps { templateId: string; params: Record<string, ParamValue>; mediaSrc?: string; }
export interface EditingStyleDefinition {
  id: string; name: string; badge: string; description: string; codexSummary: string;
  SceneRenderer: React.FC<StyleRendererProps>;
}
export const EDITING_STYLES: EditingStyleDefinition[] = [
 {id:'documentary-pro',name:'Documentary Pro',badge:'Video + AI + Motion',description:'Crimson-on-obsidian documentary editorial look with archival layouts, highlighter sweeps, and cinematic motion.',codexSummary:'D01, D02, D03, D05, D06 and X401–X500 documentary scene language',SceneRenderer:EditorialSceneRenderer},
 {id:'poster-collage',name:'Poster Collage',badge:'X401–X500',description:'Red halftone poster wall, taped cream cards, *highlighted* keywords, and rubber stamps.',codexSummary:'X401, X402, X408, X415, X421, X427, X433, X448, X451, X452, X481, X496, X498, X500',SceneRenderer:PosterSceneRenderer},
 {id:'editorial-vox',name:'Second Look Editorial',badge:'Vox / Archival',description:'Dark slate grid, 3D-tilted clipping cards, animated yellow highlighter sweeps, and crimson accents.',codexSummary:'E101, E102, E110, E111, E120, E130, E140, E199 (also supports X401–X500)',SceneRenderer:EditorialSceneRenderer},
 {id:'dark-tech',name:'Dark Tech / AI Explainer',badge:'Cyber Grid',description:'Deep dark canvas, glowing cyan grid, glassmorphic cards, and crisp tech highlights.',codexSummary:'Universal X401–X500 & E101–E199 codes',SceneRenderer:createProThemeRenderer('dark-tech')},
 {id:'minimal-swiss',name:'Minimal Swiss',badge:'Clean Grid',description:'Gallery off-white background, sharp geometry, bold black typography, and Swiss red accent.',codexSummary:'Universal X401–X500 & E101–E199 codes',SceneRenderer:createProThemeRenderer('minimal-swiss')},
 {id:'neon-cyber',name:'Neon Cyber',badge:'Electric Glow',description:'Deep violet-black backdrop with magenta-cyan neon borders and high-contrast energy.',codexSummary:'Universal X401–X500 & E101–E199 codes',SceneRenderer:createProThemeRenderer('neon-cyber')},
 {id:'newspaper-archive',name:'Newspaper Archive',badge:'Broadsheet',description:'Vintage sepia newsprint, double-line ink borders, crimson accents, and documentary feel.',codexSummary:'Universal X401–X500 & E101–E199 codes',SceneRenderer:createProThemeRenderer('newspaper-archive')},
 {id:'kinetic-gold',name:'Kinetic Gold',badge:'Luxury Dark',description:'Obsidian dark canvas with warm metallic gold borders and refined editorial pacing.',codexSummary:'Universal X401–X500 & E101–E199 codes',SceneRenderer:createProThemeRenderer('kinetic-gold')},
 {id:'chalkboard-edu',name:'Chalkboard Explainer',badge:'Education',description:'Emerald chalkboard texture, dashed chalk frames, and warm yellow teaching highlights.',codexSummary:'Universal X401–X500 & E101–E199 codes',SceneRenderer:createProThemeRenderer('chalkboard-edu')},
 {id:'whiteboard-clean',name:'Whiteboard Studio',badge:'Marker Look',description:'Bright dotted whiteboard with bold indigo drop shadows and snappy explainer cards.',codexSummary:'Universal X401–X500 & E101–E199 codes',SceneRenderer:createProThemeRenderer('whiteboard-clean')},
 {id:'kinetic-pop',name:'Creator Kinetic Pop',badge:'Shorts Viral',description:'Vibrant indigo-purple gradient, chunky bordered pop cards, and punchy orange accents.',codexSummary:'Universal X401–X500 & E101–E199 codes',SceneRenderer:createProThemeRenderer('kinetic-pop')},
];
export function getStyleById(styleId?: string): EditingStyleDefinition {
 return EDITING_STYLES.find((s)=>s.id===styleId)||EDITING_STYLES[0];
}
