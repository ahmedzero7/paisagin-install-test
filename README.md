# Install test

A throwaway Expo app. It checks one thing: that an iPhone app can be built in
the cloud and installed with a free Apple ID, without a Mac or a paid Apple
developer account.

It has no real features and holds no data.

## What it checks

1. The app opens in Expo Go from the PC.
2. GitHub builds an unsigned `.ipa` (see `.github/workflows/ios-unsigned.yml`).
3. Sideloadly signs that file with a free Apple ID and installs it.
4. The installed app opens with the PC off.
5. The Face ID prompt appears.
6. A local reminder arrives with the app closed and the phone locked.
7. Re-signing keeps the saved counter and moves the expiry 7 days on.

## Run it

```bash
npm install
npx expo start
```

## Build the .ipa

On GitHub: Actions, then "iOS unsigned build", then "Run workflow". The `.ipa`
is attached to the finished run for 7 days.
