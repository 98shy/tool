export function validDimensions(rows, columns) {
  return [rows, columns].every((n) => Number.isInteger(n) && n >= 2 && n <= 8);
}

// 미션 빙고판(mode: "mission")은 3×3 고정이고, 칸에 문장을 넣으므로 글자 수 제한이 더 길다.
export const MISSION_SIZE = 3;

export function labelLimit(board) {
  return board.mode === "mission" ? 100 : 20;
}

export function makeBoard(rows, columns, mode) {
  return {
    rows, columns, revision: 0, chickenCount: 0, ...(mode === "mission" ? { mode } : {}),
    cells: Array.from({ length: rows * columns }, () => ({
      label: "", chickenNumber: 0, mission: "", missionName: "", missionBalloons: "", done: false, missionDone: false,
    })),
  };
}

export function hasMission(cell) {
  return Boolean(cell.mission.trim() || cell.missionName?.trim() || cell.missionBalloons);
}

const validBalloons = (value) => typeof value === "string" && /^\d{0,9}$/.test(value);
export const MAX_BALLOONS = 999_999_999;
export const MAX_CHICKENS = 9999;

export function isCellDone(cell) {
  return cell.done || !!cell.chickenNumber;
}

function validChickenAssignments(board) {
  const assigned = new Set();
  return board.cells.every((cell) => {
    const number = cell.chickenNumber === undefined ? 0 : cell.chickenNumber;
    if (number === 0) return true;
    if (!Number.isInteger(number) || number < 1 || number > (board.chickenCount ?? 0) ||
        !cell.label.trim() || assigned.has(number)) return false;
    assigned.add(number);
    return true;
  });
}

function labelKey(value) {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("ko-KR");
}

export function hasDuplicateLabel(board, index, value) {
  if (typeof value !== "string") return false;
  const key = labelKey(value);
  return !!key && board.cells.some((cell, otherIndex) => otherIndex !== index && labelKey(cell.label) === key);
}

export function validBoard(board) {
  return Boolean(board && validDimensions(board.rows, board.columns) &&
    Number.isSafeInteger(board.revision) && board.revision >= 0 &&
    (board.mode === undefined || (board.mode === "mission" &&
      board.rows === MISSION_SIZE && board.columns === MISSION_SIZE)) &&
    (board.chickenCount === undefined || (Number.isInteger(board.chickenCount) &&
      board.chickenCount >= 0 && board.chickenCount <= MAX_CHICKENS)) &&
    Array.isArray(board.cells) && board.cells.length === board.rows * board.columns &&
    board.cells.every((cell) => cell && typeof cell.label === "string" && cell.label.length <= labelLimit(board) &&
      typeof cell.mission === "string" && cell.mission.length <= 180 &&
      (cell.missionName === undefined || (typeof cell.missionName === "string" && cell.missionName.length <= 40)) &&
      (cell.missionBalloons === undefined || validBalloons(cell.missionBalloons)) &&
      typeof cell.done === "boolean" && (!cell.done || !!cell.label.trim()) &&
      (cell.missionDone === undefined || typeof cell.missionDone === "boolean") &&
      (!cell.missionDone || hasMission(cell))) && validChickenAssignments(board));
}

export function bingoLineIndices(board, direction, index) {
  if (direction !== "row" && direction !== "column") return [];
  const isRow = direction === "row";
  const lineCount = isRow ? board.rows : board.columns;
  if (!Number.isInteger(index) || index < 0 || index >= lineCount) return [];
  const length = isRow ? board.columns : board.rows;
  return Array.from({ length }, (_, offset) => isRow ? index * board.columns + offset : offset * board.columns + index);
}

export function updateCell(board, { index, field, value }) {
  if (field === "chickenDelta" && (value === 1 || value === -1)) {
    const previous = board.chickenCount ?? 0;
    const count = Math.min(MAX_CHICKENS, Math.max(0, previous + value));
    if (count !== previous) {
      board.chickenCount = count;
      for (const cell of board.cells) {
        if (cell.chickenNumber > count) cell.chickenNumber = 0;
      }
      board.revision += 1;
    }
    return true;
  }
  if (field === "resetDone" && value === true) {
    if (board.chickenCount || board.cells.some((cell) => cell.done)) {
      board.chickenCount = 0;
      for (const cell of board.cells) {
        cell.done = false;
        cell.chickenNumber = 0;
      }
      board.revision += 1;
    }
    return true;
  }
  if (field === "resetLine") {
    const indices = bingoLineIndices(board, value, index);
    if (!indices.length) return false;
    const successful = indices.map((cellIndex) => board.cells[cellIndex]).filter(isCellDone);
    for (const cell of successful) {
      cell.done = false;
      cell.chickenNumber = 0;
    }
    if (successful.length) board.revision += 1;
    return true;
  }
  if (!Number.isInteger(index) || index < 0 || index >= board.cells.length) return false;
  const cell = board.cells[index];
  if (field === "assignChicken" && Number.isInteger(value) && value > 0 &&
      value <= (board.chickenCount ?? 0) && cell.label.trim()) {
    const previous = board.cells.find((other) => other.chickenNumber === value);
    if (previous === cell) return true;
    if (previous) previous.chickenNumber = 0;
    cell.chickenNumber = value;
  } else if (field === "done" && typeof value === "boolean" && (!value || cell.label.trim())) {
    cell.done = value;
  } else if (field === "missionDone" && typeof value === "boolean" && (!value || hasMission(cell))) {
    cell.missionDone = value;
  } else if (field === "label" && typeof value === "string" && value.length <= labelLimit(board)) {
    if (hasDuplicateLabel(board, index, value)) return false;
    cell.label = value.trim();
    if (!cell.label) {
      cell.done = false;
      cell.chickenNumber = 0;
    }
  } else if (field === "mission" && typeof value === "string" && value.length <= 180) {
    cell.mission = value.trim();
  } else if (field === "missionName" && typeof value === "string" && value.length <= 40) {
    cell.missionName = value.trim();
  } else if (field === "missionBalloons" && validBalloons(value)) {
    cell.missionBalloons = value === "" ? "" : String(Number(value));
  } else if (field === "missionBalloonsDelta" && (value === 100 || value === -100)) {
    const count = Math.min(MAX_BALLOONS, Math.max(0, Number(cell.missionBalloons || 0) + value));
    cell.missionBalloons = count ? String(count) : "";
  } else {
    return false;
  }
  if (!hasMission(cell)) cell.missionDone = false;
  board.revision += 1;
  return true;
}

export function completedLines(board) {
  const { rows, columns, cells } = board;
  const numbers = (length) => Array.from({ length }, (_, index) => index);
  const paths = [
    ...numbers(rows).map((r) => bingoLineIndices(board, "row", r)),
    ...numbers(columns).map((c) => bingoLineIndices(board, "column", c)),
  ];
  if (rows === columns) {
    paths.push(numbers(rows).map((i) => i * columns + i));
    paths.push(numbers(rows).map((i) => i * columns + columns - 1 - i));
  }
  return paths.filter((path) => path.every((index) => isCellDone(cells[index])));
}
