import type { Economy, Effect } from './economy.js';

const quote = (text: string) =>
  `"${text.replace(/[\\"]/g, '\\$&').replace(/[\u0000-\u001f\u007f]/g, ' ')}"`;

function effectFields({ add, multiply }: Effect): string[] {
  return [
    ...(add !== undefined ? [`add = ${add}`] : []),
    ...(multiply !== undefined ? [`multiply = ${multiply}`] : []),
  ];
}

const row = (fields: string[]) => `\t\t{ ${fields.join(', ')} },`;

/** A ModuleScript with the numbers of the economy, ready to be required by a game. */
export function toLuau(economy: Economy): string {
  return `--!strict
local Economy = {
	currency = ${quote(economy.currency)},
	income = ${economy.income}, -- per second
	offline = { efficiency = ${economy.offline.efficiency}, maxHours = ${economy.offline.maxHours} },
	stages = {
${economy.stages
  .map((stage) =>
    row([
      `name = ${quote(stage.name)}`,
      `price = ${stage.price}`,
      ...effectFields(stage),
      ...(stage.reset ? ['reset = true'] : []),
    ]),
  )
  .join('\n')}
	},
	upgrades = {
${economy.upgrades
  .map((upgrade) =>
    row([
      `name = ${quote(upgrade.name)}`,
      `price = ${upgrade.price}`,
      `growth = ${upgrade.growth}`,
      `max = ${upgrade.max}`,
      `from = ${upgrade.from}`,
      ...effectFields(upgrade),
    ]),
  )
  .join('\n')}
	},
}

-- Price of the next level of an upgrade, given how many levels the player owns.
function Economy.upgradePrice(index: number, owned: number): number
	local upgrade = Economy.upgrades[index]
	return math.floor(upgrade.price * upgrade.growth ^ owned)
end

return Economy
`;
}
