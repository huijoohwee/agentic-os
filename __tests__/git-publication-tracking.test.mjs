import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bindPublishedUpstream, git, headSha, publishExactNewRef, publishExactRef } from '../src/git.mjs';

function fixture(t) {
  const parent=mkdtempSync(join(tmpdir(),'publication-tracking-')), root=join(parent,'repo'), bare=join(parent,'origin.git');
  t.after(()=>rmSync(parent,{recursive:true,force:true})); mkdirSync(root);
  const run=(...args)=>git(args,{cwd:root});
  run('init','--bare',bare); run('init','-b','main');
  run('config','user.name','Fixture'); run('config','user.email','fixture@example.invalid');
  writeFileSync(join(root,'source.txt'),'base');run('add','.');run('commit','-m','base');
  const base=run('rev-parse','HEAD'),ref='agent/device/tracking';
  run('remote','add','origin',bare);run('switch','-c',ref);
  writeFileSync(join(root,'source.txt'),'candidate');run('add','.');run('commit','-m','candidate');
  const head=run('rev-parse','HEAD'),tracking=`refs/remotes/origin/${ref}`;
  publishExactNewRef('origin',ref,head,root,bare);
  return {root,bare,run,ref,head,base,tracking,bind:()=>bindPublishedUpstream('origin',ref,head,root,bare)};
}
function publishedTrackingHead(f) {
  const trackingHead = headSha(f.tracking, f.root);
  assert.ok(trackingHead === null || trackingHead === f.head,
    `publication must not leave a conflicting tracking ref: ${trackingHead}`);
  return trackingHead;
}
test('exact new publication makes upstream usable immediately and is idempotent',t=>{
  const f=fixture(t), trackingBeforeBind=publishedTrackingHead(f);
  const result=f.bind();assert.equal(result.upstream,'bound');assert.equal(result.trackingCreated,trackingBeforeBind===null);
  assert.equal(f.run('rev-parse','@{upstream}'),f.head);
  assert.equal(f.run('rev-list','--left-right','--count','HEAD...@{upstream}'),'0\t0');
  assert.equal(f.bind().effectsRetained,false);
});
test('custom and partial author upstream configuration is retained verbatim',t=>{
  const f=fixture(t), trackingBeforeBind=publishedTrackingHead(f);f.run('config',`branch.${f.ref}.remote`,'custom');
  assert.equal(f.bind().upstream,'preserved-custom');
  assert.equal(f.run('config','--get',`branch.${f.ref}.remote`),'custom');
  assert.equal(headSha(f.tracking,f.root),trackingBeforeBind);
  f.run('config',`branch.${f.ref}.remote`,'');
  assert.equal(f.bind().upstream,'preserved-custom');
  assert.equal(headSha(f.tracking,f.root),trackingBeforeBind,'explicit empty values are still author configuration');
});
test('conflicting or symbolic tracking refs cannot be overwritten',t=>{
  const f=fixture(t);f.run('update-ref',f.tracking,f.base);
  assert.throws(f.bind,/tracking-conflict/);assert.equal(headSha(f.tracking,f.root),f.base);
  f.run('update-ref','-d',f.tracking);f.run('symbolic-ref',f.tracking,'refs/heads/main');
  assert.throws(f.bind,/tracking-symbolic/);assert.equal(f.run('rev-parse','main'),f.base);
});
test('remote candidate drift refuses local metadata repair',t=>{
  const f=fixture(t), trackingBeforeBind=publishedTrackingHead(f);f.run('--git-dir',f.bare,'update-ref',`refs/heads/${f.ref}`,f.base);
  assert.throws(f.bind,/tracking-drift/);assert.equal(headSha(f.tracking,f.root),trackingBeforeBind);
});

test('updates reject remote drift and history rewrites before push', t => {
  const f = fixture(t);
  assert.throws(() => publishExactRef('origin', f.ref, f.base, f.root, f.bare, f.head), /ancestry/);
  writeFileSync(join(f.root, 'source.txt'), 'correction'); f.run('add', '.'); f.run('commit', '-m', 'fix');
  const next = f.run('rev-parse', 'HEAD');
  assert.throws(() => publishExactRef('origin', f.ref, next, f.root, f.bare, f.base), /remote ref changed/);
  const receipt = publishExactRef('origin', f.ref, next, f.root, f.bare, f.head);
  assert.equal(receipt.operation, 'publish-exact-fast-forward');
  assert.equal(receipt.priorOid, f.head);
  assert.equal(f.run('--git-dir', f.bare, 'rev-parse', `refs/heads/${f.ref}`), next);
});

test('git mutations preserve TLS CA bundle paths while stripping GIT_SSL_NO_VERIFY', t => {
  const f = fixture(t);
  const saved = {
    GIT_SSL_CAINFO: process.env.GIT_SSL_CAINFO,
    GIT_SSL_CAPATH: process.env.GIT_SSL_CAPATH,
    GIT_SSL_NO_VERIFY: process.env.GIT_SSL_NO_VERIFY,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.GIT_SSL_CAINFO = '/tmp/proxy-ca-bundle.pem';
  process.env.GIT_SSL_CAPATH = '/tmp/proxy-ca-dir';
  process.env.GIT_SSL_NO_VERIFY = 'true';
  const probe = `!${JSON.stringify(process.execPath)} -e "process.stdout.write(JSON.stringify({caInfo:process.env.GIT_SSL_CAINFO??null,caPath:process.env.GIT_SSL_CAPATH??null,noVerify:process.env.GIT_SSL_NO_VERIFY??null}))"`;
  const observed = JSON.parse(git(['-c', `alias.probe=${probe}`, 'probe'], { cwd: f.root }));
  assert.deepEqual(observed, {
    caInfo: '/tmp/proxy-ca-bundle.pem',
    caPath: '/tmp/proxy-ca-dir',
    noVerify: null,
  });
});
