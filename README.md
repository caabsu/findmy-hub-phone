# Find My Hub

This checkout contains the shared interface for the installed iPhone app and [the web version](https://caabsu.github.io/findmy-hub-phone/).

The installed app can request a change on this device. Safari can save places and send changes to devices you explicitly link. It has no access to the phone’s system location controls.

Open **Places** to save a street address, enter coordinates, or edit a favorite. **Settings → Work offline** pauses map downloads, address search and device syncing. Saved coordinates are still available. **Settings → Copy saved places** transfers only places. Keep that copy private.

A link code grants control of one device. Share it only with your own installed app or Mac helper. The old shared public channel is disabled. Existing saved places migrate on this browser. Old commands are never replayed.

Run the checks with Node 22 or newer.

```sh
node --test tests/*.test.cjs
```

The map uses [MapLibre GL JS](https://maplibre.org/) and styles adapted from [OpenFreeMap](https://openfreemap.org/), with OpenMapTiles and OpenStreetMap data. The web address search uses OpenStreetMap Nominatim. Only visible map resources are cached. Online requests reveal the area being viewed to the map service. The installed app uses Apple Maps for address lookup. Neither version contacts the device message service until a device has been linked.
