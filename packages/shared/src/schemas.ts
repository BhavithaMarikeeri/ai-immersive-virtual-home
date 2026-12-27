import { z } from 'zod';

/** Configurable default maximum number of floors supported across the platform. */
export const MAX_FLOORS = 10;

export const roomTypeSchema = z.enum([
  'living', 'bedroom', 'kitchen', 'bathroom', 'dining', 'study', 'pooja', 'balcony', 'porch','garage', 'utility', 'corridor',
]);

export const facingSchema = z.enum(['N', 'E', 'S', 'W']);
export const orientationSchema = z.enum(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);
export const styleSchema = z.enum([
  'modern', 'contemporary', 'minimalist', 'industrial', 'traditional', 'scandinavian', 'mediterranean', 'luxury',
]);
export const gradeSchema = z.enum(['basic', 'standard', 'premium', 'luxury']);

export const generateInputSchema = z.object({
  plotWidth: z.number().min(4).max(120),
  plotDepth: z.number().min(4).max(120),
  floors: z.number().int().min(1).max(MAX_FLOORS),
  bhk: z.number().int().min(0).max(8),
  facing: facingSchema,
  vastu: z.boolean(),
  budget: z.number().min(0),
  terrace: z.boolean().optional(),
  style: styleSchema.optional(),
  grade: gradeSchema.optional(),
  region: z.string().min(2).max(40).optional(),
  name: z.string().min(1).max(80).optional(),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Enter a valid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72)
    .regex(/[A-Z]/, 'Password needs an uppercase letter')
    .regex(/[a-z]/, 'Password needs a lowercase letter')
    .regex(/[0-9]/, 'Password needs a number'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required').max(72),
});

export const forgotSchema = z.object({ email: z.string().trim().email('Enter a valid email address') });
export const resetSchema = z.object({ token: z.string().min(10, 'Invalid reset token'), password: registerSchema.shape.password });

export const aiRectSchema = z.object({
  floors: z.number().int().min(1).max(MAX_FLOORS).optional(),
  rooms: z.array(z.object({
    type: roomTypeSchema,
    name: z.string().optional(),
    x: z.number(),
    y: z.number(),
    w: z.number().positive(),
    h: z.number().positive(),
    floor: z.number().int().min(0).max(MAX_FLOORS - 1).optional(),
  })).min(1).max(120),
});

const vec2Schema = z.object({ x: z.number().finite(), y: z.number().finite() });

export const planDocumentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  plot: z.object({ width: z.number().positive().max(200), depth: z.number().positive().max(200) }),
  floors: z.array(z.object({
    level: z.number().int().min(0).max(MAX_FLOORS - 1),
    name: z.string(),
    elevation: z.number().finite(),
    height: z.number().positive().max(12),
  })).min(1).max(MAX_FLOORS),
  rooms: z.array(z.object({
    id: z.string().min(1),
    name: z.string(),
    type: roomTypeSchema,
    polygon: z.array(vec2Schema).min(3),
    floor: z.number().int().min(0).max(MAX_FLOORS - 1),
  }).passthrough()),
  walls: z.array(z.object({ id: z.string().min(1), a: vec2Schema, b: vec2Schema, floor: z.number().int() }).passthrough()),
  openings: z.array(z.object({ id: z.string().min(1), wallId: z.string().min(1), kind: z.enum(['door', 'window']) }).passthrough()),
  furniture: z.array(z.object({ id: z.string().min(1) }).passthrough()),
}).passthrough();

export const blueprintRoomSchema = z.object({
  name: z.string().trim().min(1).max(60),
  type: roomTypeSchema,
  floor: z.number().int().min(0).max(MAX_FLOORS - 1).default(0),
  x: z.number().finite().min(0),
  y: z.number().finite().min(0),
  w: z.number().finite().positive(),
  h: z.number().finite().positive(),
  confidence: z.number().min(0).max(1).default(0.5),
  dimensionLabel: z.string().max(40).optional(),
  connectedTo: z.array(z.string()).optional(),
  notes: z.string().max(160).optional(),
});

export const blueprintExtractionSchema = z.object({
  floorCount: z.number().int().min(1).max(MAX_FLOORS).default(1),
  orientation: z.enum(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'unknown']).default('unknown'),
  unit: z.enum(['m', 'ft', 'unknown']).default('m'),
  estimatedPlotWidthM: z.number().finite().positive().max(150).optional(),
  estimatedPlotDepthM: z.number().finite().positive().max(150).optional(),
  defaultWallThicknessM: z.number().finite().min(0.08).max(0.6).optional(),
  floors: z.array(z.object({
    level: z.number().int().min(0).max(MAX_FLOORS - 1),
    name: z.string().min(1).max(40),
    heightM: z.number().finite().min(2).max(8).optional(),
    confidence: z.number().min(0).max(1).default(0.5),
    notes: z.string().max(160).optional(),
  })).default([]),
  rooms: z.array(blueprintRoomSchema).max(150).default([]),
  walls: z.array(z.object({
    floor: z.number().int().min(0).max(MAX_FLOORS - 1).default(0),
    a: vec2Schema,
    b: vec2Schema,
    thicknessM: z.number().finite().min(0.05).max(0.6).optional(),
    isExterior: z.boolean().optional(),
  })).max(300).optional(),
  openings: z.array(z.object({
    floor: z.number().int().min(0).max(MAX_FLOORS - 1).default(0),
    kind: z.enum(['door', 'window']),
    x: z.number().finite(),
    y: z.number().finite(),
    widthM: z.number().finite().min(0.3).max(6).optional(),
    heightM: z.number().finite().min(0.3).max(4).optional(),
    sillM: z.number().finite().min(0).max(2.5).optional(),
    connectsRooms: z.array(z.string()).optional(),
  })).max(200).optional(),
  stairs: z.array(z.object({
    floor: z.number().int().min(0).max(MAX_FLOORS - 1).default(0),
    x: z.number().finite().min(0),
    y: z.number().finite().min(0),
    w: z.number().finite().positive().max(8),
    d: z.number().finite().positive().max(12),
    direction: facingSchema.optional(),
    steps: z.number().int().min(4).max(32).optional(),
  })).max(30).optional(),
  balconies: z.array(z.object({
    floor: z.number().int().min(0).max(MAX_FLOORS - 1).default(0),
    name: z.string().max(40).optional(),
    x: z.number().finite().min(0),
    y: z.number().finite().min(0),
    w: z.number().finite().positive(),
    h: z.number().finite().positive(),
  })).max(40).optional(),
  connections: z.array(z.object({
    floor: z.number().int().min(0).max(MAX_FLOORS - 1).default(0),
    fromRoom: z.string(),
    toRoom: z.string(),
    kind: z.enum(['door', 'opening', 'stair']).optional(),
  })).max(200).optional(),
  overallConfidence: z.number().min(0).max(1).default(0.5),
  warnings: z.array(z.string().max(240)).default([]),
});

export type BlueprintExtraction = z.infer<typeof blueprintExtractionSchema>;
export type BlueprintRoom = z.infer<typeof blueprintRoomSchema>;

export const prefsSchema = z.object({
  lang: z.enum(['en', 'kn']).optional(),
  theme: z.enum(['dark', 'light']).optional(),
  units: z.enum(['metric', 'imperial']).optional(),
  reducedMotion: z.boolean().optional(),
  graphics: z.enum(['low', 'medium', 'high']).optional(),
});

export const projectPatchSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  tags: z.array(z.string().max(24)).max(12).optional(),
  favourite: z.boolean().optional(),
  isPublic: z.boolean().optional(),
  thumbnail: z.string().max(2_000_000).optional(),
});
