import mongoose, { Schema } from 'mongoose';

const opts = { timestamps: false, versionKey: false as const };

function model(name: string, shape: Record<string, unknown>) {
  const schema = new Schema({ _id: { type: String }, ...shape }, { ...opts, strict: false });
  return mongoose.models[name] ?? mongoose.model(name, schema, name.toLowerCase());
}

export const UserModel = model('User', {
  name: String,
  email: { type: String, unique: true, index: true },
  passwordHash: String,
  role: { type: String, index: true },
  prefs: Schema.Types.Mixed,
  createdAt: String,
  failedLogins: Number,
  lockedUntil: String,
  resetTokenHash: String,
  resetExpires: String,
});

export const RefreshModel = model('RefreshToken', {
  userId: { type: String, index: true },
  tokenHash: { type: String, index: true },
  expiresAt: String,
  createdAt: String,
});

export const ProjectModel = model('Project', {
  userId: { type: String, index: true },
  project_name: String,
  created_at: String,
  last_modified: String,
  tags: [String],
  favourite: Boolean,
  thumbnail: String,
  shareToken: { type: String, index: true },
  isPublic: Boolean,
  likes: Number,
  budget: Number,
  location: Schema.Types.Mixed,
  style: String,
  versions: Schema.Types.Mixed,
  plan: Schema.Types.Mixed,
});

export const FloorPlanModel = model('FloorPlan', {
  projectId: { type: String, index: true },
  layout_data: Schema.Types.Mixed,
  dimensions: Schema.Types.Mixed,
  version: Number,
});

export const RoomModel = model('Room', {
  planId: { type: String, index: true },
  projectId: { type: String, index: true },
  room_name: String,
  room_type: String,
  area: Number,
  polygon: Schema.Types.Mixed,
  floorLevel: Number,
  materials: Schema.Types.Mixed,
});

export const FurnitureModel = model('Furniture', {
  roomId: { type: String, index: true },
  projectId: { type: String, index: true },
  catalogId: String,
  name: String,
  category: String,
  dimensions: Schema.Types.Mixed,
  position: Schema.Types.Mixed,
  rotation: Number,
  scale: Schema.Types.Mixed,
  material: String,
  price: Number,
});

export const CatalogModel = model('CatalogItem', {
  sku: { type: String, unique: true },
  name: String,
  category: { type: String, index: true },
  dimensions: Schema.Types.Mixed,
  price: Number,
  materials: [String],
  glbUrl: String,
  styleTags: [String],
  procedural: String,
  color: String,
  nameKn: String,
});

export const SimulationModel = model('Simulation', {
  projectId: { type: String, index: true },
  scenario_type: String,
  parameter_set: Schema.Types.Mixed,
  result: Schema.Types.Mixed,
  createdAt: String,
});

export const AnalysisModel = model('DesignAnalysis', {
  projectId: { type: String, index: true },
  space_efficiency: Number,
  sunlight_score: Number,
  accessibility_score: Number,
  cost_estimate: Number,
  analysis_date: String,
  details: Schema.Types.Mixed,
});

export const RecommendationModel = model('Recommendation', {
  analysisId: { type: String, index: true },
  design_option: String,
  material_suggestion: String,
  cost_range: String,
  rating: Number,
  applied: Boolean,
});

export const CommentModel = model('Comment', {
  projectId: { type: String, index: true },
  userId: String,
  author: String,
  text: String,
  createdAt: String,
});

export const LikeModel = model('Like', {
  projectId: { type: String, index: true },
  userId: String,
});

export const AuditModel = model('AuditLog', {
  userId: String,
  action: String,
  at: String,
  meta: Schema.Types.Mixed,
});

export const RateModel = model('CostRate', {
  region: String,
  grade: String,
  ratePerSqft: Number,
});

export const CacheModel = model('AiCache', {
  key: { type: String, unique: true },
  value: Schema.Types.Mixed,
  at: String,
});

export const MONGO_MODELS = {
  users: UserModel,
  refresh: RefreshModel,
  projects: ProjectModel,
  floorplans: FloorPlanModel,
  rooms: RoomModel,
  furniture: FurnitureModel,
  catalog: CatalogModel,
  simulations: SimulationModel,
  analyses: AnalysisModel,
  recommendations: RecommendationModel,
  comments: CommentModel,
  likes: LikeModel,
  audit: AuditModel,
  rates: RateModel,
  cache: CacheModel,
} as const;
