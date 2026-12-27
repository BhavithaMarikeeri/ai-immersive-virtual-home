export type Role = 'user' | 'designer' | 'admin';
export type Lang = 'en' | 'kn';
export type ThemeMode = 'dark' | 'light';
export type UnitSystem = 'metric' | 'imperial';
export type Facing = 'N' | 'E' | 'S' | 'W';
export type Grade = 'basic' | 'standard' | 'premium' | 'luxury';
export type StyleName =
  | 'modern'
  | 'contemporary'
  | 'minimalist'
  | 'industrial'
  | 'traditional'
  | 'scandinavian'
  | 'mediterranean'
  | 'luxury';
export type RoofType = 'flat' | 'gable' | 'hip';
export type RoomType =
  | 'living'
  | 'bedroom'
  | 'kitchen'
  | 'bathroom'
  | 'dining'
  | 'study'
  | 'pooja'
  | 'balcony'
  | 'garage'
  | 'utility'
  | 'corridor'
  | 'porch';

export interface Vec2 {
  x: number;
  y: number;
}

export interface FloorSpec {
  level: number;
  name: string;
  elevation: number;
  height: number;
}

export interface Wall {
  id: string;
  a: Vec2;
  b: Vec2;
  thickness: number;
  height: number;
  floor: number;
  base: number;
  kind: 'wall' | 'railing';
  manual: boolean;
  roomIds: string[];
  normal: Vec2;
}

export interface Opening {
  id: string;
  wallId: string;
  kind: 'door' | 'window';
  offset: number;
  width: number;
  height: number;
  sill: number;
  swing: 'left' | 'right';
  entrance?: boolean;
}

export interface RoomMaterials {
  wall: string;
  floor: string;
  ceiling: string;
}

export interface Room {
  id: string;
  name: string;
  nameKn: string;
  type: RoomType;
  polygon: Vec2[];
  floor: number;
  materials: RoomMaterials;
}

export interface Stair {
  id: string;
  x: number;
  y: number;
  w: number;
  d: number;
  floor: number;
  steps: number;
  direction: Facing;
}

export interface Column {
  id: string;
  x: number;
  y: number;
  size: number;
  floor: number;
}

export interface PlanLabel {
  id: string;
  x: number;
  y: number;
  text: string;
  floor: number;
}

export interface DimensionMark {
  id: string;
  a: Vec2;
  b: Vec2;
  floor: number;
}

export interface FurnitureInst {
  id: string;
  catalogId: string;
  name: string;
  category: string;
  procedural: string;
  floor: number;
  roomId?: string;
  position: { x: number; y: number; z: number };
  rotation: number;
  scale: { x: number; y: number; z: number };
  dimensions: { w: number; d: number; h: number };
  material: string;
  color: string;
  price: number;
  locked: boolean;
}

export interface LightInst {
  id: string;
  type: 'ceiling' | 'lamp' | 'strip' | 'spot';
  floor: number;
  roomId?: string;
  position: { x: number; y: number; z: number };
  intensity: number;
  color: string;
  temperature: number;
  enabled: boolean;
}

export interface Bookmark {
  id: string;
  name: string;
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
}

export interface PlanDocument {
  id: string;
  name: string;
  units: UnitSystem;
  floors: FloorSpec[];
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  stairs: Stair[];
  columns: Column[];
  labels: PlanLabel[];
  dimensions: DimensionMark[];
  furniture: FurnitureInst[];
  lights: LightInst[];
  bookmarks: Bookmark[];
  plot: { width: number; depth: number };
  style: StyleName;
  facing: Facing;
  vastu: boolean;
  roof: { type: RoofType; overhang: number };
  location: { lat: number; lng: number; address: string; northAngle: number };
  budget: number;
  grade: Grade;
  region: string;
  entrance: { x: number; y: number; dir: Vec2 } | null;
}

export interface CatalogItem {
  sku: string;
  name: string;
  nameKn: string;
  category: string;
  dimensions: { w: number; d: number; h: number };
  price: number;
  materials: string[];
  glbUrl?: string;
  styleTags: string[];
  procedural: string;
  color: string;
}

export interface RateRow {
  id: string;
  region: string;
  grade: Grade;
  ratePerSqft: number;
}

export interface GenerateInput {
  plotWidth: number;
  plotDepth: number;
  floors: number;
  bhk: number;
  facing: Facing;
  vastu: boolean;
  budget: number;
  terrace?: boolean;
  style?: StyleName;
  grade?: Grade;
  region?: string;
  name?: string;
}

export interface EditorCommand {
  type: string;
  roomType?: RoomType;
  deltaM?: number;
  color?: string;
  from?: string;
  to?: string;
  kind?: string;
  style?: StyleName;
  minWidth?: number;
  floorMaterial?: string;
}

export interface Suggestion {
  id: string;
  title: string;
  titleKn: string;
  detail: string;
  detailKn: string;
  command?: EditorCommand;
}

export interface AnalysisReport {
  spaceEfficiency: number;
  circulation: number;
  sunlight: number;
  ventilation: number;
  accessibility: number;
  privacy: number;
  vastuScore: number | null;
  issues: string[];
  suggestions: Suggestion[];
  details: Record<string, number | string | boolean>;
}

export interface CostLine {
  key: string;
  label: string;
  labelKn: string;
  amount: number;
}

export interface CostReport {
  builtUpSqm: number;
  builtUpSqft: number;
  ratePerSqft: number;
  construction: number;
  interior: number;
  contingency: number;
  gst: number;
  total: number;
  lines: CostLine[];
  paintLitres: number;
  tileCount: number;
  overBudget: boolean;
  budget: number;
  saveTips: string[];
}

export interface RoomSun {
  roomId: string;
  name: string;
  hours: number;
  score: number;
}

export interface SunSample {
  hour: number;
  altitude: number;
  azimuth: number;
}

export interface SunReport {
  date: string;
  rooms: RoomSun[];
  score: number;
  summerScore: number;
  winterScore: number;
  path: SunSample[];
  summerPath: SunSample[];
  winterPath: SunSample[];
  tips: string[];
}

export interface UserPublic {
  id: string;
  name: string;
  email: string;
  role: Role;
  prefs: { lang: Lang; theme: ThemeMode; units: UnitSystem; reducedMotion: boolean; graphics: 'low' | 'medium' | 'high' };
  createdAt: string;
}

export interface ProjectVersion {
  id: string;
  at: string;
  note: string;
  plan: PlanDocument;
}

export interface ProjectRecord {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  tags: string[];
  favourite: boolean;
  thumbnail?: string;
  shareToken: string;
  isPublic: boolean;
  likes: number;
  plan: PlanDocument;
  versions: ProjectVersion[];
}

export interface CommentRecord {
  id: string;
  projectId: string;
  userId: string;
  author: string;
  text: string;
  createdAt: string;
}
