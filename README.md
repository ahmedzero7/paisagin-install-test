# Install test

A throwaway Expo app. It checks one thing: that an iPhone app can be built in
the cloud and installed with a free Apple ID, without a Mac or a paid Apple
developer account.

It has no real features. It saves only a test counter and a first-opened time
on the phone.

## What it checks

1. The app opens in Expo Go from the PC.
2. GitHub builds an unsigned `.ipa` (see `.github/workflows/ios-unsigned.yml`).
3. Sideloadly signs that file with a free Apple ID and installs it.
4. The installed app opens with the PC off.
5. The Face ID prompt appears.
6. A local reminder arrives with the app closed and the phone locked.
7. Re-signing keeps the saved counter and sets the expiry to 7 days after the
   re-sign.

## Run it

```bash
npm install
npx expo start
```

Expo Go opens the project only when the phone and the PC are signed in to the
same Expo account.

Inside Expo Go only check 1 counts. Pass means the screen loads with its 5
cards. Face ID cannot be tested there, the App ID and Version lines show Expo
Go's own values, and there is no signing file to read. Expo Go also shows 2
yellow warnings from expo-notifications. They are expected. This app never uses
push.

## Build the .ipa

On GitHub: Actions, then "iOS unsigned build", then "Run workflow". When the run
finishes, open it and download `PaisaGinTest-unsigned-ipa-<run number>` under
Artifacts. It comes as a `.zip` and is kept for 7 days. Unzip it and give the
`PaisaGinTest-unsigned.ipa` inside to Sideloadly. Keep that `.ipa`: you need it
again to re-sign.

A green run still lists yellow warnings. They come from React Native and Expo
code, not from this app, and are harmless.

## Install it (checks 3 to 6)

Before starting:

- Keep date and time on automatic on the phone and on the PC.
- Plug the phone in, unlock it and tap Trust.
- Choose the Apple ID now, and do not change it afterwards.
- In Sideloadly, leave the bundle ID setting at its default.

After Sideloadly reports success:

1. With the phone online: Settings > General > VPN & Device Management > tap the
   Apple ID email used in Sideloadly > Trust.
2. Tap the new app icon once. If iOS refuses to open it (Developer Mode
   Required), that is expected, and the Developer Mode switch may only appear
   after this. If the app opens, skip step 3.
3. Settings > Privacy & Security > Developer Mode > on > Restart. If the switch
   is not there, tap the app icon once more and look again. After the restart,
   unlock the phone, tap Enable (or Turn On) and enter the passcode.
4. Open the app. Then open it again with the PC off (check 4).

Leave Developer Mode on. With it off the app will not open.

On the installed copy the App ID line may show the `app.json` ID with an ending
added by Sideloadly. That is expected with a free Apple ID, and no check needs
the exact ID.

For check 6, turn off Focus and silent mode first. If nothing shows on the Lock
Screen, look in Notification Centre.

## Re-sign it (check 7)

1. Tap Add 1 a few times. Note the counter, First opened, App ID, Signed and
   Expires.
2. Wait at least 1 hour. The next day is clearer.
3. Run Sideloadly again with the same `.ipa`, the same Apple ID and the same
   settings. Do not delete the app from the phone.

Pass: the counter, First opened and App ID are unchanged, and Signed and
Expires are both later.
