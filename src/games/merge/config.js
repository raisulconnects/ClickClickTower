// Shared numbers for Merge Drop, in world units. The jar floor is y = 0 and x = 0 is its centre.
/** Real planets in their real size order, smallest first. `r` is the collision radius. */
export const PLANETS = [
  { name: 'Moon', r: 0.27, color: '#cfd2e6' },
  { name: 'Mercury', r: 0.37, color: '#c9a48f' },
  { name: 'Mars', r: 0.5, color: '#ff7a5c' },
  { name: 'Venus', r: 0.63, color: '#ffc36b' },
  { name: 'Earth', r: 0.78, color: '#4fb4ff' },
  { name: 'Neptune', r: 0.95, color: '#5a6cff' },
  { name: 'Uranus', r: 1.14, color: '#7fe6df' },
  { name: 'Saturn', r: 1.34, color: '#f2cf94' },
  { name: 'Jupiter', r: 1.56, color: '#f0a878' },
  { name: 'Sun', r: 1.8, color: '#ffb52e' },
];
export const JAR_W = 6; // inner width
export const JAR_H = 7.8; // rim height
export const LINE_Y = 6.7; // piling up above this ends the run
export const DROP_Y = 8.5; // where the held planet hangs
export const PREVIEW = 4; // upcoming planets on show
export const FEVER_CHAIN = 5;
export const FEVER_SECONDS = 8;
