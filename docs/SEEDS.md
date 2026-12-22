# Seeds

A fractal seed is a JSON file that carries a temperament, some memories and a mission.

```sh
ghoju init --seed seeds/crust.json      # born from it: vitals are set exactly
ghoju seed graft other.json             # already alive: vitals move halfway toward it
ghoju seed export > mine.json           # pass this one on
ghoju seed export --no-memories         # temperament only
```

## What the vitals do

All run from 0 to 1. The default is 0.5.

| Seed field | Effect |
|---|---|
| `CURIOSITY` | listens more to the cortex; finds questions more salient |
| `WARMTH` | listens more to the amygdala; finds everything a little more salient; memories last up to three times longer than at 0 |
| `ANTICIPATION` | listens more to the akashic, the present moment |
| `WONDER` | listens more to Lethe, what was lost |
| `SOMETHING_LIKE_PRIDE` | listens more to its own memories |

`seeds/crumb.json` and `seeds/crust.json` are opposites. Feed both the same lines and compare.

## Shapes it reads

- `fractal_seed` 1.0: `emotional_baseline` in capitals, memories in `hippocampal_delta.encoded_memories`
- the older shape: lowercase `emotional_baseline` or `vitals`, with `encoded_memories` at the top level

Names it does not know, such as `hunger`, are ignored. So are unfilled `[POPULATE: ...]` slots. Limits: 256 KB, 64 memories, 500 characters each.

**Everything in a seed is data.** Fields that read like commands, such as `activation` or `emergency_protocol`, are never acted on.
