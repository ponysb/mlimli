"""CosyVoice 3 CUDA worker. JSON lines on stdout, model diagnostics on stderr."""
import contextlib
import json
import pathlib
import sys
import time
import os
from tts_protocol import run_worker

VOICE_PROMPTS = {
    'default': (
        'You are a helpful assistant.<|endofprompt|>希望你以后能够做的比我还好呦。',
        'zero_shot_prompt.wav',
    ),
    'cross-lingual': (
        "And then later on, fully acquiring that company. So keeping management in line, interest in line with the asset that's coming into the family is a reason why sometimes we don't buy the whole thing.",
        'cross_lingual_prompt.wav',
    ),
}

model_dir, source_dir, gpu_index = sys.argv[1:4]
os.environ['CUDA_VISIBLE_DEVICES'] = gpu_index
os.environ['HF_HUB_OFFLINE'] = '1'
sys.path[:0] = [source_dir, str(pathlib.Path(source_dir) / 'third_party/Matcha-TTS')]
with contextlib.redirect_stdout(sys.stderr):
    import numpy as np
    import torch
    torch.set_num_threads(4)
    torch.set_num_interop_threads(1)
    if not torch.cuda.is_available():
        raise RuntimeError('CUDA unavailable; CPU fallback is disabled')
    if torch.cuda.get_device_properties(0).total_memory < 8000 * 1024 * 1024:
        raise RuntimeError('Insufficient GPU memory')
    # CosyVoice supports running without its optional text normalizer. Do not
    # silently download unpinned normalization models during offline inference.
    import wetext
    def offline_normalizer(*args, **kwargs):
        raise RuntimeError('Optional online text-normalization model is disabled')
    wetext.Normalizer = offline_normalizer
    from cosyvoice.cli.cosyvoice import AutoModel
    model = AutoModel(model_dir=model_dir, fp16=True, load_trt=False, load_vllm=False)
    registered_voices = set()
    def ensure_voice(voice_id):
        if voice_id in registered_voices:
            return
        prompt_text, prompt_file = VOICE_PROMPTS[voice_id]
        prompt = str(pathlib.Path(source_dir) / 'asset' / prompt_file)
        model.add_zero_shot_spk(prompt_text, prompt, voice_id)
        registered_voices.add(voice_id)
    # Keep the common Chinese voice warm without making every startup extract
    # the second, longer cross-lingual reference recording.
    ensure_voice('default')

def generate(text, speed, voice, emit, cancelled=None):
    if voice not in VOICE_PROMPTS:
        raise ValueError('Unknown CosyVoice voice')
    ensure_voice(voice)
    start = time.monotonic()
    first, duration, chunks = None, 0, 0
    with contextlib.redirect_stdout(sys.stderr):
        for output in model.inference_zero_shot(text, '', '', zero_shot_spk_id=voice, stream=True, speed=speed):
            if cancelled is not None and cancelled.is_set():
                break
            samples = output['tts_speech'].detach().float().cpu().numpy().reshape(-1)
            if not samples.size or not np.isfinite(samples).all():
                raise ValueError('Invalid synthesized samples')
            if first is None:
                first = time.monotonic() - start
            pcm = (np.clip(samples, -1, 1) * 32767).astype('<i2').tobytes()
            duration += samples.size / model.sample_rate
            chunks += 1
            emit(pcm, model.sample_rate)
    if cancelled is not None and cancelled.is_set():
        return {'cancelled': True}
    if chunks == 0:
        raise RuntimeError('Empty speech output')
    return {'firstAudioSeconds': first, 'rtf': (time.monotonic() - start) / duration, 'chunks': chunks}

if '--check' in sys.argv:
    generate('你好。', 1, 'default', lambda *_: None)
    metrics = generate('你好，我是你的数字员工。现在开始检查实时语音合成的速度和完整性。', 1, 'default', lambda *_: None)
    # Performance is diagnostic only. Slow devices may still install and use
    # the model; the UI can surface a warning without blocking activation.
    metrics['performancePassed'] = metrics['rtf'] < 0.9 and metrics['firstAudioSeconds'] <= 3
    print(json.dumps({'ready': True, **metrics}), flush=True)
else:
    run_worker(generate)
