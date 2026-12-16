"""Generate the voice-over lines with ElevenLabs TTS (one file per line, so each sits on its own beat).

    set -a; . ~/.config/cacalm-elevenlabs.env; set +a
    python3 vo/generate.py [--only l3,l6]

Reads vo/script.json, writes vo/<id>.mp3. A line with "parts" is spoken in pieces: a part with "lang": "en" (the app
name, the domain) is read in English with spec["en_model"] (Flash v2.5 takes a language_code), the rest in Indonesian
with spec["model"]; the pieces are trimmed of silence and joined with a short gap. Never prints the key. Skips lines
already generated unless --only names them.
"""
import json, os, subprocess, sys, urllib.request, urllib.error

here = os.path.dirname(os.path.abspath(__file__))
spec = json.load(open(os.path.join(here, 'script.json')))
key = os.environ.get('ELEVENLABS_API_KEY') or os.environ.get('XI_API_KEY')
if not key:
    sys.exit('no ElevenLabs key in the environment (load ~/.config/cacalm-elevenlabs.env)')
only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None
sent = 0

def tts(text, out, lang=None):
    global sent
    model = spec.get('en_model', spec['model']) if lang == 'en' else spec['model']
    body = {'text': text, 'model_id': model, 'voice_settings': spec['settings']}
    if 'flash' in model or 'turbo' in model:
        body['language_code'] = lang or spec['language']
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{spec['voice']['id']}?output_format=mp3_44100_128"
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={'xi-api-key': key, 'Content-Type': 'application/json', 'Accept': 'audio/mpeg'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            open(out, 'wb').write(r.read())
    except urllib.error.HTTPError as e:
        sys.exit(f"{out}: HTTP {e.code} {e.read()[:300].decode(errors='replace')}")
    sent += len(text)

for line in spec['lines']:
    out = os.path.join(here, line['id'] + '.mp3')
    if only and line['id'] not in only:
        continue
    if not only and os.path.exists(out):
        continue
    if 'parts' not in line:
        tts(line['text'], out)
    else:
        pieces = []
        for i, part in enumerate(line['parts']):
            pf = os.path.join(here, f"{line['id']}_p{i}.mp3")
            tts(part['text'], pf, part.get('lang'))
            pieces.append(pf)
        trim = 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse'
        ins = sum((['-i', p] for p in pieces), [])
        chain = ''.join(f'[{i}:a]aresample=44100,aformat=channel_layouts=mono,{trim},apad=pad_dur=0.12[p{i}];' for i in range(len(pieces)))
        chain += ''.join(f'[p{i}]' for i in range(len(pieces))) + f'concat=n={len(pieces)}:v=0:a=1[o]'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', chain, '-map', '[o]', '-c:a', 'libmp3lame', '-b:a', '160k', out], check=True)
    print(f"{line['id']} -> {out}")
print(f'characters sent: {sent}')
