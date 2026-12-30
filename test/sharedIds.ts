import {fixture} from './fixture'

const marker =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><marker id="tip" viewBox="0 0 10 10" refX="5" refY="5"><path fill="#da2758" d="M0 0h10v10H0z"/></marker><path d="M20 50h60" stroke="#227782" stroke-width="8" marker-end="url(#tip)"/></svg>'

/** Two drawings that differ only inside something both of them call by the same name. */
export const sharedIds: Record<string, [string, string]> = Object.fromEntries(
  Object.entries({
    'gradient': [fixture('sunset.svg'), '#ffbe47', '#47beff'],
    'clip path': [fixture('clip.svg'), 'r="45"', 'r="20"'],
    'mask': [fixture('moon.svg'), 'r="32"', 'r="12"'],
    'filter': [fixture('blur.svg'), 'stdDeviation="4"', 'stdDeviation="12"'],
    'pattern': [fixture('pattern.svg'), 'r="4"', 'r="2"'],
    'marker': [marker, '#da2758', '#47beff'],
    'symbol': [fixture('symbols.svg'), 'M5 0Q5 5 10 5Q5 5 5 10Q5 5 0 5Q5 5 5 0', 'M0 0h10v10H0z'],
  }).map(([kind, [drawing, from, to]]) => [kind, [drawing, drawing.replace(from, to)]]),
)
