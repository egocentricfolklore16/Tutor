import React from "react";
import {
  Award,
  BookOpen,
  Crown,
  Flame,
  GraduationCap,
  Heart,
  Medal,
  Rocket,
  Shield,
  Sparkles,
  Sprout,
  Star,
  Target,
  Trophy,
  Zap,
} from "lucide-react";

const ICON_MAP = {
  award: Award,
  book: BookOpen,
  bookopen: BookOpen,
  crown: Crown,
  flame: Flame,
  fire: Flame,
  graduationcap: GraduationCap,
  heart: Heart,
  medal: Medal,
  rocket: Rocket,
  shield: Shield,
  sparkles: Sparkles,
  sprout: Sprout,
  star: Star,
  target: Target,
  trophy: Trophy,
  zap: Zap,
};

/**
 * Flexible achievement icon renderer.
 * - Renders matching Lucide React icon if name matches (e.g., "Award", "zap", "trophy")
 * - Renders text/emoji directly if string is an emoji
 * - Falls back to Award icon if unknown or missing
 */
export default function AchievementIcon({ icon, className = "h-5 w-5", textClassName = "text-xl" }) {
  const trimmed = typeof icon === "string" ? icon.trim() : "";
  if (!trimmed) return <Award className={className} />;

  const iconKey = trimmed
    .replace(/[-_\s]+(.)?/g, (_, character) => (character ? character.toUpperCase() : ""))
    .toLowerCase();
  const IconComponent = ICON_MAP[iconKey];
  if (IconComponent) return <IconComponent className={className} />;

  // If not a Lucide icon name, render as emoji/text string
  return <span className={textClassName}>{trimmed}</span>;
}
