# Trial B — hasil (0 kredit ElevenLabs)

Sumber burung: `C:\Games\assets\audio\ANMLMisc-Birds-Elevenlabs.mp3`
(4 dtk, 192 kbps, 48 kHz stereo, −13,1 LUFS asli — sudah Anda nilai bagus).
Sumber kedai kopi: hasil ElevenLabs API yang sudah ada di `processed/`.

Semua file di sini **MP3 saja, tanpa WAV**. Tidak ada generate ulang, tidak ada kredit yang dipakai. Folder asli dan `processed/` tidak diubah.

| File | Durasi | Loudness | True peak | Ukuran | Catatan |
|---|---|---|---|---|---|
| `birds_spec.mp3` | 4,0 dtk | −24,4 LUFS | −14,0 dBFS | 95 KB | Sesuai target `AUDIO-SPEC` (−24 LUFS) |
| `birds_app.mp3` | 4,0 dtk | −16,4 LUFS | −6,0 dBFS | 95 KB | Lebih dekat ke karakter web; disarankan untuk dipakai di mixer |
| `cafe_app.mp3` | 8,0 dtk | −16,4 LUFS | −1,6 dBFS | 126 KB | Naik dari −24 ke −16 LUFS; mendekati batas peak |

Perlakuan: crossfade loop 0,25 dtk, loudnorm two-pass, MP3 192 kbps/48 kHz untuk burung dan 128 kbps/44,1 kHz untuk kedai kopi. Tidak ada resampling burung.

Rekomendasi: pakai **`birds_app.mp3` + `cafe_app.mp3`** di aplikasi; simpan `birds_spec.mp3` hanya kalau katalog perlu baris yang patuh −24 LUFS.
