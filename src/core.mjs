// 纸偶片场的合影授权 —— 领域核心
// 纯函数，不依赖 DOM。UI 与测试都调用这里，保证「结算」口径一致。

export const VERSION = 1;

export const AUDIENCES = {
  class_album: {
    id: 'class_album',
    label: '班级相册',
    note: '家长只同意到这一层：班级内部可见，不对外投放。',
    external: false,
  },
  troupe_promo: {
    id: 'troupe_promo',
    label: '剧团宣传海报',
    note: '剧团要的是这一层：公开展示、进入印刷投放，超出家长授权。',
    external: true,
  },
};

export const CONSENT_WINDOW_DAYS = 30;

export const GUESTS = {
  guestA: {
    id: 'guestA',
    label: '来宾甲',
    roleHint: '矮个、圆肩，指节上有粉笔灰',
    face: '同一张脸谱 · 笑口眼片',
    materials: { mouth: 'mouth_smile', eyes: 'eyes_crescent' },
    isConsenter: true,
    parentLine: '甲的母亲签了纸质签条',
  },
  guestB: {
    id: 'guestB',
    label: '来宾乙',
    roleHint: '高个、左手腕有布条，鞋跟磨偏',
    face: '同一张脸谱 · 笑口眼片',
    materials: { mouth: 'mouth_smile', eyes: 'eyes_crescent' },
    isConsenter: false,
    parentLine: '乙的家长没有单独签条',
  },
};

export const MATERIALS = {
  mouth_open: { id: 'mouth_open', kind: 'mouth', label: '张口嘴形' },
  mouth_smile: { id: 'mouth_smile', kind: 'mouth', label: '笑口嘴形' },
  eyes_crescent: { id: 'eyes_crescent', kind: 'eyes', label: '弯月眼片' },
  eyes_dot: { id: 'eyes_dot', kind: 'eyes', label: '圆点眼片' },
};

export const OPENING = {
  title: '纸偶片场的合影授权',
  location: '纸偶片场 · 后台合影区',
  scene: '接触印样只剩一张：两位来宾戴同一张脸谱，面具的眼片与嘴形可拆。',
  lines: [
    { who: '旁白', text: '台侧的接触印样只剩一张。两位来宾戴的是同一张脸谱。' },
    { who: '家长', text: '合影可以，但只发到班级相册。' },
    { who: '剧团', text: '我们上宣传海报，会裁走遮挡。' },
    { who: '摄影员', text: '眼片和嘴形能拆。先辨角色，还是先辨本人——材料只有一份。' },
  ],
  editable: [
    { key: 'title', label: '标题', value: '纸偶片场的合影授权' },
    { key: 'location', label: '地点', value: '纸偶片场 · 后台合影区' },
    { key: 'consentScope', label: '家长同意范围', value: '仅班级相册' },
    { key: 'requestScope', label: '剧团索取范围', value: '宣传海报（裁切版）' },
    { key: 'print', label: '唯一印件', value: '接触印样 1 张' },
    { key: 'mask', label: '可拆面具', value: '眼片 + 嘴形（一张脸谱）' },
    { key: 'deadline', label: '发布期限', value: '30 天' },
    { key: 'visibility', label: '可见人群', value: '班级相册' },
    { key: 'lod', label: '可辨认程度', value: '需可辨认面孔' },
  ],
  printSizes: {
    A: { id: 'A', label: 'A5', widthMm: 148, heightMm: 210 },
    B: { id: 'B', label: 'A3', widthMm: 297, heightMm: 420 },
  },
};

export const LIMIT_OPTIONS = {
  deadline: [7, 30, 90, 180],
  visibility: ['class_album', 'troupe_promo'],
};

export const MATERIAL_BY_ID = MATERIALS;

export function materialLabel(id) {
  return MATERIALS[id]?.label ?? id;
}

export function deepClone(v) {
  return JSON.parse(JSON.stringify(v));
}

export function createSession(preset = {}) {
  const base = {
    version: VERSION,
    scene: deepClone(OPENING),
    consent: {
      grantedBy: 'parent',
      // 家长授权的固定范围；可见人群可改，但授权范围不因改而变宽
      scope: 'class_album',
      publishDeadlineDays: CONSENT_WINDOW_DAYS,
      // 当前拟定的可见人群
      visibility: 'class_album',
      consenter: 'guestA',
      supplemental: null, // 补证：{ scope, days } 或 null
    },
    request: {
      requestedBy: 'troupe',
      // 剧团要投放的可见人群，跟随 consent.visibility
      intent: 'troupe_promo',
      deliverable: 'cropped',
    },
    mask: {
      guestA: { ...GUESTS.guestA.materials },
      guestB: { ...GUESTS.guestB.materials },
      pool: { mouth: ['mouth_open', 'mouth_smile'], eyes: ['eyes_crescent', 'eyes_dot'] },
    },
    identification: {
      // 唯一一张接触印样只能揭一次遮挡：先辨角色会消耗辨本人的材料
      chosen: null, // 'role' | 'person' | null
      resolved: null,
      persons: false,
      consumedMaterial: null,
      witnessNote: null,
    },
    prints: {
      A: emptyPrint('A'),
      B: emptyPrint('B'),
      deliveredSize: null,
      deliveredCut: null,
    },
    signatures: {
      parent: { signed: false, on: null, vouchesFor: 'guestA' },
      troupe: { signed: false, on: null, vouchesFor: 'troupe' },
    },
    handoff: { done: false, delayedDays: 0, late: false },
    audit: {
      materialLog: [],
      decisions: [],
      settled: false,
      outcome: null,
    },
  };
  return mergeDeep(base, preset);
}

function emptyPrint(size) {
  return {
    assembled: false,
    size: size === 'A' ? 'A5' : 'A3',
    widthMm: size === 'A' ? 148 : 297,
    heightMm: size === 'A' ? 210 : 420,
    cut: null, // 'full' | 'single' | 'both_faces'
    keep: null, // 'guestA' | 'guestB'（仅 single）
    verifiableFaces: 0,
  };
}

function mergeDeep(base, patch) {
  if (Array.isArray(patch)) return deepClone(patch);
  if (patch && typeof patch === 'object') {
    const out = Array.isArray(base) ? deepClone(base) : { ...base };
    for (const [k, v] of Object.entries(patch)) {
      out[k] = k in out && out[k] && typeof out[k] === 'object' && !Array.isArray(v)
        ? mergeDeep(out[k], v)
        : deepClone(v);
    }
    return out;
  }
  return patch === undefined ? base : deepClone(patch);
}

// 试玩入口：眼口替换只改面具，不消耗正式辨识材料
export function replaceMaskPart(session, guestId, kind, materialId) {
  if (!GUESTS[guestId]) return { ok: false, error: '没有这位来宾' };
  if (!['mouth', 'eyes'].includes(kind)) return { ok: false, error: '只能替换嘴形或眼片' };
  if (!session.mask.pool[kind].includes(materialId)) {
    return { ok: false, error: `材料「${materialId}」不在${kind === 'mouth' ? '嘴形' : '眼片'}备选里` };
  }
  const next = deepClone(session);
  next.mask[guestId][kind] = materialId;
  next.audit.materialLog.push({
    at: 'trial',
    guest: guestId,
    kind,
    material: materialId,
    note: '试玩替换（不计入正式辨识）',
  });
  return { ok: true, session: next };
}

// 先辨角色 / 先辨本人：唯一材料只能选一次
export function identify(session, choice) {
  if (session.identification.chosen) {
    return { ok: false, error: '接触印样上的遮挡已经揭过，材料用掉了，不能重复辨认。' };
  }
  if (!['role', 'person'].includes(choice)) return { ok: false, error: '只能先辨角色或先辨本人' };
  const next = deepClone(session);
  next.identification.chosen = choice;
  if (choice === 'role') {
    // 先辨角色：把两位来宾对到同一出戏的角色，用掉眼片；本人线因此缺料
    next.identification.resolved = '两位来宾 = 同一角色「笑面客」';
    next.identification.persons = false;
    next.identification.consumedMaterial = 'eyes_crescent';
    next.identification.witnessNote =
      '眼片被拿去比对角色了。辨本人还差一份材料：同款眼片已随角色档案归档。';
    next.audit.materialLog.push({
      at: 'identify',
      choice: 'role',
      consumed: 'eyes_crescent',
      note: '同一张脸谱的两位来宾被辨成同一角色',
    });
    next.audit.decisions.push({ at: 'identify', choice, resolved: next.identification.resolved });
  } else {
    // 先辨本人：以嘴形口型差异认出两位不同本人，用掉嘴形；角色线因此缺料
    next.identification.resolved = '来宾甲 / 来宾乙（两位不同本人）';
    next.identification.persons = true;
    next.identification.consumedMaterial = 'mouth_smile';
    next.identification.witnessNote =
      '嘴形用在了辨本人上。角色线还差一份材料：同款嘴形已经随本人比对用掉。';
    next.audit.materialLog.push({
      at: 'identify',
      choice: 'person',
      consumed: 'mouth_smile',
      note: '两位来宾被辨为不同本人',
    });
    next.audit.decisions.push({ at: 'identify', choice, resolved: next.identification.resolved });
  }
  return { ok: true, session: next };
}

// 允许更改发布期限与可见人群
export function setLimits(session, { deadlineDays, visibility } = {}) {
  const next = deepClone(session);
  if (deadlineDays != null) {
    if (!LIMIT_OPTIONS.deadline.includes(Number(deadlineDays))) {
      return { ok: false, error: `发布期限只能选 ${LIMIT_OPTIONS.deadline.join(' / ')} 天` };
    }
    next.consent.publishDeadlineDays = Number(deadlineDays);
  }
  if (visibility != null) {
    if (!LIMIT_OPTIONS.visibility.includes(visibility)) {
      return { ok: false, error: '可见人群不在可选范围' };
    }
    next.consent.visibility = visibility;
    next.request.intent = visibility;
  }
  next.audit.decisions.push({
    at: 'limits',
    deadlineDays: next.consent.publishDeadlineDays,
    visibility: next.consent.visibility,
  });
  return { ok: true, session: next };
}

// 补证：家长书面把范围补到剧团要的可见人群
export function addSupplementalConsent(session) {
  const next = deepClone(session);
  next.consent.supplemental = {
    scope: next.consent.visibility,
    days: next.consent.publishDeadlineDays,
    renewsWindow: next.handoff.late || next.consent.publishDeadlineDays > CONSENT_WINDOW_DAYS,
    on: 'paper',
  };
  next.audit.decisions.push({ at: 'supplement', scope: next.consent.visibility });
  return { ok: true, session: next };
}

// 摄影员拼印件：两种尺寸都要实际拼
export function assemblePrint(session, size, cut, keep = null) {
  if (!['A', 'B'].includes(size)) return { ok: false, error: '尺寸只能选 A5(A) 或 A3(B)' };
  if (!['full', 'single', 'both_faces'].includes(cut)) {
    return { ok: false, error: '裁切方式只能是 full / single / both_faces' };
  }
  if (cut === 'single' && !['guestA', 'guestB'].includes(keep)) {
    return { ok: false, error: '裁切版必须指明保留哪一位的可辨面孔' };
  }
  if (cut !== 'single' && keep) {
    return { ok: false, error: '只有裁切版才指定保留面孔' };
  }
  const next = deepClone(session);
  const faces = cut === 'single' ? 1 : 2;
  next.prints[size] = {
    ...emptyPrint(size),
    assembled: true,
    cut,
    keep: cut === 'single' ? keep : null,
    verifiableFaces: faces,
  };
  next.audit.materialLog.push({
    at: 'assemble',
    size,
    cut,
    keep,
    note: `拼出 ${size === 'A' ? 'A5' : 'A3'} 印件（${cut}${keep ? `，保留 ${GUESTS[keep].label}` : ''}）`,
  });
  return { ok: true, session: next };
}

export function markDelivery(session, { size, cut }) {
  const next = deepClone(session);
  if (!['A', 'B'].includes(size)) return { ok: false, error: '交付尺寸无效' };
  const p = next.prints[size];
  if (!p.assembled) return { ok: false, error: '该尺寸还没拼出来' };
  if (p.cut !== cut) return { ok: false, error: '交付裁切方式与已拼印件不一致' };
  next.prints.deliveredSize = size;
  next.prints.deliveredCut = p.cut;
  return { ok: true, session: next };
}

export function signSlip(session, who) {
  if (!['parent', 'troupe'].includes(who)) return { ok: false, error: '签条只有家长 / 剧团' };
  const next = deepClone(session);
  next.signatures[who] = {
    ...next.signatures[who],
    signed: true,
    on: 'paper',
  };
  next.audit.decisions.push({ at: 'sign', who });
  return { ok: true, session: next };
}

// 故意延迟交接：等待接手的人迟到，再走完全程
export function delayHandoff(session, days = 45) {
  const next = deepClone(session);
  next.handoff.delayedDays = Number(days);
  next.handoff.late = next.handoff.delayedDays > CONSENT_WINDOW_DAYS;
  next.audit.decisions.push({ at: 'delay', days: next.handoff.delayedDays, late: next.handoff.late });
  return { ok: true, session: next };
}

export function completeHandoff(session) {
  const next = deepClone(session);
  next.handoff.done = true;
  next.audit.decisions.push({ at: 'handoff', late: next.handoff.late });
  return { ok: true, session: next };
}

// 印件本身是否裁切（用于判断走全幅还是裁切版出口）
function evNeedsCrop(session) {
  return session.prints.A.cut !== 'full' || session.prints.B.cut !== 'full';
}

// 发布合规判定：唯一结算口径
// 出口只有两个：可见人群落在家长范围内→全幅；否则→可核查的裁切版或补证。
export function evaluate(session) {
  const ps = session.consent.visibility;
  const parentLabel = AUDIENCES[session.consent.scope]?.label ?? session.consent.scope;
  const pubLabel = AUDIENCES[ps]?.label ?? ps;

  const external = AUDIENCES[ps]?.external ?? true;
  const audienceWithinConsent =
    !external || session.consent.supplemental?.scope === ps;
  const renews = session.consent.supplemental?.renewsWindow === true;
  const deadlineWithinConsent =
    session.consent.publishDeadlineDays <= CONSENT_WINDOW_DAYS &&
    (!session.handoff.late || renews);
  const personsResolved = session.identification.persons;
  const bothPrints = session.prints.A.assembled && session.prints.B.assembled;
  const slips = session.signatures.parent.signed && session.signatures.troupe.signed;

  const faceCheck = verifyFaces(session, {
    external,
    personsResolved,
    slips,
    withinConsent: audienceWithinConsent,
  });

  const blockers = [];
  if (!bothPrints) blockers.push('摄影员还没把 A5 与 A3 两种尺寸都拼出来。');
  if (!session.identification.chosen) {
    blockers.push('还没揭遮挡：先辨角色还是先辨本人，材料只有一份。');
  }
  if (!slips) {
    if (!session.signatures.parent.signed) blockers.push('缺家长的纸质签条。');
    if (!session.signatures.troupe.signed) blockers.push('缺剧团的纸质签条。');
  }
  if (session.consent.publishDeadlineDays > CONSENT_WINDOW_DAYS) {
    blockers.push(
      `发布期限 ${session.consent.publishDeadlineDays} 天超过家长同意窗口 ${CONSENT_WINDOW_DAYS} 天，需补证。`
    );
  }
  if (session.handoff.late && !renews) {
    blockers.push('交接拖过了家长同意窗口，原签条失效，需补证。');
  }
  if (external && !audienceWithinConsent) {
    blockers.push(
      `可见人群是「${pubLabel}」，超出家长同意的「${parentLabel}」，需补证或交出可核查的裁切版。`
    );
  }
  if (!personsResolved) {
    blockers.push('先辨了角色：材料已消耗，可辨面孔对不到能签条的本人，需补证。');
  }
  faceCheck.reasons.forEach((r) => blockers.push(r));

  // 补证一旦覆盖「可见人群 + 期限」，就只解除范围与时效的阻碍；
  // 交付依然按印件裁切核查，因此不能回退成「全幅」。
  let advice;
  const scopeCleared =
    audienceWithinConsent && deadlineWithinConsent && slips && faceCheck.faceOk;
  const readyForCropped =
    external && deadlineWithinConsent && personsResolved && slips && faceCheck.faceOk;
  if (scopeCleared && evNeedsCrop(session)) {
    advice = 'compliant_cropped';
  } else if (scopeCleared && !evNeedsCrop(session)) {
    advice = 'compliant_full';
  } else if (readyForCropped) {
    advice = 'compliant_cropped';
  } else {
    advice = 'supplement_proof';
  }

  return {
    parentScope: session.consent.scope,
    parentLabel,
    publishVisibility: ps,
    publishLabel: pubLabel,
    external,
    audienceWithinConsent,
    deadlineWithinConsent,
    personsResolved,
    bothPrints,
    slips,
    faceCheck,
    advice,
    blockers,
    consenter: session.consent.consenter,
  };
}

// 结账前核查最后印出的可辨面孔
export function verifyFaces(session, ctx = {}) {
  const reasons = [];
  if (!session.prints.A.assembled || !session.prints.B.assembled) {
    return { ok: false, faceOk: false, faces: 0, reasons: [] };
  }
  const A = session.prints.A;
  const B = session.prints.B;
  const sizes = [A, B];
  const full = sizes.every((p) => p.cut === 'full');
  const single = sizes.every((p) => p.cut === 'single');
  if (!full && !single) {
    reasons.push('A5 与 A3 的裁切方式不一致，不能作为同一版印件核查。');
  }
  if (full && (A.verifiableFaces < 2 || B.verifiableFaces < 2)) {
    reasons.push('全幅印件应保留两张可辨面孔，当前不足。');
  }
  if (single) {
    const keeps = new Set(sizes.map((p) => p.keep));
    if (keeps.size !== 1) {
      reasons.push('两种尺寸保留的可辨面孔不是同一位，印件口径不一致。');
    }
    const keep = A.keep;
    if (ctx.external && keep !== session.consent.consenter) {
      reasons.push(
        `裁切版保留的是「${GUESTS[keep]?.label ?? keep}」的可辨面孔，但家长签条只为「${GUESTS[session.consent.consenter]?.label}」出具。`
      );
    }
    if (!ctx.personsResolved) {
      reasons.push('先辨角色后，无法证明裁切版留下的面孔就是签条上的本人。');
    }
    if (!ctx.slips) reasons.push('缺签条，无法核对这张可辨面孔归谁。');
  }
  const faceOk = reasons.length === 0;
  return {
    ok: faceOk,
    faceOk,
    faces: Math.min(A.verifiableFaces, B.verifiableFaces),
    facesA: A.verifiableFaces,
    facesB: B.verifiableFaces,
    cut: full ? 'full' : single ? 'single' : 'mixed',
    keep: single ? A.keep : null,
    reasons,
  };
}

// 结算
export function settle(session, { deliveredSize, deliveredCut } = {}) {
  const ev = evaluate(session);
  if (!session.prints.A.assembled || !session.prints.B.assembled) {
    return { ok: false, outcome: 'blocked', reason: '两种尺寸的印件尚未齐备。', blockers: ev.blockers };
  }
  if (!session.identification.chosen) {
    return { ok: false, outcome: 'blocked', reason: '尚未先辨角色或先辨本人。', blockers: ev.blockers };
  }
  if (!session.signatures.parent.signed || !session.signatures.troupe.signed) {
    return { ok: false, outcome: 'blocked', reason: '纸质签条不齐。', blockers: ev.blockers };
  }

  const size = deliveredSize ?? session.prints.deliveredSize;
  if (!size || session.prints[size]?.assembled !== true) {
    return {
      ok: false,
      outcome: 'blocked',
      reason: '还没指定交付哪一张印件。',
      blockers: ev.blockers,
    };
  }
  const p = session.prints[size];
  const cut = deliveredCut ?? p.cut;
  if (cut !== p.cut) {
    return { ok: false, outcome: 'blocked', reason: '交付裁切方式与印件不符。', blockers: ev.blockers };
  }

  const next = deepClone(session);
  let outcome;
  if (ev.advice === 'compliant_full' && ev.faceCheck.faceOk) {
    outcome = cut === 'single' ? 'compliant_cropped' : 'compliant_full';
  } else if (ev.advice === 'compliant_cropped' && cut === 'single' && ev.faceCheck.faceOk) {
    outcome = 'compliant_cropped';
  } else if (ev.advice === 'supplement_proof') {
    outcome = 'supplement_proof';
  } else {
    outcome = 'violation';
  }
  next.audit.settled = true;
  next.audit.outcome = outcome;
  next.prints.deliveredSize = size;
  next.prints.deliveredCut = cut;
  next.handoff.done = true;
  next.audit.decisions.push({ at: 'settle', outcome, size, cut });
  return { ok: true, outcome, session: next, evaluation: ev };
}

export function outcomeLabel(o) {
  return {
    compliant_full:
      '合规：可见人群收回到「班级相册」，交付全幅印件，两张可辨面孔与签条可核。',
    compliant_cropped:
      '合规：交出裁切版，只保留签条本人的可辨面孔，可见人群为「剧团宣传海报」。',
    supplement_proof:
      '系统判定：先补证再交付（补家长范围，或补可核查的本人材料）。',
    violation: '不合规：超出家长同意范围，且印件上没有可核查的面孔。',
    blocked: '未结算：条件未齐。',
  }[o] ?? o;
}
