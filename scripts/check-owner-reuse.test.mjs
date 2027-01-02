import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { audit, referenceAsset, selectEnrolledReferences } from './check-owner-reuse.mjs';
import { checkSharedOwnerBindings } from './check-fleet-reuse.mjs';

test('shared owner bindings reject Gateway import substitution and unregistered dependencies', t => {
  const root = mkdtempSync(join(tmpdir(), 'shared-owner-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const git = (...args) => execFileSync('git', args, {cwd:root, encoding:'utf8'}).trim();
  const write = (path, value) => writeFileSync(join(root, path), value);
  const commit = () => {
    git('add', '-A');
    git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture');
    return git('rev-parse','HEAD');
  };
  git('init', '-q');
  const repository = 'github.com/huijoohwee/agentic-graph';
  const owner = 'github.com/huijoohwee/agentic-gateway', pin = 'a'.repeat(40);
  const spec = 'github:huijoohwee/agentic-gateway#' + pin;
  const manifest = {dependencies:{'agentic-gateway':spec}};
  write('package.json', JSON.stringify(manifest));
  write('package-lock.json', JSON.stringify({packages:{'':manifest, 'node_modules/agentic-gateway':{
    resolved:'https://codeload.github.com/huijoohwee/agentic-gateway/tar.gz/' + pin, integrity:'sha512-' + 'A'.repeat(86) + '==' }}}));
  const sourceImport = specifier => ['import', '{ resolve }', 'from', JSON.stringify(specifier)].join(' ') + ';\n';
  write('entry.mjs', sourceImport('agentic-gateway'));
  const policy = {repositories:[{id:repository},{id:owner}], responsibilities:[{id:'gateway-resolution', owner,
    reuse:[{consumer:repository, manifest:'package.json', package:'agentic-gateway', entry:'entry.mjs', specifier:'agentic-gateway'}]}]};
  const check = revision => checkSharedOwnerBindings({root, repository, revision, policy});
  assert.equal(check(commit()), 1);
  write('entry.mjs', sourceImport('./local-resolver.mjs'));
  assert.throws(() => check(commit()), /registered static import missing/u);
  write('entry.mjs', sourceImport('agentic-gateway'));
  write('package.json', JSON.stringify({dependencies:{...manifest.dependencies, 'gateway-fork':'npm:agentic-gateway@1'}}));
  assert.throws(() => check(commit()), /unregistered owner dependency/u);
});

test('committed candidates reject direct routes, new copies, projection drift and package substitutions', t => {
  const root = mkdtempSync(join(tmpdir(), 'owner-reuse-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const git = (...args) => execFileSync('git', args, {cwd:root, encoding:'utf8'}).trim();
  const write = (path, data) => writeFileSync(join(root, path), data);
  const commit = () => {
    git('add', '-A');
    git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture');
    return git('rev-parse','HEAD');
  };
  git('init', '-q');
  write('legacy.md', 'https://github.com/huijoohwee/site-owner/blob/main/guidelines/sample.md\n');
  write('existing.js', 'export const existing = 1;\n');
  const baseline = commit(), hash = git('rev-parse', baseline + ':existing.js');
  const policy = {pins:{'agentic-geo':baseline},references:[{owner:'site-owner',path:'guidelines/sample.md',id:'guideline/sample'}],
    assets:[['agentic-geo','src/core.mjs',hash]]};
  const check = rev => audit(root, 'product', baseline, rev, policy).errors;
  assert.deepEqual(check(baseline), []);
  write('renamed.mjs', readFileSync(join(root,'existing.js')));
  write('legacy.md', 'Use the Gateway index.\n');
  write('other.md', '../site-owner/guidelines/sample.md\n');
  write('existing.js', 'export const existing = 2;\n');
  write('package.json', JSON.stringify({dependencies:{'agentic-geo':'file:vendor/geo'},overrides:{'agentic-geo':'npm:substitute'}}));
  const errors = check(commit());
  for (const name of ['renamed.mjs','other.md','existing.js','owner package override','expected locked agentic-geo']) {
    assert.ok(errors.some(error => error.includes(name)), name);
  }
  git('reset','--hard',baseline);
  write('projection.mjs', readFileSync(join(root,'existing.js')));
  mkdirSync(join(root,'.agentic-os'));
  write('.agentic-os/owner-projections.json', JSON.stringify({'projection.mjs':{owner:'agentic-geo',source:'src/core.mjs',pin:baseline}}));
  assert.deepEqual(check(commit()), []);
  write('projection.mjs','divergent');
  assert.match(check(commit()).join('\n'),/does not match/);

  const owner = 'agentic-geo', source = 'src/core.mjs', projection = 'dist/core.mjs';
  git('reset', '--hard', baseline);
  mkdirSync(join(root, 'src'));
  mkdirSync(join(root, 'dist'));
  mkdirSync(join(root, '.agentic-os'));
  for (const path of [source, projection]) write(path, 'export const version = 1;\n');
  const initial = commit();
  const currentPolicy = { ...policy, assets: [[owner, source, git('rev-parse', initial + ':' + source)]] };
  const inspect = (repo, rev) => audit(root, repo, initial, rev, currentPolicy).errors;
  write('.agentic-os/owner-projections.json', JSON.stringify({ [projection]: { owner, source } }));
  for (const path of [source, projection]) write(path, 'export const version = 2;\n');
  const updated = commit();
  assert.deepEqual(inspect(owner, updated), []);
  assert.match(inspect('product', updated).join('\n'), /does not match/);
  write('.agentic-os/owner-projections.json', JSON.stringify({ [projection]: { owner, source: projection } }));
  assert.match(inspect(owner, commit()).join('\n'), /does not match/);
  write('.agentic-os/owner-projections.json', JSON.stringify({ [projection]: { owner, source } }));
  write(projection, 'export const version = 1;\n');
  assert.match(inspect(owner, commit()).join('\n'), /does not match/);
});


test('a recorded owner may change its source while a declared consumer holds the enrolled copy', t => {
  const root = mkdtempSync(join(tmpdir(), 'owner-source-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const git = (...args) => execFileSync('git', args, {cwd:root, encoding:'utf8'}).trim();
  const commit = () => {
    git('add', '-A');
    git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','--allow-empty','-qm','fixture');
    return git('rev-parse','HEAD');
  };
  git('init', '-q');
  const baseline = commit();
  writeFileSync(join(root, 'engine.mjs'), 'export const engine = 1;\n');
  writeFileSync(join(root, 'other.mjs'), 'export const engine = 1;\n');
  const revision = commit(), hash = git('rev-parse', revision + ':engine.mjs');
  const policy = {pins:{consumer:baseline}, references:[], assets:[['consumer','copy.mjs',hash]]};
  const owned = consumerPath => ({responsibilities:[{owner:'github.com/huijoohwee/product', source:'engine.mjs',
    reuse:[{consumer:'github.com/huijoohwee/consumer', projection:consumerPath}]}]});
  const check = fleet => audit(root, 'product', baseline, revision, policy, {fleet}).errors;
  assert.deepEqual(check(owned('copy.mjs')).map(error => error.split(':')[0]), ['other.mjs']);
  assert.deepEqual(check(owned('elsewhere.mjs')).map(error => error.split(':')[0]).sort(), ['engine.mjs', 'other.mjs']);
  assert.deepEqual(check({responsibilities:[]}).map(error => error.split(':')[0]).sort(), ['engine.mjs', 'other.mjs']);
});

test('a sealed mirror keeps published owner versions and rejects every broken seal', t => {
  const root = mkdtempSync(join(tmpdir(), 'owner-reuse-sealed-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const git = (...args) => execFileSync('git', args, {cwd:root, encoding:'utf8'}).trim();
  const commit = () => {
    git('add', '-A');
    git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture','--allow-empty');
    return git('rev-parse','HEAD');
  };
  const directory = 'content/agentic-commerce-os', manifest = directory + '/commerce-content-mirror.json';
  const sha256 = value => createHash('sha256').update(value).digest('hex');
  const write = (path, data) => writeFileSync(join(root, path), data);
  const seal = (contents, changes = {}) => {
    rmSync(join(root, directory), {recursive:true, force:true});
    mkdirSync(join(root, directory), {recursive:true});
    const files = Object.entries(contents).map(([path, text]) => {
      write(directory + '/' + path, text);
      return {path, bytes: Buffer.byteLength(text), sha256: sha256(text)};
    });
    const body = {schema:'commerce.local-first-content-mirror/v1', repository:'github.com/huijoohwee/agentic-commerce-os',
      sourceRevision:'a'.repeat(40), sourceTree:'b'.repeat(40), files, ...changes};
    write(manifest, JSON.stringify({...body, manifestDigest: sha256(JSON.stringify(body))}));
  };
  git('init', '-q');
  write('readme.md', 'consumer\n');
  const baseline = commit(), previous = 'export const version = 1;\n', current = 'export const version = 2;\n';
  const blob = text => execFileSync('git', ['hash-object','--stdin'], {cwd:root, input:text, encoding:'utf8'}).trim();
  const policy = {pins:{'agentic-geo':'c'.repeat(40)}, references:[],
    assets:[['agentic-geo','src/core.mjs',blob(current),blob(previous)]]};
  const check = (repo = 'huijoohwee') => audit(root, repo, baseline, commit(), policy).errors.join('\n');
  const mirror = {'core.mjs':previous, 'page.js':'authored by Commerce\n'};

  seal(mirror);
  assert.equal(check(), '', 'an older published owner version stays valid inside the seal');
  assert.match(check('product'), /core\.mjs: reuse the owner package/, 'only the registered consumer has a sealed mirror');
  write('copy.mjs', previous);
  assert.match(check(), /^copy\.mjs: reuse the owner package/, 'the seal covers no file outside its directory');
  rmSync(join(root, 'copy.mjs'));

  for (const [reason, breakSeal] of [
    [/altered file/, () => write(directory + '/page.js', 'edited by hand\n')],
    [/inventory differs/, () => write(directory + '/extra.js', 'extra\n')],
    [/inventory differs/, () => rmSync(join(root, directory, 'page.js'))],
    [/missing manifest/, () => rmSync(join(root, manifest))],
    [/altered file/, () => { rmSync(join(root, directory, 'page.js')); symlinkSync('core.mjs', join(root, directory, 'page.js')); }],
    [/invalid manifest/, () => write(manifest, readFileSync(join(root, manifest), 'utf8').replace('a'.repeat(40), 'd'.repeat(40)))],
    [/invalid manifest/, () => seal(mirror, {repository:'github.com/huijoohwee/another-source'})],
  ]) {
    seal(mirror);
    breakSeal();
    const errors = check();
    assert.match(errors, /broken mirror seal/);
    assert.match(errors, reason);
    assert.match(errors, /core\.mjs: reuse the owner package/, 'a broken seal protects no file');
  }

  // A resealed edit to a former owner copy is not a published version, so the seal cannot excuse it.
  seal(mirror);
  const sealedBase = commit();
  seal({...mirror, 'core.mjs':'export const version = "forked";\n'});
  assert.match(audit(root, 'huijoohwee', sealedBase, commit(), policy).errors.join('\n'), /core\.mjs: reuse the owner package/);
});

test('a sealed Gateway release may index owner sources only from its index page', t => {
  const root = mkdtempSync(join(tmpdir(), 'owner-reuse-gateway-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const git = (...args) => execFileSync('git', args, {cwd:root, encoding:'utf8'}).trim();
  const commit = () => {
    git('add', '-A');
    git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture','--allow-empty');
    return git('rev-parse','HEAD');
  };
  const directory = 'content/agentic-gateway', manifest = directory + '/release.json';
  const write = (path, data) => writeFileSync(join(root, path), data);
  const seal = (contents, changes = {}) => {
    rmSync(join(root, directory), {recursive:true, force:true});
    mkdirSync(join(root, directory), {recursive:true});
    const files = Object.entries(contents).map(([path, text]) => {
      write(directory + '/' + path, text);
      return {path, bytes: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex')};
    });
    write(manifest, JSON.stringify({schema:'agentic-gateway/static-pages-release/v1',
      source:{repository:'huijoohwee/agentic-gateway', revision:'a'.repeat(40)}, basePath:'/agentic-gateway/',
      fileCount:files.length, payloadBytes:0, files, ...changes}));
  };
  git('init', '-q');
  write('readme.md', 'consumer\n');
  const baseline = commit(), owned = 'export const resolve = 1;\n';
  const hash = execFileSync('git', ['hash-object','--stdin'], {cwd:root, input:owned, encoding:'utf8'}).trim();
  const link = 'https://github.com/huijoohwee/agentic-os/blob/' + 'b'.repeat(40) + '/guides/rules.md\n';
  const policy = {pins:{}, references:[{owner:'agentic-os', path:'guides/rules.md'}],
    assets:[['agentic-gateway','resolver.mjs',hash]]};
  const check = (repo = 'huijoohwee') => audit(root, repo, baseline, commit(), policy).errors.join('\n');
  const release = {'index.html':link, 'resolver.mjs':owned};

  seal(release);
  assert.equal(check(), '');
  assert.match(check('product'), /index\.html: .*must resolve through Gateway references/, 'other consumers gain no exemption');
  seal({...release, 'page.html':link});
  assert.match(check(), /^content\/agentic-gateway\/page\.html: .*Gateway references$/, 'only the index page may cite sources');
  seal(release);
  write('copy.html', link);
  assert.match(check(), /^copy\.html: .*Gateway references$/);
  rmSync(join(root, 'copy.html'));

  for (const [reason, breakSeal] of [
    [/altered file/, () => write(directory + '/index.html', link + link)],
    [/inventory differs/, () => write(directory + '/extra.js', 'extra\n')],
    [/missing manifest/, () => rmSync(join(root, manifest))],
    [/invalid manifest/, () => seal(release, {source:{repository:'huijoohwee/another', revision:'a'.repeat(40)}})],
    [/invalid manifest/, () => seal(release, {source:{repository:'huijoohwee/agentic-gateway', revision:'main'}})],
    [/invalid manifest/, () => seal(release, {fileCount:9})],
  ]) {
    seal(release);
    breakSeal();
    const errors = check();
    assert.match(errors, /broken mirror seal/);
    assert.match(errors, reason);
    assert.match(errors, /index\.html: .*Gateway references/, 'a broken seal exempts no link');
    assert.match(errors, /resolver\.mjs: reuse the owner package/);
  }
});

test('refresh retains explicitly enrolled references and rejects remapping', () => {
  const first = { id: 'a', owner: 'owner', path: 'a.md' };
  const other = { id: 'b', owner: 'owner', path: 'b.md' };
  assert.deepEqual(selectEnrolledReferences([first, other], [first]), [first]);
  assert.throws(() => selectEnrolledReferences([other], [first]));
  assert.throws(() => selectEnrolledReferences([first], [first, first]));
});

test('reference projections use the enrolled owner pin and retain the cited blob', t => {
  const root = mkdtempSync(join(tmpdir(), 'reference-pin-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const git = (...args) => execFileSync('git', args, {cwd:root, encoding:'utf8'}).trim();
  const write = value => writeFileSync(join(root, 'source.md'), value);
  const commit = () => {
    git('add', 'source.md');
    git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  write('cited');
  const revision = commit(), cited = git('rev-parse', revision + ':source.md');
  write('pinned');
  const pin = commit(), current = git('rev-parse', pin + ':source.md');
  git('update-ref', 'refs/remotes/origin/main', pin);
  const ref = {owner:'owner', path:'source.md', revision, digest:createHash('sha256').update('cited').digest('hex')};
  assert.deepEqual(referenceAsset(root, ref, pin), ['owner','source.md',current,cited]);
  assert.deepEqual(referenceAsset(root, ref), ['owner','source.md',cited]);
  assert.throws(() => referenceAsset(root, {...ref, digest:'invalid'}, pin));
});

test('independent packages must agree on one exact shared owner in their own locks', t => {
  const root = mkdtempSync(join(tmpdir(), 'independent-owner-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const git = (...args) => execFileSync('git', args, {cwd:root, encoding:'utf8'}).trim();
  git('init', '-q');
  const owner = 'github.com/huijoohwee/agentic-design-system', name = 'agentic-design-system';
  const independent = ['first', 'second'].map(directory => ({owner, directory}));
  const repository = 'github.com/huijoohwee/fixture';
  const write = (path, obj) => writeFileSync(join(root,path), JSON.stringify(obj));
  const writePackage = (dir, pin, locked = pin) => {
    const spec = value => 'https://codeload.github.com/huijoohwee/' + name + '/tar.gz/' + value.repeat(40);
    const manifest = {devDependencies:{[name]:spec(pin)}};
    mkdirSync(join(root,dir), {recursive:true});
    write(dir + '/package.json', manifest);
    write(dir + '/package-lock.json', {packages:{'':manifest, ['node_modules/' + name]:{
      resolved:spec(locked), integrity:'sha512-' + 'A'.repeat(86) + '==' }}});
  };
  const check = () => {
    git('add','-A');
    git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture');
    return checkSharedOwnerBindings({root, repository, independent, revision:git('rev-parse','HEAD')});
  };
  write('package.json', {});
  writePackage('first','a');
  writePackage('second','a');
  assert.equal(check(), 2);
  writePackage('second','a','b');
  assert.throws(check, /unverified resolved package in second\/package-lock.json/u);
  writePackage('second','b');
  assert.throws(check, /conflicting agentic-design-system revisions/u);
  writePackage('third','b');
  assert.throws(check, /unregistered owner dependency/u);
});

test('only Gateway may hold a Google or GitHub sign-in, including one written from scratch', t => {
  const root = mkdtempSync(join(tmpdir(), 'sign-in-owner-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const git = (...args) => execFileSync('git', args, {cwd:root, encoding:'utf8'}).trim();
  const write = (path, data) => { mkdirSync(join(root, path, '..'), {recursive:true}); writeFileSync(join(root, path), data); };
  const commit = () => {
    git('add', '-A');
    git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture');
    return git('rev-parse','HEAD');
  };
  const google = "const url = 'https://accounts.google.com/o/oauth2/v2/auth';\n";
  const policy = {pins:{}, references:[], assets:[]};
  git('init', '-q');
  write('src/old-login.ts', google);
  const base = commit();
  const check = (revision, repo = 'product') => audit(root, repo, base, revision, policy, {coherenceBase:base}).errors;
  assert.deepEqual(check(base), []);
  // Descriptions, tests and other Google permissions are not sign-in code. Existing uses can shrink.
  write('docs/login.md', google);
  write('src/__tests__/login.ts', google);
  write('src/login.test.ts', google);
  write('src/drive.ts', "fetch('https://oauth2.googleapis.com/token'); const scope = 'https://www.googleapis.com/auth/drive.file';\n");
  assert.deepEqual(check(commit()), []);
  for (const [path, text] of [
    ['src/old-login.ts', google + "const second = 'https://accounts.google.com/o/oauth2/auth';\n"],
    ['src/login.ts', google],
    ['web/index.html', '<script src="https://accounts.google.com/gsi/client"></script>\n'],
    ['worker/keys.mjs', "fetch('https://www.googleapis.com/oauth2/v3/certs');\n"],
    ['worker/github.py', "URL = 'https://github.com/login/oauth/authorize'\n"],
    ['package.json', JSON.stringify({dependencies:{'@react-oauth/google':'1.0.0'}})],
  ]) {
    const clean = git('rev-parse', 'HEAD');
    write(path, text);
    const candidate = commit();
    assert.deepEqual(check(candidate), [path + ': use agentic-gateway/connectors/identity-sign-in instead of a separate Google or GitHub sign-in']);
    assert.deepEqual(check(candidate, 'agentic-gateway'), []);
    git('reset', '-q', '--hard', clean);
  }
});
