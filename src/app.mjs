import {
  createSession, identify, setLimits, addSupplementalConsent, assemblePrint,
  signSlip, settle, evaluate, delayHandoff, completeHandoff, replaceMaskPart,
  GUESTS, MATERIALS, AUDIENCES, LIMIT_OPTIONS, OPENING, outcomeLabel, materialLabel,
  CONSENT_WINDOW_DAYS,
} from './core.mjs';

const STORAGE_KEY = 'paper-puppet-library-v1';

const state = {
  session: createSession(),
  variant: null, // null = 原版；否则为保存的样本 id
  trial: false, // 试玩模式开关
  step: 0,
  library: loadLibrary(),
  savedOpening: false,
  hasEditedOpening: false,
  editorLoaded: false,
  settleResult: null,
};

const STEPS = [
  { id: 'identify', label: '辨认', sub: '唯一材料' },
  { id: 'limits', label: '期限与人群', sub: '改限' },
  { id: 'prints', label: '拼件', sub: 'A5 / A3' },
  { id: 'sign', label: '签条', sub: '纸质' },
  { id: 'settle', label: '结算', sub: '核查发布' },
];

// ---------- 小工具 ----------
const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...children) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (v === false || v == null) continue;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return n;
};
const uid = () => Math.random().toString(36).slice(2, 8);

function toast(msg, kind = '') {
  const stack = $('toastStack');
  while (stack.children.length >= 2) stack.firstElementChild.remove();
  const t = el('div', { class: `toast ${kind}` }, msg);
  stack.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 250);
  }, 2200);
}

function commit(next) {
  if (!next) return;
  state.session = next;
  render();
}

function apply(result, okMsg, errPrefix = '') {
  if (!result.ok) {
    toast(`${errPrefix}${result.error}`, 'bad');
    return false;
  }
  return result;
}

// ---------- 纸偶渲染 ----------
function puppet({ variant, guestId, size = 'a', showMarks = true }) {
  const s = state.session;
  const m = s.mask[guestId];
  const isA = guestId === 'guestA';
  const cls = [
    'puppet',
    `puppet-${size}`,
    isA ? 'low' : 'high',
  ].join(' ');
  const head = el('div', { class: 'head' },
    el('div', { class: 'faceplate' },
      el('div', { class: 'eye-slot left' }, eyePart(m.eyes)),
      el('div', { class: 'eye-slot right' }, eyePart(m.eyes)),
      el('div', { class: 'face-blush' }),
      el('div', { class: 'mouth-slot' }, mouthPart(m.mouth)),
    ),
  );
  const body = el('div', { class: 'body' });
  const arms = [
    el('div', { class: 'limb arm left' }),
    el('div', { class: 'limb arm right' }),
  ];
  const legs = [
    el('div', { class: 'limb leg left' }),
    el('div', { class: 'limb leg right' }),
  ];
  const extras = [];
  if (showMarks) {
    extras.push(el('span', { class: 'marker stand' }, isA ? '矮 · 圆肩' : '高 · 腕带'));
  }
  if (!isA) extras.push(el('span', { class: 'wristband' }));
  extras.push(el('div', { class: 'shoes' }, el('i'), el('i', { class: isA ? '' : 'worn' })));
  return el('div', { class: cls, 'data-guest': guestId },
    legs, arms, body, head, ...extras,
  );
}

function eyePart(mat) {
  return el('div', { class: `eye-part ${mat === 'eyes_dot' ? 'dot' : 'crescent'}` });
}
function mouthPart(mat) {
  return el('div', { class: `mouth-part ${mat === 'mouth_open' ? 'open' : 'smile'}` });
}

function renderStage() {
  const led = $('stageLed');
  if (led) led.textContent = '接触印样：1 张 · 材料：眼片 1 副 / 嘴形 1 份';
  const area = $('stageArea');
  area.replaceChildren();
  const scene = el('div', { class: 'stage-scene' });
  scene.append(
    el('div', { class: 'stage-curtain left' }),
    el('div', { class: 'stage-curtain right' }),
    el('div', { class: 'stage-lamp', style: 'left:16%;top:6%' }),
    el('div', { class: 'stage-lamp', style: 'right:20%;top:10%;width:60px;height:60px' }),
    el('div', { class: 'stage-floor' }),
  );
  const actorA = el('div', { class: 'stage-actor actor-a' }, puppet({ variant: 'a', guestId: 'guestA', size: 'a' }));
  const actorB = el('div', { class: 'stage-actor actor-b' }, puppet({ variant: 'b', guestId: 'guestB', size: 'b' }));
  const photo = el('div', { class: 'actor-photo' },
    el('div', { class: 'photographer' },
      el('div', { class: 'body' }),
      el('div', { class: 'head' }, el('div', { class: 'faceplate' })),
      el('div', { class: 'limb arm left' }),
      el('div', { class: 'limb arm right' }),
      el('div', { class: 'camera' }),
    ),
    el('span', { class: 'photo-label' }, '接触印样 1 张'),
  );
  scene.append(actorA, actorB, photo);
  area.append(scene);
}

// 接触印样：唯一一张，遮挡未揭
function renderContact() {
  const s = state.session;
  const print = $('contactPrint');
  print.replaceChildren();
  const cp = el('div', {
    class: `contact-print ${s.identification.chosen === 'role' ? 'grown' : ''}`,
    'data-testid': 'contact-print',
  });
  const img = el('div', { class: 'cp-img' });
  const faces = el('div', { class: 'cp-faces' });
  for (const g of ['guestA', 'guestB']) {
    const f = el('div', { class: `cp-face ${g === 'guestA' ? 'a' : 'b'}` },
      el('span', { class: 'mask-eye l' }),
      el('span', { class: 'mask-eye r' }),
      el('span', { class: 'mask-mouth' }),
    );
    if (s.identification.chosen === 'person') f.classList.add('revealed');
    faces.append(f);
  }
  img.append(faces, el('div', { class: 'cp-shade' }));
  const veil = el('div', { class: `cp-veil ${s.identification.chosen ? (s.identification.chosen === 'role' ? 'role' : 'lifted') : ''}` },
    s.identification.chosen
      ? (s.identification.chosen === 'role' ? '已辨角色：同一角色，脸仍同款' : '已辨本人：两张脸分开了')
      : '遮挡未揭\n只能揭一次',
  );
  cp.append(img, veil, el('span', { class: 'cp-tag' }, '唯一接触印样 · 未裁'));
  print.append(cp);

  const tag = $('contactTag');
  const foot = $('contactFoot');
  if (!s.identification.chosen) {
    tag.textContent = '遮挡未揭';
    tag.className = 'tag';
    foot.textContent = '先辨角色，会消耗辨本人所需的材料。';
  } else if (s.identification.chosen === 'role') {
    tag.textContent = '已辨角色 · 本人不可证';
    tag.className = 'tag';
    foot.textContent = s.identification.witnessNote;
  } else {
    tag.textContent = '已辨本人 · 两位不同';
    tag.className = 'tag on';
    foot.textContent = '裁切版要留签条本人的可辨面孔。';
  }
}

function renderMaskTray() {
  const tray = $('maskTray');
  tray.replaceChildren();
  for (const kind of ['mouth', 'eyes']) {
    const pool = state.session.mask.pool[kind];
    for (const id of pool) {
      const m = MATERIALS[id];
      const active = state.session.mask.guestA[kind] === id || state.session.mask.guestB[kind] === id;
      const btn = el('button', {
        class: `choice ${active ? 'chosen' : ''}`,
        type: 'button',
        'data-material': id,
        'data-kind': kind,
        onclick: () => {
          if (!state.trial) {
            toast('先打开「眼口试玩」，替换只用于试看。', 'bad');
            return;
          }
          for (const g of ['guestA', 'guestB']) {
            const r = replaceMaskPart(state.session, g, kind, id);
            if (r.ok) commit(r.session);
          }
          toast(`试玩：换成「${m.label}」（不计数）。`, 'good');
        },
      },
      el('strong', {}, m.label),
      el('span', {}, kind === 'mouth' ? '嘴形' : '眼片'));
      tray.append(btn);
    }
  }
}

// ---------- 步骤内容 ----------
function renderStepper() {
  const nav = $('stepNav');
  nav.replaceChildren();
  STEPS.forEach((st, i) => {
    const done = isStepDone(st.id);
    nav.append(el('li', {},
      el('button', {
        class: `step-btn ${i === state.step ? 'active' : ''} ${done ? 'done' : ''}`,
        type: 'button',
        'data-step': st.id,
        onclick: () => { state.step = i; render(); },
      },
      el('span', {}, `${done ? '✓' : i + 1}. ${st.label}`),
      el('small', {}, st.sub)),
    ));
  });
}

function isStepDone(id) {
  const s = state.session;
  switch (id) {
    case 'identify': return !!s.identification.chosen;
    case 'limits': return s.audit.decisions.some((d) => d.at === 'limits') || true;
    case 'prints': return s.prints.A.assembled && s.prints.B.assembled;
    case 'sign': return s.signatures.parent.signed && s.signatures.troupe.signed;
    case 'settle': return s.audit.settled;
    default: return false;
  }
}

function renderStepContent() {
  const host = $('stepContent');
  host.replaceChildren();
  const s = state.session;
  const stepId = STEPS[state.step].id;
  const pane = el('div', { class: 'step-pane' });

  if (stepId === 'identify') {
    const noteEl = s.identification.chosen
      ? el('div', { class: 'notice warn', 'data-testid': 'identify-note' },
          el('strong', {}, s.identification.resolved), el('br'),
          s.identification.witnessNote)
      : null;
    pane.append(
      el('h3', {}, '只剩一张能揭遮挡的接触印样'),
      el('p', { class: 'lead' }, '两位来宾戴同一张脸谱。眼片与嘴形都能拆，但同一份材料只能服务于一次辨认：先辨角色，辨本人就缺料；先辨本人，角色线就断。'),
      el('div', { class: 'choice-row' },
        choiceCard({
          title: '先辨角色',
          sub: '把两张脸对到同一出戏的「笑面客」。会消耗眼片；之后辨本人缺一份材料。',
          chosen: s.identification.chosen === 'role',
          done: !!s.identification.chosen,
          marker: '依据：眼片比对角色',
          testid: 'identify-role',
          onclick: () => {
            const r = identify(state.session, 'role');
            if (apply(r, '', '无法辨认：')) { commit(r.session); toast('已先辨角色：同一角色，本人不可证。', 'bad'); }
          },
        }),
        choiceCard({
          title: '先辨本人',
          sub: '以嘴形口型差认出两位不同本人。会消耗嘴形；之后角色线缺一份材料。',
          chosen: s.identification.chosen === 'person',
          done: !!s.identification.chosen,
          marker: '依据：嘴形比对本人',
          testid: 'identify-person',
          onclick: () => {
            const r = identify(state.session, 'person');
            if (apply(r, '', '无法辨认：')) { commit(r.session); toast('已先辨本人：两位不同本人。', 'good'); }
          },
        }),
      ),
    );
    if (noteEl) pane.append(noteEl);
  }

  if (stepId === 'limits') {
    const ev = evaluate(s);
    const deadline = el('select', {
      'data-testid': 'deadline-select',
      onchange: (e) => {
        const r = setLimits(state.session, { deadlineDays: Number(e.target.value) });
        if (apply(r, '期限无效：')) commit(r.session);
      },
    }, LIMIT_OPTIONS.deadline.map((d) => el('option', { value: d, selected: s.consent.publishDeadlineDays === d ? true : null }, `${d} 天${d > CONSENT_WINDOW_DAYS ? '（超出家长窗口）' : ''}`)));
    const vis = el('select', {
      'data-testid': 'visibility-select',
      onchange: (e) => {
        const r = setLimits(state.session, { visibility: e.target.value });
        if (apply(r, '可见人群无效：')) commit(r.session);
      },
    }, LIMIT_OPTIONS.visibility.map((v) => el('option', { value: v, selected: s.consent.visibility === v ? true : null }, AUDIENCES[v].label)));
    pane.append(
      el('h3', {}, '可以改发布期限与可见人群'),
      el('p', { class: 'lead' }, '遇到错误授权时，改这两项；但改期限与可见人群都不等于把家长的授权范围改宽。系统据此决定：补证，还是交出裁切版。'),
      el('div', { class: 'field-grid' },
        el('div', { class: 'field' }, el('label', {}, '发布期限'), deadline),
        el('div', { class: 'field' }, el('label', {}, '可见人群'), vis),
      ),
      el('div', { class: 'summary' },
        kv('家长同意范围', AUDIENCES[s.consent.scope].label),
        kv('当前可见人群', AUDIENCES[s.consent.visibility].label),
        kv('家长窗口', `${CONSENT_WINDOW_DAYS} 天`),
        kv('补证记录', s.consent.supplemental ? `已补至「${AUDIENCES[s.consent.supplemental.scope].label}」` : '无'),
      ),
      s.consent.visibility === 'troupe_promo' && !s.consent.supplemental
        ? el('div', { class: 'notice bad', 'data-testid': 'scope-warn' },
            '剧团会公开展示、进印刷投放，超出家长同意的「班级相册」。可选：补家长书面范围，或让摄影员拼出只留签条本人在内的裁切版。',
            el('div', { style: 'margin-top:8px' },
              el('button', {
                class: 'btn small', 'data-testid': 'supplement-btn', type: 'button',
                onclick: () => {
                  const r = addSupplementalConsent(state.session);
                  if (apply(r, '无法补证：')) { commit(r.session); toast('已补家长书面范围。', 'good'); }
                },
              }, '补家长书面范围'),
            ),
          )
        : el('div', { class: `notice ${ev.audienceWithinConsent ? 'good' : 'warn'}`, 'data-testid': 'scope-note' },
            ev.audienceWithinConsent ? '可见人群落在家长授权内。' : '可见人群仍超出家长授权，需补证或裁切版。'),
      el('div', { class: 'field-grid', style: 'margin-top:10px' },
        el('div', { class: 'field' },
          el('label', {}, '交接拖延（故意晚交接）'),
          el('button', {
            class: 'btn small', 'data-testid': 'delay-btn', type: 'button',
            onclick: () => {
              const r = delayHandoff(state.session, 45);
              if (apply(r, '无法延迟：')) { commit(r.session); toast('已故意延迟 45 天交接。', 'bad'); }
            },
          }, `延迟交接 45 天${s.handoff.late ? '（已逾期）' : ''}`),
        ),
        el('div', { class: 'field' },
          el('label', {}, '交接状态'),
          el('div', { class: 'notice', 'data-testid': 'handoff-state' },
            s.handoff.late
              ? `已拖延 ${s.handoff.delayedDays} 天，超过 ${CONSENT_WINDOW_DAYS} 天窗口。`
              : s.handoff.done ? '已交接。' : '未交接。'),
        ),
      ),
    );
  }

  if (stepId === 'prints') {
    pane.append(
      el('h3', {}, '摄影员实际拼出两种尺寸的印件'),
      el('p', { class: 'lead' }, 'A5 与 A3 都要拼。可以拼全幅，也可以拼裁切版；裁切版必须指明保留哪一位的可辨面孔。最后以实际印出的可辨面孔核查。'),
      el('div', { class: 'prints-grid' }, printSlot('A'), printSlot('B')),
      el('div', { class: 'notice',
        }, el('strong', {}, '当前口径：'),
        (() => {
          const vf = evaluate(s).faceCheck;
          if (!s.prints.A.assembled || !s.prints.B.assembled) return '尚未拼齐两张，无法核对。';
          return `${vf.cut === 'full' ? '全幅' : vf.cut === 'single' ? `裁切（保留 ${GUESTS[vf.keep]?.label ?? vf.keep}）` : '两种尺寸口径不一'}；可核查面孔 ${vf.faces} 张。`;
        })(),
      ),
    );
  }

  if (stepId === 'sign') {
    pane.append(
      el('h3', {}, '由当事人的纸质签条核查'),
      el('p', { class: 'lead' }, '家长只为来宾甲出具签条；剧团签投放。两张签条都要在纸面上签过，才允许结算。'),
      el('div', { class: 'slip-row' },
        slipCard('parent', '家长 · 来宾甲的母亲', '同意范围仅「班级相册」，窗口 30 天。'),
        slipCard('troupe', '剧团 · 授权代表', '拟投放「剧团宣传海报」，请求裁切版。'),
      ),
      el('div', { class: 'notice' },
        el('strong', {}, '签条归谁：'),
        '家长签条对应来宾甲的可辨面孔。裁切版若保留来宾乙的脸，核查不通过。'),
    );
  }

  if (stepId === 'settle') {
    const ev = evaluate(s);
    const result = state.settleResult;
    pane.append(
      el('h3', {}, '结算与发布核查'),
      el('p', { class: 'lead' }, '交付哪一张、什么裁切，都必须与已拼印件一致；最后印出的可辨面孔与纸质签条对得上，才算合规。'),
      el('div', { class: 'field-grid' },
        el('div', { class: 'field' }, el('label', {}, '交付尺寸'),
          el('select', { 'data-testid': 'deliver-size', onchange: (e) => { state.deliverSize = e.target.value; render(); } },
            el('option', { value: '' }, '请选择'),
            el('option', { value: 'A', selected: state.deliverSize === 'A' ? true : null }, 'A5（A）'),
            el('option', { value: 'B', selected: state.deliverSize === 'B' ? true : null }, 'A3（B）'),
          )),
        el('div', { class: 'field' }, el('label', {}, '交付裁切'),
          el('div', { class: 'notice', style: 'font-size:11.5px', 'data-testid': 'deliver-cut-label' },
            s.prints[state.deliverSize || 'A']?.assembled
              ? printCutLabel(s.prints[state.deliverSize || 'A'])
              : '先选已拼尺寸')),
      ),
      el('div', { class: 'field-grid' },
        el('div', { class: 'field' }, el('label', {}, '延迟交接（另存版可用）'),
          el('div', { class: 'notice', style: 'font-size:11.5px', 'data-testid': 'settle-handoff' },
            s.handoff.late ? `已拖延 ${s.handoff.delayedDays} 天 · 签条失效` : '按时交接')),
      ),
      el('div', { class: 'summary' },
        kv('系统判定', adviceLabel(ev.advice)),
        kv('可见人群', `${ev.publishLabel}（家长范围：${ev.parentLabel}）`),
        kv('已辨', s.identification.resolved ?? '尚未辨认'),
        kv('印件', s.prints.A.assembled && s.prints.B.assembled
          ? `${s.prints.A.size} / ${s.prints.B.size} 均拼` : '未拼齐'),
        kv('交接', s.handoff.late ? `拖延 ${s.handoff.delayedDays} 天` : '按时'),
      ),
      result ? renderSettlement(result) : null,
    );
  }

  host.append(pane);
  renderVerdict();
  renderFooter();
}

function choiceCard({ title, sub, chosen, done, marker, testid, onclick }) {
  return el('button', {
    class: `choice ${chosen ? 'chosen' : ''}`,
    type: 'button',
    disabled: done ? true : null,
    'data-testid': testid,
    onclick,
  },
  el('strong', {}, title),
  el('span', {}, sub),
  el('span', { class: 'tiny', style: 'display:block;margin-top:4px' }, marker));
}

function kv(k, v) {
  return el('div', { class: 'kv' }, el('span', {}, k), el('span', {}, v));
}

function printSlot(size) {
  const p = state.session.prints[size];
  const cut = p.assembled ? p.cut : (state.printDraft?.[size]?.cut ?? 'single');
  const keep = p.assembled ? p.keep : (state.printDraft?.[size]?.keep ?? 'guestA');
  const slot = el('div', { class: 'print-slot', 'data-testid': `print-slot-${size}` },
    el('div', { class: 'slot-head' },
      el('strong', {}, `${size === 'A' ? 'A5' : 'A3'} · ${size === 'A' ? '148 × 210 mm' : '297 × 420 mm'}`),
      el('span', { class: `tag ${p.assembled ? 'on' : ''}` }, p.assembled ? '已拼' : '未拼'),
    ),
    el('div', { class: 'print-stage' }, p.assembled ? sheet(size, p) : el('div', { class: 'slot-empty' }, '空白印台\n选裁切后拼')),
    el('div', { class: 'print-actions' },
      el('select', {
        class: 'mini-select', 'data-testid': `cut-${size}`,
        onchange: (e) => {
          state.printDraft = state.printDraft || {};
          state.printDraft[size] = { ...(state.printDraft[size] || {}), cut: e.target.value };
          render();
        },
      },
      el('option', { value: 'single', selected: cut === 'single' ? true : null }, '裁切·留一人'),
      el('option', { value: 'full', selected: cut === 'full' ? true : null }, '全幅·两张脸'),
      el('option', { value: 'both_faces', selected: cut === 'both_faces' ? true : null }, '裁切·露两张')),
      cut === 'single' ? el('select', {
        class: 'mini-select', 'data-testid': `keep-${size}`,
        onchange: (e) => {
          state.printDraft = state.printDraft || {};
          state.printDraft[size] = { ...(state.printDraft[size] || {}), keep: e.target.value };
          render();
        },
      },
      el('option', { value: 'guestA', selected: keep === 'guestA' ? true : null }, '留 来宾甲'),
      el('option', { value: 'guestB', selected: keep === 'guestB' ? true : null }, '留 来宾乙')) : null,
      el('button', {
        class: 'btn small', type: 'button', 'data-testid': `assemble-${size}`,
        onclick: () => {
          const r = assemblePrint(state.session, size, cut, cut === 'single' ? keep : null);
          if (apply(r, '无法拼件：')) { commit(r.session); toast(`已拼 ${size === 'A' ? 'A5' : 'A3'}。`, 'good'); }
        },
      }, '拼这张'),
    ),
  );
  return slot;
}

function sheet(size, p) {
  const w = size === 'A' ? 104 : 156;
  const h = size === 'A' ? 148 : 220;
  const wrap = el('div', { class: 'sheet', style: `width:${w}px;height:${h}px`, 'data-testid': `sheet-${size}` },
    el('span', { class: 'sheet-meta' }, `${p.size} · ${p.widthMm}×${p.heightMm}mm`),
  );
  if (p.cut === 'single') {
    const face = el('div', { class: `sface`, style: p.keep === 'guestA' ? 'left:14%;top:26%' : 'right:14%;top:26%' },
      el('i', { class: 'l' }), el('i', { class: 'r' }), el('u'));
    wrap.append(face);
    wrap.append(el('div', { class: 'sheet-crop', style: `left:${p.keep === 'guestA' ? '6%' : '52%'};top:20%;width:42%;height:48%` }));
    wrap.append(el('span', { class: 'sheet-stamp' }, '裁切 · 一 人'));
  } else if (p.cut === 'full') {
    wrap.append(
      el('div', { class: 'sface', style: 'left:8%;top:28%' }, el('i', { class: 'l' }), el('i', { class: 'r' }), el('u')),
      el('div', { class: 'sface', style: 'right:8%;top:28%' }, el('i', { class: 'l' }), el('i', { class: 'r' }), el('u')),
      el('span', { class: 'sheet-stamp' }, '全幅 · 两人'),
    );
  } else {
    wrap.append(
      el('div', { class: 'sface', style: 'left:8%;top:28%' }, el('i', { class: 'l' }), el('i', { class: 'r' }), el('u')),
      el('div', { class: 'sface', style: 'right:8%;top:28%' }, el('i', { class: 'l' }), el('i', { class: 'r' }), el('u')),
      el('span', { class: 'sheet-stamp', 'data-testid': 'unsafe-stamp' }, '裁切 · 露两张'),
    );
  }
  wrap.append(el('span', { class: 'sheet-tag' }, p.assembled ? '已印' : '试样'));
  return wrap;
}

function printCutLabel(p) {
  return p.cut === 'full' ? '全幅' : p.cut === 'single' ? `裁切 · 保留 ${GUESTS[p.keep]?.label}` : '裁切 · 露两张（不合规）';
}

function slipCard(who, title, note) {
  const sig = state.session.signatures[who];
  const card = el('div', { class: `slip ${sig.signed ? 'signed' : ''}`, 'data-testid': `slip-${who}` },
    el('h4', {}, title),
    el('p', {}, note),
    !sig.signed ? el('button', {
      class: 'btn small', type: 'button', 'data-testid': `sign-${who}`,
      onclick: () => {
        const r = signSlip(state.session, who);
        if (apply(r, '无法签署：')) { commit(r.session); toast('纸面签条已签。', 'good'); }
      },
    }, '在纸面签条上签名') : null,
    el('span', { class: 'stamp' }, sig.signed ? '已签 · 纸' : '未签'),
  );
  return card;
}

function renderSettlement(result) {
  const box = el('div', { class: `notice ${result.outcome?.startsWith('compliant') ? 'good' : 'bad'}`, 'data-testid': 'settlement-result' },
    el('strong', {}, outcomeLabel(result.outcome)),
  );
  if (result.outcome === 'supplement_proof' && result.evaluation) {
    box.append(el('div', { style: 'margin-top:6px' }, '需要补证的事项：'));
    const list = el('ul', { style: 'margin:4px 0 0;padding-left:18px;font-size:12px' });
    result.evaluation.blockers.slice(0, 6).forEach((b) => list.append(el('li', {}, b)));
    box.append(list);
    box.append(el('div', { style: 'margin-top:8px' },
      el('button', { class: 'btn small', type: 'button', 'data-testid': 'supplement-from-settle',
        onclick: () => { const r = addSupplementalConsent(state.session); if (apply(r,'无法补证：')) { commit(r.session); state.settleResult = null; toast('已补证，可重试结算。','good'); } },
      }, '补家长书面范围'),
    ));
  }
  return box;
}

function adviceLabel(a) {
  return {
    compliant_full: '合规全幅（可见人群在家长范围内）',
    compliant_cropped: '合规裁切版（只留签条本人可辨面孔）',
    supplement_proof: '需补证（暂不交付）',
  }[a] ?? a;
}

// 结算前的建议与阻碍
function renderVerdict() {
  const box = $('verdictBox');
  box.replaceChildren();
  const ev = evaluate(state.session);
  box.append(el('div', { class: `line ${ev.advice === 'supplement_proof' ? 'bad' : 'good'}` },
    el('strong', {}, '系统判定：'), adviceLabel(ev.advice)));
  if (ev.advice === 'supplement_proof' && ev.blockers.length) {
    box.append(el('div', { class: 'line bad', 'data-testid': 'verdict-blockers' },
      ev.blockers.slice(0, 2).join(' ')));
  } else {
    box.append(el('div', { class: 'line' }, '交付与印件一致即可结算。'));
  }
}

function renderFooter() {
  const s = state.session;
  const ready = s.prints.A.assembled && s.prints.B.assembled && s.identification.chosen
    && s.signatures.parent.signed && s.signatures.troupe.signed;
  $('settleBtn').disabled = !ready;
  $('settleHint').textContent = ready
    ? '已齐备：结算会按最后一版印件的可辨面孔核查。'
    : '需两种尺寸印件、签条与一次辨识。';
}

// ---------- 结算 ----------
function doSettle() {
  const size = state.deliverSize || (state.session.prints.A.assembled ? 'A' : '');
  if (!size) {
    toast('先选交付尺寸。', 'bad');
    return;
  }
  const p = state.session.prints[size];
  const r = settle(state.session, { deliveredSize: size, deliveredCut: p.cut });
  if (!r.ok) {
    toast(r.reason, 'bad');
    return;
  }
  state.session = r.session;
  state.settleResult = r;
  state.step = 4;
  render();
  renderMaterials();
  toast(
    r.outcome.startsWith('compliant') ? '结算完成：合规。' : outcomeLabel(r.outcome),
    r.outcome.startsWith('compliant') ? 'good' : 'bad',
  );
  if (r.outcome === 'compliant_cropped' || r.outcome === 'compliant_full') {
    // 舞台以最后一版印件显示
    renderStageDelivered(size);
  }
}

function renderStageDelivered(size) {
  const led = $('stageLed');
  led.textContent = `最后一版：${state.session.prints[size].size} 印件 · 交付${
    state.session.prints[size].cut === 'full' ? '全幅' : '裁切版'
  }`;
}

// ---------- 材料回看 ----------
function renderMaterials() {
  const list = $('materialsList');
  list.replaceChildren();
  const s = state.session;
  const items = [];

  const masks = [
    `来宾甲：${materialLabel(s.mask.guestA.mouth)} / ${materialLabel(s.mask.guestA.eyes)}`,
    `来宾乙：${materialLabel(s.mask.guestB.mouth)} / ${materialLabel(s.mask.guestB.eyes)}`,
  ];
  items.push(el('div', { class: 'material-item' }, el('strong', {}, '脸谱与可拆件'),
    el('small', {}, masks.join('；'))));

  if (s.identification.chosen) {
    items.push(el('div', { class: 'material-item' }, el('strong', {}, '辨识用掉的材料'),
      el('small', {}, `${materialLabel(s.identification.consumedMaterial)} · ${s.identification.resolved}`)));
  } else {
    items.push(el('div', { class: 'material-item' }, el('strong', {}, '辨识用掉的材料'),
      el('small', {}, '尚未使用。唯一材料还在。')));
  }

  items.push(el('div', { class: 'material-item' }, el('strong', {}, '唯一接触印样'),
    el('small', {}, '1 张，用于先辨角色 / 先辨本人之一。')));

  for (const size of ['A', 'B']) {
    const p = s.prints[size];
    if (p.assembled) {
      items.push(el('div', { class: 'material-item' }, el('strong', {}, `${p.size} 印件`),
        el('small', {}, `${p.widthMm}×${p.heightMm}mm · ${printCutLabel(p)} · 可辨面孔 ${p.verifiableFaces}`)));
    }
  }

  const trials = s.audit.materialLog.filter((e) => e.at === 'trial').length;
  items.push(el('div', { class: 'material-item' }, el('strong', {}, '试玩替换'),
    el('small', {}, trials ? `共 ${trials} 次（不计入正式辨识）` : '无')));

  if (s.audit.settled) {
    items.push(el('div', { class: 'material-item' }, el('strong', {}, '结算'),
      el('small', {}, `${outcomeLabel(s.audit.outcome)} · 交付 ${s.prints.deliveredSize ?? '—'}`)));
  }

  items.forEach((i) => list.append(i));

  const log = el('div', { class: 'material-item' }, el('strong', {}, '材料流水'));
  const ul = el('ul', { style: 'margin:4px 0 0;padding-left:16px;font-size:11px;color:#5a5347' });
  s.audit.materialLog.forEach((e) => ul.append(el('li', {}, `${e.note ?? e.at} (${e.at})`)));
  if (!s.audit.materialLog.length) ul.append(el('li', {}, '尚无记录。'));
  log.append(ul);
  list.append(log);
}

// ---------- 样本库 / 编辑器 ----------
function loadLibrary() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
}
function saveLibrary(lib) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(lib));
  state.library = lib;
}

function saveSample({ id, label, variant, opening, session } = {}) {
  const entry = {
    id: id || uid(),
    label,
    variant: variant ?? state.variant,
    savedAt: Date.now(),
    opening: opening ? structuredClone(opening) : structuredClone(state.session.scene),
    session: structuredClone(session || state.session),
  };
  const lib = loadLibrary();
  lib.push(entry);
  saveLibrary(lib);
  return entry;
}

function renderLibrary() {
    const list = $('libraryList');
  list.replaceChildren();
  if (!state.library.length) {
    list.append(el('div', { class: 'lib-item' }, el('strong', {}, '还没有样本'),
      el('small', {}, '先用「存为可编辑样本」，或在编辑器里载入开场后另存。')));
    return;
  }
  state.library.forEach((entry) => {
    list.append(el('div', { class: 'lib-item' },
      el('div', { class: 'row' },
        el('strong', {}, entry.label),
        el('span', { class: 'tag' }, entry.variant ? '另存版' : '原版'),
      ),
      el('small', {}, `${entry.opening?.title ?? ''} · 存于 ${new Date(entry.savedAt).toLocaleString()}`),
      el('div', { class: 'actions' },
        el('button', { class: 'btn small', type: 'button', 'data-testid': `load-${entry.id}`,
          onclick: () => loadSample(entry) }, '载入编辑'),
        el('button', { class: 'btn small ghost', type: 'button', 'data-testid': `use-${entry.id}`,
          onclick: () => useVariant(entry) }, '从这版开始'),
      ),
    ));
  });
}

function loadSample(entry) {
  state.session = createSession();
  state.session.scene = structuredClone(entry.opening);
  state.session.audit = structuredClone(entry.session.audit);
  state.variant = entry.id;
  state.hasEditedOpening = true;
  renderAllMeta();
  render();
  openDrawer('editorDrawer');
  buildEditorFields(entry.opening);
  toast('已载入样本做可编辑底本。');
}

function useVariant(entry) {
  state.session = structuredClone(entry.session);
  state.session.scene = structuredClone(entry.opening);
  state.variant = entry.id;
  state.step = 0;
  state.settleResult = null;
  renderAllMeta();
  render();
  renderMaterials();
  toast(`从「${entry.label}」开始。`);
}

function renderAllMeta() {
  $('sceneTitle').textContent = state.session.scene?.title ?? '纸偶片场的合影授权';
  const isLateVariant = state.session.handoff.late;
  const badge = $('variantBadge');
  if (state.variant) {
    badge.textContent = isLateVariant ? '另存版 · 延迟交接' : '样本版';
    badge.className = `variant-badge ${isLateVariant ? 'late' : ''}`;
    $('variantLine').textContent = isLateVariant
      ? '另存版 · 故意延迟交接后走完全程'
      : '已载入可编辑样本 · 唯一接触印样';
  } else {
    badge.textContent = isLateVariant ? '原版 · 延迟交接' : '原版';
    badge.className = `variant-badge ${isLateVariant ? 'late' : ''}`;
    $('variantLine').textContent = isLateVariant
      ? '原版 · 故意延迟交接后走完全程'
      : '唯一接触印样 · 眼片与嘴形可拆';
  }
}

function buildEditorFields(opening = OPENING) {
  const host = $('editorFields');
  host.replaceChildren();
  (opening.editable || []).forEach((f, i) => {
    host.append(el('div', { class: 'editor-field' },
      el('label', { for: `ed-${i}` }, f.label),
      el('input', {
        id: `ed-${i}`, type: 'text', value: f.value, 'data-field': f.key,
        oninput: (e) => {
          if (!state.session.scene.editable) return;
          const target = state.session.scene.editable.find((x) => x.key === f.key);
          if (target) target.value = e.target.value;
          if (f.key === 'title') state.session.scene.title = e.target.value;
          state.hasEditedOpening = true;
          renderAllMeta();
        },
      }),
    ));
  });
}

function renderEditor() {
  buildEditorFields(state.session.scene ?? OPENING);
}

function openDrawer(id) {
  $('editorDrawer').classList.remove('open');
  $('libraryDrawer').classList.remove('open');
  $('materialsDrawer').classList.remove('open');
  $(id).classList.add('open');
  $(id).setAttribute('aria-hidden', 'false');
  if (id === 'libraryDrawer') renderLibrary();
  if (id === 'materialsDrawer') renderMaterials();
  if (id === 'editorDrawer') renderEditor();
}
function closeDrawer(id) {
  $(id).classList.remove('open');
  $(id).setAttribute('aria-hidden', 'true');
}

// ---------- 总渲染 ----------
function render() {
  renderAllMeta();
  renderStage();
  renderContact();
  renderMaskTray();
  renderStepper();
  renderStepContent();
  if ($('materialsDrawer').classList.contains('open')) renderMaterials();
}

// ---------- 事件 ----------
function bind() {
  $('openEditor').addEventListener('click', () => openDrawer('editorDrawer'));
  $('openLibrary').addEventListener('click', () => openDrawer('libraryDrawer'));
  $('openMaterials').addEventListener('click', () => openDrawer('materialsDrawer'));
  document.querySelectorAll('[data-close]').forEach((b) => {
    b.addEventListener('click', () => closeDrawer(b.dataset.close));
  });

  $('saveSample').addEventListener('click', () => {
    const entry = saveSample({ label: '纸偶片场的合影授权 · 开场样本' });
    state.savedOpening = true;
    renderLibrary();
    toast('已存为可编辑样本。');
    openDrawer('libraryDrawer');
  });

  $('editorLoad').addEventListener('click', () => {
    // 载入开场样本（原版开场）作为可编辑底本的当前状态
    state.session.scene = structuredClone(OPENING);
    state.editorLoaded = false;
    renderEditor();
    render();
    toast('已载入开场样本。');
  });

  $('editorSave')?.addEventListener('click', () => {
    saveSample({ label: '纸偶片场的合影授权 · 编辑器版', opening: state.session.scene });
    renderLibrary();
    closeDrawer('editorDrawer');
    renderAllMeta();
    toast('已另存为样本。');
  });
  $('trialToggle').addEventListener('click', (e) => {
    state.trial = !state.trial;
    $('trialToggle').setAttribute('aria-pressed', String(state.trial));
    toast(state.trial ? '眼口试玩已开：替换只改面具，不进入正式辨识。' : '试玩已关。');
  });
  $('resetStage').addEventListener('click', () => {
    const fresh = createSession();
    state.session.mask = fresh.mask;
    render();
    toast('试玩面具已复位。');
  });

  $('settleBtn').addEventListener('click', doSettle);

  // 另存一份故意延迟交接的版本，并切到它走完全程
  $('lateVariant')?.addEventListener('click', () => {
    let s = createSession();
    s.scene = structuredClone(state.session.scene);
    s = delayHandoff(s, 45).session;
    s = completeHandoff(s).session;
    const entry = saveSample({
      label: '纸偶片场的合影授权 · 另存（故意延迟交接）',
      variant: 'late-handoff',
      session: s,
      opening: state.session.scene,
    });
    state.session = structuredClone(entry.session);
    state.session.scene = structuredClone(entry.opening);
    state.variant = entry.id;
    state.step = 0;
    state.deliverSize = null;
    state.settleResult = null;
    renderLibrary();
    renderAllMeta();
    render();
    toast('已另存并切到「故意延迟交接」版，接着走完全程。', 'good');
  });

  // 键盘关闭
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      ['editorDrawer', 'libraryDrawer', 'materialsDrawer'].forEach(closeDrawer);
    }
  });
}

render();
bind();
renderAllMeta();
