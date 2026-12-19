# ULTIMATE ARENA (prototype v0.1)

## Run
1. Install Node.js 18+.
2. `npm install` then `npm start`
3. On the PC open http://localhost:3000 and click PLAY 1V1.
4. Both phones must be on the SAME Wi-Fi as the PC. Scan the QR code (or open the address shown and type the 4-letter code).
   If phones can't connect: allow Node.js through the PC firewall (Windows prompts on first run), and make sure the Wi-Fi doesn't isolate clients (guest networks often do).

## Phone controls
D-pad (diagonals work) | FRONT/BACK PUNCH, FRONT/BACK KICK | BLOCK | THROW | SPECIAL | SUPER
- Forward+FP overhand, Down+BP uppercut (launcher), Forward+FK heavy kick, Down+BK sweep, Down+FP low jab
- Chain: FP -> BP -> FK -> BK (each next hit must be a heavier normal)
- High attacks whiff on crouching targets. Mid hits crouch-blockers. Low hits standing blockers. Throws beat block; press THROW fast to escape.
- SPECIAL = projectile (duck under it); Forward+SPECIAL = Ember dash strike / Frost teleport strike. Hold SUPER with an attack or special to spend one meter bar for an enhanced version. In hitstun, SUPER+BLOCK = combo breaker (1 bar).
Keyboard (AI / training): WASD, J K U I, L block, O throw, P special, H super.

## Files
server.js (rooms, QR, relay) | public/engine.js (combat/physics, testable) | public/client.js (host screen) | public/controller.html (phone pad) | test/smoke.js
