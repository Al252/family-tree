"use client";

import { useEffect, useState } from "react";
import { Bird } from "@/components/Bird";
import { birdFor } from "@/lib/birds";

const NAME = "Wren at the window";

/** Peeks over the sign-in card, and covers its eyes while someone types a password. */
export function ShyBird() {
  const [shy, setShy] = useState(false);
  useEffect(() => {
    const look = () => setShy(document.activeElement instanceof HTMLInputElement && document.activeElement.type === "password");
    const later = () => requestAnimationFrame(look);
    look();
    document.addEventListener("focusin", look);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", look);
      document.removeEventListener("focusout", later);
    };
  }, []);
  const { wing } = birdFor(NAME);
  return (
    <div aria-hidden="true" className={`blinks absolute -top-[104px] left-1/2 h-[112px] w-[150px] -translate-x-1/2 overflow-hidden ${shy ? "is-shy" : ""}`}>
      <span className="absolute top-2 left-0">
        <Bird name={NAME} size={150} plain />
      </span>
      <svg viewBox="0 0 150 112" className="absolute inset-0" fill={wing}>
        <g className="peek-wing">
          <path d="M34 112C30 84 40 58 62 50C78 46 86 60 82 76C78 92 62 104 58 112Z" />
          <path d="M122 112C130 84 124 58 106 50C92 46 84 60 88 76C92 92 104 104 104 112Z" />
          <path d="M52 68L50 80M64 62L62 76M114 66L118 80M104 60L106 74" stroke="#fff" strokeOpacity=".4" strokeWidth="4" strokeLinecap="round" />
        </g>
      </svg>
    </div>
  );
}
