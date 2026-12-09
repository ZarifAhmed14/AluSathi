import asyncio
import ast
import io
import os
import threading
import time
import unittest
from collections import defaultdict, deque
from pathlib import Path

from fastapi import File, HTTPException, Request, UploadFile
from PIL import Image, UnidentifiedImageError
from starlette.datastructures import Headers


class TuberConcurrency(unittest.TestCase):
    def test_photo_processing_has_a_shared_concurrency_limit(self):
        lock = threading.Lock()
        active = peak = 0
        image = io.BytesIO()
        Image.new('RGB', (128, 128)).save(image, format='JPEG')

        def inspect(_image):
            nonlocal active, peak
            with lock:
                active += 1
                peak = max(peak, active)
            time.sleep(.05)
            with lock:
                active -= 1
            return {'checked': True}

        async def run():
            # Execute the actual endpoint without importing the unrelated Torch model.
            source = Path(os.environ.get('ENDPOINT_SOURCE', 'ml/server.py'))
            endpoint = next(node for node in ast.parse(source.read_text(encoding='utf-8')).body if isinstance(node, ast.AsyncFunctionDef) and node.name == 'tuber_inspection')
            endpoint.decorator_list = []
            scope = dict(asyncio=asyncio, time=time, io=io, Image=Image,
                         HTTPException=HTTPException, Request=Request, UploadFile=UploadFile, File=File,
                         UnidentifiedImageError=UnidentifiedImageError, MAX_UPLOAD_BYTES=8 * 1024 * 1024,
                         ALLOWED_TYPES={'image/jpeg'}, ALLOWED_FORMATS={'JPEG'},
                         request_times=defaultdict(deque), inference_slots=asyncio.Semaphore(2), inspect_tubers=inspect)
            exec(compile(ast.Module(body=[endpoint], type_ignores=[]), str(source), 'exec'), scope)
            jobs = []
            for index in range(5):
                request = Request({'type': 'http', 'client': (f'concurrency-test-{index}', 1)})
                upload = UploadFile(file=io.BytesIO(image.getvalue()), headers=Headers({'content-type': 'image/jpeg'}))
                jobs.append(scope['tuber_inspection'](request, upload))
            return await asyncio.gather(*jobs)

        self.assertTrue(all(row['checked'] for row in asyncio.run(run())))
        self.assertLessEqual(peak, 2, 'Unbounded photo decoding/inspection can exhaust server memory and CPU')


if __name__ == '__main__':
    unittest.main()
