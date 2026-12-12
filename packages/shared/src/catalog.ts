import type { CatalogItem } from './types';

interface Seed {
  sku: string;
  name: string;
  nameKn: string;
  category: string;
  procedural: string;
  w: number;
  d: number;
  h: number;
  price: number;
  styles: string[];
  materials: string[];
  color: string;
}

const seeds: Seed[] = [
  ['sofa-3', '3-seater sofa', 'ಮೂರು ಆಸನದ ಸೋಫಾ', 'seating', 'sofa', 2.1, 0.9, 0.85, 42000, ['modern', 'scandinavian'], ['fabric'], '#E7D7C3'],
  ['sofa-2', '2-seater loveseat', 'ಎರಡು ಆಸನದ ಸೋಫಾ', 'seating', 'sofa', 1.5, 0.85, 0.82, 28000, ['modern'], ['fabric'], '#D9C7B0'],
  ['sofa-sec', 'L-shaped sectional', 'ಎಲ್ ಸೆಕ್ಷನಲ್', 'seating', 'sectional', 2.6, 2.2, 0.86, 78000, ['luxury', 'modern'], ['velvet'], '#6E7C86'],
  ['sofa-leather', 'Leather sofa', 'ಚರ್ಮದ ಸೋಫಾ', 'seating', 'sofa', 2.2, 0.95, 0.8, 96000, ['luxury'], ['leather'], '#4A3428'],
  ['armchair', 'Lounge armchair', 'ಆರಾಮ ಕುರ್ಚಿ', 'seating', 'armchair', 0.8, 0.8, 0.9, 18000, ['modern', 'scandinavian'], ['fabric'], '#C4B6A4'],
  ['chair-dine', 'Dining chair', 'ಊಟದ ಕುರ್ಚಿ', 'seating', 'chair', 0.46, 0.5, 0.92, 6500, ['modern'], ['wood'], '#C4A574'],
  ['chair-dine-b', 'Upholstered dining chair', 'ಮೆತ್ತೆಯ ಊಟದ ಕುರ್ಚಿ', 'seating', 'chair', 0.48, 0.52, 0.94, 8200, ['luxury'], ['velvet'], '#7A2E2A'],
  ['chair-office', 'Study chair', 'ಅಧ್ಯಯನ ಕುರ್ಚಿ', 'seating', 'chair', 0.62, 0.62, 1.05, 12000, ['minimalist'], ['mesh'], '#2C3338'],
  ['chair-rock', 'Rocking chair', 'ಊಗುವ ಕುರ್ಚಿ', 'seating', 'armchair', 0.7, 0.9, 1.0, 15000, ['traditional'], ['cane'], '#A87848'],
  ['chair-out', 'Outdoor chair', 'ಹೊರಾಂಗಣ ಕುರ್ಚಿ', 'seating', 'chair', 0.58, 0.6, 0.8, 5400, ['minimalist'], ['teak'], '#B08968'],
  ['bench', 'Dining bench', 'ಊಟದ ಬೆಂಚ್', 'seating', 'bench', 1.4, 0.4, 0.46, 11000, ['scandinavian'], ['wood'], '#E4D5C3'],
  ['bed-single', 'Single bed', 'ಏಕ ಹಾಸಿಗೆ', 'sleeping', 'bed', 1.0, 2.05, 0.55, 22000, ['minimalist'], ['wood'], '#D7C4A8'],
  ['bed-queen', 'Queen bed', 'ಕ್ವೀನ್ ಹಾಸಿಗೆ', 'sleeping', 'bed', 1.6, 2.1, 0.6, 48000, ['modern'], ['upholstered'], '#EFE8DC'],
  ['bed-king', 'King bed', 'ಕಿಂಗ್ ಹಾಸಿಗೆ', 'sleeping', 'bed', 1.9, 2.15, 0.62, 72000, ['luxury'], ['upholstered'], '#F4F0E8'],
  ['bed-storage', 'Storage bed', 'ಸಂಗ್ರಹ ಹಾಸಿಗೆ', 'sleeping', 'bed', 1.6, 2.1, 0.7, 54000, ['modern'], ['wood'], '#C4A574'],
  ['diwan', 'Traditional diwan', 'ದಿವಾನ್', 'sleeping', 'bed', 1.9, 0.9, 0.45, 26000, ['traditional'], ['wood'], '#8C3A32'],
  ['bunk', 'Bunk bed', 'ಎರಡಂತಸ್ತಿನ ಹಾಸಿಗೆ', 'sleeping', 'bunk', 1.05, 2.0, 1.7, 38000, ['minimalist'], ['wood'], '#E4D5C3'],
  ['side-table', 'Side table', 'ಪಕ್ಕದ ಮೇಜು', 'tables', 'side-table', 0.45, 0.45, 0.5, 4500, ['modern'], ['wood'], '#C4A574'],
  ['coffee', 'Coffee table', 'ಕಾಫಿ ಮೇಜು', 'tables', 'coffee-table', 1.1, 0.6, 0.38, 12000, ['modern'], ['wood'], '#8A6A4A'],
  ['coffee-m', 'Marble coffee table', 'ಅಮೃತಶಿಲೆ ಕಾಫಿ ಮೇಜು', 'tables', 'coffee-table', 1.2, 0.7, 0.36, 28000, ['luxury'], ['marble'], '#E7E2DC'],
  ['dine-4', '4-seater dining table', 'ನಾಲ್ಕು ಆಸನದ ಮೇಜು', 'tables', 'dining-table', 1.2, 0.8, 0.76, 24000, ['modern'], ['wood'], '#C4A574'],
  ['dine-6', '6-seater dining table', 'ಆರು ಆಸನದ ಮೇಜು', 'tables', 'dining-table', 1.8, 0.9, 0.76, 36000, ['modern'], ['wood'], '#A87848'],
  ['dine-lux', 'Marble dining table', 'ಅಮೃತಶಿಲೆ ಊಟದ ಮೇಜು', 'tables', 'dining-table', 2.0, 1.0, 0.76, 68000, ['luxury'], ['marble'], '#EEEAE4'],
  ['console', 'Console table', 'ಕಾನ್ಸೋಲ್ ಮೇಜು', 'tables', 'side-table', 1.1, 0.35, 0.78, 14000, ['luxury'], ['wood'], '#4A3428'],
  ['study-desk', 'Study table', 'ಅಧ್ಯಯನ ಮೇಜು', 'tables', 'desk', 1.2, 0.6, 0.75, 16000, ['minimalist'], ['wood'], '#E4D5C3'],
  ['exec-desk', 'Executive desk', 'ಕಚೇರಿ ಮೇಜು', 'tables', 'desk', 1.6, 0.75, 0.76, 32000, ['modern'], ['veneer'], '#5C4636'],
  ['wardrobe-2', '2-door wardrobe', 'ಎರಡು ಬಾಗಿಲ ವಾರ್ಡ್ರೋಬ್', 'storage', 'wardrobe', 1.0, 0.58, 2.1, 28000, ['modern'], ['laminate'], '#F4F1EA'],
  ['wardrobe-3', '3-door wardrobe', 'ಮೂರು ಬಾಗಿಲ ವಾರ್ಡ್ರೋಬ್', 'storage', 'wardrobe', 1.5, 0.6, 2.2, 42000, ['modern'], ['laminate'], '#E8E2D6'],
  ['wardrobe-s', 'Sliding wardrobe', 'ಸ್ಲೈಡಿಂಗ್ ವಾರ್ಡ್ರೋಬ್', 'storage', 'wardrobe', 1.8, 0.65, 2.4, 56000, ['luxury'], ['mirror'], '#D9D4CC'],
  ['tv-low', 'Low TV unit', 'ಟಿವಿ ಘಟಕ', 'storage', 'tv-unit', 1.6, 0.4, 0.45, 18000, ['modern'], ['wood'], '#3E342C'],
  ['tv-wall', 'Wall TV unit', 'ಗೋಡೆ ಟಿವಿ ಘಟಕ', 'storage', 'tv-unit', 2.0, 0.38, 1.8, 34000, ['luxury'], ['veneer'], '#2C2824'],
  ['bookshelf', 'Bookshelf', 'ಪುಸ್ತಕದ ಕಪಾಟು', 'storage', 'bookshelf', 0.9, 0.32, 1.8, 16000, ['scandinavian'], ['wood'], '#E4D5C3'],
  ['bookshelf-w', 'Wide bookshelf', 'ಅಗಲ ಪುಸ್ತಕದ ಕಪಾಟು', 'storage', 'bookshelf', 1.4, 0.35, 2.0, 24000, ['modern'], ['wood'], '#C4A574'],
  ['shoe', 'Shoe rack', 'ಪಾದರಕ್ಷೆ ರ್ಯಾಕ್', 'storage', 'shoe-rack', 0.9, 0.35, 0.9, 7000, ['minimalist'], ['laminate'], '#F7F4EE'],
  ['cabinet', 'Side cabinet', 'ಪಕ್ಕದ ಕಪಾಟು', 'storage', 'cabinet', 0.8, 0.4, 0.85, 11000, ['modern'], ['laminate'], '#E7E2DC'],
  ['pooja', 'Pooja unit', 'ಪೂಜಾ ಘಟಕ', 'spiritual', 'pooja', 0.9, 0.45, 1.8, 22000, ['traditional'], ['teak'], '#8C3A32'],
  ['pooja-w', 'Wall temple', 'ಗೋಡೆ ಗುಡಿ', 'spiritual', 'pooja', 0.7, 0.3, 1.1, 14000, ['traditional'], ['wood'], '#C6A15B'],
  ['counter', 'Kitchen counter run', 'ಅಡುಗೆ ಕೌಂಟರ್', 'kitchen', 'kitchen-counter', 2.4, 0.6, 0.9, 48000, ['modern'], ['quartz'], '#F4F1EA'],
  ['counter-l', 'L kitchen counter', 'ಎಲ್ ಅಡುಗೆ ಕೌಂಟರ್', 'kitchen', 'kitchen-counter', 2.8, 1.6, 0.9, 72000, ['modern'], ['granite'], '#C9C6C0'],
  ['island', 'Kitchen island', 'ಅಡುಗೆ ದ್ವೀಪ', 'kitchen', 'kitchen-counter', 1.6, 0.8, 0.9, 54000, ['luxury'], ['quartz'], '#E8E2D6'],
  ['fridge', 'Double-door fridge', 'ಡಬಲ್ ಡೋರ್ ಫ್ರಿಜ್', 'kitchen', 'fridge', 0.75, 0.7, 1.75, 62000, ['modern'], ['steel'], '#E8EEF2'],
  ['fridge-s', 'Single-door fridge', 'ಸಿಂಗಲ್ ಡೋರ್ ಫ್ರಿಜ್', 'kitchen', 'fridge', 0.6, 0.65, 1.4, 28000, ['minimalist'], ['steel'], '#F4F6F8'],
  ['chimney', 'Chimney hood', 'ಚಿಮಣಿ', 'kitchen', 'hood', 0.6, 0.5, 0.45, 15000, ['modern'], ['glass'], '#2C3338'],
  ['basin', 'Wash basin', 'ವಾಶ್ ಬೇಸಿನ್', 'bath', 'basin', 0.6, 0.45, 0.85, 9000, ['modern'], ['ceramic'], '#F7F7F5'],
  ['vanity', 'Bathroom vanity', 'ಬಾತ್ ವ್ಯಾನಿಟಿ', 'bath', 'basin', 0.9, 0.48, 0.85, 18000, ['luxury'], ['stone'], '#E7E2DC'],
  ['wc', 'Wall-hung WC', 'ವಾಲ್ ಹಂಗ್ ಕೋಮೋಡ್', 'bath', 'wc', 0.38, 0.56, 0.42, 12000, ['modern'], ['ceramic'], '#F7F7F5'],
  ['wc-ind', 'Indian WC', 'ಇಂಡಿಯನ್ ಕೋಮೋಡ್', 'bath', 'wc', 0.58, 0.48, 0.2, 6000, ['traditional'], ['ceramic'], '#F4F1EA'],
  ['tub', 'Bathtub', 'ಸ್ನಾನದ ತೊಟ್ಟಿ', 'bath', 'bathtub', 1.7, 0.75, 0.58, 45000, ['luxury'], ['acrylic'], '#F7F7F5'],
  ['shower', 'Shower tray', 'ಶವರ್ ಟ್ರೇ', 'bath', 'bathtub', 0.9, 0.9, 0.08, 8000, ['modern'], ['acrylic'], '#E8EEF2'],
  ['plant-s', 'Indoor plant', 'ಒಳಾಂಗಣ ಗಿಡ', 'decor', 'plant', 0.4, 0.4, 1.1, 1800, ['scandinavian'], ['ceramic'], '#3E6B45'],
  ['plant-l', 'Floor plant', 'ನೆಲದ ಗಿಡ', 'decor', 'plant', 0.55, 0.55, 1.6, 3200, ['modern'], ['ceramic'], '#2F5D38'],
  ['lamp-f', 'Floor lamp', 'ನೆಲದ ದೀಪ', 'lighting', 'lamp', 0.35, 0.35, 1.55, 6500, ['modern'], ['brass'], '#C6A15B'],
  ['lamp-t', 'Table lamp', 'ಮೇಜಿನ ದೀಪ', 'lighting', 'lamp', 0.22, 0.22, 0.48, 2800, ['scandinavian'], ['linen'], '#F4EFE4'],
  ['pendant', 'Pendant light', 'ನೇತಾಡುವ ದೀಪ', 'lighting', 'lamp', 0.4, 0.4, 0.8, 7500, ['luxury'], ['brass'], '#E6D3A3'],
  ['rug', 'Area rug', 'ಕಾರ್ಪೆಟ್', 'decor', 'rug', 2.0, 1.4, 0.02, 9000, ['modern'], ['wool'], '#C4B6A4'],
  ['rug-trad', 'Traditional dhurrie', 'ದರಿ', 'decor', 'rug', 1.8, 1.2, 0.015, 4500, ['traditional'], ['cotton'], '#8C3A32'],
  ['curtain', 'Curtain pair', 'ಪರದೆ', 'decor', 'curtain', 1.6, 0.12, 2.4, 5500, ['modern'], ['linen'], '#E7E2D6'],
  ['curtain-s', 'Sheer curtain', 'ಪಾರದರ್ಶಕ ಪರದೆ', 'decor', 'curtain', 1.8, 0.1, 2.5, 4200, ['scandinavian'], ['sheer'], '#F7F4EE'],
  ['mirror', 'Floor mirror', 'ನೆಲದ ಕನ್ನಡಿ', 'decor', 'mirror', 0.6, 0.05, 1.6, 7000, ['minimalist'], ['glass'], '#D9D4CC'],
  ['art', 'Canvas art', 'ಕ್ಯಾನ್ವಾಸ್ ಚಿತ್ರ', 'decor', 'painting', 1.0, 0.04, 0.7, 3500, ['modern'], ['canvas'], '#1F6F6A'],
  ['fan', 'Ceiling fan', 'ಸೀಲಿಂಗ್ ಫ್ಯಾನ್', 'lighting', 'fan', 1.2, 1.2, 0.3, 4500, ['modern'], ['metal'], '#F4F1EA'],
  ['ac', 'Split AC', 'ಸ್ಪ್ಲಿಟ್ ಏಸಿ', 'appliance', 'ac', 0.9, 0.25, 0.3, 42000, ['modern'], ['plastic'], '#F7F7F5'],
  ['swing', 'Jhula swing', 'ಝೂಲಾ', 'seating', 'bench', 1.3, 0.7, 1.8, 24000, ['traditional'], ['wood'], '#8C3A32'],
].map((row) => {
  const [sku, name, nameKn, category, procedural, w, d, h, price, styles, materials, color] = row;
  return {
    sku: sku as string,
    name: name as string,
    nameKn: nameKn as string,
    category: category as string,
    procedural: procedural as string,
    w: w as number,
    d: d as number,
    h: h as number,
    price: price as number,
    styles: styles as string[],
    materials: materials as string[],
    color: color as string,
  };
});

export const CATALOG: CatalogItem[] = seeds.map((s) => ({
  sku: s.sku,
  name: s.name,
  nameKn: s.nameKn,
  category: s.category,
  dimensions: { w: s.w, d: s.d, h: s.h },
  price: s.price,
  materials: s.materials,
  styleTags: s.styles,
  procedural: s.procedural,
  color: s.color,
}));

export function catalogBySku(sku: string): CatalogItem | undefined {
  return CATALOG.find((c) => c.sku === sku);
}

export function filterCatalog(q: {
  search?: string;
  category?: string;
  style?: string;
  maxPrice?: number;
}): CatalogItem[] {
  const s = (q.search ?? '').trim().toLowerCase();
  return CATALOG.filter((c) => {
    if (q.category && q.category !== 'all' && c.category !== q.category) return false;
    if (q.style && q.style !== 'all' && !c.styleTags.includes(q.style)) return false;
    if (q.maxPrice && c.price > q.maxPrice) return false;
    if (!s) return true;
    return (
      c.name.toLowerCase().includes(s) ||
      c.nameKn.includes(s) ||
      c.category.includes(s) ||
      c.sku.includes(s)
    );
  });
}

export const CATALOG_CATEGORIES = [...new Set(CATALOG.map((c) => c.category))];
