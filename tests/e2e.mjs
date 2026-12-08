import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { mkdirSync, existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// 容器内 Chromium 需要额外运行库；若存在本地库目录则自动注入。
const libDir = join(homedir(), '.local', 'pw-libs', 'root');
if (existsSync(join(libDir, 'usr', 'lib', 'aarch64-linux-gnu'))) {
  process.env.LD_LIBRARY_PATH = [
    join(libDir, 'usr', 'lib', 'aarch64-linux-gnu'),
    join(libDir, 'lib', 'aarch64-linux-gnu'),
    process.env.LD_LIBRARY_PATH || '',
  ].filter(Boolean).join(':');
}

const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}`;
mkdirSync('/workspace/tests/shots', { recursive: true });

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function startServer() {
  const proc = spawn('python3', ['-m', 'http.server', String(PORT)], {
    cwd: '/workspace',
    stdio: 'ignore',
  });
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(BASE + '/index.html');
      if (r.ok) return proc;
    } catch { /* not up */ }
    await wait(150);
  }
  proc.kill();
  throw new Error('server did not start');
}

let pass = 0;
const fails = [];
async function step(name, fn) {
  try {
    await fn();
    pass++;
    console.log(`  ok  ${name}`);
  } catch (e) {
    fails.push(name);
    console.log(`  XX  ${name}\n      ${String(e.message).split('\n')[0]}`);
  }
}

const server = await startServer();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 920 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(BASE + '/index.html', { waitUntil: 'networkidle' });
await wait(250);

const shot = (name) => page.screenshot({ path: `/workspace/tests/shots/${name}.png` });
const text = (sel) => page.locator(sel).first().innerText();

await step('页面加载无报错且标题正确', async () => {
  if (errors.length) throw new Error(errors.join(' | '));
  if ((await text('#sceneTitle')) !== '纸偶片场的合影授权') throw new Error('title');
});

await step('两位来宾 + 摄影员 + 唯一接触印样', async () => {
  if (await page.locator('.stage-area .puppet').count() < 2) throw new Error('puppets');
  if (await page.locator('.stage-area .camera').count() !== 1) throw new Error('camera');
  if (!(await text('#contactTag')).includes('未揭')) throw new Error('veil');
});

await step('眼口试玩入口：替换只改面具且不产生辨识记录', async () => {
  await page.locator('#trialToggle').click();
  await page.locator('[data-material="mouth_open"]').click();
  await page.locator('[data-material="eyes_dot"]').click();
  await wait(150);
  if (await page.locator('[data-testid="identify-note"]').count() !== 0) throw new Error('辨识被污染');
  const area = await page.locator('#stageArea').innerHTML();
  if (!area.includes('open') || !area.includes('dot')) throw new Error('mask not applied');
  await page.locator('#resetStage').click();
  await wait(100);
});

await step('先辨本人 → 两位不同本人', async () => {
  await page.locator('[data-testid="identify-person"]').click();
  await wait(150);
  const tag = await text('#contactTag');
  if (!tag.includes('已辨本人')) throw new Error(tag);
});

await step('去改可见人群到剧团海报 → 系统判定需补证/裁切', async () => {
  await page.locator('[data-step="limits"]').click();
  await wait(80);
  await page.locator('[data-testid="visibility-select"]').selectOption('troupe_promo');
  await wait(150);
  if (await page.locator('[data-testid="scope-warn"]').count() !== 1) throw new Error('no scope warn');
  await shot('02-limits-troupe');
});

await step('拼 A5 + A3 裁切·留签条本人（来宾甲）', async () => {
  await page.locator('[data-step="prints"]').click();
  await wait(80);
  for (const size of ['A', 'B']) {
    await page.locator(`[data-testid="cut-${size}"]`).selectOption('single');
    await page.locator(`[data-testid="keep-${size}"]`).selectOption('guestA');
    await page.locator(`[data-testid="assemble-${size}"]`).click();
    await wait(120);
  }
  if (await page.locator('[data-testid="sheet-A"]').count() !== 1) throw new Error('A not assembled');
  if (await page.locator('[data-testid="sheet-B"]').count() !== 1) throw new Error('B not assembled');
  await shot('03-prints');
});

await step('两张纸质签条签署', async () => {
  await page.locator('[data-step="sign"]').click();
  await wait(80);
  await page.locator('[data-testid="sign-parent"]').click();
  await wait(80);
  await page.locator('[data-testid="sign-troupe"]').click();
  await wait(120);
  const p = await text('[data-testid="slip-parent"]');
  const t = await text('[data-testid="slip-troupe"]');
  if (!p.includes('已签') || !t.includes('已签')) throw new Error('not signed');
});

await step('结算：合规裁切版', async () => {
  await page.locator('[data-step="settle"]').click();
  await wait(80);
  await page.locator('[data-testid="deliver-size"]').selectOption('A');
  await wait(80);
  await page.locator('#settleBtn').click();
  await wait(200);
  const out = await text('[data-testid="settlement-result"]');
  if (!out.includes('合规')) throw new Error(out);
  await shot('04-settled-cropped');
});

await step('材料回看列出材料与结算', async () => {
  await page.locator('#openMaterials').click();
  await wait(150);
  const body = await page.locator('#materialsList').innerText();
  for (const need of ['辨识用掉的材料', 'A5 印件', 'A3 印件', '结算']) {
    if (!body.includes(need)) throw new Error('missing: ' + need + '\n' + body);
  }
  await shot('05-materials');
  await page.keyboard.press('Escape');
});

await step('存为可编辑样本 → 样本库出现原版', async () => {
  await page.locator('#saveSample').click();
  await wait(150);
  const lib = await page.locator('#libraryList').innerText();
  if (!lib.includes('开场样本')) throw new Error(lib);
  const key = 'paper-puppet-library-v1';
  const raw = await page.evaluate((k) => localStorage.getItem(k), key);
  const arr = JSON.parse(raw);
  if (!Array.isArray(arr) || arr.length < 1) throw new Error('library empty');
});

await step('打开纸偶动画编辑器，字段可编辑并写回标题', async () => {
  await page.keyboard.press('Escape');
  await page.locator('#openEditor').click();
  await wait(150);
  const fields = await page.locator('#editorFields input').count();
  if (fields < 8) throw new Error('fields=' + fields);
  const first = page.locator('#editorFields input').first();
  await first.fill('纸偶片场的合影授权（改）');
  await wait(100);
  if ((await text('#sceneTitle')) !== '纸偶片场的合影授权（改）') throw new Error('title not synced');
  await page.locator('#editorLoad').click();
  await wait(120);
  if ((await text('#sceneTitle')) !== '纸偶片场的合影授权') throw new Error('load opening failed');
  await shot('06-editor');
  await page.keyboard.press('Escape');
});

await step('编辑器改动后保存为样本，样本库保留修改', async () => {
  await page.keyboard.press('Escape');
  await page.locator('#openEditor').click();
  await wait(120);
  await page.locator('#editorFields input').first().fill('纸偶片场 · 授权改稿');
  await wait(80);
  await page.locator('#editorSave').click();
  await wait(160);
  await page.locator('#openLibrary').click();
  await wait(150);
  const libText = await page.locator('#libraryList').innerText();
  if (!libText.includes('编辑器版')) throw new Error(libText);
  const stored = await page.evaluate(() => {
    const arr = JSON.parse(localStorage.getItem('paper-puppet-library-v1') || '[]');
    return arr[arr.length - 1].opening.title;
  });
  if (stored !== '纸偶片场 · 授权改稿') throw new Error('stored=' + stored);
  await page.keyboard.press('Escape');
});

await step('两种尺寸裁切不一致时给出核查不通过提示', async () => {
  await page.locator('#openLibrary').click();
  await wait(120);
  // 切回原版（清空样本库影响后再用当前会话）——直接关闭并从当前场景继续测
  await page.keyboard.press('Escape');
  await page.locator('[data-step="prints"]').click();
  await wait(80);
  await page.locator('[data-testid="cut-A"]').selectOption('single');
  await page.locator('[data-testid="assemble-A"]').click();
  await wait(80);
  await page.locator('[data-testid="cut-B"]').selectOption('full');
  await page.locator('[data-testid="assemble-B"]').click();
  await wait(120);
  const note = await page.locator('.step-content .notice').last().innerText();
  if (!note.includes('口径')) throw new Error(note);
});

await step('另存延迟交接版并切过去（保留逾期待补证）', async () => {
  await page.locator('#lateVariant').click();
  await wait(200);
  const sync = await page.evaluate(() => {
    const lib = JSON.parse(localStorage.getItem('paper-puppet-library-v1') || '[]');
    return { count: lib.length, last: lib[lib.length - 1].label, late: lib[lib.length - 1].session.handoff.late };
  });
  if (!sync.late) throw new Error('variant not late');
  if ((await text('#variantBadge')).includes('延迟') === false) throw new Error('badge');
  await shot('07-late-variant');
});

await step('延迟版走完全程：先辨本人 + 补证 → 合规裁切版', async () => {
  // 新会话尚未辨认
  await page.locator('[data-testid="identify-person"]').click();
  await wait(120);
  await page.locator('[data-step="limits"]').click();
  await wait(80);
  await page.locator('[data-testid="visibility-select"]').selectOption('troupe_promo');
  await wait(100);
  await page.locator('[data-testid="supplement-btn"]').click();
  await wait(120);
  await page.locator('[data-step="prints"]').click();
  await wait(80);
  for (const size of ['A', 'B']) {
    await page.locator(`[data-testid="cut-${size}"]`).selectOption('single');
    await page.locator(`[data-testid="keep-${size}"]`).selectOption('guestA');
    await page.locator(`[data-testid="assemble-${size}"]`).click();
    await wait(100);
  }
  await page.locator('[data-step="sign"]').click();
  await wait(60);
  await page.locator('[data-testid="sign-parent"]').click();
  await page.locator('[data-testid="sign-troupe"]').click();
  await wait(120);
  await page.locator('[data-step="settle"]').click();
  await wait(60);
  await page.locator('[data-testid="deliver-size"]').selectOption('B');
  await wait(60);
  await page.locator('#settleBtn').click();
  await wait(200);
  const out = await text('[data-testid="settlement-result"]');
  if (!out.includes('合规')) throw new Error(out);
  await shot('08-late-settled');
});

await step('全程无页面错误', async () => {
  if (errors.length) throw new Error(errors.join(' | '));
});

console.log(`\n${pass} passed, ${fails.length} failed`);
await browser.close();
server.kill();
if (errors.length) console.log('page errors:', errors);
if (fails.length) process.exit(1);
