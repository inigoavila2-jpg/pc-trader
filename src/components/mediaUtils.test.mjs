import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// The Buy screen's photo scan silently broke once because analyzeBuyImage was never exported.
process.env.VITE_GEMINI_KEY = "test-key";
const vite = await createServer({ appType: "custom", server: { middlewareMode: true }, logLevel: "silent" });
const media = await vite.ssrLoadModule("/src/components/mediaUtils.js");
const buy = await vite.ssrLoadModule("/src/components/_buyVisionClient.jsx");
test.after(() => vite.close());

const photo = "data:image/jpeg;base64,AAAA";
const mockGemini = (json) => buy.setBuyVisionClient({ models: { generateContent: async () => ({ text: JSON.stringify(json) }) } });

test("analyzeBuyImage is exported", () => {
  assert.equal(typeof media.analyzeBuyImage, "function");
});

test("single photo fills name, category, price", async () => {
  mockGemini({ name: "RTX 3060", category: "GPU", notes: "12GB", marketValue: 9000, quantity: 1, confidence: 0.9 });
  const r = await media.analyzeBuyImage(photo, { mode: "single" });
  assert.deepEqual([r.name, r.category, r.marketValue], ["RTX 3060", "GPU", 9000]);
});

test("bundle photo returns parts and falls back to Other for unknown categories", async () => {
  mockGemini({ source: "FB seller", purchasePrice: 5000, parts: [{ name: "Ryzen 5", category: "Toaster", marketValue: null, confidence: 2 }] });
  const r = await media.analyzeBuyImage(photo, { mode: "bundle" });
  assert.equal(r.purchasePrice, 5000);
  assert.deepEqual([r.parts[0].category, r.parts[0].confidence], ["Other", 1]);
});

test("clipboardImageToFile returns the first image after non-image items", () => {
  const image = new File(["image"], "photo.png", { type: "image/png" });
  const clipboardData = {
    items: [
      { kind: "string", type: "text/plain", getAsFile: () => null },
      { kind: "file", type: "image/png", getAsFile: () => image },
    ],
  };

  assert.equal(media.clipboardImageToFile(clipboardData), image);
});

test("clipboardImageToFile returns null when no image is available", () => {
  const clipboardData = {
    items: [{ kind: "file", type: "application/pdf", getAsFile: () => new File(["pdf"], "doc.pdf") }],
  };

  assert.equal(media.clipboardImageToFile(clipboardData), null);
  assert.equal(media.clipboardImageToFile(null), null);
});

test("clipboardImageToFile skips image items that produce no file", () => {
  const image = new File(["image"], "photo.jpg", { type: "image/jpeg" });
  const clipboardData = {
    items: [
      { kind: "file", type: "image/png", getAsFile: () => null },
      { kind: "file", type: "image/jpeg", getAsFile: () => image },
    ],
  };

  assert.equal(media.clipboardImageToFile(clipboardData), image);
});
