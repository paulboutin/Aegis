import { ChildProcess, execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import type { BrowserQaEvidenceArtifact, BrowserQaViewport, TaskContract } from "../shared/types";
import type { ToolHandlerContext, ToolRegistry } from "./index";

const execFileAsync = promisify(execFile);

export interface BrowserCaptureInput {
  url: string;
  viewports?: BrowserQaViewport[];
  waitMs?: number;
  interactions?: BrowserInteractionStep[];
  followLinks?: BrowserFollowLinksOptions;
  authenticatedChrome?: {
    enabled?: boolean;
    devtoolsEndpoint?: string;
    useActivePage?: boolean;
  };
}

export interface BrowserFollowLinksOptions {
  enabled?: boolean;
  maxSteps?: number;
  maxScreens?: number;
  maxCandidatesPerScreen?: number;
  sameOriginOnly?: boolean;
  includeButtons?: boolean;
}

export type BrowserInteractionStep =
  | { action: "click"; selector: string; description?: string; timeoutMs?: number }
  | { action: "type"; selector: string; text: string; description?: string; timeoutMs?: number }
  | { action: "navigate"; url: string; description?: string }
  | { action: "wait"; milliseconds: number; description?: string }
  | { action: "waitForSelector"; selector: string; description?: string; timeoutMs?: number };

export interface BrowserInteractionResult {
  action: BrowserInteractionStep["action"];
  status: "completed" | "failed";
  selector?: string;
  url?: string;
  description?: string;
  error?: string;
}

export interface BrowserCaptureViewportResult {
  label: string;
  stateLabel?: string;
  viewport: BrowserQaViewport;
  screenshotPath: string;
  domPath: string;
  consolePath: string;
  networkPath: string;
  accessibilityPath: string;
  title?: string;
  domExcerpt: string;
  consoleEventCount: number;
  failedRequestCount: number;
  accessibilityNodeCount: number;
  interactions: BrowserInteractionResult[];
  uxSignals?: BrowserCaptureUxSignals;
}

export interface BrowserCaptureOutput {
  targetUrl: string;
  artifactPaths: string[];
  evidence: BrowserQaEvidenceArtifact[];
  captures: BrowserCaptureViewportResult[];
  warnings: string[];
}

export interface BrowserCaptureUxSignals {
  processingState: boolean;
  processingText?: string;
  disabledControlCount: number;
  disabledTextInputCount: number;
  enabledActionLabels: string[];
  disabledControlLabels: string[];
  visibleInputPlaceholders: string[];
}

interface BrowserTelemetryArtifact {
  available: boolean;
  targetUrl: string;
  viewport: BrowserQaViewport;
  label: string;
  capturedAt: string;
  consoleEvents: BrowserConsoleEvent[];
  networkEvents: BrowserNetworkEvent[];
  failedRequests: BrowserNetworkEvent[];
  accessibility: BrowserAccessibilitySnapshot;
  error?: string;
}

interface BrowserConsoleEvent {
  type: string;
  level: string;
  text: string;
  url?: string;
  lineNumber?: number;
  columnNumber?: number;
  timestamp?: number;
}

interface BrowserNetworkEvent {
  requestId: string;
  url: string;
  method?: string;
  status?: number;
  statusText?: string;
  mimeType?: string;
  type?: string;
  errorText?: string;
  blockedReason?: string;
  timestamp?: number;
}

interface BrowserAccessibilitySnapshot {
  available: boolean;
  nodes: unknown[];
  nodeCount: number;
  interestingNodeCount: number;
  error?: string;
}


export function registerBrowserCaptureTools(registry: ToolRegistry): void {
  registry.register<BrowserCaptureInput, BrowserCaptureOutput>({
    id: "browser.capture-page",
    actionType: "browser-read",
    requiredAllowlist: ["browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network"],
    description: "Capture browser screenshots, DOM snapshots, console events, and network failures for a URL into the run workspace. For user-approved authenticated pages, set authenticatedChrome.enabled=true with a local Chrome DevTools endpoint such as http://127.0.0.1:9222.",
    target: (input) => input.url,
    describeResult: (result) => `${result.captures.length} viewport capture(s)`,
    handler: async (input, context) => captureBrowserPage(input, context)
  });

}

async function sleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (milliseconds <= 0) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(resolve, milliseconds);
    const abort = () => {
      clearTimeout(timeout);
      reject(new Error("Delay aborted."));
    };
    if (signal?.aborted) {
      abort();
      return;
    }
    signal?.addEventListener("abort", abort, { once: true });
  });
}


function isNodeError(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === code;
}

async function captureBrowserPage(input: BrowserCaptureInput, context: ToolHandlerContext): Promise<BrowserCaptureOutput> {
  ensureTaskAllowsAll(context.task, ["browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network"]);
  if (browserCaptureAuthenticatedChromeOptions(input)) {
    return captureBrowserPageWithChrome(input, context);
  }
  if (process.env.AGENT_HARNESS_BROWSER_BACKEND !== "chrome-cli" && !process.env.AGENT_HARNESS_CHROME_BIN) {
    try {
      return await captureBrowserPageWithPlaywright(input, context);
    } catch (error) {
      if (process.env.AGENT_HARNESS_BROWSER_BACKEND === "playwright") {
        throw error;
      }
    }
  }
  return captureBrowserPageWithChrome(input, context);
}

async function captureBrowserPageWithPlaywright(input: BrowserCaptureInput, context: ToolHandlerContext): Promise<BrowserCaptureOutput> {
  const targetUrl = normalizeBrowserCaptureUrl(input.url);
  const viewports = normalizeBrowserCaptureViewports(input.viewports);
  const interactions = normalizeBrowserInteractions(input.interactions);
  const followLinks = normalizeBrowserFollowLinks(input.followLinks);
  const { chromium } = await import("playwright");
  const browser = await launchPlaywrightBrowser(chromium);
  const captures: BrowserCaptureViewportResult[] = [];
  const evidence: BrowserQaEvidenceArtifact[] = [];
  const artifactPaths: string[] = [];
  const warnings: string[] = [];

  try {
    for (let index = 0; index < viewports.length; index += 1) {
      const viewport = viewports[index];
      const label = sanitizeArtifactSegment(viewport.label ?? (viewport.isMobile ? "mobile" : "desktop"), index + 1);
      const consoleEvents: BrowserConsoleEvent[] = [];
      const networkEvents: BrowserNetworkEvent[] = [];
      const interactionResults: BrowserInteractionResult[] = [];
      const browserContext = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: viewport.deviceScaleFactor ?? 1,
        isMobile: viewport.isMobile ?? false
      });
      const page = await browserContext.newPage();
      const capturedAt = new Date().toISOString();

      page.on("console", (message: any) => {
        consoleEvents.push({
          type: "console",
          level: typeof message.type === "function" ? message.type() : "log",
          text: typeof message.text === "function" ? message.text() : "",
          timestamp: Date.now() / 1000
        });
      });
      page.on("pageerror", (error: Error) => {
        consoleEvents.push({
          type: "exception",
          level: "error",
          text: error.message,
          timestamp: Date.now() / 1000
        });
      });
      page.on("response", (response: any) => {
        const status = typeof response.status === "function" ? response.status() : undefined;
        if (typeof status === "number" && status >= 400) {
          const request = typeof response.request === "function" ? response.request() : undefined;
          networkEvents.push({
            requestId: `${networkEvents.length + 1}`,
            url: typeof response.url === "function" ? response.url() : "",
            method: request && typeof request.method === "function" ? request.method() : undefined,
            status,
            statusText: typeof response.statusText === "function" ? response.statusText() : undefined,
            timestamp: Date.now() / 1000
          });
        }
      });
      page.on("requestfailed", (request: any) => {
        const failure = typeof request.failure === "function" ? request.failure() : undefined;
        networkEvents.push({
          requestId: `${networkEvents.length + 1}`,
          url: typeof request.url === "function" ? request.url() : "",
          method: typeof request.method === "function" ? request.method() : undefined,
          errorText: typeof failure?.errorText === "string" ? failure.errorText : "request failed",
          timestamp: Date.now() / 1000
        });
      });

      try {
        await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: Math.max(5000, input.waitMs ?? 1000) + 15000 });
        await page.waitForTimeout(Math.max(250, input.waitMs ?? 1000));
        let stateIndex = 0;
        const capturedStateKeys = new Set<string>();
        const captureState = async (stateLabel: string, stateInteractions: BrowserInteractionResult[]) => {
          const stateKey = await getPlaywrightStateKey(page);
          if (capturedStateKeys.has(stateKey)) {
            return { captured: false, stateKey };
          }
          capturedStateKeys.add(stateKey);
          stateIndex += 1;
          const stateSlug = sanitizeArtifactSegment(stateLabel, stateIndex);
          const stateArtifactLabel = `${label}-${stateSlug}`;
          const stateScreenshotPath = `qa/screenshots/${stateArtifactLabel}.png`;
          const stateDomPath = `qa/dom/${stateArtifactLabel}.html`;
          const stateConsolePath = `qa/console/${stateArtifactLabel}.json`;
          const stateNetworkPath = `qa/network/${stateArtifactLabel}.json`;
          const stateAccessibilityPath = `qa/accessibility/${stateArtifactLabel}.json`;
          const stateInteractionPath = `qa/interactions/${stateArtifactLabel}.json`;
          const stateCapturedAt = new Date().toISOString();
          const screenshotBytes = await page.screenshot({ fullPage: true, type: "png" });
          await context.workspace.writeBinaryArtifact(context.run, stateScreenshotPath, screenshotBytes);
          const liveUxSignals = await collectPlaywrightUxSignalsWithFallback(page).catch(() => undefined);
          const dom = await promiseWithTimeout(
            page.content(),
            5000,
            `<!doctype html><html><body><!-- DOM snapshot timed out for ${stateArtifactLabel}. --></body></html>`
          );
          const domExcerpt = simplifyHtmlToText(dom).slice(0, 1200);
          const uxSignals = liveUxSignals ?? inferBrowserCaptureUxSignalsFromHtml(dom, domExcerpt);
          const effectiveStateLabel = inferBrowserCaptureStateLabel(stateLabel, domExcerpt, uxSignals);
          await context.workspace.writeArtifact(context.run, stateDomPath, `${dom}\n`);
          const title = await promiseWithTimeout(page.title(), 2000, extractHtmlTitle(dom)).catch(() => extractHtmlTitle(dom));
          const accessibility = await promiseWithTimeout(
            capturePlaywrightAccessibility(page),
            5000,
            {
              available: false,
              nodeCount: 0,
              interestingNodeCount: 0,
              nodes: [],
              error: "Accessibility capture timed out."
            }
          );
          const failedRequests = networkEvents.filter((event) => typeof event.errorText === "string" || typeof event.blockedReason === "string" || (event.status ?? 0) >= 400).slice(0, 200);
          const telemetryBase = {
            available: true,
            targetUrl: page.url(),
            viewport,
            label: stateArtifactLabel,
            stateLabel: effectiveStateLabel,
            capturedAt: stateCapturedAt
          };
          await context.workspace.writeArtifact(context.run, stateConsolePath, `${JSON.stringify({ ...telemetryBase, consoleEvents: consoleEvents.slice(0, 200) }, null, 2)}\n`);
          await context.workspace.writeArtifact(context.run, stateNetworkPath, `${JSON.stringify({ ...telemetryBase, networkEvents: networkEvents.slice(0, 500), failedRequests }, null, 2)}\n`);
          await context.workspace.writeArtifact(
            context.run,
            stateAccessibilityPath,
            `${JSON.stringify({
              ...telemetryBase,
              available: accessibility.available,
              nodeCount: accessibility.nodeCount,
              interestingNodeCount: accessibility.interestingNodeCount,
              nodes: accessibility.nodes,
              error: accessibility.error
            }, null, 2)}\n`
          );
          if (stateInteractions.length > 0) {
            await context.workspace.writeArtifact(context.run, stateInteractionPath, `${JSON.stringify({ targetUrl, finalUrl: page.url(), viewport, label: stateArtifactLabel, stateLabel: effectiveStateLabel, capturedAt: stateCapturedAt, interactions: stateInteractions }, null, 2)}\n`);
          }
          if (!accessibility.available && accessibility.error) {
            warnings.push(`${stateArtifactLabel} accessibility telemetry unavailable: ${accessibility.error}`);
          }
          const paths = stateInteractions.length > 0
            ? [stateScreenshotPath, stateDomPath, stateConsolePath, stateNetworkPath, stateAccessibilityPath, stateInteractionPath]
            : [stateScreenshotPath, stateDomPath, stateConsolePath, stateNetworkPath, stateAccessibilityPath];
          artifactPaths.push(...paths);
          captures.push({
            label: stateArtifactLabel,
            stateLabel: effectiveStateLabel,
            viewport,
            screenshotPath: stateScreenshotPath,
            domPath: stateDomPath,
            consolePath: stateConsolePath,
            networkPath: stateNetworkPath,
            accessibilityPath: stateAccessibilityPath,
            title,
            domExcerpt,
            consoleEventCount: consoleEvents.length,
            failedRequestCount: failedRequests.length,
            accessibilityNodeCount: accessibility.nodeCount,
            interactions: stateInteractions,
            ...(uxSignals ? { uxSignals } : {})
          });
          evidence.push(
            { path: stateScreenshotPath, kind: "screenshot", viewport, description: `${stateArtifactLabel} screenshot${title ? ` for ${title}` : ""}.` },
            { path: stateDomPath, kind: "dom-snapshot", viewport, description: `${stateArtifactLabel} DOM snapshot${title ? ` for ${title}` : ""}.` },
            { path: stateConsolePath, kind: "console-log", viewport, description: `${stateArtifactLabel} console telemetry with ${consoleEvents.length} event(s).` },
            { path: stateNetworkPath, kind: "network-log", viewport, description: `${stateArtifactLabel} network telemetry with ${failedRequests.length} failed request(s).` },
            { path: stateAccessibilityPath, kind: "accessibility-tree", viewport, description: accessibility.available ? `${stateArtifactLabel} accessibility snapshot with ${accessibility.nodeCount} node(s).` : `${stateArtifactLabel} accessibility snapshot unavailable.` },
            ...(stateInteractions.length > 0 ? [{ path: stateInteractionPath, kind: "trace" as const, viewport, description: `${stateArtifactLabel} interaction step trace.` }] : [])
          );
          return { captured: true, stateKey };
        };
        await captureState("entry", []);
        for (const step of interactions) {
          interactionResults.push(await performPlaywrightInteractionStep(page, step));
        }
        if (interactions.length > 0) {
          await page.waitForTimeout(Math.max(250, input.waitMs ?? 1000));
          await captureState("post-access", interactionResults);
        }
        const visitedFollowTargets = new Set<string>();
        for (let stepIndex = 0; stepIndex < followLinks.maxSteps && captures.length < followLinks.maxScreens; stepIndex += 1) {
          const candidate = await selectPlaywrightFollowCandidate(page, targetUrl, followLinks, visitedFollowTargets);
          if (!candidate) {
            break;
          }
          visitedFollowTargets.add(candidate.key);
          const followResult = await clickPlaywrightFollowCandidate(page, candidate);
          warnings.push(...(followResult.status === "failed" ? [`${label} follow ${candidate.label} failed: ${followResult.error ?? "unknown error"}`] : []));
          if (followResult.status === "failed") {
            break;
          }
          await page.waitForTimeout(Math.max(500, input.waitMs ?? 1000));
          const waitResult = await waitForPlaywrightProcessingToSettle(page, {
            timeoutMs: 60000,
            pollMs: 1000,
            initialGraceMs: 3500,
            stableMs: 1500
          });
          if (waitResult.timedOut) {
            warnings.push(`${label} follow ${candidate.label} remained in a processing state after ${waitResult.elapsedMs}ms.`);
          }
          await captureState(candidate.label, [followResult]);
        }
        warnings.push(...interactionResults.filter((result) => result.status === "failed").map((result) => `${label} interaction ${result.action} failed: ${result.error ?? "unknown error"}`));
      } finally {
        await browserContext.close();
      }
    }
  } finally {
    await browser.close();
  }

  const output: BrowserCaptureOutput = {
    targetUrl,
    artifactPaths: [...artifactPaths, "qa/browser-capture.json"],
    evidence: [
      ...evidence,
      {
        path: "qa/browser-capture.json",
        kind: "trace",
        description: "Browser capture manifest."
      }
    ],
    captures,
    warnings
  };
  await context.workspace.writeArtifact(context.run, "qa/browser-capture.json", `${JSON.stringify(output, null, 2)}\n`);
  return output;
}

interface NormalizedBrowserFollowLinks {
  enabled: boolean;
  maxSteps: number;
  maxScreens: number;
  maxCandidatesPerScreen: number;
  sameOriginOnly: boolean;
  includeButtons: boolean;
}

interface PlaywrightFollowCandidate {
  index: number;
  selector: string;
  key: string;
  label: string;
  score: number;
}

function normalizeBrowserFollowLinks(value: BrowserFollowLinksOptions | undefined): NormalizedBrowserFollowLinks {
  const maxSteps = value?.enabled === true ? Math.min(Math.max(finitePositiveInt(value.maxSteps) || 6, 0), 12) : 0;
  const maxScreens = value?.enabled === true ? Math.min(Math.max(finitePositiveInt(value.maxScreens) || maxSteps + 1, 1), 20) : 1;
  return {
    enabled: value?.enabled === true,
    maxSteps,
    maxScreens,
    maxCandidatesPerScreen: value?.enabled === true ? Math.min(Math.max(finitePositiveInt(value.maxCandidatesPerScreen) || 3, 1), 8) : 1,
    sameOriginOnly: value?.sameOriginOnly !== false,
    includeButtons: value?.includeButtons !== false
  };
}

async function selectPlaywrightFollowCandidate(
  page: any,
  targetUrl: string,
  options: NormalizedBrowserFollowLinks,
  visited: Set<string>
): Promise<PlaywrightFollowCandidate | undefined> {
  return (await listPlaywrightFollowCandidates(page, targetUrl, options, visited))[0];
}

async function listPlaywrightFollowCandidates(
  page: any,
  targetUrl: string,
  options: NormalizedBrowserFollowLinks,
  visited: Set<string>
): Promise<PlaywrightFollowCandidate[]> {
  if (!options.enabled || options.maxSteps <= 0) {
    return [];
  }
  const selector = options.includeButtons
    ? 'a[href], button:not([disabled]), [role="link"], [role="button"]'
    : 'a[href], [role="link"]';
  const candidates = await page.locator(selector).evaluateAll((elements: Element[], args: { targetUrl: string; sameOriginOnly: boolean }) => {
    const targetOrigin = new URL(args.targetUrl, location.href).origin;
    return elements.map((element, index) => {
      const htmlElement = element as HTMLElement;
      const tagName = element.tagName.toLowerCase();
      const text = (htmlElement.innerText || element.textContent || element.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
      const href = element instanceof HTMLAnchorElement ? element.href : element.getAttribute("href");
      const role = element.getAttribute("role") || "";
      const rect = htmlElement.getBoundingClientRect();
      const visible = rect.width > 0 && rect.height > 0 && getComputedStyle(htmlElement).visibility !== "hidden" && getComputedStyle(htmlElement).display !== "none";
      const sameOrigin = href ? new URL(href, location.href).origin === targetOrigin : true;
      return { index, tagName, role, text, href: href || "", visible, sameOrigin };
    }).filter((candidate) => candidate.visible && candidate.text.length > 0 && (!args.sameOriginOnly || candidate.sameOrigin));
  }, { targetUrl, sameOriginOnly: options.sameOriginOnly }) as Array<{ index: number; tagName: string; role: string; text: string; href: string; visible: boolean; sameOrigin: boolean }>;

  const ranked = candidates
    .map((candidate) => {
      const key = candidate.href || `${candidate.tagName}:${candidate.role}:${candidate.text.toLowerCase()}`;
      return {
        index: candidate.index,
        selector,
        key,
        label: candidate.text,
        score: browserFollowCandidateScore(candidate.text, candidate.href)
      };
    })
    .filter((candidate) => candidate.score > 0 && !visited.has(candidate.key))
    .sort((left, right) => right.score - left.score);
  const unique: PlaywrightFollowCandidate[] = [];
  const seen = new Set<string>();
  for (const candidate of ranked) {
    if (seen.has(candidate.key)) {
      continue;
    }
    seen.add(candidate.key);
    unique.push(candidate);
  }
  return unique;
}

async function getPlaywrightStateKey(page: any): Promise<string> {
  const [url, title, text] = await Promise.all([
    Promise.resolve(page.url()).catch(() => ""),
    page.title().catch(() => ""),
    page.locator("body").innerText({ timeout: 1000 }).catch(() => "")
  ]);
  return createHash("sha1")
    .update(String(url).replace(/#.*$/, ""))
    .update("\n")
    .update(String(title))
    .update("\n")
    .update(String(text).replace(/\s+/g, " ").trim().slice(0, 3000))
    .digest("hex");
}

async function waitForPlaywrightProcessingToSettle(
  page: any,
  options: { timeoutMs: number; pollMs: number; initialGraceMs?: number; stableMs?: number }
): Promise<{ settled: boolean; timedOut: boolean; elapsedMs: number }> {
  const startedAt = Date.now();
  const initialGraceMs = options.initialGraceMs ?? 2500;
  const stableMs = options.stableMs ?? 1000;
  let sawProcessing = false;
  let nonProcessingSince: number | undefined;
  while (Date.now() - startedAt < options.timeoutMs) {
    const elapsedMs = Date.now() - startedAt;
    const signals = await collectPlaywrightUxSignalsWithFallback(page).catch(() => undefined);
    if (signals?.processingState) {
      sawProcessing = true;
      nonProcessingSince = undefined;
    } else if (sawProcessing) {
      nonProcessingSince ??= Date.now();
      if (Date.now() - nonProcessingSince >= stableMs) {
        return { settled: true, timedOut: false, elapsedMs };
      }
    } else if (elapsedMs >= initialGraceMs) {
      return { settled: false, timedOut: false, elapsedMs };
    }
    await page.waitForTimeout(options.pollMs);
  }
  return { settled: false, timedOut: sawProcessing, elapsedMs: Date.now() - startedAt };
}

async function collectPlaywrightUxSignalsWithFallback(page: any): Promise<BrowserCaptureUxSignals | undefined> {
  try {
    return await collectPlaywrightUxSignals(page);
  } catch {
    const dom = await page.content().catch(() => "");
    return inferBrowserCaptureUxSignalsFromHtml(dom);
  }
}

async function collectPlaywrightUxSignals(page: any): Promise<BrowserCaptureUxSignals> {
  return await page.evaluate(() => {
    const text = (document.body?.innerText || "").replace(/\s+/g, " ").trim();
    const processingMatches = text.match(/\b(?:synthesizing|loading|processing|preparing|generating|behind-the-scenes|please wait|hang tight)\b|(?:working a little behind-the-scenes magic|lining up your next big wins|sprinkling in your personal flavor|sculpting your phigure|hunting for lightbulb moments|warming up (?:your )?[a-z][a-z0-9' -]{0,40})/gi) || [];
    const visible = (element: Element): boolean => {
      const html = element as HTMLElement;
      const rect = html.getBoundingClientRect();
      const style = window.getComputedStyle(html);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    };
    const controls = Array.from(document.querySelectorAll("button,input,textarea,select,[role='button'],[role='textbox']"))
      .filter(visible);
    const labelFor = (element: Element): string => {
      const html = element as HTMLElement;
      const aria = element.getAttribute("aria-label") || element.getAttribute("placeholder") || element.getAttribute("title") || "";
      return (aria || html.innerText || element.textContent || "").replace(/\s+/g, " ").trim();
    };
    const disabledControls = controls.filter((element) => {
      const form = element as HTMLInputElement | HTMLTextAreaElement | HTMLButtonElement | HTMLSelectElement;
      return Boolean(form.disabled) || element.getAttribute("aria-disabled") === "true";
    });
    const disabledTextInputs = disabledControls.filter((element) => {
      const tag = element.tagName.toLowerCase();
      const type = (element.getAttribute("type") || "text").toLowerCase();
      const role = (element.getAttribute("role") || "").toLowerCase();
      return tag === "textarea" || role === "textbox" || (tag === "input" && ["text", "search", "email", "tel", "url", "password"].includes(type));
    });
    const enabledActions = controls
      .filter((element) => !disabledControls.includes(element))
      .map(labelFor)
      .filter(Boolean)
      .slice(0, 12);
    const placeholders = Array.from(document.querySelectorAll("input,textarea"))
      .filter(visible)
      .map((element) => element.getAttribute("placeholder") || "")
      .filter(Boolean)
      .slice(0, 12);
    return {
      processingState: processingMatches.length > 0,
      processingText: processingMatches.length > 0 ? Array.from(new Set(processingMatches.map((item) => item.toLowerCase()))).join(", ") : undefined,
      disabledControlCount: disabledControls.length,
      disabledTextInputCount: disabledTextInputs.length,
      enabledActionLabels: enabledActions,
      disabledControlLabels: disabledControls.map(labelFor).filter(Boolean).slice(0, 12),
      visibleInputPlaceholders: placeholders
    };
  });
}

function inferBrowserCaptureUxSignalsFromHtml(dom: string, textExcerpt?: string): BrowserCaptureUxSignals | undefined {
  const text = (textExcerpt || simplifyHtmlToText(dom)).replace(/\s+/g, " ").trim();
  if (!dom && !text) {
    return undefined;
  }
  const processingMatches = text.match(/\b(?:synthesizing|loading|processing|preparing|generating|behind-the-scenes|please wait|hang tight)\b|(?:working a little behind-the-scenes magic|lining up your next big wins|sprinkling in your personal flavor|sculpting your phigure|hunting for lightbulb moments|warming up (?:your )?[a-z][a-z0-9' -]{0,40})/gi) || [];
  const controls: Array<{ tag: string; attrs: string; label: string; disabled: boolean; textInput: boolean; placeholder?: string }> = [];
  const pairedControlPattern = /<(button|textarea|select)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  for (const match of dom.matchAll(pairedControlPattern)) {
    const tag = (match[1] ?? "").toLowerCase();
    const attrs = match[2] ?? "";
    const label = normalizeBrowserSignalLabel(`${htmlAttributeValue(attrs, "aria-label") ?? htmlAttributeValue(attrs, "placeholder") ?? ""} ${stripHtml(match[3] ?? "")}`);
    const disabled = /\bdisabled\b/i.test(attrs) || /aria-disabled\s*=\s*["']?true\b/i.test(attrs);
    controls.push({
      tag,
      attrs,
      label,
      disabled,
      textInput: tag === "textarea",
      placeholder: htmlAttributeValue(attrs, "placeholder")
    });
  }
  const inputPattern = /<input\b([^>]*)>/gi;
  for (const match of dom.matchAll(inputPattern)) {
    const attrs = match[1] ?? "";
    const type = (htmlAttributeValue(attrs, "type") ?? "text").toLowerCase();
    const placeholder = htmlAttributeValue(attrs, "placeholder");
    const label = normalizeBrowserSignalLabel(htmlAttributeValue(attrs, "aria-label") ?? placeholder ?? htmlAttributeValue(attrs, "name") ?? "");
    const disabled = /\bdisabled\b/i.test(attrs) || /aria-disabled\s*=\s*["']?true\b/i.test(attrs);
    controls.push({
      tag: "input",
      attrs,
      label,
      disabled,
      textInput: ["text", "search", "email", "tel", "url", "password"].includes(type),
      placeholder
    });
  }
  const roleControlPattern = /<([a-z0-9-]+)\b([^>]*(?:role\s*=\s*["']?(?:button|textbox)["']?)[^>]*)>([\s\S]*?)<\/\1>/gi;
  for (const match of dom.matchAll(roleControlPattern)) {
    const attrs = match[2] ?? "";
    const role = (htmlAttributeValue(attrs, "role") ?? "").toLowerCase();
    const label = normalizeBrowserSignalLabel(`${htmlAttributeValue(attrs, "aria-label") ?? htmlAttributeValue(attrs, "placeholder") ?? ""} ${stripHtml(match[3] ?? "")}`);
    const disabled = /\bdisabled\b/i.test(attrs) || /aria-disabled\s*=\s*["']?true\b/i.test(attrs);
    controls.push({
      tag: role,
      attrs,
      label,
      disabled,
      textInput: role === "textbox",
      placeholder: htmlAttributeValue(attrs, "placeholder")
    });
  }
  const disabledControls = controls.filter((control) => control.disabled);
  const enabledActions = controls
    .filter((control) => !control.disabled && control.label)
    .map((control) => control.label)
    .slice(0, 12);
  return {
    processingState: processingMatches.length > 0,
    processingText: processingMatches.length > 0 ? Array.from(new Set(processingMatches.map((item) => item.toLowerCase()))).join(", ") : undefined,
    disabledControlCount: disabledControls.length,
    disabledTextInputCount: disabledControls.filter((control) => control.textInput).length,
    enabledActionLabels: enabledActions,
    disabledControlLabels: disabledControls.map((control) => control.label).filter(Boolean).slice(0, 12),
    visibleInputPlaceholders: controls.map((control) => control.placeholder).filter((value): value is string => Boolean(value)).slice(0, 12)
  };
}

function inferBrowserCaptureStateLabel(
  currentLabel: string,
  domExcerpt: string,
  signals?: BrowserCaptureUxSignals
): string {
  if (signals?.processingState) {
    return currentLabel;
  }
  if (/\b(dashboard|morning session|assistant advice|personalized advice|welcome to your new dashboard|focus reset|optimal movement|high-protein refuel)\b/i.test(domExcerpt)) {
    return "dashboard";
  }
  return currentLabel;
}

function htmlAttributeValue(attrs: string, name: string): string | undefined {
  const pattern = new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = attrs.match(pattern);
  const value = match?.[2] ?? match?.[3] ?? match?.[4];
  return value ? decodeHtml(value).trim() : undefined;
}

function normalizeBrowserSignalLabel(value: string): string {
  return decodeHtml(value).replace(/\s+/g, " ").trim();
}

async function promiseWithTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  let timeout: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timeout = setTimeout(() => resolve(fallback), timeoutMs);
      })
    ]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}

function browserFollowCandidateScore(text: string, href: string): number {
  const label = `${text} ${href}`.toLowerCase();
  if (/\b(log\s*out|logout|sign\s*out|delete|remove|disconnect|cancel|back|previous|voice|microphone)\b/.test(label)) {
    return -100;
  }
  let score = href ? 30 : 20;
  if (/\b(text|continue|next|start|begin|open|view|details|learn|prefer|skip)\b/.test(label)) {
    score += 40;
  }
  if (/\b(settings|profile|account|help|terms|privacy)\b/.test(label)) {
    score -= 15;
  }
  if (label.length > 120) {
    score -= 10;
  }
  return score;
}

async function clickPlaywrightFollowCandidate(page: any, candidate: PlaywrightFollowCandidate): Promise<BrowserInteractionResult> {
  try {
    await page.locator(candidate.selector).nth(candidate.index).click({ timeout: 5000, noWaitAfter: true });
    return { action: "click", status: "completed", selector: `${candidate.selector} >> nth=${candidate.index}`, description: `Followed ${candidate.label}` };
  } catch (error) {
    try {
      await page.locator(candidate.selector).nth(candidate.index).evaluate((element: HTMLElement) => element.click(), { timeout: 3000 });
      return {
        action: "click",
        status: "completed",
        selector: `${candidate.selector} >> nth=${candidate.index}`,
        description: `Followed ${candidate.label} with DOM click fallback.`
      };
    } catch (fallbackError) {
      const primaryMessage = error instanceof Error ? error.message : String(error);
      const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
      return {
        action: "click",
        status: "failed",
        selector: `${candidate.selector} >> nth=${candidate.index}`,
        description: `Followed ${candidate.label}`,
        error: `${primaryMessage}; DOM click fallback failed: ${fallbackMessage}`
      };
    }
  }
}

async function launchPlaywrightBrowser(chromium: any): Promise<any> {
  const channel = process.env.AGENT_HARNESS_PLAYWRIGHT_CHANNEL ?? "chrome";
  try {
    return await chromium.launch({ headless: true, channel });
  } catch (error) {
    if (process.env.AGENT_HARNESS_PLAYWRIGHT_CHANNEL) {
      throw error;
    }
    return chromium.launch({ headless: true });
  }
}

async function performPlaywrightInteractionStep(page: any, step: BrowserInteractionStep): Promise<BrowserInteractionResult> {
  try {
    switch (step.action) {
      case "navigate":
        await page.goto(normalizeBrowserCaptureUrl(step.url), { waitUntil: "domcontentloaded", timeout: 10000 });
        return { action: step.action, status: "completed", url: step.url, description: step.description };
      case "wait":
        await page.waitForTimeout(Math.max(0, step.milliseconds));
        return { action: step.action, status: "completed", description: step.description };
      case "waitForSelector":
        await page.waitForSelector(step.selector, { timeout: step.timeoutMs ?? 5000 });
        return { action: step.action, status: "completed", selector: step.selector, description: step.description };
      case "click":
        await page.locator(step.selector).click({ timeout: step.timeoutMs ?? 5000 });
        return { action: step.action, status: "completed", selector: step.selector, description: step.description };
      case "type":
        await page.locator(step.selector).fill(step.text, { timeout: step.timeoutMs ?? 5000 });
        return { action: step.action, status: "completed", selector: step.selector, description: step.description };
    }
  } catch (error) {
    const selector = "selector" in step ? step.selector : undefined;
    const url = "url" in step ? step.url : undefined;
    return {
      action: step.action,
      status: "failed",
      selector,
      url,
      description: step.description,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

async function capturePlaywrightAccessibility(page: any): Promise<BrowserAccessibilitySnapshot> {
  try {
    if (page.accessibility && typeof page.accessibility.snapshot === "function") {
      return flattenPlaywrightAccessibilitySnapshot(await page.accessibility.snapshot({ interestingOnly: false }));
    }
    if (page.context && typeof page.context === "function") {
      const session = await page.context().newCDPSession(page);
      try {
        return normalizeAccessibilitySnapshot(await session.send("Accessibility.getFullAXTree"));
      } finally {
        await session.detach().catch(() => undefined);
      }
    }
    return { available: false, nodes: [], nodeCount: 0, interestingNodeCount: 0, error: "Playwright accessibility API is unavailable." };
  } catch (error) {
    return {
      available: false,
      nodes: [],
      nodeCount: 0,
      interestingNodeCount: 0,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

function flattenPlaywrightAccessibilitySnapshot(snapshot: unknown): BrowserAccessibilitySnapshot {
  const nodes: unknown[] = [];
  const visit = (value: unknown): void => {
    if (nodes.length >= 1000) {
      return;
    }
    const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
    if (!record) {
      return;
    }
    nodes.push({
      role: typeof record.role === "string" ? record.role : undefined,
      name: typeof record.name === "string" ? record.name : undefined,
      value: typeof record.value === "string" || typeof record.value === "number" ? record.value : undefined,
      disabled: typeof record.disabled === "boolean" ? record.disabled : undefined,
      focused: typeof record.focused === "boolean" ? record.focused : undefined
    });
    const children = Array.isArray(record.children) ? record.children : [];
    for (const child of children) {
      visit(child);
    }
  };
  visit(snapshot);
  return {
    available: true,
    nodes,
    nodeCount: nodes.length,
    interestingNodeCount: nodes.filter((node) => {
      const record = typeof node === "object" && node !== null ? (node as Record<string, unknown>) : {};
      return typeof record.role === "string" || typeof record.name === "string";
    }).length
  };
}

async function captureBrowserPageWithChrome(input: BrowserCaptureInput, context: ToolHandlerContext): Promise<BrowserCaptureOutput> {
  ensureTaskAllowsAll(context.task, ["browser:control", "browser:screenshot", "browser:dom", "browser:console", "browser:network"]);
  const authenticatedChrome = browserCaptureAuthenticatedChromeOptions(input);
  if (authenticatedChrome) {
    return captureBrowserPageWithAttachedChrome(input, context, authenticatedChrome);
  }
  const targetUrl = normalizeBrowserCaptureUrl(input.url);
  const viewports = normalizeBrowserCaptureViewports(input.viewports);
  const interactions = normalizeBrowserInteractions(input.interactions);
  const chromeBin = await resolveChromeExecutable();
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "agent-harness-browser-"));
  const captures: BrowserCaptureViewportResult[] = [];
  const evidence: BrowserQaEvidenceArtifact[] = [];
  const artifactPaths: string[] = [];
  const warnings: string[] = [];

  try {
    for (let index = 0; index < viewports.length; index += 1) {
      const viewport = viewports[index];
      const label = sanitizeArtifactSegment(viewport.label ?? (viewport.isMobile ? "mobile" : "desktop"), index + 1);
      const screenshotTempPath = path.join(tempRoot, `${label}.png`);
      const screenshotPath = `qa/screenshots/${label}.png`;
      const domPath = `qa/dom/${label}.html`;
      const consolePath = `qa/console/${label}.json`;
      const networkPath = `qa/network/${label}.json`;
      const accessibilityPath = `qa/accessibility/${label}.json`;
      const screenshotProfile = path.join(tempRoot, `${label}-screenshot-profile`);
      const domProfile = path.join(tempRoot, `${label}-dom-profile`);
      const cdpProfile = path.join(tempRoot, `${label}-cdp-profile`);
      const baseArgs = buildChromeBaseArgs(viewport, input.waitMs);
      if (interactions.length > 0) {
        const interactive = await captureInteractiveBrowserViewport(chromeBin, baseArgs, targetUrl, viewport, label, cdpProfile, input.waitMs, interactions, context);
        captures.push(interactive.capture);
        evidence.push(...interactive.evidence);
        artifactPaths.push(...interactive.artifactPaths);
        warnings.push(...interactive.warnings);
        continue;
      }

      await execFileAsync(
        chromeBin,
        [
          ...baseArgs,
          `--user-data-dir=${screenshotProfile}`,
          `--screenshot=${screenshotTempPath}`,
          targetUrl
        ],
        {
          timeout: Math.max(5000, input.waitMs ?? 1000) + 15000,
          signal: context.signal
        }
      );
      const screenshotBytes = await fs.readFile(screenshotTempPath);
      await context.workspace.writeBinaryArtifact(context.run, screenshotPath, screenshotBytes);

      const domResult = await execFileAsync(
        chromeBin,
        [
          ...baseArgs,
          `--user-data-dir=${domProfile}`,
          "--dump-dom",
          targetUrl
        ],
        {
          timeout: Math.max(5000, input.waitMs ?? 1000) + 15000,
          maxBuffer: 1024 * 1024 * 8,
          signal: context.signal
        }
      );
      const dom = domResult.stdout || "";
      await context.workspace.writeArtifact(context.run, domPath, dom);
      const telemetry = await collectBrowserTelemetry(chromeBin, baseArgs, targetUrl, viewport, label, cdpProfile, input.waitMs, context.signal);
      await context.workspace.writeArtifact(
        context.run,
        consolePath,
        `${JSON.stringify({
          available: telemetry.available,
          targetUrl: telemetry.targetUrl,
          viewport: telemetry.viewport,
          label: telemetry.label,
          capturedAt: telemetry.capturedAt,
          consoleEvents: telemetry.consoleEvents,
          error: telemetry.error
        }, null, 2)}\n`
      );
      await context.workspace.writeArtifact(
        context.run,
        networkPath,
        `${JSON.stringify({
          available: telemetry.available,
          targetUrl: telemetry.targetUrl,
          viewport: telemetry.viewport,
          label: telemetry.label,
          capturedAt: telemetry.capturedAt,
          networkEvents: telemetry.networkEvents,
          failedRequests: telemetry.failedRequests,
          error: telemetry.error
        }, null, 2)}\n`
      );
      await context.workspace.writeArtifact(
        context.run,
        accessibilityPath,
        `${JSON.stringify({
          available: telemetry.accessibility.available,
          targetUrl: telemetry.targetUrl,
          viewport: telemetry.viewport,
          label: telemetry.label,
          capturedAt: telemetry.capturedAt,
          nodeCount: telemetry.accessibility.nodeCount,
          interestingNodeCount: telemetry.accessibility.interestingNodeCount,
          nodes: telemetry.accessibility.nodes,
          error: telemetry.accessibility.error ?? telemetry.error
        }, null, 2)}\n`
      );
      if (telemetry.error) {
        warnings.push(`${label} CDP telemetry unavailable: ${telemetry.error}`);
      } else if (!telemetry.accessibility.available && telemetry.accessibility.error) {
        warnings.push(`${label} accessibility telemetry unavailable: ${telemetry.accessibility.error}`);
      }

      const title = extractHtmlTitle(dom);
      const domExcerpt = simplifyHtmlToText(dom).slice(0, 1200);
      const uxSignals = inferBrowserCaptureUxSignalsFromHtml(dom, domExcerpt);
      captures.push({
        label,
        viewport,
        screenshotPath,
        domPath,
        consolePath,
        networkPath,
        accessibilityPath,
        title,
        domExcerpt,
        consoleEventCount: telemetry.consoleEvents.length,
        failedRequestCount: telemetry.failedRequests.length,
        accessibilityNodeCount: telemetry.accessibility.nodeCount,
        interactions: [],
        ...(uxSignals ? { uxSignals } : {})
      });
      evidence.push(
        {
          path: screenshotPath,
          kind: "screenshot",
          viewport,
          description: `${label} screenshot${title ? ` for ${title}` : ""}.`
        },
        {
          path: domPath,
          kind: "dom-snapshot",
          viewport,
          description: `${label} DOM snapshot${title ? ` for ${title}` : ""}.`
        },
        {
          path: consolePath,
          kind: "console-log",
          viewport,
          description: telemetry.available
            ? `${label} console telemetry with ${telemetry.consoleEvents.length} event(s).`
            : `${label} console telemetry unavailable.`
        },
        {
          path: networkPath,
          kind: "network-log",
          viewport,
          description: telemetry.available
            ? `${label} network telemetry with ${telemetry.failedRequests.length} failed request(s).`
            : `${label} network telemetry unavailable.`
        },
        {
          path: accessibilityPath,
          kind: "accessibility-tree",
          viewport,
          description: telemetry.accessibility.available
            ? `${label} accessibility tree with ${telemetry.accessibility.nodeCount} node(s).`
            : `${label} accessibility tree unavailable.`
        }
      );
      artifactPaths.push(screenshotPath, domPath, consolePath, networkPath, accessibilityPath);
    }
  } finally {
    try {
      await fs.rm(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      warnings.push(`Temporary browser profile cleanup failed after capture: ${message}`);
    }
  }

  const output: BrowserCaptureOutput = {
    targetUrl,
    artifactPaths: [...artifactPaths, "qa/browser-capture.json"],
    evidence: [
      ...evidence,
      {
        path: "qa/browser-capture.json",
        kind: "trace",
        description: "Browser capture manifest."
      }
    ],
    captures,
    warnings
  };
  await context.workspace.writeArtifact(context.run, "qa/browser-capture.json", `${JSON.stringify(output, null, 2)}\n`);
  return output;
}

async function captureBrowserPageWithAttachedChrome(
  input: BrowserCaptureInput,
  context: ToolHandlerContext,
  options: { endpoint: string; useActivePage: boolean }
): Promise<BrowserCaptureOutput> {
  const targetUrl = normalizeBrowserCaptureUrl(input.url);
  const viewports = normalizeBrowserCaptureViewports(input.viewports);
  const interactions = normalizeBrowserInteractions(input.interactions);
  const captures: BrowserCaptureViewportResult[] = [];
  const evidence: BrowserQaEvidenceArtifact[] = [];
  const artifactPaths: string[] = [];
  const warnings: string[] = [
    "Authenticated Chrome attach mode used. Capture read from a user-approved local Chrome DevTools endpoint."
  ];

  for (let index = 0; index < viewports.length; index += 1) {
    const viewport = viewports[index];
    const label = sanitizeArtifactSegment(viewport.label ?? (viewport.isMobile ? "mobile" : "desktop"), index + 1);
    const screenshotPath = `qa/screenshots/${label}.png`;
    const domPath = `qa/dom/${label}.html`;
    const consolePath = `qa/console/${label}.json`;
    const networkPath = `qa/network/${label}.json`;
    const accessibilityPath = `qa/accessibility/${label}.json`;
    const interactionPath = `qa/interactions/${label}.json`;
    const consoleEvents: BrowserConsoleEvent[] = [];
    const networkEvents = new Map<string, BrowserNetworkEvent>();
    const interactionResults: BrowserInteractionResult[] = [];
    const capturedAt = new Date().toISOString();
    const pageWebSocketUrl = await waitForAttachedPageWebSocketUrl(options.endpoint, context.signal);
    const client = await CdpClient.connect(pageWebSocketUrl, context.signal);
    try {
      client.onEvent((event) => {
        captureCdpTelemetryEvent(event, consoleEvents, networkEvents);
      });
      await client.send("Runtime.enable");
      await client.send("Log.enable");
      await client.send("Network.enable");
      await client.send("Page.enable");
      await client.send("Accessibility.enable");
      await client.send("Page.bringToFront").catch(() => undefined);
      await client.send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.deviceScaleFactor ?? 1,
        mobile: Boolean(viewport.isMobile)
      });
      if (!options.useActivePage) {
        await client.send("Page.navigate", { url: targetUrl });
        await waitForPageLoadOrDelay(client, input.waitMs, context.signal);
      } else {
        await delay(Math.max(250, input.waitMs ?? 1000), context.signal);
      }
      for (const step of interactions) {
        interactionResults.push(await performBrowserInteractionStep(client, step, context.signal));
      }
      await delay(Math.max(250, input.waitMs ?? 1000), context.signal);
      const currentUrlValue = await evaluateBrowserExpression(client, "location.href").catch(() => targetUrl);
      const currentUrl = typeof currentUrlValue === "string" && currentUrlValue ? currentUrlValue : targetUrl;
      const screenshot = await client.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
      const screenshotData = typeof (screenshot as { data?: unknown }).data === "string" ? (screenshot as { data: string }).data : "";
      await context.workspace.writeBinaryArtifact(context.run, screenshotPath, Buffer.from(screenshotData, "base64"));
      const domResult = await client.send("Runtime.evaluate", {
        expression: "document.documentElement ? document.documentElement.outerHTML : ''",
        returnByValue: true
      });
      const domValue = cdpRuntimeResultValue(domResult);
      const dom = typeof domValue === "string" ? domValue : "";
      await context.workspace.writeArtifact(context.run, domPath, `${dom}\n`);
      const accessibility = normalizeAccessibilitySnapshot(await client.send("Accessibility.getFullAXTree"));
      const network = Array.from(networkEvents.values());
      const failedRequests = network.filter((event) => typeof event.errorText === "string" || typeof event.blockedReason === "string" || (event.status ?? 0) >= 400).slice(0, 200);
      const telemetryBase = {
        available: true,
        targetUrl: currentUrl,
        viewport,
        label,
        capturedAt,
        authenticatedChrome: true,
        devtoolsEndpoint: redactDevToolsEndpoint(options.endpoint)
      };
      await context.workspace.writeArtifact(context.run, consolePath, `${JSON.stringify({ ...telemetryBase, consoleEvents: consoleEvents.slice(0, 200) }, null, 2)}\n`);
      await context.workspace.writeArtifact(context.run, networkPath, `${JSON.stringify({ ...telemetryBase, networkEvents: network.slice(0, 500), failedRequests }, null, 2)}\n`);
      await context.workspace.writeArtifact(
        context.run,
        accessibilityPath,
        `${JSON.stringify({ ...telemetryBase, nodeCount: accessibility.nodeCount, interestingNodeCount: accessibility.interestingNodeCount, nodes: accessibility.nodes }, null, 2)}\n`
      );
      if (interactions.length > 0) {
        await context.workspace.writeArtifact(
          context.run,
          interactionPath,
          `${JSON.stringify({ targetUrl, finalUrl: currentUrl, viewport, label, capturedAt, authenticatedChrome: true, interactions: interactionResults }, null, 2)}\n`
        );
      }
      const title = extractHtmlTitle(dom);
      const domExcerpt = simplifyHtmlToText(dom).slice(0, 1200);
      const uxSignals = inferBrowserCaptureUxSignalsFromHtml(dom, domExcerpt);
      captures.push({
        label,
        viewport,
        screenshotPath,
        domPath,
        consolePath,
        networkPath,
        accessibilityPath,
        title,
        domExcerpt,
        consoleEventCount: consoleEvents.length,
        failedRequestCount: failedRequests.length,
        accessibilityNodeCount: accessibility.nodeCount,
        interactions: interactionResults,
        ...(uxSignals ? { uxSignals } : {})
      });
      evidence.push(
        { path: screenshotPath, kind: "screenshot", viewport, description: `${label} authenticated Chrome screenshot${title ? ` for ${title}` : ""}.` },
        { path: domPath, kind: "dom-snapshot", viewport, description: `${label} authenticated Chrome DOM snapshot${title ? ` for ${title}` : ""}.` },
        { path: consolePath, kind: "console-log", viewport, description: `${label} authenticated Chrome console telemetry with ${consoleEvents.length} event(s).` },
        { path: networkPath, kind: "network-log", viewport, description: `${label} authenticated Chrome network telemetry with ${failedRequests.length} failed request(s).` },
        { path: accessibilityPath, kind: "accessibility-tree", viewport, description: `${label} authenticated Chrome accessibility tree with ${accessibility.nodeCount} node(s).` }
      );
      artifactPaths.push(screenshotPath, domPath, consolePath, networkPath, accessibilityPath);
      if (interactions.length > 0) {
        evidence.push({ path: interactionPath, kind: "trace", viewport, description: `${label} authenticated Chrome interaction step trace.` });
        artifactPaths.push(interactionPath);
        warnings.push(...interactionResults.filter((result) => result.status === "failed").map((result) => `${label} interaction ${result.action} failed: ${result.error ?? "unknown error"}`));
      }
    } finally {
      client.close();
    }
  }

  const output: BrowserCaptureOutput = {
    targetUrl,
    artifactPaths: [...artifactPaths, "qa/browser-capture.json"],
    evidence: [
      ...evidence,
      {
        path: "qa/browser-capture.json",
        kind: "trace",
        description: "Browser capture manifest."
      }
    ],
    captures,
    warnings
  };
  await context.workspace.writeArtifact(context.run, "qa/browser-capture.json", `${JSON.stringify(output, null, 2)}\n`);
  return output;
}

function ensureTaskAllowsAll(task: TaskContract, requiredTools: string[]): void {
  const missing = requiredTools.filter((tool) => !task.toolAllowlist.includes(tool));
  if (missing.length > 0) {
    throw new Error(`Task ${task.id} (${task.role}) is missing required browser tool token(s): ${missing.join(", ")}.`);
  }
}

async function captureInteractiveBrowserViewport(
  chromeBin: string,
  baseArgs: string[],
  targetUrl: string,
  viewport: BrowserQaViewport,
  label: string,
  userDataDir: string,
  waitMs: number | undefined,
  interactions: BrowserInteractionStep[],
  context: ToolHandlerContext
): Promise<{
  capture: BrowserCaptureViewportResult;
  evidence: BrowserQaEvidenceArtifact[];
  artifactPaths: string[];
  warnings: string[];
}> {
  const screenshotPath = `qa/screenshots/${label}.png`;
  const domPath = `qa/dom/${label}.html`;
  const consolePath = `qa/console/${label}.json`;
  const networkPath = `qa/network/${label}.json`;
  const accessibilityPath = `qa/accessibility/${label}.json`;
  const interactionPath = `qa/interactions/${label}.json`;
  const consoleEvents: BrowserConsoleEvent[] = [];
  const networkEvents = new Map<string, BrowserNetworkEvent>();
  const interactionResults: BrowserInteractionResult[] = [];
  const capturedAt = new Date().toISOString();
  const chrome = spawn(
    chromeBin,
    [
      ...baseArgs.filter((arg) => !arg.startsWith("--virtual-time-budget=")),
      `--user-data-dir=${userDataDir}`,
      "--remote-debugging-port=0",
      "about:blank"
    ],
    {
      stdio: "ignore",
      detached: false
    }
  );

  try {
    const port = await waitForDevToolsPort(userDataDir, context.signal);
    const pageWebSocketUrl = await waitForPageWebSocketUrl(port, context.signal);
    const client = await CdpClient.connect(pageWebSocketUrl, context.signal);
    let currentUrl = targetUrl;
    try {
      client.onEvent((event) => {
        captureCdpTelemetryEvent(event, consoleEvents, networkEvents);
      });
      await client.send("Runtime.enable");
      await client.send("Log.enable");
      await client.send("Network.enable");
      await client.send("Page.enable");
      await client.send("Accessibility.enable");
      await client.send("Page.navigate", { url: targetUrl });
      await waitForPageLoadOrDelay(client, waitMs, context.signal);

      for (const step of interactions) {
        const result = await performBrowserInteractionStep(client, step, context.signal);
        interactionResults.push(result);
        if (result.status === "completed" && step.action === "navigate" && "url" in step) {
          currentUrl = normalizeBrowserCaptureUrl(step.url);
        }
      }

      await delay(Math.max(250, waitMs ?? 1000), context.signal);
      const screenshot = await client.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
      const screenshotData = typeof (screenshot as { data?: unknown }).data === "string" ? (screenshot as { data: string }).data : "";
      await context.workspace.writeBinaryArtifact(context.run, screenshotPath, Buffer.from(screenshotData, "base64"));
      const domResult = await client.send("Runtime.evaluate", {
        expression: "document.documentElement ? document.documentElement.outerHTML : ''",
        returnByValue: true
      });
      const domValue = cdpRuntimeResultValue(domResult);
      const dom = typeof domValue === "string" ? domValue : "";
      await context.workspace.writeArtifact(context.run, domPath, `${dom}\n`);
      const accessibility = normalizeAccessibilitySnapshot(await client.send("Accessibility.getFullAXTree"));
      const network = Array.from(networkEvents.values());
      const failedRequests = network.filter((event) => typeof event.errorText === "string" || typeof event.blockedReason === "string" || (event.status ?? 0) >= 400).slice(0, 200);
      const telemetryBase = {
        available: true,
        targetUrl: currentUrl,
        viewport,
        label,
        capturedAt
      };
      await context.workspace.writeArtifact(
        context.run,
        consolePath,
        `${JSON.stringify({ ...telemetryBase, consoleEvents: consoleEvents.slice(0, 200) }, null, 2)}\n`
      );
      await context.workspace.writeArtifact(
        context.run,
        networkPath,
        `${JSON.stringify({ ...telemetryBase, networkEvents: network.slice(0, 500), failedRequests }, null, 2)}\n`
      );
      await context.workspace.writeArtifact(
        context.run,
        accessibilityPath,
        `${JSON.stringify({ ...telemetryBase, nodeCount: accessibility.nodeCount, interestingNodeCount: accessibility.interestingNodeCount, nodes: accessibility.nodes }, null, 2)}\n`
      );
      await context.workspace.writeArtifact(
        context.run,
        interactionPath,
        `${JSON.stringify({ targetUrl, finalUrl: currentUrl, viewport, label, capturedAt, interactions: interactionResults }, null, 2)}\n`
      );

      const title = extractHtmlTitle(dom);
      const artifactPaths = [screenshotPath, domPath, consolePath, networkPath, accessibilityPath, interactionPath];
      const domExcerpt = simplifyHtmlToText(dom).slice(0, 1200);
      const uxSignals = inferBrowserCaptureUxSignalsFromHtml(dom, domExcerpt);
      return {
        capture: {
          label,
          viewport,
          screenshotPath,
          domPath,
          consolePath,
          networkPath,
          accessibilityPath,
          title,
          domExcerpt,
          consoleEventCount: consoleEvents.length,
          failedRequestCount: failedRequests.length,
          accessibilityNodeCount: accessibility.nodeCount,
          interactions: interactionResults,
          ...(uxSignals ? { uxSignals } : {})
        },
        evidence: [
          { path: screenshotPath, kind: "screenshot", viewport, description: `${label} post-interaction screenshot${title ? ` for ${title}` : ""}.` },
          { path: domPath, kind: "dom-snapshot", viewport, description: `${label} post-interaction DOM snapshot${title ? ` for ${title}` : ""}.` },
          { path: consolePath, kind: "console-log", viewport, description: `${label} post-interaction console telemetry with ${consoleEvents.length} event(s).` },
          { path: networkPath, kind: "network-log", viewport, description: `${label} post-interaction network telemetry with ${failedRequests.length} failed request(s).` },
          { path: accessibilityPath, kind: "accessibility-tree", viewport, description: `${label} post-interaction accessibility tree with ${accessibility.nodeCount} node(s).` },
          { path: interactionPath, kind: "trace", viewport, description: `${label} interaction step trace.` }
        ],
        artifactPaths,
        warnings: interactionResults.filter((result) => result.status === "failed").map((result) => `${label} interaction ${result.action} failed: ${result.error ?? "unknown error"}`)
      };
    } finally {
      client.close();
    }
  } finally {
    stopChrome(chrome);
  }
}

async function collectBrowserTelemetry(
  chromeBin: string,
  baseArgs: string[],
  targetUrl: string,
  viewport: BrowserQaViewport,
  label: string,
  userDataDir: string,
  waitMs: number | undefined,
  signal: AbortSignal | undefined
): Promise<BrowserTelemetryArtifact> {
  const capturedAt = new Date().toISOString();
  const consoleEvents: BrowserConsoleEvent[] = [];
  const networkEvents = new Map<string, BrowserNetworkEvent>();
  if (process.env.AGENT_HARNESS_BROWSER_CAPTURE_DISABLE_CDP === "1") {
    return {
      available: false,
      targetUrl,
      viewport,
      label,
      capturedAt,
      consoleEvents: [],
      networkEvents: [],
      failedRequests: [],
      error: "CDP telemetry disabled by AGENT_HARNESS_BROWSER_CAPTURE_DISABLE_CDP.",
      accessibility: {
        available: false,
        nodes: [],
        nodeCount: 0,
        interestingNodeCount: 0,
        error: "CDP telemetry disabled by AGENT_HARNESS_BROWSER_CAPTURE_DISABLE_CDP."
      }
    };
  }
  const chrome = spawn(
    chromeBin,
    [
      ...baseArgs.filter((arg) => !arg.startsWith("--virtual-time-budget=")),
      `--user-data-dir=${userDataDir}`,
      "--remote-debugging-port=0",
      "about:blank"
    ],
    {
      stdio: "ignore",
      detached: false
    }
  );

  try {
    const port = await waitForDevToolsPort(userDataDir, signal);
    const pageWebSocketUrl = await waitForPageWebSocketUrl(port, signal);
    const client = await CdpClient.connect(pageWebSocketUrl, signal);
    try {
      client.onEvent((event) => {
        captureCdpTelemetryEvent(event, consoleEvents, networkEvents);
      });
      await client.send("Runtime.enable");
      await client.send("Log.enable");
      await client.send("Network.enable");
      await client.send("Page.enable");
      await client.send("Accessibility.enable");
      await client.send("Page.navigate", { url: targetUrl });
      await Promise.race([
        client.waitForEvent("Page.loadEventFired"),
        delay(Math.max(1000, waitMs ?? 1000) + 4000, signal)
      ]);
      await delay(Math.max(250, waitMs ?? 1000), signal);
      const accessibility = normalizeAccessibilitySnapshot(await client.send("Accessibility.getFullAXTree"));
      const network = Array.from(networkEvents.values());
      return {
        available: true,
        targetUrl,
        viewport,
        label,
        capturedAt,
        consoleEvents: consoleEvents.slice(0, 200),
        networkEvents: network.slice(0, 500),
        failedRequests: network.filter((event) => typeof event.errorText === "string" || typeof event.blockedReason === "string" || (event.status ?? 0) >= 400).slice(0, 200),
        accessibility
      };
    } finally {
      client.close();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      available: false,
      targetUrl,
      viewport,
      label,
      capturedAt,
      consoleEvents: [],
      networkEvents: [],
      failedRequests: [],
      accessibility: {
        available: false,
        nodes: [],
        nodeCount: 0,
        interestingNodeCount: 0,
        error: message
      },
      error: message
    };
  } finally {
    stopChrome(chrome);
  }
}

function normalizeAccessibilitySnapshot(value: unknown): BrowserAccessibilitySnapshot {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const nodes = Array.isArray(record.nodes) ? record.nodes.slice(0, 1000) : [];
  return {
    available: true,
    nodes,
    nodeCount: Array.isArray(record.nodes) ? record.nodes.length : nodes.length,
    interestingNodeCount: nodes.filter(isInterestingAccessibilityNode).length
  };
}

function isInterestingAccessibilityNode(value: unknown): boolean {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const ignored = record.ignored === true;
  const role = cdpAxPropertyValue(record.role);
  const name = cdpAxPropertyValue(record.name);
  return !ignored && (role.length > 0 || name.length > 0);
}

function cdpAxPropertyValue(value: unknown): string {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  return typeof record.value === "string" ? record.value : "";
}

async function waitForPageLoadOrDelay(client: CdpClient, waitMs: number | undefined, signal: AbortSignal | undefined): Promise<void> {
  await Promise.race([
    client.waitForEvent("Page.loadEventFired"),
    delay(Math.max(1000, waitMs ?? 1000) + 4000, signal)
  ]);
  await delay(Math.max(250, waitMs ?? 1000), signal);
}

async function performBrowserInteractionStep(
  client: CdpClient,
  step: BrowserInteractionStep,
  signal: AbortSignal | undefined
): Promise<BrowserInteractionResult> {
  try {
    switch (step.action) {
      case "navigate":
        await client.send("Page.navigate", { url: normalizeBrowserCaptureUrl(step.url) });
        await waitForPageLoadOrDelay(client, 500, signal);
        return { action: step.action, status: "completed", url: step.url, description: step.description };
      case "wait":
        await delay(Math.max(0, step.milliseconds), signal);
        return { action: step.action, status: "completed", description: step.description };
      case "waitForSelector":
        await waitForSelector(client, step.selector, step.timeoutMs ?? 5000, signal);
        return { action: step.action, status: "completed", selector: step.selector, description: step.description };
      case "click":
        await waitForSelector(client, step.selector, step.timeoutMs ?? 5000, signal);
        await evaluateBrowserExpression(client, `
          (() => {
            const element = document.querySelector(${JSON.stringify(step.selector)});
            if (!element) throw new Error("selector not found");
            element.click();
            return true;
          })()
        `);
        return { action: step.action, status: "completed", selector: step.selector, description: step.description };
      case "type":
        await waitForSelector(client, step.selector, step.timeoutMs ?? 5000, signal);
        await evaluateBrowserExpression(client, `
          (() => {
            const element = document.querySelector(${JSON.stringify(step.selector)});
            if (!element) throw new Error("selector not found");
            element.focus();
            element.value = ${JSON.stringify(step.text)};
            element.dispatchEvent(new Event("input", { bubbles: true }));
            element.dispatchEvent(new Event("change", { bubbles: true }));
            return true;
          })()
        `);
        return { action: step.action, status: "completed", selector: step.selector, description: step.description };
    }
  } catch (error) {
    return {
      action: step.action,
      status: "failed",
      selector: "selector" in step ? step.selector : undefined,
      url: "url" in step ? step.url : undefined,
      description: step.description,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

async function waitForSelector(client: CdpClient, selector: string, timeoutMs: number, signal: AbortSignal | undefined): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const present = await evaluateBrowserExpression(client, `Boolean(document.querySelector(${JSON.stringify(selector)}))`);
    if (present === true) {
      return;
    }
    await delay(100, signal);
  }
  throw new Error(`selector not found: ${selector}`);
}

async function evaluateBrowserExpression(client: CdpClient, expression: string): Promise<unknown> {
  const result = await client.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true
  });
  return cdpRuntimeResultValue(result);
}

function cdpRuntimeResultValue(value: unknown): unknown {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const result = typeof record.result === "object" && record.result !== null ? (record.result as Record<string, unknown>) : {};
  return result.value;
}

function captureCdpTelemetryEvent(
  event: { method?: string; params?: Record<string, unknown> },
  consoleEvents: BrowserConsoleEvent[],
  networkEvents: Map<string, BrowserNetworkEvent>
): void {
  const params = typeof event.params === "object" && event.params !== null ? event.params : {};
  if (event.method === "Runtime.consoleAPICalled") {
    consoleEvents.push({
      type: "console",
      level: typeof params.type === "string" ? params.type : "log",
      text: cdpConsoleArgsToText(params.args),
      url: typeof params.url === "string" ? params.url : undefined,
      lineNumber: typeof params.lineNumber === "number" ? params.lineNumber : undefined,
      columnNumber: typeof params.columnNumber === "number" ? params.columnNumber : undefined,
      timestamp: typeof params.timestamp === "number" ? params.timestamp : undefined
    });
    return;
  }
  if (event.method === "Runtime.exceptionThrown") {
    const exceptionDetails = typeof params.exceptionDetails === "object" && params.exceptionDetails !== null
      ? (params.exceptionDetails as Record<string, unknown>)
      : {};
    consoleEvents.push({
      type: "exception",
      level: "error",
      text: typeof exceptionDetails.text === "string" ? exceptionDetails.text : "Uncaught exception",
      url: typeof exceptionDetails.url === "string" ? exceptionDetails.url : undefined,
      lineNumber: typeof exceptionDetails.lineNumber === "number" ? exceptionDetails.lineNumber : undefined,
      columnNumber: typeof exceptionDetails.columnNumber === "number" ? exceptionDetails.columnNumber : undefined
    });
    return;
  }
  if (event.method === "Log.entryAdded") {
    const entry = typeof params.entry === "object" && params.entry !== null ? (params.entry as Record<string, unknown>) : {};
    consoleEvents.push({
      type: "log",
      level: typeof entry.level === "string" ? entry.level : "info",
      text: typeof entry.text === "string" ? entry.text : "",
      url: typeof entry.url === "string" ? entry.url : undefined,
      lineNumber: typeof entry.lineNumber === "number" ? entry.lineNumber : undefined,
      timestamp: typeof entry.timestamp === "number" ? entry.timestamp : undefined
    });
    return;
  }
  if (event.method === "Network.requestWillBeSent") {
    const requestId = typeof params.requestId === "string" ? params.requestId : "";
    const request = typeof params.request === "object" && params.request !== null ? (params.request as Record<string, unknown>) : {};
    if (requestId) {
      networkEvents.set(requestId, {
        requestId,
        url: typeof request.url === "string" ? request.url : "",
        method: typeof request.method === "string" ? request.method : undefined,
        timestamp: typeof params.timestamp === "number" ? params.timestamp : undefined
      });
    }
    return;
  }
  if (event.method === "Network.responseReceived") {
    const requestId = typeof params.requestId === "string" ? params.requestId : "";
    const response = typeof params.response === "object" && params.response !== null ? (params.response as Record<string, unknown>) : {};
    if (requestId) {
      const existing = networkEvents.get(requestId) ?? { requestId, url: "" };
      networkEvents.set(requestId, {
        ...existing,
        url: typeof response.url === "string" ? response.url : existing.url,
        status: typeof response.status === "number" ? response.status : existing.status,
        statusText: typeof response.statusText === "string" ? response.statusText : existing.statusText,
        mimeType: typeof response.mimeType === "string" ? response.mimeType : existing.mimeType,
        type: typeof params.type === "string" ? params.type : existing.type,
        timestamp: typeof params.timestamp === "number" ? params.timestamp : existing.timestamp
      });
    }
    return;
  }
  if (event.method === "Network.loadingFailed") {
    const requestId = typeof params.requestId === "string" ? params.requestId : "";
    if (requestId) {
      const existing = networkEvents.get(requestId) ?? { requestId, url: "" };
      networkEvents.set(requestId, {
        ...existing,
        errorText: typeof params.errorText === "string" ? params.errorText : existing.errorText,
        blockedReason: typeof params.blockedReason === "string" ? params.blockedReason : existing.blockedReason,
        type: typeof params.type === "string" ? params.type : existing.type,
        timestamp: typeof params.timestamp === "number" ? params.timestamp : existing.timestamp
      });
    }
  }
}

function cdpConsoleArgsToText(value: unknown): string {
  if (!Array.isArray(value)) {
    return "";
  }

  return value
    .map((item) => {
      const record = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};
      if (typeof record.value === "string" || typeof record.value === "number" || typeof record.value === "boolean") {
        return String(record.value);
      }
      if (typeof record.description === "string") {
        return record.description;
      }
      return "";
    })
    .filter((item) => item.length > 0)
    .join(" ");
}

async function waitForDevToolsPort(userDataDir: string, signal: AbortSignal | undefined): Promise<number> {
  const activePortPath = path.join(userDataDir, "DevToolsActivePort");
  const started = Date.now();
  while (Date.now() - started < 10000) {
    if (signal?.aborted) {
      throw new Error("Browser capture stopped.");
    }
    try {
      const [portLine] = (await fs.readFile(activePortPath, "utf8")).split(/\r?\n/);
      const port = Number(portLine);
      if (Number.isInteger(port) && port > 0) {
        return port;
      }
    } catch {
      // Wait for Chrome to write DevToolsActivePort.
    }
    await delay(100, signal);
  }
  throw new Error("Chrome did not expose a DevTools port.");
}

function browserCaptureAuthenticatedChromeOptions(input: BrowserCaptureInput): { endpoint: string; useActivePage: boolean } | null {
  const config = input.authenticatedChrome;
  if (!config || config.enabled !== true) {
    return null;
  }
  const endpoint = normalizeChromeDevToolsEndpoint(config.devtoolsEndpoint || process.env.AGENT_HARNESS_CHROME_DEVTOOLS_ENDPOINT || "");
  if (!endpoint) {
    throw new Error("Authenticated Chrome capture requires authenticatedChrome.devtoolsEndpoint or AGENT_HARNESS_CHROME_DEVTOOLS_ENDPOINT, for example http://127.0.0.1:9222.");
  }
  return {
    endpoint,
    useActivePage: config.useActivePage === true
  };
}

function normalizeChromeDevToolsEndpoint(value: string): string {
  const raw = String(value || "").trim();
  if (!raw) {
    return "";
  }
  const candidate = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(`Invalid Chrome DevTools endpoint: ${value}`);
  }
  const hostname = parsed.hostname.toLowerCase();
  const localHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !localHosts.has(hostname)) {
    throw new Error("Authenticated Chrome capture only accepts a local DevTools endpoint such as http://127.0.0.1:9222.");
  }
  parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString().replace(/\/$/, "");
}

function redactDevToolsEndpoint(endpoint: string): string {
  try {
    const parsed = new URL(endpoint);
    return `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}`;
  } catch {
    return "local Chrome DevTools endpoint";
  }
}

async function waitForAttachedPageWebSocketUrl(endpoint: string, signal: AbortSignal | undefined): Promise<string> {
  const listUrl = `${endpoint}/json/list`;
  const started = Date.now();
  while (Date.now() - started < 10000) {
    if (signal?.aborted) {
      throw new Error("Browser capture stopped.");
    }
    try {
      const response = await fetch(listUrl);
      if (response.ok) {
        const targets = await response.json();
        if (Array.isArray(targets)) {
          const page = targets.find((target) => {
            const record = typeof target === "object" && target !== null ? (target as Record<string, unknown>) : {};
            return record.type === "page" && typeof record.webSocketDebuggerUrl === "string";
          }) as Record<string, unknown> | undefined;
          if (typeof page?.webSocketDebuggerUrl === "string") {
            return page.webSocketDebuggerUrl;
          }
        }
      }
    } catch {
      // Wait for a user-launched Chrome DevTools endpoint to become ready.
    }
    await delay(100, signal);
  }
  throw new Error("Chrome DevTools endpoint did not expose a page target. Open Chrome with --remote-debugging-port and at least one tab.");
}

async function waitForPageWebSocketUrl(port: number, signal: AbortSignal | undefined): Promise<string> {
  const endpoint = `http://127.0.0.1:${port}/json/list`;
  const started = Date.now();
  while (Date.now() - started < 10000) {
    if (signal?.aborted) {
      throw new Error("Browser capture stopped.");
    }
    try {
      const response = await fetch(endpoint);
      if (response.ok) {
        const targets = await response.json();
        if (Array.isArray(targets)) {
          const page = targets.find((target) => {
            const record = typeof target === "object" && target !== null ? (target as Record<string, unknown>) : {};
            return record.type === "page" && typeof record.webSocketDebuggerUrl === "string";
          }) as Record<string, unknown> | undefined;
          if (typeof page?.webSocketDebuggerUrl === "string") {
            return page.webSocketDebuggerUrl;
          }
        }
      }
    } catch {
      // Wait for the debugging endpoint to become ready.
    }
    await delay(100, signal);
  }
  throw new Error("Chrome did not expose a page debugging target.");
}

class CdpClient {
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  private readonly eventHandlers: Array<(event: { method?: string; params?: Record<string, unknown> }) => void> = [];
  private readonly waiters = new Map<string, Array<(event: { method?: string; params?: Record<string, unknown> }) => void>>();

  private constructor(private readonly socket: any) {}

  public static async connect(url: string, signal: AbortSignal | undefined): Promise<CdpClient> {
    const WebSocketCtor = (globalThis as { WebSocket?: new (url: string) => any }).WebSocket;
    if (!WebSocketCtor) {
      throw new Error("Runtime does not provide a WebSocket client for CDP telemetry.");
    }
    const socket = new WebSocketCtor(url);
    const client = new CdpClient(socket);
    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        socket.removeEventListener?.("open", onOpen);
        socket.removeEventListener?.("error", onError);
      };
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error("Failed to open Chrome DevTools Protocol websocket."));
      };
      socket.addEventListener?.("open", onOpen, { once: true });
      socket.addEventListener?.("error", onError, { once: true });
      if (signal?.aborted) {
        cleanup();
        reject(new Error("Browser capture stopped."));
      }
    });
    socket.addEventListener?.("message", (message: { data?: unknown }) => client.handleMessage(message.data));
    socket.addEventListener?.("close", () => client.rejectPending(new Error("Chrome DevTools Protocol websocket closed.")));
    socket.addEventListener?.("error", () => client.rejectPending(new Error("Chrome DevTools Protocol websocket failed.")));
    return client;
  }

  public send(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    const id = this.nextId;
    this.nextId += 1;
    const payload = JSON.stringify({ id, method, params });
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(payload);
    });
  }

  public onEvent(handler: (event: { method?: string; params?: Record<string, unknown> }) => void): void {
    this.eventHandlers.push(handler);
  }

  public waitForEvent(method: string): Promise<void> {
    return new Promise((resolve) => {
      const waiters = this.waiters.get(method) ?? [];
      waiters.push(() => resolve());
      this.waiters.set(method, waiters);
    });
  }

  public close(): void {
    try {
      this.socket.close();
    } catch {
      // Ignore close errors.
    }
  }

  private async handleMessage(data: unknown): Promise<void> {
    const raw = typeof data === "string" ? data : data instanceof Blob ? await data.text() : String(data ?? "");
    const message = JSON.parse(raw) as { id?: number; result?: unknown; error?: { message?: string }; method?: string; params?: Record<string, unknown> };
    if (typeof message.id === "number") {
      const pending = this.pending.get(message.id);
      if (pending) {
        this.pending.delete(message.id);
        if (message.error) {
          pending.reject(new Error(message.error.message ?? "CDP command failed."));
        } else {
          pending.resolve(message.result);
        }
      }
      return;
    }
    if (message.method) {
      const event = { method: message.method, params: message.params };
      for (const handler of this.eventHandlers) {
        handler(event);
      }
      const waiters = this.waiters.get(message.method);
      if (waiters) {
        this.waiters.delete(message.method);
        for (const waiter of waiters) {
          waiter(event);
        }
      }
    }
  }

  private rejectPending(error: Error): void {
    for (const pending of this.pending.values()) {
      pending.reject(error);
    }
    this.pending.clear();
  }
}

function delay(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Browser capture stopped."));
      return;
    }
    const timeout = setTimeout(resolve, milliseconds);
    signal?.addEventListener("abort", () => {
      clearTimeout(timeout);
      reject(new Error("Browser capture stopped."));
    }, { once: true });
  });
}

function stopChrome(chrome: ChildProcess): void {
  if (chrome.killed) {
    return;
  }
  try {
    chrome.kill("SIGTERM");
  } catch {
    // Ignore process cleanup errors.
  }
}

function normalizeBrowserCaptureUrl(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`Invalid browser capture URL: ${value}`);
  }

  if (!["http:", "https:", "file:"].includes(parsed.protocol)) {
    throw new Error(`Unsupported browser capture URL protocol: ${parsed.protocol}`);
  }

  return parsed.toString();
}

function normalizeBrowserCaptureViewports(value: BrowserQaViewport[] | undefined): BrowserQaViewport[] {
  const viewports = Array.isArray(value)
    ? value
        .map((viewport) => ({
          width: finitePositiveInt(viewport.width),
          height: finitePositiveInt(viewport.height),
          deviceScaleFactor: typeof viewport.deviceScaleFactor === "number" && Number.isFinite(viewport.deviceScaleFactor)
            ? viewport.deviceScaleFactor
            : undefined,
          isMobile: viewport.isMobile,
          label: viewport.label
        }))
        .filter((viewport) => viewport.width > 0 && viewport.height > 0)
    : [];

  return viewports.length > 0
    ? viewports
    : [
        { width: 1440, height: 900, label: "desktop" },
        { width: 390, height: 844, isMobile: true, label: "mobile" }
      ];
}

function normalizeBrowserInteractions(value: BrowserInteractionStep[] | undefined): BrowserInteractionStep[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((step): BrowserInteractionStep[] => {
    const record = typeof step === "object" && step !== null ? (step as Record<string, unknown>) : {};
    const action = record.action;
    const description = typeof record.description === "string" ? record.description : undefined;
    const timeoutMs = typeof record.timeoutMs === "number" && Number.isFinite(record.timeoutMs) ? Math.max(100, Math.floor(record.timeoutMs)) : undefined;
    if (action === "click" && typeof record.selector === "string" && record.selector.trim().length > 0) {
      return [{ action, selector: record.selector.trim(), description, timeoutMs }];
    }
    if (action === "type" && typeof record.selector === "string" && record.selector.trim().length > 0 && typeof record.text === "string") {
      return [{ action, selector: record.selector.trim(), text: record.text, description, timeoutMs }];
    }
    if (action === "navigate" && typeof record.url === "string" && record.url.trim().length > 0) {
      return [{ action, url: normalizeBrowserCaptureUrl(record.url.trim()), description }];
    }
    if (action === "wait" && typeof record.milliseconds === "number" && Number.isFinite(record.milliseconds)) {
      return [{ action, milliseconds: Math.max(0, Math.floor(record.milliseconds)), description }];
    }
    if (action === "waitForSelector" && typeof record.selector === "string" && record.selector.trim().length > 0) {
      return [{ action, selector: record.selector.trim(), description, timeoutMs }];
    }
    return [];
  }).slice(0, 20);
}

function finitePositiveInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

async function resolveChromeExecutable(): Promise<string> {
  if (process.env.AGENT_HARNESS_CHROME_BIN && process.env.AGENT_HARNESS_CHROME_BIN.trim().length > 0) {
    return process.env.AGENT_HARNESS_CHROME_BIN;
  }

  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/local/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/local/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/local/bin/chromium-browser"
  ];

  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // Try the next known executable path.
    }
  }

  return "google-chrome";
}

function buildChromeBaseArgs(viewport: BrowserQaViewport, waitMs: number | undefined): string[] {
  return [
    "--headless=new",
    "--disable-background-networking",
    "--disable-dev-shm-usage",
    "--disable-extensions",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-default-browser-check",
    "--no-first-run",
    `--window-size=${viewport.width},${viewport.height}`,
    `--force-device-scale-factor=${viewport.deviceScaleFactor ?? 1}`,
    `--virtual-time-budget=${Math.max(250, waitMs ?? 1000)}`
  ];
}

function sanitizeArtifactSegment(value: string, fallbackIndex: number): string {
  const sanitized = value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return sanitized || `viewport-${fallbackIndex}`;
}

function extractHtmlTitle(html: string): string | undefined {
  const title = decodeHtml(stripHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "")).trim();
  return title || undefined;
}

function simplifyHtmlToText(html: string): string {
  return decodeHtml(
    stripHtml(
      html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    )
  )
    .replace(/\s+/g, " ")
    .trim();
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]+>/g, " ");
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
