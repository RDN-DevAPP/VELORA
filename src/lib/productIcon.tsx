import React from 'react';
import {
  BedDouble,
  Beef,
  Bike,
  CakeSlice,
  Car,
  Coffee,
  Cookie,
  Croissant,
  CupSoda,
  Fish,
  Gamepad2,
  GlassWater,
  IceCreamCone,
  Music,
  Package,
  Pizza,
  Salad,
  Sandwich,
  ShoppingBag,
  Soup,
  Ticket,
  Utensils,
  Wine,
} from 'lucide-react';

interface IconStyle {
  Icon: React.ComponentType<{ className?: string }>;
  bgClass: string;
  iconClass: string;
}

const RULES: Array<{ keywords: string[]; style: IconStyle }> = [
  {
    keywords: ['kopi', 'coffee', 'espresso', 'latte', 'cappuccino', 'americano', 'mocha', 'macchiato', 'arabika', 'robusta'],
    style: { Icon: Coffee, bgClass: 'bg-amber-50', iconClass: 'text-amber-700' },
  },
  {
    keywords: ['es krim', 'ice cream', 'gelato', 'sundae', 'sorbet'],
    style: { Icon: IceCreamCone, bgClass: 'bg-pink-50', iconClass: 'text-pink-600' },
  },
  {
    keywords: ['teh', 'tea', 'jus', 'juice', 'boba', 'matcha', 'soda', 'cola', 'sirup', 'squash', 'lemon', 'jeruk', 'smoothie', 'milkshake', 'minuman', 'drink'],
    style: { Icon: CupSoda, bgClass: 'bg-sky-50', iconClass: 'text-sky-600' },
  },
  {
    keywords: ['air', 'mineral', 'water', 'susu', 'milk'],
    style: { Icon: GlassWater, bgClass: 'bg-cyan-50', iconClass: 'text-cyan-600' },
  },
  {
    keywords: ['wine', 'bir', 'beer', 'cocktail', 'mocktail'],
    style: { Icon: Wine, bgClass: 'bg-purple-50', iconClass: 'text-purple-600' },
  },
  {
    keywords: ['pizza'],
    style: { Icon: Pizza, bgClass: 'bg-orange-50', iconClass: 'text-orange-600' },
  },
  {
    keywords: ['burger', 'sandwich', 'toast', 'roti bakar', 'hotdog', 'kebab'],
    style: { Icon: Sandwich, bgClass: 'bg-amber-50', iconClass: 'text-amber-600' },
  },
  {
    keywords: ['croissant', 'roti', 'bakery', 'pastry', 'donat', 'donut'],
    style: { Icon: Croissant, bgClass: 'bg-orange-50', iconClass: 'text-orange-600' },
  },
  {
    keywords: ['kue', 'cake', 'brownies', 'pudding', 'dessert', 'tart', 'martabak'],
    style: { Icon: CakeSlice, bgClass: 'bg-rose-50', iconClass: 'text-rose-600' },
  },
  {
    keywords: ['kentang', 'fries', 'snack', 'cemilan', 'keripik', 'gorengan', 'pisang', 'tahu', 'tempe', 'dimsum', 'cookies', 'biskuit'],
    style: { Icon: Cookie, bgClass: 'bg-amber-50', iconClass: 'text-amber-600' },
  },
  {
    keywords: ['soto', 'bakso', 'mie', 'mi ', 'ramen', 'kuah', 'sup', 'soup', 'bubur', 'seblak', 'rawon'],
    style: { Icon: Soup, bgClass: 'bg-emerald-50', iconClass: 'text-emerald-600' },
  },
  {
    keywords: ['ikan', 'fish', 'udang', 'cumi', 'seafood', 'lele', 'gurame', 'salmon'],
    style: { Icon: Fish, bgClass: 'bg-blue-50', iconClass: 'text-blue-600' },
  },
  {
    keywords: ['steak', 'sapi', 'beef', 'iga', 'rendang', 'sate', 'daging', 'ayam', 'bebek', 'kambing'],
    style: { Icon: Beef, bgClass: 'bg-rose-50', iconClass: 'text-rose-600' },
  },
  {
    keywords: ['salad', 'sayur', 'gado', 'pecel', 'lalapan', 'capcay'],
    style: { Icon: Salad, bgClass: 'bg-emerald-50', iconClass: 'text-emerald-600' },
  },
  {
    keywords: ['nasi', 'rice', 'makanan', 'food', 'paket', 'menu', 'geprek', 'goreng', 'bakar', 'penyet'],
    style: { Icon: Utensils, bgClass: 'bg-velora-teal-soft', iconClass: 'text-velora-teal' },
  },
  {
    keywords: ['kamar', 'room', 'hotel', 'villa', 'suite', 'deluxe', 'superior', 'inap', 'stay'],
    style: { Icon: BedDouble, bgClass: 'bg-velora-blue-soft', iconClass: 'text-velora-blue' },
  },
  {
    keywords: ['motor', 'sepeda', 'bike'],
    style: { Icon: Bike, bgClass: 'bg-velora-blue-soft', iconClass: 'text-velora-blue' },
  },
  {
    keywords: ['mobil', 'parkir', 'parking', 'truk', 'car'],
    style: { Icon: Car, bgClass: 'bg-velora-blue-soft', iconClass: 'text-velora-blue' },
  },
  {
    keywords: ['karaoke', 'musik', 'music', 'studio', 'vip'],
    style: { Icon: Music, bgClass: 'bg-purple-50', iconClass: 'text-purple-600' },
  },
  {
    keywords: ['biliar', 'billiard', 'ps', 'game', 'futsal', 'rental', 'sewa'],
    style: { Icon: Gamepad2, bgClass: 'bg-indigo-50', iconClass: 'text-indigo-600' },
  },
  {
    keywords: ['tiket', 'ticket', 'wahana', 'masuk', 'hiburan'],
    style: { Icon: Ticket, bgClass: 'bg-purple-50', iconClass: 'text-purple-600' },
  },
];

export function resolveProductIconStyle(name: string, categoryName?: string): IconStyle {
  const haystack = `${name} ${categoryName ?? ''}`.toLowerCase();
  for (const rule of RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      return rule.style;
    }
  }
  return {
    Icon: categoryName ? ShoppingBag : Package,
    bgClass: 'bg-velora-teal-soft',
    iconClass: 'text-velora-teal',
  };
}

export const ProductIconBadge: React.FC<{
  name: string;
  categoryName?: string;
  size?: 'sm' | 'md';
}> = ({ name, categoryName, size = 'md' }) => {
  const { Icon, bgClass, iconClass } = resolveProductIconStyle(name, categoryName);
  const boxClass = size === 'sm' ? 'h-8 w-8 rounded-lg' : 'h-10 w-10 rounded-xl';
  const svgClass = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 ${boxClass} ${bgClass}`}
      aria-hidden="true"
    >
      <Icon className={`${svgClass} ${iconClass}`} />
    </span>
  );
};
