"use strict";

const W = 8, H = 9;
/* 駒の基本得点（wikiの値。卒は実戦では12点だが、これは卒の衣装の+50%
   がかかった実効値。基本値は8点）。
   衣装の補正は COSTUME_RATE（どの駒も同じ+50%）で、駒ごとにオン・オフする。
   象・砲・馬・車・将は実戦で取れていないのでwikiの値のまま
   （衣装などで補正がかかっている可能性もあるため未検証）。 */
const BASE_SCORE = { "卒": 8, "士": 8, "象": 15, "砲": 20, "馬": 20, "車": 30, "将": 100 };
/* 衣装による得点倍率。どの駒の衣装も同じ+50%（2026-12-19 ひより確認）。
   卒 8点 × 1.5 = 12点が実戦28手の捕獲10回すべてと一致。
   象 15点 × 1.5 = 22.5点になるが、ゲーム側の端数処理は未確認。
   ここでは四捨五入（23点）にしている。 */
const COSTUME_RATE = 1.5;
/* デフォルトの衣装はなし（2026-12-20 ひよりの指示でデフォルトをなくした）。
   ひよりは卒＋士の衣装を装備中（士は5局目で全17回+12を確認）だが、
   ソルバーのデフォルトにはしない。ページはチェックボックスの指定を明示的に渡すこと。 */
const DEFAULT_COSTUME = {};
/* 衣装の状態に応じた実効得点表を作る。
   costume は true（全部オン）、false（全部オフ）、
   または {卒:true, 士:false, ...} の駒ごとの指定。省略時は DEFAULT_COSTUME。 */
function scoreTable(costume) {
  const map = costume === undefined ? DEFAULT_COSTUME : costume;
  const t = {};
  for (const p in BASE_SCORE) {
    const on = map === true ? true : map === false ? false : !!map[p];
    t[p] = on ? Math.round(BASE_SCORE[p] * COSTUME_RATE) : BASE_SCORE[p];
  }
  return t;
}
const BEAM = 50, DEPTH = 10, DANGER = 20;
/* 1ターンあたりの将来得点の目安（実戦のルートは6〜10点/手くらい）。
   死のペナルティ = この目安 × 残りターン数。
   残りが多いほど死は重く（先の得点を失う）、終盤ほど「点を取って死ぬ」手を許す。
   死亡時はそれまでに稼いだ点は残る（2026-12-18 ひより確認）。 */
const POINTS_PER_TURN = 10;
/* 駒を減らすボーナス（2026-12-18 ひより決定）。
   取った駒1つにつき評価に +3。表示する得点（score）には含めない。
   どの駒を取っても同じ +3 なので、取る駒の順番（将100＞車30＞卒12）は
   変わらず、「取るか取らないか」の判断だけ取る方に少し傾く。
   一番安い駒でも8点なので、+3 では点の大小はひっくり返らない。
   死のペナルティ（10×残りターン）や危険−20よりずっと小さいので、
   生き残りを犠牲にする手は選ばれない。駒が減ると敵の攻撃範囲も減る
   ので、生き残りやすい方向のボーナスでもある。 */
/* 備考（2026-12-20）：4局目の分析で「敵依存の2手目の取りを信じすぎる」問題があり、
   Fix 3 として「敵依存の捕獲を評価で半分に割り引く」変更を試した（定数
   ENEMY_DEPENDENT_DISCOUNT = 0.5、開始時の盤面に同じ駒がない捕獲を敵依存と判定）。
   しかし一致率が game3 97→74、game4 115→98 に大きく下がり、悪い遅延5回のうち
   直ったのは1回（163手）だけで、良い遅延は維持されたものの、割引率を変えても
   結果が単調に変わらず（0.75・0.9では136手が直るが0.5では直らない等）、
   割引がルート全体に累積してソルバーを過度に慎重にし、低得点の手を推奨する
   場面が出た。よって Fix 3 は取り下げ、割引なしに戻す。遅延の問題は、深さ10の
   まま、ルートの2手目を疑って見る運用（毎手再計算）で対応する。 */
const COUNT_BONUS = 3;
/* 駒を減らす優先順位（2026-12-20 ひよりの指示：6局目）。
   優先順位は「生き残り（ハードな制約）＞コマ減らし＞得点」。
   生き残りは死のペナルティと次手詰みのペナルティで守る。
   コマ減らしは「今すぐ取る」ボーナスと「車を取る」ボーナスで促す。
   得点はその後（従来の score＋COUNT_BONUS）。
   6局目で、車が取れる場面でソルバーが取らない手を出し、車を残したせいで
   苦しくなった。車は30点に加え直交スライドの攻撃範囲が広く、自の逃げ場を
   狭めるので、残すと危険。取れるなら今すぐ取る。
   FIRST_CAPTURE_BONUS：ルートの1手目で駒を取るボーナス（評価のみ、表示
   する得点には含めない）。今すぐ取るのは確実だが、遅らせた取りは敵が
   予想通りに動くかどうかに依存する（実戦ではルートの2手目の一致は約4割）
   ので、今取る方を優遇する。30点は安い駒（12点）より大きく、将（100点）
   より小さい。遅らせた将（100点）には及ばないので、将を取るための良い
   遅延（4局目158手）は残るが、遅らせた同格以下の取りは上回る。
   ROOK_BONUS：1手目で車を取るボーナス（評価のみ、FIRST_CAPTURE_BONUS に
   上乗せ）。車は30点だが、攻撃範囲が広く自の動きを制限する危険な駒なので、
   取れる場面では最優先で処理する。即座の車は 30＋3＋30＋50＝113 で、
   遅らせた将（100＋3＝103）を上回る。遅らせた車にはつけない（遅らせた
   取りは敵の動きに依存して不確実で、「今すぐ取る」優先と衝突するため。
   遅らせた車は30点として扱われ、それでも卒・士・象よりは優先される）。
   剣気八方で1手目に車を消した場合もつく。 */
const FIRST_CAPTURE_BONUS = 30;
const ROOK_BONUS = 50;
/* 備考（2026-12-20）：ひよりの要望「湧きまでの最大ターン数分かるなら、
   それよりあとの評価点数下げて欲しい」を受け、ルート内の spawnIn 手目（既定8）
   までの取りは満額、それよりあとの取りは評価で半額（SPAWN_DISCOUNT = 0.5）
   にする割引を試した。表示する score は割り引かず、COUNT_BONUS も同じ
   ルールで割り引く実装だった。検証（spawnIn=8固定、剣気八方つき）では
   死ぬ推奨手は増えなかったが、一致率が 3局目90→87、4局目104→98、
   5局目147→146 と3局とも下がった（Fix 3 の敵依存割引と同じ方向の悪化）。
   割引で直った手（6手）より壊れた手（16手）が多く、有効性の証拠がないため
   取り下げ、割引なしに戻す。検証スクリプトと結果は verify-spawn-discount.js /
   verify-spawn-discount-{8,10}.json に残してある。 */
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
    // 砲の攻撃範囲（2026-12-20、ひよりの指摘で修正）：
    // 遮蔽物（スクリーン）の向こうは最初の1駒までしか攻撃できない。
    // 2駒目以降には攻撃できない。スクリーンの向こうの空きマスは
    // 最初の1駒まで含める（自がそこに動けば最初の1駒になるので危険）。
    // 以前はスクリーンの向こうを全部（2駒目・3駒目も）範囲に入れていた。
    for (const d of DIRS4) {
      let nx = x + d[0], ny = y + d[1], found = false;
      while (inB(nx, ny)) {
        const c = g[ny - 1][nx - 1];
        if (!found) {
          if (c && c !== "自") found = true;
        } else {
          push(nx, ny);
          if (c) break; // 最初の1駒まで。2駒目以降には攻撃できない
        }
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

/* 敵の駒の「動ける範囲」（攻撃範囲とは別）。
   砲だけ違う：攻撃範囲は rocketScan（遮蔽物の先）だが、実際の動きは
   車と同じ直交スライド（2026-12-19 3局目で確認。砲の予測11回中、完全一致は0回で、
   実際の砲は(7,2)→(4,2)・(5,2)、(4,2)→(7,2)、(3,1)→(3,2)、(1,5)→(1,3)のように
   近くの空きマスへスライドする）。他の駒は動き＝攻撃範囲。
   なお砲はスライドでは取れない（3局目で確認：自が砲のスライド経路上の最初の駒に
   なった盤面が7回あり、敵はその砲で自を取らず別の駒を動かした。
   例：134手で自(6,3)が砲(7,3)の隣にいても取られず、100手で自(2,5)が砲(3,5)の
   隣にいても敵は別の砲を動かした）。砲が取れるのは遮蔽物の先（rocketScan）だけ。 */
function moveRange(g, x, y) {
  const p = g[y - 1][x - 1];
  if (p === "砲") {
    const out = [];
    for (const d of DIRS4) {
      let nx = x + d[0], ny = y + d[1];
      while (inB(nx, ny)) {
        out.push([nx, ny]);
        if (g[ny - 1][nx - 1]) break;
        nx += d[0]; ny += d[1];
      }
    }
    return out;
  }
  return attackRange(g, x, y);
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
  // 脅かされた駒は自の攻撃範囲の外へ逃げる。逃げる駒・逃げ先は「最も追い詰める」
  // もの（自の安全手を最少にするもの）を選ぶ。
  // 備考（2026-12-20）：4局目の分析で「脅かされた駒がピンクのマスにいるときは
  // 敵は逃がさない」という所見があり、Fix 2 として「安全に取れる駒だけを逃がす」
  // 変更を2通り試したが、いずれもソルバーを壊した（一致率 game3 97→52・57、
  // game4 115→61・74 に崩壊し、死ぬ推奨手まで出た）。原因は、ピンクの駒が逃げずに
  // 残ると敵の応手の予測が大きく変わり、「最も追い詰める」選択が敵を強く見積もり
  // すぎること。実戦の敵の選択はランダムに近く、「常に逃げる」という単純なモデルの
  // 方がビーム探索には合っている。よって Fix 2 は取り下げ、旧モデルに戻す。
  // ピンクの駒の所見自体は正しいが、ソルバーのモデルには入れない。
  const threatened = [];
  for (let y = 1; y <= H; y++) for (let x = 1; x <= W; x++) {
    const p = g[y - 1][x - 1];
    if (p && p !== "自" && selfRange.has(k(x, y))) threatened.push({ piece: p, x: x, y: y });
  }
  let cands = [];
  if (threatened.length) {
    for (const t of threatened) {
      for (const a of moveRange(g, t.x, t.y)) {
        if (!g[a[1] - 1][a[0] - 1] && !selfRange.has(k(a[0], a[1])))
          cands.push({ piece: t.piece, from: { x: t.x, y: t.y }, to: { x: a[0], y: a[1] } });
      }
    }
  } else {
    for (let y = 1; y <= H; y++) for (let x = 1; x <= W; x++) {
      const p = g[y - 1][x - 1];
      if (!p || p === "自") continue;
      for (const a of moveRange(g, x, y)) {
        if (!g[a[1] - 1][a[0] - 1])
          cands.push({ piece: p, from: { x: x, y: y }, to: { x: a[0], y: a[1] } });
      }
    }
  }
  // 逃げ場がない場合（2026-12-19 実戦：士(1,3)は逃げ先が(2,2)(2,4)しかなく
  // どちらも自の攻撃範囲だったが、それでも(2,4)へ動いた）。
  // 逃げ場がないからといって敵が動かないわけではないので、脅かされた駒の
  // 合法手（自の攻撃範囲内でもよい）を候補にする。
  if (threatened.length && !cands.length) {
    for (const t of threatened) {
      for (const a of moveRange(g, t.x, t.y)) {
        if (!g[a[1] - 1][a[0] - 1])
          cands.push({ piece: t.piece, from: { x: t.x, y: t.y }, to: { x: a[0], y: a[1] } });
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

/* 剣気八方（2026-12-20 4局目で2回確認、ひよりのルール）。
   将を取った次の自の手で発動：移動した直後に、着手先の行と列の敵を全て消去し、
   その得点を加える。消去は敵の手番の前に行われるので、着手先を攻撃している敵が
   全て十字（着手先の行・列）の中にいれば、その敵は消えて自は安全（ピンクの着手先
   でも移動できる）。十字の外に攻撃者がいれば、その敵は生き残って自を取る（死）。
   危険判定は消去後の盤面で行う：十字の中の攻撃者は消えているので残らず、
   十字の外の攻撃者だけが残る。なお直交の攻撃者（車・砲・卒・将）は必ず十字の中に
   いるので、十字の外から着手先を攻撃できるのは士・象・馬（斜め・桂）だけ。
   将を取った手（直接でも十字消去でも）の次の手にも剣気八方がつく（連鎖）。 */
function step(g, from, to, score, swordArmed) {
  const ng = clone(g);
  const captured = ng[to.y - 1][to.x - 1] || "";
  ng[to.y - 1][to.x - 1] = "自";
  ng[from.y - 1][from.x - 1] = "";
  const table = score || scoreTable(true);
  let gained = table[captured] || 0;
  let swordCleared = null;
  let swordNext = false;
  if (swordArmed) {
    swordCleared = [];
    for (let x = 1; x <= W; x++) {
      if (x === to.x) continue;
      const p = ng[to.y - 1][x - 1];
      if (p && p !== "自") {
        gained += table[p] || 0;
        swordCleared.push({ piece: p, x: x, y: to.y });
        ng[to.y - 1][x - 1] = "";
        if (p === "将") swordNext = true;
      }
    }
    for (let y = 1; y <= H; y++) {
      if (y === to.y) continue;
      const p = ng[y - 1][to.x - 1];
      if (p && p !== "自") {
        gained += table[p] || 0;
        swordCleared.push({ piece: p, x: to.x, y: y });
        ng[y - 1][to.x - 1] = "";
        if (p === "将") swordNext = true;
      }
    }
  }
  if (captured === "将") swordNext = true;
  const nCaptured = (captured ? 1 : 0) + (swordCleared ? swordCleared.length : 0);
  /* この手で取った車の数（直接の取り＋剣気八方で消した車）。コマ減らしの
     優先順位（2026-12-20）で車を優遇するため、評価に使う。 */
  let nRook = captured === "車" ? 1 : 0;
  if (swordCleared) for (const s of swordCleared) if (s.piece === "車") nRook++;
  /* 敵は取れるなら取る（2026-12-19 3局目で決着）。自が敵の攻撃範囲（ピンク）に
     入ったら、脅かされた駒がいても敵は逃げずに自を取る。だからこの危険判定を
     敵の応手より先に行う：ピンクに着地した手はここで死ぬ。砲がスライドで
     取れないことは3局目のデータで確認済みなので、この判定は完全（砲の取りは
     rocketScanの範囲だけ）。剣気八方の手では消去後の盤面で判定する（十字の中の
     攻撃者は消えているので、残る攻撃者は十字の外のものだけ）。 */
  if (dangerSet(ng).has(k(to.x, to.y)))
    return { board: ng, score: gained, captured: captured, enemy: null, dead: true, sword: swordCleared, swordNext: swordNext, nCaptured: nCaptured, nRook: nRook };
  const resp = enemyResponse(ng);
  if (!resp) return { board: ng, score: gained, captured: captured, enemy: null, dead: false, sword: swordCleared, swordNext: swordNext, nCaptured: nCaptured, nRook: nRook };
  return { board: resp.board, score: gained, captured: captured, enemy: { piece: resp.piece, from: resp.from, to: resp.to }, dead: false, sword: swordCleared, swordNext: swordNext, nCaptured: nCaptured, nRook: nRook };
}

function evaluate(st, deathPenalty) {
  let e = st.score + COUNT_BONUS * (st.capturedCount || 0);
  /* コマ減らし最優先（2026-12-20 ひよりの指示）。
     1手目で取る：今すぐ取るのは確実で、遅らせた取りは敵の動きに依存する。
     1手目で車を取る：危険な駒なのでさらに上乗せ（車は最優先で処理）。
     表示する得点（st.score）にはどちらも含めない。 */
  if (st.firstCapture === 1) e += FIRST_CAPTURE_BONUS;
  if (st.firstRook) e += ROOK_BONUS;
  if (st.dead) e -= deathPenalty;
  else {
    if (st.inDanger) e -= DANGER;
    /* 次手で詰む手を避ける（2026-12-20 ひよりの指示：生き残り最優先の制約）。
       safeMoves === 0 は、敵の応手の後に自の安全な行き先が1つもない状態。
       次の手番ではどの手を選んでもピンクに着地して死ぬ（動けない場合は
       step で死扱いになる）ので、次手で死ぬのとほぼ同じ。
       ペナルティは deathPenalty − POINTS_PER_TURN：次手で死ぬのは今死ぬ
       より1手分だけまし（その1手で点を取る余地がある）という原理的な値。
       残りターン数に連動するので、終盤ほど小さくなり、終盤の「点を取って
       死ぬ」判断（死のペナルティのスケールと同じ考え方）と整合する。
       死んだ状態には死のペナルティがすでについているので重ねない。 */
    if (st.safeMoves === 0) e -= (deathPenalty - POINTS_PER_TURN);
  }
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
  /* 衣装の状態（省略時は卒だけオン。solve(board, {costume:false}) で全部基本値、
     solve(board, {costume:{士:true}}) のように駒ごとに指定もできる） */
  const score = scoreTable(opts.costume);
  /* 剣気八方の有無：直前の手で将を取った場合、solve(board, {sword:true}) で
     最初の一手に十字消去をつける。省略時は false（将を取っていない通常の手）。
     ルートの中で将を取った場合は、その次の手に自動でつく（step の swordNext）。 */
  const sword0 = !!opts.sword;
  const g0 = toGrid(inputBoard);
  const self0 = findSelf(g0);
  if (!self0) throw new Error("自が盤面にありません");
  const d0 = dangerSet(g0);
  let beam = [{
    board: g0, score: 0, route: [], dead: false,
    capturedCount: 0, firstRook: false,
    sword: sword0,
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
        const t = step(st.board, m.from, m.to, score, st.sword);
        const ns = findSelf(t.board);
        next.push({
          board: t.board,
          score: st.score + t.score,
          capturedCount: st.capturedCount + t.nCaptured,
          firstRook: ply === 1 ? (t.nRook || 0) > 0 : !!st.firstRook,
          sword: t.swordNext,
          route: st.route.concat([{ move: { from: m.from, to: m.to }, captured: t.captured || null, enemy: t.enemy, score: st.score + t.score, dead: t.dead, sword: t.sword }]),
          dead: t.dead,
          inDanger: dangerSet(t.board).has(k(ns.x, ns.y)),
          firstCapture: st.firstCapture || (t.score > 0 ? ply : 0),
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

function transition(inputBoard, from, to, options) {
  const opts = options || {};
  const t = step(toGrid(inputBoard), from, to, scoreTable(opts.costume), opts.sword);
  return { board: fromGrid(t.board), score: t.score, captured: t.captured, enemy: t.enemy, dead: t.dead, sword: t.sword, swordNext: t.swordNext, nCaptured: t.nCaptured };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    solve: solve,
    _test: { attackRange: attackRange, moveRange: moveRange, selfMoves: selfMoves, dangerSet: dangerSet, transition: transition, toGrid: toGrid, evaluate: evaluate }
  };
}
