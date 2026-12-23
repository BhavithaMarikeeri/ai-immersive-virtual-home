
import { createHash } from 'node:crypto';
import {
  aiRectSchema,
  analysePlan,
  applyCommand,
  commandReply,
  estimateCost,
  generateInputSchema,
  generatePlan,
  parseCommand,
  rectsToPlan,
  validatePlan,
  type GenerateInput,
  type PlanDocument,
} from '@aih/shared';
import { config } from './config';
import { store } from './db';

const memory = new Map<string, unknown>();

function hashKey(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

async function cached<T>(key: string, compute: () => Promise<T>): Promise<T> {
  if (memory.has(key)) return memory.get(key) as T;
  const hit = await store.find<{ id: string; value: T }>(
    'cache',
    (row) => row.id === key || (row as { key?: string }).key === key,
  );
  if (hit?.value) {
    memory.set(key, hit.value);
    return hit.value;
  }
  const value = await compute();
  memory.set(key, value);
  await store.insert('cache', { id: key, key, value, at: new Date().toISOString() });
  return value;
}

async function groqJson(prompt: string, model = config.groqModel): Promise<unknown | null> {
  if (!config.groqKey) return null;
  const Groq = (await import('groq-sdk')).default;
  const client = new Groq({ apiKey: config.groqKey });
  let last = '';

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await client.chat.completions.create({
        model,
        temperature: 0.2,
        max_tokens: 900,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Reply with strict JSON only. No markdown.' },
          { role: 'user', content: prompt },
        ],
      });

      last = res.choices[0]?.message?.content ?? '';
      return JSON.parse(last) as unknown;
    } catch {
      last = '';
    }
  }

  return last ? null : null;
}

export function offlineBadge(): boolean {
  return !config.groqKey;
}

export async function aiGeneratePlan(
  input: GenerateInput,
): Promise<{ plan: PlanDocument; source: 'groq' | 'rules' }> {
  const parsed = generateInputSchema.parse(input);
  const key = hashKey({ op: 'plan', parsed, model: config.groqModel });

  return cached(key, async () => {
    const raw = await groqJson(
      `Design a single-floor rectangular house tiled inside ${parsed.plotWidth}m by ${parsed.plotDepth}m. BHK ${parsed.bhk}. Facing ${parsed.facing}. Vastu ${parsed.vastu}. Return {"rooms":[{"type":"living|bedroom|kitchen|bathroom|dining|study|pooja|utility","x":0,"y":0,"w":1,"h":1}]} in meters. Rooms must not overlap and should cover the plot. y=0 is south.`,
    );

    const checked = aiRectSchema.safeParse(raw);

    if (checked.success) {
      const plan = rectsToPlan(checked.data.rooms, parsed);
      const report = validatePlan(plan);

      if (report.ok) {
        return { plan, source: 'groq' as const };
      }

      // Reject an invalid AI-generated layout and use the rules engine.
      return { plan: generatePlan(parsed), source: 'rules' as const };
    }

    return { plan: generatePlan(parsed), source: 'rules' as const };
  });
}

export async function aiFurnish(plan: PlanDocument): Promise<PlanDocument> {
  const { furnishPlan } = await import('@aih/shared');
  return furnishPlan({ ...plan, furniture: [] });
}

export async function aiAnalyse(plan: PlanDocument) {
  const report = analysePlan(plan);
  const cost = estimateCost(plan);

  return {
    report,
    cost,
    source: config.groqKey ? 'groq+rules' : 'rules',
  };
}

export async function aiPalette(
  style: string,
  mood: string,
): Promise<{ colors: string[]; materials: string[]; note: string; source: string }> {
  const fallback = {
    calm: ['#F4EFE4', '#B7C4B2', '#E7E2DC', '#1F6F6A'],
    energetic: ['#F4EFE4', '#E39B7A', '#1C2838', '#E8B86D'],
    warm: ['#F3E6D0', '#C46A45', '#8C3A32', '#E6D3A3'],
    luxury: ['#E8E2D6', '#C6A15B', '#1C2838', '#F7F4EE'],
    nature: ['#F6F3EE', '#6E8F62', '#C4A574', '#E4D5C3'],
  };

  const colors = fallback[mood as keyof typeof fallback] ?? fallback.calm;

  const raw = await groqJson(
    `Interior palette JSON {"colors":["#hex"],"materials":["oak"],"note":"short"} for style ${style} mood ${mood} in Bengaluru.`,
  );

  if (raw && typeof raw === 'object' && raw && 'colors' in raw) {
    const body = raw as {
      colors?: string[];
      materials?: string[];
      note?: string;
    };

    return {
      colors: body.colors ?? colors,
      materials: body.materials ?? ['oak', 'linen'],
      note: body.note ?? 'Groq palette',
      source: 'groq',
    };
  }

  return {
    colors,
    materials: ['oak', 'linen', 'limewash'],
    note: `${style} ${mood} palette from the offline engine`,
    source: 'rules',
  };
}

export async function aiChat(
  message: string,
  plan: PlanDocument,
  lang: 'en' | 'kn',
): Promise<{
  text: string;
  plan: PlanDocument;
  command: ReturnType<typeof parseCommand>;
}> {
  const command = parseCommand(message);

  // Start with the original plan.
  let next = plan;
  let text = commandReply(command, lang);

  if (command) {
    // Apply the requested deterministic plan command.
    const candidate = applyCommand(plan, command);

    // Validate the edited plan before accepting it.
    const report = validatePlan(candidate);

    if (report.ok) {
      next = candidate;
    } else {
      // Keep the original plan when the edit creates an invalid layout.
      next = plan;

      const issueSummary = report.issues
        .slice(0, 3)
        .join('; ');

      text = lang === 'kn'
        ? `ಈ ಬದಲಾವಣೆಯಿಂದ ವಿನ್ಯಾಸದಲ್ಲಿ ಸಮಸ್ಯೆ ಉಂಟಾಗುತ್ತದೆ. ಮೂಲ ವಿನ್ಯಾಸವನ್ನು ಉಳಿಸಲಾಗಿದೆ. ಸಮಸ್ಯೆಗಳು: ${issueSummary}`
        : `I couldn't apply that change because it would make the floor plan invalid. Your original design has been preserved. Issues: ${issueSummary}`;
    }
  }

  // Use Groq for conversational questions that are not plan commands.
  if (config.groqKey && !command) {
    const raw = await groqJson(
      `You are a concise interior architect. Plan name ${plan.name}, rooms ${plan.rooms.map((r) => r.name).join(', ')}. User: ${message}. Return {"reply":"string"}`,
    );

    if (raw && typeof raw === 'object' && raw && 'reply' in raw) {
      text = String((raw as { reply: string }).reply);
    }
  }

  return { text, plan: next, command };
}

export async function aiAccessibility(plan: PlanDocument) {
  const report = analysePlan(plan);

  return {
    score: report.accessibility,
    issues: report.issues,
    suggestions: report.suggestions.filter(
      (s) => s.command?.type === 'widen-doors' || s.title.toLowerCase().includes('door'),
    ),
  };
}
