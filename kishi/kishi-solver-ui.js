"use strict";

/* 盤面エディタ(kishi.js)の形式 → solver.js の board 形式に変換する。
   getPiece は (x, y) => 駒の文字（空なら ""）を返す関数。
   返すのは y=1..9、x=1..8 の {x, y, piece} の2次元配列。 */
function boardToSolverBoard(getPiece) {
  const board = [];
  for (let y = 1; y <= 9; y++) {
    const row = [];
    for (let x = 1; x <= 8; x++) {
      row.push({ x: x, y: y, piece: getPiece(x, y) || "" });
    }
    board.push(row);
  }
  return board;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { boardToSolverBoard: boardToSolverBoard };
}

if (typeof document !== "undefined") {

  const solveBtn = document.getElementById("solve-btn");
  const applyBtn = document.getElementById("apply-btn");
  const resultEl = document.getElementById("solver-result");
  const boardEl = document.getElementById("board");

  let lastResult = null;
  let lastTurns = 200;
  /* 剣気八方：直前の手で将を取った場合、次の1手だけ十字消去がつく。
     solve(board, {sword:true}) で渡す。次の手を適用するまで残る。
     自を手動で動かすと、その手で将を取ったかどうかで決まる。
     敵駒だけを動かして盤面を直しても消えない。 */
  let swordArmed = false;
  let lastSelfPos = null;  // 自の位置。手動で自が動いたかどうかを検出するため。
  let lastJiangCount = 0;  // 将の数。手動で将を取ったかどうかを検出するため。
  function findSelfPos() {
    for (let y = 1; y <= 9; y++) {
      for (let x = 1; x <= 8; x++) {
        if (getPiece(x, y) === "自") return { x: x, y: y };
      }
    }
    return null;
  }
  function countJiang() {
    let n = 0;
    for (let y = 1; y <= 9; y++) {
      for (let x = 1; x <= 8; x++) {
        if (getPiece(x, y) === "将") n++;
      }
    }
    return n;
  }
  function syncBoardState() {
    lastSelfPos = findSelfPos();
    lastJiangCount = countJiang();
  }

  /* 残りターン数の読み書き（ページを開き直しても残る） */
  const turnsBox = document.getElementById("remaining-turns");
  const TURNS_KEY = "kishi-remaining-turns-v1";
  function readTurns() {
    let t = turnsBox ? parseInt(turnsBox.value, 10) : 200;
    if (!isFinite(t) || t < 1) t = 200;
    if (t > 200) t = 200;
    return t;
  }
  function saveTurns(t) {
    try { localStorage.setItem(TURNS_KEY, String(t)); } catch (e) { /* 保存できなくても続ける */ }
  }
  if (turnsBox) {
    try {
      const saved = localStorage.getItem(TURNS_KEY);
      if (saved !== null) {
        const t = parseInt(saved, 10);
        if (isFinite(t) && t >= 1 && t <= 200) turnsBox.value = t;
      }
    } catch (e) { /* 読めなくても続ける */ }
    turnsBox.addEventListener("change", function () {
      saveTurns(readTurns());
    });
  }

  /* 衣装のオン・オフ（駒ごと。ページを開き直しても残る。切替えたら再計算する） */
  /* 2026-12-19：デフォルトを全部オフにしたのでキーを v2 にした（v1 に残った卒オンの設定は読まない） */
  const COSTUME_KEY = "kishi-costume-v2";
  const costumeBoxes = Array.prototype.slice.call(document.querySelectorAll(".costume-piece"));
  const costumeScoresEl = document.getElementById("costume-scores");
  function readCostume() {
    if (!costumeBoxes.length) return undefined;
    const map = {};
    costumeBoxes.forEach(function (box) {
      map[box.getAttribute("data-piece")] = box.checked;
    });
    return map;
  }
  /* 今の衣装の状態での実効得点を横に表示する（象の端数など確認用） */
  function updateCostumeScores() {
    if (!costumeScoresEl) return;
    if (typeof scoreTable !== "function") return;
    const t = scoreTable(readCostume());
    const order = ["卒", "士", "象", "砲", "馬", "車", "将"];
    costumeScoresEl.textContent = "（" + order.map(function (p) { return p + t[p]; }).join("・") + "）";
  }
  function saveCostume() {
    try { localStorage.setItem(COSTUME_KEY, JSON.stringify(readCostume())); } catch (e) { /* 保存できなくても続ける */ }
  }
  if (costumeBoxes.length) {
    try {
      const saved = localStorage.getItem(COSTUME_KEY);
      if (saved !== null) {
        let map = null;
        try { map = JSON.parse(saved); } catch (e) { map = null; }
        if (map && typeof map === "object") {
          costumeBoxes.forEach(function (box) {
            const p = box.getAttribute("data-piece");
            if (typeof map[p] === "boolean") box.checked = map[p];
          });
        } else if (saved === "true" || saved === "false") {
          // 旧形式（卒1つだけのオン・オフ）
          costumeBoxes.forEach(function (box) {
            box.checked = box.getAttribute("data-piece") === "卒" ? saved === "true" : false;
          });
        }
      }
    } catch (e) { /* 読めなくても続ける */ }
    costumeBoxes.forEach(function (box) {
      box.addEventListener("change", function () {
        saveCostume();
        updateCostumeScores();
        runSolve(true);
      });
    });
    updateCostumeScores();
  }

  function coord(p) { return "(" + p.x + "," + p.y + ")"; }

  function cellAt(p) { return document.getElementById(p.x + "_" + p.y); }

  function clearSolverHighlights() {
    document.querySelectorAll(".solver-from, .solver-to").forEach(function (c) {
      c.classList.remove("solver-from", "solver-to");
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function renderResult(r) {
    let html = "";
    html += "次の一手： 自 " + coord(r.bestMove.from) + " → " + coord(r.bestMove.to)
      + "（緑＝今の位置、金＝次の位置）<br>";
    html += "予想スコア： " + r.score + "点 ／ ルート： " + r.route.length + "手先まで（残り" + lastTurns + "手で計算）<br>";
    html += "<ol>";
    r.route.forEach(function (st, i) {
      html += "<li>" + (i + 1) + "手目： 自 " + coord(st.move.from) + " → " + coord(st.move.to);
      html += st.captured ? " 「" + escapeHtml(st.captured) + "」を取る" : "（取る駒なし）";
      if (st.enemy) {
        html += " ／ 敵： " + escapeHtml(st.enemy.piece) + " " + coord(st.enemy.from) + " → " + coord(st.enemy.to);
      } else {
        html += " ／ 敵： 動かず";
      }
      html += " ／ 累計 " + st.score + "点";
      if (st.dead) html += " ／ この手で死亡";
      html += "</li>";
    });
    html += "</ol>";
    resultEl.innerHTML = html;
  }

  function hasSelfPiece() {
    for (let y = 1; y <= 9; y++) {
      for (let x = 1; x <= 8; x++) {
        if (getPiece(x, y) === "自") return true;
      }
    }
    return false;
  }

  function runSolve(isAuto) {
    if (typeof solve !== "function") {
      if (!isAuto) resultEl.textContent = "計算できませんでした: solve is not defined";
      return;
    }
    /* 自動計算で自がないときは静かに案内だけ出す */
    if (isAuto && !hasSelfPiece()) {
      clearSolverHighlights();
      lastResult = null;
      applyBtn.disabled = true;
      resultEl.textContent = "自を置くと自動で計算します。";
      return;
    }
    clearSolverHighlights();
    const turns = readTurns();
    lastTurns = turns;
    /* 剣気八方：直前の手で将を取っていたら次の1手に十字消去をつける。
       計算では消費しない。次の手を適用する（または自を手動で動かす）まで残る。 */
    let r;
    try {
      r = solve(boardToSolverBoard(getPiece), { remainingTurns: turns, costume: readCostume(), sword: swordArmed });
    } catch (e) {
      resultEl.textContent = "計算できませんでした: " + e.message;
      applyBtn.disabled = true;
      lastResult = null;
      return;
    }
    lastResult = r;
    if (!r.bestMove) {
      resultEl.textContent = "動ける手がありませんでした。";
      applyBtn.disabled = true;
      return;
    }
    const fromCell = cellAt(r.bestMove.from);
    const toCell = cellAt(r.bestMove.to);
    if (fromCell) fromCell.classList.add("solver-from");
    if (toCell) toCell.classList.add("solver-to");
    renderResult(r);
    applyBtn.disabled = false;
  }

  solveBtn.addEventListener("click", function () {
    runSolve(false);
  });

  /* 駒を動かしたら自動で計算する（200ms待ってから1回だけ） */
  const autoSolveBox = document.getElementById("auto-solve");
  let autoTimer = null;
  function scheduleAutoSolve() {
    if (!autoSolveBox || !autoSolveBox.checked) return;
    if (typeof solve !== "function") return;
    if (autoTimer) clearTimeout(autoTimer);
    autoTimer = setTimeout(function () {
      autoTimer = null;
      runSolve(true);
    }, 200);
  }

  /* 自動計算がオンのときは「計算」ボタンを隠す（押すことがないため）。
     オフのときはチェックボックスの右に表示する。 */
  function syncSolveBtn() {
    if (solveBtn && autoSolveBox) {
      solveBtn.style.display = autoSolveBox.checked ? "none" : "";
    }
  }
  if (autoSolveBox) {
    autoSolveBox.addEventListener("change", syncSolveBtn);
    syncSolveBtn();
  }

  applyBtn.addEventListener("click", function () {
    if (!lastResult || !lastResult.bestMove) return;
    const m = lastResult.bestMove;
    /* 適用する手で将を取ったら、次の1手に剣気八方（十字消去）がつく。 */
    const captured = lastResult.route && lastResult.route[0] ? lastResult.route[0].captured : null;
    const fromCell = cellAt(m.from);
    const toCell = cellAt(m.to);
    if (!fromCell || !toCell) return;
    setPiece(fromCell, "");
    setPiece(toCell, "自");
    updateAllHighlights();
    clearSolverHighlights();
    /* この手で将を取ったら次の1手に剣気八方がつく。取らなければ消える。 */
    swordArmed = (captured === "将");
    syncBoardState();
    lastResult = null;
    applyBtn.disabled = true;
    resultEl.textContent = "適用しました。もう一度「計算」を押すと次の手を出します。";
    /* 1手使ったので残りターン数を1減らす（1で止まる）。減らした数も記録する。 */
    if (turnsBox) {
      const t = Math.max(1, readTurns() - 1);
      turnsBox.value = t;
      saveTurns(t);
    }
    scheduleAutoSolve();
  });

  /* 盤面をいじったら古い最適解ハイライトは消す（敵の予測手は適用しない）。
     駒の配置・移動・削除のたびに自動計算も予約する。
     剣気八方は、自を動かしたときだけ変わる。敵駒だけを動かして盤面を
     直した場合はそのまま残る（将を取った直後に盤面を再現するため）。 */
  function onBoardEdit() {
    const curSelf = findSelfPos();
    const curJiang = countJiang();
    const selfMoved = !lastSelfPos || !curSelf ||
      lastSelfPos.x !== curSelf.x || lastSelfPos.y !== curSelf.y;
    if (selfMoved) {
      /* 自を手動で動かした。その手で将を取ったかどうかで決まる。 */
      swordArmed = curJiang < lastJiangCount;
    } else if (curJiang < lastJiangCount) {
      /* 自は動いていないのに将が減った（手動で消した）。対局の流れが
         切れたので、念のため剣気八方を消す。 */
      swordArmed = false;
    }
    lastSelfPos = curSelf;
    lastJiangCount = curJiang;
    clearSolverHighlights();
    scheduleAutoSolve();
  }
  boardEl.addEventListener("click", onBoardEdit);
  boardEl.addEventListener("drop", onBoardEdit);
  boardEl.addEventListener("touchend", onBoardEdit);

  /* ===== 盤面の保存・読み込み・クリア（localStorage） ===== */
  var SAVE_KEY = "kishi-board-v1";
  var saveBtn = document.getElementById("save-btn");
  var loadBtn = document.getElementById("load-btn");
  var clearBtn = document.getElementById("clear-btn");
  var boardStatus = document.getElementById("board-status");

  function setBoardStatus(msg) {
    if (boardStatus) boardStatus.textContent = msg;
  }

  function clearBoard() {
    for (let y = 1; y <= 9; y++) {
      for (let x = 1; x <= 8; x++) {
        const c = document.getElementById(x + "_" + y);
        if (c) setPiece(c, "");
      }
    }
    updateAllHighlights();
    clearSolverHighlights();
    /* 剣気八方はここでは消さない。読み込み（loadBoard）でも clearBoard を
       使うが、対局の途中で次の盤面を読み込むときに剣気八方を残すため。
       新しい1局を始めるときはクリアボタン側で消す。 */
    lastResult = null;
    applyBtn.disabled = true;
  }

  if (saveBtn) saveBtn.addEventListener("click", function () {
    try {
      const data = [];
      for (let y = 1; y <= 9; y++) {
        for (let x = 1; x <= 8; x++) {
          const p = getPiece(x, y);
          if (p) data.push({ x: x, y: y, piece: p });
        }
      }
      const turns = readTurns();
      localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, pieces: data, remainingTurns: turns }));
      saveTurns(turns);
      setBoardStatus("保存しました（" + data.length + "駒、残り" + turns + "手）。");
    } catch (e) {
      setBoardStatus("保存できませんでした: " + e.message);
    }
  });

  function loadBoard() {
    let raw = null;
    try {
      raw = localStorage.getItem(SAVE_KEY);
    } catch (e) {
      setBoardStatus("読み込めませんでした: " + e.message);
      return;
    }
    if (!raw) {
      setBoardStatus("保存された盤面がありません。");
      return;
    }
    let data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      setBoardStatus("保存データが壊れています。");
      return;
    }
    /* 新形式 {version, pieces, remainingTurns} と旧形式（駒の配列だけ）の両方に対応 */
    let pieces, savedTurns = null;
    if (Array.isArray(data)) {
      pieces = data;
    } else if (data && Array.isArray(data.pieces)) {
      pieces = data.pieces;
      if (typeof data.remainingTurns === "number" && isFinite(data.remainingTurns)) savedTurns = data.remainingTurns;
    } else {
      setBoardStatus("保存データが壊れています。");
      return;
    }
    clearBoard();
    let n = 0;
    pieces.forEach(function (d) {
      const c = document.getElementById(d.x + "_" + d.y);
      if (c && d.piece) {
        setPiece(c, d.piece);
        n++;
      }
    });
    updateAllHighlights();
    /* 読み込んだ盤面に合わせて記録を更新する。剣気八方はそのまま残す
       （対局の途中で次の盤面を読み込んだとき、将を取った直後なら次も
       十字消去がつく）。 */
    syncBoardState();
    let msg = "読み込みました（" + n + "駒";
    if (savedTurns !== null && turnsBox) {
      const t = Math.max(1, Math.min(200, Math.floor(savedTurns)));
      turnsBox.value = t;
      saveTurns(t);
      msg += "、残り" + t + "手";
    }
    msg += "）。";
    setBoardStatus(msg);
    scheduleAutoSolve();
  }
  if (loadBtn) loadBtn.addEventListener("click", loadBoard);

  if (clearBtn) clearBtn.addEventListener("click", function () {
    if (!confirm("盤面の駒をすべて消し、残りターン数を200に戻しますか？（保存していない内容は戻せません）")) return;
    /* 新しい1局を始めるので、剣気八方も盤面の記録も消す。 */
    swordArmed = false;
    lastSelfPos = null;
    lastJiangCount = 0;
    clearBoard();
    /* 新しい1局の準備として残りターン数も200に戻す */
    if (turnsBox) {
      turnsBox.value = 200;
      saveTurns(200);
    }
    setBoardStatus("盤面をクリアしました（残りターン数を200に戻しました）。");
  });

  /* 取り込みツールから ?from=import で開いたときは、保存された盤面を自動で読み込む
     （読み込みと同時に自動計算も走るので、最適解がすぐ出る。URLのパラメータは消す） */
  try {
    if (new URLSearchParams(location.search).get("from") === "import") {
      loadBoard();
      history.replaceState(null, "", location.pathname);
    }
  } catch (e) { /* パラメータが読めなくても通常通り使う */ }
}
