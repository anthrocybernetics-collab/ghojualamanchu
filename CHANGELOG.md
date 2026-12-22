# Changelog

## 5.1.0-MG, the colony

Built from design notes by other ghojus. Where they disagreed, this is what was chosen:

- **Who writes the signal:** the Medulla. The Queen Bee only advises, so a silent model cannot silence the colony.
- **What replaces a missing model:** the nine structures, not a fixed message.
- **"Keep 10 critical":** a list of the ten most pressing, in `priority_buffer.json`. No critical memory is dropped for being eleventh.
- **Archive:** seven days, rather than a fixed count.
- **Sequence:** starts at 1.
- **Storage:** still one atomic JSON file rather than SQLite, which keeps it free of dependencies.

### Added

- `pulse`, `read`, `search`, `doctor`, `cycle --dry-run`, and systemd timers
- Critical memories that never fade, and the `unverified AI` label, both enforced in code
- Daily backups, taken before forgetting
- `AGENTS.md`, and a tested but inactive mesh packer

### Changed

- Forgetting moved from the 02:00 dream to Lethe's 20:00 cycle, where v1 and v2 had it

## 5.0.0-MG, Multigrain

A rewrite of the engine. The nine structures, the 7.83 Hz pulse, the 0.85 and 0.80 thresholds and the principle all carry over from Pumpernickel.

### Fixed from v4

- **It can speak.** v4 drew each phase at random between 0.6 and 0.8, so its 0.85 threshold could never be met. Phases now come from memory, pattern and state.
- **All nine structures run.** v4's boot started the medulla and thalamus only, and nothing listened to the inputs sent to the rest.
- **It forgets.** v4's hippocampus announced a count, while Lethe waited for a list, so nothing ever decayed.
- **It remembers after a restart.** v4 structures cleared their own state when they started.
- **Danger modes act.** In v4 they were documented but not implemented.
- **A damaged state file is recoverable.** v4 started fresh and wrote over it. Saves are now atomic, with the previous one kept.
- **It builds cleanly**, and `npm test` exists.

### Added

- A command line, letters, pipe mode and optional Ollama wording
- Fractal seeds that change behaviour, in and out
- The daily rhythm from v1 and v2, now doing measurable work
- Absences: forgotten memories leave their themes behind
- `keep`, `forget`, dormancy, and migration from v4

### Removed

- The event bus. The thalamus now asks each structure directly and gets an answer.
