# Plateau

Finds where players get stuck in a game economy and quit, **before the game is live**. It sends 5,000 simulated players through your prices, upgrades and rebirths, and shows where the crowd piles up.

**Live:** https://plateau-economy.vercel.app, in English and in [Brazilian Portuguese](https://plateau-economy.vercel.app/?lang=pt)

![A crowd of dots moving through the places of a game. Many quit in Tundra, in front of a wall](docs/preview.jpg)

Each dot is five players. Above the ground are those still playing, in the place they have reached. Below it are those who quit there: in red, the ones who got tired of waiting; in gray, the ones who left for reasons that have nothing to do with the economy.

## What you can do

- **Drag a price** and watch the crowd react while you drag.
- **Smooth the walls:** finds stage prices that keep people moving. In the pet example, players who make it to the end go from 32% to 62%.
- **Describe your own game:** areas, tycoon buttons, levels or rebirths, upgrades with growing prices, offline income, and who your players are.
- **Take it to your game:** export a Luau ModuleScript or JSON, or share a link. The economy travels inside the link, so nothing is stored on a server.

## Try it

```sh
npm install
npm run dev
```

Open http://localhost:5174. For the numbers in the terminal, run `npm run report`, or `npm run report my-economy.json` with a file exported by the site.

## The model

Every simulated player has a type (casual, regular and dedicated, to begin with) and small personal differences. During a session, they:

1. **Choose what to save for.** Planners work out whether an upgrade gets them to the next stage sooner. Others buy whatever is cheapest.
2. **Wait** until they can afford it.
3. **Quit** if they go too long without being able to buy anything, counting only the time spent playing.

Between sessions they earn offline income up to the cap, and some never come back for reasons of their own.

**What it is not:** a prediction of your retention. How patient people are is an assumption you can edit, and the starting values were not taken from a real game. The result is good for comparing two versions of an economy, and for finding the place where waits suddenly grow.

## Decisions

**Jump from purchase to purchase.** Income is constant between purchases, so the time to the next one is a division. Simulating 5,000 players for two weeks takes about 0.1 second on one core, which is what makes it possible to redo everything while a price is being dragged.

**The same people in both versions.** Personality, schedule and choices come from separate random sources, seeded per player. Changing a price does not change who is in the crowd, so the difference between two results comes from the economy and not from luck.

**Count the wait of those who gave up.** Measuring only completed waits would make the worst walls look short, precisely because people quit in front of them. For those who quit, the simulation counts the whole wait they were facing.

**Separate the two ways of leaving.** Someone who stops playing because life happened is not the fault of a price. Only quitting over the wait counts as a wall.

**Fix from the start onwards.** Arriving earlier at one place changes how much each player brings to the next, so the automatic adjustment always works on the first wall and simulates again.

**Links are input from strangers.** An economy that arrives in a link or a file is checked field by field, has a size limit, and its names only ever reach the page as text.

## Code

| Folder | Contents |
| --- | --- |
| `src/engine/` | Simulation, report, price adjustment and Luau export, with no page code |
| `src/` | Page: crowd (canvas), charts (SVG) and tables, with no framework |
| `scripts/report.ts` | Report in the terminal |

## Tests

```sh
npm test
```

They compare the simulation with cases that can be solved by hand (price divided by income, an upgrade that pays for itself, a rebirth, the offline cap) and run the exported Luau to check that it has the same numbers. That last one needs [Rokit](https://github.com/rojo-rbx/rokit) (`rokit install`).

## Current limits

- One currency and one main path. Side areas and trading between players are not simulated.
- Random rewards, such as eggs, count as their average income.
- Everyone joins on the same day, and nobody pays with real money.
- The automatic adjustment only lowers stage prices. When the problem is in the upgrades, it says so.

## License

MIT
