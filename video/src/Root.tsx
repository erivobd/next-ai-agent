import React from "react";
import { Composition } from "remotion";
import { Documentary, getSceneCount } from "./Documentary";

export type SubtitleCue = {
  start: number;
  end: number;
  text: string;
};

export type DocumentaryProps = {
  topic: string;
  script: string;
  channelName?: string;
  voiceoverFile?: string;
  musicFile?: string;
  footageFile?: string;
  imageFile?: string;
  audioDurationSeconds?: number;
  subtitles?: SubtitleCue[];
  subtitleLanguage?: string;
};

const defaultProps: DocumentaryProps = {
  topic: "The hidden world beneath the ocean",
  script: "A vast world remains hidden beneath the ocean. Scientists continue to explore its mysteries.",
  channelName: "Next AI Documentary",
};

const getDuration = (props: DocumentaryProps) =>
  props.audioDurationSeconds && props.audioDurationSeconds > 0
    ? Math.max(150, Math.ceil(props.audioDurationSeconds * 30))
    : 150 + getSceneCount(props.script) * 150;

export const Root: React.FC = () => (
  <Composition
    id="Documentary"
    component={Documentary}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={getDuration(defaultProps)}
    defaultProps={defaultProps}
    calculateMetadata={({ props }) => ({
      durationInFrames: getDuration(props as DocumentaryProps),
    })}
  />
);
