import { z } from 'zod';

export const roomTypeSchema = z.enum([
  'living',
  'bedroom',
  'kitchen',
  'bathroom',
  'dining',
  'study',
  'pooja',
  'balcony',
  'garage',
  'utility',
  'corridor',
  'porch',
]);

export const facingSchema = z.enum(['N', 'E', 'S', 'W']);
export const styleSchema = z.enum(['modern', 'minimalist', 'industrial', 'traditional', 'scandinavian', 'luxury']);
export const gradeSchema = z.enum(['basic', 'standard', 'premium', 'luxury']);

export const generateInputSchema = z.object({
  plotWidth: z.number().min(4).max(80),
  plotDepth: z.number().min(4).max(80),
  floors: z.number().int().min(1).max(4),
  bhk: z.number().int().min(0).max(6),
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
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8).max(72).regex(/[A-Z]/, 'upper').regex(/[a-z]/, 'lower').regex(/[0-9]/, 'digit'),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(72),
});

export const forgotSchema = z.object({ email: z.string().email() });
export const resetSchema = z.object({ token: z.string().min(10), password: registerSchema.shape.password });

export const aiRectSchema = z.object({
  floors: z.number().int().min(1).max(4).optional(),

  rooms: z.array(z.object({
    type: roomTypeSchema,
    name: z.string().optional(),
    x: z.number(),
    y: z.number(),
    w: z.number().positive(),
    h: z.number().positive(),
    floor: z.number().int().min(1).max(4).default(1),
  })).min(1).max(100),
});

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
