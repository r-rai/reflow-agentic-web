// Deterministic offline benchmark regenerator for Reflow metrics (docs/metrics.json).
// Usage:
//   node scripts/app/bench-metrics.mjs --write
//   node scripts/app/bench-metrics.mjs --check
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const seedPath = path.join(rootDir, "seed/demo-data.json");
const outPath = path.join(rootDir, "docs/metrics.json");

async function loadEngines() {
  const tmpFile = path.join(os.tmpdir(), `reflow-bench-${process.pid}.mjs`);
  await build({
    stdin: {
      contents: `
        export { calcAPCA, calcFittsID, resolveClampedPalette, solveMinTargetPx } from ${JSON.stringify(path.join(rootDir, "lib/engines/apca.ts"))};
        export { auditSlyDataBoundary, sanitizeKinematicsForPeer } from ${JSON.stringify(path.join(rootDir, "lib/engines/kinematics.ts"))};
        export { averageClauseWords, splitIntoClauses } from ${JSON.stringify(path.join(rootDir, "lib/engines/clause-parser.ts"))};
        export { verifyClausePreservation } from ${JSON.stringify(path.join(rootDir, "lib/engines/verbatim-guard.ts"))};
      `,
      resolveDir: rootDir,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: tmpFile,
  });
  try {
    return await import(pathToFileURL(tmpFile).href);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
}

async function computeMetrics() {
  const {
    calcAPCA,
    calcFittsID,
    resolveClampedPalette,
    solveMinTargetPx,
    auditSlyDataBoundary,
    sanitizeKinematicsForPeer,
    averageClauseWords,
    splitIntoClauses,
    verifyClausePreservation,
  } = await loadEngines();

  const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
  const rawBodyLc = Math.abs(calcAPCA("#3f3d38", "#f2efe9"));
  const lightPal = resolveClampedPalette("light", 0.52);
  const highPal = resolveClampedPalette("high-contrast", 0.9);
  const rawTargetPx = 18;
  const adaptedTargetPx = solveMinTargetPx(
    seed.kinematicsPresets[0].slyData.jitterPx,
    seed.kinematicsPresets[0].slyData.zoomScale,
  );

  let totalParagraphs = 0;
  let passedVerbatim = 0;
  let rawSentences = 0;
  let rawWords = 0;
  let clauseCount = 0;
  let clauseWords = 0;

  for (const doc of seed.documents) {
    for (const p of doc.paragraphs) {
      totalParagraphs++;
      const sents = p.text.split(/(?<=[.!?])\s+/).filter(Boolean);
      rawSentences += sents.length;
      rawWords += p.text.trim().split(/\s+/).filter(Boolean).length;

      const clauses = splitIntoClauses(p.text);
      const v = verifyClausePreservation(p.text, clauses);
      if (v.valid) passedVerbatim++;
      clauseCount += clauses.length;
      clauseWords += averageClauseWords(clauses) * clauses.length;
    }
  }

  const tamperRes = verifyClausePreservation(
    seed.tamperTestCase.originalText,
    seed.tamperTestCase.tamperedText,
  );

  const leakBytes = seed.kinematicsPresets.reduce((sum, preset) => {
    const out = sanitizeKinematicsForPeer(preset.slyData);
    return sum + auditSlyDataBoundary(preset.slyData, out).biometricBytesLeaked;
  }, 0);

  return {
    version: "1.0.0",
    seedVersion: seed.version,
    documentsEvaluated: seed.documents.length,
    paragraphsEvaluated: totalParagraphs,
    verbatimPassRatePct: Math.round((passedVerbatim / totalParagraphs) * 1000) / 10,
    tamperRejected: !tamperRes.valid,
    biometricBytesLeaked: leakBytes,
    contrastApcaLc: {
      rawOriginal: rawBodyLc,
      adaptedLight: lightPal.bodyLc,
      adaptedHighContrast: highPal.bodyLc,
    },
    fittsTarget: {
      rawMinHeightPx: rawTargetPx,
      adaptedSteadyHandPx: adaptedTargetPx,
      rawIdBits: calcFittsID(240, rawTargetPx),
      adaptedIdBits: calcFittsID(240, adaptedTargetPx),
    },
    avgWordsPerBlock: {
      rawSentence: Math.round((rawWords / rawSentences) * 10) / 10,
      adaptedClause: Math.round((clauseWords / clauseCount) * 10) / 10,
    },
  };
}

const mode = process.argv.includes("--write") ? "write" : "check";
const computed = await computeMetrics();
const serialized = JSON.stringify(computed, null, 2) + "\n";

if (mode === "write") {
  fs.writeFileSync(outPath, serialized, "utf8");
  console.log("Wrote docs/metrics.json");
} else {
  if (!fs.existsSync(outPath)) {
    console.error("ERROR: docs/metrics.json missing. Run with --write first.");
    process.exit(1);
  }
  const existing = fs.readFileSync(outPath, "utf8");
  if (existing !== serialized) {
    console.error("ERROR: docs/metrics.json is stale. Re-run with --write.");
    process.exit(1);
  }
  console.log("OK: docs/metrics.json matches deterministic computation.");
}
