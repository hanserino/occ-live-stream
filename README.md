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
- `http://localhost:3000/overlay?module=profile` — høydeprofil
- `http://localhost:3000/overlay?module=leaderboard` — stilling
- `http://localhost:3000/overlay?module=clock` — løpstid

Slå av shutdown når kilden ikke er synlig, slik at klokka ikke hopper.

PTL live-test (samme API, start 24. aug 2026): `http://localhost:3000/overlay?race=ptl` og `http://localhost:3000/nordics?race=ptl`. Kilde: [UTMB Live PTL 2026](https://live.utmb.world/utmb/2026/ptl).

Forhåndsvis ferdig 2025-OCC: `http://localhost:3000/preview?year=2025` og Nordics: `http://localhost:3000/preview?year=2025&scene=nordics`

## Virtuelle gjester (VDO.Ninja)

Gjestene kommer og går av seg selv. Du bruker **én** Browser Source i OBS — ikke en scene per antall folk.

1. Åpne [http://localhost:3000/gjester](http://localhost:3000/gjester) og kopier lenkene.
2. I OBS, nederst: VDO.Ninja-scenen, **1390×416** px, posisjon **X 40 / Y 232**.
3. Over den: overlayen `http://localhost:3000/overlay` (1920×1080).

Tomt felt er gjennomsiktig. 1 gjest fyller feltet, 2–4 blir rutenett.
