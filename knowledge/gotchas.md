# Known symptoms (tools)

Tool knowledge only, valid on any project. Anything that depends on a project goes in `project/gotchas.md`.
Each row is a hint: confirm it with the evidence of the case.

## Appium and devices

| Symptom | Known cause |
|---|---|
| "instrumentation process cannot be initialized" | UiAutomator2 is broken. Uninstall `io.appium.uiautomator2.server` and `.test` |
| The test hangs on a session command while Appium answers `/status` | Appium lost its standard output. Restart it with `--log` to a file |
| `TouchAction` does not exist | Appium 3 removed it. Use `mobile: scrollGesture` |
| The grid rejects the `udid` capability | Selenium 4 requires the vendor prefix: `appium:udid` |
| `pullFile` fails on Android 15 | Read the file with `adb exec-out run-as <package> cat` |
| Almost everything fails in a React Native app, with no pattern | The app crashed (red screen). Look at the screenshot before the code |
| The local run freezes halfway | The machine went to sleep |

## BrowserStack

| Symptom | Known cause |
|---|---|
| The session comes out `BROKEN` at start | The device and OS version combination does not exist |
| Sessions without steps in the dashboard | The code creates the session when it queries the driver. Check for a live session first |

## Jenkins, Cucumber and reports

| Symptom | Known cause |
|---|---|
| The job breaks after turning off the cron | Empty `triggers {}`. Use `cron('')` |
| The first build after a merge ignores new parameters | Jenkins registers them only on that run. Run it again |
| The published report is from another run | Persistent workspace with old results. Clean before running |
| `@skip` scenarios run anyway | `cucumber.filter.tags` is missing. Validate with a dry run |
| The regression pass rate drops after a merge | It may be variance. Compare persistent failures across runs |

## Data

| Symptom | Known cause |
|---|---|
| The query "returns no data" | It may be a driver timeout swallowed by the framework. Look for the suppressed exception |
| A candidate query takes minutes | It sorts or transfers the whole set. Limit the rows inside the engine |
