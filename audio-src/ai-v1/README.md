# CACalm — katalog audio AI (Generate by AI)

Seluruh **40 suara asli CACalm** dihasilkan ulang dengan ElevenLabs
**SFX v3** (`eleven_text_to_sound_v3`) pada 11 Des 2026.

- Sumber prompt: kolom `prompt` di `C:\Games\assets\audio\apps\cacalm.csv`.
- Model: `eleven_text_to_sound_v3`, `loop: true`, `prompt_influence: 0,4`.
- Durasi: 4 detik per suara; `timer-chime` 2,2 detik.
- Biaya: 39 × 4 dtk + 2,2 dtk = 158,2 dtk × 40 kredit/dtk ≈ **6.328 kredit ElevenLabs**.
- Output akhir: MP3 192 kbps/44,1 kHz stereo, dinormalisasi ke −16 LUFS,
  crossfade loop dipilih otomatis per file (0,05–0,4 dtk). File API mentah
  ada di `raw/`.
- `manifest.jsonl`: satu baris per file berisi `catalog_id`, `app_id`, `prompt`,
  model, durasi, crossfade, loudness awal, SHA-256, dan ukuran.
- Katalog ditandai `source: ai:elevenlabs` dan catatan **Generate by AI** untuk
  semua 43 baris (40 asli + 3 baris trial).
- Duplikat lengkap ada di `C:\Games\assets\audio\apps\cacalm\ai\`.

Catatan produk: CACalm sebelumnya menjanjikan audio 100% procedural/offline.
Dengan rilis ini, audio dikirim sebagai file statis di aplikasi. Tidak ada
permintaan jaringan saat playback — file sudah ikut terpaket di installer.
