#!/usr/bin/env python3
"""A tiny stand-in for Ollama's API for tests/local-models.js: python3 tests/fake-ollama.py <port> <file the chat requests are written to>.
It starts with no models; a pull "downloads" qwen3.5:4b in a few steps; chat answers from a script."""
import json, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

models = {}
chats = []

class H(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.0'
    def log_message(self, *a): pass
    def send_json(self, obj, code=200):
        b = json.dumps(obj).encode()
        self.send_response(code); self.send_header('content-type', 'application/json'); self.send_header('content-length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def body(self):
        n = int(self.headers.get('content-length') or 0)
        return json.loads(self.rfile.read(n) or b'{}')
    def do_GET(self):
        if self.path == '/v1/models':
            auth = self.headers.get('authorization') or ''
            if 'Bearer' in auth and 'bad' not in auth:
                return self.send_json({'data': [{'id': 'test-model'}]})
            return self.send_json({'error': {'message': 'bad key'}}, 401)
        if self.path == '/api/tags':
            return self.send_json({'models': [{'name': k, 'size': v} for k, v in models.items()]})
        if self.path == '/__chats':
            return self.send_json(chats)
        self.send_json({'error': 'not found'}, 404)
    def do_DELETE(self):
        m = self.body().get('model'); models.pop(m, None); self.send_json({})
    def do_POST(self):
        b = self.body()
        if self.path == '/api/show':
            return self.send_json({'capabilities': ['completion', 'tools', 'thinking']})
        if self.path == '/api/pull':
            self.send_response(200); self.send_header('content-type', 'application/x-ndjson'); self.end_headers()
            for done in (0, 1000, 2000, 3000):
                self.wfile.write((json.dumps({'status': 'pulling abc', 'digest': 'sha256:abc', 'total': 3000, 'completed': done}) + '\n').encode()); self.wfile.flush(); time.sleep(0.15)
            models[b['model']] = 3300000000
            self.wfile.write((json.dumps({'status': 'success'}) + '\n').encode()); return
        if self.path == '/v1/chat/completions':
            chats.append({'path': self.path, 'auth': self.headers.get('authorization'), **b})
            open(sys.argv[2] if len(sys.argv) > 2 else '/dev/null', 'w').write(json.dumps(chats))
            if not [m for m in b['messages'] if m['role'] == 'tool']:
                return self.send_json({'choices': [{'message': {'role': 'assistant', 'content': 'Let me look.', 'tool_calls': [{'id': 'call_9', 'type': 'function', 'function': {'name': 'get_project', 'arguments': '{}'}}]}, 'finish_reason': 'tool_calls'}], 'usage': {'prompt_tokens': 800, 'completion_tokens': 20}})
            return self.send_json({'choices': [{'message': {'role': 'assistant', 'content': 'The project is empty. Add some clips and I can edit them.'}, 'finish_reason': 'stop'}], 'usage': {'prompt_tokens': 850, 'completion_tokens': 18}})
        if self.path == '/api/chat':
            chats.append(b)
            open(sys.argv[2] if len(sys.argv) > 2 else '/dev/null', 'w').write(json.dumps(chats))
            users = [m for m in b['messages'] if m['role'] == 'tool']
            if not users:
                return self.send_json({'message': {'role': 'assistant', 'content': '', 'tool_calls': [{'function': {'name': 'get_project', 'arguments': {}}}]}, 'prompt_eval_count': 900, 'eval_count': 20})
            return self.send_json({'message': {'role': 'assistant', 'content': 'The project is empty. Add some clips and I can edit them.'}, 'prompt_eval_count': 950, 'eval_count': 18})
        self.send_json({'error': 'not found'}, 404)

ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), H).serve_forever()
