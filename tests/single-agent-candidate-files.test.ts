import assert from "node:assert/strict";
import test from "node:test";

import {
  extractSingleAgentFilesAllowedFromGoal,
  selectSingleAgentAllowedCandidateFiles,
  selectSmallCodingCandidateFiles
} from "../src/workflows/single-agent-stage-executor";

test("single-agent candidate selection provides new-file scaffold scope for empty project initialization", () => {
  const candidates = selectSmallCodingCandidateFiles(
    "Initialize only the foundational Phigure monorepo scaffold for native iOS, native Android, shared backend contracts, shared prompt/model-call contracts, shared assets, generated audio/static asset locations, and setup documentation.",
    []
  );

  assert.ok(candidates.includes("README.md"));
  assert.ok(candidates.includes("apps/ios/README.md"));
  assert.ok(candidates.includes("apps/ios/Phigure/Views/OnboardingView.swift"));
  assert.ok(candidates.indexOf("apps/ios/Phigure/Views/OnboardingView.swift") < 8);
  assert.ok(candidates.includes("apps/android/README.md"));
  assert.ok(candidates.includes("packages/backend-contracts/README.md"));
  assert.ok(candidates.includes("packages/ai-contracts/README.md"));
  assert.ok(candidates.includes("shared/assets/README.md"));
});

test("single-agent candidate selection includes explicitly mentioned existing files", () => {
  const files = [
    "index.html",
    "assets/gallery.css",
    "README.md"
  ];

  const candidates = selectSmallCodingCandidateFiles(
    "Create an index.html file that shows every SVG icon as thumbnails.",
    files
  );

  assert.equal(candidates[0], "index.html");
});

test("single-agent candidate selection includes root web files as fallback", () => {
  const candidates = selectSmallCodingCandidateFiles("Update the gallery styling.", [
    "index.html",
    "style.css",
    "main.js",
    "images/logo.svg"
  ]);

  assert.deepEqual(candidates.slice(0, 3), ["index.html", "style.css", "main.js"]);
});

test("single-agent candidate selection includes source and test files for generic implementation requests", () => {
  const candidates = selectSmallCodingCandidateFiles(
    "Add a VIP customer escalation rule to the support-ticket prioritizer and update tests.",
    [
      "README.md",
      "package.json",
      "src/ticket-prioritizer.js",
      "test/perf-check.js",
      "test/prioritizer.test.js"
    ]
  );

  assert.ok(candidates.includes("src/ticket-prioritizer.js"));
  assert.ok(candidates.includes("test/prioritizer.test.js"));
  assert.ok(candidates.indexOf("src/ticket-prioritizer.js") < 8);
  assert.ok(candidates.indexOf("test/prioritizer.test.js") < 8);
});

test("single-agent candidate selection keeps explicitly named file as target scope", () => {
  const candidates = selectSmallCodingCandidateFiles(
    "Please update the index.html file so that the svg files that are white have a dark color background.",
    [
      "index.html",
      "Zoom.html",
      "Origin.html",
      "style.css"
    ]
  );

  assert.deepEqual(candidates, ["index.html"]);
});

test("single-agent candidate selection honors explicit target in large static projects", () => {
  const files = [
    ...Array.from({ length: 220 }, (_, index) => `Assets/file-${String(index).padStart(3, "0")}.svg`),
    "Origin Financial _ All-in-One Financial Platform for Budgeting, Investing & AI Planning.html",
    "Zoom.html",
    "index.html"
  ].sort();

  const candidates = selectSmallCodingCandidateFiles(
    "Project: TestSite\n\nPlease update the index.html file for the SVG gallery, so that the SVG files that are white have a dark color background, vs the current transparency we have now. Do not attempt to edit any other file but the index.html file.",
    files
  );

  assert.deepEqual(candidates, ["index.html"]);
});

test("single-agent editable scope expands delegated absolute filesAllowed globs", () => {
  const repoPath = "/Users/paulboutin/projects/Phigure";
  const goal = [
    "Track iOS project files and fix Xcode references.",
    "   Files allowed: /Users/paulboutin/projects/Phigure/apps/ios/Phigure.xcodeproj/**, /Users/paulboutin/projects/Phigure/apps/ios/Phigure/**, /Users/paulboutin/projects/Phigure/apps/ios/.DS_Store, /Users/paulboutin/projects/Phigure/apps/ios/README.md"
  ].join("\n");
  const allowed = extractSingleAgentFilesAllowedFromGoal(goal, repoPath);

  assert.deepEqual(allowed, [
    "apps/ios/Phigure.xcodeproj/**",
    "apps/ios/Phigure/**",
    "apps/ios/.DS_Store",
    "apps/ios/README.md"
  ]);

  const candidates = selectSingleAgentAllowedCandidateFiles(allowed, [
    "README.md",
    "apps/ios/.DS_Store",
    "apps/ios/Phigure.xcodeproj/project.pbxproj",
    "apps/ios/Phigure/App/AppState.swift",
    "apps/ios/Phigure/Models/OnboardingModels.swift",
    "apps/ios/README.md"
  ]);

  assert.ok(candidates.includes("apps/ios/Phigure.xcodeproj/**"));
  assert.ok(candidates.includes("apps/ios/Phigure.xcodeproj/project.pbxproj"));
  assert.ok(candidates.includes("apps/ios/Phigure/App/AppState.swift"));
  assert.ok(candidates.includes("apps/ios/.DS_Store"));
  assert.ok(!candidates.includes("README.md"));
});
