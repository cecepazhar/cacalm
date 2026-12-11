# Uji coba audio ElevenLabs untuk CACalm

Direktori ini berisi prompt + payload siap pakai untuk tiga audio uji coba.
Model: **SFX v3** (`eleven_text_to_sound_v3`) untuk dua ambience stereo, dan
**Eleven Flash v2.5** (`eleven_flash_v2_5`) untuk narasi napas Bahasa Indonesia.

> Catatan penting: CACalm saat ini 100% procedural/offline. File hasil di sini
> **hanya uji coba**. Belum dihubungkan ke `frontend/src/lib/audio/catalog.ts`
> atau engine, dan belum mengubah janji "no recordings to download".

## 1. Ambience stereo — burung hutan

**ID katalog usulan:** `cacalm_ch_birds_ai`
**Endpoint:** `POST https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128`
**Body:**

```json
{
  "text": "Morning songbirds in a warm tropical forest, layered tiny foreground chirps and distant soft bird calls, light breeze through leaves, natural stereo width, no human speech, no music, no sudden events. seamless loopable ambience, natural, no music, no voices with words, no sudden events",
  "model_id": "eleven_text_to_sound_v3",
  "duration_seconds": 8,
  "loop": true,
  "prompt_influence": 0.4
}
```

## 2. Ambience stereo — kedai kopi

**ID katalog usulan:** `cacalm_ch_cafe_ai`
**Endpoint:** sama seperti di atas.

```json
{
  "text": "Cozy small coffee shop in the late morning, soft indistinct crowd murmur with no intelligible words, ceramic cups and spoons, gentle espresso machine hiss, quiet room tone, natural stereo width, no music, no sudden events. seamless loopable ambience, natural, no music, no voices with words, no sudden events",
  "model_id": "eleven_text_to_sound_v3",
  "duration_seconds": 8,
  "loop": true,
  "prompt_influence": 0.4
}
```

Catatan: `AUDIO-SPEC.md` melarang "voices with words" pada ambience, jadi suara
orang di kedai kopi sengaja ditulis sebagai *indistinct murmur* — bukan percakapan
yang bisa dipahami. Ini juga menjaga prompt tetap sesuai baris `cacalm_ch_cafe`
(`Soft chatter and cups`).

## 3. Narasi TTS — napas 4-7-8 (Bahasa Indonesia)

**ID katalog usulan:** `cacalm_r_breath478_tts`
**Endpoint:** `POST https://api.elevenlabs.io/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM?output_format=mp3_44100_128`
(Voice ID Rachel dipakai sebagai default karena daftar voice tidak bisa diambil
dengan kunci yang ada; ganti `voice_id` di `payloads.json` bila ingin suara lain.)

```json
{
  "text": "Duduk yang nyaman. Tarik napas perlahan lewat hidung, satu, dua, tiga, empat. Tahan sebentar, satu, dua, tiga, empat, lima, enam, tujuh. Buang napas pelan lewat mulut, satu, dua, tiga, empat, lima, enam, tujuh, delapan. Lakukan lagi. Pelan. Tenang.",
  "model_id": "eleven_flash_v2_5",
  "voice_settings": {
    "stability": 0.7,
    "similarity_boost": 0.75,
    "speed": 0.85
  }
}
```

`eleven_flash_v2_5` adalah model Flash tercepat/termurah dan mendukung Bahasa
Indonesia (`id`) — paling cocok untuk "kualitas cukup, hemat".

## Estimasi kredit

- SFX v3: 40 kredit/detik bila durasi ditentukan → 30 dtk × 2 = **2.400 kredit**.
- TTS Flash: ditagih per karakter; naskah di atas ~230 karakter → jauh di bawah
  model Multilingual v2.

## Cara generate

```bash
python docs/elevenlabs-audio-trial/generate.py --wav
```

Script membaca kunci dari `hermes_cli.config.get_env_value("ELEVENLABS_API_KEY")`
(tidak dicetak), menyimpan MP3/WAV ke `frontend/static/audio/elevenlabs-trial/`,
lalu menyalin ke `C:\Games\assets\audio\apps\cacalm\elevenlabs-trial\`.

## Hasil uji coba (11 Des 2026)

- `cacalm_ch_birds_ai` — **generated**: MP3 128 kbps + WAV 44,1 kHz/16-bit stereo, 30,0 dtk.
- `cacalm_ch_cafe_ai` — **generated**: MP3 128 kbps + WAV 44,1 kHz/16-bit stereo, 30,0 dtk.
- `cacalm_r_breath478_tts` — **planned / gagal**: HTTP 401 `missing permission text_to_speech`.

Kedua SFX berbeda konten (hash berbeda) dan sudah diduplikasi ke
`C:\Games\assets\audio\apps\cacalm\elevenlabs-trial\`. Flag `loop: true` tidak
menjamin sambungan mulus: level di awal/ujung tidak ikut turun, jadi engine
perlu crossfade bila file ini dipakai sebagai loop.

## Status kunci (11 Des 2026)

Kunci terbaca oleh Hermes dan dipakai untuk STT Scribe; generate SFX **berhasil**.
Endpoint TTS menolak dengan 401 `missing permission text_to_speech`, dan
`/v1/user`, `/v1/voices`, `/v1/models` juga 401. Aktifkan permission tersebut di
console ElevenLabs untuk narasi dan daftar voice.
