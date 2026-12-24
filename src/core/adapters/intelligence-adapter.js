import {
  parseNaturalInput,
  sliceIntoMicroSteps,
  parseBrainDump,
  designRealisticDay,
  recalibrateRemainingDay,
  askMorviaGuide
} from '../intelligence.js';

/** Clean IntelligenceAdapter interface for offline/cloud AI parity. */
export const intelligenceAdapter = {
  parseNaturalInput,
  sliceIntoMicroSteps,
  parseBrainDump,
  designRealisticDay,
  recalibrateRemainingDay,
  ask: askMorviaGuide
};
