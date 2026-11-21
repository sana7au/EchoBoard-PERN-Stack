// The campus buildings for the seed (H19).
//
// Each building is ONE point: the center of the building. Posts only ever store the building id,
// never a coordinate, so a post can only be placed at a building, not at an exact spot.
//
// IMPORTANT: the latitude and longitude below are PLACEHOLDERS near Kamra. Replace them with real values:
//   1. Run:  node src/db/osmBuildings.js     (lists named buildings from OpenStreetMap around the campus)
//   2. Or open openstreetmap.org, find the building, right click it and choose "Show address".
//      The coordinates appear in the left panel. Five decimals (about one meter) is plenty.
// Keep each code unique. department is a department code from seed.js, or null for a shared building.
// After editing, run:  npm run seed   (updates existing buildings by code)
// To remove a building that is no longer in this list, run:  npm run db:reset

export const campusBuildings = [
  { code: 'ADMIN', name: 'Admin Block', latitude: 33.869, longitude: 72.401, department: null },
  { code: 'LIB', name: 'Central Library', latitude: 33.8695, longitude: 72.4018, department: null },
  { code: 'CAFE', name: 'Cafeteria', latitude: 33.8687, longitude: 72.4021, department: null },
  { code: 'CSB', name: 'Computer Science Block', latitude: 33.8701, longitude: 72.4009, department: 'CS' },
  { code: 'EEB', name: 'Electrical Engineering Block', latitude: 33.8705, longitude: 72.4017, department: 'EE' },
  { code: 'AEROB', name: 'Aerospace Engineering Block', latitude: 33.8709, longitude: 72.4025, department: 'AERO' },
  { code: 'MGTB', name: 'Management Sciences Block', latitude: 33.8682, longitude: 72.4004, department: 'MGT' },
  { code: 'AUD', name: 'Auditorium', latitude: 33.8684, longitude: 72.4014, department: null },
  { code: 'SPORT', name: 'Sports Complex', latitude: 33.8676, longitude: 72.4026, department: null }
]