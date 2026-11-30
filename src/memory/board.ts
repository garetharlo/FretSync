import type {AppSettings} from '../app/settings';
import {FRET_INLAYS} from '../theory/neck';
import {positionKey, type Spot} from './game';

export type Marker = {
  label?: string;
  description?: string;
  state?: 'shown' | 'target' | 'octave' | 'correct' | 'wrong' | 'untested' | 'working' | 'known';
  action?: boolean;
};

export const PHONE_FRET_LIMIT = 6;
const place = (column: number, row: number) => `style="grid-column:${column};grid-row:${row}"`;

export function boardMarkup(
  spots: Spot[], settings: AppSettings, phone: boolean, start: number, end: number,
  markerFor: (spot: Spot) => Marker, focusKey?: string,
) {
  const frets = Array.from({length: end - start + 1}, (_, i) => i + start);
  const open = spots.filter(spot => spot.fret === 0);
  const markers = spots.filter(spot => spot.fret >= start && spot.fret <= end)
    .map(spot => ({spot, ...markerFor(spot)}));
  const left = settings.leftHanded;
  const fretColumn = (fret: number) => left ? end - fret + 1 : fret - start + 2;
  const stringColumn = (string: number) => left ? 7 - string : string + 2;
  const stringRow = (string: number) => 7 - string;
  const fretRow = (fret: number) => fret - start + 2;
  const fretNumber = (fret: number) => fret + (settings.absoluteFrets ? settings.capo : 0);
  const fretHeaders = frets.map(fret =>
    `<span class="memory-fret-number" data-inlay="${fret > 0 && FRET_INLAYS.includes(fret + settings.capo)}"
      ${phone ? place(1, fretRow(fret)) : place(fretColumn(fret), 8)}>${fretNumber(fret)}</span>`).join('');
  // Inlay dots sit on the wood between strings, like the Song screen's neck: one dot, two at the octave.
  const inlays = frets.filter(fret => fret > 0 && FRET_INLAYS.includes(fret + settings.capo)).flatMap(fret => {
    const pairs = (fret + settings.capo) % 12 === 0 ? [[1, 2], [3, 4]] : [[2, 3]];
    return pairs.map(([low]) => {
      const area = phone
        ? `grid-column:${Math.min(stringColumn(low), stringColumn(low + 1))} / span 2;grid-row:${fretRow(fret)}`
        : `grid-column:${fretColumn(fret)};grid-row:${Math.min(stringRow(low), stringRow(low + 1))} / span 2`;
      return `<span class="memory-inlay" aria-hidden="true" style="${area}"></span>`;
    });
  }).join('');
  // Frets get a little narrower up the neck (1.8% each, as on the Song screen); the open strings sit before the nut.
  const ordered = left ? [...frets].reverse() : frets;
  const fretTracks = ordered.map(fret => fret === 0 ? '72px' : `minmax(48px,${(0.982 ** (fret - 1)).toFixed(3)}fr)`).join(' ');
  const columns = phone ? '' : `grid-template-columns:${left ? `${fretTracks} 56px` : `56px ${fretTracks}`};`;
  const woodFrom = !phone && start === 0 ? 72 : 0;
  const stringHeaders = open.map(({string, name}) =>
    `<span class="memory-string-name" aria-label="String ${6 - string}, ${name}"
      ${phone ? place(stringColumn(string), 1) : place(left ? frets.length + 1 : 1, stringRow(string))}>${name}</span>`).join('');
  const tabStop = markers.find(cell => cell.action && positionKey(cell.spot) === focusKey)
    ?? markers.find(cell => cell.action);
  const arranged = markers.map(cell => {
    const {spot, action, description, label = '', state = ''} = cell;
    const {fret, string} = spot;
    const key = positionKey(spot);
    const column = phone ? stringColumn(string) : fretColumn(fret);
    const row = phone ? fretRow(fret) : stringRow(string);
    const fretLabel = fret === 0 ? settings.capo ? `Capo ${settings.capo}` : 'Open' : `Fret ${fretNumber(fret)}`;
    const where = `String ${6 - string}, ${fretLabel}`;
    const accessible = where + (description ? ', ' + description : label ? ', ' + label : '');
    const attributes = `class="memory-cell" data-spot="${key}" data-state="${state}" data-fret="${fret}"
      data-string="${string}" aria-label="${accessible}" ${place(column, row)}`;
    const content = `<span class="memory-marker" aria-hidden="true">${label}</span>`;
    return {row, column, html: action
      ? `<button type="button" ${attributes} data-action="spot" data-key="spot-${key}" data-row="${row}"
          data-col="${column}" tabindex="${cell === tabStop ? 0 : -1}">${content}</button>`
      : `<span ${attributes} ${description ? 'role="img"' : 'aria-hidden="true"'}>${content}</span>`};
  }).sort((a, b) => a.row - b.row || a.column - b.column);
  return `<div class="memory-neck${phone ? ' memory-neck-upright' : ''}${left ? ' memory-neck-left' : ''}"
    style="--frets:${frets.length};--wood-from:${woodFrom}px;${columns}" role="group" aria-label="Fretboard, frets ${fretNumber(start)} to ${fretNumber(end)}">
    ${fretHeaders}${stringHeaders}${inlays}${arranged.map(cell => cell.html).join('')}
  </div>`;
}
