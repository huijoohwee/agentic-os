/** One-shot MLX-VLM adapter. It accepts only verified local artifacts and denies network access. */
import { accessSync, constants, mkdtempSync, realpathSync, rmSync, statSync } from 'node:fs';
import { freemem, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { performance } from 'node:perf_hooks';

const execFileAsync = promisify(execFile);
const MAX_OUTPUT_BYTES = 64_000;
const MAX_STDERR_BYTES = 8_192;

const PYTHON_RUNNER = String.raw`
import importlib.metadata
import json
import resource
import sys
import time

def emit(value, status=0):
    sys.stdout.write(json.dumps(value, separators=(",", ":"), ensure_ascii=False))
    raise SystemExit(status)

try:
    data = json.load(sys.stdin)
    sys.path.insert(0, data["runtimePath"])
    actual_version = importlib.metadata.version("mlx-vlm")
    if actual_version != data["runtimeVersion"]:
        emit({"error": "runtime-version-mismatch"}, 3)
    from mlx_vlm import generate, load
    model, processor = load(data["modelPath"])
    messages = [
        {"role": "system", "content": data["systemPrompt"]},
        {"role": "user", "content": json.dumps(data["request"], separators=(",", ":"), ensure_ascii=False)},
    ]
    tokenizer = processor.tokenizer
    prompt_tokens = tokenizer.apply_chat_template(messages, tokenize=True, add_generation_prompt=True)
    prompt = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
    if len(prompt_tokens) < 1 or len(prompt_tokens) > data["maxInputTokens"]:
        emit({"error": "input-token-limit-exceeded"}, 3)
    started = time.monotonic()
    result = generate(model=model, processor=processor, prompt=prompt,
                      max_tokens=data["maxOutputTokens"], temperature=0.0)
    text = getattr(result, "text", None)
    if not isinstance(text, str) or not text.strip():
        emit({"error": "empty-model-output"}, 3)
    completion_tokens = len(tokenizer.encode(text, add_special_tokens=False))
    if completion_tokens > data["maxOutputTokens"]:
        emit({"error": "output-token-limit-exceeded"}, 3)
    peak = int(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)
    emit({"text": text, "inputTokens": len(prompt_tokens), "outputTokens": completion_tokens,
          "elapsedMs": int((time.monotonic() - started) * 1000), "peakResidentBytes": peak})
except SystemExit:
    raise
except BaseException:
    emit({"error": "mlx-inference-failed"}, 3)
`;

function refusal(code) { const error = new Error(code); error.code = code; throw error; }
function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
async function processRss(pid) {
  try {
    const { stdout } = await execFileAsync('/bin/ps', ['-o', 'rss=', '-p', String(pid)], { timeout: 1_000, maxBuffer: 2_048 });
    const kilobytes = Number(stdout.trim());
    return Number.isSafeInteger(kilobytes) && kilobytes > 0 ? kilobytes * 1024 : 0;
  } catch { return 0; }
}

function validateMlxProfile(profile, platform, architecture) {
  if (profile.runtime.id !== 'mlx-vlm' || profile.runtime.sourceUrl !== 'https://github.com/Blaizzy/mlx-vlm')
    refusal('mlx-runtime-profile-mismatch');
  if (platform !== 'darwin' || architecture !== 'arm64' || !profile.platforms.includes('darwin-arm64'))
    refusal('mlx-platform-unsupported');
}

/** Factory injection exists for contract tests; normal callers use the host defaults. */
export function createMlxVlmAdapter({ platform = process.platform, architecture = process.arch,
  sandboxExecPath = '/usr/bin/sandbox-exec', spawnImpl = spawn, availableMemory = freemem } = {}) {
  return async function runMlxVlm({ profile, verified, systemPrompt, request, signal, maxElapsedMs }) {
    validateMlxProfile(profile, platform, architecture);
    if (signal?.aborted) refusal('cancelled');
    let free;
    try { free = availableMemory(); } catch { refusal('memory-headroom-unavailable'); }
    if (!Number.isSafeInteger(free) || free < profile.limits.minimumAvailableBytes) refusal('memory-headroom-insufficient');
    let sandbox;
    try {
      sandbox = realpathSync(sandboxExecPath);
      const stat = statSync(sandbox); accessSync(sandbox, constants.X_OK);
      if (!stat.isFile()) refusal('network-sandbox-unavailable');
    } catch { refusal('network-sandbox-unavailable'); }
    const start = performance.now(), timeoutMs = Math.min(profile.limits.timeoutMs, maxElapsedMs ?? profile.limits.timeoutMs);
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) refusal('review-timeout');
    const temporary = mkdtempSync(join(tmpdir(), 'agentic-os-local-review-'));
    let child = null, finished = false, killReason = null, peak = 0, outputBytes = 0, errorBytes = 0;
    try {
      const quotedTemp = JSON.stringify(temporary);
      if (quotedTemp.includes('\\') || quotedTemp.includes('\n')) refusal('temporary-path-unsupported');
      const sandboxProfile = `(version 1)\n(allow default)\n(deny network-outbound)\n(deny network-inbound)\n(deny file-write*)\n(allow file-write* (subpath ${quotedTemp}))\n`;
      child = spawnImpl(sandbox, ['-p', sandboxProfile, '--', profile.runtime.pythonPath, '-I', '-S', '-c', PYTHON_RUNNER], {
        cwd: temporary,
        env: { PATH: `${dirname(profile.runtime.pythonPath)}:/usr/bin:/bin`, HOME: temporary, TMPDIR: temporary,
          HF_HOME: temporary, HUGGINGFACE_HUB_CACHE: temporary, TRANSFORMERS_CACHE: temporary,
          XDG_CACHE_HOME: temporary, HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1', HF_HUB_DISABLE_TELEMETRY: '1',
          TOKENIZERS_PARALLELISM: 'false', PYTHONDONTWRITEBYTECODE: '1', PYTHONNOUSERSITE: '1' },
        stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
      });
      const chunks = [], stderr = [];
      child.stdout.on('data', chunk => {
        outputBytes += chunk.length;
        if (outputBytes > MAX_OUTPUT_BYTES) { killReason = 'model-output-byte-limit-exceeded'; child.kill('SIGKILL'); }
        else chunks.push(chunk);
      });
      child.stderr.on('data', chunk => {
        errorBytes += chunk.length;
        if (errorBytes > MAX_STDERR_BYTES) { killReason = 'runtime-stderr-byte-limit-exceeded'; child.kill('SIGKILL'); }
        else stderr.push(chunk);
      });
      child.stdin.on('error', () => {});
      const payload = JSON.stringify({ runtimePath: profile.runtime.environmentDirectory, runtimeVersion: profile.runtime.version,
        modelPath: profile.model.directory, systemPrompt, request, maxInputTokens: profile.limits.maxInputTokens,
        maxOutputTokens: profile.limits.maxOutputTokens });
      const exit = new Promise((resolve, reject) => {
        child.once('error', error => reject(Object.assign(error, { code: 'mlx-process-start-failed' })));
        child.once('close', (code, terminationSignal) => { finished = true; resolve({ code, terminationSignal }); });
      });
      child.stdin.end(payload);
      const remainingMs = timeoutMs - (performance.now() - start);
      if (remainingMs < 1) refusal('review-timeout');
      const deadline = setTimeout(() => { killReason = 'review-timeout'; child?.kill('SIGKILL'); }, remainingMs);
      const abort = () => { killReason = 'cancelled'; child?.kill('SIGKILL'); };
      signal?.addEventListener('abort', abort, { once: true });
      try {
        while (!finished && !killReason) {
          peak = Math.max(peak, await processRss(child.pid));
          if (peak > profile.limits.maxResidentBytes) { killReason = 'memory-budget-exceeded'; child.kill('SIGKILL'); break; }
          await Promise.race([delay(500), exit.then(() => {})]);
        }
        const status = await exit;
        if (killReason) refusal(killReason);
        if (status.code !== 0 || status.terminationSignal) refusal('mlx-inference-failed');
      } finally { clearTimeout(deadline); signal?.removeEventListener('abort', abort); }
      let result;
      try { result = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { refusal('mlx-response-invalid'); }
      if (!result || result.error || typeof result.text !== 'string' || !Number.isSafeInteger(result.inputTokens)
        || !Number.isSafeInteger(result.outputTokens) || !Number.isSafeInteger(result.elapsedMs)
        || !Number.isSafeInteger(result.peakResidentBytes)) refusal(result?.error ?? 'mlx-response-invalid');
      return Object.freeze({ status: 'completed', text: result.text,
        usage: { inputTokens: result.inputTokens, outputTokens: result.outputTokens },
        elapsedMs: Math.max(result.elapsedMs, Math.round(performance.now() - start)),
        peakResidentBytes: Math.max(peak, result.peakResidentBytes), availableBeforeRunBytes: free,
        modelDigest: verified.modelDigest, runtimeDigest: verified.runtimeDigest });
    } catch (error) {
      if (error?.code) throw error;
      refusal('mlx-inference-failed');
    } finally {
      if (child && !finished) child.kill('SIGKILL');
      try { rmSync(temporary, { recursive: true, force: true }); } catch { refusal('temporary-cache-cleanup-failed'); }
    }
  };
}

