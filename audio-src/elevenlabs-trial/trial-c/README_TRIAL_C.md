# Trial C — 3 suara baru (bukan burung/kedai kopi)

Di-generate dengan ElevenLabs SFX v3 (`eleven_text_to_sound_v3`), prompt pendek
tanpa suffix katalog di dalam `text`. Output API: MP3 192 kbps/44,1 kHz stereo.
File mentah ada di `raw/`; file final sudah dinormalisasi ke −16 LUFS dan
diberi crossfade loop (hujan 0,05 dtk, api & ombak 0,25 dtk). **Tanpa WAV.**

| File | Prompt | Durasi | Hasil |
|---|---|---|---|
| `cacalm_ch_rain.mp3` | Gentle steady rain falling on a quiet street, soft even texture, natural stereo ambience | 4 dtk | −16,2 LUFS, TP −1,5 dBFS |
| `cacalm_ch_fire.mp3` | Wood fire crackling in a fireplace, soft pops and warm low crackle, natural stereo ambience | 4 dtk | −16,7 LUFS, TP −1,3 dBFS |
| `cacalm_ch_waves.mp3` | Slow ocean waves rolling onto a sandy shore, gentle wash and recede, natural stereo ambience | 6 dtk | −16,3 LUFS, TP −3,6 dBFS |

Biaya ElevenLabs: (4 + 4 + 6) dtk × 40 kredit/dtk = **560 kredit**.
Semua passing verification: ffprobe (durasi/kanal/bitrate), ebur128 (LUFS/true peak),
dan hash berbeda satu sama lain. Tidak ada file yang ditimpa di luar folder
`trial-c/`, dan belum ada kode CACalm yang diubah.

Catatan: `mp3_44100_192` adalah format 192 kbps tertinggi yang tersedia lewat API;
file web sebelumnya 48 kHz tidak bisa direproduksi persis lewat endpoint ini.
