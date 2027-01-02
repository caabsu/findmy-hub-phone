# Hub

This folder is shared by the installed iPhone app and [the hosted controller](https://caabsu.github.io/findmy-hub-phone/). The installed app can change its phone’s location. Safari can control linked devices and manage its own presets.

## Use Hub

- Choose a preset or search. The map previews the selection. **Set location** applies it.
- Use **Add** to save an address or coordinates. Pick a picture to recognize it quickly. Pin a preset to put it first. The menu alongside it edits or deletes it.
- Tap the device strip to see which devices are connected and which location each one last acknowledged. **Connected** means the device responded. **Verify** and **Check Mac** check the location separately.
- A linked Mac follows when available. Turning off **Move with iPhone** requests a restore. **Set on iPhone only** leaves the Mac alone. A Mac can save a change before macOS uses it. Restarting may be necessary, including after a restore.
- **Settings → Continue when locked** is on by default in the installed controller. Set a place with Hub open and allow location access while using the app. You can then lock the phone or switch apps. iOS shows a location indicator and battery use may increase. **Restore this device** stops the session. Turning the switch off stops background checks while keeping the foreground controls.
- Background checks run on the controlling iPhone. Linked device updates wait for Hub to reopen. If you force quit Hub, restart the phone or iOS stops Hub, reopen it to resume. Safari has no background location session.
- If precise location access is already allowed, Hub compares a fresh reading on the phone after each update. Only the result goes to the screen. **Reconnecting** means the change is still pending.
- **Work offline** pauses device sync, address search, and map downloads. Saved places and typed coordinates still work. Resume syncing to send pending changes. If the map hasn’t been saved, the pin appears on a patterned background.

Hub starts in warm dark mode and respects Reduce Motion. Choose **Settings → Appearance** for Light or Automatic.

## Privacy and maintenance

Use a different private code for each device. A code grants location control. Keep it and local storage private. The link uses encrypted messages, including short-lived connection checks. The relay sees timing and message sizes. The installed app uses Apple Maps for address search. The web version sends explicit address searches to OpenStreetMap Nominatim.

The map uses MapLibre and styles adapted from [OpenFreeMap](https://openfreemap.org/), with OpenMapTiles and OpenStreetMap data. Online map requests reveal viewed areas to the map provider. The app bundles Geist under the [SIL Open Font License](static/vendor/Geist-OFL.txt).

Run `node --test tests/*.test.cjs` with Node 22 or newer. Update the cache version and the matching URLs in the HTML and service worker for each published build. The installed app must be rebuilt separately.
