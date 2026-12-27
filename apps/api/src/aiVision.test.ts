import { afterEach, describe, expect, it, vi } from 'vitest';

type VisionRequest = {
  model: string;
  response_format: { type: string };
  messages: Array<{
    role: string;
    content: string | Array<{
      type: string;
      text?: string;
      image_url?: { url: string };
    }>;
  }>;
};

function mockGroq(create: ReturnType<typeof vi.fn>) {
  vi.doMock('./config', () => ({
    config: {
      groqKey: 'test-only-key',
      groqVision: 'qwen/qwen3.8-27b',
      groqVisionFallback: 'qwen/qwen3.8-27b',
    },
  }));
  vi.doMock('./db', () => ({ store: {} }));
  vi.doMock('groq-sdk', () => ({
    default: class MockGroq {
      chat = { completions: { create } };
    },
  }));
}

async function loadParser(create: ReturnType<typeof vi.fn>) {
  vi.resetModules();
  mockGroq(create);
  const { aiParseBlueprint } = await import('./ai');
  return aiParseBlueprint;
}

async function parseWithMock(create: ReturnType<typeof vi.fn>, response: unknown) {
  create.mockResolvedValue(response);
  const aiParseBlueprint = await loadParser(create);
  return aiParseBlueprint(Buffer.from('blueprint image bytes'), 'image/png');
}

function extractionResponse() {
  return {
    choices: [{
      message: {
        content: JSON.stringify({
          floorCount: 10,
          floors: Array.from({ length: 10 }, (_, level) => ({
            level,
            name: level === 0 ? 'Ground' : `Floor ${level}`,
            confidence: 0.2,
          })),
          rooms: [],
          overallConfidence: 0.15,
          warnings: ['The blueprint is too unclear to identify rooms reliably.'],
        }),
      },
    }],
  };
}

describe('Groq blueprint vision request', () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock('./config');
    vi.doUnmock('./db');
    vi.doUnmock('groq-sdk');
  });

  it('sends a data-URL image in chat-completions content and preserves uncertain multi-floor results', async () => {
    const create = vi.fn();
    const result = await parseWithMock(create, extractionResponse());

    expect(result.source).toBe('groq');
    expect(result.extraction?.floorCount).toBe(10);
    expect(result.extraction?.floors).toHaveLength(10);
    expect(result.extraction?.rooms).toEqual([]);
    expect(result.warnings).toContain('No room boundaries could be identified clearly. You can add rooms manually or attach this image as a trace layer.');
    expect(create).toHaveBeenCalledTimes(1);

    const request = create.mock.calls[0]?.[0] as VisionRequest;
    expect(request.model).toBe('qwen/qwen3.8-27b');
    expect(request.response_format).toEqual({ type: 'json_object' });
    const userContent = request.messages.find((message) => message.role === 'user')?.content;
    expect(Array.isArray(userContent)).toBe(true);
    if (!Array.isArray(userContent)) throw new Error('Expected multimodal user content');
    expect(userContent.find((part) => part.type === 'image_url')?.image_url?.url)
      .toBe(`data:image/png;base64,${Buffer.from('blueprint image bytes').toString('base64')}`);
    expect(userContent.find((part) => part.type === 'text')?.text).toContain('DO NOT invent rooms');
  });

  it.each([
    [400, 'rejected the request (HTTP 400)'],
    [401, 'authentication failed (HTTP 401)'],
    [404, 'model was not found (HTTP 404)'],
    [429, 'rate limit was reached (HTTP 429)'],
  ])('returns a clear warning for Groq HTTP %i', async (status, expectedWarning) => {
    const create = vi.fn().mockRejectedValue(Object.assign(new Error('private provider detail'), { status }));
    const aiParseBlueprint = await loadParser(create);
    const result = await aiParseBlueprint(Buffer.from('blueprint image bytes'), 'image/png');
    const warningText = result.warnings.join(' ');

    expect(result.source).toBe('none');
    expect(warningText).toContain(expectedWarning);
    expect(warningText).not.toContain('private provider detail');
    expect(create).toHaveBeenCalledTimes(1);
  });
});