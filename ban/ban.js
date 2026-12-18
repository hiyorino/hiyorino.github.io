// ============================================================
// 番付予想 ban.js (書き直し版)
// 旧版との違いと、更新方法はファイル末尾のコメント参照。
// HTML側の前提は旧版と同じ: #tableBody, #todayInput,
// 宴会の行に class="highlight" を付ける。
// ============================================================

// ---------- JST日付 ----------
function createJSTDate(dateStr) {
return new Date(dateStr + "T00:00:00+09:00");
}
function getTodayJST() {
const now = new Date();
const jst = new Date(now.getTime() + (now.getTimezoneOffset() + 540) * 60000);
return new Date(jst.getFullYear(), jst.getMonth(), jst.getDate());
}
function addDays(date, n) {
const d = new Date(date);
d.setDate(d.getDate() + n);
return d;
}
function formatDate(date) {
return `${date.getMonth() + 1}/${date.getDate()}`;
}

// ============================================================
// 実績 HISTORY
// atwiki (https://w.atwiki.jp/kisaame/pages/17.html) の番付列で
// 新しい行が出たら、1行追加するだけ。古い行は削ってよい。
// 形式: ["開始日", ["番付1", "番付2", "番付3"]]
// - atwiki の「売上:荘園 商会経験」は ["経験","荘園","売上"] と読む。
// (atwiki は3つの番付を「第3:第2 第1」の順に書くことが多い。
// 並びが違っても、3つの組が合っていればよい)
// - 「商会経験」は「経験」、「紹介経験」は「経験」と読む。
// - 宴会の番付2は常に酒坊 (wiki の酒屋/酒家は誤記)。
// - 日付が3日周期から1〜2日ずれていても気にしないこと。
// (2026-10-29/30 など、wiki側の日付の誤記と思われる行がある。
// ここには日付のきれいな行だけ入れてある)
// 1行追加すれば、以下は全部自動で直る:
// ・次の番付 (直近の行の並びから「次に来る番付1」を決める)
// ・経験の場所・第3、家来の孫/商戦
// (直近の同じ番付の行から「次」を決める)
// ・開始日 (直近の行の日から3日ずつ進む)
// ============================================================
const HISTORY = [
["2026-11-18", ["経験", "養生所", "売上"]],
["2026-11-21", ["家来", "孫", "-"]],
["2026-11-24", ["親密", "後継", "-"]],
["2026-11-27", ["宴会", "酒坊", "元宝"]],
["2026-11-30", ["魅力", "護送", "-"]],
["2026-12-03", ["経験", "漢方屋", "百花競艶"]],
["2026-12-06", ["家来", "商戦", "-"]],
["2026-12-09", ["親密", "後継", "-"]],
["2026-12-12", ["宴会", "酒坊", "元宝"]],
["2026-12-15", ["魅力", "護送", "-"]],
["2026-12-18", ["経験", "荘園", "売上"]],
];

// 順序が HISTORY から決められないときの予備 (2026-09-01 以来の順序)
const DEFAULT_ORDER = ["親密", "宴会", "魅力", "経験", "家来"];

// ---------- 番付2/3 の周期 (番付1ごとに独立) ----------
// 経験: 場所は 漢方屋→荘園→養生所→…、第3は 売上→百花競艶→…
// 家来: 孫→商戦→…
// 宴会は酒坊で固定 (ひより確認 2026-12-18。wiki の酒屋/酒家は誤記)
const SUB_CYCLES = {
"経験": [["漢方屋", "荘園", "養生所"], ["売上", "百花競艶"]],
"家来": [["孫", "商戦"]],
};
const FIXED = {
"親密": ["親密", "後継", "-"],
"魅力": ["魅力", "護送", "-"],
"宴会": ["宴会", "酒坊", "元宝"],
};

// ---------- 順序・位相を HISTORY から導く ----------
// anchor 日までの実績だけを使う (未来の行が過去の表示に漏れないように)
function historyUpTo(dateStr) {
return HISTORY.filter(([d]) => d <= dateStr);
}
function buildSuccessor(rows) {
// 直近のペアを優先 (新しい順序への切替・1回だけの例外に追従する)
const next = {};
const prev = {};
for (let i = 0; i + 1 < rows.length; i++) {
const a = rows[i][1][0];
const b = rows[i + 1][1][0];
next[a] = b;
prev[b] = a;
}
// 足りない分は DEFAULT_ORDER で補う
for (let i = 0; i < DEFAULT_ORDER.length; i++) {
const a = DEFAULT_ORDER[i];
const b = DEFAULT_ORDER[(i + 1) % DEFAULT_ORDER.length];
if (!(a in next)) next[a] = b;
if (!(b in prev)) prev[b] = a;
}
return { next, prev};
}
function buildLastSub(rows) {
// 各番付1について、直近の行の番付2/3を覚える
const last = {};
for (const [, entry] of rows) last[entry[0]] = entry.slice();
return last;
}
function nextInCycle(cycle, current) {
const i = cycle.indexOf(current);
return cycle[(i + 1) % cycle.length];
}
function prevInCycle(cycle, current) {
const i = cycle.indexOf(current);
return cycle[(i - 1 + cycle.length) % cycle.length];
}
function makeEntry(type, last, forward) {
if (type in FIXED) return FIXED[type].slice();
const cycles = SUB_CYCLES[type];
const prevEntry = last[type];
const step = forward? nextInCycle: prevInCycle;
// その番付が実績にない場合: 順方向なら周期の先頭、逆方向なら末尾から始める
const cur = (i, fallback) => (prevEntry? prevEntry[i]: fallback);
const first = (c) => (forward? c[c.length - 1]: c[0]);
if (type === "経験") {
return ["経験",
step(cycles[0], cur(1, first(cycles[0]))),
step(cycles[1], cur(2, first(cycles[1])))];
}
if (type === "家来") {
return ["家来", step(cycles[0], cur(1, first(cycles[0]))), "-"];
}
return [type, "-", "-"];
}
// anchor (HISTORYの1行) から n コマ進んだ/戻った番付を返す。
// 途中のコマを順にたどるので、番付2/3 の位相も正しく進む。
function walkFrom(anchorDateStr, anchorEntry, steps) {
const rows = historyUpTo(anchorDateStr);
const { next, prev} = buildSuccessor(rows);
const last = buildLastSub(rows);
last[anchorEntry[0]] = anchorEntry.slice();
let current = anchorEntry.slice();
const forward = steps >= 0;
for (let i = 0; i < Math.abs(steps); i++) {
const type = forward? next[current[0]]: prev[current[0]];
current = makeEntry(type, last, forward);
last[type] = current.slice();
}
return current;
}
// 指定日の属する3日ブロックの開始日と、その番付を返す
function entryForDate(target) {
let anchor = null;
for (const [dateStr, entry] of HISTORY) {
if (createJSTDate(dateStr) <= target) anchor = [dateStr, entry];
}
if (!anchor) anchor = HISTORY[0]; // target が HISTORY より前なら最古の行から戻る
const anchorDate = createJSTDate(anchor[0]);
const diffDays = Math.round((target - anchorDate) / 86400000);
const steps = Math.floor(diffDays / 3);
return {
start: addDays(anchorDate, steps * 3),
entry: walkFrom(anchor[0], anchor[1], steps),
};
}

// ---------- テーブル生成 (HTML側の前提は旧版と同じ) ----------
function generateTable(todayStr) {
const tbody = document.getElementById("tableBody");
tbody.innerHTML = "";
const first = entryForDate(createJSTDate(todayStr));
for (let i = 0; i < 30; i++) {
const start = addDays(first.start, i * 3);
const end = addDays(start, 2);
// 各行の日付から anchor をたどり直す (位相が途中でずれないように)
const currentEntry = entryForDate(start).entry;
const row = document.createElement("tr");
if (currentEntry[0] === "宴会") row.classList.add("highlight");
row.innerHTML = `
<td data-label="開始日">${formatDate(start)}</td>
<td data-label="終了日">${formatDate(end)}</td>
<td data-label="番付1">${currentEntry[0]}</td>
<td data-label="番付2">${currentEntry[1]}</td>
<td data-label="番付3">${currentEntry[2]}</td>
`;
tbody.appendChild(row);
}
}

// ---------- 初期表示 ----------
const todayInput = document.getElementById("todayInput");
const nowJST = getTodayJST();
const yyyy = nowJST.getFullYear();
const mm = String(nowJST.getMonth() + 1).padStart(2, "0");
const dd = String(nowJST.getDate()).padStart(2, "0");
todayInput.value = `${yyyy}-${mm}-${dd}`;
generateTable(todayInput.value);
todayInput.addEventListener("change", () => {
generateTable(todayInput.value);
});

// ============================================================
// 旧版との違い (2026-12-18 時点の検証結果)
// ------------------------------------------------------------
// 旧版は data1/data2/data3 という30行の表を3つ持ち、
// 日付と baseDate から index を計算していた。
// そのため:
// 1. 順序の切替には30行の表を丸ごと書き換える必要があった。
// 実際の切替は「宴会と魅力の入替」「魅力と経験の入替」の
// 1箇所だけなのに、表全体を触るので間違いやすかった。
// 2. baseDate を1日ずらすと index が0か1しか動かず、
// 2026-10-04 のような「番付1は同じで番付2/3だけ
// 5コマ進む」ずれを直せなかった。
// (10/01までは全83行が全項目一致、10/04以降は
// 番付1は24/26一致だが全項目は13/26しか一致しない。
// 12/18 の旧版の予測は 経験/漢方屋/百花競艶 で、
// 実際は 経験/荘園/売上。12/21 の家来も
// 旧版は商戦、実際は孫のはず。)
// 3. 番付データの選択が「今日」基準だったため、
// 日付入力を過去/未来に変えても表が変わらなかった。
//
// 新版は、実績の直近の行だけを頼りにする:
// ・順序は直近の行の並びから、番付2/3は直近の同じ番付の
// 行から、それぞれ「次」を決める。
// ・だから順序の切替も、番付2/3の位相ずれも、
// 新しい行を1行追加するだけで自動で追従する。
// ・過去の行が合っていなくても、未来には影響しない。
//
// パターン化の結果 (atwiki p.17、2026-01-26〜12-18、110行):
// ・基本は3日ごとに 親密→宴会→魅力→経験→家来→… の5周期。
// ・順序の切替は3回だけ:
// 2026-06-16〜07-13: 親密→魅力→宴会→経験→家来
// 2026-08-15〜08-30: 親密→宴会→経験→魅力→家来
// (2026-07-16と09-01で基本の順序に戻っている)
// ・番付2/3は番付1ごとに独立した周期:
// 経験: 場所 漢方屋→荘園→養生所 (3周期)、
// 第3 売上→百花競艶 (2周期)
// 家来: 孫→商戦 (2周期)
// 宴会は酒坊で固定 (ひより確認 2026-12-18。wiki の酒屋/酒家は誤記)
// 親密/魅力は固定 (後継/護送)。
// ・例外・疑わしい行:
// 2026-05-17 の行が wiki 上は 6.17 と書かれている
// (順序と日付の並びから 5.17 と判断)。
// 2026-09-14→16、10-25→29→30 は日付が3日周期から
// ずれている (番付の順序自体は合っているので日付の誤記と判断)。
// 2026-11-15 は基本の順序なら魅力のところが親密に
// なっている。直後の 11-18 以降は基本の順序に戻って
// いるので、wiki の誤記か1回だけの差し替えと判断。
// 2026-10-04 は番付1は合っているのに番付2/3だけが
// 5コマ進んだ (経験: 荘園/売上のはずが養生所/百花、
// 家来: 孫のはずが商戦)。これが旧版の未来予測を
// ずらしていた原因。以降はそのずれた位相のまま続いている。
// ============================================================
