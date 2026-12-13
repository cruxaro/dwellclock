# Dwellclock

Review transit service against the timetable. Dwellclock replays recorded vehicle positions on a local route diagram and compares checkpoint departures, with separate labels for raw observations, interpolated positions and estimated passage times.

![Harbor Crosstown replay with the scheduled route, a measured gap, a measured bunch, and both position labels](docs/screenshots/desktop.png)

[Narrow layout](docs/screenshots/narrow.png)

## Run

Install Node.js 24 or newer. The application has no runtime package dependencies.

Sign in to GitHub CLI with an account that has access to the private repository.

```sh
gh repo clone cruxaro/dwellclock
cd dwellclock
npm start
```

Open [127.0.0.1:8086](http://127.0.0.1:8086). Set `PORT` to change the loopback port.

## Review a service day

1. Choose the route, direction and headway checkpoint. The diagram uses GTFS shape points where available. The headway table compares successive usable times at the same stop and stop occurrence.
2. Scrub **Service time** or select **Play**. Select a time in the timetable or a headway interval to move the playhead there. Filled markers are raw recorded positions. Dashed diamonds are interpolation between compatible samples.
3. Review the planned and recorded departures and open **Recording quality** for duplicate, conflicted, missing-trip, off-route and sparse-sample counts.
4. Export the selected checkpoint's planned and recorded times, interval evidence and quality counts as JSON.

The bundled fictional Harbor Crosstown route opens at 08:25. At Market Hall, four trips are planned ten minutes apart. The first measured interval is 17 minutes and the next is 3 minutes. At the initial playhead one vehicle position is observed and one is interpolated.

## Use your data

Extract the GTFS feed and choose **Import files**. Select the schedule tables together, a recording CSV and a service date. Start with the [bundled local example](examples/harbor) or [prepare your own files](docs/formats.md).

The supported schedule subset uses fixed trips with explicit stop times and a direction, and one agency timezone. Position-only recordings can produce estimated passages when safe bounds establish a checkpoint crossing. The importer also accepts explicit observed departure events. Headway flags are operational candidates. Gaps in the recording can look like gaps in service.

## Verify

```sh
npm ci --ignore-scripts
npm test
npx playwright install chromium
npm run test:browser
```

The Node suite checks independently specified headways, service dates and daylight saving changes, shape geometry, safe interpolation, and import bounds. Chromium exercises desktop and narrow playback, real file selection, report export, keyboard scrubbing, and the static loopback boundary.

[Design](docs/design.md) · [Data formats](docs/formats.md) · [Security](SECURITY.md) · [MIT license](LICENSE)
