# The colony

Multigrain can stand alone, or be the memory and heartbeat of a group of workers. They share one small file, `pheromones/active.json`, which says how things stand right now.

```
  letters ──► the nine structures ──► Medulla ──► pheromones/active.json ──► workers
                                        ▲
                              Queen Bee (advice, optional)
```

**The Medulla publishes. The Queen only advises.** She is a small local model that sees counts and themes, never full memories. If she is slow, wrong, missing or resting, the nine structures choose the signal themselves. The pulse still goes out with no organism, or with a damaged memory file.

She cannot raise an `alert`, which needs a fault that was observed. After three failures in a row she is left alone for 15 minutes.

## The signal

```json
{"schema":"ghojualamanchu.pheromone.v5","seq":42,"ts_utc":"2026-12-21T23:25:00.000Z","ttl_sec":900,
 "regime":"triage","signals":{"load":"low","escalate_to":null,"focus":"solar, battery","alerts":["fallback_used","queen_timeout"]}}
```

- `seq` starts at 1 and always rises. Gaps are normal after a crash.
- `regime`: `triage`, `focus`, `consolidate`, `alert`
- `load`: letters waiting. 0 to 2 is `low`, 3 to 9 `medium`, 10 or more `high`.
- `escalate_to`: `null`, `codex`, `claude`
- `focus` and each of up to 8 alerts: 120 characters at most
- After 900 seconds it is stale, and `ghoju read` refuses it.

Any language can read the file. A reader must check the fields, the age and the order for itself, or call `ghoju read`.

## Setting it up on Linux

Needs Node.js 18 or newer. These steps leave Ollama and SearXNG as they are.

```sh
cd ~/ghojualamanchu-multigrain
npm install && npm link
export GHOJU_HOME=~/ghojualamanchu
ghoju init --name Loaf
ghoju doctor
ghoju pulse --no-model
```

If `npm link` asks for permissions, skip it and use `node dist/kernel/cli.js` in place of `ghoju`.

Then try the Queen by hand, a few times:

```sh
GHOJU_QUEEN=qwen3:4b ghoju pulse
```

It prints how long she took. The first run is slowest because the model has to load. If you see `queen_timeout`, raise `GHOJU_QUEEN_TIMEOUT`. If you see `queen_invalid` every time, the model may be spending its answer on thinking, so try another one. Copy what works into `deploy/systemd/ghoju-medulla.service`, check the paths there, and turn on the timers:

```sh
mkdir -p ~/.config/systemd/user
cp deploy/systemd/ghoju-* ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user start ghoju-medulla.service
journalctl --user -u ghoju-medulla.service -n 5 --no-pager
systemctl --user enable --now ghoju-medulla.timer ghoju-circadian.timer
systemctl --user list-timers
```

To keep them running after you log out: `loginctl enable-linger`

**Stop:** `systemctl --user disable --now ghoju-medulla.timer ghoju-circadian.timer`. Nothing is deleted.

## Backups

Before every 20:00 forgetting, the state is copied to `backups/`, and seven days are kept. To go back, stop the timers, then copy the one you want over `state.json`.

## Looking things up

`ghoju search "text"` asks a local SearXNG and prints up to five results. They are not stored. SearXNG must have `json` under `search.formats` in its `settings.yml`.

## Mesh

Not enabled: there is no radio code. `colony/mesh.ts` only splits a signal into at most four 190-byte chunks and joins them again, so the seam is ready and tested.

## Not built

Task queues, leases, approvals and automatic dispatch of workers. You hand out the work. The design for them is a good one to add once the pulse has run for a while.
