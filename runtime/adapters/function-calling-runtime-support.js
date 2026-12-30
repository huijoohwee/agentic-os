import { emptyCostLog as emptyRecord, readCostLog, sumCostLogs } from "../agents/running-agent-contract.js";

const CACHE_COUNTS = ["cached_tokens", "cache_write_tokens"];
const CACHE_STATUSES = new Set(["hit", "write", "miss", "unreported"]);

export class FunctionCallingBlock extends Error {
  constructor(reasonCode, message, { retryable = false, continuationState } = {}) {
    super(message);
    this.name = "FunctionCallingBlock";
    this.reasonCode = reasonCode;
    this.retryable = retryable;
    this.continuationState = continuationState;
  }
}

export function assertIdentifier(value, field) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(`${field} must be a non-empty string.`);
  const normalized = value.trim();
  if (normalized.length > 512) throw new RangeError(`${field} exceeds 512 characters.`);
  return normalized;
}

export function normalizeCostLog(value, owner) {
  const block = (kind, message) => new FunctionCallingBlock(`${owner}_cost_log_${kind}`, message);
  const log = readCostLog(value, block, { extra: CACHE_COUNTS });
  if (!CACHE_STATUSES.has(value.provider_cache_status)) throw block("invalid", `${owner}CostLog.provider_cache_status is invalid.`);
  return Object.freeze({ ...log, provider_cache_status: value.provider_cache_status });
}

export function aggregateCostLogs(logs) {
  const statuses = [...new Set(logs.map((log) => log.provider_cache_status))];
  return Object.freeze({
    ...sumCostLogs(logs, CACHE_COUNTS),
    provider_cache_status: statuses.length === 1 ? statuses[0] : "unreported",
    status: "reported",
  });
}

export function emptyCostLog(status) {
  return Object.freeze({ ...emptyRecord(status, CACHE_COUNTS), provider_cache_status: "unreported", status });
}

export function blockedResult(runId, stage, reasonCode, message, costLog, gatewayCostLog, details = {}) {
  return Object.freeze({
    runId,
    status: "blocked",
    stage,
    reasonCode,
    message,
    costLog,
    gatewayCostLog,
    ...(details.retryable === true ? { retryable: true } : {}),
    ...(details.continuationState ? { continuationState: details.continuationState } : {}),
  });
}

export function callWithTimeout(callback, input, timeoutMs, externalSignal, runController, label) {
  return new Promise((resolve, reject) => {
    if (externalSignal?.aborted) {
      runController.abort();
      reject(new FunctionCallingBlock("aborted", "Function-calling run was aborted."));
      return;
    }
    const timer = setTimeout(() => {
      runController.abort();
      reject(new FunctionCallingBlock("timeout", `${label} exceeded ${timeoutMs} milliseconds.`));
    }, timeoutMs);
    const onAbort = () => {
      runController.abort();
      reject(new FunctionCallingBlock("aborted", "Function-calling run was aborted."));
    };
    externalSignal?.addEventListener("abort", onAbort, { once: true });
    Promise.resolve().then(() => callback(Object.freeze({ ...input, signal: runController.signal })))
      .then(resolve, reject)
      .finally(() => {
        clearTimeout(timer);
        externalSignal?.removeEventListener("abort", onAbort);
      });
  });
}
