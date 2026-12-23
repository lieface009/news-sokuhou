import { Beer, Bot, CloudSun, Code, Coffee, Cpu, Dna, FileSearch, Gamepad2, Globe, HeartPulse, Leaf, Orbit, Wheat, type LucideIcon } from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  plants: Leaf, bio: Dna, food: Wheat, drink: Coffee, alcohol: Beer, ai: Bot, semi: Cpu, space: Orbit,
  health: HeartPulse, earth: CloudSun, tech: Code, games: Gamepad2, search: FileSearch,
};

export function ShelfIcon({ id, size = 20 }: { id: string; size?: number }) {
  const Icon = ICONS[id] ?? Globe;
  return <Icon size={size} aria-hidden />;
}
