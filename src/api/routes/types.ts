import http from "node:http";
import { URL } from "node:url";

import type { HarnessService } from "../../orchestrator";
import type { ControlPlaneConfig } from "../config";
import type { AuthContext } from "../server-helpers";

export interface ApiRouteContext {
  request: http.IncomingMessage;
  response: http.ServerResponse;
  method: string;
  url: URL;
  segments: string[];
  service: HarnessService;
  config: ControlPlaneConfig;
  authContext: AuthContext;
  validateContracts: boolean;
  getControlPlaneStatus?: (options?: { includeAllRuns?: boolean; redactProviderCredentials?: boolean }) => Promise<Record<string, unknown>>;
  notifyRunQueueChanged?: () => void;
}

export type ApiRouteHandler = (context: ApiRouteContext) => Promise<boolean>;
