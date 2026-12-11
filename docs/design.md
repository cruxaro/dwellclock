# Replay design

Dwellclock is for reviewing a route after service from a timetable and recorded vehicle positions. An operator opens local files, selects a route, direction and checkpoint, scrubs a clock, and compares the times and spacing of recorded or estimated departures with the timetable.

## Sources

- GTFS ties routes to trips, stop times, calendar service and shapes. Timetable times follow a service-day clock and can extend past midnight. [GTFS Schedule reference](https://gtfs.org/documentation/schedule/reference/)
- A vehicle-position observation timestamp identifies when the position was recorded. A feed publish time and a current stop descriptor do not establish a departure. [GTFS Realtime vehicle positions](https://gtfs.org/documentation/realtime/feed-entities/vehicle-positions/)
- Headway regularity is meaningful for a route at a particular point. Stop-level intervals can vary with planned service and coverage. [Transit Capacity and Quality of Service Manual](https://onlinepubs.trb.org/onlinepubs/tcrp/docs/tcrp100/Part3.pdf)
- Noisy and low-frequency GPS can be consistent with multiple paths, especially at crossings or parallel alignments. Dwellclock uses a deliberately conservative shape projection and exposes the cases it declines. [Sparse Map-Matching in Public Transit Networks with Turn](https://ad-publications.cs.uni-freiburg.de/SIGSPATIAL_Sparse%20map%20matching%202018.pdf)

## Boundaries

The browser reads extracted GTFS tables and a CSV recording for one named service date. No remote basemap or tracking feed is used. Calendar exceptions determine active trips. Time uses the agency's local noon minus twelve elapsed hours as its origin. Both timetable and UTC observations share that coordinate, including service times beyond 24:00.

A route polyline comes from its GTFS shape or stop order when a shape is unavailable. Exact-time points retain their recorded latitude and longitude. Between compatible pairs the replay can interpolate along the shape. It withholds positions at ambiguous projections, long gaps, discontinuities, or outside the sample range. Estimated checkpoint passages require the same bounded interval and a known stop position on the polyline. A recording can separately provide explicit observed departure events.

The headway table compares successive usable checkpoint times with each leading trip's immediate scheduled successor. Trips missing between the measured pair or changes in order are marked as coverage uncertainty. Alerts are candidate gaps or bunches. The timetable cannot establish whether missing recording evidence is a cancelled trip.

A synthetic route exercises a ten-minute schedule, a seventeen-minute gap and a three-minute bunch. Test cases independently calculate interval boundaries, validate shape crossings and check that estimates never enter the observed position series.
