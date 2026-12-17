"use client";

import { type CSSProperties, useState } from "react";

type Change = { from: number; dir: "1" | "-1" };

/** A number that swaps softly to a new value, nudging up when it grows and down when it falls. */
export function SubtleNumber({ value }: { value: number }) {
  const [current, setCurrent] = useState(value);
  const [change, setChange] = useState<Change | null>(null);

  if (value !== current) {
    setChange({ from: current, dir: value > current ? "1" : "-1" });
    setCurrent(value);
  }

  if (change === null) return <>{current}</>;

  return (
    <span className="subtle-number" style={{ "--subtle-dir": change.dir } as CSSProperties}>
      <span className="subtle-old" aria-hidden="true">
        {change.from}
      </span>
      <span className="subtle-new" onAnimationEnd={() => setChange(null)}>
        {current}
      </span>
    </span>
  );
}
