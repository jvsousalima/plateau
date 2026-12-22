import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { upgradePrice, type Economy } from '../src/engine/economy.js';
import { toLuau } from '../src/engine/luau.js';
import { EXAMPLES } from '../src/examples.js';

const READ = `
local serde = require("@lune/serde")
local Economy = require("./economy")
local prices = {}
for index in Economy.upgrades do
	prices[index] = { Economy.upgradePrice(index, 0), Economy.upgradePrice(index, 25) }
end
print(serde.encode("json", { stages = Economy.stages, income = Economy.income, prices = prices }))
`;

it('exports a Luau module with the same numbers', () => {
  const economy: Economy = structuredClone(EXAMPLES[0]!);
  economy.stages[0]!.name = 'Quote " slash \\ line\nbreak';
  const folder = mkdtempSync(join(tmpdir(), 'plateau-'));
  try {
    writeFileSync(join(folder, 'economy.luau'), toLuau(economy));
    writeFileSync(join(folder, 'read.luau'), READ);
    const read = JSON.parse(execFileSync('lune', ['run', join(folder, 'read.luau')], { encoding: 'utf8' }));
    expect(read.income).toBe(economy.income);
    expect(read.stages[0].name).toBe('Quote " slash \\ line break');
    expect(read.stages.slice(1)).toEqual(economy.stages.slice(1));
    expect(read.prices).toEqual(economy.upgrades.map((upgrade) => [upgradePrice(upgrade, 0), upgradePrice(upgrade, 25)]));
  } finally {
    rmSync(folder, { recursive: true });
  }
});
