import React from 'react';
import {Composition, staticFile} from 'remotion';
import {Walk, Timeline} from './Walk';

const font = new FontFace('Pretendard', `url(${staticFile('fonts/pretendard-variable-1.3.9.woff2')}) format('woff2')`, {weight: '45 920'});
document.fonts.add(font);
font.load().catch(() => {});

const empty = {fps: 60, duration: 1, layout: 'desktop', brand: 'DalloPay', accent: '#9cc5ff', clips: {}, scenes: [], captions: [], subs: [], voice: [], sfx: []} as unknown as Timeline;

export const Root: React.FC = () => (
  <Composition id="Walk" component={({tl}: {tl: Timeline}) => <Walk tl={tl} />} width={1920} height={1080} fps={60} durationInFrames={60}
    defaultProps={{tl: empty}}
    calculateMetadata={({props}) => ({durationInFrames: Math.round(props.tl.duration * props.tl.fps), fps: props.tl.fps})} />
);
