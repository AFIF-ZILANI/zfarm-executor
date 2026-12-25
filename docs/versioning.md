# Versioning the ZFarm Executor app

Every published APK has two numbers in `app.json`:

| Field | Example | Who sees it | Rule |
| --- | --- | --- | --- |
| `expo.version` | `1.2.3` | People, release tag `v1.2.3`, APK name | MAJOR.MINOR.PATCH by what changed (below) |
| `expo.android.versionCode` | `21` | Android only | +1 on every published APK, whatever the change |

The two are independent. `versionCode` never resets and is never reused: Android refuses to install an APK whose
`versionCode` is not higher than the installed one, even if `version` is higher.

## Which part to bump

Pick the **highest** one that fits anything in the release. Bumping a part resets the parts to its right to 0.

### MAJOR (`1.4.2` to `2.0.0`): phones must update

- The app needs a server change that older apps cannot work with, so older installs break or must update.
- A rebuild of the app as a whole: new navigation, new login, a redesign of most screens.
- Data kept on the phone (the offline queue, saved basket, settings) changes shape, and older data must be
  migrated or thrown away.

Rare. If a server change would force one, first try to keep the server accepting the old request too, and ship
the change as a MINOR.

### MINOR (`1.4.2` to `1.5.0`): something new people can do

- A new feature, screen or flow: price later on counter sales, count stock, disease cases.
- A new option or step in an existing flow, a new field on a form, a new report.
- One screen redesigned, or several, when the way people use it changes.
- A new permission the app asks for (camera, notifications, install).

### PATCH (`1.4.2` to `1.4.3`): the same app, working better

- Bug fixes, crash fixes, wrong numbers or labels fixed.
- Small UI polish: spacing, alignment, colours, text and Bangla wording, icons.
- Faster loading, smaller APK, dependency updates that change nothing people see.

### Not a release

Changes that don't reach phones (tests, docs, scripts, server-only work) don't change either number.

## Examples

| Release contains | From | To |
| --- | --- | --- |
| Save button fix on counter sale | 1.0.17 | 1.0.18 |
| Price later + a fix to the sales list | 1.0.17 | 1.1.0 |
| Sales screens redesigned in the Hisab Khata style | 1.1.0 | 1.2.0 |
| Spacing fixes after that redesign | 1.2.0 | 1.2.1 |
| Login moves to a new auth server, old apps stop signing in | 1.2.1 | 2.0.0 |

## Releasing

1. Deploy the server first if the app needs a server change. The live server must keep working for the version
   phones have now, because people update when they choose to.
2. Set `expo.version` by the rules above and add 1 to `expo.android.versionCode` in `app.json`, in the same commit
   on `main`: `chore(release): v1.1.0`.
3. `bun run build:apk` writes `dist/ZFarm-v<version>.apk`.
4. Publish a GitHub release on `zfarm-executor`: tag `v<version>`, title `ZFarm <version>`, the APK attached
   (the in-app update reads the latest release's `.apk` asset), and notes in two groups:

   ```
   New
   - Price later on counter sales: sell now, set the price when it's known.

   Fixed
   - Sales list showed a paid sale as due.
   ```

   The release notes are the changelog; there is no separate file.
5. A published version number is never reused. If a release is pulled, the fix goes out as the next number.
   A build that was never published can keep its number.
