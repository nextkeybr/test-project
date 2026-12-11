// AI 제작소 — 제작 라인(파이프라인)과 지침 카드
// 정해진 순서대로 직원에게 일을 맡기고, 검수·보완·승인·홀드를 관리합니다.
'use strict';
const fs = require('fs');
const path = require('path');

module.exports = function createPipeline(ctx) {
  const { agents, order, jobs, enqueue, newId, addChat, emit, DATA, nameOf, readJson, copyNewer, listFiles, CFG } = ctx;
  const PROJECTS = path.join(DATA, 'projects');
  const RULES = path.join(DATA, 'rules');
  const RULES_DEFAULT = path.join(ctx.ROOT, 'rules-default');
  fs.mkdirSync(PROJECTS, { recursive: true });
  fs.mkdirSync(RULES, { recursive: true });

  // ---------- 지침 카드 ----------
  // 대표님이 고친 지침은 data/rules 에 저장 (업데이트해도 안 지워짐). 처음엔 rules-default 에서 복사.
  // 업데이트로 새 기본 지침이 생기면 "본 적 없는 것만" 끼워 넣음.
  // 대표님이 직접 넣은 지침은 그대로, 지운 기본 지침은 다시 살리지 않음.
  const SEEN_FILE = path.join(RULES, '_seen.json');
  function loadJsonSafe(f, dflt) { try { return fs.existsSync(f) ? readJson(f) : dflt; } catch { return dflt; } }
  function readRules(scope) {
    const f = path.join(RULES, `${scope}.json`);
    const defs = loadJsonSafe(path.join(RULES_DEFAULT, `${scope}.json`), []);
    const seenAll = loadJsonSafe(SEEN_FILE, {});
    let seen = Array.isArray(seenAll[scope]) ? seenAll[scope] : null;
    let list;
    let changed = false;
    if (!fs.existsSync(f)) {
      if (!defs.length) return [];
      list = defs.map((r) => ({ ...r }));
      seen = defs.map((r) => r.id).concat(retiredKeys(scope));
      changed = true;
    } else {
      list = loadJsonSafe(f, []);
      if (!Array.isArray(list)) list = [];
      // 예전 버전 설치본: 'v2-' 로 시작하지 않는 기본 지침은 이미 본 것으로 침
      if (!seen) seen = defs.map((r) => r.id).filter((id) => !id.startsWith('v2-'));
      const have = new Set(list.map((r) => r.id));
      for (const d of defs) {
        if (seen.includes(d.id)) continue;
        if (!have.has(d.id)) { list.push({ ...d }); changed = true; }
        seen.push(d.id);
      }
      // 더 이상 권장하지 않는 기본 지침: 대표님이 손대지 않은 그대로일 때만 '끄기' (지우지 않음)
      const retired = loadJsonSafe(path.join(RULES_DEFAULT, '_retired.json'), {})[scope] || [];
      for (const r of retired) {
        const key = `retired:${r.id}`;
        if (seen.includes(key)) continue;
        const mine = list.find((x) => x.id === r.id);
        if (mine && mine.text === r.text && mine.on !== false) { mine.on = false; changed = true; }
        seen.push(key);
      }
    }
    if (changed || !Array.isArray(seenAll[scope]) || seenAll[scope].length !== seen.length) {
      if (changed) fs.writeFileSync(f, JSON.stringify(list, null, 1));
      seenAll[scope] = seen;
      fs.writeFileSync(SEEN_FILE, JSON.stringify(seenAll, null, 1));
    }
    return list;
  }
  function retiredKeys(scope) {
    return (loadJsonSafe(path.join(RULES_DEFAULT, '_retired.json'), {})[scope] || []).map((r) => `retired:${r.id}`);
  }
  function writeRules(scope, list) {
    const clean = (Array.isArray(list) ? list : []).slice(0, 200).map((r, i) => ({
      id: String(r.id || `r${Date.now().toString(36)}${i}`).slice(0, 40),
      text: String(r.text || '').replace(/\s+/g, ' ').trim().slice(0, 600),
      on: r.on !== false,
    })).filter((r) => r.text);
    fs.writeFileSync(path.join(RULES, `${scope}.json`), JSON.stringify(clean, null, 1));
    return clean;
  }
  function rulesText(list) { return list.filter((r) => r.on).map((r) => `- ${r.text}`).join('\n'); }

  // 일 시작 직전: 역할 설명 + 지침(공통·직원·이번 영상)을 합쳐 AI가 읽는 설명서 파일을 새로 씀
  function writeRoleFiles(a, project) {
    const base = ['role.local.md', 'role.md'].map((f) => path.join(a.dir, f)).find((f) => fs.existsSync(f));
    let text = base ? fs.readFileSync(base, 'utf8') : `# 역할: ${a.cfg.name}\n\n${a.cfg.role}\n`;
    const common = rulesText(readRules('common'));
    const mine = rulesText(readRules(a.cfg.id));
    if (common) text += `\n## 지침 (모든 직원 공통)\n${common}\n`;
    if (mine) text += `\n## 지침 (${a.cfg.name} 전용)\n${mine}\n`;
    if (project) {
      const pr = rulesText(project.rules || []);
      if (pr) text += `\n## 지침 (이번 영상 "${project.title}" 전용)\n${pr}\n`;
    }
    for (const e of Object.values(CFG.engines)) if (e.roleFile) fs.writeFileSync(path.join(a.dir, e.roleFile), text);
  }

  // ---------- 제작 단계 ----------
  const STAGES = [
    { key: 'brief', name: '브리프', agent: 'pd', out: 'brief.md' },
    { key: 'research', name: '리서치', agent: 'researcher', out: 'research.md', dir: 'research' },
    { key: 'script', name: '대본', agent: 'writer', out: 'script.md' },
    { key: 'scenes', name: '장면표', agent: 'director', out: 'scenes.json' },
    { key: 'qa1', name: '1차 검수', agent: 'qa', out: 'review-plan.json' },
    { key: 'gate1', name: '승인 ①', gate: true },
    { key: 'voice', name: '나레이션', todo: true },
    { key: 'make', name: '이미지·모션그래픽', todo: true },
    { key: 'gate2', name: '승인 ②', gate: true, todo: true },
    { key: 'video', name: 'AI 영상', todo: true },
    { key: 'edit', name: '편집', todo: true },
  ];
  const VIDEO_TOOLS = { magnific: '매그니픽', higgsfield: '힉스필드', flow: 'Flow' };

  const projects = {};
  const pdir = (pid) => path.join(PROJECTS, pid);
  for (const id of fs.readdirSync(PROJECTS)) {
    try { projects[id] = readJson(path.join(pdir(id), 'project.json')); } catch {}
  }
  // 꺼졌다 켜지면 진행 중이던 단계는 "멈춤"으로 표시 (이어하기 버튼으로 다시 시작)
  for (const p of Object.values(projects)) {
    if (p.status === 'running') { p.status = 'paused'; p.note = '사무실이 다시 켜져서 멈췄어요. [이어하기]를 누르면 계속합니다.'; save(p); }
  }

  function save(p) {
    p.updatedAt = Date.now();
    fs.writeFileSync(path.join(pdir(p.id), 'project.json'), JSON.stringify(p, null, 1));
    emit('project', summary(p));
  }
  function summary(p) { return { ...p, stages: STAGES.map((s) => ({ key: s.key, name: s.name, gate: !!s.gate, todo: !!s.todo, state: p.stageState?.[s.key] || 'wait' })) }; }
  function log(p, text) { (p.log = p.log || []).push({ t: Date.now(), text }); if (p.log.length > 300) p.log.shift(); }
  function notify(p, title, body) {
    addChat({ from: 'system', text: `🔔 [${p.title}] ${title}${body ? ' — ' + body : ''}` });
    emit('notify', { pid: p.id, title: `${p.title}: ${title}`, body: body || '' });
  }
  const readText = (p, f) => { try { return fs.readFileSync(path.join(pdir(p.id), f), 'utf8'); } catch { return ''; } };

  // ---------- 단계별 업무 지시 ----------
  function instruction(p, st, extra) {
    const L = [];
    const tool = VIDEO_TOOLS[p.videoTool] || p.videoTool;
    L.push(`영상 제목: ${p.title}`, `형식: 롱폼 가로 16:9`, `AI 영상 도구: ${tool}`, '');
    L.push('이번 영상의 자료는 ./project/ 폴더에 있습니다 (brief.md, research.md, script.md, scenes.json, guides/ 등). 읽기만 하세요.', '');
    if (st.key === 'brief') {
      L.push('## 할 일: 제작 브리프 작성');
      L.push('대표님의 요청과 ./project/guides/ 의 가이드 문서를 읽고 output/brief.md 를 쓰세요.');
      L.push('포함할 것: 목표 시청자, 핵심 메시지, 목표 분량(분), 톤, 구성 큰 흐름, 꼭 넣을 것/뺄 것, 조사가 필요한 질문 목록.');
      L.push('', '## 대표님 요청', p.topic || '(없음)');
    }
    if (st.key === 'research') {
      L.push('## 할 일: 자료 조사');
      L.push('./project/brief.md 의 조사 질문을 중심으로 웹에서 자료를 찾으세요. 필요한 화면은 캡처하거나 내려받아 output/research/ 에 001_설명.png 처럼 번호를 붙여 저장하세요.');
      L.push('결과 정리는 output/research.md 에 쓰세요: 질문별 답, 핵심 숫자, 사례, 자료 파일 목록, 각 항목의 출처 주소와 날짜.');
    }
    if (st.key === 'script') {
      L.push('## 할 일: 대본 작성');
      L.push('./project/brief.md 와 ./project/research.md 를 바탕으로 output/script.md 를 쓰세요.');
      L.push('형식: 장면마다 한 덩어리로, 맨 앞줄에 "### 장면 번호 [ai] 또는 [mg]" 를 쓰고 그 아래에 나레이션, 그 아래에 "화면:" 으로 보여줄 것을 쓰세요.');
      L.push('[ai] = AI로 생성할 실사·일러스트 영상 장면, [mg] = 자료·자막·숫자·도표·지도 같은 모션그래픽 장면.');
    }
    if (st.key === 'scenes') {
      L.push('## 할 일: 장면표 작성');
      L.push('./project/script.md 를 장면표로 바꿔 output/scenes.json 으로 저장하세요. 반드시 아래 JSON 형식만 쓰세요 (설명 문장 없이).');
      L.push('```json', JSON.stringify({ scenes: [
        { no: 1, type: 'ai', seconds: 6, narration: '나레이션 문장', visual: '한국어로 화면 설명', image_prompt: 'English image prompt (16:9)', video_prompt: 'English video prompt: camera move + motion', refs: [] },
        { no: 2, type: 'mg', seconds: 5, narration: '나레이션 문장', visual: '한국어로 화면 설명', mg_spec: '자막·숫자·도표·애니메이션 구성 지시', refs: ['research/003_예시.png'] },
      ] }, null, 2), '```');
      L.push('- type 이 ai 인 장면은 image_prompt 와 video_prompt 가 꼭 있어야 하고, mg 인 장면은 mg_spec 이 꼭 있어야 합니다.');
      L.push('- refs 에는 참고할 자료 파일 경로(./project/ 기준)를 넣으세요.');
    }
    if (st.key === 'qa1') {
      L.push('## 할 일: 1차 검수 (대본 + 장면표)');
      L.push('./project/script.md 와 ./project/scenes.json 을 브리프·지침 기준으로 검수하고, output/review-plan.json 으로 저장하세요. 반드시 아래 JSON 형식만 쓰세요.');
      L.push('```json', JSON.stringify({ pass: false, summary: '한 줄 총평', issues: [{ target: 'script 또는 scenes', no: 3, problem: '문제', fix: '고칠 방법' }] }, null, 2), '```');
      L.push('- 고칠 것이 없으면 pass: true, issues: [] 로 쓰세요.');
    }
    if (extra) L.push('', '## 보완 요청 (반드시 반영)', extra);
    L.push('', '마지막 답변은 대표님께 보고하듯 3줄 이내로: 한 일 / 만든 파일 / 확인이 필요한 것.');
    return L.join('\n');
  }

  // ---------- 진행 ----------
  function stageIndex(key) { return STAGES.findIndex((s) => s.key === key); }
  function startStage(p, key, extra) {
    const st = STAGES[stageIndex(key)];
    p.stage = key;
    p.stageState = p.stageState || {};
    if (st.todo) {
      p.status = 'waiting'; p.note = `'${st.name}' 단계는 다음 업데이트에서 이어집니다.`;
      p.stageState[key] = 'todo'; log(p, p.note); save(p);
      notify(p, '승인 완료', '다음 단계(나레이션·이미지·모션그래픽)는 다음 업데이트에서 이어집니다.');
      return;
    }
    if (st.gate) {
      p.stageState[key] = 'gate'; p.status = 'gate'; p.note = '대표님 확인이 필요해요.';
      log(p, `${st.name}: 대표님 확인 대기`); save(p);
      notify(p, `${st.name} 요청`, '대본과 장면표를 확인하고 승인하거나 수정을 요청해 주세요.');
      return;
    }
    const a = agents[st.agent];
    if (!a) { hold(p, `${st.name} 담당 직원(${st.agent})이 없어요. 직원 관리에서 확인해 주세요.`); return; }
    p.stageState[key] = 'run'; p.status = 'running'; p.note = `${nameOf(st.agent)} 작업 중`;
    log(p, `${st.name} 시작 → ${nameOf(st.agent)}${extra ? ' (보완)' : ''}`);
    save(p);
    const job = { id: newId('job'), owner: st.agent, round: 1, open: new Set(), results: [], userText: `[${p.title}] ${st.name}`, needsReview: false, attachments: [], pipeline: { pid: p.id, stage: key } };
    jobs[job.id] = job;
    enqueue(st.agent, { kind: 'pipeline', instruction: instruction(p, st, extra), from: 'pd', job, canDelegate: false, projectId: p.id });
  }
  function next(p, fromKey) {
    const i = stageIndex(fromKey);
    if (i < STAGES.length - 1) startStage(p, STAGES[i + 1].key);
  }
  function hold(p, why) {
    p.status = 'hold'; p.note = why; if (p.stage) p.stageState[p.stage] = 'hold';
    log(p, `⏸ 홀드: ${why}`); save(p);
    notify(p, '⏸ 홀드 — 확인이 필요해요', why);
  }

  // 일 시작 직전 (server.js 가 부름): 이번 영상 자료를 직원 폴더로 복사 + 설명서 갱신
  function beforeTask(a, task) {
    const p = task.projectId && projects[task.projectId];
    writeRoleFiles(a, p);
    if (p) {
      const dst = path.join(a.dir, 'project');
      fs.rmSync(dst, { recursive: true, force: true });
      copyNewer(pdir(p.id), dst);
      try { fs.rmSync(path.join(dst, 'project.json'), { force: true }); } catch {}
    }
  }

  // 일이 끝난 뒤 (server.js 가 부름): 결과 파일을 영상 폴더로 옮기고 다음 단계로
  function afterTask(a, task, ok, text) {
    const job = jobs[task.jobId];
    const meta = job?.pipeline;
    if (!meta) return;
    const p = projects[meta.pid];
    if (!p || p.stage !== meta.stage) return;
    const st = STAGES[stageIndex(meta.stage)];
    const outDir = path.join(a.dir, 'output');
    const src = path.join(outDir, st.out);
    const fresh = fs.existsSync(src) && fs.statSync(src).mtimeMs >= (task.startedAt || 0) - 2000;
    if (st.dir && fs.existsSync(path.join(outDir, st.dir))) copyNewer(path.join(outDir, st.dir), path.join(pdir(p.id), st.dir));
    p.tries = p.tries || {};
    if (!ok || !fresh) {
      const n = (p.tries[st.key] = (p.tries[st.key] || 0) + 1);
      if (n <= 1) { log(p, `${st.name}: 결과 파일이 없어 한 번 더 시도`); return startStage(p, st.key, `지난번에 output/${st.out} 파일이 만들어지지 않았어요. 반드시 그 이름으로 저장하세요.`); }
      return hold(p, `${st.name} 단계에서 ${ok ? `결과 파일(${st.out})을 받지 못했어요` : '오류가 났어요'}. 담당 직원의 작업 기록을 확인해 주세요.`);
    }
    // JSON 결과는 형식 확인
    let data = null;
    if (st.out.endsWith('.json')) {
      try { data = JSON.parse(fs.readFileSync(src, 'utf8').replace(/^﻿/, '').replace(/^```(json)?\s*|```\s*$/g, '')); } catch (e) {
        const n = (p.tries[st.key] = (p.tries[st.key] || 0) + 1);
        if (n <= 1) return startStage(p, st.key, `output/${st.out} 이 올바른 JSON이 아니었어요 (${e.message}). 설명 문장 없이 JSON만 저장하세요.`);
        return hold(p, `${st.name} 결과(${st.out})의 형식이 맞지 않아요.`);
      }
    }
    fs.copyFileSync(src, path.join(pdir(p.id), st.out));
    p.stageState[st.key] = 'done';
    p.tries[st.key] = 0;
    log(p, `${st.name} 완료`);

    if (st.key === 'scenes') {
      const scenes = Array.isArray(data?.scenes) ? data.scenes : [];
      const bad = scenes.filter((s) => (s.type === 'ai' && (!s.image_prompt || !s.video_prompt)) || (s.type === 'mg' && !s.mg_spec) || !['ai', 'mg'].includes(s.type));
      if (!scenes.length || bad.length) {
        const n = (p.tries.scenes_check = (p.tries.scenes_check || 0) + 1);
        if (n <= 1) return startStage(p, 'scenes', `장면표에 빠진 항목이 있어요: ${bad.map((s) => s.no).join(', ') || '장면 없음'}번. ai 장면은 image_prompt·video_prompt, mg 장면은 mg_spec 이 꼭 필요해요.`);
        return hold(p, '장면표에 빠진 항목이 있어요. 장면표를 확인해 주세요.');
      }
      p.scenes = scenes.map((s, i) => ({ ...s, no: Number(s.no) || i + 1 }));
    }
    if (st.key === 'qa1') {
      p.reviewPlan = data;
      const issues = Array.isArray(data?.issues) ? data.issues : [];
      p.revisions = p.revisions || {};
      if (!data?.pass && issues.length && !p.revisions.plan) {
        // 보완 1회: 대본 문제가 있으면 대본부터, 아니면 장면표만
        p.revisions.plan = 1;
        const fixText = issues.map((x) => `- [${x.target || ''}${x.no ? ' ' + x.no + '번' : ''}] ${x.problem || ''} → ${x.fix || ''}`).join('\n');
        p.pendingFix = fixText;
        save(p);
        const scriptIssue = issues.some((x) => /script|대본/.test(x.target || ''));
        log(p, `1차 검수 불통과 → 보완 1회 (${scriptIssue ? '대본부터' : '장면표'})`);
        return startStage(p, scriptIssue ? 'script' : 'scenes', `1차 검수에서 나온 문제를 고치세요:\n${fixText}`);
      }
    }
    // 보완 중이던 대본을 고쳤으면, 장면표도 그 대본에 맞춰 다시
    if (st.key === 'script' && p.pendingFix && p.stageState.scenes === 'done') {
      save(p);
      return startStage(p, 'scenes', `대본이 고쳐졌어요. 고친 대본에 맞춰 장면표를 다시 만드세요. 참고한 검수 내용:\n${p.pendingFix}`);
    }
    if (st.key === 'scenes' && p.pendingFix && p.stageState.qa1 === 'done') { p.pendingFix = null; save(p); return startStage(p, 'qa1'); }
    if (st.key === 'qa1') p.pendingFix = null;
    save(p);
    next(p, st.key);
  }

  // ---------- 화면 요청 처리 ----------
  async function handle(req, res, p, url, readBody, json) {
    if (p === '/api/projects' && req.method === 'GET') return json(res, Object.values(projects).sort((a, b) => b.createdAt - a.createdAt).map(summary)), true;
    if (p === '/api/projects' && req.method === 'POST') {
      const b = await readBody(req);
      const title = String(b.title || '').trim().slice(0, 60);
      if (!title) return json(res, { error: '영상 제목을 적어 주세요' }, 400), true;
      const id = 'p' + Date.now().toString(36);
      fs.mkdirSync(path.join(pdir(id), 'guides'), { recursive: true });
      const guides = [];
      for (const g of (Array.isArray(b.guides) ? b.guides : []).slice(0, 20)) {
        const src = path.join(ctx.SHARED, String(g));
        if (!src.startsWith(ctx.SHARED) || !fs.existsSync(src)) continue;
        const name = path.basename(src);
        fs.copyFileSync(src, path.join(pdir(id), 'guides', name));
        guides.push(name);
      }
      const rules = String(b.rules || '').split('\n').map((t) => t.replace(/^[-*•]\s*/, '').trim()).filter(Boolean).map((text, i) => ({ id: `p${i + 1}`, text, on: true }));
      const proj = { id, title, topic: String(b.topic || '').slice(0, 5000), videoTool: VIDEO_TOOLS[b.videoTool] ? b.videoTool : 'magnific', guides, rules, createdAt: Date.now(), stageState: {}, status: 'running', log: [] };
      projects[id] = proj;
      fs.writeFileSync(path.join(pdir(id), 'request.md'), `# ${title}\n\n${proj.topic}\n`);
      save(proj);
      addChat({ from: 'system', text: `🎬 새 영상 "${title}" 제작을 시작해요` });
      startStage(proj, 'brief');
      return json(res, { ok: true, id }), true;
    }
    const fm = p.match(/^\/pfiles\/(p[a-z0-9]+)\/(.+)$/);
    if (fm && projects[fm[1]]) return ctx.serveFile(res, ctx.safeJoin(pdir(fm[1]), fm[2])), true;
    const m = p.match(/^\/api\/projects\/(p[a-z0-9]+)(?:\/([a-z-]+))?$/);
    if (!m) return false;
    const proj = projects[m[1]];
    if (!proj) return json(res, { error: '없는 영상이에요' }, 404), true;
    const action = m[2] || '';
    if (!action && req.method === 'GET') {
      return json(res, { ...summary(proj), files: { brief: readText(proj, 'brief.md'), research: readText(proj, 'research.md'), script: readText(proj, 'script.md') }, researchFiles: listFiles(path.join(pdir(proj.id), 'research')).map((f) => f.path) }), true;
    }
    if (action === 'approve' && req.method === 'POST' && proj.status === 'gate') {
      proj.stageState[proj.stage] = 'done'; log(proj, `${STAGES[stageIndex(proj.stage)].name}: 대표님 승인`); save(proj);
      next(proj, proj.stage);
      return json(res, { ok: true }), true;
    }
    if (action === 'revise' && req.method === 'POST') {
      const b = await readBody(req);
      const memo = String(b.memo || '').trim().slice(0, 3000);
      const target = b.target === 'scenes' ? 'scenes' : 'script';
      if (!memo) return json(res, { error: '무엇을 고칠지 적어 주세요' }, 400), true;
      proj.pendingFix = `대표님 요청: ${memo}`;
      proj.revisions = { ...(proj.revisions || {}), plan: 1 };
      for (const k of ['script', 'scenes', 'qa1', 'gate1']) if (stageIndex(k) >= stageIndex(target)) proj.stageState[k] = 'wait';
      log(proj, `대표님 수정 요청 (${target === 'script' ? '대본' : '장면표'}): ${memo}`);
      save(proj);
      startStage(proj, target, `대표님이 직접 요청한 수정입니다. 반드시 반영하세요:\n${memo}`);
      return json(res, { ok: true }), true;
    }
    if (action === 'resume' && req.method === 'POST' && ['hold', 'paused'].includes(proj.status)) {
      proj.tries = {};
      startStage(proj, proj.stage || 'brief');
      return json(res, { ok: true }), true;
    }
    if (action === 'rules' && req.method === 'POST') {
      const b = await readBody(req);
      proj.rules = (Array.isArray(b.rules) ? b.rules : []).map((r, i) => ({ id: String(r.id || `p${i}`), text: String(r.text || '').trim().slice(0, 600), on: r.on !== false })).filter((r) => r.text);
      save(proj);
      return json(res, { ok: true }), true;
    }
    if (action === 'tool' && req.method === 'POST') {
      const b = await readBody(req);
      if (VIDEO_TOOLS[b.videoTool]) { proj.videoTool = b.videoTool; save(proj); }
      return json(res, { ok: true }), true;
    }
    if (action === 'delete' && req.method === 'POST') {
      if (proj.status === 'running') return json(res, { error: '작업 중에는 지울 수 없어요' }, 400), true;
      delete projects[proj.id];
      fs.rmSync(pdir(proj.id), { recursive: true, force: true });
      emit('project-removed', { id: proj.id });
      return json(res, { ok: true }), true;
    }
    return json(res, { error: '할 수 없는 요청이에요' }, 400), true;
  }

  async function handleRules(req, res, p, readBody, json) {
    if (p === '/api/rules' && req.method === 'GET') {
      const scopes = { common: readRules('common') };
      for (const id of order) scopes[id] = readRules(id);
      return json(res, scopes), true;
    }
    const m = p.match(/^\/api\/rules\/([a-z0-9_-]+)$/);
    if (m && req.method === 'POST' && (m[1] === 'common' || agents[m[1]])) {
      const b = await readBody(req);
      return json(res, { ok: true, rules: writeRules(m[1], b.rules) }), true;
    }
    return false;
  }

  return { beforeTask, afterTask, handle, handleRules, list: () => Object.values(projects).map(summary), STAGES, VIDEO_TOOLS };
};
