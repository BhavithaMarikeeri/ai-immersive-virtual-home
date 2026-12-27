import type { RoomType, StyleName } from './types';

export const ROOM_COLORS: Record<RoomType, string> = {
  living: '#E8B86D',
  bedroom: '#8FB7D6',
  kitchen: '#E39B7A',
  bathroom: '#7ED0C8',
  dining: '#D4A5C8',
  study: '#A8C5A0',
  pooja: '#F0D78C',
  balcony: '#9ED2A8',
  garage: '#B7B1A8',
  utility: '#C4B6A0',
  corridor: '#D9D3C7',
  porch: '#B8A089',
};

export const ROOM_NAMES: Record<RoomType, { en: string; kn: string }> = {
  living: { en: 'Living', kn: 'ವಾಸದ ಕೋಣೆ' },
  bedroom: { en: 'Bedroom', kn: 'ಮಲಗುವ ಕೋಣೆ' },
  kitchen: { en: 'Kitchen', kn: 'ಅಡುಗೆಮನೆ' },
  bathroom: { en: 'Bathroom', kn: 'ಸ್ನಾನಗೃಹ' },
  dining: { en: 'Dining', kn: 'ಊಟದ ಕೋಣೆ' },
  study: { en: 'Study', kn: 'ಅಧ್ಯಯನ ಕೋಣೆ' },
  pooja: { en: 'Pooja', kn: 'ಪೂಜಾ ಕೋಣೆ' },
  balcony: { en: 'Balcony', kn: 'ಬಾಲ್ಕನಿ' },
  garage: { en: 'Garage', kn: 'ಗ್ಯಾರೇಜ್' },
  utility: { en: 'Utility', kn: 'ಉಪಯುಕ್ತ ಕೋಣೆ' },
  corridor: { en: 'Corridor', kn: 'ನಡೆದಾರಿ' },
  porch: { en: 'Porch', kn: 'ಮುಂಭಾಗದ ಜಗಲಿ' },
};

export const LETTER_NAME: Record<string, { en: string; kn: string; type: RoomType }> = {
  L: { en: 'Living', kn: 'ವಾಸದ ಕೋಣೆ', type: 'living' },
  D: { en: 'Dining', kn: 'ಊಟದ ಕೋಣೆ', type: 'dining' },
  K: { en: 'Kitchen', kn: 'ಅಡುಗೆಮನೆ', type: 'kitchen' },
  M: { en: 'Master Bedroom', kn: 'ಮುಖ್ಯ ಮಲಗುವ ಕೋಣೆ', type: 'bedroom' },
  N: { en: 'Bedroom 2', kn: 'ಮಲಗುವ ಕೋಣೆ ೨', type: 'bedroom' },
  Q: { en: 'Bedroom 3', kn: 'ಮಲಗುವ ಕೋಣೆ ೩', type: 'bedroom' },
  R: { en: 'Bedroom 4', kn: 'ಮಲಗುವ ಕೋಣೆ ೪', type: 'bedroom' },
  B: { en: 'Bathroom', kn: 'ಸ್ನಾನಗೃಹ', type: 'bathroom' },
  H: { en: 'Bathroom 2', kn: 'ಸ್ನಾನಗೃಹ ೨', type: 'bathroom' },
  J: { en: 'Bathroom 3', kn: 'ಸ್ನಾನಗೃಹ ೩', type: 'bathroom' },
  S: { en: 'Study', kn: 'ಅಧ್ಯಯನ ಕೋಣೆ', type: 'study' },
  U: { en: 'Utility', kn: 'ಉಪಯುಕ್ತ ಕೋಣೆ', type: 'utility' },
  P: { en: 'Pooja', kn: 'ಪೂಜಾ ಕೋಣೆ', type: 'pooja' },
  Y: { en: 'Balcony', kn: 'ಬಾಲ್ಕನಿ', type: 'balcony' },
  C: { en: 'Corridor', kn: 'ನಡೆದಾರಿ', type: 'corridor' },
  G: { en: 'Garage', kn: 'ಗ್ಯಾರೇಜ್', type: 'garage' },
};

export interface StylePreset {
  wall: string;
  floor: string;
  ceiling: string;
  accent: string;
  trim: string;
}

export const STYLE_PRESETS: Record<StyleName, StylePreset> = {
  modern: { wall: '#F3F0E8', floor: 'oak', ceiling: '#F7F6F3', accent: '#1F6F6A', trim: '#E4DDD0' },
  contemporary: { wall: '#EFECE6', floor: 'walnut', ceiling: '#FAF9F6', accent: '#2E5E6E', trim: '#DCD6CC' },
  minimalist: { wall: '#F7F7F5', floor: 'concrete', ceiling: '#FFFFFF', accent: '#1A1A1A', trim: '#E6E6E4' },
  industrial: { wall: '#C9C3B8', floor: 'concrete', ceiling: '#4E4A45', accent: '#8C4A2F', trim: '#6E675E' },
  traditional: { wall: '#F4E6CF', floor: 'terracotta', ceiling: '#FBF6EE', accent: '#7A2E2A', trim: '#E4C896' },
  scandinavian: { wall: '#F6F3EE', floor: 'ash', ceiling: '#FFFFFF', accent: '#D7C4B0', trim: '#E7E1D8' },
  mediterranean: { wall: '#FBF6EC', floor: 'travertine', ceiling: '#FFFDF8', accent: '#3B6E8C', trim: '#E8D9C1' },
  luxury: { wall: '#E8E2D6', floor: 'marble', ceiling: '#F6F1E6', accent: '#C6A15B', trim: '#D9CBB2' },
};

export const FLOOR_FINISHES = [
  { id: 'oak', label: 'Oak wood', labelKn: 'ಓಕ್ ಮರ', color: '#C4A574' },
  { id: 'ash', label: 'Ash wood', labelKn: 'ಆಶ್ ಮರ', color: '#E4D5C3' },
  { id: 'walnut', label: 'Walnut', labelKn: 'ವಾಲ್ನಟ್', color: '#6B4A32' },
  { id: 'marble', label: 'Italian marble', labelKn: 'ಇಟಾಲಿಯನ್ ಅಮೃತಶಿಲೆ', color: '#E7E2DC' },
  { id: 'granite', label: 'Granite', labelKn: 'ಗ್ರಾನೈಟ್', color: '#8E8A86' },
  { id: 'vitrified', label: 'Vitrified tile', labelKn: 'ವಿಟ್ರಿಫೈಡ್ ಟೈಲ್', color: '#D9D4CC' },
  { id: 'travertine', label: 'Natural stone', labelKn: 'ನೈಸರ್ಗಿಕ ಕಲ್ಲು', color: '#D8C7AF' },
  { id: 'terracotta', label: 'Terracotta', labelKn: 'ಟೆರಾಕೋಟಾ', color: '#C46A45' },
  { id: 'concrete', label: 'Polished concrete', labelKn: 'ಪಾಲಿಶ್ ಕಾಂಕ್ರೀಟ್', color: '#B7B4AE' },
  { id: 'tile-blue', label: 'Blue bath tile', labelKn: 'ನೀಲಿ ಟೈಲ್', color: '#8FB8C9' },
] as const;

export const PAINT_SWATCHES: { name: string; nameKn: string; hex: string }[] = [
  { name: 'Temple Ivory', nameKn: 'ದೇವಾಲಯ ಐವರಿ', hex: '#F4EFE4' },
  { name: 'Monsoon Sage', nameKn: 'ಮುಂಗಾರು ಸೇಜ್', hex: '#B7C4B2' },
  { name: 'Bengaluru Dusk', nameKn: 'ಬೆಂಗಳೂರು ಸಂಜೆ', hex: '#C9B7A2' },
  { name: 'Kaavi Red', nameKn: 'ಕಾವಿ ಕೆಂಪು', hex: '#8C3A32' },
  { name: 'Coconut White', nameKn: 'ತೆಂಗಿನ ಬಿಳಿ', hex: '#F7F4EE' },
  { name: 'Nilgiri Mist', nameKn: 'ನೀಲಗಿರಿ ಮಂಜು', hex: '#D5DDD8' },
  { name: 'Sandal Glow', nameKn: 'ಗಂಧದ ಬೆಳಕು', hex: '#E6D3A3' },
  { name: 'Ink Navy', nameKn: 'ಇಂಕ್ ನೇವಿ', hex: '#1C2838' },
  { name: 'Lotus Blush', nameKn: 'ಕಮಲದ ಗುಲಾಬಿ', hex: '#E7C9C4' },
  { name: 'Teak Shadow', nameKn: 'ತೇಗದ ನೆರಳು', hex: '#8A6A4A' },
  { name: 'River Stone', nameKn: 'ನದಿ ಕಲ್ಲು', hex: '#AEAAA4' },
  { name: 'Plantain Leaf', nameKn: 'ಬಾಳೆ ಎಲೆ', hex: '#6E8F62' },
];

export const STYLE_LIST: StyleName[] = [
  'modern',
  'contemporary',
  'minimalist',
  'industrial',
  'traditional',
  'scandinavian',
  'mediterranean',
  'luxury',
];
