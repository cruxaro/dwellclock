# Data formats

## GTFS Schedule tables

Select the following UTF-8 CSV tables as extracted `.txt` files. The importer uses their normal GTFS filenames and headers, including a header row. Pick one service date.

| File | Fields used |
| --- | --- |
| `agency.txt` | `agency_timezone`. All agencies must agree on one timezone. |
| `routes.txt` | `route_id`, optional `route_short_name` and `route_long_name` |
| `stops.txt` | `stop_id`, `stop_name`, `stop_lat`, `stop_lon` |
| `trips.txt` | `route_id`, `service_id`, `trip_id`, `direction_id` as 0 or 1, optional `trip_headsign` and `shape_id` |
| `stop_times.txt` | `trip_id`, `stop_id`, `stop_sequence`, explicit `arrival_time` and `departure_time` |
| `calendar.txt` | Weekly flags, `service_id`, `start_date`, `end_date` |
| `calendar_dates.txt` | `service_id`, `date`, `exception_type` |
| `shapes.txt` | `shape_id`, `shape_pt_lat`, `shape_pt_lon`, `shape_pt_sequence` when active trips reference shapes |

At least one calendar file is needed. Additions and removals from `calendar_dates.txt` override the weekly calendar. A missing shape ID uses the ordered stop locations as its route diagram. If a trip names a shape, provide the shape table. Active trips must contain at least two timed stops. Stop sequences can repeat a physical stop under different sequence numbers. The checkpoint selector identifies each visit to that stop separately.

This fixed-trip subset accepts service times through `47:59:59` and dates from 2000 to 2099. Frequency patterns, blank stop times, archives, and trips without a direction are outside the supported subset. Select a fixed-trip subset if the feed contains `frequencies.txt`. Other GTFS tables and unused fields are ignored. The clock follows elapsed time from agency local noon minus twelve hours, including on daylight saving transition dates.

## Recorded vehicle CSV

Each row is a historical snapshot. The root column names are:

```csv
vehicle_id,trip_id,timestamp,latitude,longitude,stop_sequence,event
H-43,h43,1791966300,41.50220,-70.29300,3,departure
```

- `vehicle_id` and `trip_id` are identifiers. Match `trip_id` to the timetable and capture one service day.
- `timestamp` is an integer Unix timestamp in seconds, using the time when the vehicle position was recorded.
- `latitude` and `longitude` are decimal degrees. Coordinates cover latitudes from −85 to 85 and longitudes from −180 to 180.
- `stop_sequence` and `event` are optional. An explicit observed departure uses `event=departure` and a known stop sequence for that trip. Only give that event when independent input identifies a departure. A GTFS Realtime current-stop field alone does not establish one.

The CSV can be produced by flattening recorded GTFS Realtime VehiclePosition messages into these columns. The app accepts the CSV itself and does not decode protobuf or retrieve a feed. Exact duplicate positions are deduplicated. Conflicting rows for the same vehicle and timestamp are discarded, and break interpolation across that instant. Unknown trips, inactive service and out-of-window positions are counted and excluded. A recording must fall within the 48-hour service clock and between one hour before its trip starts and two hours after it ends.

## Position and interval evidence

A solid marker preserves the recorded coordinates, including off-route coordinates. The map displays up to 120 positions in the route extent and the count includes all available positions. An interpolated marker requires two samples from the same vehicle and trip segment, at most 120 seconds apart, with compatible shape projection and plausible forward travel. Close competing projections more than 65 m apart along the route cause the match to be withheld. A reported position beyond 100 m from the local polyline remains recorded and does not support interpolation. This geometry is schematic and can miss detours, parallel roads and complex loops.

Without an explicit event, an eligible bridge crossing a uniquely projected checkpoint can supply an estimated passage time, rounded to seconds. Estimates carry their sample bracket. Projection can leave a passage unrecorded, especially at a terminal or repeated stop. Multiple usable crossings or conflicting explicit departure events for a trip are marked as conflicting. A checkpoint also remains conflicting when an explicit departure claim was discarded because its vehicle timestamp was disputed. Coverage flags indicate missing intervening checkpoint evidence or a different observed order.

A headway compares adjacent usable checkpoint times. The scheduled reference is the planned interval from the leading trip to its immediate scheduled successor. A measured interval at least 150% of that reference flags a gap candidate. At or below 50% flags a bunch candidate. An absent or nonpositive reference is unrated. These thresholds are application review defaults, and each result retains its evidence category.

## Limits and export

Schedule and recording inputs are capped at 6 MB each. Schedule limits include 300 routes, 2,500 stops, 4,000 trips, 30,000 stop times, 16,000 shape points, 150 stops per trip and 1,500 points per shape. The recording supports 24,000 rows, 600 vehicles, at most 1,400 recorded segments per route direction, and six million shape-segment projection checks. Shapes are local, with a three-degree bound from their first point and no dateline crossing.

Version 1 review JSON records the chosen date, clock origin, route, direction, checkpoint, quality counts, timetable departures, usable evidence, and interval comparisons. Times are seconds on the displayed service clock. The export includes trip IDs and may include vehicle IDs and timestamps. Raw GPS coordinates stay in the current replay and recording file.
