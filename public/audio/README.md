# Music and fanfares

Six MP3 files supplied by Alexandru for SpeedTower, kept unchanged.

- `music/MainMenu.mp3`: loops during the title, options and results screens.
- `music/TowerTheme.mp3`: loops during ordinary gameplay (including successive endless towers).
- `music/NeonHorizon.mp3`: dedicated soundtrack for seed 1984; drives a measured 144 BPM neon-light pulse via its media playback position.
- `fanfare/NewRecord.mp3`: a newly established or beaten best time for the seed's recorded category.
- `fanfare/Success.mp3`: completed level without a new best time.
- `fanfare/Failure.mp3`: actual player death/reset from a hazard, not a voluntary restart.

The run system uses one looping music channel and one one-shot fanfare channel.
Fanfares pause the soundtrack completely and resume it when they end.
Only one music/fanfare track is played at a time; a new fanfare replaces the previous one.
Music, fanfares and gameplay sound effects have separate saved volumes; global mute applies to all three.
Initial playback follows the browser's user-gesture policy.
