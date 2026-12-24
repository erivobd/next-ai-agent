import type React from 'react';
import type { ParamValue } from '../../parser/types';
import { PosterSceneRenderer } from '../templates/PosterTemplates';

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
];

export function getStyleById(styleId?: string): EditingStyleDefinition {
  return EDITING_STYLES.find((s) => s.id === styleId) || EDITING_STYLES[0];
}
