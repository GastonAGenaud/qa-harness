# Bring up Appium with a local Android emulator and diagnose sessions that do not start

Type: runbook
Scope: org
Last verified: 2026-11-26 — harness agent — built from the official Appium documentation (`server` CLI, `driver doctor`, `GET /status`) and `knowledge/gotchas.md`; not run end to end
Source: Appium documentation (`docs/en/reference/cli/server.md`, `docs/en/reference/cli/extensions.md`, `docs/en/reference/api/webdriver.md`); `knowledge/gotchas.md`, section "Appium and devices"

## Purpose and when to use it
Get a local Android mobile test run ready to create sessions: emulator booted, Appium listening and the UiAutomator2 driver healthy.
Use it when preparing a machine, when the local suite does not create the session or when the session hangs at the start.
It does not cover remote farms (BrowserStack, the project's own grids): those have their runbook in `project/runbooks/`.

## Preconditions and access
- Android SDK with `platform-tools` (adb) and `emulator`, and the `ANDROID_HOME` (or `ANDROID_SDK_ROOT`) variable pointing to the SDK.
- JDK installed and `JAVA_HOME` set: UiAutomator2 needs it to sign and build its server.
- Node.js and Appium 2 or later with the `uiautomator2` driver. Exact versions: adjust to the project (see `project/PROJECT.md` and the automation repo).
- An AVD created. AVD name, APK and `appPackage`/`appActivity` of the app under test: adjust to the project.
- No credentials needed. If the app asks for them, take them from the variable or file the project's repo specifies, without copying them.

## Steps
1. **Check the SDK and the variables.**
   - Command: `adb version` and `echo "$ANDROID_HOME" "$JAVA_HOME"`
   - Verification: adb answers with its version and both variables hold an existing path.
2. **Start the emulator.**
   - Command: `emulator -list-avds` to see the names and `emulator -avd <avd-name>` (in another terminal or in the background).
   - Verification: `adb devices` shows `emulator-5554` (or the matching port) in state `device`, not `offline` or `unauthorized`.
3. **Wait for the full boot.**
   - Command: `adb -s <serial> wait-for-device` and then `adb -s <serial> shell getprop sys.boot_completed`
   - Verification: the property returns `1`. Before that, the session can fail even if the device shows as `device`.
4. **Check the driver.**
   - Command: `appium driver list --installed` and `appium driver doctor uiautomator2`
   - Verification: `uiautomator2` shows as installed and the doctor reports no required problems.
5. **Start Appium with a log file.**
   - Command: `appium --port 4723 --log <work-folder>/appium.log --log-timestamp`
   - Verification: `curl -s http://127.0.0.1:4723/status` returns `"ready": true`. Since Appium 2 the default base path is `/`, not `/wd/hub`.
6. **Create a minimal session.**
   - Action: run the shortest scenario in the suite (a smoke test or a `@session` one) with at least these capabilities: `platformName: Android`, `appium:automationName: UiAutomator2`, `appium:udid: <serial>` and the app (`appium:app`, or `appium:appPackage` and `appium:appActivity`).
   - Verification: `appium.log` shows the session being created with its id and the app opens in the emulator.

## If it fails
| Step | Symptom | What to do |
|---|---|---|
| 2 | `adb devices` does not list the emulator or shows it `offline` | `adb kill-server && adb start-server`. If it persists, close the emulator and start it with `-no-snapshot-load` |
| 4 | The doctor reports `ANDROID_HOME` or `JAVA_HOME` unset | Set them in the shell profile and open a new terminal before starting Appium |
| 5 | `/status` does not answer or the port is taken | Another Appium is still running: find it (`lsof -i :4723`, or `netstat -ano` on Windows) and close it, or use another `--port` |
| 6 | "instrumentation process cannot be initialized" | UiAutomator2 is broken: `adb -s <serial> uninstall io.appium.uiautomator2.server` and `adb -s <serial> uninstall io.appium.uiautomator2.server.test`; Appium reinstalls it on the next session |
| 6 | The session does not find the device | `appium:udid` does not match the serial in `adb devices`, or the `appium:` prefix is missing on non-standard capabilities |
| 6 | The session hangs and `/status` keeps answering | Appium lost its standard output: restart it with `--log` to a file (step 5) |
| 6 | Timeout installing or launching the UiAutomator2 server | Slow emulator: raise `appium:uiautomator2ServerLaunchTimeout` and `appium:adbExecTimeout` in the local run's capabilities, without touching the pipeline's |
| 6 | App error rather than Appium error (error screen, crash) | Look at the screenshot and `adb logcat` before the code: it may be `product` or `environment/backend` |

A new symptom that gets solved is added to `knowledge/gotchas.md` if it belongs to the tool.

## Rollback
1. Stop Appium (Ctrl+C in its terminal) and verify that `/status` no longer answers.
2. Close the emulator: `adb -s <serial> emu kill`. Verify that `adb devices` no longer lists it.
3. If the emulator data was wiped with `-wipe-data`, there is no way back: the app and its data are installed again. It is local only; tell the person before doing it anyway.

## Unverified
- The full sequence was not run on this machine when the runbook was written: it was built from the documentation. The first person to follow it end to end updates "Last verified".

## History
- 2026-11-26 — harness agent — initial version.
