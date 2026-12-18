"use strict";

const W = 8, H = 9;
const SCORE = { "卒": 8, "士": 8, "象": 15, "砲": 20, "馬": 20, "車": 30, "将": 100 };
const BEAM = 50, DEPTH = 10, DANGER = 20;
/* 1ターンあたりの将来得点の目安（実戦のルートは6〜10点/手くらい）。
   死のペナルティ = この目安 × 残りターン数。
   残りが多いほど死は重く（先の得点を失う）、終盤ほど「点を取って死ぬ」手を許す。
   死亡時はそれまでに稼いだ点は残る（2026-12-18 ひより確認）。 */
const POINTS_PER_TURN = 10;
/* 駒を減らすボーナス（2026-12-18 ひより決定）。
   取った駒1つにつき評価に +3。表示する得点（score）には含めない。
   どの駒を取っても同じ +3 なので、取る駒の順番（将100＞車30＞卒8）は
   変わらず、「取るか取らないか」の判断だけ取る方に少し傾く。
   一番安い駒でも8点なので、+3 では点の大小はひっくり返らない。
   死のペナルティ（10×残りターン）や危険−20よりずっと小さいので、
   生き残りを犠牲にする手は選ばれない。駒が減ると敵の攻撃範囲も減る
   ので、生き残りやすい方向のボーナスでもある。 */
const COUNT_BONUS = 3;
const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG1 = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const DIAG2 = [[2, 2], [2, -2], [-2, 2], [-2, -2]];
const KNIGHT = [[2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]];

function inB(x, y) { return x >= 1 && x <= W && y >= 1 && y <= H; }
function k(x, y) { return x + "," + y; }
function clone(g) { return g.map(function (r) { return r.slice(); }); }

function toGrid(board) {
  const g = [];
  for (let y = 1; y <= H; y++) { const row = []; for (let x = 1; x <= W; x++) row.push(""); g.push(row); }
  for (let ri = 0; ri < board.length; ri++) {
    const row = board[ri] || [];
    for (let ci = 0; ci < row.length; ci++) {
      const c = row[ci];
      const piece = c && typeof c === "object" ? (c.piece || "") : (c || "");
      const x = c && typeof c === "object" && c.x ? c.x : ci + 1;
      const y = c && typeof c === "object" && c.y ? c.y : ri + 1;
      if (inB(x, y)) g[y - 1][x - 1] = piece;
    }
  }
  return g;
}

function fromGrid(g) {
  const out = [];
  for (let y = 1; y <= H; y++) {
    const row = [];
    for (let x = 1; x <= W; x++) row.push({ x: x, y: y, piece: g[y - 1][x - 1] });
    out.push(row);
  }
  return out;
}

function attackRange(g, x, y) {
  const p = g[y - 1][x - 1];
  const out = [];
  if (!p) return out;
  const push = function (nx, ny) { if (inB(nx, ny)) out.push([nx, ny]); };
  if (p === "自" || p === "車") {
    for (const d of DIRS4) {
      let nx = x + d[0], ny = y + d[1];
      while (inB(nx, ny)) { push(nx, ny); if (g[ny - 1][nx - 1]) break; nx += d[0]; ny += d[1]; }
    }
  } else if (p === "卒" || p === "将") {
    for (const d of DIRS4) push(x + d[0], y + d[1]);
  } else if (p === "士") {
    for (const d of DIAG1) push(x + d[0], y + d[1]);
  } else if (p === "象") {
    for (const d of DIAG2) push(x + d[0], y + d[1]);
  } else if (p === "馬") {
    for (const d of KNIGHT) push(x + d[0], y + d[1]);
  } else if (p === "砲") {
    for (const d of DIRS4) {
      let nx = x + d[0], ny = y + d[1], found = false;
      while (inB(nx, ny)) {
        const c = g[ny - 1][nx - 1];
        if (!found) { if (c && c !== "自") found = true; }
        else push(nx, ny);
        nx += d[0]; ny += d[1];
      }
    }
  }
  return out;
}

function findSelf(g) {
  for (let y = 1; y <= H; y++) for (let x = 1; x <= W; x++)
    if (g[y - 1][x - 1] === "自") return { x: x, y: y };
  return null;
}

function dangerSet(g) {
  const s = new Set();
  for (let y = 1; y <= H; y++) for (let x = 1; x <= W; x++) {
    const p = g[y - 1][x - 1];
    if (p && p !== "自") for (const a of attackRange(g, x, y)) s.add(k(a[0], a[1]));
  }
  return s;
}

function selfMoves(g) {
  const s = findSelf(g);
  const out = [];
  if (!s) return out;
  for (const d of DIRS4) {
    let nx = s.x + d[0], ny = s.y + d[1];
    while (inB(nx, ny)) {
      const c = g[ny - 1][nx - 1];
      out.push({ from: { x: s.x, y: s.y }, to: { x: nx, y: ny }, captured: c || "" });
      if (c) break;
      nx += d[0]; ny += d[1];
    }
  }
  return out;
}

function safeMoveCount(g) {
  const d = dangerSet(g);
  let n = 0;
  for (const m of selfMoves(g)) if (!d.has(k(m.to.x, m.to.y))) n++;
  return n;
}

function cmpTuple(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

function enemyResponse(g) {
  const self = findSelf(g);
  if (!self) return null;
  const selfRange = new Set(attackRange(g, self.x, self.y).map(function (a) { return k(a[0], a[1]); }));
  const threatened = [];
  for (let y = 1; y <= H; y++) for (let x = 1; x <= W; x++) {
    const p = g[y - 1][x - 1];
    if (p && p !== "自" && selfRange.has(k(x, y))) threatened.push({ piece: p, x: x, y: y });
  }
  let cands = [];
  if (threatened.length) {
    for (const t of threatened) {
      for (const a of attackRange(g, t.x, t.y)) {
        if (!g[a[1] - 1][a[0] - 1] && !selfRange.has(k(a[0], a[1])))
          cands.push({ piece: t.piece, from: { x: t.x, y: t.y }, to: { x: a[0], y: a[1] } });
      }
    }
  } else {
    for (let y = 1; y <= H; y++) for (let x = 1; x <= W; x++) {
      const p = g[y - 1][x - 1];
      if (!p || p === "自") continue;
      for (const a of attackRange(g, x, y)) {
        if (!g[a[1] - 1][a[0] - 1])
          cands.push({ piece: p, from: { x: x, y: y }, to: { x: a[0], y: a[1] } });
      }
    }
  }
  if (!cands.length) return null;
  let best = null, bestKey = null;
  for (const c of cands) {
    const ng = clone(g);
    ng[c.from.y - 1][c.from.x - 1] = "";
    ng[c.to.y - 1][c.to.x - 1] = c.piece;
    const keyArr = [safeMoveCount(ng), selfMoves(ng).length, c.piece, c.from.x, c.from.y, c.to.x, c.to.y];
    if (!bestKey || cmpTuple(keyArr, bestKey) < 0) { bestKey = keyArr; best = { piece: c.piece, from: c.from, to: c.to, board: ng }; }
  }
  return best;
}

function step(g, from, to) {
  const ng = clone(g);
  const captured = ng[to.y - 1][to.x - 1] || "";
  ng[to.y - 1][to.x - 1] = "自";
  ng[from.y - 1][from.x - 1] = "";
  const gained = SCORE[captured] || 0;
  if (dangerSet(ng).has(k(to.x, to.y)))
    return { board: ng, score: gained, captured: captured, enemy: null, dead: true };
  const resp = enemyResponse(ng);
  if (!resp) return { board: ng, score: gained, captured: captured, enemy: null, dead: false };
  return { board: resp.board, score: gained, captured: captured, enemy: { piece: resp.piece, from: resp.from, to: resp.to }, dead: false };
}

function evaluate(st, deathPenalty) {
  let e = st.score + COUNT_BONUS * (st.capturedCount || 0);
  if (st.dead) e -= deathPenalty;
  else if (st.inDanger) e -= DANGER;
  return e;
}

function cmpState(a, b, deathPenalty) {
  const d = evaluate(b, deathPenalty) - evaluate(a, deathPenalty);
  if (d) return d;
  if (b.safeMoves !== a.safeMoves) return b.safeMoves - a.safeMoves;
  const fa = a.firstCapture || 99, fb = b.firstCapture || 99;
  return fa - fb;
}

function solve(inputBoard, options) {
  const opts = options || {};
  let remainingTurns = parseInt(opts.remainingTurns, 10);
  if (!isFinite(remainingTurns) || remainingTurns < 1) remainingTurns = 200;
  if (remainingTurns > 200) remainingTurns = 200;
  const deathPenalty = POINTS_PER_TURN * remainingTurns;
  const g0 = toGrid(inputBoard);
  const self0 = findSelf(g0);
  if (!self0) throw new Error("自が盤面にありません");
  const d0 = dangerSet(g0);
  let beam = [{
    board: g0, score: 0, route: [], dead: false,
    capturedCount: 0,
    inDanger: d0.has(k(self0.x, self0.y)),
    firstCapture: 0, safeMoves: safeMoveCount(g0)
  }];
  for (let ply = 1; ply <= DEPTH; ply++) {
    const next = [];
    for (const st of beam) {
      if (st.dead) { next.push(st); continue; }
      const moves = selfMoves(st.board);
      if (!moves.length) { next.push({ ...st, dead: true }); continue; }
      for (const m of moves) {
        const t = step(st.board, m.from, m.to);
        const ns = findSelf(t.board);
        next.push({
          board: t.board,
          score: st.score + t.score,
          capturedCount: st.capturedCount + (t.captured ? 1 : 0),
          route: st.route.concat([{ move: { from: m.from, to: m.to }, captured: t.captured || null, enemy: t.enemy, score: st.score + t.score, dead: t.dead }]),
          dead: t.dead,
          inDanger: dangerSet(t.board).has(k(ns.x, ns.y)),
          firstCapture: st.firstCapture || (t.captured ? ply : 0),
          safeMoves: t.dead ? 0 : safeMoveCount(t.board)
        });
      }
    }
    if (!next.length) break;
    next.sort(function (a, b) { return cmpState(a, b, deathPenalty); });
    beam = next.slice(0, BEAM);
    if (!beam.some(function (s) { return !s.dead; })) break;
  }
  if (!beam.length) return { bestMove: null, score: 0, route: [] };
  beam.sort(function (a, b) { return cmpState(a, b, deathPenalty); });
  const best = beam[0];
  return {
    bestMove: best.route.length ? best.route[0].move : null,
    score: best.score,
    route: best.route
  };
}

function transition(inputBoard, from, to) {
  const t = step(toGrid(inputBoard), from, to);
  return { board: fromGrid(t.board), score: t.score, captured: t.captured, enemy: t.enemy, dead: t.dead };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    solve: solve,
    _test: { attackRange: attackRange, selfMoves: selfMoves, dangerSet: dangerSet, transition: transition, toGrid: toGrid, evaluate: evaluate }
  };
}
