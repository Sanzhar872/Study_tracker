import { memo } from "react";
import type { EntryWithContext } from "../types";
import { masteryTier } from "../utils/mastery";
import { formatDuration } from "../utils/duration";

interface Props {
  entry: EntryWithContext;
  onClick: () => void;
}

const EntryCard = memo(function EntryCard({ entry, onClick }: Props) {
  const color = entry.topic.subject.color;
  const tier = masteryTier(entry.topic.mastery);

  return (
    <button
      type="button"
      className="entry-card"
      style={{ "--card-color": color } as React.CSSProperties}
      onClick={onClick}
    >
      <div className="entry-card-top">
        <span className="entry-card-subject">{entry.topic.subject.name}</span>
        <span className="entry-card-hours">{formatDuration(entry.hours)}</span>
      </div>
      <div className="entry-card-topic">{entry.topic.name}</div>
      <div
        className="entry-card-mastery"
        title={`Освоение (${tier.label}): ${entry.topic.mastery}%`}
      >
        <div className="entry-card-mastery-track" aria-hidden="true">
          <div
            className="entry-card-mastery-fill"
            style={{ width: `${entry.topic.mastery}%`, background: tier.color }}
          />
        </div>
        <span className="entry-card-mastery-value" style={{ color: tier.color }}>
          {entry.topic.mastery}%
        </span>
      </div>
    </button>
  );
});

export default EntryCard;
