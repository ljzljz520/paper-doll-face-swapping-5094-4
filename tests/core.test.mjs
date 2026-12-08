import { createSession, identify, setLimits, addSupplementalConsent, assemblePrint, signSlip, settle, evaluate, verifyFaces, delayHandoff, completeHandoff, replaceMaskPart, GUESTS } from '../src/core.mjs';

// ---------- 极简测试框架 ----------
let pass = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    pass++;
    console.log(`  ok  ${name}`);
  } catch (e) {
    failures.push({ name, message: e.message });
    console.log(`  XX  ${name}\n      ${e.message}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}
function eq(a, b, msg) {
  const ja = JSON.stringify(a);
  const jb = JSON.stringify(b);
  if (ja !== jb) throw new Error(`${msg || 'not equal'}: ${ja} !== ${jb}`);
}

// 把一条路线跑完：先辨角色 + 改可见人群
function bothPrints(session, cut, keep) {
  let r = assemblePrint(session, 'A', cut, keep);
  session = r.session;
  r = assemblePrint(session, 'B', cut, keep);
  return r.session;
}
function signed(session) {
  return signSlip(signSlip(session, 'parent').session, 'troupe').session;
}

console.log('\n[1] 开场与样本');
test('会话从唯一一张印件开始，两种尺寸都未拼', () => {
  const s = createSession();
  eq(s.prints.A.assembled, false, 'A 未拼');
  eq(s.prints.B.assembled, false, 'B 未拼');
  assert(s.scene.title === '纸偶片场的合影授权', '标题');
  assert(s.scene.editable.length >= 8, '可编辑字段齐全');
  assert(s.audit.materialLog.length === 0, '材料日志为空');
});
test('两位来宾戴同一张脸谱与同款材料', () => {
  const s = createSession();
  eq(s.mask.guestA, s.mask.guestB, '同一张脸谱');
});

console.log('\n[2] 唯一材料：先辨角色 vs 先辨本人');
test('先辨角色会消耗眼片，并使本人不可证', () => {
  const r = identify(createSession(), 'role');
  assert(r.ok);
  eq(r.session.identification.persons, false);
  eq(r.session.identification.consumedMaterial, 'eyes_crescent');
  assert(r.session.identification.witnessNote.includes('辨本人还差一份材料'));
});
test('先辨本人消耗嘴形，能认出两位不同本人', () => {
  const r = identify(createSession(), 'person');
  assert(r.ok);
  eq(r.session.identification.persons, true);
  eq(r.session.identification.consumedMaterial, 'mouth_smile');
});
test('辨识不可重复：材料已用掉', () => {
  const first = identify(createSession(), 'role');
  const second = identify(first.session, 'person');
  eq(second.ok, false);
  assert(second.error.includes('材料用掉'));
});
test('试玩替换不消耗正式辨识材料', () => {
  let s = identify(createSession(), 'role').session;
  const before = s.identification.consumedMaterial;
  const r = replaceMaskPart(s, 'guestA', 'mouth', 'mouth_open');
  assert(r.ok);
  eq(r.session.identification.consumedMaterial, before, '正式材料不变');
  eq(r.session.mask.guestA.mouth, 'mouth_open');
  assert(r.session.audit.materialLog.some((e) => e.at === 'trial'));
});

console.log('\n[3] 可见人群与补证');
test('改到剧团宣传海报即出家长范围', () => {
  const s = setLimits(createSession(), { visibility: 'troupe_promo' }).session;
  eq(s.consent.visibility, 'troupe_promo');
  const ev = evaluate(s);
  eq(ev.external, true);
  eq(ev.audienceWithinConsent, false);
});
test('补证后范围覆盖剧团海报', () => {
  let s = setLimits(createSession(), { visibility: 'troupe_promo' }).session;
  s = addSupplementalConsent(s).session;
  const ev = evaluate(s);
  eq(ev.audienceWithinConsent, true);
});
test('7 天期限在窗口内', () => {
  const s = setLimits(createSession(), { deadlineDays: 7 }).session;
  eq(s.consent.publishDeadlineDays, 7);
  eq(evaluate(s).deadlineWithinConsent, true);
});

console.log('\n[4] 摄影员拼两种尺寸');
test('两种尺寸都需实际拼出', () => {
  let s = assemblePrint(createSession(), 'A', 'single', 'guestA').session;
  eq(s.prints.A.assembled, true);
  eq(s.prints.B.assembled, false);
  s = assemblePrint(s, 'B', 'single', 'guestA').session;
  eq(s.prints.B.assembled, true);
  eq(s.prints.A.size, 'A5');
  eq(s.prints.B.size, 'A3');
});
test('裁切版必须指明保留面孔', () => {
  const r = assemblePrint(createSession(), 'A', 'single', null);
  eq(r.ok, false);
  assert(r.error.includes('指明'));
});
test('尺寸间裁切不一致 → 核查不通过', () => {
  let s = assemblePrint(createSession(), 'A', 'single', 'guestA').session;
  s = assemblePrint(s, 'B', 'full').session;
  const vf = verifyFaces(s, { external: true, personsResolved: true, slips: true });
  eq(vf.ok, false);
  eq(vf.cut, 'mixed');
});

console.log('\n[5] 结算口径');
test('先辨本人 + 裁切只留签条本人 + 改到剧团海报（补证）→ 不合规判定为补证', () => {
  let s = identify(createSession(), 'role').session; // 故意先辨角色（缺料）
  s = setLimits(s, { visibility: 'troupe_promo' }).session;
  s = bothPrints(s, 'single', 'guestA');
  s = signed(s);
  const ev = evaluate(s);
  eq(ev.advice, 'supplement_proof', '先辨角色无法交出可核查裁切版');
  const st = settle(s, { deliveredSize: 'A', deliveredCut: 'single' });
  eq(st.outcome, 'supplement_proof');
});
test('先辨本人 + 裁切留签条本人（不补证）→ 合规裁切版', () => {
  let s = identify(createSession(), 'person').session;
  s = setLimits(s, { visibility: 'troupe_promo' }).session;
  s = bothPrints(s, 'single', 'guestA');
  s = signed(s);
  const ev = evaluate(s);
  eq(ev.advice, 'compliant_cropped');
  assert(ev.faceCheck.faceOk);
  const st = settle(s, { deliveredSize: 'A', deliveredCut: 'single' });
  eq(st.ok, true);
  eq(st.outcome, 'compliant_cropped');
});
test('裁切保留乙（非签条本人）→ 不通过核查', () => {
  let s = identify(createSession(), 'person').session;
  s = setLimits(s, { visibility: 'troupe_promo' }).session;
  s = bothPrints(s, 'single', 'guestB');
  s = signed(s);
  const ev = evaluate(s);
  eq(ev.faceCheck.faceOk, false);
  assert(ev.faceCheck.reasons.join('').includes('签条只为'));
});
test('可见人群退回班级相册 + 全幅 + 先辨本人 → 合规全幅', () => {
  let s = identify(createSession(), 'person').session;
  s = bothPrints(s, 'full');
  s = signed(s);
  const ev = evaluate(s);
  eq(ev.advice, 'compliant_full');
  const st = settle(s, { deliveredSize: 'B', deliveredCut: 'full' });
  eq(st.outcome, 'compliant_full');
});
test('补证覆盖范围后，裁切交付不再被误判为全幅', () => {
  let s = identify(createSession(), 'person').session;
  s = setLimits(s, { visibility: 'troupe_promo' }).session;
  s = bothPrints(s, 'single', 'guestA');
  s = signed(s);
  s = delayHandoff(s, 45).session;
  s = addSupplementalConsent(s).session;
  s = completeHandoff(s).session;
  const ev = evaluate(s);
  eq(ev.advice, 'compliant_cropped');
  const st = settle(s, { deliveredSize: 'B', deliveredCut: 'single' });
  eq(st.outcome, 'compliant_cropped');
});
test('缺签条不允许结算', () => {
  let s = identify(createSession(), 'person').session;
  s = bothPrints(s, 'full');
  const st = settle(s, { deliveredSize: 'A', deliveredCut: 'full' });
  eq(st.ok, false);
  eq(st.outcome, 'blocked');
});

console.log('\n[6] 故意延迟交接');
test('拖过 30 天窗口，签条失效需补证', () => {
  let s = identify(createSession(), 'person').session;
  s = bothPrints(s, 'single', 'guestA');
  s = signed(s);
  s = delayHandoff(s, 45).session;
  s = completeHandoff(s).session;
  eq(s.handoff.late, true);
  const ev = evaluate(s);
  eq(ev.deadlineWithinConsent, false);
  eq(ev.advice, 'supplement_proof');
});
test('延迟后补证可恢复合规', () => {
  let s = identify(createSession(), 'person').session;
  s = setLimits(s, { visibility: 'troupe_promo' }).session;
  s = bothPrints(s, 'single', 'guestA');
  s = signed(s);
  s = delayHandoff(s, 45).session;
  s = addSupplementalConsent(s).session;
  s = completeHandoff(s).session;
  const ev = evaluate(s);
  assert(ev.deadlineWithinConsent, '补证恢复窗口');
});

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
