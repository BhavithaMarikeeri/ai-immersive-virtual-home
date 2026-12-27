import { CATALOG, type PlanDocument } from '@aih/shared';
import { validateFurniturePlacement } from './collision';

export interface WalkthroughTheme {
  id: string;
  label: string;
  style: string;
  wall: string;
  ceiling: string;
  floor: string;
  furnitureColor: string;
  furnitureMaterial: string;
  hour: number;
  explanation: string;
}

export const WALKTHROUGH_THEMES: WalkthroughTheme[] = [
  { id: 'modern', label: 'Modern', style: 'modern', wall: '#F7F4EE', ceiling: '#FFFFFF', floor: 'oak', furnitureColor: '#6B4A32', furnitureMaterial: 'fabric', hour: 14, explanation: 'Warm neutrals and oak keep the room bright while dark upholstery gives the palette a clear anchor.' },
  { id: 'minimalist', label: 'Minimalist', style: 'minimalist', wall: '#F7F7F5', ceiling: '#FFFFFF', floor: 'concrete', furnitureColor: '#AEAAA4', furnitureMaterial: 'linen', hour: 13, explanation: 'A restrained neutral palette and low-gloss finishes reduce visual noise and keep daylight balanced.' },
  { id: 'scandinavian', label: 'Scandinavian', style: 'scandinavian', wall: '#F6F3EE', ceiling: '#FFFFFF', floor: 'ash', furnitureColor: '#E4D5C3', furnitureMaterial: 'fabric', hour: 10, explanation: 'Pale timber, soft textiles and warm white surfaces make the room feel open and calm.' },
  { id: 'contemporary', label: 'Contemporary', style: 'contemporary', wall: '#EFECE6', ceiling: '#FAF9F6', floor: 'walnut', furnitureColor: '#6B4A32', furnitureMaterial: 'wood', hour: 15, explanation: 'Soft greige walls with walnut accents create contrast without making the room feel heavy.' },
  { id: 'luxury', label: 'Luxury', style: 'luxury', wall: '#E8E2D6', ceiling: '#F6F1E6', floor: 'marble', furnitureColor: '#C6A15B', furnitureMaterial: 'velvet', hour: 17, explanation: 'Marble, muted stone and a restrained brass-toned accent read as refined under warm light.' },
  { id: 'traditional', label: 'Traditional Indian', style: 'traditional', wall: '#F4E6CF', ceiling: '#FBF6EE', floor: 'terracotta', furnitureColor: '#8C3A32', furnitureMaterial: 'teak', hour: 16, explanation: 'Earthy terracotta and warm ivory complement traditional timber furniture and evening light.' },
  { id: 'japandi', label: 'Japandi', style: 'scandinavian', wall: '#E8E2D6', ceiling: '#F7F4EE', floor: 'ash', furnitureColor: '#8A6A4A', furnitureMaterial: 'wood', hour: 10, explanation: 'Quiet earth tones, pale ash and simple timber finishes balance Japanese restraint with Nordic warmth.' },
  { id: 'industrial', label: 'Industrial', style: 'industrial', wall: '#C9C3B8', ceiling: '#4E4A45', floor: 'concrete', furnitureColor: '#4A3428', furnitureMaterial: 'metal', hour: 15, explanation: 'Concrete and charcoal surfaces pair with darker timber and metal details for a deliberate loft character.' },
  { id: 'bohemian', label: 'Bohemian', style: 'traditional', wall: '#E7C9C4', ceiling: '#F7F4EE', floor: 'terracotta', furnitureColor: '#6E8F62', furnitureMaterial: 'fabric', hour: 11, explanation: 'Muted blush, terracotta and a botanical accent add warmth while staying grounded in natural materials.' },
];

export function getThemeFurniture(theme: WalkthroughTheme) {
  return CATALOG.filter((item) => item.styleTags.includes(theme.style)).slice(0, 4);
}

export interface FurniturePlacementSuggestion {
  id: string;
  label: string;
  furnitureId: string;
  rotation: number;
}

/** Suggest only a safe rotation for actual room furniture; never creates or silently moves items. */
export function getRoomPlacementSuggestions(plan: PlanDocument, roomId: string): FurniturePlacementSuggestion[] {
  const room = plan.rooms.find((item) => item.id === roomId);
  if (!room) return [];
  const sofa = plan.furniture.find((item) => item.roomId === room.id && item.floor === room.floor && ['sofa', 'sectional', 'armchair'].includes(item.procedural));
  const tv = plan.furniture.find((item) => item.roomId === room.id && item.floor === room.floor && item.procedural === 'tv-unit');
  if (!sofa || !tv) return [];

  const dx = tv.position.x - sofa.position.x;
  const dz = tv.position.z - sofa.position.z;
  if (Math.hypot(dx, dz) < 0.1) return [];
  const rotation = Math.atan2(-dx, -dz);
  if (Math.abs(Math.atan2(Math.sin(rotation - sofa.rotation), Math.cos(rotation - sofa.rotation))) < 0.08) return [];

  const validation = validateFurniturePlacement(plan, sofa.id, {
    position: sofa.position,
    rotation,
    scale: sofa.scale,
  }, 0);
  if (!validation.valid) return [];
  return [{ id: `face-tv-${sofa.id}`, label: `Turn ${sofa.name} toward ${tv.name}`, furnitureId: sofa.id, rotation }];
}