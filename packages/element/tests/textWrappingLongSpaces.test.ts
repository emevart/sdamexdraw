import { setCustomTextMetricsProvider } from "../src/textMeasurements";
import { wrapText } from "../src/textWrapping";

import type { FontString } from "../src/types";

// the canvas mock records every call, which costs more than the wrapping
setCustomTextMetricsProvider({ getLineWidth: (text) => text.length });

describe("wrapping of long whitespace runs", () => {
  // upstream #12655: a quadratic regex took ~2s per 30k spaces
  it("takes linear time", () => {
    const line = `a${" ".repeat(100_000)}b`;

    const start = performance.now();
    const wrapped = wrapText(
      `${line}   `,
      "10px Cascadia" as FontString,
      line.length,
    );
    expect(performance.now() - start).toBeLessThan(5000);
    expect(wrapped).toBe(line);
  });
});
