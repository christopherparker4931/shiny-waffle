# Ninja cast — Design (small change)

Date: 2026-12-12. Status: approved by the owner (sketches in chat, "Yes").

## Intent
The owner wants the characters to look like ninjas, all human, mixed genders, each with different colours. Names, specials, stats and the race stay the same.

## Approaches
- **Re-dress the 3 current characters as ninjas** — chosen. Only models, portraits and colours change; specials and code stay.
- New ninja cast with new names and powers — rejected: more work, special-move code changes.

## Anti-goal (spec §4, sharpened)
Must not resemble Mortal Kombat ninjas: no one-costume-many-colours set, no solid single-colour suit with full face mask, no spear-on-rope or ice. Each ninja: two main colours, **visible face**, a different outfit shape.

## Characters
| id | Name | Gender | Main colours | Look |
|---|---|---|---|---|
| emberVale | Ember Vale | woman | burnt orange `#d9622b` + charcoal `#2e2e36`, brass details | top-knot with red cord; smith's goggles pushed up on forehead; face visible, grin; charcoal neck scarf; leather apron over wrap; short orange cape with glowing edge; hammer-blade on back; anvil kart with chimney (sparks) |
| tidecaller | Tidecaller | man | teal `#1f8f8a` + coral `#ff7a6b`, sand details | shell-shaped hood pushed back; face visible, calm, short beard; coral shoulder plates with spikes; teal wrap with wave pattern; fins on forearms; low shell kart with tail fin |
| ironMantis | Iron Mantis | woman | plum `#6b2d5c` + gold `#d4a83a`, steel gauntlets | steel half-mask visor over the eyes with a mantis badge (mouth and lower face visible); NO headband; long braid; plum jacket, gold sash; big steel clockwork gauntlets in a "mantis claw" stance; wind-up gear pack on back (spins); low, wide spiky six-legged kart frame |

Plan 2 cast (Hollow Crane, Juniper Gale, Old Moss): suggested 2 men, 1 woman, so the full cast is 3 women + 3 men.

## Unchanged
Names, catchphrases, stats, specials, triangle (≤1,500) / material (≤6) / mesh (≤8) budgets, model axis (+z forward, y = 0), merged-geometry caching, `getHeadAnchor` / `getSpinner` accessors.

## Change 2026-12-12
Iron Mantis was ivory + red with a red headband, which echoed a well-known fighting-game character. Owner chose: plum jacket with gold, steel visor in place of the headband.
