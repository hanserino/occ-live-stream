# OCC Live Overlay

OBS-overlay for kommentering av UTMB OCC. Henter live-data fra UTMB Live-API-et.

## Start

```bash
npm install
npm start
```

Åpne [http://localhost:3000](http://localhost:3000).

## OBS

Legg inn **Browser Source** (1920×1080) mot:

- `http://localhost:3000/overlay` — Scene 1: totaltresultater
- `http://localhost:3000/nordics` — Scene 2: Battle of the Nordics
- `http://localhost:3000/media` — Scene 3: media (bilder/video i midten)
- `http://localhost:3000/worst-case` — fallback: header, vær/reklame og VDO (hvis live-data feiler)
- `http://localhost:3000/overlay?module=profile` — høydeprofil
- `http://localhost:3000/overlay?module=leaderboard` — stilling
- `http://localhost:3000/overlay?module=clock` — løpstid

Slå av shutdown når kilden ikke er synlig, slik at klokka ikke hopper.

Media-scenen skjuler resultatlista og høydeprofil. Legg en **Media Source** under overlayen: **1358×764** (16:9), posisjon **X 56 / Y 248**. VDO.Ninja i samme scene: **398×764**, posisjon **X 1466 / Y 248**. Du kan også legge filer i `public/media/` og åpne `http://localhost:3000/media?file=navn.jpg` (eller `.mp4`).

PTL live-test (samme API, start 24. aug 2026): `http://localhost:3000/overlay?race=ptl` og `http://localhost:3000/nordics?race=ptl`. Kilde: [UTMB Live PTL 2026](https://live.utmb.world/utmb/2026/ptl).

Forhåndsvis ferdig 2025-OCC: `http://localhost:3000/preview?year=2025` og Nordics: `http://localhost:3000/preview?year=2025&scene=nordics`

## Virtuelle gjester (VDO.Ninja)

Gjestene kommer og går av seg selv. Samme VDO-lenke i alle OBS-scener, men **størrelse og posisjon** avhenger av overlayen. Se tabellen på [http://localhost:3000/gjester](http://localhost:3000/gjester).

- Resultater og Nordics: **1358×384**, **X 56 / Y 236**
- Media: **398×764**, **X 1466 / Y 248**
- Kart: **398×676**, **X 1466 / Y 236**
- Worst case: **1808×792**, **X 56 / Y 236**
