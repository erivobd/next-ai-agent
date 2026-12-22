import React from "react";
import { Composition } from "remotion";
import { Documentary, getSceneCount } from "./Documentary";

export type DocumentaryProps = {
  topic: string;
  script: string;
  channelName?: string;
};

const defaultProps: DocumentaryProps = {
  topic: "The hidden world beneath the ocean",
  script: "A vast world remains hidden beneath the ocean. Scientists continue to explore its mysteries.",
  channelName: "Next AI Documentary",
};

export const Root: React.FC = () => (
  <Composition
    id="Documentary"
    component={Documentary}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={150 + getSceneCount(defaultProps.script) * 150}
    defaultProps={defaultProps}
    calculateMetadata={({ props }) => ({
      durationInFrames: 150 + getSceneCount(props.script) * 150,
    })}
  />
);
