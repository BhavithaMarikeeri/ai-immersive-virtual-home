import { describe, expect, it } from 'vitest';
import {
  config,
  DEFAULT_GROQ_VISION_FALLBACK_MODEL,
  DEFAULT_GROQ_VISION_MODEL,
} from './config';

describe('Groq Vision model configuration', () => {
  it('defaults the primary and fallback to the documented Qwen vision model', () => {
    expect(DEFAULT_GROQ_VISION_MODEL).toBe('qwen/qwen3.8-27b');
    expect(DEFAULT_GROQ_VISION_FALLBACK_MODEL).toBe('qwen/qwen3.8-27b');
    expect(config.groqVision).toBe('qwen/qwen3.8-27b');
    expect(config.groqVisionFallback).toBe('qwen/qwen3.8-27b');
  });
});