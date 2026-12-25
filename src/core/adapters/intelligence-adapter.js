import {
  GEMINI_MODELS,
  parseNaturalInput,
  sliceIntoMicroSteps,
  parseBrainDump,
  designRealisticDay,
  recalibrateRemainingDay,
  runLocalGuideEngine,
  testCloudConnection,
  askMorviaGuide
} from '../intelligence.js';

/** Clean IntelligenceAdapter interface for offline/cloud AI parity. */
export const intelligenceAdapter = {
  GEMINI_MODELS,
  parseNaturalInput,
  sliceIntoMicroSteps,
  parseBrainDump,
  designRealisticDay,
  recalibrateRemainingDay,
  runLocalGuideEngine,
  testCloudConnection,
  ask: askMorviaGuide
};
