export interface MasteryTier {
  label: string;
  color: string;
  bg: string;
}

export function masteryTier(value: number): MasteryTier {
  if (value < 25) return { label: "Начало", color: "#DC2626", bg: "rgba(220, 38, 38, 0.1)" };
  if (value < 50) return { label: "В процессе", color: "#D97706", bg: "rgba(217, 119, 6, 0.11)" };
  if (value < 75) return { label: "Уверенно", color: "#4F46E5", bg: "rgba(79, 70, 229, 0.1)" };
  return { label: "Освоено", color: "#059669", bg: "rgba(5, 150, 105, 0.11)" };
}
