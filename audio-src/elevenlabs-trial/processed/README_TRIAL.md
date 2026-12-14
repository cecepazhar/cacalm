# Trial A — hasil post-processing (0 kredit)

File asli tidak diubah. Hasil ada di folder `processed/` (repo dan duplikat assets).

| File | Sebelum | Sesudah |
|---|---|---|
| `cacalm_ch_birds_ai_loop.wav/.mp3` | −37,3 LUFS, TP −23,7 dBFS | **−23,5 LUFS**, TP −9,7 dBFS, 8,0 dtk, stereo 44,1 kHz |
| `cacalm_ch_cafe_ai_loop.wav/.mp3` | −35,3 LUFS, TP −15,4 dBFS, loop jump 4,5× | **−24,0 LUFS**, TP −4,0 dBFS, loop jump 0,6× |

Perlakuan:
- Burung: high-shelf −3 dB di atas 8 kHz, lalu loudnorm two-pass ke −24 LUFS / TP −1,5 dBFS.
- Kedai kopi: high-pass 80 Hz + kompresi ringan, lalu loudnorm sama.
- Keduanya: crossfade 0,4 dtk di titik loop ( Buang 0,4 dtk awal, campur ekor ke kepala ).

Catatan: lonjakan sambungan burung masih 505 sample, tapi di bawah variasi lokal
(wilayah awal/akhir mencapai 909–1162 sample), jadi bukan klik diskrit.
MP3 tetap 128 kbps/44,1 kHz stereo; WAV 16-bit PCM tidak menambah kualitas
dari sumber MP3 asli.

Tidak ada kredit ElevenLabs yang dipakai untuk trial ini.
