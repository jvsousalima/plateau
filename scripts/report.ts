/** Prints the result of the examples, or of an economy exported by the site: npm run report file.json */
import { readFileSync } from 'node:fs';
import { analyze } from '../src/engine/analyze.js';
import { parseEconomy } from '../src/engine/economy.js';
import { simulate } from '../src/engine/simulate.js';
import { smooth } from '../src/engine/smooth.js';
import { EXAMPLES } from '../src/examples.js';

const PLAYERS = 5000;
const file = process.argv[2];
const economies = file ? [parseEconomy(JSON.parse(readFileSync(file, 'utf8')))] : EXAMPLES;
const minutes = (seconds: number | null | undefined) => (seconds == null ? '-' : (seconds / 60).toFixed(1));

for (const economy of economies) {
  for (const [label, version] of [['as designed', economy], ['smoothed', smooth(economy)]] as const) {
    const start = performance.now();
    const outcomes = simulate(version, 0, PLAYERS);
    const took = performance.now() - start;
    const report = analyze(version, outcomes);
    console.log(
      `\n${economy.name}, ${label}: ${report.finished} finished, ${report.quitWaiting} quit waiting, ` +
        `${report.quitOther} left, wall: ${report.wall === null ? 'none' : report.places[report.wall]!.name} ` +
        `(${took.toFixed(0)} ms)`,
    );
    console.table(
      report.places.map((place, index) => ({
        place: place.name,
        price: index ? version.stages[index - 1]!.price : 0,
        arrived: place.arrived,
        quit: `${(place.quitRate * 100).toFixed(1)}%`,
        left: place.quitOther,
        'wait (min)': place.wait?.map(minutes).join(' / ') ?? '-',
        'played (min)': minutes(place.played),
      })),
    );
  }
}
