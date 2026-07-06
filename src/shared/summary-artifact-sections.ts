const GENERATED_LIST_SECTION_RE = /^(?:#{1,6}\s+)?(?:agent\s+artifacts|debug\s+artifacts|key\s+artifacts|artifacts|changed\s+files?|files\s+changed|modified\s+files?|updated\s+files?|updated\s+files\s+in\s+the\s+repo)\s*:?\s*$/i;
const NON_ARTIFACT_SECTION_RE = /^(?:#{1,6}\s+\S|[A-Z][A-Za-z0-9 &/()_-]{1,60}:$)/;

export function removeGeneratedArtifactSectionsFromSummary(content: string): string {
  const lines = String(content || "").split("\n");
  const kept: string[] = [];
  let skippingGeneratedListSection = false;
  let removedGeneratedListSection = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (GENERATED_LIST_SECTION_RE.test(trimmed)) {
      skippingGeneratedListSection = true;
      removedGeneratedListSection = true;
      continue;
    }
    if (skippingGeneratedListSection) {
      if (trimmed && NON_ARTIFACT_SECTION_RE.test(trimmed) && !GENERATED_LIST_SECTION_RE.test(trimmed)) {
        skippingGeneratedListSection = false;
      } else {
        continue;
      }
    }
    kept.push(line);
  }

  return removedGeneratedListSection ? kept.join("\n").replace(/\n{3,}/g, "\n\n").trim() : content;
}
