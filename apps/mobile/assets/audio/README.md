# Table sound effects

Six Kenney Casino Audio 1.1 CC0 assets: card-deal.wav, card-reveal.wav, chips-bet.wav, chips-raise.wav, cards-fold.wav, pot-collect.wav. Converted to 44.1kHz mono PCM16. See docs/audio-assets.md and docs/audio-phase3-license-evidence.json for source hashes, original license and edits.

Other WAV files remain original synthesized placeholders from scripts/generate-table-audio.cjs. turn.wav is the my-turn notification, not the turn card. Playback gains and user settings are unchanged.

ui-click.wav (8-1, FT-ANIM-017) is the shared UI button click, synthesized by scripts/generate-ui-click.cjs (project-made, deterministic; user-selected candidate A, a hard mechanical-mouse click: 45 ms, 4,014 bytes, peak -1.7 dBFS, RMS -23.1 dBFS). It plays through its own player (src/services/uiSound.ts), outside the game sound lanes.
