import { describe, expect, it } from "vitest";
import worker from "../worker/index";

describe("Static asset range support", () => {
  const payload = new Uint8Array(Array.from({ length: 100 }, (_, i) => i));
  const assets = {
    fetch: async () => new Response(payload, { headers: { "content-type": "video/mp4", "content-length": "100" } }),
  };

  it("returns 206 with Content-Range for byte ranges and keeps security headers", async () => {
    const res = await worker.fetch(
      new Request("https://ballotsight.test/media/ballotsight-sample-30s.mp4", { headers: { range: "bytes=10-19" } }),
      { ASSETS: assets }
    );
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 10-19/100");
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(Array.from(new Uint8Array(await res.arrayBuffer()))).toEqual(Array.from(payload.subarray(10, 20)));
  });

  it("supports suffix ranges and rejects unsatisfiable ranges with 416", async () => {
    const suffix = await worker.fetch(
      new Request("https://ballotsight.test/media/x.mp4", { headers: { range: "bytes=-5" } }),
      { ASSETS: assets }
    );
    expect(suffix.status).toBe(206);
    expect(suffix.headers.get("content-range")).toBe("bytes 95-99/100");

    const bad = await worker.fetch(
      new Request("https://ballotsight.test/media/x.mp4", { headers: { range: "bytes=500-600" } }),
      { ASSETS: assets }
    );
    expect(bad.status).toBe(416);
  });
});
