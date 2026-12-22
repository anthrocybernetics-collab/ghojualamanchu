# Keeping the rhythm without a running process

Schedule one command, once an hour:

```
ghoju cycle due
```

It reads any waiting letters, runs whichever cycles are due, and exits. If the organism is already awake in `ghoju live`, it does nothing.

Below, replace the paths with your own. `which node` (macOS, Linux) or `where node` (Windows) shows where Node is.

On Linux with systemd, use the ready-made timers in [COLONY.md](COLONY.md) instead.

## Linux and Raspberry Pi (cron)

Run `crontab -e` and add:

```
7 * * * * /usr/bin/node /home/you/ghojualamanchu-multigrain/dist/kernel/cli.js cycle due
```

## macOS (launchd)

Save as `~/Library/LaunchAgents/com.ghojualamanchu.multigrain.plist`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.ghojualamanchu.multigrain</string>
  <key>ProgramArguments</key><array>
    <string>/usr/local/bin/node</string>
    <string>/Users/you/ghojualamanchu-multigrain/dist/kernel/cli.js</string>
    <string>cycle</string><string>due</string>
  </array>
  <key>StartInterval</key><integer>3600</integer>
  <key>RunAtLoad</key><true/>
</dict></plist>
```

Then: `launchctl load ~/Library/LaunchAgents/com.ghojualamanchu.multigrain.plist`

## Windows (Task Scheduler)

In Command Prompt:

```
schtasks /Create /SC HOURLY /TN Ghojualamanchu /TR "\"C:\Program Files\nodejs\node.exe\" \"C:\ghojualamanchu-multigrain\dist\kernel\cli.js\" cycle due"
```
