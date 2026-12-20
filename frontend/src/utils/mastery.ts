export interface MasteryTier {
  label: string;
  color: string;
  bg: string;
}

export function masteryTier(value: number): MasteryTier {
  if (value < 25) return { label: "Начало", color: "#B91C1C", bg: "rgba(185, 28, 28, 0.09)" };
  if (value < 50) return { label: "В процессе", color: "#B47B1E", bg: "rgba(180, 123, 30, 0.11)" };
  if (value < 75) return { label: "Уверенно", color: "#C25934", bg: "rgba(194, 89, 52, 0.11)" };
  return { label: "Освоено", color: "#1B6B50", bg: "rgba(27, 107, 80, 0.11)" };
}
