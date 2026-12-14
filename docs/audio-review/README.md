# Audit suara AI (ElevenLabs SFX v3) — 14 Des 2026

Sumber: `frontend/static/audio/ai/*.mp3` (40 file, commit `ba76053`).
Semua file ini **menggantikan generator procedural** untuk ID yang sama
(`registerAiSounds()` di `frontend/src/lib/stores/mixer.svelte.ts` → `customLoaders`
diprioritaskan di `engine.load()`). Jadi setiap file yang buruk langsung terdengar di app.

Metode: decode ffmpeg → spektrum 1/3 oktaf, centroid, distribusi energi per pita,
puncak frekuensi kiri vs kanan (cek binaural), korelasi stereo, envelope/ritme,
celah sunyi, sambungan loop, LUFS (ebur128), dan kemiripan spektral antar-file
(cosine similarity). Spektrogram semua file: [spektrogram-ai.png](spektrogram-ai.png)
(sumbu Y log-frekuensi, bawah = bass). Skrip: [analyze.py](analyze.py), [sim.py](sim.py)
(`uv run analyze.py frontend/static/audio/ai`).

> Catatan: ini analisa sinyal, bukan dengar langsung. Label "tertukar" = isi file
> secara spektral/ritmis lebih mirip suara lain daripada namanya sendiri.

---

## A. Akar masalah (berlaku ke banyak file)

| # | Masalah | Bukti | Dampak |
|---|---|---|---|
| A1 | **Prompt diambil dari subjudul UI (`desc`), bukan nama suara.** | `manifest.jsonl` → prompt = `desc.en` di `catalog.ts`: "Warm summer night" (Jangkrik), "Pond chorus after rain" (Katak), "Balanced, like steady rain" (Pink Noise), "Slow 60 bpm comfort" (Detak Jantung), "Someone working nearby" (Ketikan), "Steady 1 second rhythm" (Jam), "4-4-4-4 steady rhythm" (Napas Kotak), "Deep, warm rumble" (Brown Noise). | Model tidak tahu objeknya → hasil melenceng / ikut kata lain ("rain", "rhythm", "warm"). **Penyebab utama "tertukar".** |
| A2 | `prompt_influence: 0.4` terlalu rendah | `generate_all.py` | Model bebas improvisasi; ditambah A1 → makin jauh dari target. |
| A3 | **Loop cuma 4 detik** (procedural lama 10–40 dtk) | `duration_seconds: 4.0` | Sangat repetitif (pola burung/tetes/ombak sama tiap 4 dtk). Mustahil untuk: bowl "tiap 12 s", napas 4-7-8 (siklus 19 s), box (16 s), ombak pelan, guntur jauh. |
| A4 | **Binaural / isokronik / nada presisi tidak bisa dibuat SFX model** | Puncak frekuensi kiri = kanan di semua file binaural (mis. s-delta 47.2/47.2 Hz, f-gamma 127.8/127.8 Hz), korelasi L/R ≈ 0.99 | Delta/Theta/Alpha/Beta/Gamma/Iso **tidak berfungsi sama sekali** sebagai binaural — hanya dengung/desis acak. Generator procedural (`binaural(100,2)`, `binaural(200,14)` dst.) justru benar. |
| A5 | Pemilihan crossfade loop hanya melihat lompatan 2 sampel, bukan level | `best_fade()` | Banyak sambungan loop terdengar (level awal vs akhir beda 4–9 dB), lihat bagian C. |
| A6 | Pemandu napas desinkron | `engine.startVoice` mulai `r-breath*` di offset 0 dengan asumsi siklus napas; file 4 dtk | Animasi pemandu 4-7-8 / 4-4-4-4 tidak cocok dengan suara. |

---

## B. Daftar per suara

Status: 🔴 salah/tertukar — harus diganti · 🟠 buruk/cacat — perlu regenerate atau perbaikan · 🟢 layak (catatan minor)

### Alam
| ID | Nama | Status | Temuan |
|---|---|---|---|
| ch-rain | Hujan | 🟢 | Hujan merata, stereo lebar (korelasi 0.23). Hanya repetitif 4 dtk. |
| n-storm | Badai Petir | 🟠 | Lebih mirip gemuruh rata (kemiripan 0.97 dgn s-train & s-roof). Tidak ada guntur yang jelas; guntur di loop 4 dtk akan berulang tiap 4 dtk. |
| ch-waves | Ombak Laut | 🟠 | Tidak ada siklus ombak naik-turun; 4 dtk terlalu pendek untuk "slow waves" (ombak nyata 8–12 dtk). Mirip s-train (0.95). |
| ch-stream | Sungai | 🟢/🟠 | Karakter air OK, tapi lompatan sambungan loop tertinggi kedua (0.056) dan level turun 3.7 dB di akhir → klik/denyut tiap 4 dtk. |
| ch-wind | Angin | 🟠 | Paruh pertama sepi, hembusan di paruh kedua → sambungan loop beda **8 dB** (denyut keras tiap 4 dtk). 54% energi < 60 Hz (dengung, bukan desir angin). |
| ch-birds | Burung Hutan | 🟠 | Kicau ada, tapi **puncak spektral terkuat = 60 Hz** (dengung/hum) dan 26% energi < 60 Hz di bawah kicauan. Mirip n-crickets (0.96). |
| n-crickets | Jangkrik | 🟢/🟠 | Ada chirp 4.4 kHz — benar. Tapi ada hum 117 Hz + 12% energi sub-bass. Prompt tak menyebut "crickets" (kebetulan berhasil). |
| n-frogs | Katak | 🔴 **tertukar → hujan** | Tak ada pola kuak katak; spektrum hampir identik dengan ch-rain (**0.98**). Prompt "...after rain" → model membuat hujan. |
| n-jungle | Hutan Tropis | 🟢/🟠 | Satu panggilan burung diulang ±7× dalam 4 dtk → sangat repetitif; 85% energi 2–6 kHz, tanpa ambience bawah. |
| n-cave | Tetesan Gua | 🟠 | Paruh pertama hampir sunyi (29% sunyi), tetesan menumpuk di paruh kedua → pola "diam–ramai" tiap 4 dtk. Karakter tetes bagus. |
| n-snow | Angin Salju | 🟠 | Dengung rendah tanpa desir lembut; spektral hampir sama dengan f-gamma & ch-binaural (0.92) → semua terdengar seperti gemuruh yang sama. |

### Tidur
| ID | Nama | Status | Temuan |
|---|---|---|---|
| ch-noise | Brown Noise | 🟠 | 89% energi < 60 Hz, centroid 36 Hz → di speaker laptop/earbud nyaris tak terdengar; lebih "sub rumble" daripada brown noise. Kemiripan 0.93 dgn s-delta. Procedural lebih tepat. |
| s-pink | Pink Noise | 🔴 **tertukar → hujan** | Mirip ch-rain (**0.96**); energi menumpuk di 250 Hz–2 kHz, bukan kemiringan −3 dB/oktaf. Prompt "like steady rain". |
| s-white | White Noise | 🟠 | Desis atas benar, tapi ada hum 90/116/200 Hz yang tidak seharusnya ada di white noise. |
| s-green | Green Noise | 🔴 | Bukan noise — nada musik (C4 261 Hz, G4 392 Hz), 10% sunyi, ada celah di tengah. Mirip s-heartbeat (0.82). |
| s-fan | Kipas Angin | 🟢 | Hum 120 Hz + desir, stabil. Mirip f-gamma (0.94) — artinya f-gamma terdengar seperti kipas. |
| s-airplane | Kabin Pesawat | 🟠 | Dengung bernada 303 Hz, 81% di mid; lebih mirip pad musik (0.89 dgn ch-spatial) daripada desis kabin. |
| s-train | Kereta Malam | 🟢/🟠 | Ritme rel ±0.66 dtk terdeteksi — bagus. Tapi sambungan loop turun **8.8 dB** (terbesar) → denyut tiap 4 dtk. |
| s-heartbeat | Detak Jantung | 🔴 | **Tidak ada detak sama sekali** — nada kontinu C4 (261/522/784/1044 Hz, deret harmonik), dinamika hanya 2.6 dB. |
| s-roof | Hujan di Atap | 🟢 | Teredam, sesuai. Mirip n-storm (0.97). |
| s-delta | Delta 2 Hz | 🔴 (A4) | Tidak binaural (L=R 47 Hz). Dua "ombak" volume besar dengan lubang dalam → memompa, bukan stabil. Sambungan −5 dB. |

### Fokus
| ID | Nama | Status | Temuan |
|---|---|---|---|
| ch-cafe | Kedai Kopi | 🔴 | Hampir tak ada obrolan: 3,5 dtk sepi lalu satu ledakan denting di akhir. LUFS **−21.7** (paling pelan, 5.7 dB di bawah target). Spektral mirip m-chimes (0.89). |
| f-keyboard | Ketikan Keyboard | 🔴 **tertukar → gemuruh** | Hampir tidak ada klik (hanya 3% energi 2–6 kHz); 41% di 60–250 Hz. Mirip n-storm/s-train (**0.95**). Prompt "Someone working nearby" tidak menyebut keyboard. |
| f-library | Perpustakaan | 🔴 | 82% energi < 60 Hz (gemuruh), ledakan acak; **klik keras di sambungan loop** (lompatan 0.289 — terbesar) dan level turun 7.3 dB. Bukan ruang hening. |
| f-clock | Detak Jam | 🔴 **tertukar → mirip detak jantung/ketukan** | 8 hentakan bass (106 Hz) dalam 4 dtk = **2 per detik** (harusnya 1), tanpa "tick" tinggi. Inilah suara yang mirip detak jantung, sementara s-heartbeat malah nada. |
| f-beta | Beta 14 Hz | 🔴 (A4) | **1,2 dtk sunyi lalu nada siul ±2.96 kHz** — melengking dan berlubang tiap 4 dtk. Tidak binaural. |
| f-gamma | Gamma 40 Hz | 🔴 (A4) | Gemuruh/air bergolak 128 Hz, mono. Mirip s-fan (0.94). |
| f-iso | Isokronik 10 Hz | 🔴 (A4) | Nada tetap ±2.49 kHz **tanpa denyut 10 Hz**; melengking. Manifest `boundary_jump` 559 (terbesar). |

### Relaks
| ID | Nama | Status | Temuan |
|---|---|---|---|
| ch-fire | Perapian | 🟢 | Derak (40% > 6 kHz) + dengung api — benar. LUFS −18.8 (agak pelan). |
| ch-binaural | Alfa 10 Hz | 🔴 (A4) | Gemuruh angin 68 Hz, mono; mirip f-gamma (0.93) & n-snow (0.92). |
| r-breath478 | Napas 4-7-8 | 🔴 (A3/A6) | Ada desah mirip napas, tapi siklus 4 dtk ≠ 19 dtk; tidak sinkron dengan pemandu. |
| r-breathbox | Napas Kotak | 🔴 | ±20 denyut bass cepat (±5/dtk) — seperti mesin/helikopter, bukan napas. Mirip m-theta (0.92). |
| r-musicbox | Music Box | 🟠 | Arpeggio C-E-G-C benar, tapi timbre bass/tengah (centroid 376 Hz), bukan denting music box yang terang; diawali ±0.8 dtk sunyi. |
| r-warmpad | Pad Hangat | 🟠 | Akor C mayor (C-E-G), **tanpa B → bukan mayor-7**; ±0.8 dtk sunyi di awal → pad putus tiap 4 dtk. |
| ch-spatial | Ambient 8D | 🔴 | Korelasi L/R **0.998 = mono**; tidak ada gerakan berputar sama sekali. Hanya pad C. |

### Meditasi
| ID | Nama | Status | Temuan |
|---|---|---|---|
| m-bowl | Singing Bowl | 🟠 | Timbre mangkuk bagus (700 + 1880 Hz, stereo lebar), tapi dipukul **tiap 4 dtk**, bukan tiap 12 dtk; 1,2 dtk sunyi di awal. |
| m-chimes | Lonceng Angin | 🟢/🟠 | Lonceng ada; repetitif 4 dtk. |
| m-drone | Dengung 432 Hz | 🟠 | Fundamental 285 Hz (bukan 432/216/108); ada pulsasi volume ±0.5 dtk. |
| m-theta | Theta 6 Hz | 🔴 (A4) | Gemuruh 32.5 Hz + harmonik, tidak binaural. |

### Lainnya
| ID | Status | Temuan |
|---|---|---|
| timer-chime | ⚪ tidak dipakai | Didaftarkan di `AI_SOUND_IDS` tapi `engine.chime()` memakai osilator → file mati. Nadanya ±497 Hz, bukan 880 Hz seperti prompt. |

---

## C. Sambungan loop (A5) — terdengar sebagai denyut/klik tiap 4 detik

| ID | Beda level akhir vs awal | Lompatan sampel |
|---|---|---|
| s-train | −8.8 dB | 0.045 |
| ch-wind | −8.0 dB | 0.007 |
| f-library | −7.3 dB | **0.289 (klik)** |
| s-delta | −5.0 dB | — |
| r-breathbox | −4.7 dB | — |
| f-beta | +4.6 dB | — |
| n-jungle | −4.3 dB | — |
| ch-cafe | −3.8 dB | — |
| ch-stream | −3.7 dB | 0.056 |
| m-theta / n-storm | −3.6 / −3.4 dB | — |

## D. Kluster "terdengar sama" (kemiripan spektral ≥ 0.92)

- **Hujan:** ch-rain ≈ n-frogs (0.98) ≈ ch-stream (0.97) ≈ s-pink (0.96)
- **Gemuruh bass:** ch-noise ≈ s-delta (0.93) ≈ m-theta (0.92) ≈ r-breathbox (0.92)
- **Angin/kipas:** f-gamma ≈ s-fan (0.94) ≈ ch-binaural (0.93) ≈ n-snow (0.92) ≈ ch-wind (0.92)
- **Gemuruh luar:** n-storm ≈ s-train ≈ s-roof (0.97) ≈ f-keyboard (0.95) ≈ ch-waves (0.95)
- **Pad musik:** r-musicbox ≈ r-warmpad ≈ ch-spatial (0.95)

## E. Masalah lain

- Loudness: mayoritas −16 LUFS ±0.7 ✅, kecuali **ch-cafe −21.7**, ch-fire −18.8, f-library −17.6.
- `static/audio/ai/raw/` (±3.7 MB) dan `static/audio/elevenlabs-trial/` (6.9 MB, tidak dirujuk kode) ikut terpaket di installer.
- Komentar `catalog.ts` baris 1–2 ("no audio files are shipped") sudah tidak benar.

---

## F. Rekomendasi

1. **Kembalikan ke procedural (keluarkan dari `AI_SOUND_IDS`)** — suara yang secara prinsip tidak bisa/tidak akurat dibuat SFX AI:
   `s-delta, f-beta, f-gamma, ch-binaural, m-theta, f-iso, ch-spatial, r-breath478, r-breathbox, ch-noise, s-pink, s-white, s-green` (noise berwarna juga lebih akurat procedural), plus `m-drone`, `timer-chime`.
2. **Regenerate dengan prompt deskriptif** (nama + objek + suasana + "no music, no hum"), `prompt_influence` 0.7–0.8, durasi ≥ 15–22 dtk, contoh:
   - n-frogs: "Chorus of many frogs croaking near a pond at night, close and distant frogs, no rain, no music"
   - f-keyboard: "Close-up typing on a mechanical laptop keyboard in a quiet office, steady pace, no voices"
   - f-clock: "Mechanical wall clock ticking exactly once per second, crisp high tick, quiet room"
   - s-heartbeat: "Slow human heartbeat at 60 bpm, soft low lub-dub thumps, no music"
   - ch-cafe: "Busy coffee shop ambience, continuous soft indistinct chatter, cups and spoons clinking"
   - f-library: "Quiet library room tone, very soft air, occasional page turning, no rumble"
   - n-storm, ch-waves, ch-wind, n-cave, m-bowl, n-jungle, ch-birds: prompt sama + durasi panjang.
3. **Perbaiki loop:** pilih titik loop berdasar kecocokan level RMS + korelasi (bukan 2 sampel), crossfade equal-power ≥ 0.5–1 dtk, buang hening di awal file sebelum looping; tambah high-pass 30–40 Hz untuk suara non-bass (birds, crickets, library, white).
4. **Bersihkan paket:** hapus `raw/` dan `elevenlabs-trial/` dari `static` (pindah ke folder aset di luar build).

---

## G. Hasil perbaikan (branch `audio/ai-regenerate`)

- 22 loop AI baru (12–29 dtk) + 3 one-shot hybrid, prompt di `tools/audio/specs.json`,
  `eleven_text_to_sound_v3`, `prompt_influence` 0,7. Spektrogram: [spektrogram-ai-v2.png](spektrogram-ai-v2.png).
- Biaya nyata ±5.200 kredit (penghitung akun); ±11 kredit/detik, bukan 40.
- Alur: `python3 tools/audio/generate.py` (butuh `ELEVENLABS_API_KEY`, batas `--budget`),
  lalu `uv run tools/audio/process.py` (loop, −16 LUFS tanpa limiter, laporan di `audio-src/ai-v2/report.json`).
- Jam/jantung/mangkuk dirakit app dari one-shot (`frontend/src/lib/audio/hybrid.ts`).
- 14 suara kembali procedural. Folder audio installer: ±14 MB → 7,7 MB.
- Format **Ogg Opus**, bukan MP3: WebKitGTK (Tauri Linux) tidak membuang padding MP3 → celah 30–50 ms tiap loop (juga di file AI lama). Opus pas sampai sampel di WebKitGTK (44,1/48 kHz) dan Chromium (−1 sampel).
- Engine: kalau rekaman AI gagal dimuat/di-decode (mis. platform tanpa decoder Opus), suara bawaan otomatis pakai generator procedural.
- Suara hybrid dirender di OfflineAudioContext (tidak menahan UI); one-shot diberi fade-in 5 ms (detak jantung sebelumnya klik di tiap detak).
- Sengaja lebih pelan dari −16 LUFS: n-cave −27, ch-fire −23, f-keyboard −23, f-library −22, ch-cafe −22 (suara jarang/runcing atau memang "hening").
- Tanda "sounds like" antar fan/pesawat/atap/salju = sama-sama desis lebar; teksturnya beda di spektrogram. Tetap perlu dicek dengar.
