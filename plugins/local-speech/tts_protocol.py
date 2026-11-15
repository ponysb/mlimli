"""JSON-lines control for a resident, interruptible speech model."""
import base64
import json
import queue
import sys
import threading


def run_worker(generate):
    def send(value):
        print(json.dumps(value), flush=True, file=sys.__stdout__)

    requests, cancellations = queue.Queue(), {}

    def read_requests():
        try:
            for line in sys.stdin:
                try:
                    request = json.loads(line)
                    if not isinstance(request, dict):
                        continue
                    if 'cancel' in request:
                        event = cancellations.get(request['cancel'])
                        if event is not None:
                            event.set()
                    else:
                        event = threading.Event()
                        cancellations[request.get('id')] = event
                        requests.put((request, event))
                except (ValueError, TypeError):
                    continue
        finally:
            for event in list(cancellations.values()):
                event.set()
            requests.put(None)

    threading.Thread(target=read_requests, daemon=True).start()
    send({'ready': True})
    while True:
        item = requests.get()
        if item is None:
            break
        request, cancelled = item
        try:
            text, speed, voice = request['text'], request['speed'], request.get('voice', 'default')
            if not isinstance(text, str) or not 0 < len(text) <= 600 or not isinstance(speed, (float, int)) or not 0.5 <= speed <= 2:
                raise ValueError('Invalid synthesis input')

            def emit(pcm, rate):
                if not cancelled.is_set():
                    send({'id': request['id'], 'type': 'audio', 'audio': base64.b64encode(pcm).decode('ascii'), 'sampleRate': rate})

            if not cancelled.is_set():
                generate(text, speed, voice, emit, cancelled)
            send({'id': request['id'], 'type': 'done'})
        except Exception as error:
            send({'id': request.get('id'), 'error': str(error)})
        finally:
            cancellations.pop(request.get('id'), None)
