# SnowFarm IQ

Smart greenhouse collapse prevention system: an automated snow-removal device for vinyl greenhouses, plus a web dashboard for watching it remotely.

Live site: https://snowfarm-iq.vercel.app

## How it works

1. **Detect:** ultrasonic sensors at each end of the roof trigger when snow builds up to a set height.
2. **Sweep:** a stepper motor drives a flexible wire scraper along LM guide rails, pushing the snow off.
3. **Stop:** end-stop limit switches stop the motor at the end of the roof.
4. **Report:** the ESP32 sends operating time, status and clean counts to the web dashboard.

## Technical highlights

- **Frontend:** the landing page and dashboard are plain HTML, CSS and JavaScript (ES modules, no build step) hosted on Vercel. The dashboard pulls snowfall for each greenhouse's location from the U.S. National Weather Service (NWS) and draws its own 14-day charts and 5-day forecast.
- **Backend & database:** Firebase Authentication handles accounts, and Cloud Firestore stores each user's registered devices with the status and clearing-run records the ESP32 sends. Security rules let only the owner's account read its devices.

## Project structure

```
index.html          Landing page
dashboard/
  index.html        Dashboard shell and styles
  app.js            Views: overview, device detail, device list, register form
  data.js           Firestore reads and writes
  firebase.js       Firebase app, auth helpers
  weather.js        NWS / NOAA ACIS snowfall (Open-Meteo outside the US), place lookup
  charts.js         SVG charts
firestore.rules     Firestore security rules
assets/             Photos and demo videos
```

## Data sources

- **Today and the next 4 days:** NWS gridpoint forecast (`api.weather.gov`)
- **Earlier days:** NWS cooperative station reports via NOAA ACIS (`data.rcc-acis.org`)
- **Outside the US:** Open-Meteo forecast and history

All are free, need no API key, and are called directly from the browser.

## Run locally

```bash
python3 -m http.server 8765
```

Then open http://localhost:8765 (dashboard at `/dashboard/`).

## Author

Ejin Chung
