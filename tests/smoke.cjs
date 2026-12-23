const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {setTimeout: delay} = require('node:timers/promises');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tennisboard-'));
const exe = path.resolve(process.argv[2] || 'target/release/tennisboard.exe');
const root = 'http://127.0.0.1:3030';
async function run(check) {
  const child = spawn(exe, [], {
    env: {...process.env, LOCALAPPDATA: dir, TENNISBOARD_TEST: '1'},
    windowsHide: true, stdio: ['ignore','pipe','inherit']
  });
  let log = '';
  child.stdout.on('data', chunk => log += chunk);
  const exit = once(child, 'exit');
  try {
    for (let n=0; n<100 && !log.includes('/#') && child.exitCode===null; n++) await delay(100);
    const key = log.match(/\/#([0-9a-f]{32})/)?.[1];
    assert.ok(key,'server failed to start');
    const request = (payload, auth=true) => fetch(root + '/command',{
      method:'POST',body:JSON.stringify(payload),
      headers:{'content-type':'application/json','x-referee':auth?key:''}
    });
    await check(request);
  } finally {
    child.kill();
    await exit;
  }
}
(async()=>{
  await run(async request=>{
    assert.match(await (await fetch(root)).text(),/Tennisboard/);
    assert.equal((await fetch(root+'/panel')).status,403);
    const point={action:'point',revision:0,player:0};
    assert.equal((await request(point,false)).status,403);
    assert.equal((await (await request(point)).json()).labels[0],'15');
    assert.equal((await request(point)).status,409);
  });
  await run(async request=>{
    assert.equal((await (await fetch(root+'/state')).json()).labels[0],'15');
    assert.equal((await (await request({action:'undo',revision:1})).json()).labels[0],'0');
  });
  console.log('PASS: Windows startup, authorization, scoring, conflict, restart and undo');
})().catch(e=>{console.error(e);process.exitCode=1});
