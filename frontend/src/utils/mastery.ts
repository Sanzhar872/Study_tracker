export interface MasteryTier {
  label: string;
  color: string;
  bg: string;
}

export function masteryTier(value: number): MasteryTier {
  if (value < 25) return { label: "Начало", color: "#E56B6F", bg: "rgba(229, 107, 111, 0.14)" };
  if (value < 50) return { label: "В процессе", color: "#E19B5C", bg: "rgba(225, 155, 92, 0.15)" };
  if (value < 75) return { label: "Уверенно", color: "#9C8BE8", bg: "rgba(135, 116, 225, 0.16)" };
  return { label: "Освоено", color: "#5FB878", bg: "rgba(95, 184, 120, 0.15)" };
}
