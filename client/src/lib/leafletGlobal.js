import L from 'leaflet'

// leaflet.markercluster expects a global L (it does not import Leaflet itself).
// This module runs completely before leafletCluster.js loads the plugin, so the global is ready in time.
window.L = L

export default L