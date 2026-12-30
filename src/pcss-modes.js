// Modes 3 and 5 keep the original keyboard shortcuts and shader IDs.
// Rows select the map layout. Columns select the PCSS filter.
const modes = [
  [3, 6],
  [7, 5],
]

export const pcssMode = (csm, improved) => modes[Number(csm)][Number(improved)]
export const hasCSM = (mode) => modes[1].includes(mode)
export const isPCSS = (mode) => modes[0].includes(mode) || hasCSM(mode)
export const isImproved = (mode) => mode === modes[0][1] || mode === modes[1][1]
