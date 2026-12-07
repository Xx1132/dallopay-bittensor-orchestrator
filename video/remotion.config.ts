// Remotion CLI defaults for the orchestrator film. Render settings (H.264, 60 fps, AAC) are explicit in scripts/render.mjs.
import {Config} from '@remotion/cli/config';

// Lossless PNG frames (sharp UI text), encoded to BT.709 limited range.
Config.setVideoImageFormat('png');
Config.setColorSpace('bt709');
Config.setOverwriteOutput(true);
Config.setConcurrency(4);
