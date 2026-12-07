import React from 'react';
import {Composition} from 'remotion';
import {Film} from './Film';
import {FPS, TOTAL} from './timeline';

export const Root: React.FC = () => (
  <Composition id="OrchestratorFilm" component={Film} width={1920} height={1080} fps={FPS} durationInFrames={TOTAL} />
);
