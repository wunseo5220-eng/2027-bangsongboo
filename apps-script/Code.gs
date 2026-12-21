/**
 * 2027 방송부 업무실 — 구글 시트 저장용 Apps Script
 *
 * 1) 아래 두 키를 원하는 문구로 바꾸세요. (이 파일은 구글 시트 안에만 두고 GitHub에는 올리지 않습니다)
 *    - MEMBER_KEY : 부원에게 알려 주는 키 → 보기, 출석·업무·핸드폰 기록, 예산 요청 가능
 *    - ADMIN_KEY  : 지도교사만 아는 키   → 위 기능 + 부원 명단·일정·예산 항목 수정, 요청 승인, 기록 삭제
 * 2) 배포 → 새 배포 → 유형: 웹 앱 / 실행: 나 / 액세스 권한: 모든 사용자 → 배포
 * 3) 나온 웹 앱 주소(…/exec)를 사이트의 config.js 의 API_URL 에 넣기
 */
const MEMBER_KEY = "여기에-부원키";
const ADMIN_KEY  = "여기에-교사키";
// 핸드폰 '선생님 허가' 체크 비밀번호 (부원 키로 접속한 기기에서 선생님이 체크할 때 사용)
const TEACHER_PIN = "1234";

// 시트 이름과 열 구성 (열 제목은 한글, 사이트에서는 오른쪽 영문 이름으로 사용)
const TABLES = {
  members:    { sheet: "부원명단",       cols: [["id","ID"],["grade","학년"],["sid","학번"],["name","이름"],["role","역할"],["active","활동(Y/N)"],["memo","메모"]] },
  schedule:   { sheet: "일정",           cols: [["id","ID"],["month","월(0=상시)"],["date","날짜"],["title","업무"],["owner","담당"],["done","완료(Y)"],["note","메모"]] },
  attendance: { sheet: "출석",           cols: [["id","ID"],["date","날짜"],["sid","학번"],["status","출결"]] },
  tasks:      { sheet: "업무기록",       cols: [["id","ID"],["date","날짜"],["time","시간"],["title","업무명"],["place","장소"],["count","동원인원"],["skipCount","방과후빠짐 인원"],["missCount","수업빠짐 인원"],["rosterText","명단 (★방과후빠짐, [ ]수업빠짐)"],["note","메모"],["roster","명단데이터(수정금지)"]] },
  phones:     { sheet: "핸드폰관리대장", cols: [["id","ID"],["date","날짜"],["sid","학번"],["name","이름"],["reason","사유"],["approved","선생님허가(Y)"]] },
  budget:     { sheet: "예산",           cols: [["id","ID"],["item","항목"],["amount","배정액"],["note","비고"]] },
  videos:     { sheet: "영상송출",       cols: [["id","ID"],["date","날짜"],["period","교시"],["title","구분·제목"],["link","영상링크"],["note","메모"],["done","송출완료(Y)"]] },
  manuals:    { sheet: "업무매뉴얼",     cols: [["id","ID"],["date","작성일"],["updated","수정일"],["category","분류"],["title","제목"],["body","설명"],["author","작성자"],["mediaText","자료 개수"],["media","자료데이터(수정금지)"]] },
  requests:   { sheet: "예산사용요청",   cols: [["id","ID"],["date","날짜"],["sid","신청자학번"],["requester","신청자"],["name","품목"],["price","가격"],["qty","수량"],["purpose","용도"],["link","링크"],["budgetId","예산항목ID"],["status","상태"],["memo","메모"]] }
};
const ADMIN_ONLY = ["schedule", "budget"];   // 부원 명단은 학생도 등록·수정 가능

function roleOf(key) {
  if (key && key === ADMIN_KEY) return "admin";
  if (key && key === MEMBER_KEY) return "member";
  return null;
}
function out(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

// 열은 '제목'으로 찾습니다 → 열 순서가 바뀌거나 예전 열이 남아 있어도 안전
const LAYOUTS = {};
function sheetOf(col) {
  const t = TABLES[col], ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(t.sheet);
  if (!sh) {
    sh = ss.insertSheet(t.sheet);
    sh.getRange(1, 1, 1, t.cols.length).setValues([t.cols.map(c => c[1])]).setFontWeight("bold").setBackground("#FFF2C8");
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1000, t.cols.length).setNumberFormat("@"); // 날짜·학번이 자동 변환되지 않게
  }
  return sh;
}
function layout(col, sh) {
  if (LAYOUTS[col]) return LAYOUTS[col];
  const t = TABLES[col], w = Math.max(sh.getLastColumn(), 1);
  const head = sh.getRange(1, 1, 1, w).getDisplayValues()[0].map(x => String(x).trim());
  const idx = {};
  t.cols.forEach(([k, label]) => {
    let i = head.indexOf(label);
    if (i < 0) { // 새로 생긴 열은 오른쪽 끝에 추가
      i = head.length; head.push(label);
      sh.getRange(1, i + 1).setValue(label).setFontWeight("bold").setBackground("#FFF2C8");
      sh.getRange(1, i + 1, 1000, 1).setNumberFormat("@");
    }
    idx[k] = i;
  });
  return (LAYOUTS[col] = { idx: idx, width: head.length });
}
function objOf(col, L, r) {
  const o = {};
  TABLES[col].cols.forEach(([k]) => o[k] = r[L.idx[k]] == null ? "" : r[L.idx[k]]);
  if (col === "tasks") { try { o.roster = JSON.parse(o.roster || "[]"); } catch (e) { o.roster = []; } }
  if (col === "manuals") { try { o.media = JSON.parse(o.media || "[]"); } catch (e) { o.media = []; } }
  return o;
}
function readAll(col) {
  const sh = sheetOf(col), L = layout(col, sh), n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, L.width).getDisplayValues().filter(r => r[L.idx.id]).map(r => objOf(col, L, r));
}
function prepare(col, rec) {
  const r = Object.assign({}, rec);
  if (col === "tasks") {
    const ro = Array.isArray(r.roster) ? r.roster : [];
    r.count = ro.length;
    r.skipCount = ro.filter(x => x.skip).length;
    r.missCount = ro.filter(x => x.miss).length;
    r.rosterText = ro.map(x => x.sid + " " + x.name + (x.skip ? "★" + (x.after && (x.after.name || x.after.teacher) ? "(방과후: " + [x.after.name, x.after.teacher && x.after.teacher + " 선생님"].filter(Boolean).join(" ") + ")" : "") : "") +
      (x.miss ? " [" + [x.miss.cls && x.miss.cls + "반", x.miss.period, x.miss.subject, x.miss.teacher && x.miss.teacher + " 선생님"].filter(Boolean).join(" ") + "]" : "")).join(", ");
    r.roster = JSON.stringify(ro);
  }
  if (col === "manuals") {
    const md = Array.isArray(r.media) ? r.media.filter(x => x && /^(image|video|link)$/.test(x.type)).map(x => ({ type: x.type, fileId: String(x.fileId || ""), url: String(x.url || ""), name: String(x.name || "").slice(0, 120) })) : [];
    r.mediaText = md.length ? md.length + "개" : "";
    r.media = JSON.stringify(md);
  }
  if (col === "phones" || col === "requests") {
    const m = readAll("members").find(x => String(x.sid) === String(r.sid));
    if (col === "phones") r.name = m ? m.name : (r.name || "");
    if (col === "requests") r.requester = m ? m.name : (r.requester || "");
  }
  return r;
}
function writeRow(col, sh, ri, rec) {
  const L = layout(col, sh), r = prepare(col, rec);
  const row = ri > 0 ? sh.getRange(ri, 1, 1, L.width).getDisplayValues()[0] : new Array(L.width).fill("");
  TABLES[col].cols.forEach(([k]) => row[L.idx[k]] = r[k] == null ? "" : String(r[k]));
  if (ri > 0) sh.getRange(ri, 1, 1, L.width).setValues([row]);
  else sh.getRange(sh.getLastRow() + 1, 1, 1, L.width).setNumberFormat("@").setValues([row]);
}
function rowObj(col, sh, ri) {
  const L = layout(col, sh);
  return objOf(col, L, sh.getRange(ri, 1, 1, L.width).getDisplayValues()[0]);
}
function rowIndexById(sh, id, col) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return -1;
  const c = col ? layout(col, sh).idx.id + 1 : 1;
  const ids = sh.getRange(2, c, n, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) if (ids[i][0] === String(id)) return i + 2;
  return -1;
}

function doGet(e) {
  const role = roleOf(e.parameter.key);
  if (!role) return out({ ok: false, error: "bad key" });
  const data = {};
  Object.keys(TABLES).forEach(c => data[c] = readAll(c));
  return out({ ok: true, role: role, data: data });
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: "잘못된 요청" }); }
  const role = roleOf(body.key);
  if (!role) return out({ ok: false, error: "bad key" });
  if (body.action === "upload") return out(upload(body));
  const col = body.col;
  if (!TABLES[col]) return out({ ok: false, error: "알 수 없는 기록" });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheetOf(col);
    if (body.action === "delete") {
      if (role !== "admin") return out({ ok: false, error: "삭제는 지도교사만 할 수 있습니다" });
      const ri = rowIndexById(sh, body.id, col);
      if (ri > 0) sh.deleteRow(ri);
      return out({ ok: true });
    }
    if (body.action === "save") {
      if (ADMIN_ONLY.indexOf(col) >= 0 && role !== "admin") return out({ ok: false, error: "지도교사만 수정할 수 있습니다" });
      if (col === "phones" && role !== "admin" && body.pin) {
        // 4자리 비밀번호를 여러 번 찍어 보지 못하게: 10분에 5번 틀리면 잠깐 잠금
        const cache = CacheService.getScriptCache(), fails = Number(cache.get("pinFails") || 0);
        if (fails >= 5) return out({ ok: false, error: "비밀번호를 여러 번 틀려 10분 동안 잠겼습니다" });
        if (String(body.pin) !== TEACHER_PIN) { cache.put("pinFails", String(fails + 1), 600); return out({ ok: false, error: "비밀번호가 맞지 않습니다" }); }
      }
      const recs = (body.recs || []).slice(0, 300);
      recs.forEach(rec0 => {
        let rec = Object.assign({}, rec0);
        if (!rec.id) return;
        const ri = rowIndexById(sh, rec.id, col);
        if (col === "videos" && role !== "admin") {
          if (ri < 0) return;           // 부원은 영상을 새로 올릴 수 없음
          const cur = rowObj(col, sh, ri);   // 부원은 '송출완료'만 바꿀 수 있음
          rec = Object.assign(cur, { done: rec.done === "Y" ? "Y" : "" });
        }
        if (col === "phones" && role !== "admin") {
          const cur = ri > 0 ? rowObj(col, sh, ri) : {};
          // 선생님 허가 칸은 비밀번호가 맞을 때만 바뀜
          if (String(body.pin || "") !== TEACHER_PIN) rec.approved = cur.approved || "";
        }
        if (col === "requests" && role !== "admin") {
          if (ri > 0) return;          // 부원은 이미 올린 요청을 고칠 수 없음
          rec.status = "대기";          // 부원이 올린 요청은 항상 '대기'
        }
        writeRow(col, sh, ri, rec);
      });
      return out({ ok: true });
    }
    return out({ ok: false, error: "알 수 없는 동작" });
  } finally {
    lock.releaseLock();
  }
}

// ▶ 처음 한 번: 위 함수 선택 칸에서 authorizeDrive 를 고르고 [실행] → 권한 허용
//   (업무매뉴얼 사진을 드라이브에 저장할 권한을 승인하고, 저장 폴더를 만듭니다)
function authorizeDrive() {
  const f = uploadFolder();
  const test = f.createFile(Utilities.newBlob("ok", "text/plain", "권한확인.txt"));
  test.setTrashed(true);
  Logger.log("드라이브 권한 OK — 폴더: " + f.getName() + " / " + f.getUrl());
}

// 업무매뉴얼 사진·영상 → 구글 드라이브 '방송부 업무매뉴얼 자료' 폴더에 저장
const UPLOAD_TYPES = /^(image\/(jpeg|png|gif|webp)|video\/(mp4|webm|quicktime|x-m4v))$/;
function uploadFolder() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("UPLOAD_FOLDER");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder("방송부 업무매뉴얼 자료");
  props.setProperty("UPLOAD_FOLDER", f.getId());
  return f;
}
function upload(body) {
  // 드라이브 오류가 나도 사이트에 '진짜 이유'가 보이도록 감싸기
  try { return uploadInner(body); }
  catch (e) {
    const m = String(e && e.message || e);
    if (/permission|authoriz|권한/i.test(m)) return { ok: false, error: "드라이브 권한이 없습니다 — 시트 코드에서 authorizeDrive 를 실행해 허용해 주세요" };
    return { ok: false, error: "드라이브 저장 오류: " + m.slice(0, 200) };
  }
}
function uploadInner(body) {
  const mime = String(body.mime || "");
  if (!UPLOAD_TYPES.test(mime)) return { ok: false, error: "사진이나 영상 파일만 올릴 수 있습니다" };
  let bytes;
  try { bytes = Utilities.base64Decode(String(body.data || "")); } catch (e) { return { ok: false, error: "파일을 읽을 수 없습니다" }; }
  if (!bytes.length || bytes.length > 30 * 1024 * 1024) return { ok: false, error: "파일이 너무 큽니다 (30MB 이하)" };
  const name = String(body.name || "자료").replace(/[\\/:*?"<>|]/g, "_").slice(0, 100);
  const file = uploadFolder().createFile(Utilities.newBlob(bytes, mime, name));
  let shared = true;
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { shared = false; }
  return { ok: true, id: file.getId(), shared: shared };
}
