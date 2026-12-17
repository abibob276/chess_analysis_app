const STORAGE_KEY = "shaxmat_multi_games_v1";
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

let game = new Chess();
let board = null;
let stockfish = null;
let targetDepth = 16;
let isEngineReady = false;
let currentBestMove = null;
let myColor = "w";

// Tahlil holati
let activeAnalysisMode = "none"; // 'mine' | 'opponent' | 'none'
let lastEvalWhiteCp = 0; // oxirgi oqlar foydasiga cp baho
let evalByFen = {}; // fen -> { cp, bestMove }

// Click-to-move holati
let selectedSquare = null;
let pendingPromotion = null; // { from, to }

// Ko'p o'yinlar holati (har birida startFen, moves[], currentIndex, badges[])
let sessions = [];
let activeSessionId = null;

function createSession(name, index) {
  return {
    id: "game_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    name: name || `O‘yin #${index}`,
    startFen: START_FEN,
    moves: [], // verbose move obyektlari yoki SAN satrlari
    currentIndex: 0, // 0..moves.length
    myColor: "w",
    targetDepth: 16,
  };
}

function loadSessions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.sessions) && parsed.sessions.length > 0) {
        sessions = parsed.sessions;
        activeSessionId =
          parsed.activeSessionId &&
          sessions.some((s) => s.id === parsed.activeSessionId)
            ? parsed.activeSessionId
            : sessions[0].id;
        return;
      }
    }
  } catch (e) {
    console.warn("Saqlangan o'yinlarni o'qishda xatolik:", e);
  }
  const first = createSession("O‘yin #1", 1);
  sessions = [first];
  activeSessionId = first.id;
}

function saveSessions() {
  const current = getActiveSession();
  if (current) {
    current.myColor = myColor;
    current.targetDepth = targetDepth;
  }
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ sessions, activeSessionId }),
    );
  } catch (e) {
    console.warn("Saqlashda xatolik:", e);
  }
}

function getActiveSession() {
  return sessions.find((s) => s.id === activeSessionId) || sessions[0];
}

function rebuildGameFromSession(session) {
  const g = new Chess();
  if (session.startFen && session.startFen !== START_FEN) {
    g.load(session.startFen);
  }
  const limit = Math.min(session.currentIndex, session.moves.length);
  for (let i = 0; i < limit; i++) {
    const m = session.moves[i];
    g.move(
      typeof m === "string"
        ? m
        : { from: m.from, to: m.to, promotion: m.promotion || "q" },
    );
  }
  return g;
}

function renderTabs() {
  const container = document.getElementById("game-tabs");
  container.innerHTML = "";

  sessions.forEach((session) => {
    const tab = document.createElement("div");
    tab.className =
      "game-tab" + (session.id === activeSessionId ? " active" : "");

    const dot = document.createElement("span");
    dot.className =
      "tab-side-dot " + (session.myColor === "w" ? "white" : "black");

    const title = document.createElement("span");
    title.className = "tab-title";
    title.textContent = session.name;

    const actions = document.createElement("div");
    actions.className = "tab-actions";

    const renameBtn = document.createElement("button");
    renameBtn.className = "tab-action";
    renameBtn.title = "Nomini o'zgartirish";
    renameBtn.textContent = "✎";
    renameBtn.onclick = (e) => {
      e.stopPropagation();
      const newName = prompt("O‘yin nomini kiriting:", session.name);
      if (newName && newName.trim()) {
        session.name = newName.trim();
        saveSessions();
        renderTabs();
        if (session.id === activeSessionId) {
          document.getElementById("active-game-title").textContent =
            session.name;
        }
      }
    };

    actions.appendChild(renameBtn);

    if (sessions.length > 1) {
      const closeBtn = document.createElement("button");
      closeBtn.className = "tab-action close";
      closeBtn.title = "O‘yinni yopish";
      closeBtn.textContent = "×";
      closeBtn.onclick = (e) => {
        e.stopPropagation();
        deleteSession(session.id);
      };
      actions.appendChild(closeBtn);
    }

    tab.appendChild(dot);
    tab.appendChild(title);
    tab.appendChild(actions);

    tab.onclick = () => switchSession(session.id);
    container.appendChild(tab);
  });
}

function switchSession(id) {
  if (id === activeSessionId) return;
  saveSessions();
  activeSessionId = id;
  clearSelection();
  applySessionState();
}

function getNextSessionNumber() {
  let maxNum = 0;
  for (const s of sessions) {
    const match = String(s.name || "").match(/#(\d+)/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) {
        maxNum = num;
      }
    }
  }
  return maxNum + 1;
}

function addNewSession() {
  saveSessions();
  const nextNum = getNextSessionNumber();
  const newSess = createSession(`O‘yin #${nextNum}`, nextNum);
  sessions.push(newSess);
  activeSessionId = newSess.id;
  clearSelection();
  applySessionState();
}

function deleteSession(id) {
  if (sessions.length <= 1) return;
  const idx = sessions.findIndex((s) => s.id === id);
  if (idx === -1) return;
  sessions.splice(idx, 1);
  if (activeSessionId === id) {
    const nextIdx = Math.min(idx, sessions.length - 1);
    activeSessionId = sessions[nextIdx].id;
  }
  saveSessions();
  clearSelection();
  applySessionState();
}

function applySessionState() {
  const session = getActiveSession();
  if (!session) return;

  game = rebuildGameFromSession(session);
  myColor = session.myColor || "w";
  targetDepth = session.targetDepth || 16;

  document.getElementById("active-game-title").textContent = session.name;
  document.getElementById("target-depth-label").textContent = targetDepth;
  document.getElementById("depth-slider").value = targetDepth;

  document
    .getElementById("btn-play-white")
    .classList.toggle("active", myColor === "w");
  document
    .getElementById("btn-play-black")
    .classList.toggle("active", myColor === "b");

  board.orientation(myColor === "w" ? "white" : "black");
  board.position(game.fen(), false);

  renderTabs();
  renderAllVisuals();
  onTurnChanged();
}

// --- Material (donalar) farqi ---
function updateMaterialDisplay() {
  const values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const startCounts = {
    w: { p: 8, n: 2, b: 2, r: 2, q: 1 },
    b: { p: 8, n: 2, b: 2, r: 2, q: 1 },
  };
  const current = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0 },
  };

  const b = game.board();
  let whitePts = 0;
  let blackPts = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = b[r][c];
      if (!p) continue;
      if (p.type !== "k") {
        current[p.color][p.type]++;
        if (p.color === "w") whitePts += values[p.type];
        else blackPts += values[p.type];
      }
    }
  }

  const symBlack = { q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
  const symWhite = { q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" };
  let capByWhite = "";
  let capByBlack = "";

  for (const t of ["q", "r", "b", "n", "p"]) {
    const lostBlack = Math.max(0, startCounts.b[t] - current.b[t]);
    const lostWhite = Math.max(0, startCounts.w[t] - current.w[t]);
    capByWhite += symBlack[t].repeat(lostBlack);
    capByBlack += symWhite[t].repeat(lostWhite);
  }

  document.getElementById("captured-by-white").textContent = capByWhite || "—";
  document.getElementById("captured-by-black").textContent = capByBlack || "—";

  const diff = whitePts - blackPts;
  document.getElementById("diff-white").textContent =
    diff > 0 ? `+${diff}` : "";
  document.getElementById("diff-black").textContent =
    diff < 0 ? `+${Math.abs(diff)}` : "";
}

// --- Kataklarni ajratish (oxirgi yurish, shoh, selected, legal moves) ---
function clearBoardHighlights() {
  const $b = $("#board");
  $b.find(".square-55d63").removeClass(
    "sq-selected sq-last-move sq-in-check legal-dot legal-capture legal-dot-wrapper",
  );
}

function findKingSquare(color) {
  const b = game.board();
  const files = "abcdefgh";
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = b[r][c];
      if (p && p.type === "k" && p.color === color) {
        return files[c] + (8 - r);
      }
    }
  }
  return null;
}

function renderBoardHighlights() {
  clearBoardHighlights();
  const session = getActiveSession();

  // 1) Oxirgi yurish (from & to)
  if (session && session.currentIndex > 0) {
    const hist = game.history({ verbose: true });
    const lastMove = hist[hist.length - 1];
    if (lastMove) {
      $(`#board .square-${lastMove.from}`).addClass("sq-last-move");
      $(`#board .square-${lastMove.to}`).addClass("sq-last-move");
    }
  }

  // 2) Shoh (Check) katagi qizil
  if (game.in_check()) {
    const kingSq = findKingSquare(game.turn());
    if (kingSq) {
      $(`#board .square-${kingSq}`).addClass("sq-in-check");
    }
  }

  // 3) Tanlangan dona va mumkin bo'lgan yurishlar
  if (selectedSquare) {
    $(`#board .square-${selectedSquare}`).addClass("sq-selected");
    const moves = game.moves({ square: selectedSquare, verbose: true });
    moves.forEach((m) => {
      const $sq = $(`#board .square-${m.to}`);
      $sq.addClass("legal-dot-wrapper");
      if (m.captured) {
        $sq.addClass("legal-capture");
      } else {
        $sq.addClass("legal-dot");
      }
    });
  }
}

function clearSelection() {
  selectedSquare = null;
  renderBoardHighlights();
}

function renderMoveHistory() {
  const session = getActiveSession();
  const container = document.getElementById("pgn-display");
  const countLabel = document.getElementById("move-count-label");
  const moves = session ? session.moves : [];
  const activeIdx = session ? session.currentIndex : 0;

  countLabel.textContent = `${activeIdx} / ${moves.length} yurish`;

  if (moves.length === 0) {
    container.innerHTML = "Yurish boshlang...";
    return;
  }

  let html = "";
  for (let i = 0; i < moves.length; i += 2) {
    const moveNumber = Math.floor(i / 2) + 1;
    const wMove = moves[i];
    const bMove = moves[i + 1];

    const renderCell = (mv, idx) => {
      if (!mv) return `<span class="move-san"></span>`;
      const san = typeof mv === "string" ? mv : mv.san;
      const isCur = idx === activeIdx - 1 ? " current" : "";
      return `<span class="move-san${isCur}">${san}</span>`;
    };

    html += `
      <div class="move-row">
        <span class="move-num">${moveNumber}.</span>
        ${renderCell(wMove, i)}
        ${renderCell(bMove, i + 1)}
      </div>
    `;
  }

  container.innerHTML = html;
  const curEl = container.querySelector(".move-san.current");
  if (curEl) {
    curEl.scrollIntoView({ block: "nearest" });
  } else {
    container.scrollTop = container.scrollHeight;
  }
}

function updateNavAndAnalysisButtons() {
  const session = getActiveSession();
  const canUndo = session && session.currentIndex > 0;
  const canRedo = session && session.currentIndex < session.moves.length;

  document.getElementById("btn-undo").disabled = !canUndo;
  document.getElementById("btn-redo").disabled = !canRedo;

  const isMyTurn = game.turn() === myColor && !game.game_over();
  const isOpponentTurn = game.turn() !== myColor && !game.game_over();

  // Tahlil 1 faqat mening navbatimda aktiv, Tahlil 2 faqat raqib navbatida aktiv
  document.getElementById("btn-analyze-1").disabled = !isMyTurn;
  document.getElementById("btn-analyze-2").disabled = !isOpponentTurn;
}

function renderAllVisuals() {
  board.position(game.fen(), false);
  renderMoveHistory();
  renderBoardHighlights();
  updateMaterialDisplay();
  updateNavAndAnalysisButtons();
}

// --- Yurish bajarish (drag yoki click-to-move) ---
function executeMove(from, to, promotion) {
  const session = getActiveSession();
  if (!session) return false;

  const move = game.move({ from, to, promotion: promotion || "q" });
  if (!move) return false;

  // Agar orqaga qaytib boshqa yurish qilingan bo'lsa -> yangi tarmoq
  if (session.currentIndex < session.moves.length) {
    session.moves = session.moves.slice(0, session.currentIndex);
  }

  session.moves.push(move);
  session.currentIndex = session.moves.length;

  clearSelection();
  saveSessions();
  renderAllVisuals();
  onTurnChanged();
  return true;
}

function checkPromotionNeeded(from, to) {
  const piece = game.get(from);
  if (!piece || piece.type !== "p") return false;
  if (piece.color === "w" && to[1] === "8") return true;
  if (piece.color === "b" && to[1] === "1") return true;
  return false;
}

function openPromotionModal(from, to) {
  pendingPromotion = { from, to };
  const modal = document.getElementById("promo-modal");
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
}

function closePromotionModal() {
  pendingPromotion = null;
  const modal = document.getElementById("promo-modal");
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
}

function tryMove(from, to) {
  // Yurish legal ekanini tekshirish
  const legal = game.moves({ square: from, verbose: true });
  const isLegal = legal.some((m) => m.to === to);
  if (!isLegal) return false;

  if (checkPromotionNeeded(from, to)) {
    openPromotionModal(from, to);
    return true;
  }
  return executeMove(from, to, "q");
}

// --- Stockfish dvigateli ---
async function initStockfish() {
  try {
    const response = await fetch(
      "https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js",
    );
    const scriptText = await response.text();
    const blob = new Blob([scriptText], {
      type: "application/javascript",
    });
    const workerUrl = URL.createObjectURL(blob);
    stockfish = new Worker(workerUrl);

    stockfish.onmessage = function (event) {
      const line = event.data;

      if (line === "uciok") {
        isEngineReady = true;
        const badge = document.getElementById("engine-status");
        badge.textContent = "Stockfish tayyor";
        badge.classList.add("ready");
        onTurnChanged();
        return;
      }

      if (activeAnalysisMode === "none") return;

      if (line.startsWith("info depth")) {
        parseEngineInfo(line);
      }

      if (line.startsWith("bestmove")) {
        const match = line.match(/bestmove\s([a-h][1-8][a-h][1-8][qrbn]?)/);
        if (match) {
          currentBestMove = match[1];
          const fen = game.fen();
          if (!evalByFen[fen]) evalByFen[fen] = {};
          evalByFen[fen].bestMove = currentBestMove;
          evalByFen[fen].cp = lastEvalWhiteCp;
          drawBestMoveArrow(currentBestMove, activeAnalysisMode === "opponent");
        }
      }
    };

    stockfish.postMessage("uci");
  } catch (err) {
    document.getElementById("engine-status").textContent =
      "Dvigatel yuklanmadi";
    console.error(err);
  }
}

function parseEngineInfo(line) {
  const depthMatch = line.match(/depth\s(\d+)/);
  const cpMatch = line.match(/score\scp\s(-?\d+)/);
  const mateMatch = line.match(/score\smate\s(-?\d+)/);
  const pvMatch = line.match(/pv\s(.+)/);

  if (depthMatch) {
    document.getElementById("current-depth").textContent = depthMatch[1];
  }

  const turnMultiplier = game.turn() === "w" ? 1 : -1;

  if (mateMatch) {
    const mateIn = parseInt(mateMatch[1], 10) * turnMultiplier;
    lastEvalWhiteCp = mateIn > 0 ? 10000 : -10000;
    const text = mateIn > 0 ? `M${mateIn}` : `-M${Math.abs(mateIn)}`;
    document.getElementById("eval-score").textContent = text;
    document.getElementById("eval-bar-text").textContent = text;
    updateEvalBar(mateIn > 0 ? 100 : 0);
  } else if (cpMatch) {
    const whiteCp = parseInt(cpMatch[1], 10) * turnMultiplier;
    lastEvalWhiteCp = whiteCp;
    const pawns = whiteCp / 100;
    const formatted = (pawns > 0 ? "+" : "") + pawns.toFixed(2);
    document.getElementById("eval-score").textContent = formatted;
    document.getElementById("eval-bar-text").textContent = pawns.toFixed(1);

    const winChance = 50 + 50 * (2 / (1 + Math.exp(-0.38 * pawns)) - 1);
    updateEvalBar(winChance);
  }

  if (pvMatch) {
    const uciMoves = pvMatch[1].split(" ");
    const sanMoves = convertUciToSan(uciMoves.slice(0, 6));
    if (sanMoves.length > 0) {
      const bestEl = document.getElementById("best-move");
      bestEl.classList.remove("waiting");
      bestEl.classList.toggle(
        "opponent-mode",
        activeAnalysisMode === "opponent",
      );
      bestEl.textContent = `${sanMoves[0]} (${uciMoves[0]})`;
      drawBestMoveArrow(uciMoves[0], activeAnalysisMode === "opponent");
    }
  }
}

function convertUciToSan(uciList) {
  const tempGame = new Chess(game.fen());
  const sanList = [];
  for (const uci of uciList) {
    const move = tempGame.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4] || "q",
    });
    if (!move) break;
    sanList.push(move.san);
  }
  return sanList;
}

function updateEvalBar(whitePercent) {
  const clamped = Math.max(4, Math.min(96, whitePercent));
  document.getElementById("eval-fill").style.height = clamped + "%";
}

function drawBestMoveArrow(uciMove, isOpponent = false) {
  const svg = document.getElementById("arrow-overlay");
  svg.innerHTML = "";
  if (!uciMove || uciMove.length < 4) return;

  const from = uciMove.slice(0, 2);
  const to = uciMove.slice(2, 4);
  const isFlipped = board.orientation() === "black";

  const getCoords = (sq) => {
    const file = sq.charCodeAt(0) - 97;
    const rank = parseInt(sq[1], 10) - 1;
    const x = isFlipped ? (7 - file) * 60 + 30 : file * 60 + 30;
    const y = isFlipped ? rank * 60 + 30 : (7 - rank) * 60 + 30;
    return { x, y };
  };

  const start = getCoords(from);
  const end = getCoords(to);
  const color = isOpponent
    ? "rgba(56, 139, 253, 0.9)"
    : "rgba(46, 160, 67, 0.9)";

  const defs = `
    <defs>
      <marker id="arrowhead" markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto">
        <polygon points="0 0, 4 2, 0 4" fill="${color}" />
      </marker>
    </defs>`;

  const line = `<line x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}"
    stroke="${color}" stroke-width="9" stroke-linecap="round"
    marker-end="url(#arrowhead)" />`;

  svg.innerHTML = defs + line;
}

function stopEngineAndClearArrow() {
  if (stockfish) stockfish.postMessage("stop");
  document.getElementById("arrow-overlay").innerHTML = "";
  currentBestMove = null;
}

function startAnalysis(mode) {
  if (!isEngineReady || !stockfish) return;
  if (game.game_over()) return;

  stopEngineAndClearArrow();
  activeAnalysisMode = mode;

  const titleEl = document.getElementById("best-move-title");
  const bestEl = document.getElementById("best-move");
  bestEl.classList.remove("waiting");
  bestEl.classList.toggle("opponent-mode", mode === "opponent");
  titleEl.textContent =
    mode === "opponent"
      ? "Raqib uchun eng yaxshi yurish"
      : "Siz uchun eng yaxshi yurish";
  bestEl.textContent = "Hisoblanmoqda...";

  stockfish.postMessage(`position fen ${game.fen()}`);
  stockfish.postMessage(`go depth ${targetDepth}`);
}

function onTurnChanged() {
  stopEngineAndClearArrow();
  updateNavAndAnalysisButtons();

  const bestEl = document.getElementById("best-move");
  const titleEl = document.getElementById("best-move-title");

  if (game.game_over()) {
    activeAnalysisMode = "none";
    bestEl.classList.remove("waiting", "opponent-mode");
    bestEl.textContent = game.in_checkmate() ? "Mot!" : "Durang";
    return;
  }

  // Tahlil 1 avtomatik ishlaydi (faqat mening navbatimda)
  if (game.turn() === myColor) {
    startAnalysis("mine");
  } else {
    // Tahlil 2 avto ISHLAMAYDI
    activeAnalysisMode = "none";
    titleEl.textContent = "Raqib navbati";
    bestEl.classList.remove("opponent-mode");
    bestEl.classList.add("waiting");
    bestEl.textContent = "Ko‘rish uchun «Tahlil 2» ni bosing";
    document.getElementById("current-depth").textContent = "-";
  }
}

function setPlayerColor(color) {
  myColor = color;
  document
    .getElementById("btn-play-white")
    .classList.toggle("active", color === "w");
  document
    .getElementById("btn-play-black")
    .classList.toggle("active", color === "b");
  board.orientation(color === "w" ? "white" : "black");
  saveSessions();
  renderTabs();
  renderBoardHighlights();
  onTurnChanged();
}

// --- Taxta (drag & drop + click-to-move) ---
board = Chessboard("board", {
  draggable: true,
  position: "start",
  pieceTheme: "https://chessboardjs.com/img/chesspieces/wikipedia/{piece}.png",
  onDragStart: (source, piece) => {
    if (game.game_over()) return false;
    if (
      (game.turn() === "w" && piece.search(/^b/) !== -1) ||
      (game.turn() === "b" && piece.search(/^w/) !== -1)
    ) {
      return false;
    }
    selectedSquare = source;
    renderBoardHighlights();
  },
  onDrop: (source, target) => {
    if (source === target) return;
    if (!tryMove(source, target)) return "snapback";
  },
  onSnapEnd: () => {
    board.position(game.fen(), false);
    renderBoardHighlights();
  },
});

// Click-to-move hodisasi
$("#board").on("click", ".square-55d63", function () {
  if (game.game_over()) return;
  const classes = $(this).attr("class").split(/\s+/);
  const sqClass = classes.find((c) => /^square-[a-h][1-8]$/.test(c));
  if (!sqClass) return;
  const square = sqClass.replace("square-", "");
  const piece = game.get(square);

  if (selectedSquare) {
    if (selectedSquare === square) {
      clearSelection();
      return;
    }
    if (piece && piece.color === game.turn()) {
      selectedSquare = square;
      renderBoardHighlights();
      return;
    }
    if (!tryMove(selectedSquare, square)) {
      clearSelection();
    }
  } else {
    if (piece && piece.color === game.turn()) {
      selectedSquare = square;
      renderBoardHighlights();
    }
  }
});

// Promotion tanlov tugmalari
document.querySelectorAll(".promo-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (!pendingPromotion) return;
    const { from, to } = pendingPromotion;
    const piece = btn.dataset.piece;
    closePromotionModal();
    executeMove(from, to, piece);
  });
});

// --- Boshqaruv tugmalari ---
document
  .getElementById("btn-new-game")
  .addEventListener("click", addNewSession);

document
  .getElementById("btn-play-white")
  .addEventListener("click", () => setPlayerColor("w"));
document
  .getElementById("btn-play-black")
  .addEventListener("click", () => setPlayerColor("b"));

document.getElementById("btn-undo").addEventListener("click", () => {
  const session = getActiveSession();
  if (!session || session.currentIndex <= 0) return;
  session.currentIndex--;
  game = rebuildGameFromSession(session);
  clearSelection();
  saveSessions();
  renderAllVisuals();
  onTurnChanged();
});

document.getElementById("btn-redo").addEventListener("click", () => {
  const session = getActiveSession();
  if (!session || session.currentIndex >= session.moves.length) return;
  session.currentIndex++;
  game = rebuildGameFromSession(session);
  clearSelection();
  saveSessions();
  renderAllVisuals();
  onTurnChanged();
});

document.getElementById("btn-reset").addEventListener("click", () => {
  const session = getActiveSession();
  if (!session) return;
  session.startFen = START_FEN;
  session.moves = [];
  session.currentIndex = 0;
  game = new Chess();
  clearSelection();
  saveSessions();
  renderAllVisuals();
  onTurnChanged();
});

document.getElementById("btn-analyze-1").addEventListener("click", () => {
  if (game.turn() === myColor && !game.game_over()) {
    startAnalysis("mine");
  }
});

document.getElementById("btn-analyze-2").addEventListener("click", () => {
  if (game.turn() !== myColor && !game.game_over()) {
    startAnalysis("opponent");
  }
});

document.getElementById("depth-slider").addEventListener("input", (e) => {
  targetDepth = parseInt(e.target.value, 10);
  document.getElementById("target-depth-label").textContent = targetDepth;
});

document.getElementById("depth-slider").addEventListener("change", () => {
  saveSessions();
  if (activeAnalysisMode !== "none") {
    startAnalysis(activeAnalysisMode);
  }
});

window.addEventListener("resize", () => {
  if (board) board.resize();
  renderBoardHighlights();
});

// --- TEZKOR POZITSIYA KIRITISH ---
let setupBoard = null;
let selectedPalettePiece = "wP";
let activeSetupMode = "board";

function buildCastlingString() {
  let c = "";
  if (document.getElementById("cast-wk").checked) c += "K";
  if (document.getElementById("cast-wq").checked) c += "Q";
  if (document.getElementById("cast-bk").checked) c += "k";
  if (document.getElementById("cast-bq").checked) c += "q";
  return c || "-";
}

function syncCastlingCheckboxesFromFen(fen) {
  const parts = fen.split(" ");
  const cast = parts[2] || "-";
  document.getElementById("cast-wk").checked = cast.includes("K");
  document.getElementById("cast-wq").checked = cast.includes("Q");
  document.getElementById("cast-bk").checked = cast.includes("k");
  document.getElementById("cast-bq").checked = cast.includes("q");
  document.getElementById("setup-turn").value = parts[1] === "b" ? "b" : "w";
}

function composeSetupFen() {
  const posObj = setupBoard.position();
  const rows = [];

  for (let rank = 8; rank >= 1; rank--) {
    let emptyCount = 0;
    let rowStr = "";
    const files = ["a", "b", "c", "d", "e", "f", "g", "h"];

    for (const file of files) {
      const sq = file + rank;
      const piece = posObj[sq];
      if (!piece) {
        emptyCount++;
      } else {
        if (emptyCount > 0) {
          rowStr += emptyCount;
          emptyCount = 0;
        }
        const color = piece[0];
        const type = piece[1].toLowerCase();
        rowStr += color === "w" ? type.toUpperCase() : type;
      }
    }

    if (emptyCount > 0) rowStr += emptyCount;
    rows.push(rowStr);
  }

  const turn = document.getElementById("setup-turn").value;
  const castling = buildCastlingString();
  return `${rows.join("/")} ${turn} ${castling} - 0 1`;
}

function openPositionModal() {
  const modal = document.getElementById("pos-modal");
  const errEl = document.getElementById("setup-error");
  errEl.textContent = "";
  document.getElementById("raw-pos-input").value = "";

  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");

  const currentFen = game.fen();
  syncCastlingCheckboxesFromFen(currentFen);

  if (!setupBoard) {
    setupBoard = Chessboard("setup-board", {
      draggable: false,
      position: currentFen,
      orientation: myColor === "w" ? "white" : "black",
      pieceTheme:
        "https://chessboardjs.com/img/chesspieces/wikipedia/{piece}.png",
    });

    $("#setup-board").on("click", ".square-55d63", function () {
      const classes = $(this).attr("class").split(/\s+/);
      const sqClass = classes.find((c) => /^square-[a-h][1-8]$/.test(c));
      if (!sqClass) return;
      const square = sqClass.replace("square-", "");

      const currentPos = setupBoard.position();
      if (selectedPalettePiece === "CLEAR") {
        delete currentPos[square];
      } else if (currentPos[square] === selectedPalettePiece) {
        delete currentPos[square];
      } else {
        currentPos[square] = selectedPalettePiece;
      }
      setupBoard.position(currentPos, false);
    });
  } else {
    setupBoard.orientation(myColor === "w" ? "white" : "black");
    setupBoard.position(currentFen, false);
  }
}

function closePositionModal() {
  const modal = document.getElementById("pos-modal");
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
}

function applyLoadedGameState(nextGame, rawMoves) {
  const session = getActiveSession();
  if (!session) return;

  if (rawMoves && rawMoves.length > 0) {
    session.startFen = START_FEN;
    session.moves = rawMoves;
    session.currentIndex = rawMoves.length;
  } else {
    session.startFen = nextGame.fen();
    session.moves = [];
    session.currentIndex = 0;
  }

  game = nextGame;
  clearSelection();
  saveSessions();
  renderAllVisuals();
  onTurnChanged();
  closePositionModal();
}

function applySetupPosition() {
  const errEl = document.getElementById("setup-error");
  errEl.textContent = "";

  if (activeSetupMode === "fenpgn") {
    const raw = document.getElementById("raw-pos-input").value.trim();
    if (!raw) {
      errEl.textContent = "FEN yoki PGN matnini kiriting.";
      return;
    }

    const fenCheck = game.validate_fen(raw);
    if (fenCheck.valid) {
      const nextGame = new Chess();
      if (!nextGame.load(raw)) {
        errEl.textContent = "FEN pozitsiyasini yuklab bo‘lmadi.";
        return;
      }
      applyLoadedGameState(nextGame, null);
      return;
    }

    const pgnGame = new Chess();
    if (pgnGame.load_pgn(raw, { sloppy: true })) {
      applyLoadedGameState(pgnGame, pgnGame.history({ verbose: true }));
      return;
    }

    errEl.textContent =
      "Noto‘g‘ri FEN yoki PGN format. Shohlarni va maydonlarni tekshiring.";
    return;
  }

  const fen = composeSetupFen();
  const validation = game.validate_fen(fen);
  if (!validation.valid) {
    errEl.textContent = `Pozitsiya xato (${validation.error}). Har ikki tomonda 1 tadan shoh bo‘lishi kerak.`;
    return;
  }

  const nextGame = new Chess();
  if (!nextGame.load(fen)) {
    errEl.textContent = "Pozitsiyani qo‘llab bo‘lmadi.";
    return;
  }

  applyLoadedGameState(nextGame, null);
}

document
  .getElementById("btn-setup-pos")
  .addEventListener("click", openPositionModal);
document
  .getElementById("btn-close-modal")
  .addEventListener("click", closePositionModal);
document
  .getElementById("btn-cancel-setup")
  .addEventListener("click", closePositionModal);
document
  .getElementById("btn-apply-setup")
  .addEventListener("click", applySetupPosition);

document.querySelectorAll(".setup-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    activeSetupMode = tab.dataset.mode;
    document
      .querySelectorAll(".setup-tab")
      .forEach((t) => t.classList.toggle("active", t === tab));
    document
      .getElementById("pane-board")
      .classList.toggle("active", activeSetupMode === "board");
    document
      .getElementById("pane-fenpgn")
      .classList.toggle("active", activeSetupMode === "fenpgn");
    document.getElementById("setup-error").textContent = "";
  });
});

document.querySelectorAll(".palette-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    selectedPalettePiece = btn.dataset.piece;
    document
      .querySelectorAll(".palette-btn")
      .forEach((b) => b.classList.toggle("active", b === btn));
  });
});

document.getElementById("btn-setup-start").addEventListener("click", () => {
  setupBoard.position("start", false);
  syncCastlingCheckboxesFromFen(START_FEN);
  document.getElementById("setup-error").textContent = "";
});

document.getElementById("btn-setup-clear").addEventListener("click", () => {
  setupBoard.position({}, false);
  document.getElementById("cast-wk").checked = false;
  document.getElementById("cast-wq").checked = false;
  document.getElementById("cast-bk").checked = false;
  document.getElementById("cast-bq").checked = false;
  document.getElementById("setup-error").textContent = "";
});

// Ishga tushirish
loadSessions();
applySessionState();
initStockfish();
