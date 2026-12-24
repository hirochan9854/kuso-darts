export const numbers = [20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
export const radii = {bull: .30, innerBull: .15, triple: 1.5, double: 3, halfBand: .12};
export const sectorAngle = 2 * Math.PI / numbers.length;
export function hitAt(x, y) {
  const r = Math.hypot(x, y);
  const index = (Math.round(Math.atan2(x, y) / sectorAngle) + 20) % 20;
  const n = numbers[index];
  if (r <= radii.bull) return {tier:'bull', points:50, label:r <= radii.innerBull ? 'D-BULL' : 'S-BULL'};
  if (r > radii.double + radii.halfBand) return {tier:'out', points:0, label:'OUT'};
  if (r >= radii.double - radii.halfBand) return {tier:'double', points:n*2, label:'D'+n};
  if (Math.abs(r-radii.triple) <= radii.halfBand) return {tier:'triple', points:n*3, label:'T'+n};
  return {tier:'single', points:n, label:String(n)};
}
export function newGame(mode) {
  const score = mode === '501' ? 501 : 0;
  return {mode, score, roundStart:score, rounds:[[]], bust:false, finished:false};
}
export function recordHit(game, hit) {
  const current = game.rounds.at(-1);
  current.push(hit);
  if (game.mode === '501') {
    game.score -= hit.points;
    game.bust = game.score < 0;
    if (game.bust) game.score = game.roundStart;
    game.finished = game.score === 0;
  } else {
    game.score += hit.points;
    game.finished = game.rounds.length === 8 && current.length === 3;
  }
}
export function nextRound(game) {
  game.roundStart = game.score;
  game.bust = false;
  game.rounds.push([]);
}

export function roundAward(hits, bust = false) {
  if (bust || hits.length !== 3) return null;
  const first = hits[0];
  const identical = hits.every(hit => hit.label === first.label);
  if (identical && first.label === 'T20') return 'TON 80';
  if (identical && first.label === 'D-BULL') return 'THREE IN THE BLACK';
  if (identical && (first.tier === 'double' || first.tier === 'triple')) return 'THREE IN A BED';
  if (hits.every(hit => hit.tier === 'bull')) return 'HAT TRICK';
  const total = hits.reduce((sum, hit) => sum + hit.points, 0);
  if (total >= 151) return 'HIGH TON';
  if (total >= 100) return 'LOW TON';
  return null;
}
