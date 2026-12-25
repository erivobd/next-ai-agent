export interface SrtWord {
  index: number;
  start: number;
  end: number;
  text: string;
}

export type ParamValue = string | number | boolean | string[] | Record<string, unknown>;

export interface SceneVariant {
  templateId: string;
  params: Record<string, ParamValue>;
  mediaPath?: string;
}

export interface LoomScene {
  id: string;
  startSec: number;
  endSec: number;
  templateId: string;
  params: Record<string, ParamValue>;
  mediaPath?: string;
  alt?: SceneVariant;
  useAlt?: boolean;
}

export interface NeedAsset {
  kind: 'logo' | 'image';
  target: string;
  description: string;
}

export interface ParsedLoomProject {
  projectId: string;
  words: SrtWord[];
  scenes: LoomScene[];
  needs: NeedAsset[];
  durationSec: number;
  errors: string[];
}

export interface RichTextSegment {
  text: string;
  highlight: boolean;
}

export interface ParsedListItem {
  icon?: string;
  label: string;
  atSec?: number;
}