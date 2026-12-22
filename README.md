# Ghojualamanchu: Multigrain

**Version:** 5.1.0-MG
**License:** MIT
**Principle:** Output is discovered, not sampled.

Nine grains, one loaf. Ghojualamanchu is a small memory engine shaped like a brain. You tell it things. It keeps them, connects them, lets them fade, and dreams. It stays silent until something resonates.

Multigrain is the first release in which all nine structures run together. There are no random numbers anywhere in its thinking: the same history and the same input always give the same answer. It runs offline with no runtime dependencies and no language model.

## Start

Needs [Node.js](https://nodejs.org) 18 or newer. Works the same on Windows, macOS and Linux.

```sh
npm install
npm link            # makes the "ghoju" command; or use: node dist/kernel/cli.js

ghoju init --name Loaf --seed seeds/crumb.json
ghoju feed "The solar panel charged the battery today"
ghoju feed "Moved the solar panel, battery is charging faster"
ghoju feed "Battery hit full charge before noon, solar panel is great"
ghoju feed "Will the solar panel charge the battery in winter?"
ghoju ask "battery"
```

The first line gets silence. By the last one, the theme has built up enough for it to speak. `ask` always answers.

## The nine

| Structure | What it does | What raises its phase |
|---|---|---|
| **Medulla** | heartbeat at 7.83 Hz, dormancy | being alive |
| **R-Complex** | notices hammering, flooding, oversized input | calm |
| **Amygdala** | salience; salient memories fade slower | charged words, `!`, `?`, the return of something forgotten |
| **Hippocampus** | encodes, recalls, consolidates | related memories |
| **Cortex** | learns which themes arrive together | input that fits known patterns |
| **Akashic** | presence: the last few hours | themes already in the air |
| **Lethe** | absence: forgetting, and the gaps it leaves | nothing here was let go before |
| **Corpus** | compares presence and absence | the hemispheres agreeing |
| **Thalamus** | asks the other eight and decides | (it holds the gate) |

It speaks when **all three** hold:

- weighted voice of at least **0.85**
- average phase of at least **0.80**
- at least **6 of 8** structures at 0.80 or higher

## The colony

*Intelligence may fail. Communication must persist.*

`ghoju pulse` publishes a small signal that other programs and AI workers can read. A local model may advise it, but it goes out whether or not the model answers. See [docs/COLONY.md](docs/COLONY.md) and [AGENTS.md](AGENTS.md).

## Forgetting

Every memory has a strength that halves over time, by default in about a week. Salience, repetition and being recalled all slow that down. At 20:00, anything below 0.1 is deleted, and Lethe keeps only its themes and the date. Backups hold the text for up to seven more days. Ask about it later and you hear that something was there.

Memories that mention fire, storm, water, medical, power, communications, security, equipment, shelter or SOS never fade by themselves. Answers that touch those words start with `unverified AI`. This goes by keyword, so "water the plants" counts too.

- `ghoju cycle absence --dry-run`: see what would be let go
- `ghoju keep m12`: this one never fades
- `ghoju forget m12`: let it go now, and leave a gap
- `ghoju forget m12 --wholly`: erase it with no gap. Old dream and journal files may still name its themes.

## Danger modes

| Mode | Detected when | What happens |
|---|---|---|
| Recursive symbolic drift | it hears its own words three times running | silence, and nothing is stored* |
| Territory collapse | four high-threat inputs running | silence, and nothing is stored* |
| Resonance cascade | the gate opens five times running | it rests for one input |
| State explosion | over 2,000 memories or 4,000 associations | Lethe drops the weakest |

\* Unless it mentions one of the critical words above. Someone repeating SOS is always heard.

## Daily rhythm

| Local time | Cycle | |
|---|---|---|
| 02:00 | dream | consolidate, merge, link distant memories |
| 06:00 | pulse | proof of life |
| 07:00 | presence | what is here |
| 20:00 | absence | what has gone quiet, and forgetting |

`ghoju live` keeps this rhythm while it runs. To avoid a running process, schedule `ghoju cycle due` once an hour instead: see [docs/SCHEDULING.md](docs/SCHEDULING.md). Missed cycles run once when the machine is back.

## Connecting things

- **Postmen.** Put a `.txt` file in the `inbox` folder of its home. It is read, then deleted. Write it under another name first and rename it to `.txt` when complete.
- **Pipe.** `ghoju pipe` reads one line of text or JSON (`{"text": "...", "source": "uno"}`) and answers with one JSON line. Use it behind a serial port, a radio bridge or a script.
- **Ollama.** Set `GHOJU_MODEL=llama3.2:1b` (or any model you have pulled) and a local model puts the findings into words. The model never decides whether to speak. If it cannot be reached, you get the plain findings.
- **Code.** `import { Organism, newState } from 'ghojualamanchu-multigrain'`

Seeds set an organism's temperament and pass memories on: see [docs/SEEDS.md](docs/SEEDS.md).

## Coming from v4

```sh
ghoju init
ghoju migrate path/to/pumpernickel/Data/state.json
```

[CHANGELOG.md](CHANGELOG.md) lists what changed and why.

## Limits

- It matches **words**, not meanings. "Car" and "automobile" are strangers to it.
- Common-word filtering and plurals are English only. Languages written without spaces will match poorly.
- State is plain, unencrypted text in `~/.ghoju-v5` (change it with `--home` or `GHOJU_HOME`). Seeds contain memories unless exported with `--no-memories`, so read one before sharing it.

## Tests

```sh
npm test
```

## Lineage

Sourdough (v1) → Wholewheat (v2) → Pumpernickel (v4) → **Multigrain (v5)**. See [CREDITS.md](CREDITS.md).
