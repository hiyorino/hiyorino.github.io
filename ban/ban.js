// JST日付生成
function createJSTDate(dateStr) {
  return new Date(dateStr + "T00:00:00+09:00");
}

// JSTの今日取得
function getTodayJST() {
  const now = new Date();

  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
}

// =====================
// 番付データ
// =====================

const data1 = [
["親密","後継","-"],
["宴会","酒坊","元宝"],
["魅力","護送","-"],
["経験","漢方屋","売上"],
["家来","孫","-"],
["親密","後継","-"],
["宴会","酒坊","元宝"],
["魅力","護送","-"],
["経験","荘園","百花競艶"],
["家来","商戦","-"],
["親密","後継","-"],
["宴会","酒坊","元宝"],
["魅力","護送","-"],
["経験","養生所","売上"],
["家来","孫","-"],
["親密","後継","-"],
["宴会","酒坊","元宝"],
["魅力","護送","-"],
["経験","漢方屋","百花競艶"],
["家来","商戦","-"],
["親密","後継","-"],
["宴会","酒坊","元宝"],
["魅力","護送","-"],
["経験","荘園","売上"],
["家来","孫","-"],
["親密","後継","-"],
["宴会","酒坊","元宝"],
["魅力","護送","-"],
["経験","養生所","百花競艶"],
["家来","商戦","-"]
];

const data2 = [
["親密","後継","-"],
["魅力","護送","-"],
["宴会","酒坊","元宝"],
["経験","漢方屋","売上"],
["家来","孫","-"],
["親密","後継","-"],
["魅力","護送","-"],
["宴会","酒坊","元宝"],
["経験","荘園","百花競艶"],
["家来","商戦","-"],
["親密","後継","-"],
["魅力","護送","-"],
["宴会","酒坊","元宝"],
["経験","養生所","売上"],
["家来","孫","-"],
["親密","後継","-"],
["魅力","護送","-"],
["宴会","酒坊","元宝"],
["経験","漢方屋","百花競艶"],
["家来","商戦","-"],
["親密","後継","-"],
["魅力","護送","-"],
["宴会","酒坊","元宝"],
["経験","荘園","売上"],
["家来","孫","-"],
["親密","後継","-"],
["魅力","護送","-"],
["宴会","酒坊","元宝"],
["経験","養生所","百花競艶"],
["家来","商戦","-"]
];

const data3 = [
["親密","後継","-"],
["宴会","酒坊","元宝"],
["魅力","護送","-"],
["経験","漢方屋","売上"],
["家来","孫","-"],
["親密","後継","-"],
["宴会","酒坊","元宝"],
["経験","荘園","百花競艶"],
["魅力","護送","-"],
["家来","商戦","-"],
["親密","後継","-"],
["宴会","酒坊","元宝"],
["経験","養生所","売上"],
["魅力","護送","-"],
["家来","孫","-"],
["親密","後継","-"],
["宴会","酒坊","元宝"],
["経験","漢方屋","百花競艶"],
["魅力","護送","-"],
["家来","商戦","-"],
["親密","後継","-"],
["宴会","酒坊","元宝"],
["経験","荘園","売上"],
["魅力","護送","-"],
["家来","孫","-"],
["親密","後継","-"],
["宴会","酒坊","元宝"],
["経験","養生所","百花競艶"],
["魅力","護送","-"],
["家来","商戦","-"]
];

// =====================
// 基準日変更ルール
// 上から古い順に追加
// =====================

const baseDateRules = [
  {
    from: "2026-09-16",
    baseDate: "2026-01-28"
  }
];

// =====================
// 番付切替ルール
// 上から古い順に追加
// =====================

const dataRules = [
  {
    from: "2026-06-16",
    data: data2
  },
  {
    from: "2026-07-16",
    data: data1
  },
  {
    from: "2026-08-17",
    data: data3
  },
  {
    from: "2026-09-01",
    data: data1
  }
];

// =====================
// 基準日取得
// =====================

function getBaseDate(today) {

  let result = "2026-01-29";

  for (const rule of baseDateRules) {
    if (today >= createJSTDate(rule.from)) {
      result = rule.baseDate;
    }
  }

  return createJSTDate(result);
}

// =====================
// 番付データ取得
// =====================

function getDataByDate(todayJST) {

  let result = data1;

  for (const rule of dataRules) {
    if (todayJST >= createJSTDate(rule.from)) {
      result = rule.data;
    }
  }

  return result;
}

// =====================
// 日付表示
// =====================

function formatDate(date) {
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

// =====================
// テーブル生成
// =====================

function generateTable(todayStr) {

  const tbody = document.getElementById("tableBody");
  tbody.innerHTML = "";

  const today = createJSTDate(todayStr);

  const base = getBaseDate(today);

  base.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);

  const diffDays = Math.floor((today - base) / 86400000);

  const A = Math.floor(diffDays / 3);
  const B = A % 30;

  const remainder = diffDays % 3;

  let baseStartDate = new Date(today);
  baseStartDate.setDate(today.getDate() - remainder);

  let currentDate = new Date(baseStartDate);

  // 番付切替は現在日付基準（仕様）
  const now = getTodayJST();
  const data = getDataByDate(now);

  for (let i = 0; i < 30; i++) {

    const start = new Date(currentDate);

    const end = new Date(currentDate);
    end.setDate(start.getDate() + 2);

    const index = (B + i) % 30;

    const row = document.createElement("tr");

    if (data[index][0] === "宴会") {
      row.classList.add("highlight");
    }

    row.innerHTML = `
      <td data-label="開始日">${formatDate(start)}</td>
      <td data-label="終了日">${formatDate(end)}</td>
      <td data-label="番付1">${data[index][0]}</td>
      <td data-label="番付2">${data[index][1]}</td>
      <td data-label="番付3">${data[index][2]}</td>
    `;

    tbody.appendChild(row);

    currentDate.setDate(currentDate.getDate() + 3);
  }
}

// =====================
// 初期表示
// =====================

const todayInput = document.getElementById("todayInput");

const nowJST = getTodayJST();

const yyyy = nowJST.getFullYear();
const mm = String(nowJST.getMonth() + 1).padStart(2, "0");
const dd = String(nowJST.getDate()).padStart(2, "0");

todayInput.value = `${yyyy}-${mm}-${dd}`;

generateTable(todayInput.value);

// 日付変更
todayInput.addEventListener("change", () => {
  generateTable(todayInput.value);
});