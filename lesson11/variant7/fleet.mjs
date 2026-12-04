export const SIZE = 10
export const FLEET = Object.freeze([4, 3, 3, 2, 2, 2, 1, 1, 1, 1])
export const LETTERS = 'ABCDEFGHIJ'

export function cellKey({ row, col }) {
  return `${row},${col}`
}

export function surroundingCells(cells) {
  const occupied = new Set(cells.map(cellKey))
  const neighbors = new Map()
  for (const { row, col } of cells) {
    for (let r = row - 1; r <= row + 1; r++) {
      for (let c = col - 1; c <= col + 1; c++) {
        const cell = { row: r, col: c }
        const key = cellKey(cell)
        if (onBoard(cell) && !occupied.has(key)) neighbors.set(key, cell)
      }
    }
  }
  return [...neighbors.values()]
}

export function shipCells({ row, col, length, direction }) {
  return Array.from({ length }, (_, step) => ({
    row: row + (direction === 'VERTICAL' ? step : 0),
    col: col + (direction === 'HORIZONTAL' ? step : 0),
  }))
}

export function onBoard({ row, col }) {
  return (
    Number.isInteger(row) &&
    Number.isInteger(col) &&
    row >= 0 &&
    col >= 0 &&
    row < SIZE &&
    col < SIZE
  )
}

export function canPlace(ship, fleet) {
  const cells = shipCells(ship)
  if (!cells.every(onBoard)) return false
  const occupied = fleet.flatMap(shipCells)
  return cells.every(({ row, col }) =>
    occupied.every(
      (cell) => Math.abs(row - cell.row) > 1 || Math.abs(col - cell.col) > 1,
    ),
  )
}

export function randomFleet() {
  const fleet = []
  function addNext() {
    if (fleet.length === FLEET.length) return true
    const length = FLEET[fleet.length]
    const choices = []
    for (let row = 0; row < SIZE; row++) {
      for (let col = 0; col < SIZE; col++) {
        const directions =
          length === 1 ? ['HORIZONTAL'] : ['HORIZONTAL', 'VERTICAL']
        for (const direction of directions) {
          const ship = { row, col, length, direction }
          if (canPlace(ship, fleet)) choices.push(ship)
        }
      }
    }
    while (choices.length) {
      const index = Math.floor(Math.random() * choices.length)
      fleet.push(choices[index])
      choices[index] = choices.at(-1)
      choices.pop()
      if (addNext()) return true
      fleet.pop()
    }
    return false
  }
  addNext()
  return fleet
}
