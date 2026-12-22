/* 2027 방송부 업무실 */
"use strict";

// ───────── 기본 도구 ─────────
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const nowHM = () => new Date().toTimeString().slice(0, 5);
const won = n => (Number(n) || 0).toLocaleString("ko-KR") + "원";
const num = v => Number(String(v ?? "").replace(/[^\d.-]/g, "")) || 0;
const fmtDate = d => { if (!d) return ""; const [y, m, dd] = d.split("-"); const w = "일월화수목금토"[new Date(d + "T00:00").getDay()]; return `${+m}/${+dd}(${w})`; };
const store = {
  get(k, f) { try { const v = localStorage.getItem(k); return v == null ? f : JSON.parse(v); } catch (e) { return f; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2200); }

const COLS = ["members", "schedule", "attendance", "tasks", "phones", "budget", "requests", "videos", "manuals"];
const REMOTE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(typeof API_URL === "string" ? API_URL.trim() : "");

// ───────── 데이터 저장소 ─────────
const DB = {
  data: Object.fromEntries(COLS.map(c => [c, []])),
  role: null,      // "admin" | "member" | null
  key: store.get("bc-key", ""),
  loaded: false,

  async load() {
    if (!REMOTE) {
      this.data = store.get("bc-local", null) || seed();
      COLS.forEach(c => this.data[c] = this.data[c] || []);
      const NEW = "창체시간/SLAT 영상송출";
      if (!store.get("bc-mig-video", false)) { store.set("bc-mig-video", true); if (!this.data.schedule.some(x => x.title === NEW)) this.data.schedule.push({ id: uid(), month: "0", date: "", title: NEW, note: "" }); this.persistLocal(); }
      this.role = "admin";
      this.loaded = true;
      return;
    }
    if (!this.key) { this.role = null; this.loaded = true; return; }
    let j;
    try { const r = await fetch(API_URL + "?key=" + encodeURIComponent(this.key) + "&t=" + Date.now()); j = JSON.parse(await r.text()); }
    catch (e) { this.loaded = true; throw new Error("연결 실패: 구글 시트 웹 앱이 응답하지 않습니다 (배포 액세스 권한이 '모든 사용자'인지 확인)"); }
    if (!j.ok) { this.role = null; this.loaded = true; throw new Error(j.error || "불러오기 실패"); }
    this.role = j.role;
    COLS.forEach(c => this.data[c] = j.data[c] || []);
    this.loaded = true;
  },
  persistLocal() { store.set("bc-local", this.data); },

  async post(body) {
    body.key = this.key;
    const opt = { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) };
    try {
      const r = await fetch(API_URL, opt);
      const j = await r.json();
      if (!j.ok) throw Object.assign(new Error(j.error || "저장 실패"), { server: true });
      return j;
    } catch (e) {
      if (e.server) throw e;
      // 응답을 읽을 수 없는 환경이면 보내기만 하고 잠시 뒤 다시 불러와 확인
      await fetch(API_URL, Object.assign({}, opt, { mode: "no-cors" }));
      setTimeout(() => refresh(true), 1500);
      return { ok: true };
    }
  },

  // 응답을 꼭 읽어야 하는 요청 (파일 업로드)
  async call(body) {
    body.key = this.key;
    let j;
    try { const r = await fetch(API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) }); j = JSON.parse(await r.text()); }
    catch (e) { throw new Error("업로드 실패: 구글 시트에서 오류가 났습니다. 시트 코드를 최신으로 바꾸면 자세한 이유가 표시됩니다"); }
    if (!j.ok) throw new Error(j.error || "업로드 실패");
    return j;
  },
  async save(col, rec, extra) {
    if (!rec.id) rec.id = uid();
    const list = this.data[col], i = list.findIndex(x => x.id === rec.id);
    if (i >= 0) list[i] = rec; else list.push(rec);
    if (!REMOTE) { this.persistLocal(); return rec; }
    await this.post(Object.assign({ action: "save", col, recs: [rec] }, extra || {}));
    return rec;
  },
  async saveMany(col, recs) {
    recs.forEach(rec => { const list = this.data[col], i = list.findIndex(x => x.id === rec.id); if (i >= 0) list[i] = rec; else list.push(rec); });
    if (!REMOTE) { this.persistLocal(); return; }
    await this.post({ action: "save", col, recs });
  },
  async del(col, id) {
    this.data[col] = this.data[col].filter(x => x.id !== id);
    if (!REMOTE) { this.persistLocal(); return; }
    await this.post({ action: "delete", col, id });
  }
};
const isAdmin = () => DB.role === "admin";
const members = (all) => DB.data.members.filter(m => all || m.active !== "N").sort((a, b) => String(a.sid).localeCompare(String(b.sid), "ko", { numeric: true }));
// 학년: 직접 입력한 값, 없으면 학번 첫 자리
const gradeOf = m => { const g = String(m?.grade || "").replace(/\D/g, "") || String(m?.sid || "").charAt(0); return ["1", "2", "3"].includes(g) ? g : ""; };
// 학번(예: 20315)에서 반 추정 → "2-3"
const clsOf = sid => { const d = String(sid).replace(/\D/g, ""); return d.length >= 4 ? `${d[0]}-${+d.slice(1, d.length - 2)}` : ""; };
const GRADES = ["1", "2", "3"];
const gradeTabs = (cur, attr) => `<div class="tabs2">${["", ...GRADES].map(g => `<button ${attr}="${g}" class="${cur === g ? "on" : ""}">${g ? g + "학년 " + members().filter(m => gradeOf(m) === g).length : "전체"}</button>`).join("")}</div>`;
const afterText = x => x?.after ? [x.after.name, x.after.teacher && x.after.teacher + " 선생님"].filter(Boolean).join(" ") : "";
const missText = x => x?.miss ? [x.miss.cls && x.miss.cls + "반", x.miss.period, x.miss.subject, x.miss.teacher && x.miss.teacher + " 선생님"].filter(Boolean).join(" ") : "";
const memberBySid = sid => DB.data.members.find(m => String(m.sid) === String(sid));
const label = sid => { const m = memberBySid(sid); return m ? `${m.sid} ${m.name}` : String(sid); };

// 체험 모드 예시 데이터
function seed() {
  const names = [["10101", "예시부원1", "아나운서"], ["10202", "예시부원2", "미디어편집"], ["10303", "예시부원3", "엔지니어"], ["20101", "예시부원4", "부국장"], ["20402", "예시부원5", "미디어편집"], ["30105", "예시부원6", "국장"]];
  const d = Object.fromEntries(COLS.map(c => [c, []]));
  d.members = names.map(([sid, name, role]) => ({ id: uid(), sid, grade: sid[0], name, role, active: "Y", memo: "" }));
  d.schedule = DEFAULT_SCHEDULE.map(([month, title]) => ({ id: uid(), month: String(month), date: "", title, note: "" }));
  d.budget = [
    { id: "b1", item: "방송장비 소모품", amount: "500000", note: "케이블, 배터리, 메모리카드 등" },
    { id: "b2", item: "촬영 장비", amount: "800000", note: "" },
    { id: "b3", item: "행사 운영", amount: "300000", note: "" }
  ];
  d.manuals = [{ id: uid(), date: today(), updated: today(), category: "장비", title: "무선마이크 배터리 교체 (예시)", body: "1. 마이크 아랫부분을 돌려 엽니다.\n2. AA 건전지 2개를 +/- 방향에 맞춰 넣습니다.\n3. 전원을 켜고 초록불이 들어오는지 확인합니다.\n\n※ 다 쓴 건전지는 방송실 폐건전지함에 넣으세요.", author: "30105 예시부원6", media: [] }];
  d.videos = [{ id: uid(), date: today(), period: "7교시", title: "창체 영상 (예시)", link: "https://www.youtube.com/", note: "소리 크기 확인 후 송출", done: "" }];
  d.requests = [{ id: uid(), date: today(), sid: "20101", name: "AA 건전지 24입", price: "15000", qty: "1", purpose: "무선마이크 배터리 교체", link: "", budgetId: "b1", status: "대기", memo: "" }];
  return d;
}

// 일정 제목 → 색 분류
function kindOf(t) {
  t = String(t);
  if (/촬영|영상/.test(t)) return ["촬영", "var(--coral)"];
  if (/^장비$|편집/.test(t)) return ["사진", "var(--butter)"];
  if (/진행|보조|면접/.test(t)) return ["진행", "var(--mint)"];
  if (/방송|송출|타종|셋팅|세팅/.test(t)) return ["방송", "var(--lav)"];
  if (/사진|신문|취재/.test(t)) return ["사진", "var(--butter)"];
  return ["기타", "var(--sky)"];
}
const SCHOOL_MONTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2];

// ───────── 대화상자 ─────────
function openDialog(html, onSubmit, okLabel) {
  const dlg = $("#dlg"), f = $("#dlgForm");
  // 닫기는 type="button" → 입력칸에서 Enter를 누르면 항상 저장/확인이 눌림
  f.innerHTML = html + `<div class="row" style="justify-content:flex-end;margin-top:4px"><button type="button" class="btn g" data-close>닫기</button><button class="btn c" value="ok">${okLabel || "저장"}</button></div>`;
  f.querySelector("[data-close]").onclick = () => dlg.close();
  f.onsubmit = async e => {
    if (e.submitter && e.submitter.value === "cancel") return;
    e.preventDefault();
    if (f.dataset.busy) return;            // 저장 버튼 두 번 눌러 두 번 저장되는 것 방지
    const fd = Object.fromEntries(new FormData(f).entries()), ok = f.querySelector("button[value=ok]");
    f.dataset.busy = "1"; if (ok) { ok.disabled = true; ok.dataset.t = ok.textContent; ok.textContent = "저장 중…"; }
    try { const keep = await onSubmit(fd, f); if (keep !== false) dlg.close(); } catch (err) { toast(err.message || "저장하지 못했습니다"); }
    finally { delete f.dataset.busy; if (ok) { ok.disabled = false; ok.textContent = ok.dataset.t; } }
  };
  dlg.showModal();
  const first = f.querySelector("input,select,textarea"); if (first) first.focus();
}
// 선생님 비밀번호 입력 창
function askPin(msg) {
  return new Promise(res => {
    const dlg = $("#dlg"), f = $("#dlgForm");
    f.innerHTML = `<h3>🔒 선생님 확인</h3><p style="margin:0" class="muted">${esc(msg)}</p>
      <input type="password" name="pin" inputmode="numeric" autocomplete="off" placeholder="비밀번호">
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn g" data-no>취소</button><button class="btn c" value="yes">확인</button></div>`;
    let done = false;
    f.onsubmit = e => { e.preventDefault(); done = true; dlg.close(); res(e.submitter && e.submitter.value === "yes" ? f.pin.value.trim() : null); };
    dlg.onclose = () => { if (!done) res(null); };
    f.querySelector("[data-no]").onclick = () => dlg.close();
    dlg.showModal(); f.pin.focus();
  });
}
async function sha(t) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); }

// 확인 창 (브라우저 confirm 대신)
function ask(msg) {
  return new Promise(res => {
    const dlg = $("#dlg"), f = $("#dlgForm");
    f.innerHTML = `<h3>확인</h3><p style="margin:0">${esc(msg)}</p><div class="row" style="justify-content:flex-end"><button type="button" class="btn g" data-no>취소</button><button class="btn c" value="yes">삭제</button></div>`;
    f.onsubmit = e => { e.preventDefault(); dlg.close(); res(e.submitter && e.submitter.value === "yes"); };
    dlg.onclose = () => res(false);
    f.querySelector("[data-no]").onclick = () => dlg.close();
    dlg.showModal();
  });
}
async function run(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg); } catch (e) { toast(e.message || "실패했습니다. 다시 시도하세요"); await refresh(true); }
}
const memberOptions = (sel, all) => `<option value="">선택</option>` + members(all).map(m => `<option value="${esc(m.sid)}" ${String(sel) === String(m.sid) ? "selected" : ""}>${esc(m.sid)} ${esc(m.name)}</option>`).join("");

// ───────── 화면들 ─────────
const VIEWS = {};

VIEWS.home = () => {
  const mon = new Date().getMonth() + 1;
  const thisMonth = DB.data.schedule.filter(s => +s.month === mon);
  const always = DB.data.schedule.filter(s => +s.month === 0);
  const nextMon = SCHOOL_MONTHS[(SCHOOL_MONTHS.indexOf(mon) + 1) % 12];
  const next = DB.data.schedule.filter(s => +s.month === nextMon);
  const t = today();
  const att = DB.data.attendance.filter(a => a.date === t);
  const phoneWait = DB.data.phones.filter(p => p.approved !== "Y");
  const pending = DB.data.requests.filter(r => r.status === "대기");
  const monthTasks = DB.data.tasks.filter(x => (x.date || "").slice(0, 7) === t.slice(0, 7));
  const li = s => `<li class="${s.done === "Y" ? "done" : ""}"><span class="dot" style="background:${kindOf(s.title)[1]}"></span><span class="t">${esc(s.title)}${s.date ? `<span class="d">${esc(s.date)}</span>` : ""}</span></li>`;
  return `
  <div class="hero">
    ${MASCOT.duo("hero-art")}
    <div><div class="big">${new Date().getMonth() + 1}월 방송부 업무</div>
    <div class="muted">${thisMonth.length ? `이번 달 예정 업무 <span class="hl">${thisMonth.length}건</span>` : "이번 달 예정된 행사 업무가 없습니다"} · 상시 업무 ${always.length}건</div></div>
  </div>
  <div class="stats">
    <div class="stat"><small>활동 부원 <span style="font-weight:500">(${GRADES.map(g => g + "학년 " + members().filter(m => gradeOf(m) === g).length).join(" · ")})</span></small><b>${members().length}명</b></div>
    <div class="stat"><small>오늘 출석</small><b>${att.filter(a => a.status === "출석" || a.status === "지각").length}/${members().length}</b></div>
    ${(() => { const un = DB.data.tasks.filter(x => !(x.roster || []).length && (x.date || "") >= t).length;
      return un ? `<a class="stat" href="#tasks" style="text-decoration:none;border-color:var(--butter)"><small>인원 정해야 할 업무</small><b style="color:var(--coral)">${un}건</b></a>` : `<div class="stat"><small>이번 달 업무 기록</small><b>${monthTasks.length}건</b></div>`; })()}
    <a class="stat" href="#phones" style="text-decoration:none"><small>핸드폰 허가 대기</small><b style="color:${phoneWait.length ? "var(--coral)" : "inherit"}">${phoneWait.length}건</b></a>
  </div>
  ${(() => { const tv = DB.data.videos.filter(x => x.date === today() && x.done !== "Y").sort((a, b) => String(a.period).localeCompare(String(b.period), "ko", { numeric: true }));
    return tv.length ? `<div class="card" style="border-color:var(--coral)"><div class="row"><h3 style="margin:0">📺 오늘 영상송출</h3><span class="sp"></span><a href="#videos" class="btn g s" style="text-decoration:none">영상송출 탭 →</a></div>
      ${tv.map(x => `<div class="row" style="margin-top:10px"><span class="chip k-방송">${esc(x.period)}</span><b>${esc(x.title || "영상송출")}</b><span class="sp"></span>${safeLink(x.link) ? `<a class="btn c s" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">▶ 영상 열기</a>` : ""}</div>`).join("")}</div>` : ""; })()}
  ${budgetBoard(true)}
  <div class="grid g2">
    <div class="card"><h3>📅 이번 달 (${mon}월)</h3>${thisMonth.length ? `<div class="mon" style="border:0;padding:0;min-height:0"><ul>${thisMonth.map(li).join("")}</ul></div>` : `<div class="empty">예정 업무 없음</div>`}
      <h3 style="margin-top:16px">⏭️ 다음 달 (${nextMon}월)</h3>${next.length ? `<div class="mon" style="border:0;padding:0;min-height:0"><ul>${next.map(li).join("")}</ul></div>` : `<div class="empty">예정 업무 없음</div>`}</div>
    <div class="card"><h3>🔁 상시 업무</h3><div class="always">${always.map(s => `<span class="chip k-${kindOf(s.title)[0]}">${esc(s.title)}</span>`).join("") || `<div class="empty">없음</div>`}</div>
      <h3 style="margin-top:18px">⚠️ 꼭 지키기</h3>
      <div class="rule"><div class="ic">🌙</div><div><b><span class="hl">오후 8시 30분 이후</span> 방송실 출입 금지</b></div></div>
      <div class="rule"><div class="ic">🏖️</div><div><b>방학 중 <span class="hl">허가 없는 출입 금지</span></b></div></div>
      <div class="rule"><div class="ic">📱</div><div><b>핸드폰은 <span class="ul">관리대장 기록 후</span> 사용</b></div></div>
      ${pending.length ? `<a class="btn y s" href="#budget" style="text-decoration:none;display:inline-block;margin-top:10px">💰 승인 대기 예산요청 ${pending.length}건 →</a>` : ""}
    </div>
  </div>`;
};

// ───── 일정
VIEWS.schedule = () => {
  const mon = new Date().getMonth() + 1;
  const always = DB.data.schedule.filter(s => +s.month === 0);
  const item = s => { const m0 = +s.month === 0, sub = [s.date, s.owner ? "담당 " + s.owner : "", s.note].filter(Boolean).join(" · ");
    return `<li class="${s.done === "Y" ? "done" : ""}">${m0 ? `<span class="dot" style="background:${kindOf(s.title)[1]}"></span>`
      : `<input type="checkbox" class="ck" data-done="${s.id}" ${s.done === "Y" ? "checked" : ""} ${isAdmin() ? "" : "disabled"} title="${isAdmin() ? "완료 체크" : "완료 체크는 지도교사만"}" style="--c:${kindOf(s.title)[1]}">`}
      <span class="t">${esc(s.title)}${nb(s.id)}${sub ? `<span class="d">${esc(sub)}</span>` : ""}</span>
      <button class="x adm" data-edit="${s.id}" title="수정">✏️</button></li>`; };
  return `
  <h2>📅 연간 업무 일정 · 체크리스트</h2>
  <p class="lead">${SITE.year}학년도 방송부 주요 업무입니다. 끝난 업무는 ☑ 체크, 날짜·담당이 정해지면 ✏️로 적어 두세요.</p>
  <div class="row" style="margin-bottom:12px">
    <span class="chip k-촬영">● 촬영</span><span class="chip k-진행">● 진행보조</span><span class="chip k-방송">● 방송</span><span class="chip k-사진">● 사진</span><span class="sp"></span>
    <button class="btn c adm" data-add>＋ 일정 추가</button>
  </div>
  <div class="card"><h3>🔁 상시 업무</h3><div class="mon" style="border:0;padding:0;min-height:0"><ul>${always.map(item).join("") || `<li class="muted">없음</li>`}</ul></div></div>
  <div class="months">
    ${SCHOOL_MONTHS.map(m => { const list = DB.data.schedule.filter(s => +s.month === m), dn = list.filter(s => s.done === "Y").length;
      return `<div class="mon ${m === mon ? "now" : ""} ${list.length ? "" : "empty-m"}"><h4>${m}월 ${m === mon ? `<span class="now-tag">이번 달</span>` : ""}<span class="sp"></span>${list.length ? `<span class="prog ${dn === list.length ? "all" : ""}">${dn}/${list.length}</span>` : ""}</h4><ul>${list.map(item).join("") || `<li class="muted">—</li>`}</ul></div>`; }).join("")}
  </div>`;
};
VIEWS.schedule.bind = v => {
  const form = s => openDialog(`
    <h3>${s ? "일정 수정" : "일정 추가"}</h3>
    <label class="f">시기<select name="month">${[0, ...SCHOOL_MONTHS].map(m => `<option value="${m}" ${s && +s.month === m ? "selected" : ""}>${m === 0 ? "상시" : m + "월"}</option>`).join("")}</select></label>
    <label class="f">업무<input name="title" required value="${esc(s?.title)}"></label>
    <label class="f">날짜 (정해지면)<input name="date" placeholder="예: 3/2(화) 09:00" value="${esc(s?.date)}"></label>
    <label class="f">담당 부원<input name="owner" placeholder="예: 10101 홍길동, 10102 김철수" value="${esc(s?.owner)}"></label>
    <label class="f">메모<input name="note" value="${esc(s?.note)}"></label>
    ${s ? `<button type="button" class="btn g s" id="delSch" style="align-self:flex-start">🗑️ 이 일정 삭제</button>` : ""}`,
    async fd => { await DB.save("schedule", { ...(s || {}), ...fd }); render(); toast("저장했습니다"); });
  $("[data-add]", v)?.addEventListener("click", () => form(null));
  $$("[data-done]", v).forEach(c => c.onchange = () => { const s = DB.data.schedule.find(x => x.id === c.dataset.done);
    run(async () => { await DB.save("schedule", { ...s, done: c.checked ? "Y" : "" }); render(); }, c.checked ? "완료 체크했습니다" : "체크를 풀었습니다"); });
  $$("[data-edit]", v).forEach(b => b.onclick = () => {
    const s = DB.data.schedule.find(x => x.id === b.dataset.edit); form(s);
    $("#delSch").onclick = () => { ask("이 일정을 삭제할까요?").then(ok => ok && run(async () => { await DB.del("schedule", s.id); render(); }, "삭제했습니다")); };
  });
};

// ───── 출석
let attDate = today(), attTab = "check";
let attGrade = "";
VIEWS.attend = () => {
  const list = members().filter(m => !attGrade || gradeOf(m) === attGrade);
  if (!list.length) return `<h2>✅ 출석 체크</h2><div class="empty">먼저 <a href="#members">👥 부원</a> 탭에서 부원을 등록하세요.</div>`;
  const tabs = `<div class="tabs2"><button data-tab="check" class="${attTab === "check" ? "on" : ""}">출석 체크</button><button data-tab="stat" class="${attTab === "stat" ? "on" : ""}">누적 현황</button></div>`;
  if (attTab === "stat") {
    const dates = [...new Set(DB.data.attendance.map(a => a.date))].sort();
    return `<h2>✅ 출석 체크</h2>${tabs}<div class="card"><h3>부원별 누적 (${dates.length}회 기록)</h3>${gradeTabs(attGrade, "data-ag")}<div class="tw"><table>
      <tr><th>학번</th><th>이름</th>${SITE.attendStatuses.map(s => `<th class="n">${s}</th>`).join("")}<th class="n">출석률</th></tr>
      ${list.map(m => { const mine = DB.data.attendance.filter(a => String(a.sid) === String(m.sid)); const c = s => mine.filter(a => a.status === s).length;
        const base = mine.length - c("공결"); const rate = base ? Math.round((c("출석") + c("지각")) / base * 100) : 0;
        return `<tr><td>${esc(m.sid)}</td><td>${esc(m.name)}</td>${SITE.attendStatuses.map(s => `<td class="n">${c(s)}</td>`).join("")}<td class="n"><b style="color:${rate < 80 && mine.length ? "var(--coral)" : "inherit"}">${mine.length ? rate + "%" : "-"}</b></td></tr>`; }).join("")}
    </table></div><p class="muted">출석률 = (출석+지각) ÷ (전체 기록 − 공결)</p></div>
    <div class="card"><h3>날짜별 기록</h3>${dates.length ? `<div class="row">${dates.reverse().map(d => `<button class="btn g s" data-goto="${d}">${fmtDate(d)} · ${DB.data.attendance.filter(a => a.date === d && a.status !== "결석").length}명</button>`).join("")}</div>` : `<div class="empty">기록 없음</div>`}</div>`;
  }
  const rec = Object.fromEntries(DB.data.attendance.filter(a => a.date === attDate).map(a => [String(a.sid), a.status]));
  const cnt = s => list.filter(m => (draftAtt[m.sid] ?? rec[m.sid]) === s).length;
  return `<h2>✅ 출석 체크</h2>${tabs}
  <div class="card">
    <div class="row"><label class="f" style="max-width:200px">날짜<input type="date" id="attDate" value="${attDate}"></label><span class="sp"></span>
      <button class="btn g" id="allIn">전원 출석</button><button class="btn m" id="attSave">💾 저장</button></div>
    <div style="margin-top:12px">${gradeTabs(attGrade, "data-ag")}</div>
    <div class="att-sum" style="margin:4px 0 4px">${SITE.attendStatuses.map(s => `<span class="chip">${s} ${cnt(s)}</span>`).join("")}<span class="chip">미체크 ${list.filter(m => !(draftAtt[m.sid] ?? rec[m.sid])).length}</span></div>
    ${list.map((m, i) => { const st = draftAtt[m.sid] ?? rec[m.sid] ?? "", g = gradeOf(m);
      return `${!attGrade && (i === 0 || gradeOf(list[i - 1]) !== g) ? `<div class="ghead">${g ? g + "학년" : "학년 미지정"}</div>` : ""}<div class="att-row"><div class="who"><b>${esc(m.name)}</b> <span class="muted">${esc(m.sid)} · ${esc(m.role || "")}</span></div>
      <div class="seg" data-sid="${esc(m.sid)}">${SITE.attendStatuses.map(s => `<button data-s="${s}" class="${st === s ? "on" : ""}">${s}</button>`).join("")}</div></div>`; }).join("")}
  </div>`;
};
let draftAtt = {};
VIEWS.attend.bind = v => {
  $$("[data-tab]", v).forEach(b => b.onclick = () => { attTab = b.dataset.tab; render(); });
  $$("[data-ag]", v).forEach(b => b.onclick = () => { attGrade = b.dataset.ag; render(); });
  $$("[data-goto]", v).forEach(b => b.onclick = () => { attDate = b.dataset.goto; attTab = "check"; draftAtt = {}; render(); });
  const d = $("#attDate", v); if (!d) return;
  d.onchange = () => { attDate = d.value || today(); draftAtt = {}; render(); };
  $$(".seg button", v).forEach(b => b.onclick = () => { const sid = b.closest(".seg").dataset.sid; draftAtt[sid] = b.dataset.s; render(); });
  $("#allIn", v).onclick = () => { members().filter(m => !attGrade || gradeOf(m) === attGrade).forEach(m => draftAtt[m.sid] = "출석"); render(); };
  $("#attSave", v).onclick = () => {
    const recs = Object.entries(draftAtt).map(([sid, status]) => ({ id: attDate + "_" + sid, date: attDate, sid, status }));
    if (!recs.length) return toast("바뀐 내용이 없습니다");
    run(async () => { await DB.saveMany("attendance", recs); draftAtt = {}; render(); }, `${fmtDate(attDate)} 출석 ${recs.length}명 저장했습니다`);
  };
};

// ───── 영상송출
let vidPast = false;
const safeLink = u => /^https?:\/\//i.test(u || "") ? u : "";
VIEWS.videos = () => {
  const t = today(), all = DB.data.videos.slice().sort((a, b) => (a.date + a.period).localeCompare(b.date + b.period, "ko", { numeric: true }));
  const up = all.filter(x => x.date >= t), past = all.filter(x => x.date < t).reverse();
  const card = (x, big) => { const l = safeLink(x.link);
    return `<div class="vid ${x.date === t ? "today" : ""} ${x.done === "Y" ? "done" : ""}">
      <div class="vdate"><b>${fmtDate(x.date)}</b><span>${esc(x.period)}</span>${x.date === t ? `<i>오늘</i>` : ""}</div>
      <div class="vbody"><div class="vt">${esc(x.title || "영상송출")}${nb(x.id)}</div>${x.note ? `<div class="muted">${esc(x.note)}</div>` : ""}
        <div class="row" style="margin-top:8px">${l ? `<a class="btn c ${big ? "" : "s"}" href="${esc(l)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">▶ 영상 열기</a>` : `<span class="muted">링크 없음</span>`}
        <label class="vdone"><input type="checkbox" data-vdone="${x.id}" ${x.done === "Y" ? "checked" : ""}> 송출 완료</label>
        <span class="sp"></span><button class="x adm inline" data-vedit="${x.id}">✏️ 수정</button></div></div></div>`; };
  return `<h2>📺 영상송출</h2>
  <p class="lead">창체·SLAT 시간에 틀 영상입니다. 해당 날짜·교시에 <span class="hl">▶ 영상 열기</span>를 눌러 송출하고, 끝나면 <b>송출 완료</b>를 체크하세요.</p>
  <div class="row adm" style="margin-bottom:12px"><span class="sp"></span><button class="btn c" id="vAdd">＋ 영상 올리기</button></div>
  ${up.length ? up.map((x, i) => card(x, i === 0)).join("") : `<div class="empty">예정된 영상송출이 없습니다</div>`}
  ${past.length ? `<div class="row" style="margin:18px 0 8px"><button class="btn g s" id="vPast">${vidPast ? "▲ 지난 송출 접기" : `▼ 지난 송출 ${past.length}건 보기`}</button></div>${vidPast ? past.map(x => card(x)).join("") : ""}` : ""}`;
};
VIEWS.videos.bind = v => {
  $("#vPast", v)?.addEventListener("click", () => { vidPast = !vidPast; render(); });
  $$("[data-vdone]", v).forEach(c => c.onchange = () => { const x = DB.data.videos.find(y => y.id === c.dataset.vdone);
    run(async () => { await DB.save("videos", { ...x, done: c.checked ? "Y" : "" }); render(); }, c.checked ? "송출 완료 체크했습니다" : "체크를 풀었습니다"); });
  const form = x => {
    openDialog(`<h3>${x ? "영상 수정" : "영상 올리기"}</h3>
      <div class="form"><label class="f">날짜<input type="date" name="date" required value="${x?.date || today()}"></label>
      <label class="f">교시<input name="period" list="perList" required placeholder="예: 7교시" value="${esc(x?.period)}"></label></div>
      <datalist id="perList">${[1, 2, 3, 4, 5, 6, 7].map(n => `<option value="${n}교시">`).join("")}</datalist>
      <label class="f">구분·제목<input name="title" list="vtList" placeholder="예: 창체 - 학교폭력 예방교육" value="${esc(x?.title)}"></label>
      <datalist id="vtList"><option value="창체"><option value="SLAT"></datalist>
      <label class="f">영상 링크<input name="link" type="url" required placeholder="https://" value="${esc(x?.link)}"></label>
      <label class="f">메모 (송출 시 주의사항)<input name="note" value="${esc(x?.note)}"></label>
      ${x ? `<button type="button" class="btn g s" id="vDel" style="align-self:flex-start">🗑️ 삭제</button>` : ""}`,
      async fd => { if (!safeLink(fd.link.trim())) { toast("링크는 https:// 로 시작해야 합니다"); return false; }
        await DB.save("videos", { done: "", ...(x || {}), ...fd, link: fd.link.trim() }); render(); toast("저장했습니다"); });
    if (x) $("#vDel").onclick = () => ask("이 영상송출을 삭제할까요?").then(ok => ok && run(async () => { await DB.del("videos", x.id); render(); }, "삭제했습니다"));
  };
  $("#vAdd", v)?.addEventListener("click", () => form(null));
  $$("[data-vedit]", v).forEach(b => b.onclick = () => form(DB.data.videos.find(x => x.id === b.dataset.vedit)));
};

// ───── 업무매뉴얼
const MAN_CATS = ["장비", "방송·송출", "촬영", "편집", "행사", "기타"];
let manCat = "", manOpen = "", manQ = "";
const ytId = u => (String(u).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/) || [])[1];
const driveId = u => (String(u).match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=)([\w-]{20,})/) || [])[1];
const okId = id => /^[\w-]{10,}$/.test(String(id || ""));
function mediaHTML(m, small) {
  if (m.type === "image") {
    const src = m.src && /^data:image\//.test(m.src) ? m.src : okId(m.fileId) ? `https://drive.google.com/thumbnail?id=${m.fileId}&sz=w${small ? 600 : 1600}` : "";
    const full = okId(m.fileId) ? `https://drive.google.com/file/d/${m.fileId}/view` : "";
    return src ? (full && !small ? `<a href="${full}" target="_blank" rel="noopener noreferrer"><img class="mimg" src="${esc(src)}" alt="${esc(m.name || "사진")}" loading="lazy"></a>` : `<img class="mimg" src="${esc(src)}" alt="${esc(m.name || "사진")}" loading="lazy">`) : "";
  }
  const yt = m.type === "link" ? ytId(m.url) : "", dv = m.type === "video" && okId(m.fileId) ? m.fileId : m.type === "link" ? driveId(m.url) : "";
  if (small) return `<div class="mph">▶</div>`;
  if (yt) return `<div class="mvid"><iframe src="https://www.youtube.com/embed/${yt}" allowfullscreen loading="lazy" title="영상"></iframe></div>`;
  if (dv) return `<div class="mvid"><iframe src="https://drive.google.com/file/d/${dv}/preview" allow="autoplay" allowfullscreen loading="lazy" title="영상"></iframe></div>`;
  if (m.type === "link" && safeLink(m.url)) return `<a class="btn g" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">🔗 ${esc(m.name || m.url)}</a>`;
  return "";
}
const fmtBody = t => esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
  .split("\n").map(l => /^\s*(※|주의|!)/.test(l) ? `<span class="hl">${l}</span>` : l).join("<br>");
VIEWS.manuals = () => {
  const m = manOpen && DB.data.manuals.find(x => x.id === manOpen);
  if (m) {
    const media = m.media || [];
    return `<div class="row" style="margin-bottom:10px"><button class="btn g s" id="manBack">← 목록</button><span class="sp"></span><button class="btn y s" data-medit="${m.id}">✏️ 고치기</button><button class="x adm inline" data-mdel="${m.id}">🗑️ 삭제</button></div>
    <div class="card man-doc"><span class="chip k-${kindOf(m.category)[0]}">${esc(m.category || "기타")}</span>
      <h2 style="margin:8px 0 2px">${esc(m.title)}</h2>
      <div class="muted">✍️ ${esc(m.author || "-")} · ${esc(m.updated || m.date)}${m.updated && m.updated !== m.date ? " 수정" : ""}</div>
      ${m.body ? `<div class="man-body">${fmtBody(m.body)}</div>` : ""}
      ${media.length ? `<div class="man-media">${media.map(x => mediaHTML(x)).join("")}</div>` : ""}
    </div>`;
  }
  const q = manQ.trim().toLowerCase();
  const list = DB.data.manuals.filter(x => (!manCat || x.category === manCat) && (!q || [x.title, x.body, x.author].join(" ").toLowerCase().includes(q)))
    .sort((a, b) => (b.updated || b.date || "").localeCompare(a.updated || a.date || ""));
  return `<h2>📖 업무매뉴얼</h2>
  <p class="lead">선배들이 남기는 장비 사용법·업무 노하우입니다. 사진·영상·설명을 <span class="hl">누구나 올릴 수 있어요</span>.</p>
  <div class="row" style="margin-bottom:10px"><input id="manQ" type="search" placeholder="매뉴얼 검색 (예: 마이크, 프리미어)" value="${esc(manQ)}" style="max-width:320px"><span class="sp"></span><button class="btn c" id="manAdd">＋ 매뉴얼 올리기</button></div>
  <div class="tabs2" style="flex-wrap:wrap">${["", ...MAN_CATS].map(c => `<button data-mc="${c}" class="${manCat === c ? "on" : ""}">${c || "전체"} ${DB.data.manuals.filter(x => !c || x.category === c).length}</button>`).join("")}</div>
  ${list.length ? `<div class="man-grid">${list.map(x => { const cover = (x.media || []).find(y => y.type === "image") || (x.media || [])[0];
    return `<button class="man-card" data-mopen="${x.id}">${cover ? `<div class="man-cover">${mediaHTML(cover, true)}</div>` : `<div class="man-cover none">📖</div>`}
      <div class="man-info"><span class="chip">${esc(x.category || "기타")}</span><b>${esc(x.title)}${nb(x.id)}</b><small>${esc(x.author || "")} · ${esc(x.updated || x.date)}${(x.media || []).length ? ` · 자료 ${(x.media || []).length}` : ""}</small></div></button>`; }).join("")}</div>`
    : `<div class="empty">${q || manCat ? "찾는 매뉴얼이 없습니다" : "아직 올라온 매뉴얼이 없습니다. 첫 매뉴얼을 올려 주세요!"}</div>`}`;
};
VIEWS.manuals.bind = v => {
  $("#manBack", v)?.addEventListener("click", () => { manOpen = ""; render(); });
  $$("[data-mopen]", v).forEach(b => b.onclick = () => { manOpen = b.dataset.mopen; render(); window.scrollTo(0, 0); });
  $$("[data-mc]", v).forEach(b => b.onclick = () => { manCat = b.dataset.mc; render(); });
  const q = $("#manQ", v); if (q) q.oninput = () => { manQ = q.value; const pos = q.selectionStart; render(); const n = $("#manQ"); n.focus(); n.setSelectionRange(pos, pos); };
  $("#manAdd", v)?.addEventListener("click", () => manualForm(null));
  $$("[data-medit]", v).forEach(b => b.onclick = () => manualForm(DB.data.manuals.find(x => x.id === b.dataset.medit)));
  $$("[data-mdel]", v).forEach(b => b.onclick = () => ask("이 매뉴얼을 삭제할까요?").then(ok => ok && run(async () => { await DB.del("manuals", b.dataset.mdel); manOpen = ""; render(); }, "삭제했습니다")));
};
// 사진은 올리기 전에 크기를 줄여서(가로 최대 1600px) 빠르게 올라가게 함
function resizeImage(file, max, q) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", q)); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("사진을 읽을 수 없습니다 (" + file.name + ")")); };
    img.src = url;
  });
}
const fileToDataURL = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error("파일을 읽을 수 없습니다")); r.readAsDataURL(f); });
const MAX_VIDEO_MB = 25;
async function uploadOne(file) {
  if (/^image\//.test(file.type)) {
    const dataUrl = await resizeImage(file, REMOTE ? 1600 : 800, REMOTE ? 0.85 : 0.7);
    if (!REMOTE) return { type: "image", src: dataUrl, name: file.name };
    const j = await DB.call({ action: "upload", name: file.name.replace(/\.\w+$/, "") + ".jpg", mime: "image/jpeg", data: dataUrl.split(",")[1] });
    return { type: "image", fileId: j.id, name: file.name };
  }
  if (/^video\//.test(file.type)) {
    if (!REMOTE) throw new Error("체험 모드에서는 영상 파일을 올릴 수 없습니다 (영상 링크는 가능)");
    if (file.size > MAX_VIDEO_MB * 1048576) throw new Error(`영상이 ${MAX_VIDEO_MB}MB보다 큽니다. 유튜브(일부 공개)에 올리고 링크로 넣어 주세요`);
    const d = await fileToDataURL(file);
    const j = await DB.call({ action: "upload", name: file.name, mime: file.type, data: d.split(",")[1] });
    return { type: "video", fileId: j.id, name: file.name };
  }
  throw new Error("사진이나 영상 파일만 올릴 수 있습니다 (" + file.name + ")");
}
function manualForm(m) {
  let media = (m?.media || []).slice();
  openDialog(`<h3>${m ? "매뉴얼 고치기" : "매뉴얼 올리기"}</h3>
    <div class="form"><label class="f" style="max-width:150px">분류<select name="category">${MAN_CATS.map(c => `<option ${m?.category === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>
    <label class="f" style="flex:2">제목<input name="title" required placeholder="예: 메인 오디오 믹서 켜는 순서" value="${esc(m?.title)}"></label></div>
    <label class="f">설명<textarea name="body" rows="7" placeholder="순서대로 적어 주세요.&#10;1. ...&#10;2. ...&#10;※ 로 시작하는 줄은 형광펜으로 강조됩니다.">${esc(m?.body)}</textarea></label>
    <div><div class="muted" style="font-weight:700">사진·영상</div>
      <div id="mList" class="m-list"></div>
      <div class="row" style="margin-top:6px"><label class="btn g s" style="cursor:pointer">📷 사진·영상 파일 추가<input type="file" id="mFile" accept="image/*,video/*" multiple hidden></label>
      <input id="mLink" type="url" placeholder="유튜브·구글드라이브 영상 링크" style="flex:1;min-width:180px"><button type="button" class="btn g s" id="mLinkAdd">링크 추가</button></div>
      <div class="muted" style="font-size:12px;margin-top:4px">사진은 자동으로 크기를 줄여 올립니다. 영상 파일은 ${MAX_VIDEO_MB}MB까지, 긴 영상은 유튜브(일부 공개) 링크로 넣어 주세요.</div>
      <div id="mMsg" class="muted" style="font-size:13px;margin-top:4px"></div></div>
    <label class="f">작성자<select name="author">${memberOptions((m?.author || "").split(" ")[0])}</select></label>`,
    async (fd, f) => {
      if ($("#mMsg", f).dataset.busy) { toast("파일을 올리는 중입니다. 잠시 기다려 주세요"); return false; }
      if (!fd.title.trim()) { toast("제목을 적으세요"); return false; }
      if (!fd.body.trim() && !media.length) { toast("설명이나 사진·영상을 하나 이상 넣으세요"); return false; }
      const who = memberBySid(fd.author);
      await DB.save("manuals", { date: today(), ...(m || {}), category: fd.category, title: fd.title.trim(), body: fd.body, author: who ? `${who.sid} ${who.name}` : (m?.author || ""), updated: today(), media });
      manOpen = m ? m.id : ""; render(); toast("매뉴얼을 저장했습니다");
    });
  const f = $("#dlgForm"), msg = $("#mMsg", f);
  const draw = () => { $("#mList", f).innerHTML = media.map((x, i) => `<div class="m-item">${x.type === "image" ? mediaHTML(x, true) : `<div class="mph">${x.type === "video" ? "🎬" : "🔗"}</div>`}<span>${esc(x.name || x.url || "")}</span><button type="button" class="x" data-rm="${i}">✕</button></div>`).join("");
    $$("[data-rm]", f).forEach(b => b.onclick = () => { media.splice(+b.dataset.rm, 1); draw(); }); };
  $("#mFile", f).onchange = async e => {
    const files = [...e.target.files]; e.target.value = "";
    msg.dataset.busy = "1"; msg.style.color = "";
    const fails = [];
    for (let i = 0; i < files.length; i++) {
      msg.textContent = `⏳ 올리는 중… (${i + 1}/${files.length}) ${files[i].name}`;
      try { media.push(await uploadOne(files[i])); draw(); } catch (err) { fails.push(err.message); }
    }
    delete msg.dataset.busy;
    if (fails.length) { msg.style.color = "var(--coral)"; msg.textContent = `⚠️ ${fails.length}개를 올리지 못했습니다: ${fails[0]}`; }
    else msg.textContent = files.length ? "✅ 올리기 완료" : "";
  };
  $("#mLinkAdd", f).onclick = () => { const u = $("#mLink", f).value.trim();
    if (!safeLink(u)) return toast("https:// 로 시작하는 링크를 넣으세요");
    media.push({ type: "link", url: u, name: ytId(u) ? "유튜브 영상" : driveId(u) ? "드라이브 영상" : u }); $("#mLink", f).value = ""; draw(); };
  draw();
}

// ───── 업무 기록
let taskMonth = today().slice(0, 7), taskTab = "list";
VIEWS.tasks = () => {
  const tabs = `<div class="tabs2"><button data-tab="list" class="${taskTab === "list" ? "on" : ""}">업무 목록</button><button data-tab="stat" class="${taskTab === "stat" ? "on" : ""}">부원별 동원 횟수</button></div>`;
  if (taskTab === "stat") {
    const all = DB.data.tasks;
    const rows = members(true).map(m => { const mine = all.filter(t => (t.roster || []).some(r => String(r.sid) === String(m.sid)));
      const me = t => t.roster.find(r => String(r.sid) === String(m.sid));
      return { m, n: mine.length, skip: mine.filter(t => me(t).skip).length, miss: mine.filter(t => me(t).miss).length }; }).sort((a, b) => b.n - a.n);
    const max = Math.max(1, ...rows.map(r => r.n));
    return `<h2>🎬 업무 기록</h2>${tabs}<div class="card"><h3>전체 기간 누적</h3><div class="tw"><table><tr><th>학번</th><th>이름</th><th class="n">동원</th><th class="n">방과후 빠짐</th><th class="n">수업 빠짐</th><th class="hide-m" style="width:34%"></th></tr>
      ${rows.map(r => `<tr><td>${esc(r.m.sid)}</td><td>${esc(r.m.name)}</td><td class="n"><b>${r.n}</b></td><td class="n">${r.skip}</td><td class="n">${r.miss}</td><td class="hide-m"><div style="height:10px;border-radius:9px;background:var(--mint);width:${r.n / max * 100}%"></div></td></tr>`).join("")}</table></div></div>`;
  }
  const list = DB.data.tasks.filter(t => (t.date || "").slice(0, 7) === taskMonth).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const people = list.reduce((s, t) => s + (t.roster || []).length, 0), skips = list.reduce((s, t) => s + (t.roster || []).filter(r => r.skip).length, 0), misses = list.reduce((s, t) => s + (t.roster || []).filter(r => r.miss).length, 0);
  return `<h2>🎬 업무 기록</h2>${tabs}
  <p class="lead">업무가 생기면 먼저 업무만 올리고, 일할 부원은 방송부에서 정해 <b>👥 인원 정하기</b>로 채웁니다. <span class="hl">방과후 빠짐 · 수업 빠짐</span>도 함께 기록합니다.</p>
  <div class="row" style="margin-bottom:12px"><label class="f" style="max-width:180px">월<input type="month" id="tMonth" value="${taskMonth}"></label><span class="sp"></span><button class="btn c" id="tAdd">＋ 업무 기록</button></div>
  <div class="stats"><div class="stat"><small>업무</small><b>${list.length}건</b></div><div class="stat"><small>연인원</small><b>${people}명</b></div><div class="stat"><small>방과후 빠짐</small><b>${skips}명</b></div><div class="stat"><small>수업 빠짐</small><b>${misses}명</b></div></div>
  ${list.map(t => { const r = t.roster || [];
    return `<div class="task"><div class="row"><span class="chip k-${kindOf(t.title)[0]}">${fmtDate(t.date)}${t.time ? " " + esc(t.time) : ""}</span><span class="ttl">${esc(t.title)}${nb(t.id)}</span><span class="sp"></span>
      ${r.length ? `<span class="cnt">${r.length}명</span>` : `<span class="chip st-대기">👥 인원 미정</span>`}${r.filter(x => x.skip).length ? `<span class="chip st-대기">방과후 빠짐 ${r.filter(x => x.skip).length}</span>` : ""}${r.filter(x => x.miss).length ? `<span class="chip k-촬영">수업 빠짐 ${r.filter(x => x.miss).length}</span>` : ""}
      ${r.length ? `<button class="x" data-edit="${t.id}">✏️ 수정</button>` : `<button class="btn y s" data-edit="${t.id}">👥 인원 정하기</button>`}<button class="x adm inline" data-del="${t.id}">🗑️</button></div>
      ${t.place || t.note ? `<div class="muted" style="margin-top:4px">${t.place ? "📍 " + esc(t.place) : ""} ${t.note ? "· " + esc(t.note) : ""}</div>` : ""}
      <div class="roster">${r.map(x => `<span class="chip ${x.skip || x.miss ? "skip" : ""}">${esc(x.sid)} ${esc(x.name)}${x.skip ? " · 🏫 방과후 빠짐" + (afterText(x) ? " " + esc(afterText(x)) : "") : ""}${x.miss ? " · 📚 수업 빠짐 " + esc(missText(x)) : ""}</span>`).join("")}</div></div>`; }).join("") || `<div class="empty">${taskMonth.replace("-", "년 ")}월 기록이 없습니다</div>`}`;
};
VIEWS.tasks.bind = v => {
  $$("[data-tab]", v).forEach(b => b.onclick = () => { taskTab = b.dataset.tab; render(); });
  const m = $("#tMonth", v); if (!m) return;
  m.onchange = () => { taskMonth = m.value || today().slice(0, 7); render(); };
  $("#tAdd", v).onclick = () => taskForm(null);
  $$("[data-edit]", v).forEach(b => b.onclick = () => taskForm(DB.data.tasks.find(t => t.id === b.dataset.edit)));
  $$("[data-del]", v).forEach(b => b.onclick = () => { ask("이 업무 기록을 삭제할까요?").then(ok => ok && run(async () => { await DB.del("tasks", b.dataset.del); render(); }, "삭제했습니다")); });
};
// 교시 (시작~끝)
// 우리 학교 일과: 1~4교시 → 점심시간 → 5~7교시 → 8교시(방과후) → 저녁시간 → 9·10교시(방과후)
const PERIODS = ["1교시", "2교시", "3교시", "4교시", "점심시간", "5교시", "6교시", "7교시", "8교시", "저녁시간", "9교시", "10교시"];
const AFTER = ["8교시", "9교시", "10교시"];
const periodText = (a, b) => !a ? "" : !b || a === b ? a : /교시$/.test(a) && /교시$/.test(b) ? `${a.replace("교시", "")}~${b}` : `${a}~${b}`;
function parsePeriod(t) {
  const [x, y] = String(t || "").split("~").map(v => v.trim());
  if (!x) return ["", ""];
  const a = /^\d+$/.test(x) && /교시$/.test(y || "") ? x + "교시" : x;
  return [a, y || a];
}
function taskForm(t) {
  // 선택 상태: sid → {skip:{name,teacher}|null, miss:{cls,period,subject,teacher}|null}
  const st = Object.fromEntries((t?.roster || []).map(r => [String(r.sid), { skip: r.skip ? { name: r.after?.name || "", teacher: r.after?.teacher || "" } : null, miss: r.miss || null }]));
  const titles = [...new Set(DB.data.schedule.map(s => s.title))];
  let grade = "";
  const pickHTML = () => { const list = members().filter(m => !grade || gradeOf(m) === grade);
    return list.map((m, i) => { const k = String(m.sid), o = st[k], g = gradeOf(m);
      return `${!grade && (i === 0 || gradeOf(list[i - 1]) !== g) ? `<div class="ghead">${g ? g + "학년" : "학년 미지정"}</div>` : ""}
      <div class="pk ${o ? "on" : ""}" data-k="${esc(k)}">
        <label class="pk-top"><input type="checkbox" data-pick ${o ? "checked" : ""}><span class="nm">${esc(m.sid)} ${esc(m.name)}</span></label>
        ${o ? `<div class="pk-opts"><button type="button" class="skip ${o.skip ? "on" : ""}" data-t="skip">방과후 빠짐</button><button type="button" class="skip miss ${o.miss ? "on" : ""}" data-t="miss">수업 빠짐</button></div>
        ${o.skip ? `<div class="miss-f after-f"><input data-a="name" placeholder="방과후 반 이름 (예: 로봇반)" value="${esc(o.skip.name)}"><input data-a="teacher" placeholder="담당 선생님" value="${esc(o.skip.teacher)}"></div>` : ""}
        ${o.miss ? `<div class="miss-f"><input data-m="cls" placeholder="반 (예: 2-3)" value="${esc(o.miss.cls)}"><input data-m="period" placeholder="교시 (예: 5~6교시)" value="${esc(o.miss.period)}"><input data-m="subject" placeholder="과목" value="${esc(o.miss.subject)}"><input data-m="teacher" placeholder="선생님" value="${esc(o.miss.teacher)}"></div>` : ""}` : ""}
      </div>`; }).join("") || `<div class="empty">부원이 없습니다</div>`; };
  openDialog(`<h3>${t ? "업무 기록 수정" : "업무 기록"}</h3>
    <div class="form"><label class="f">날짜<input type="date" name="date" required value="${t?.date || today()}"></label><label class="f">교시<span class="row" style="gap:4px;flex-wrap:nowrap">${(() => { const [a, b] = parsePeriod(t?.time), opts = v => `<option value="">선택</option>` + [...new Set([...PERIODS, ...(v && !PERIODS.includes(v) ? [v] : [])])].map(p => `<option value="${esc(p)}" ${p === v ? "selected" : ""}>${esc(p)}${AFTER.includes(p) ? " (방과후)" : ""}</option>`).join("");
      return `<select name="pFrom">${opts(a)}</select><span>~</span><select name="pTo">${opts(b)}</select>`; })()}</span></label></div>
    <label class="f">업무명<input name="title" list="titleList" required value="${esc(t?.title)}" placeholder="일정에서 고르거나 직접 입력"></label>
    <datalist id="titleList">${titles.map(x => `<option value="${esc(x)}">`).join("")}</datalist>
    <label class="f">장소<input name="place" value="${esc(t?.place)}"></label>
    <div><div class="muted" style="font-weight:700">동원 인원 · <span id="pkCnt"></span> <span style="font-weight:400">(아직 안 정했으면 비워 두고 저장해도 됩니다)</span></div>
    <div class="muted" style="font-size:12px;margin-bottom:6px">이름을 체크한 뒤, 빠지는 게 있으면 '방과후 빠짐'·'수업 빠짐'을 누르세요. 방과후 빠짐은 방과후 반 이름·담당 선생님, 수업 빠짐은 반·교시·과목·선생님을 적습니다.</div>
    <div id="gTabs"></div><div class="pick" id="pick"></div></div>
    <label class="f">메모<input name="note" value="${esc(t?.note)}"></label>`,
    async () => {
      const roster = members(true).filter(m => st[String(m.sid)]).map(m => { const o = st[String(m.sid)];
        return { sid: m.sid, name: m.name, skip: !!o.skip, after: o.skip ? { name: o.skip.name.trim(), teacher: o.skip.teacher.trim() } : null, miss: o.miss ? { cls: o.miss.cls.trim(), period: o.miss.period.trim(), subject: o.miss.subject.trim(), teacher: o.miss.teacher.trim() } : null }; });
      const badA = roster.find(r => r.after && !r.after.name && !r.after.teacher);
      if (badA) { toast(`${badA.name}: 방과후 반 이름이나 담당 선생님을 적으세요`); return false; }
      const bad = roster.find(r => r.miss && !r.miss.subject && !r.miss.teacher);
      if (bad) { toast(`${bad.name}: 수업 빠짐의 과목이나 선생님을 적으세요`); return false; }
      const fd = Object.fromEntries(["date", "title", "place", "note"].map(n => [n, $(`#dlgForm [name=${n}]`).value.trim()]));
      const pf = $("#dlgForm [name=pFrom]").value, pt = $("#dlgForm [name=pTo]").value;
      if (pf && pt && PERIODS.indexOf(pt) >= 0 && PERIODS.indexOf(pf) > PERIODS.indexOf(pt)) { toast("끝 교시가 시작 교시보다 앞입니다"); return false; }
      fd.time = periodText(pf || pt, pt || pf);
      await DB.save("tasks", { ...(t || {}), ...fd, roster }); render(); toast("업무를 기록했습니다");
    });
  const f = $("#dlgForm"), box = $("#pick", f);
  const pF = $("[name=pFrom]", f), pT = $("[name=pTo]", f);
  pF.onchange = () => { if (!pT.value || PERIODS.indexOf(pT.value) < PERIODS.indexOf(pF.value)) pT.value = pF.value; };
  const draw = () => {
    $("#gTabs", f).innerHTML = gradeTabs(grade, "data-tg");
    $$("[data-tg]", f).forEach(b => b.onclick = e => { e.preventDefault(); grade = b.dataset.tg; draw(); });
    box.innerHTML = pickHTML();
    const v = Object.values(st);
    $("#pkCnt", f).textContent = `${v.length}명 선택 · 방과후 빠짐 ${v.filter(o => o.skip).length}명 · 수업 빠짐 ${v.filter(o => o.miss).length}명`;
  };
  box.addEventListener("change", e => { const c = e.target.closest("[data-pick]"); if (!c) return; const k = c.closest(".pk").dataset.k;
    if (c.checked) st[k] = { skip: null, miss: null }; else delete st[k]; draw(); });
  box.addEventListener("click", e => { const b = e.target.closest("[data-t]"); if (!b) return; e.preventDefault(); const k = b.closest(".pk").dataset.k, o = st[k];
    if (b.dataset.t === "skip") o.skip = o.skip ? null : { name: "", teacher: "" };
    else o.miss = o.miss ? null : { cls: clsOf(k), period: "", subject: "", teacher: "" };
    draw(); const pk = box.querySelector(`.pk[data-k="${CSS.escape(k)}"]`);
    if (o.miss && b.dataset.t === "miss") pk?.querySelector("[data-m=period]")?.focus();
    if (o.skip && b.dataset.t === "skip") pk?.querySelector("[data-a=name]")?.focus(); });
  box.addEventListener("input", e => { const i = e.target.closest("[data-m],[data-a]"); if (!i) return; const o = st[i.closest(".pk").dataset.k];
    if (i.dataset.m) o.miss[i.dataset.m] = i.value; else o.skip[i.dataset.a] = i.value; });
  draw();
}

// ───── 핸드폰 관리대장 (사용 날짜·사유·선생님 허가만 기록)
let phoneWaitOnly = false, phoneMonth = today().slice(0, 7);
VIEWS.phones = () => {
  let list = DB.data.phones.slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const wait = list.filter(p => p.approved !== "Y");
  list = phoneWaitOnly ? wait : list.filter(p => (p.date || "").slice(0, 7) === phoneMonth);
  return `<h2>📱 핸드폰 사용 관리대장</h2>
  <p class="lead">업무 때문에 핸드폰을 내지 않을 때 <span class="hl">사용 날짜와 사유</span>를 기록하고, 선생님 허가 체크를 받습니다.</p>
  <div class="card"><h3>사용 기록하기</h3><div class="form" id="phForm">
    <label class="f">학생<select name="sid" required>${memberOptions("")}</select></label>
    <label class="f" style="max-width:170px">사용 날짜<input type="date" name="date" value="${today()}"></label>
    <label class="f" style="min-width:200px;flex:2">사용 사유<input name="reason" placeholder="예: 체육대회 사진 촬영, 방송 음원 전송"></label>
    <button class="btn c" id="phAdd">기록</button></div></div>
  <div class="row" style="margin-bottom:10px"><div class="tabs2" style="margin:0"><button data-pw="0" class="${phoneWaitOnly ? "" : "on"}">월별 기록</button><button data-pw="1" class="${phoneWaitOnly ? "on" : ""}">허가 대기 (${wait.length})</button></div>
    ${phoneWaitOnly ? "" : `<input type="month" id="pMonth" value="${phoneMonth}" style="max-width:170px">`}</div>
  <div class="card tw">${list.length ? `<table><tr><th>사용 날짜</th><th>학생</th><th>사유</th><th>선생님 허가</th><th></th></tr>
    ${list.map(p => `<tr><td>${fmtDate(p.date)}</td><td><b>${esc(label(p.sid))}</b>${nb(p.id)}</td><td>${esc(p.reason)}</td>
      <td><button class="apv ${p.approved === "Y" ? "on" : ""}" data-apv="${p.id}" title="선생님만 체크할 수 있습니다">${p.approved === "Y" ? "✔ 허가" : "🔒 미허가"}</button></td>
      <td><button class="x adm inline" data-del="${p.id}">🗑️</button></td></tr>`).join("")}</table>` : `<div class="empty">${phoneWaitOnly ? "허가 대기 중인 기록이 없습니다" : "기록 없음"}</div>`}</div>`;
};
VIEWS.phones.bind = v => {
  $("#phAdd", v).onclick = () => {
    const f = $("#phForm", v), g = n => $(`[name=${n}]`, f).value.trim();
    if (!g("sid")) return toast("학생을 선택하세요");
    if (!g("reason")) return toast("사용 사유를 적으세요");
    run(async () => { await DB.save("phones", { date: g("date") || today(), sid: g("sid"), reason: g("reason"), approved: "" }); render(); }, "기록했습니다");
  };
  $$("[data-apv]", v).forEach(b => b.onclick = async () => {
    const p = DB.data.phones.find(x => x.id === b.dataset.apv), want = p.approved === "Y" ? "" : "Y";
    let pin = "";
    if (!isAdmin() || !REMOTE) {
      pin = await askPin(want ? `${label(p.sid)} 핸드폰 사용을 허가합니다. 선생님 비밀번호를 입력하세요.` : "허가를 취소합니다. 선생님 비밀번호를 입력하세요.");
      if (pin == null) return;
      if (!REMOTE && await sha(pin) !== LOCAL_PIN_HASH) return toast("비밀번호가 맞지 않습니다");
    }
    run(async () => { await DB.save("phones", { ...p, approved: want }, { pin }); render(); }, want ? "허가 체크했습니다" : "허가를 취소했습니다");
  });
  $$("[data-del]", v).forEach(b => b.onclick = () => { ask("이 기록을 삭제할까요?").then(ok => ok && run(async () => { await DB.del("phones", b.dataset.del); render(); }, "삭제했습니다")); });
  $$("[data-pw]", v).forEach(b => b.onclick = () => { phoneWaitOnly = b.dataset.pw === "1"; render(); });
  const pm = $("#pMonth", v); if (pm) pm.onchange = () => { phoneMonth = pm.value || today().slice(0, 7); render(); };
};

// ───── 예산
function budgetCalc() {
  return DB.data.budget.map(b => {
    const reqs = DB.data.requests.filter(r => r.budgetId === b.id);
    const amt = r => num(r.price) * (num(r.qty) || 1);
    const used = reqs.filter(r => r.status === "승인" || r.status === "구매완료").reduce((s, r) => s + amt(r), 0);
    const pend = reqs.filter(r => r.status === "대기").reduce((s, r) => s + amt(r), 0);
    return { ...b, total: num(b.amount), used, pend, left: num(b.amount) - used };
  });
}
function budgetBoard(compact) {
  const rows = budgetCalc();
  if (!rows.length) return compact ? "" : `<div class="board"><h3>📢 예산 현황</h3><div class="muted">등록된 예산 항목이 없습니다.</div></div>`;
  const T = rows.reduce((s, r) => s + r.total, 0), U = rows.reduce((s, r) => s + r.used, 0), P = rows.reduce((s, r) => s + r.pend, 0);
  return `<div class="board">
    <h3>📢 예산 현황 공지 <span class="muted" style="font-family:Pretendard;font-size:12px">${today().replace(/-/g, ".")} 기준</span></h3>
    <div class="muted">현재 남은 예산</div><div class="tot">${won(T - U)}</div>
    <div class="muted" style="font-size:13px">총 ${won(T)} · 사용(승인) ${won(U)}${P ? ` · 승인 대기 ${won(P)}` : ""}</div>
    ${rows.map(r => `<div class="bitem"><div class="row"><b>${esc(r.item)}</b><span class="sp"></span><span class="left ${r.left < r.total * 0.15 ? "low" : ""}">${won(r.left)}</span><span class="muted" style="font-size:12px">/ ${won(r.total)}</span></div>
      <div class="bar"><i class="u" style="width:${Math.min(100, r.used / (r.total || 1) * 100)}%"></i><i class="p" style="width:${Math.min(100, r.pend / (r.total || 1) * 100)}%"></i></div></div>`).join("")}
    <div class="legend"><span><i style="background:var(--coral)"></i>사용</span><span><i style="background:var(--butter)"></i>승인 대기</span><span><i style="background:rgba(255,255,255,.15)"></i>남음</span></div>
    ${compact ? `<a href="#budget" class="btn y s" style="text-decoration:none;display:inline-block;margin-top:12px">예산 사용 요청하기 →</a>` : ""}
  </div>`;
}
let reqFilter = "전체";
VIEWS.budget = () => {
  const rows = budgetCalc();
  let reqs = DB.data.requests.slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  if (reqFilter !== "전체") reqs = reqs.filter(r => r.status === reqFilter);
  const bname = id => DB.data.budget.find(b => b.id === id)?.item || "-";
  return `<h2>💰 예산</h2>
  <p class="lead">물품이 필요하면 <span class="hl">구매 전에</span> 사용 요청을 올립니다. 지도교사 승인 후 구매합니다.</p>
  ${budgetBoard(false)}
  <div class="card adm"><div class="row"><h3 style="margin:0">⚙️ 예산 항목 관리</h3><span class="sp"></span><button class="btn g s" id="bAdd">＋ 항목 추가</button></div>
    <div class="tw" style="margin-top:8px"><table><tr><th>항목</th><th class="n">배정액</th><th class="n">사용</th><th class="n">잔액</th><th>비고</th><th></th></tr>
    ${rows.map(r => `<tr><td>${esc(r.item)}</td><td class="n">${won(r.total)}</td><td class="n">${won(r.used)}</td><td class="n"><b>${won(r.left)}</b></td><td>${esc(r.note)}</td><td><button class="x" data-bedit="${r.id}">✏️</button></td></tr>`).join("")}</table></div></div>
  <div class="card"><h3>📝 예산 사용 요청</h3><div class="form" id="rqForm">
    <label class="f">신청자<select name="sid" required>${memberOptions("")}</select></label>
    <label class="f" style="flex:2;min-width:200px">품목 이름<input name="name" placeholder="예: 무선마이크 배터리"></label>
    <label class="f" style="max-width:140px">가격(1개)<input name="price" inputmode="numeric" placeholder="원"></label>
    <label class="f" style="max-width:90px">수량<input name="qty" inputmode="numeric" value="1"></label>
    <label class="f">예산 항목<select name="budgetId">${DB.data.budget.map(b => `<option value="${esc(b.id)}">${esc(b.item)}</option>`).join("")}</select></label>
    <label class="f" style="flex:2;min-width:220px">용도<input name="purpose" placeholder="어디에 쓰는지"></label>
    <label class="f" style="flex:3;min-width:240px">구매 링크<input name="link" type="url" placeholder="https://"></label>
    <button class="btn c" id="rqAdd">요청 올리기</button></div></div>
  <div class="row" style="margin-bottom:10px"><div class="tabs2" style="margin:0">${["전체", ...SITE.budgetStatuses].map(s => `<button data-rf="${s}" class="${reqFilter === s ? "on" : ""}">${s}${s === "전체" ? "" : " " + DB.data.requests.filter(r => r.status === s).length}</button>`).join("")}</div></div>
  <div class="card tw">${reqs.length ? `<table><tr><th>날짜</th><th>신청자</th><th>품목</th><th class="n">금액</th><th>용도</th><th class="hide-m">항목</th><th>링크</th><th>상태</th></tr>
    ${reqs.map(r => `<tr><td>${fmtDate(r.date)}</td><td>${esc(label(r.sid))}</td><td><b>${esc(r.name)}</b>${nb(r.id)}${num(r.qty) > 1 ? ` <span class="muted">×${esc(r.qty)}</span>` : ""}</td>
      <td class="n">${won(num(r.price) * (num(r.qty) || 1))}</td><td>${esc(r.purpose)}</td><td class="hide-m">${esc(bname(r.budgetId))}</td>
      <td>${/^https?:\/\//i.test(r.link || "") ? `<a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">🔗 열기</a>` : "-"}</td>
      <td>${isAdmin() ? `<select data-st="${r.id}" style="padding:3px 6px;font-size:13px;width:auto">${SITE.budgetStatuses.map(s => `<option ${r.status === s ? "selected" : ""}>${s}</option>`).join("")}</select> <button class="x" data-rdel="${r.id}">🗑️</button>`
        : `<span class="chip st-${esc(r.status)}">${esc(r.status)}</span>`}</td></tr>`).join("")}</table>` : `<div class="empty">요청이 없습니다</div>`}</div>`;
};
VIEWS.budget.bind = v => {
  $$("[data-rf]", v).forEach(b => b.onclick = () => { reqFilter = b.dataset.rf; render(); });
  $("#rqAdd", v).onclick = () => {
    const f = $("#rqForm", v), g = n => $(`[name=${n}]`, f).value.trim();
    if (!g("sid")) return toast("신청자를 선택하세요");
    if (!g("name") || !num(g("price"))) return toast("품목 이름과 가격을 적으세요");
    if (!g("purpose")) return toast("용도를 적으세요");
    if (g("link") && !/^https?:\/\//i.test(g("link"))) return toast("링크는 https:// 로 시작해야 합니다");
    run(async () => { await DB.save("requests", { date: today(), sid: g("sid"), name: g("name"), price: String(num(g("price"))), qty: String(num(g("qty")) || 1), purpose: g("purpose"), link: g("link"), budgetId: g("budgetId"), status: "대기", memo: "" }); render(); }, "요청을 올렸습니다");
  };
  $$("[data-st]", v).forEach(s => s.onchange = () => { const r = DB.data.requests.find(x => x.id === s.dataset.st); run(async () => { await DB.save("requests", { ...r, status: s.value }); render(); }, `'${s.value}'(으)로 바꿨습니다`); });
  $$("[data-rdel]", v).forEach(b => b.onclick = () => { ask("이 요청을 삭제할까요?").then(ok => ok && run(async () => { await DB.del("requests", b.dataset.rdel); render(); }, "삭제했습니다")); });
  const bForm = b => {
    openDialog(`<h3>${b ? "예산 항목 수정" : "예산 항목 추가"}</h3>
      <label class="f">항목 이름<input name="item" required value="${esc(b?.item)}"></label>
      <label class="f">배정액(원)<input name="amount" inputmode="numeric" required value="${esc(b?.amount)}"></label>
      <label class="f">비고<input name="note" value="${esc(b?.note)}"></label>
      ${b ? `<button type="button" class="btn g s" id="bDel" style="align-self:flex-start">🗑️ 항목 삭제</button>` : ""}`,
      async fd => { await DB.save("budget", { ...(b || {}), ...fd, amount: String(num(fd.amount)) }); render(); toast("저장했습니다"); });
    if (b) $("#bDel").onclick = () => { if (DB.data.requests.some(r => r.budgetId === b.id)) return toast("이 항목에 연결된 요청이 있어 삭제할 수 없습니다"); ask("예산 항목을 삭제할까요?").then(ok => ok && run(async () => { await DB.del("budget", b.id); render(); }, "삭제했습니다")); };
  };
  $("#bAdd", v).onclick = () => bForm(null);
  $$("[data-bedit]", v).forEach(x => x.onclick = () => bForm(DB.data.budget.find(b => b.id === x.dataset.bedit)));
};

// ───── 수칙
VIEWS.rules = () => `
  <h2>📌 방송부 수칙</h2>
  <p class="lead">방송부원은 아래 수칙을 지켜야 합니다. 위반 시 방송부 내부 징계를 받습니다.</p>
  <div class="alert">
    <div class="jua">🚫 방송실 출입 제한</div>
    <div class="rule" style="border-color:#FFC1BA"><div class="ic" style="background:#fff">🌙</div><div><b><span class="hl">오후 8시 30분 이후</span> 방송실 출입 금지</b><p>업무가 남아 있어도 8시 30분 전에 정리하고 퇴실합니다.</p></div></div>
    <div class="rule"><div class="ic" style="background:#fff">🏖️</div><div><b>방학 중 <span class="hl">지도교사 허가 없이</span> 출입 금지</b><p>방학 중 업무가 있으면 사전에 지도교사의 허가를 받고, 허가된 시간에만 출입합니다.</p></div></div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>🎙️ 방송실 이용</h3>
      <div class="rule"><div class="ic">🔒</div><div><b>방송부원 외 출입 금지</b><p>친구 등 외부 학생을 데려오지 않습니다.</p></div></div>
      <div class="rule"><div class="ic">🎛️</div><div><b>장비는 업무 용도로만</b><p>사적 사용·무단 반출 금지. 사용 후 제자리에 정리합니다.</p></div></div>
      <div class="rule"><div class="ic">⚡</div><div><b>고장·파손은 <span class="ul">즉시 보고</span></b><p>숨기거나 임의로 수리하지 않습니다.</p></div></div>
      <div class="rule"><div class="ic">🥤</div><div><b>장비 주변 음식물 금지</b><p>방송실 안에서 음식물을 먹지 않습니다.</p></div></div>
      <div class="rule"><div class="ic">💡</div><div><b>마지막 퇴실자는 점검</b><p>장비 전원, 조명, 냉난방기를 끄고 문을 잠급니다.</p></div></div>
    </div>
    <div class="card"><h3>📋 업무·생활</h3>
      <div class="rule"><div class="ic">⏰</div><div><b>배정된 업무 시간 엄수</b><p>못 오게 되면 <span class="hl">미리</span> 국장과 지도교사에게 알립니다.</p></div></div>
      <div class="rule"><div class="ic">📝</div><div><b>방과후 빠짐은 업무 기록에 남기기</b><p>업무로 방과후를 빠지면 업무 기록에 '방과후 빠짐'을 표시합니다.</p></div></div>
      <div class="rule"><div class="ic">📱</div><div><b>핸드폰은 관리대장 기록 후 사용</b><p>업무로 핸드폰을 내지 않을 때는 사용 날짜와 사유를 기록하고 선생님 허가를 받습니다.</p></div></div>
      <div class="rule"><div class="ic">💳</div><div><b>예산은 승인 후 구매</b><p>사용 요청 → 지도교사 승인 → 구매. 승인 없이 산 물품은 처리하지 않습니다.</p></div></div>
      <div class="rule"><div class="ic">🤝</div><div><b>부원 간 존중</b><p>폭언·따돌림·업무 떠넘기기를 하지 않습니다.</p></div></div>
    </div>
  </div>
  <div class="card"><h3>⚠️ 주요 위반사항</h3>
    <ul class="vio">
      <li><span class="hl">오후 8시 30분 이후 출입</span>, <span class="hl">방학 중 무단 출입</span></li>
      <li>무단 불참·무단 지각 등 배정 업무 이탈</li>
      <li>장비의 사적 사용·무단 반출, 고장·파손 미보고</li>
      <li>관리대장 기록이나 선생님 허가 없는 핸드폰 사용</li>
      <li>승인받지 않은 예산 사용</li>
      <li>방송부원이 아닌 사람의 출입 허용</li>
      <li>부원에 대한 폭언·괴롭힘</li>
    </ul></div>
  <div class="card"><h3>⚖️ 방송부 내부 징계</h3>
    <p class="muted" style="margin-top:-4px">위반 횟수와 정도에 따라 단계적으로 적용합니다.</p>
    <div class="steps">
      <div class="step"><span class="lv">1단계</span><b>경고</b><small>지도교사·국장의 주의 및 기록</small></div>
      <div class="step"><span class="lv">2단계</span><b>경위서 제출</b><small>위반 경위 작성 및 재발 방지 다짐</small></div>
      <div class="step"><span class="lv">3단계</span><b>업무·출입 정지</b><small>일정 기간 방송 업무 배제 및 방송실 출입 정지</small></div>
      <div class="step"><span class="lv">최대</span><b>방송부 해고(제명)</b><small>방송부원 자격 상실</small></div>
    </div>
    <p style="margin:14px 0 0"><span class="star"></span><span class="hl">중대한 위반</span>은 단계와 관계없이 바로 <b>방송부 해고(제명)</b>까지 할 수 있습니다.</p>
    <p class="muted" style="margin:6px 0 0">학교생활규정에 해당하는 위반은 학교 규정에 따라 별도로 처리될 수 있습니다.</p>
  </div>`;

// ───── 부원
let memGrade = "";
VIEWS.members = () => {
  const list = members(true).filter(m => !memGrade || gradeOf(m) === memGrade).sort((a, b) => (gradeOf(a) || "9").localeCompare(gradeOf(b) || "9") || String(a.sid).localeCompare(String(b.sid), "ko", { numeric: true }));
  return `<h2>👥 부원 명단</h2>
  <p class="lead">출석·업무·핸드폰·예산 기록은 이 명단의 학번으로 연결됩니다.새로 들어온 부원은 직접 등록하고, 역할이 바뀌면 ✏️로 고쳐 주세요.</p>
  <div class="row" style="margin-bottom:12px">${gradeTabs(memGrade, "data-mg")}<span class="sp"></span><button class="btn g" id="mBulk">📋 여러 명 붙여넣기</button><button class="btn c" id="mAdd">＋ 부원 추가</button></div>
  <div class="card tw">${list.length ? `<table><tr><th>학년</th><th>학번</th><th>이름</th><th>역할</th><th>상태</th><th class="hide-m">메모</th><th></th></tr>
    ${list.map(m => `<tr style="${m.active === "N" ? "opacity:.5" : ""}"><td><span class="chip g${gradeOf(m)}">${gradeOf(m) ? gradeOf(m) + "학년" : "-"}</span></td><td>${esc(m.sid)}</td><td><b>${esc(m.name)}</b>${nb(m.id)}</td><td>${esc(m.role)}</td><td>${m.active === "N" ? "활동 종료" : "활동 중"}</td><td class="hide-m">${esc(m.memo)}</td>
      <td><button class="x" data-medit="${m.id}">✏️</button></td></tr>`).join("")}</table>` : `<div class="empty">등록된 부원이 없습니다</div>`}</div>`;
};
VIEWS.members.bind = v => {
  const form = m => {
    openDialog(`<h3>${m ? "부원 수정" : "부원 추가"}</h3>
      <div class="form"><label class="f">학번<input name="sid" required value="${esc(m?.sid)}"></label><label class="f">이름<input name="name" required value="${esc(m?.name)}"></label></div>
      <label class="f">학년<select name="grade">${GRADES.map(g => `<option value="${g}" ${gradeOf(m || {}) === g ? "selected" : ""}>${g}학년</option>`).join("")}</select></label>
      <label class="f">역할<select name="role"><option value="">선택</option>${[...new Set([...SITE.roles, ...(m?.role && !SITE.roles.includes(m.role) ? [m.role] : [])])].map(r => `<option ${m?.role === r ? "selected" : ""}>${esc(r)}</option>`).join("")}</select></label>
      <label class="f">상태<select name="active"><option value="Y">활동 중</option><option value="N" ${m?.active === "N" ? "selected" : ""}>활동 종료 (명단에서 숨김, 기록은 유지)</option></select></label>
      <label class="f">메모<input name="memo" value="${esc(m?.memo)}"></label>`,
      async fd => {
        if (DB.data.members.some(x => String(x.sid) === fd.sid.trim() && x.id !== m?.id)) { toast("같은 학번이 이미 있습니다"); return false; }
        await DB.save("members", { ...(m || {}), ...fd, sid: fd.sid.trim(), name: fd.name.trim() }); render(); toast("저장했습니다");
      });
  };
  $$("[data-mg]", v).forEach(b => b.onclick = () => { memGrade = b.dataset.mg; render(); });
  $("#mAdd", v)?.addEventListener("click", () => form(null));
  $$("[data-medit]", v).forEach(b => b.onclick = () => form(DB.data.members.find(m => m.id === b.dataset.medit)));
  $("#mBulk", v)?.addEventListener("click", () => openDialog(`<h3>여러 명 붙여넣기</h3>
    <p class="muted" style="margin:0">한 줄에 한 명씩 <b>학번 이름 역할</b> 순서로 붙여넣으세요. 역할: ${SITE.roles.join(", ")}. 학년은 학번 첫 자리로 자동 지정됩니다. (엑셀에서 복사해도 되고, 역할은 생략 가능)</p>
    <textarea name="txt" rows="8" placeholder="10101 홍길동 아나운서&#10;10102 김철수"></textarea>`,
    async fd => {
      const recs = fd.txt.split(/\n/).map(l => l.trim().split(/[\t ,]+/)).filter(a => a.length >= 2 && a[0])
        .filter(a => !DB.data.members.some(x => String(x.sid) === a[0]))
        .map(a => ({ id: uid(), sid: a[0], grade: gradeOf({ sid: a[0] }), name: a[1], role: SITE.roles.includes(a.slice(2).join(" ")) ? a.slice(2).join(" ") : "", active: "Y", memo: "" }));
      if (!recs.length) { toast("추가할 새 부원이 없습니다"); return false; }
      await DB.saveMany("members", recs); render(); toast(`${recs.length}명 추가했습니다`);
    }));
};

// ───── 검색
let query = "";
VIEWS.search = () => {
  const q = query.trim().toLowerCase();
  if (!q) return `<h2>🔍 검색</h2><div class="empty">위 검색창에 업무명, 부원 이름·학번, 물품 이름을 입력하세요.</div>`;
  const has = (...v) => v.join(" ").toLowerCase().includes(q);
  const mark = t => esc(t).replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), m => `<mark>${m}</mark>`);
  const g = [
    ["📅 일정", "schedule", DB.data.schedule.filter(s => has(s.title, s.date, s.owner, s.note)).map(s => `<b>${mark(s.title)}</b> <span class="muted">${+s.month ? s.month + "월" : "상시"}${s.owner ? " · 담당 " + mark(s.owner) : ""}${s.done === "Y" ? " · ✅ 완료" : ""}</span>`)],
    ["🎬 업무기록", "tasks", DB.data.tasks.filter(t => has(t.title, t.place, t.note, ...(t.roster || []).map(r => r.sid + " " + r.name + " " + missText(r) + " " + afterText(r)))).map(t => `<b>${mark(t.title)}</b> <span class="muted">${fmtDate(t.date)} · ${(t.roster || []).length}명</span><div class="muted">${(t.roster || []).map(r => mark(r.sid + " " + r.name) + (r.skip ? "★" : "")).join(", ")}</div>`)],
    ["👥 부원", "members", DB.data.members.filter(m => has(m.sid, m.name, m.role)).map(m => `<b>${mark(m.sid + " " + m.name)}</b> <span class="muted">${esc(m.role)}${m.active === "N" ? " · 활동 종료" : ""}</span>`)],
    ["📺 영상송출", "videos", DB.data.videos.filter(x => has(x.title, x.period, x.note, x.date)).map(x => `<b>${mark(x.title || "영상송출")}</b> <span class="muted">${fmtDate(x.date)} ${esc(x.period)}${x.done === "Y" ? " · ✅ 송출 완료" : ""}</span>`)],
    ["📖 업무매뉴얼", "manuals", DB.data.manuals.filter(x => has(x.title, x.body, x.author, x.category)).map(x => `<b>${mark(x.title)}</b> <span class="muted">${esc(x.category)} · ${esc(x.author || "")}</span>`)],
    ["📱 핸드폰", "phones", DB.data.phones.filter(p => has(label(p.sid), p.reason)).map(p => `<b>${mark(label(p.sid))}</b> <span class="muted">${fmtDate(p.date)} · ${mark(p.reason)} · ${p.approved === "Y" ? "✔ 허가" : "허가 대기"}</span>`)],
    ["💰 예산요청", "budget", DB.data.requests.filter(r => has(r.name, r.purpose, label(r.sid))).map(r => `<b>${mark(r.name)}</b> <span class="muted">${won(num(r.price) * (num(r.qty) || 1))} · ${mark(label(r.sid))} · ${esc(r.status)}</span>`)]
  ].filter(x => x[2].length);
  return `<h2>🔍 '${esc(query)}' 검색 결과</h2>
  ${g.map(([t, v, hits]) => `<div class="card"><div class="row"><h3 style="margin:0">${t} <span class="muted">${hits.length}건</span></h3><span class="sp"></span><a class="btn g s" href="#${v}" style="text-decoration:none">탭으로 →</a></div>
    ${hits.slice(0, 30).map(h => `<div class="hit">${h}</div>`).join("")}</div>`).join("") || `<div class="empty">검색 결과가 없습니다</div>`}`;
};

// ───────── 새 글 N 표시 (이 기기 기준) ─────────
// 탭을 열면 그 탭의 기록을 '본 것'으로 저장하고, 다음에 새로 생긴 기록이 있으면 메뉴에 N을 띄움
const TAB_COLS = { schedule: ["schedule"], videos: ["videos"], attend: ["attendance"], tasks: ["tasks"], phones: ["phones"], budget: ["requests", "budget"], manuals: ["manuals"], members: ["members"] };
const sig = (col, x) => col === "manuals" ? x.id + "@" + (x.updated || "") : String(x.id);
let seen = store.get("bc-seen", null), fresh = new Set();
function seenReady() {
  if (!DB.role || !DB.loaded) return false;
  if (!seen) { seen = {}; COLS.forEach(c => seen[c] = DB.data[c].map(x => sig(c, x))); store.set("bc-seen", seen); } // 처음 연 기기는 모두 본 것으로
  COLS.forEach(c => { if (!seen[c]) seen[c] = DB.data[c].map(x => sig(c, x)); });
  return true;
}
const unseen = c => { const S = new Set(seen[c] || []); return DB.data[c].filter(x => !S.has(sig(c, x))); };
function markSeen(name) {
  if (!TAB_COLS[name] || !seenReady()) return;
  TAB_COLS[name].forEach(c => { unseen(c).forEach(x => fresh.add(String(x.id))); seen[c] = DB.data[c].map(x => sig(c, x)); });
  store.set("bc-seen", seen);
}
function updateNav() {
  const ok = seenReady();
  $$("#nav a").forEach(a => { const cols = TAB_COLS[a.dataset.v]; let b = a.querySelector(".nbadge");
    const n = ok && cols ? cols.reduce((s, c) => s + unseen(c).length, 0) : 0;
    if (n && !b) { b = document.createElement("i"); b.className = "nbadge"; b.textContent = "N"; a.appendChild(b); }
    if (!n && b) b.remove();
    if (b) b.title = `새 기록 ${n}건`; });
}
const nb = id => fresh.has(String(id)) ? `<i class="newb">N</i>` : "";

// ───────── 화면 전환 ─────────
const OPEN_VIEWS = ["rules"];
function current() { const h = location.hash.slice(1); return VIEWS[h] ? h : "home"; }
function render() {
  const name = current(), v = $("#view");
  $$("#nav a").forEach(a => a.classList.toggle("on", a.dataset.v === name));
  document.body.classList.toggle("admin", isAdmin());
  if (REMOTE && !DB.role && !OPEN_VIEWS.includes(name)) {
    v.innerHTML = `<div class="card lock">${MASCOT.duo("lock-art")}<h2 style="justify-content:center">방송부원 전용</h2>
      <p class="muted">기록을 보려면 지도교사에게 받은 <b>방송부 키</b>를 입력하세요.</p>
      <button class="btn c" id="lockKey">🔑 키 입력</button><p style="margin-top:18px"><a href="#rules">📌 방송부 수칙은 누구나 볼 수 있습니다 →</a></p></div>`;
    $("#lockKey").onclick = askKey; return;
  }
  markSeen(name);
  v.innerHTML = VIEWS[name]();
  updateNav();
  VIEWS[name].bind?.(v);
}
function updateTop() {
  const b = $("#keyBtn"), l = $("#keyLabel");
  b.classList.toggle("on", !!DB.role);
  l.textContent = !REMOTE ? "체험 모드" : DB.role === "admin" ? "지도교사" : DB.role === "member" ? "부원" : "키 입력";
  const all = COLS.flatMap(c => DB.data[c]).length;
  $("#foot").innerHTML = `${esc(SITE.title)} · ${!REMOTE ? "체험 모드(이 브라우저에 저장)" : DB.role ? "구글 시트에 저장 · 불러온 시각 " + nowHM() : "잠김"}${all && DB.role ? ` · 기록 ${all}건` : ""}`;
  $("#banner").innerHTML = REMOTE ? "" : `<div class="bn"><div>🧪 <b>체험 모드</b> — 구글 시트가 아직 연결되지 않아 <b>이 브라우저에만</b> 저장됩니다. 예시 부원은 지워도 됩니다.</div></div>`;
}
function askKey() {
  if (!REMOTE) return toast("체험 모드에서는 키가 필요 없습니다");
  openDialog(`<h3>🔑 방송부 키</h3><p class="muted" style="margin:0">지도교사에게 받은 키를 입력하세요. 이 기기에 기억됩니다.</p>
    <input name="key" type="password" autocomplete="off" value="">
    ${DB.key ? `<button type="button" class="btn g s" id="logout" style="align-self:flex-start">이 기기에서 키 지우기</button>` : ""}`,
    async fd => {
      DB.key = fd.key.trim(); store.set("bc-key", DB.key);
      try { await DB.load(); await maybeSeed(); toast(DB.role === "admin" ? "지도교사로 접속했습니다" : "부원으로 접속했습니다"); }
      catch (e) { DB.key = ""; store.del("bc-key"); toast(e.message === "bad key" ? "키가 맞지 않습니다 (시트 코드의 키와 다름)" : e.message); updateTop(); render(); return false; }
      updateTop(); render();
    }, "확인");
  const lo = $("#logout"); if (lo) lo.onclick = () => { DB.key = ""; DB.role = null; store.del("bc-key"); $("#dlg").close(); updateTop(); render(); toast("키를 지웠습니다"); };
}
// 구글 시트를 처음 연결했을 때 연간 업무 기본값 채우기
async function maybeSeed() {
  if (REMOTE && isAdmin() && !DB.data.schedule.length && !store.get("bc-seeded", false)) {
    store.set("bc-seeded", true);
    try { await DB.saveMany("schedule", DEFAULT_SCHEDULE.map(([month, title]) => ({ id: uid(), month: String(month), date: "", title, note: "" }))); } catch (e) {}
  }
}
async function refresh(quiet) {
  try {
    await DB.load();
    await maybeSeed();
  } catch (e) { if (!quiet) toast(e.message === "bad key" ? "키가 맞지 않습니다. 다시 입력하세요" : "불러오지 못했습니다: " + e.message); if (e.message === "bad key") { DB.key = ""; store.del("bc-key"); } }
  updateTop(); render();
}

$("#logo").innerHTML = MASCOT.heads("mascot");
$("#siteTitle").textContent = SITE.title; document.title = SITE.title;
$("#keyBtn").onclick = askKey;
$("#searchForm").onsubmit = e => { e.preventDefault(); query = $("#q").value; if (location.hash === "#search") render(); else location.hash = "search"; };
window.addEventListener("hashchange", () => { draftAtt = {}; fresh = new Set(); render(); window.scrollTo(0, 0); });
$("#view").innerHTML = `<div class="empty">불러오는 중…</div>`;
refresh();
