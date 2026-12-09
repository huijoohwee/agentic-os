/** Conservative source impact with exact reviewed lazy-route contracts. No execution. */
import { posix } from 'node:path';

export const IMPACT_VERSION = 'agentic-os/test-impact/v2', CONTRACT_PATH = 'test/impact-contracts.json', TEST_SUITE_LIMIT = 262;
const testPath = name => `__tests__/${name}`, isTest = path => /^__tests__\/[^/]+\.test\.mjs$/u.test(path);
const matches = (path, input) => input.endsWith('/') ? path.startsWith(input) : input === 'bin/agentic-os-test' ? path.startsWith(input) : path === input;
const unique = values => [...new Set(values)].sort();
function knownPackageScriptChange(before, after) { try { const a = JSON.parse(before?.text ?? 'null'), b = JSON.parse(after?.text ?? 'null'), x = { ...a }, y = { ...b }, xs = x.scripts, ys = y.scripts; delete x.scripts; delete y.scripts; const keys = unique([...Object.keys(xs ?? {}), ...Object.keys(ys ?? {})].filter(key => JSON.stringify(xs?.[key]) !== JSON.stringify(ys?.[key]))); return JSON.stringify(x) === JSON.stringify(y) && keys.length > 0 && keys.every(key => ['end', 'instruction-audit'].includes(key)); } catch { return false; } }
export function validateContracts(value, files) {
  const fail = () => { throw new Error('blocked-test-impact-contracts'); };
  if (!value || value.schema !== 'agentic-os/test-impact-contracts/v1'
    || !/^broad,(?:closed,)?(?:deferred,)?dependencies,(?:inert,)?(?:isolated,)?packaging,rules,schema,sentinels$/u.test(Object.keys(value).sort().join())) fail();
  const paths = list => Array.isArray(list) && list.length <= 256 && list.every(path =>
    typeof path === 'string' && path.length > 0 && path.length <= 256 && !/[\\\x00-\x1f]/u.test(path)
    && !path.startsWith('/') && !path.split('/').includes('..')) && new Set(list).size === list.length;
  const tests = list => paths(list) && list.every(name => isTest(testPath(name)) && files.has(testPath(name)));
  if (value.isolated !== undefined && !tests(value.isolated)) fail(); if (value.inert !== undefined && (Array.isArray(value.inert) || Object.entries(value.inert).some(([path, list]) => !files.has(path) || !list.length || !paths(list) || !list.every(input => references(path, files.get(path).text, files).dependencies.has(input))))) fail(); // inert: quoted paths that are data, not reads
  if (!tests(value.sentinels) || !value.sentinels.length || !tests(value.packaging)
    || !paths(value.broad) || !Array.isArray(value.rules) || value.rules.length > 64
    || new Set(value.rules.map(rule => rule.id)).size !== value.rules.length) fail();
  for (const rule of value.rules) {
    if (Object.keys(rule).sort().join() !== 'id,inputs,tests' || !/^[a-z][a-z-]+$/u.test(rule.id)
      || !paths(rule.inputs) || !tests(rule.tests)) fail();
  }
  if (!value.dependencies || Array.isArray(value.dependencies)
    || Object.keys(value.dependencies).length > 256) fail();
  for (const [path, inputs] of Object.entries(value.dependencies))
    if (!files.has(path) || !paths(inputs) || !inputs.length || inputs.some(input =>
      ![...files.keys()].some(candidate => matches(candidate, input)))) fail();
  const deferred = value.deferred ?? [];
  if (!Array.isArray(deferred) || deferred.length > 32 || deferred.some(edge => !edge || typeof edge !== 'object'
    || Array.isArray(edge) || Object.keys(edge).sort().join() !== 'dependency,importer,tests' || !files.has(edge.importer)
    || !files.has(edge.dependency) || !tests(edge.tests) || !edge.tests.length
    || !references(edge.importer, files.get(edge.importer).text, files).lazyDependencies.has(edge.dependency))) fail();
  // Closed static imports replace an importer's transitive fan-out with named suites.
  const closed = value.closed ?? [];
  if (!Array.isArray(closed) || closed.length > 32 || closed.some(edge => !edge || typeof edge !== 'object'
    || Array.isArray(edge) || Object.keys(edge).sort().join() !== 'dependency,importer,tests' || !files.has(edge.importer)
    || !files.has(edge.dependency) || !tests(edge.tests) || !edge.tests.length
    || !references(edge.importer, files.get(edge.importer).text, files).dependencies.has(edge.dependency)
    || references(edge.importer, files.get(edge.importer).text, files).lazyDependencies.has(edge.dependency)
    || deferred.some(route => route.importer === edge.importer && route.dependency === edge.dependency))) fail();
  return value;
}

// A superset of imports: also includes literal file reads, subprocess entrypoints and re-exports.
// Undeclared computed imports are opaque; no changed input is assumed independent of them.
export function references(path, text, files, exports = {}) {
  const dependencies = new Set(), lazyDependencies = new Set(), unresolved = [];
  const addReference = (original, target = dependencies) => {
    const specifier = original.split(/[?#]/u)[0];
    if (specifier.includes('${') || specifier.includes('\\')) return;
    const exported = specifier === 'agentic-os' ? exports['.']
      : specifier.startsWith('agentic-os/') ? exports[`./${specifier.slice(11)}`] : null;
    const candidates = [specifier, posix.normalize(posix.join(posix.dirname(path), specifier))];
    if (typeof exported === 'string') candidates.push(exported.replace(/^\.\//u, ''));
    // Also recognize split join(root, 'bin', 'entry.mjs') arguments by unique basename.
    if (!specifier.includes('/') && /\.(?:mjs|json|md|txt)$/u.test(specifier))
      candidates.push(...[...files.keys()].filter(file => posix.basename(file) === specifier));
    for (const candidate of candidates) if (candidate !== path && files.has(candidate)) target.add(candidate);
  };
  for (const match of text.matchAll(/(["'`])((?:\\[\s\S]|(?!\1)[^\\\r\n])*)\1/gu)) addReference(match[2]);
  for (const match of text.matchAll(/\bimport\s*\(\s*(['"])([^'"\n]+)\1\s*\)/gu)) addReference(match[2], lazyDependencies);
  const modulePatterns = [
    /\b(?:import|export)\s+(?:[^;]*?\s+from\s*)?['"]([^'"\n]+)['"]/gu,
    /\b(?:import|require)\s*\(\s*['"]([^'"\n]+)['"]/gu,
  ];
  for (const pattern of modulePatterns) for (const match of text.matchAll(pattern)) {
    const specifier = match[1].split(/[?#]/u)[0];
    if (specifier.startsWith('node:')) continue;
    addReference(specifier);
    const target = posix.normalize(posix.join(posix.dirname(path), specifier));
    const self = specifier === 'agentic-os' ? exports['.']
      : specifier.startsWith('agentic-os/') ? exports[`./${specifier.slice(11)}`] : null;
    if (specifier.startsWith('.') ? !files.has(target) : typeof self !== 'string' || !files.has(self.replace(/^\.\//u, '')))
      unresolved.push(specifier);
  }
  if (/\b(?:import|require)\s*\(\s*[^'"\s]/u.test(text)) unresolved.push('computed-module-load');
  if (/\bimport\.meta\.resolve\s*\(\s*[^'"\s]/u.test(text)) unresolved.push('computed-module-resolution');
  if (/\b(?:import|export|require)\s*\/[/*]/u.test(text)) unresolved.push('comment-separated-module-load');
  return { dependencies, lazyDependencies, unresolved };
}

function reverseGraph(files, contracts) {
  const graph = new Map(), opaque = new Set();
  let exports = {}; try { exports = JSON.parse(files.get('package.json')?.text ?? '{}').exports ?? {}; } catch { opaque.add('package.json'); }
  const link = (dependency, consumer) => { if (!graph.has(dependency)) graph.set(dependency, new Set()); graph.get(dependency).add(consumer); };
  for (const [path, file] of files) {
    if (!path.endsWith('.mjs')) continue;
    const found = references(path, file.text, files, exports);
    // Deferred and closed import contracts attach only their declared suites below.
    for (const dependency of found.dependencies) if (!contracts.inert?.[path]?.includes(dependency)
      && !contracts.deferred?.some(edge => edge.importer === path && edge.dependency === dependency && found.lazyDependencies.has(dependency))
      && !contracts.closed?.some(edge => edge.importer === path && edge.dependency === dependency)) link(dependency, path);
    if (found.unresolved.length && !Object.hasOwn(contracts.dependencies, path)) opaque.add(path);
  }
  for (const edge of contracts.deferred ?? []) for (const name of edge.tests) link(edge.dependency, testPath(name));
  for (const edge of contracts.closed ?? []) for (const name of edge.tests) link(edge.dependency, testPath(name));
  for (const [consumer, inputs] of Object.entries(contracts.dependencies))
    for (const path of files.keys()) if (inputs.some(input => matches(path, input)) && path !== consumer) link(path, consumer);
  return { graph, opaque };
}

export function selectTests({ before, after, changed, forceAll = false }) {
  const contracts = validateContracts(JSON.parse(after.get(CONTRACT_PATH)?.text ?? 'null'), after);
  const tests = [...after.keys()].filter(isTest).sort();
  if (!tests.length || tests.length > TEST_SUITE_LIMIT) throw new Error('blocked-test-suite-inventory');
  const selected = new Map(), broadReasons = [], packageScriptOnly = changed.includes('package.json') && knownPackageScriptChange(before.get('package.json'), after.get('package.json'));
  const add = (path, reason) => { if (isTest(path) && after.has(path)) {
    if (!selected.has(path)) selected.set(path, new Set()); selected.get(path).add(reason);
  } };
  contracts.sentinels.forEach(name => add(testPath(name), 'safety-sentinel'));
  if (forceAll) broadReasons.push('explicit-all');
  for (const path of changed) {
    if (path === CONTRACT_PATH || path === 'package.json' && !packageScriptOnly || path.startsWith('bin/agentic-os-test'))
      broadReasons.push(`selector-or-command:${path}`);
    if (contracts.broad.some(input => matches(path, input) && !(path === 'package.json' && packageScriptOnly)))
      broadReasons.push(`shared-contract:${path}`);
    add(path, `changed:${path}`);
    for (const rule of contracts.rules) if (rule.inputs.some(input => matches(path, input)))
      rule.tests.forEach(name => add(testPath(name), `contract:${rule.id}`));
  }
  // Union old and new edges so removed imports and deleted/renamed modules retain their consumers.
  const graphs = [reverseGraph(before, contracts), reverseGraph(after, contracts)];
  // An unresolved loader can read any changed input. Never assume it is unrelated.
  if (changed.length) for (const { opaque } of graphs) for (const path of opaque) {
    if (isTest(path)) add(path, 'opaque-test-inputs');
    else broadReasons.push(`opaque-dependency:${path}`);
  }
  for (const origin of changed) {
    const visited = new Set([origin]), pending = [origin];
    for (let index = 0; index < pending.length; index++) {
      const path = pending[index];
      add(path, `dependency:${origin}`);
      for (const { graph, opaque } of graphs) {
        if (opaque.has(path) && !isTest(path)) broadReasons.push(`opaque-dependency:${path}`);
        for (const consumer of graph.get(path) ?? []) if (!visited.has(consumer)) {
          visited.add(consumer); pending.push(consumer);
        }
      }
    }
    const mapped = isTest(origin) || contracts.rules.some(rule => rule.inputs.some(input => matches(origin, input)))
      || [...visited].some(isTest) || contracts.broad.some(input => matches(origin, input));
    if (!mapped) broadReasons.push(`unmapped:${origin}`);
  }
  if (broadReasons.length) tests.forEach(path => add(path, 'broad-impact'));
  const packaging = new Set(contracts.packaging.map(testPath));
  // A broad trigger already obligates every suite. Keep its complete causes once
  // at plan level; repeating each incidental dependency at every suite inflates
  // full-run receipts without changing the selected checks or their evidence.
  const suites = [...selected].sort(([a], [b]) => a.localeCompare(b)).map(([path, reasons]) =>
    ({ path, reasons: broadReasons.length ? ['broad-impact'] : [...reasons].sort(),
      stage: packaging.has(path) ? 'packaging' : 'behavior' }));
  return { schema: IMPACT_VERSION, mode: broadReasons.length ? 'broad' : 'affected',
    reasons: unique(broadReasons), changed: unique(changed), available: tests.length, suites,
    stages: ['behavior', 'packaging'].map(name => ({ name, tests: suites.filter(suite => suite.stage === name).map(suite => suite.path) })) };
}

/** Inputs of one executable check, including reviewed file-read contracts.
 * Unknown loaders, filesystem discovery and packaging require whole-source identity.
 * Returned paths are candidate inputs; the selection itself unions old/new edges.
 */
export function checkInputs(files, path) { return checkInputResolver(files)(path); }
export function checkInputResolver(files) {
  const { contracts, forward, opaque } = inputGraph(files);
  return path => resolveCheckInputs(files, path, contracts, forward, opaque);
}
function inputGraph(files) {
  const contracts = validateContracts(JSON.parse(files.get(CONTRACT_PATH)?.text ?? 'null'), files);
  const { graph, opaque } = reverseGraph(files, contracts), forward = new Map();
  const link = (consumer, dependency) => {
    if (!forward.has(consumer)) forward.set(consumer, new Set());
    forward.get(consumer).add(dependency);
  };
  for (const [dependency, consumers] of graph) for (const consumer of consumers) link(consumer, dependency);
  for (const rule of contracts.rules) for (const name of rule.tests)
    for (const candidate of files.keys()) if (rule.inputs.some(input => matches(candidate, input)))
      link(testPath(name), candidate);
  return { contracts, forward, opaque };
}
function resolveCheckInputs(files, path, contracts, forward, opaque) {
  const inputs = new Set([path]), pending = [path], reasons = [];
  const isolated = contracts.isolated?.includes(path.replace('__tests__/', '')) === true;
  if (contracts.packaging.includes(path.replace('__tests__/', ''))) reasons.push('packaging');
  for (let index = 0; index < pending.length; index++) {
    const consumer = pending[index], text = /\.[cm]?js$/u.test(consumer) ? files.get(consumer)?.text ?? '' : '';
    if (opaque.has(consumer)) reasons.push(`opaque:${consumer}`);
    // Literal references alone cannot bound arbitrary directory scans, file reads or subprocesses.
    // Explicit dependency declarations make their input boundary reviewable.
    if (/['"](?:npm|pnpm|yarn)['"]/u.test(text) && /['"](?:pack|install|ci)['"]/u.test(text))
      reasons.push(`package-command:${consumer}`);
    if (!isolated && (/['"]node:(?:fs(?:\/promises)?|child_process)['"]/u.test(text) || /\b(?:readFileSync|readFile|readdirSync|readdir|execFileSync|execSync|spawn|execFile|exec|glob|fetch)\s*\(/u.test(text))
      && !Object.hasOwn(contracts.dependencies, consumer)) reasons.push(`discovery:${consumer}`);
    for (const dependency of forward.get(consumer) ?? []) if (!inputs.has(dependency)) {
      inputs.add(dependency); pending.push(dependency);
    }
  }
  return { paths: unique(inputs), scope: reasons.length ? 'repository' : 'inputs', reasons: unique(reasons) };
}
