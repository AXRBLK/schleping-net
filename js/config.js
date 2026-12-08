// Schleping.Net runtime config. All three values are public by design (they ship to
// the browser); lock the Maps key to your site's referrer and the OAuth client to
// your site's origin in Google Cloud. Leave API_URL empty to run in demo mode.
window.SCHLEP_CONFIG = {
  API_URL: '',            // Apps Script web app URL (…/exec). Empty = demo mode with sample data.
  GOOGLE_CLIENT_ID: '',   // OAuth 2.0 Web client ID, for Google Sign-In.
  MAPS_API_KEY: 'AIzaSyArNkmmipwyi_rtbjDkVdsk8rYmK0SR7vY', // Restricted to this site's referrers; Maps JavaScript + Geocoding APIs only.
};
