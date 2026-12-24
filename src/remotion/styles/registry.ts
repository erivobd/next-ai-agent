import type React from 'react';
import type { ParamValue } from '../../parser/types';
import { PosterSceneRenderer } from '../templates/PosterTemplates';
import { EditorialSceneRenderer } from '../templates/EditorialTemplates';

export interface StyleRendererProps {
  templateId: string;
  params: Record<string, ParamValue>;
}

export interface EditingStyleDefinition {
  id: string;
  name: string;
  badge: string;
  description: string;
  codexSummary: string;
  SceneRenderer: React.FC<StyleRendererProps>;
}

export const EDITING_STYLES: EditingStyleDefinition[] = [
  {
    id: 'poster-collage',
    name: 'Poster Collage',
    badge: 'X401–X500',
    description: 'Red poster wall, taped cream paper cards, *highlighted* keywords, and rubber stamps.',
    codexSummary: 'X401, X402, X408, X415, X421, X427, X433, X448, X451, X452, X481, X496, X498, X500',
    SceneRenderer: PosterSceneRenderer,
  },
  {
    id: 'editorial-vox',
    name: 'Second Look Editorial',
    badge: 'E101–E199 / Vox',
    description: 'Dark slate grid, 3D-tilted clipping cards, animated yellow highlighter sweeps, and crimson accents.',
    codexSummary: 'E101, E102, E110, E111, E120, E130, E140, E199 (also supports X401–X500)',
    SceneRenderer: EditorialSceneRenderer,
  },
];

export function getStyleById(styleId?: string): EditingStyleDefinition {
  return EDITING_STYLES.find((s) => s.id === styleId) || EDITING_STYLES[0];
}
